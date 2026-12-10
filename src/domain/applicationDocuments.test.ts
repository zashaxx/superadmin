import { describe, expect, it } from "vitest";
import { getApplicationDocumentSections } from "./applicationDocuments";
import type { Document } from "./models";

function document(
  documentType: string,
  overrides: Partial<Document> = {},
): Document {
  return {
    id: `${documentType}-${overrides.side ?? overrides.pageNumber ?? "image"}`,
    version: 1,
    createdAt: "2026-11-25T00:00:00Z",
    updatedAt: "2026-11-25T00:00:00Z",
    subjectType: "DRIVER_APPLICATION",
    subjectId: "application-1",
    documentType,
    uploadStatus: "READY",
    reviewStatus: "PENDING",
    ...overrides,
  };
}

const section = (id: string, documents: Document[]) =>
  getApplicationDocumentSections("application-1", documents).find(
    (item) => item.id === id,
  );

describe("driver application document sections", () => {
  it("always exposes all four requirements and missing upload slots", () => {
    const sections = getApplicationDocumentSections("application-1", []);
    expect(sections.map((item) => item.id)).toEqual([
      "identity",
      "portrait",
      "blue-book",
      "licence",
    ]);
    expect(sections.every((item) => item.issue)).toBe(true);
    expect(sections[0]?.slots.map((item) => item.label)).toEqual([
      "Citizenship front",
      "Citizenship back",
      "National ID front",
    ]);
  });

  it("never uses another application's or subject type's documents", () => {
    const sections = getApplicationDocumentSections("application-1", [
      document("NATIONAL_ID", {
        side: "FRONT",
        subjectId: "application-2",
      }),
      document("DRIVER_PORTRAIT", { subjectType: "DRIVER" }),
      document("VEHICLE_REGISTRATION", { subjectType: "AMBULANCE" }),
      document("DRIVING_LICENCE", {
        side: "FRONT",
        subjectType: "DRIVER",
      }),
    ]);
    expect(
      sections.flatMap((item) => item.slots).some((item) => item.document),
    ).toBe(false);
  });

  it("accepts both citizenship sides without requiring a National ID", () => {
    const identity = section("identity", [
      document("CITIZENSHIP", { side: "FRONT" }),
      document("CITIZENSHIP", { side: "BACK" }),
    ]);
    expect(identity?.issue).toBeUndefined();
    expect(identity?.slots).toHaveLength(2);
    expect(identity?.slots.every((item) => item.document)).toBe(true);
  });

  it("accepts a National ID front without requiring citizenship", () => {
    const identity = section("identity", [
      document("NATIONAL_ID", { side: "FRONT" }),
    ]);
    expect(identity?.issue).toBeUndefined();
    expect(identity?.slots.map((item) => item.label)).toEqual([
      "National ID front",
    ]);
  });

  it("accepts either complete identity alternative when both were supplied", () => {
    const identity = section("identity", [
      document("CITIZENSHIP", { side: "FRONT" }),
      document("NATIONAL_ID", { side: "FRONT" }),
    ]);
    expect(identity?.issue).toBeUndefined();
    expect(identity?.slots).toHaveLength(3);
    expect(identity?.slots[1]).toEqual({ label: "Citizenship back" });
  });

  it.each([
    [document("CITIZENSHIP", { side: "FRONT" })],
    [document("NATIONAL_ID", { side: "BACK" })],
    [document("CITIZENSHIP")],
    [
      document("CITIZENSHIP", { side: "FRONT" }),
      document("CITIZENSHIP", { side: "BACK", uploadStatus: "SCANNING" }),
    ],
  ])("flags an incomplete or unready identity alternative: %j", (...docs) => {
    expect(section("identity", docs)?.issue).toBeTruthy();
  });

  it("keeps the newest document in each fixed slot, even when not ready", () => {
    const newest = document("NATIONAL_ID", {
      id: "new-front",
      side: "FRONT",
      uploadStatus: "QUARANTINED",
      updatedAt: "2026-11-25T05:00:00Z",
    });
    const older = document("NATIONAL_ID", { side: "FRONT" });
    const documents = [older, newest];
    expect(section("identity", documents)?.slots[0]?.document).toBe(newest);
    expect(section("identity", documents)?.issue).toBeTruthy();
    expect(documents).toEqual([older, newest]);
  });

  it("checks portrait and licence front uploads independently", () => {
    const portrait = document("DRIVER_PORTRAIT");
    const licence = document("DRIVING_LICENCE", { side: "FRONT" });
    const docs = [portrait, licence];
    expect(section("portrait", docs)?.issue).toBeUndefined();
    expect(section("licence", docs)?.issue).toBeUndefined();
    portrait.uploadStatus = "QUARANTINED";
    licence.side = "BACK";
    expect(section("portrait", docs)?.issue).toBeTruthy();
    expect(section("portrait", docs)?.slots[0]?.document).toBe(portrait);
    expect(section("licence", docs)?.issue).toBeTruthy();
  });

  it.each([0, 1, 2, 8, 9])("checks a Blue Book with %i pages", (count) => {
    const docs = Array.from({ length: count }, (_, i) =>
      document("VEHICLE_REGISTRATION", { pageNumber: i + 1 }),
    );
    const blueBook = section("blue-book", docs);
    expect(blueBook?.slots).toHaveLength(Math.max(2, count));
    expect(blueBook?.slots.filter((item) => item.document)).toHaveLength(count);
    expect(Boolean(blueBook?.issue)).toBe(count < 2 || count > 8);
  });

  it("sorts Blue Book pages numerically and newest duplicate first", () => {
    const older = document("VEHICLE_REGISTRATION", {
      id: "older-page-2",
      pageNumber: 2,
    });
    const newest = document("VEHICLE_REGISTRATION", {
      id: "newest-page-2",
      pageNumber: 2,
      updatedAt: "2026-11-25T06:00:00Z",
    });
    const first = document("VEHICLE_REGISTRATION", { pageNumber: 1 });
    const docs = [older, first, newest];
    const blueBook = section("blue-book", docs);
    expect(blueBook?.slots.map((item) => item.document)).toEqual([
      first,
      newest,
      older,
    ]);
    expect(blueBook?.issue).toContain("unique");
    expect(docs).toEqual([older, first, newest]);
  });

  it("keeps a missing first page placeholder before an uploaded second page", () => {
    const second = document("VEHICLE_REGISTRATION", { pageNumber: 2 });
    const blueBook = section("blue-book", [second]);
    expect(blueBook?.slots).toEqual([
      { label: "Page 1" },
      { label: "Page 2", document: second },
    ]);
  });

  it.each([undefined, 0, -1, 1.5, 9, Number.NaN])(
    "keeps and flags an invalid Blue Book page number: %s",
    (pageNumber) => {
      const invalid = document(
        "VEHICLE_REGISTRATION",
        pageNumber === undefined ? {} : { pageNumber },
      );
      const blueBook = section("blue-book", [
        document("VEHICLE_REGISTRATION", { pageNumber: 1 }),
        invalid,
      ]);
      expect(blueBook?.slots.map((item) => item.document)).toContain(invalid);
      expect(blueBook?.issue).toContain("page number from 1 to 8");
    },
  );

  it("requires every Blue Book page to be ready without hiding unready files", () => {
    const scanning = document("VEHICLE_REGISTRATION", {
      pageNumber: 2,
      uploadStatus: "SCANNING",
    });
    const blueBook = section("blue-book", [
      scanning,
      document("VEHICLE_REGISTRATION", { pageNumber: 1 }),
    ]);
    expect(blueBook?.issue).toContain("ready to review");
    expect(blueBook?.slots[1]?.document).toBe(scanning);
  });
});
