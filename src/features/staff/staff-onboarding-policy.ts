import type { components } from "@/lib/api/generated";

type Profile = components["schemas"]["AccessRoleProfileDto"];
type Membership = components["schemas"]["MembershipResult"];
type Assignment = components["schemas"]["AccessAssignmentDto"];

export function isStaffAssignableProfile(
  profile: Pick<
    Profile,
    "ownerType" | "staffAssignable" | "active" | "scopeCeiling"
  >,
): boolean {
  return (
    profile.ownerType === "SYSTEM" &&
    profile.staffAssignable &&
    profile.active &&
    profile.scopeCeiling === "FACILITY_SET"
  );
}

export function isStaffOnboardingComplete(
  membership: Pick<Membership, "tenantId" | "userId" | "status">,
  assignment: Pick<
    Assignment,
    | "tenantId"
    | "userId"
    | "roleProfileId"
    | "scopeType"
    | "facilityIds"
    | "status"
    | "validFrom"
    | "validUntil"
  >,
  expected: {
    tenantId: string;
    userId: string;
    profileId: string;
    facilityId: string;
    now?: number;
  },
): boolean {
  return (
    membership.tenantId === expected.tenantId &&
    assignment.tenantId === expected.tenantId &&
    membership.status === "ACTIVE" &&
    Date.parse(assignment.validFrom) <= (expected.now ?? Date.now()) &&
    Date.parse(assignment.validUntil) > (expected.now ?? Date.now()) &&
    membership.userId === expected.userId &&
    assignment.status === "ACTIVE" &&
    assignment.userId === expected.userId &&
    assignment.roleProfileId === expected.profileId &&
    assignment.scopeType === "FACILITY_SET" &&
    assignment.facilityIds.length === 1 &&
    assignment.facilityIds[0] === expected.facilityId
  );
}
