import { describe, expect, it } from "vitest";
import { accessContextsSchema, resolveAccess } from "./access-policy";
import { loginHref, safeReturnTo } from "./auth-navigation";

const now = Date.parse("2026-11-01T08:00:00Z");
const future = "2026-11-01T09:00:00Z";
const expired = "2026-11-01T08:00:00Z";
const hospital = { surface: "hospital", slug: "city-care" } as const;
const platform = { surface: "platform" } as const;
const assignment = {
  assignmentId: "00000000-0000-4000-8000-000000000001",
  tenantId: "00000000-0000-4000-8000-000000000002",
  tenantSlug: "city-care",
  tenantName: "City Care",
  profileId: "00000000-0000-4000-8000-000000000009",
  profileVersion: 1,
  profileName: "Dispatch team",
  consoleEligible: true,
  scopeType: "FACILITY_SET" as const,
  facilityIds: [
    "00000000-0000-4000-8000-000000000003",
    "00000000-0000-4000-8000-000000000004",
  ],
  permissionCodes: ["dispatch.offer.read"],
  validUntil: future,
};
const grant = {
  grantId: "00000000-0000-4000-8000-000000000005",
  level: "PROVINCE" as const,
  purpose: "Review ambulance providers",
  permissionCodes: ["provider.review"],
  geographicUnitIds: ["00000000-0000-4000-8000-000000000006"],
  nationalScope: false,
  resourceClasses: ["provider"],
  allowsPii: false,
  allowsDocumentContent: true,
  allowsExport: false,
  allowsIntervention: false,
  expiresAt: future,
};
const contexts = { tenantAssignments: [assignment], authorityGrants: [grant] };

