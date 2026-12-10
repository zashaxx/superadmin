import { z } from "zod";
import type { components } from "@/lib/api/generated";

const uuid = z.uuid();
const at = z.iso.datetime({ offset: true });
export const credentialSchema = z
  .looseObject({
    userId: uuid,
    status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
    expiresAt: at,
    invitationToken: z.string().min(1).max(512).optional(),
  })
  .transform(({ invitationToken, ...receipt }) => ({
    ...receipt,
    ...(invitationToken === undefined ? {} : { invitationToken }),
  })) satisfies z.ZodType<components["schemas"]["StaffCredentialInvitation"]>;
export const membershipSchema = z.looseObject({
  id: uuid,
  tenantId: uuid,
  userId: uuid,
  status: z.enum(["INVITED", "ACTIVE", "SUSPENDED", "ENDED"]),
  joinedAt: at,
  createdAt: at,
  updatedAt: at,
  // Collection reads omit absent dates; command receipts serialize them as null.
  endedAt: at
    .nullable()
    .optional()
    .transform((value) => value ?? null),
}) satisfies z.ZodType<components["schemas"]["MembershipResult"]>;
/** This endpoint returns the complete authorized collection and accepts no cursor. */
export const membershipCollectionSchema = z.object({
  items: z.array(membershipSchema),
  nextCursor: z.null(),
});
export const profileSchema = z.looseObject({
  id: uuid,
  ownerType: z.enum(["SYSTEM", "TENANT"]),
  name: z.string(),
  description: z.string(),
  permissionCodes: z.array(z.string()),
  active: z.boolean(),
  version: z.number().int().positive(),
  roleIds: z.array(uuid),
  staffAssignable: z.boolean(),
  scopeCeiling: z.enum([
    "SELF",
    "ASSIGNED_TRIP",
    "FACILITY_SET",
    "TENANT",
    "PROVINCE_GRANT",
    "PLATFORM_GRANT",
  ]),
  // System-profile reads omit ownership; command DTOs use a nullable owner.
  tenantId: uuid
    .nullable()
    .optional()
    .transform((value) => value ?? null),
}) satisfies z.ZodType<components["schemas"]["AccessRoleProfileDto"]>;
export const assignmentSchema = z.looseObject({
  id: uuid,
  tenantId: uuid,
  userId: uuid,
  roleProfileId: uuid,
  profileName: z.string(),
  profileVersion: z.number().int(),
  scopeType: z.enum(["TENANT", "FACILITY_SET"]),
  facilityIds: z.array(uuid),
  validFrom: at,
  validUntil: at,
  status: z.enum(["ACTIVE", "SUSPENDED", "REVOKED", "EXPIRED"]),
  version: z.number().int().positive(),
}) satisfies z.ZodType<components["schemas"]["AccessAssignmentDto"]>;
