import { describe, expect, it } from "vitest";
import { routePath } from "./routes";

describe("hospital navigation destinations", () => {
  it("maps known screens to local paths", () => {
    expect(routePath("dashboard")).toBe("/");
    expect(routePath("bookings")).toBe("/bookings");
  });

  it("keeps unknown and external-looking bookmarks on the local missing-screen route", () => {
    for (const id of [
      "missing",
      "/evil.example",
      "//evil.example",
      "javascript:alert(1)",
      "signout",
    ]) {
      expect(routePath(id)).toBe("/not-found");
    }
  });
});