describe("Phase 1 hospital and operator boundaries", () => {
  it("binds only the host assignment and requires an allowed facility", () => {
    const data = {
      ...contexts,
      tenantAssignments: [
        {
          ...assignment,
          tenantSlug: "valley-care",
          permissionCodes: ["tenant.manage"],
        },
        assignment,
      ],
    };
    expect(resolveAccess(hospital, data, {}, now).kind).toBe("select");
    expect(
      resolveAccess(hospital, data, { facilityId: "unassigned" }, now).kind,
    ).toBe("select");
    expect(
      resolveAccess(
        hospital,
        data,
        { facilityId: assignment.facilityIds[0] },
        now,
      ),
    ).toMatchObject({
      kind: "allowed",
      scope: {
        kind: "tenant",
        tenantId: assignment.tenantId,
        facilityId: assignment.facilityIds[0],
      },
      permissionCodes: ["dispatch.offer.read"],
      grants: [],
      assignments: [assignment],
    });
  });

  it("never widens an empty facility set or combines two profiles", () => {
    expect(
      resolveAccess(
        hospital,
        {
          ...contexts,
          tenantAssignments: [{ ...assignment, facilityIds: [] }],
        },
        {},
        now,
      ).kind,
    ).toBe("denied");
    const second = {
      ...assignment,
      assignmentId: "different",
      scopeType: "TENANT" as const,
      facilityIds: [],
      permissionCodes: ["facility.read"],
    };
    const data = { ...contexts, tenantAssignments: [assignment, second] };
    expect(resolveAccess(hospital, data, {}, now).kind).toBe("select");
    expect(
      resolveAccess(hospital, data, { assignmentId: second.assignmentId }, now),
    ).toMatchObject({
      kind: "allowed",
      permissionCodes: ["facility.read"],
      scope: { facilityId: null },
    });
  });
  it("narrows tenant-wide access to an explicitly selected facility and rejects malformed selectors", () => {
    const data = {
      ...contexts,
      tenantAssignments: [
        { ...assignment, scopeType: "TENANT" as const, facilityIds: [] },
      ],
    };
    expect(
      resolveAccess(
        hospital,
        data,
        { facilityId: assignment.facilityIds[0] },
        now,
      ),
    ).toMatchObject({
      kind: "allowed",
      scope: {
        tenantId: assignment.tenantId,
        facilityId: assignment.facilityIds[0],
      },
    });
    expect(
      resolveAccess(hospital, data, { facilityId: "bad,selector" }, now).kind,
    ).toBe("select");
    expect(
      resolveAccess(hospital, data, { facilityId: "" }, now),
    ).toMatchObject({
      kind: "allowed",
      scope: { tenantId: assignment.tenantId, facilityId: null },
    });
  });

  it("refuses an ineligible profile even on the right host with a familiar profile name", () => {
    const assignmentWithoutConsole = {
      ...assignment,
      consoleEligible: false,
      profileName: "Facility Administrator",
    };
    expect(
      resolveAccess(
        hospital,
        { ...contexts, tenantAssignments: [assignmentWithoutConsole] },
        { facilityId: assignment.facilityIds[0] },
        now,
      ).kind,
    ).toBe("denied");
  });

  it("never selects another surface or silently switches an expired active grant", () => {
    expect(
      resolveAccess({ ...hospital, slug: "valley-care" }, contexts, {}, now)
        .kind,
    ).toBe("denied");
    expect(
      resolveAccess(platform, { ...contexts, authorityGrants: [] }, {}, now)
        .kind,
    ).toBe("denied");
    const other = {
      ...grant,
      grantId: "other",
      level: "PLATFORM" as const,
      permissionCodes: ["tenant.manage"],
      allowsPii: true,
    };
    const data = { ...contexts, authorityGrants: [other, grant] };
    expect(resolveAccess(platform, data, {}, now).kind).toBe("select");
    expect(
      resolveAccess(platform, data, { grantId: grant.grantId }, now),
    ).toMatchObject({
      kind: "allowed",
      assignments: [],
      scope: { kind: "authority", grantId: grant.grantId },
      grant,
      permissionCodes: ["provider.review"],
    });
    expect(
      resolveAccess(
        platform,
        { ...data, authorityGrants: [other, { ...grant, expiresAt: expired }] },
        { grantId: grant.grantId },
        now,
      ).kind,
    ).toBe("select");
    expect(
      resolveAccess(
        hospital,
        {
          ...contexts,
          tenantAssignments: [{ ...assignment, validUntil: expired }],
        },
        {},
        now,
      ).kind,
    ).toBe("denied");
  });

  it("requires scoped permission evidence rather than inferring rights from a name", () => {
    expect(accessContextsSchema.safeParse(contexts).success).toBe(true);
    expect(
      accessContextsSchema.safeParse({
        ...contexts,
        tenantAssignments: [{ ...assignment, permissionCodes: undefined }],
      }).success,
    ).toBe(false);
    expect(
      accessContextsSchema.safeParse({
        ...contexts,
        authorityGrants: [{ ...grant, allowsExport: "true" }],
      }).success,
    ).toBe(false);
  });
});

describe("Phase 1 login navigation", () => {
  it("restores a known protected path on the same surface without copying query strings", () => {
    expect(safeReturnTo("hospital", "/offers?filter=recent#table")).toBe(
      "/offers",
    );
    expect(safeReturnTo("hospital", "/offers/")).toBe("/offers");
    expect(loginHref("hospital", "/offers")).toBe("/login?returnTo=%2Foffers");
    expect(loginHref("platform", "/platform")).toBe("/platform/login");
  });

  it.each([
    "//other.example/path",
    "https://other.example/path",
    "/platform",
    "/onboarding?token=sample",
    "/login",
    "/not-a-screen",
    "/%2foffers",
    "/\\offers",
  ])(
    "rejects out-of-surface or unrecognized hospital destination %s",
    (path) => {
      expect(safeReturnTo("hospital", path)).toBe("/");
    },
  );

  it("rejects a hospital destination and auth loops on the operator console", () => {
    for (const path of ["/offers", "/platform/login", "/platform/../offers"])
      expect(safeReturnTo("platform", path)).toBe("/platform");
  });
});
