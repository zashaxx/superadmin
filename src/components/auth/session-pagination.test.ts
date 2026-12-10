import { expect, it } from "vitest";
import { nextSessionCursors, ownedSessionPage } from "./session-pagination";

it("keeps opaque session cursors and rejects cycles or an excessive history", () => {
  const first = nextSessionCursors([], "opaque:first:==");
  const second = nextSessionCursors(first, "opaque:second");
  expect(second).toEqual(["opaque:first:==", "opaque:second"]);
  expect(first).toEqual(["opaque:first:=="]);
  expect(() => nextSessionCursors(second, "opaque:first:==")).toThrow(
    "repeated a session cursor",
  );
  expect(() =>
    nextSessionCursors(
      Array.from({ length: 100 }, (_, index) => `cursor-${index}`),
      "cursor-101",
    ),
  ).toThrow("session page limit");
});

it("rejects oversized or invalid owned-session pages before rendering", () => {
  const session = {
    id: "30000000-0000-4000-8000-000000000001",
    current: true,
    idleExpiresAt: "2026-12-11T12:00:00Z",
    absoluteExpiresAt: "2026-12-12T12:00:00Z",
  };
  expect(
    ownedSessionPage.parse({ items: [session], nextCursor: null }).items,
  ).toEqual([session]);
  expect(
    ownedSessionPage.safeParse({
      items: Array.from({ length: 101 }, () => session),
      nextCursor: null,
    }).success,
  ).toBe(false);
  expect(
    ownedSessionPage.safeParse({
      items: [{ ...session, idleExpiresAt: "not-a-date" }],
      nextCursor: null,
    }).success,
  ).toBe(false);
});
