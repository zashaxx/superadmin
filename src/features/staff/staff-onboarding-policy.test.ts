import { describe, expect, it } from "vitest";
import type { components } from "@/lib/api/generated";
import {
  isStaffAssignableProfile,
  isStaffOnboardingComplete,
} from "./staff-onboarding-policy";

const profile = {
  id: "11111111-1111-4111-8111-111111111111",
  ownerType: "SYSTEM",
  name: "Facility Dispatcher",
  description: "Dispatch operations",
  roleIds: [],
  permissionCodes: ["dispatch.offer.read"],
  version: 1,
  active: true,
  staffAssignable: true,
  scopeCeiling: "FACILITY_SET",
} satisfies Pick<
  components["schemas"]["AccessRoleProfileDto"],
  | "id"
  | "ownerType"
  | "name"
  | "description"
  | "roleIds"
  | "permissionCodes"
  | "version"
  | "active"
  | "staffAssignable"
  | "scopeCeiling"
>;

const membership = {
  id: "22222222-2222-4222-8222-222222222222",
  tenantId: "33333333-3333-4333-8333-333333333333",
  userId: "44444444-4444-4444-8444-444444444444",
  status: "ACTIVE",
  joinedAt: "2026-01-01T00:00:00Z",
  createdAt: "2026-01-01T00:00:00Z",
  updatedAt: "2026-01-01T00:00:00Z",
  endedAt: null,
} satisfies Pick<
  components["schemas"]["MembershipResult"],
  | "id"
  | "tenantId"
  | "userId"
  | "status"
  | "joinedAt"
  | "createdAt"
  | "updatedAt"
  | "endedAt"
>;

const facilityId = "66666666-6666-4666-8666-666666666666";

const assignment = {
  id: "55555555-5555-4555-8555-555555555555",
  tenantId: membership.tenantId,
  userId: membership.userId,
  roleProfileId: profile.id,
  profileName: profile.name,
  profileVersion: profile.version,
  scopeType: "FACILITY_SET",
  facilityIds: [facilityId],
  validFrom: "2026-01-01T00:00:00Z",
  validUntil: "2027-01-01T00:00:00Z",
  status: "ACTIVE",
  version: 1,
} satisfies components["schemas"]["AccessAssignmentDto"];

describe("staff onboarding policy", () => {
  it("offers only active system-owned facility-set profiles on the staff allowlist", () => {
    expect(isStaffAssignableProfile(profile)).toBe(true);
    expect(isStaffAssignableProfile({ ...profile, ownerType: "TENANT" })).toBe(
      false,
    );
    expect(isStaffAssignableProfile({ ...profile, active: false })).toBe(false);
    expect(
      isStaffAssignableProfile({ ...profile, staffAssignable: false }),
    ).toBe(false);
    expect(
      isStaffAssignableProfile({ ...profile, scopeCeiling: "TENANT" }),
    ).toBe(false);
  });

  it("requires the matching active membership and facility assignment before setup is complete", () => {
    expect(
      isStaffOnboardingComplete(membership, assignment, {
        now: Date.parse("2026-12-10T00:00:00Z"),
        tenantId: membership.tenantId,
        userId: membership.userId,
        profileId: profile.id,
        facilityId,
      }),
    ).toBe(true);
    expect(
      isStaffOnboardingComplete(
        { ...membership, status: "INVITED" },
        assignment,
        {
          now: Date.parse("2026-12-10T00:00:00Z"),
          tenantId: membership.tenantId,
          userId: membership.userId,
          profileId: profile.id,
          facilityId,
        },
      ),
    ).toBe(false);
    expect(
      isStaffOnboardingComplete(membership, assignment, {
        tenantId: membership.tenantId,
        userId: "77777777-7777-4777-8777-777777777777",
        profileId: profile.id,
        facilityId,
      }),
    ).toBe(false);
    expect(
      isStaffOnboardingComplete(membership, assignment, {
        now: Date.parse("2026-12-10T00:00:00Z"),
        tenantId: membership.tenantId,
        userId: membership.userId,
        profileId: profile.id,
        facilityId: "88888888-8888-4888-8888-888888888888",
      }),
    ).toBe(false);
    expect(
      isStaffOnboardingComplete(
        membership,
        { ...assignment, status: "SUSPENDED" },
        {
          tenantId: membership.tenantId,
          userId: membership.userId,
          profileId: profile.id,
          facilityId,
          now: Date.parse("2026-12-10T00:00:00Z"),
        },
      ),
    ).toBe(false);
    expect(
      isStaffOnboardingComplete(
        membership,
        {
          ...assignment,
          facilityIds: [facilityId, "88888888-8888-4888-8888-888888888888"],
        },
        {
          tenantId: membership.tenantId,
          userId: membership.userId,
          profileId: profile.id,
          facilityId,
          now: Date.parse("2026-12-10T00:00:00Z"),
        },
      ),
    ).toBe(false);
    for (const invalid of [
      { ...assignment, tenantId: "88888888-8888-4888-8888-888888888888" },
      { ...assignment, validFrom: "2026-12-11T00:00:00Z" },
      { ...assignment, validUntil: "2026-12-10T00:00:00Z" },
    ]) {
      expect(
        isStaffOnboardingComplete(membership, invalid, {
          tenantId: membership.tenantId,
          userId: membership.userId,
          profileId: profile.id,
          facilityId,
          now: Date.parse("2026-12-10T00:00:00Z"),
        }),
      ).toBe(false);
    }
  });
});
