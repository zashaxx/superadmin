import { describe, expect, it } from "vitest";
import { parseTenantEntry, readableText } from "./public-branding";

describe("public tenant entry", () => {
  const data = {
    slug: "city-care",
    provisioningStatus: "ACTIVE",
    branding: {
      displayName: "City Care",
      primaryColor: "#0b2545",
      supportEmail: "desk@example.test",
    },
  };
  it("renders a validated record only for the requested slug and matching HTTP state", () => {
    expect(
      parseTenantEntry("city-care", 200, { data }, "resqnepal.com"),
    ).toMatchObject({
      kind: "active",
      slug: "city-care",
      branding: { displayName: "City Care" },
    });
    expect(
      parseTenantEntry("other-city", 200, { data }, "resqnepal.com"),
    ).toEqual({ kind: "unavailable" });
    expect(
      parseTenantEntry(
        "city-care",
        423,
        { data: { ...data, provisioningStatus: "SUSPENDED" } },
        "resqnepal.com",
      ),
    ).toMatchObject({ kind: "suspended" });
    expect(parseTenantEntry("city-care", 404, {}, "resqnepal.com")).toEqual({
      kind: "missing",
    });
    expect(
      parseTenantEntry(
        "city-care",
        200,
        { data: { ...data, provisioningStatus: "PENDING" } },
        "resqnepal.com",
      ),
    ).toEqual({ kind: "unavailable" });
  });
  it("discards unsafe or non-public branding values without executing them", () => {
    const branding = {
      displayName: "City Care",
      logoUrl: "https://unapproved.example/logo",
      primaryColor: "url(https://bad.invalid)",
      supportPhone: "<html>",
      registrationNumber: "private",
    };
    expect(
      parseTenantEntry(
        "city-care",
        200,
        { data: { ...data, branding } },
        "resqnepal.com",
      ),
    ).toEqual({
      kind: "active",
      slug: "city-care",
      branding: { displayName: "City Care" },
    });
  });
  it("picks a legible foreground from the actual background luminance", () => {
    expect(readableText("#FFFFFF")).toBe("#000000");
    expect(readableText("#0b2545")).toBe("#ffffff");
  });
});
