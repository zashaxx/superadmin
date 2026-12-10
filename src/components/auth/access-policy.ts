import { z } from "zod";
import type { RequestScope } from "@/lib/api/console-client";
import type { components } from "@/lib/api/generated";
import type { TenantBranding } from "@/lib/host/public-branding";

export type ConsoleEntry =
  | { surface: "hospital"; slug: string; branding?: TenantBranding }
  | { surface: "platform" };

type Schemas = components["schemas"];
const expires = z.iso.datetime({ offset: true });
export const profileSchema = z.object({
  id: z.uuid(),
  status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
  assurance: z.enum(["AAL1", "AAL2"]),
  assuranceExpiresAt: expires.nullable(),
}) satisfies z.ZodType<
  Pick<
    Schemas["MeProfileDto"],
    "id" | "status" | "assurance" | "assuranceExpiresAt"
  >
>;

const codes = z.array(z.string().min(1));
const assignmentSchema = z.object({
  assignmentId: z.uuid(),
  tenantId: z.uuid(),
  tenantName: z.string(),
  tenantSlug: z.string().nullable(),
  profileId: z.uuid(),
  profileVersion: z.number().int(),
  profileName: z.string(),
  consoleEligible: z.boolean().default(false),
  scopeType: z.enum(["TENANT", "FACILITY_SET"]),
  facilityIds: z.array(z.uuid()),
  permissionCodes: codes,
  validUntil: expires,
}) satisfies z.ZodType<Schemas["TenantAssignmentDto"]>;
const grantSchema = z.object({
  grantId: z.uuid(),
  level: z.enum(["PLATFORM", "PROVINCE"]),
  purpose: z.string(),
  permissionCodes: codes,
  geographicUnitIds: z.array(z.uuid()),
  nationalScope: z.boolean(),
  resourceClasses: codes,
  allowsPii: z.boolean(),
  allowsDocumentContent: z.boolean(),
  allowsExport: z.boolean(),
  allowsIntervention: z.boolean(),
  expiresAt: expires,
}) satisfies z.ZodType<Schemas["AuthorityGrantSummaryDto"]>;
export const accessContextsSchema = z.object({
  tenantAssignments: z.array(assignmentSchema),
  authorityGrants: z.array(grantSchema),
}) satisfies z.ZodType<Schemas["AccessContextsDto"]>;
export type Assignment = Schemas["TenantAssignmentDto"];
export type Grant = Schemas["AuthorityGrantSummaryDto"];
export type AccessContexts = Schemas["AccessContextsDto"];
export type WorkspaceScope = Extract<
  RequestScope,
  { kind: "tenant" | "authority" }
>;

export interface Selection {
  assignmentId?: string | undefined;
  facilityId?: string | undefined;
  grantId?: string | undefined;
}

interface Choices {
  assignments: readonly Assignment[];
  grants: readonly Grant[];
  assignment?: Assignment;
  grant?: Grant;
}
export type AccessDecision = Choices &
  (
    | { kind: "select" | "denied" }
    | {
        kind: "allowed";
        scope: WorkspaceScope;
        permissionCodes: readonly string[];
      }
  );

function selected<T>(
  items: readonly T[],
  id: string | undefined,
  key: (item: T) => string,
) {
  if (id !== undefined) return items.find((item) => key(item) === id);
  return items.length === 1 ? items[0] : undefined;
}

export function resolveAccess(
  entry: ConsoleEntry,
  contexts: AccessContexts,
  selection: Selection,
  now: number,
): AccessDecision {
  if (entry.surface === "platform") {
    const grants = contexts.authorityGrants.filter(
      (grant) => Date.parse(grant.expiresAt) > now,
    );
    const grant = selected(grants, selection.grantId, (item) => item.grantId);
    if (!grant)
      return {
        kind: grants.length ? "select" : "denied",
        grants,
        assignments: [],
      };
    return {
      kind: "allowed",
      grant,
      grants,
      assignments: [],
      permissionCodes: grant.permissionCodes,
      scope: { kind: "authority", grantId: grant.grantId },
    };
  }

  const assignments = contexts.tenantAssignments.filter(
    (item) =>
      item.tenantSlug === entry.slug &&
      item.consoleEligible &&
      Date.parse(item.validUntil) > now &&
      (item.scopeType === "TENANT" || item.facilityIds.length > 0),
  );
  const assignment = selected(
    assignments,
    selection.assignmentId,
    (item) => item.assignmentId,
  );
  if (!assignment)
    return {
      kind: assignments.length ? "select" : "denied",
      assignments,
      grants: [],
    };
  const choices = { assignment, assignments, grants: [] };
  const facilityId =
    assignment.scopeType === "FACILITY_SET"
      ? selected(assignment.facilityIds, selection.facilityId, (id) => id)
      : selection.facilityId === undefined || selection.facilityId === ""
        ? null
        : z.uuid().safeParse(selection.facilityId).data;
  if (facilityId === undefined) return { ...choices, kind: "select" };
  return {
    ...choices,
    kind: "allowed",
    permissionCodes: assignment.permissionCodes,
    scope: { kind: "tenant", tenantId: assignment.tenantId, facilityId },
  };
}
