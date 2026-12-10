import { describe, expect, it } from "vitest";
import { permits } from "./capability";

const end = "2026-12-10T09:00:00.000Z";
const now = Date.parse("2026-12-10T08:00:00.000Z");
const grant = {
  level: "PLATFORM" as const,
  expiresAt: end,
  resourceClasses: ["provider", "document"],
  allowsPii: false,
  allowsDocumentContent: false,
  allowsExport: false,
  allowsIntervention: false,
};

describe("scoped navigation capabilities", () => {
  it("evaluates permissions only inside the selected, unexpired authority grant", () => {
    const rule = {
      context: "AUTHORITY",
      permission: "provider.review",
      resourceClass: "provider",
      provinceReview: true,
    } as const;
    const access = {
      scope: { kind: "authority" as const },
      permissionCodes: ["provider.review"],
      grant,
    };
    expect(permits(access, rule, now)).toBe(true);
    expect(permits({ ...access, scope: { kind: "tenant" } }, rule, now)).toBe(
      false,
    );
    expect(permits(access, rule, Date.parse(end))).toBe(false);
    expect(permits({ ...access, permissionCodes: [] }, rule, now)).toBe(false);
    expect(
      permits(
        { ...access, grant: { ...grant, resourceClasses: ["document"] } },
        rule,
        now,
      ),
    ).toBe(false);
  });
  it("restricts provincial grants to review and checks restricted-content flags", () => {
    const access = {
      scope: { kind: "authority" as const },
      permissionCodes: ["document.content.read"],
      grant: { ...grant, level: "PROVINCE" as const },
    };
    const rule = {
      context: "AUTHORITY",
      permission: "document.content.read",
      resourceClass: "document",
      flag: "allowsDocumentContent",
    } as const;
    expect(permits(access, rule, now)).toBe(false);
    expect(permits(access, { ...rule, provinceReview: true }, now)).toBe(false);
    expect(
      permits(
        { ...access, grant: { ...access.grant, allowsDocumentContent: true } },
        { ...rule, provinceReview: true },
        now,
      ),
    ).toBe(true);
  });
});
