import { describe, expect, it } from "vitest";
import { resolveSurface } from "./surface";

describe("host boundary", () => {
  const root = "resqnepal.com";
  it("resolves only the configured root, platform and single-label tenants", () => {
    expect(resolveSurface("resqnepal.com", root)).toEqual({ kind: "root" });
    expect(resolveSurface("www.resqnepal.com", root)).toEqual({ kind: "root" });
    expect(resolveSurface("AdMiN.resqnepal.com:443", root)).toEqual({
      kind: "platform",
    });
    expect(resolveSurface("city-care.localhost:5174", "localhost")).toEqual({
      kind: "hospital",
      slug: "city-care",
    });
    expect(resolveSurface(`${"a".repeat(63)}.${root}`, root).kind).toBe(
      "hospital",
    );
  });

  it.each([
    null,
    "",
    "localhost",
    "foreign.example",
    "admin.resqnepal.com.example",
    "a.b.resqnepal.com",
    "city-care.resqnepal.com:65536",
    "admin.resqnepal.com:",
    "a.resqnepal.com",
    "-bad.resqnepal.com",
    "bad-.resqnepal.com",
    "bad--name.resqnepal.com",
    "xn--name.resqnepal.com",
    "सहर.resqnepal.com",
    "bad_name.resqnepal.com",
    "api.resqnepal.com",
    "iam.resqnepal.com",
    "user@admin.resqnepal.com",
    "city.resqnepal.com,admin.resqnepal.com",
    "admin.resqnepal.com/",
    `${"a".repeat(64)}.resqnepal.com`,
  ])("rejects %s", (host) => {
    expect(resolveSurface(host, root)).toEqual({ kind: "invalid" });
  });
});
