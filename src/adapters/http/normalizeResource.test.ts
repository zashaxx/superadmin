import { describe, expect, it } from "vitest";
import { normalizeResource } from "./normalizeResource";

describe("application document normalization", () => {
  it("recognizes an application subject and preserves image side and page metadata", () => {
    const [document] = normalizeResource("documents", [
      {
        id: "application-image",
        subject: { applicationId: "application-1" },
        documentType: "CITIZENSHIP",
        side: "FRONT",
        pageNumber: 1,
        declaredMimeType: "image/jpeg",
      },
    ]);
    expect(document).toMatchObject({
      subjectType: "DRIVER_APPLICATION",
      subjectId: "application-1",
      documentType: "CITIZENSHIP",
      side: "FRONT",
      pageNumber: 1,
      mimeType: "image/jpeg",
    });
  });

  it("does not replace an explicit subject type", () => {
    const [document] = normalizeResource("documents", [
      {
        subjectType: "DRIVER",
        subjectId: "driver-1",
        subject: { applicationId: "application-1" },
      },
    ]);
    expect(document).toMatchObject({
      subjectType: "DRIVER",
      subjectId: "driver-1",
    });
  });

  it("does not turn malformed subject or MIME metadata into document identifiers", () => {
    const [document] = normalizeResource("documents", [
      {
        subject: { type: {}, applicationId: ["application-1"] },
        detectedMimeType: 42,
      },
    ]);
    expect(document).toMatchObject({ subjectType: "", subjectId: "" });
    expect(document).not.toHaveProperty("mimeType");
  });
});

const mobileSosDetails =
  "SOS emergency alert triggered at coordinates 27.71790, 85.34670.";

function normalizeIncident(fields: Record<string, unknown>) {
  return normalizeResource("incidents", [
    { id: "sos-sender-1", incidentType: "SOS", ...fields },
  ])[0];
}

describe("SOS sender location normalization", () => {
  it("preserves sender GPS and metadata independently of vehicle or booking coordinates", () => {
    expect(
      normalizeIncident({
        senderLocation: {
          latitude: 27.7179,
          longitude: 85.3467,
          accuracyMeters: 12,
          capturedAt: "2026-11-24T05:00:00.000Z",
          label: "  SOS sender  ",
        },
        location: { latitude: 28, longitude: 86 },
        tracking: { position: { latitude: 29, longitude: 87 } },
        pickup: { latitude: 30, longitude: 88 },
        details:
          "SOS emergency alert triggered at coordinates 31.00000, 89.00000.",
      }),
    ).toMatchObject({
      senderLocation: {
        latitude: 27.7179,
        longitude: 85.3467,
        accuracyMeters: 12,
        capturedAt: "2026-11-24T05:00:00.000Z",
        label: "SOS sender",
      },
    });
  });

  it("accepts zero, signed decimal strings, and coordinates outside Nepal", () => {
    expect(
      normalizeIncident({
        senderLocation: { latitude: "0", longitude: " 0.00000 " },
      }),
    ).toMatchObject({ senderLocation: { latitude: 0, longitude: 0 } });
    expect(
      normalizeIncident({
        senderLocation: { latitude: "-33.8688", longitude: "151.2093" },
      }),
    ).toMatchObject({
      senderLocation: { latitude: -33.8688, longitude: 151.2093 },
    });
  });

  it.each([
    { latitude: 91, longitude: 85 },
    { latitude: -91, longitude: 85 },
    { latitude: 27, longitude: 181 },
    { latitude: 27, longitude: -181 },
    { latitude: Number.NaN, longitude: 85 },
    { latitude: 27, longitude: Number.POSITIVE_INFINITY },
    { latitude: "", longitude: "85.3" },
    { latitude: true, longitude: 85 },
    { longitude: 85 },
  ])("rejects invalid sender GPS without a vehicle fallback: %j", (point) => {
    expect(
      normalizeIncident({
        senderLocation: point,
        location: { latitude: 27.7, longitude: 85.3 },
        tracking: { position: { latitude: 27.7, longitude: 85.3 } },
        details: mobileSosDetails,
      }),
    ).toMatchObject({ senderLocation: undefined });
  });

  it("drops invalid optional metadata while retaining valid sender coordinates", () => {
    expect(
      normalizeIncident({
        senderLocation: {
          latitude: 0,
          longitude: 180,
          accuracyMeters: -1,
          capturedAt: "not-a-date",
        },
      }),
    ).toEqual({
      id: "sos-sender-1",
      incidentType: "SOS",
      senderLocation: { latitude: 0, longitude: 180 },
    });
  });

  it("supports the audited mobile SOS message when structured GPS is absent", () => {
    expect(normalizeIncident({ details: mobileSosDetails })).toMatchObject({
      senderLocation: { latitude: 27.7179, longitude: 85.3467 },
    });
    expect(
      normalizeIncident({
        details:
          "SOS emergency alert triggered at coordinates 0.00000, 0.00000.",
      }),
    ).toMatchObject({ senderLocation: { latitude: 0, longitude: 0 } });
  });

  it("does not reinterpret unrelated coordinates or non-SOS incident details", () => {
    for (const incident of [
      { details: "Ambulance last seen at 27.71790, 85.34670." },
      { incidentType: "SAFETY_CONCERN", details: mobileSosDetails },
      {
        location: { latitude: 27.7179, longitude: 85.3467 },
        tracking: { position: { latitude: 27.7179, longitude: 85.3467 } },
      },
      {},
    ]) {
      expect(normalizeIncident(incident)).toMatchObject({
        senderLocation: undefined,
      });
    }
  });

  it("respects an explicitly absent sender position even when a legacy message exists", () => {
    expect(
      normalizeIncident({ senderLocation: null, details: mobileSosDetails }),
    ).toMatchObject({ senderLocation: undefined });
  });

  it("normalizes a new projection without mutating the cached server record", () => {
    const senderLocation = { latitude: "27.7179", longitude: "85.3467" };
    const incident = {
      id: "sos-sender-1",
      incidentType: "SOS",
      senderLocation,
    };
    const original = structuredClone(incident);
    const normalized = normalizeResource("incidents", [incident])[0];
    expect(normalized).not.toBe(incident);
    expect(incident).toEqual(original);
    expect(normalized).toMatchObject({
      senderLocation: { latitude: 27.7179, longitude: 85.3467 },
    });
  });
});
