import { describe, expect, it } from "vitest";
import { makeBrandingPreview, makeBrandingSchema } from "./tenant-branding";

describe("tenant branding contract", () => {
  it("accepts the backend's public branding fields and canonical asset URLs", () => {
    const schema = makeBrandingSchema("resqnepal.com", "city-care", {
      features: { customLoginMessage: true },
      limits: { loginMessageMaxLength: 80 },
    });

    expect(
      schema.safeParse({
        displayName: "City Care Hospital",
        logoUrl: "https://assets.resqnepal.com/tenants/city-care.webp",
        primaryColor: "#0b2545",
        accentColor: "#38bdf8",
        supportEmail: "desk@example.test",
        supportPhone: "+9779812345678",
        loginMessage: "Welcome to City Care.",
      }).success,
    ).toBe(true);
  });

  it.each([
    ["primaryColor", "#12345g"],
    ["primaryColor", "#12345678"],
    ["supportEmail", "not-an-email"],
    ["supportPhone", "9812345678"],
    ["displayName", "<b>City Care</b>"],
    ["loginMessage", "line\u202eevil"],
    ["logoUrl", "http://assets.resqnepal.com/logo.png"],
    ["logoUrl", "https://untrusted.example/logo.png"],
    ["logoUrl", "https://assets.resqnepal.com/logo.svg"],
    ["logoUrl", "https://assets.resqnepal.com/logo.png?download=1"],
  ] as const)("rejects invalid %s values", (field, value) => {
    const schema = makeBrandingSchema("resqnepal.com", "city-care");
    expect(schema.safeParse({ [field]: value }).success).toBe(false);
  });

  it("allows a hospital-host logo only for the tenant's reserved slug", () => {
    const logoUrl = "https://city-care.resqnepal.com/brand/logo.png";
    expect(
      makeBrandingSchema("resqnepal.com", "city-care").safeParse({ logoUrl })
        .success,
    ).toBe(true);
    expect(
      makeBrandingSchema("resqnepal.com", null).safeParse({ logoUrl }).success,
    ).toBe(false);
  });

  it("enforces the current tenant login-message settings", () => {
    expect(
      makeBrandingSchema("resqnepal.com", "city-care", {
        features: { customLoginMessage: false },
      }).safeParse({ loginMessage: "Welcome" }).success,
    ).toBe(false);
    expect(
      makeBrandingSchema("resqnepal.com", "city-care", {
        limits: { loginMessageMaxLength: 4 },
      }).safeParse({ loginMessage: "Welcome" }).success,
    ).toBe(false);
  });

  it("uses the same public branding parser for the login preview", () => {
    expect(
      makeBrandingPreview(
        {
          displayName: "City Care",
          logoUrl: "https://untrusted.example/logo.png",
          primaryColor: "not-a-color",
          supportEmail: "desk@example.test",
        },
        "city-care",
        "resqnepal.com",
      ),
    ).toEqual({
      displayName: "City Care",
      supportEmail: "desk@example.test",
    });
  });
});
