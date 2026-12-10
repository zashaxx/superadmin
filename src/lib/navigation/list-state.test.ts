import { describe, expect, it } from "vitest";
import { z } from "zod";
import { cursorPage, readUrlFilters, writeUrlFilters } from "./list-state";

const filters = z.object({
  status: z.enum(["", "ACTIVE", "SUSPENDED"]).catch(""),
  query: z.string().max(200).catch(""),
});

describe("platform URL filters", () => {
  it("restores supported filters and rejects unsupported URL values", () => {
    expect(
      readUrlFilters(new URLSearchParams("status=ACTIVE&query=care"), filters),
    ).toEqual({ status: "ACTIVE", query: "care" });
    expect(
      readUrlFilters(
        new URLSearchParams("status=administrator&query="),
        filters,
      ),
    ).toEqual({ status: "", query: "" });
  });

  it("preserves unrelated URL state and safely encodes the search", () => {
    const search = writeUrlFilters("view=summary&status=ACTIVE", {
      status: "",
      query: "A&B + care",
    });
    const parsed = new URLSearchParams(search);
    expect(parsed.get("view")).toBe("summary");
    expect(parsed.has("status")).toBe(false);
    expect(parsed.get("query")).toBe("A&B + care");
  });
});

describe("bounded platform cursor pages", () => {
  const pages = Array.from({ length: 10 }, (_, page) => ({
    items: Array.from({ length: 25 }, (_, row) => ({ id: `${page}-${row}` })),
  }));

  it("keeps rendered rows bounded after loading many pages, with earlier pages reachable", () => {
    const last = cursorPage(pages, 9);
    expect(last.rows).toHaveLength(25);
    expect(last.rows[0]?.id).toBe("9-0");
    expect(last.loadedCount).toBe(250);
    expect(cursorPage(pages, 0).rows[0]?.id).toBe("0-0");
  });

  it("deduplicates overlapping cursor pages without duplicating a record", () => {
    const overlap = [
      { items: [{ id: "one" }, { id: "two" }] },
      { items: [{ id: "two" }, { id: "three" }] },
    ];
    expect(cursorPage(overlap, 1)).toEqual({
      pageIndex: 1,
      rows: [{ id: "three" }],
      loadedCount: 3,
    });
  });

  it("clamps a stale page index after a filtered list resets", () => {
    expect(cursorPage(pages.slice(0, 1), 9).pageIndex).toBe(0);
    expect(cursorPage([], 9)).toEqual({
      pageIndex: 0,
      rows: [],
      loadedCount: 0,
    });
  });
});
