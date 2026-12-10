import { z } from "zod";
import type { components, operations } from "./generated";

type Dto = components["schemas"];
type Body<Op extends keyof operations> = operations[Op] extends {
  requestBody: { content: { "application/json": infer Value } };
}
  ? Value
  : never;
// Zod models absent optional keys as undefined; JSON serialization omits them.
// Required fields and enum values still come from generated wire contracts.
type RequestShape<T> = T extends readonly (infer Item)[]
  ? RequestShape<Item>[]
  : T extends object
    ? {
        [K in keyof T]:
          | RequestShape<T[K]>
          | (Pick<T, K> extends Required<Pick<T, K>> ? never : undefined);
      }
    : T;
type Contracts = {
  authorityGrant: Dto["AuthorityGrantCreationDto"];
  revocation: Dto["RevocationDto"];
  status: Dto["UserStatusDto"];
  adminSessionRevocation: Dto["AdminSessionRevocationDto"];
  bootstrap: Dto["BootstrapCredentialDto"];
  reason: Dto["ReasonDto"];
  providerApproval: Dto["ProviderApprovalDto"];
  message: Dto["MessageDto"];
  ticketTransition: Dto["TicketTransitionDto"];
  documentReview: Dto["DocumentReviewDto"];
  ambulanceReview: Dto["AmbulanceComplianceReviewDto"];
  membershipInvitation: Dto["MembershipInvitationDto"];
  membershipTransition: Dto["MembershipTransitionDto"];
  role: Dto["RoleMutationDto"];
  roleProfile: Dto["RoleProfileMutationDto"];
  assignment: Dto["AssignmentCreationDto"];
  staffCredential: Dto["StaffCredentialProvisionDto"];
  preferences: Dto["PreferencesDto"];
  totpEnrollment: Dto["TotpEnrollmentDto"];
  sessionRevocations: Dto["SessionRevocationsDto"];
  offerAcceptance: Dto["OfferAcceptanceDto"];
  reasonCommand: Dto["ReasonCommandDto"];
  tripTransition: Dto["TripTransitionDto"];
  tripCompletion: Dto["TripCompletionDto"];
  tripCancellation: Dto["TripCancellationDto"];
  incidentTransition: Dto["SafetyIncidentTransitionDto"];
  incidentEscalation: Dto["SafetyIncidentEscalationDto"];
  cash: Dto["CashDto"];
  uploadCreation: Dto["DocumentUploadCreationDto"];
  driverAccountStatus: Dto["DriverAccountStatusChangeDto"];
  driverDutyStatus: Dto["DriverDutyStatusChangeDto"];
  ambulance: Dto["AmbulanceMutationDto"];
  ambulanceUpdate: Dto["AmbulanceUpdateDto"];
  ambulanceStatus: Dto["AmbulanceOperationalStatusChangeDto"];
  maintenance: Dto["MaintenanceCreationDto"];
  equipment: Dto["EquipmentUpsertDto"];
  reassignment: Dto["ReassignmentCommandDto"];
  tenantEdit: Body<"AuthorityTenantsController_edit">;
  slugReservation: Body<"AuthorityTenantsController_reserveSlug">;
  branding: Body<"AuthorityTenantsController_replaceBranding">;
  settings: Body<"AuthorityTenantsController_replaceSettings">;
  lifecycle: Body<"AuthorityTenantsController_suspend">;
};

const id = z.uuid();
const timestamp = z.iso.datetime({ offset: true });
const reason = z
  .string()
  .min(3)
  .max(1024)
  .regex(/^[^<>\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u);
const shortReason = z.string().min(3).max(512);
const code = z.string().regex(/^[A-Z][A-Z0-9_]{1,95}$/);
const moneyMinor = z.string().regex(/^(0|[1-9][0-9]{0,18})$/);

const schemas = {
  authorityGrant: z.strictObject({
    subjectUserId: id,
    roleProfileId: id,
    level: z.enum(["PROVINCE", "PLATFORM"]),
    nationalScope: z.boolean(),
    purpose: z.string().min(3).max(512),
    humanReason: z.string().min(3).max(1024),
    validFrom: timestamp,
    expiresAt: timestamp,
    permissionCodes: z.array(z.string()).min(1).max(128),
    resourceClasses: z.array(z.string()).min(1).max(64),
    geographicUnitIds: z.array(id).max(32),
    allowsPii: z.boolean(),
    allowsDocumentContent: z.boolean(),
    allowsExport: z.boolean(),
    allowsIntervention: z.boolean(),
  }),
  revocation: z.strictObject({ reason: z.string().min(3).max(512) }),
  status: z.strictObject({
    status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
    reason: z.string().min(3).max(500),
  }),
  adminSessionRevocation: z.strictObject({
    reason: z.string().min(3).max(500),
  }),
  bootstrap: z.strictObject({
    reason: z.string().min(3).max(500),
    identifier: z.string().min(3).max(320).optional(),
  }),
  reason: z.strictObject({ reason }),
  providerApproval: z.strictObject({
    reason: z.string().min(3).max(1024),
    slug: z
      .string()
      .min(3)
      .max(63)
      .regex(/^(?!.*--)[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/)
      .optional(),
  }),
  message: z.strictObject({ message: z.string().max(4000).regex(/\S/) }),
  ticketTransition: z.discriminatedUnion("action", [
    z.strictObject({
      action: z.literal("START"),
      resolutionCode: z
        .string()
        .regex(/^[A-Z][A-Z0-9_]{2,63}$/)
        .optional(),
    }),
    z.strictObject({
      action: z.literal("RESOLVE"),
      resolutionCode: z.string().regex(/^[A-Z][A-Z0-9_]{2,63}$/),
    }),
  ]),
  documentReview: z.strictObject({
    decision: z.enum(["APPROVED", "NEEDS_INFORMATION", "REJECTED", "REVOKED"]),
    reason: z.string().min(3).max(1024),
  }),
  ambulanceReview: z.strictObject({
    status: z.enum([
      "APPROVED",
      "NEEDS_INFORMATION",
      "REJECTED",
      "SUSPENDED",
      "EXPIRED",
    ]),
    reason: z.string().min(3).max(1024),
  }),
  tenantEdit: z.strictObject({
    reason,
    legalName: z.string().min(2).max(256).optional(),
    displayName: z.string().min(2).max(160).optional(),
  }),
  slugReservation: z.strictObject({
    reason,
    slug: z.string().min(3).max(63),
  }),
  branding: z.strictObject({
    reason,
    branding: z.strictObject({
      displayName: z.string().min(1).max(160).optional(),
      logoUrl: z
        .url({ protocol: /^https$/ })
        .max(512)
        .optional(),
      primaryColor: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
      accentColor: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
      supportEmail: z.email().max(254).optional(),
      supportPhone: z
        .string()
        .regex(/^\+[1-9]\d{6,14}$/)
        .optional(),
      loginMessage: reason.min(1).max(500).optional(),
    }),
  }),
  settings: z.strictObject({
    reason,
    settings: z.strictObject({
      timezone: z.string().max(100).optional(),
      locale: z.enum(["en-NP", "ne-NP"]).optional(),
      features: z
        .strictObject({ customLoginMessage: z.boolean().optional() })
        .optional(),
      limits: z
        .strictObject({
          loginMessageMaxLength: z.number().int().min(1).max(500).optional(),
        })
        .optional(),
    }),
  }),
  lifecycle: z.strictObject({ reason, requestId: id.optional() }),
  membershipInvitation: z.strictObject({
    userId: id,
    reason: shortReason,
    identifier: z.string().max(320).optional(),
  }),
  membershipTransition: z.strictObject({ reason: shortReason }),
  role: z.strictObject({
    name: z.string().min(2).max(160),
    description: z.string().min(3).max(512),
    reason: shortReason,
    permissionCodes: z
      .array(z.string().regex(/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)+$/))
      .min(1)
      .max(128),
  }),
  roleProfile: z.strictObject({
    name: z.string().min(2).max(160),
    description: z.string().min(3).max(512),
    scopeCeiling: z.enum([
      "SELF",
      "ASSIGNED_TRIP",
      "FACILITY_SET",
      "TENANT",
      "PROVINCE_GRANT",
      "PLATFORM_GRANT",
    ]),
    roleIds: z.array(id).min(1).max(64),
    reason: shortReason,
  }),
  assignment: z.strictObject({
    userId: id,
    roleProfileId: id,
    scopeType: z.enum(["TENANT", "FACILITY_SET"]),
    facilityIds: z.array(id).max(128),
    validFrom: timestamp,
    validUntil: timestamp,
    reason: shortReason,
  }),
  staffCredential: z.strictObject({
    identifier: z.string().min(3).max(320),
    reason: z.string().min(3).max(500),
  }),
  preferences: z.strictObject({
    bookingUpdates: z.boolean(),
    tripUpdates: z.boolean(),
    supportUpdates: z.boolean(),
    marketing: z.boolean(),
  }),
  totpEnrollment: z.strictObject({ label: z.string().min(2).max(160) }),
  sessionRevocations: z.strictObject({ scope: z.enum(["OTHERS", "ALL"]) }),
  offerAcceptance: z.strictObject({ driverId: id, ambulanceId: id }),
  reasonCommand: z.strictObject({
    reasonCode: z.string().regex(/^[A-Z][A-Z_]{1,127}$/),
    reason: z.string().min(3).max(1024),
  }),
  tripTransition: z.strictObject({
    reasonCode: code,
    reason: z.string().min(3).max(1024).optional(),
    pickupOdometerMeters: z
      .string()
      .regex(/^(0|[1-9][0-9]{0,18})$/)
      .optional(),
  }),
  tripCompletion: z.strictObject({
    reasonCode: code,
    distanceMeters: moneyMinor,
    finalFareMinor: moneyMinor,
    finalFareCurrency: z.literal("NPR"),
    finalFareProvenance: code,
    reason: z.string().min(3).max(1024).optional(),
    pickupOdometerMeters: moneyMinor.optional(),
    completionOdometerMeters: moneyMinor.optional(),
  }),
  tripCancellation: z.strictObject({
    reasonCode: code,
    reason: z.string().min(3).max(1024),
    expectedBookingVersion: z.number().int().min(1),
  }),
  incidentTransition: z.strictObject({
    outcomeCode: code,
    targetTier: z.number().int().min(1).max(5).optional(),
    reason: z.string().min(3).max(1024).optional(),
  }),
  incidentEscalation: z.strictObject({
    outcomeCode: code,
    targetTier: z.number().int().min(1).max(5),
    reason: z.string().min(3).max(1024).optional(),
  }),
  cash: z.strictObject({ amountMinor: moneyMinor }),
  uploadCreation: z.strictObject({
    subjectType: z.enum([
      "USER_IDENTITY",
      "PROVIDER_APPLICATION",
      "DRIVER_APPLICATION",
      "DRIVER",
      "AMBULANCE",
      "FACILITY",
    ]),
    subjectId: id,
    documentType: z.string().regex(/^[A-Z][A-Z0-9_]{1,95}$/),
    sha256: z.string().regex(/^[a-fA-F0-9]{64}$/),
    sizeBytes: z.number().int().min(1).max(15_728_640),
    mimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
    expiresOn: z.iso.date().optional(),
  }),
  driverAccountStatus: z.strictObject({
    status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
    reason: z.string().min(3).max(1024),
  }),
  driverDutyStatus: z.strictObject({
    status: z.enum(["OFF_DUTY", "AVAILABLE", "UNAVAILABLE"]),
    reason: z.string().min(3).max(1024),
  }),
  ambulance: z.strictObject({
    plateNumber: z.string().regex(/^[A-Za-z0-9 -]{3,32}$/),
    category: z.string().regex(/^[A-Z][A-Z0-9_]{1,95}$/),
    facilityId: id,
    vin: z.string().min(5).max(64).optional(),
  }),
  ambulanceUpdate: z.strictObject({
    plateNumber: z.string().regex(/^[A-Za-z0-9 -]{3,32}$/),
    category: z.string().regex(/^[A-Z][A-Z0-9_]{1,95}$/),
    vin: z.string().min(5).max(64).optional(),
  }),
  ambulanceStatus: z.strictObject({
    status: z.enum(["OFFLINE", "AVAILABLE", "MAINTENANCE", "OUT_OF_SERVICE"]),
    reason: z.string().min(3).max(1024),
  }),
  maintenance: z.strictObject({
    maintenanceType: z.enum(["PLANNED", "UNPLANNED", "INSPECTION"]),
    status: z.enum(["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
    scheduledFor: timestamp,
    notes: z.string().min(3).max(2048),
    odometerMeters: z
      .number()
      .int()
      .min(0)
      .max(Number.MAX_SAFE_INTEGER)
      .optional(),
  }),
  equipment: z.strictObject({
    equipmentType: z.string().regex(/^[A-Z][A-Z0-9_]{1,95}$/),
    required: z.boolean(),
    present: z.boolean(),
    expiresOn: z.iso.date().optional(),
  }),
  reassignment: z.strictObject({
    reasonCode: z.string().regex(/^[A-Z][A-Z_]{1,127}$/),
    reason: z.string().min(3).max(1024).optional(),
  }),
} satisfies { [K in keyof Contracts]: z.ZodType<RequestShape<Contracts[K]>> };

type SchemaName = keyof typeof schemas;
type Method = "POST" | "PUT" | "PATCH" | "DELETE";
const routes: readonly {
  method: Method;
  path: RegExp;
  schema: SchemaName;
}[] = [
  { method: "POST", path: /^\/authority\/grants$/, schema: "authorityGrant" },
  {
    method: "POST",
    path: /^\/authority\/grants\/[^/]+\/(?:approval|revocation)$/,
    schema: "revocation",
  },
  {
    method: "POST",
    path: /^\/authority\/users\/[^/]+\/status$/,
    schema: "status",
  },
  {
    method: "POST",
    path: /^\/authority\/users\/[^/]+\/session-revocations$/,
    schema: "adminSessionRevocation",
  },
  {
    method: "POST",
    path: /^\/authority\/tenants\/[^/]+\/staff-credentials$/,
    schema: "bootstrap",
  },
  {
    method: "POST",
    path: /^\/authority\/provider-applications\/[^/]+\/(?:information-requests|recommendations|rejections)$/,
    schema: "reason",
  },
  {
    method: "POST",
    path: /^\/authority\/provider-applications\/[^/]+\/approvals$/,
    schema: "providerApproval",
  },
  {
    method: "POST",
    path: /^\/authority\/support\/tickets\/[^/]+\/messages$/,
    schema: "message",
  },
  {
    method: "POST",
    path: /^\/authority\/support\/tickets\/[^/]+\/transitions$/,
    schema: "ticketTransition",
  },
  {
    method: "POST",
    path: /^\/authority\/documents\/[^/]+\/reviews$/,
    schema: "documentReview",
  },
  {
    method: "POST",
    path: /^\/authority\/ambulances\/[^/]+\/compliance-reviews$/,
    schema: "ambulanceReview",
  },
  {
    method: "PATCH",
    path: /^\/authority\/tenants\/[^/]+$/,
    schema: "tenantEdit",
  },
  {
    method: "PUT",
    path: /^\/authority\/tenants\/[^/]+\/slug$/,
    schema: "slugReservation",
  },
  {
    method: "PUT",
    path: /^\/authority\/tenants\/[^/]+\/branding$/,
    schema: "branding",
  },
  {
    method: "PUT",
    path: /^\/authority\/tenants\/[^/]+\/settings$/,
    schema: "settings",
  },
  {
    method: "POST",
    path: /^\/authority\/tenants\/[^/]+\/provisioning-checks$/,
    schema: "reason",
  },
  {
    method: "POST",
    path: /^\/authority\/tenants\/[^/]+\/(?:suspensions|reactivations)$/,
    schema: "lifecycle",
  },
  {
    method: "POST",
    path: /^\/tenant\/memberships\/invitations$/,
    schema: "membershipInvitation",
  },
  {
    method: "POST",
    path: /^\/tenant\/memberships\/[^/]+\/(?:activation|suspension|end|reinstatement)$/,
    schema: "membershipTransition",
  },
  { method: "POST", path: /^\/tenant\/access\/roles$/, schema: "role" },
  { method: "PATCH", path: /^\/tenant\/access\/roles\/[^/]+$/, schema: "role" },
  {
    method: "POST",
    path: /^\/tenant\/access\/roles\/[^/]+\/retirement$/,
    schema: "revocation",
  },
  {
    method: "POST",
    path: /^\/tenant\/access\/role-profiles$/,
    schema: "roleProfile",
  },
  {
    method: "PATCH",
    path: /^\/tenant\/access\/role-profiles\/[^/]+$/,
    schema: "roleProfile",
  },
  {
    method: "POST",
    path: /^\/tenant\/access\/role-profiles\/[^/]+\/retirement$/,
    schema: "revocation",
  },
  {
    method: "POST",
    path: /^\/tenant\/access\/assignments$/,
    schema: "assignment",
  },
  {
    method: "POST",
    path: /^\/tenant\/access\/assignments\/[^/]+\/revocation$/,
    schema: "revocation",
  },
  {
    method: "POST",
    path: /^\/tenant\/users\/[^/]+\/status$/,
    schema: "status",
  },
  {
    method: "POST",
    path: /^\/tenant\/users\/[^/]+\/session-revocations$/,
    schema: "adminSessionRevocation",
  },
  {
    method: "POST",
    path: /^\/tenant\/staff-credentials$/,
    schema: "staffCredential",
  },
  {
    method: "POST",
    path: /^\/tenant\/users\/[^/]+\/credential-resets$/,
    schema: "adminSessionRevocation",
  },
  {
    method: "POST",
    path: /^\/tenant\/bookings\/[^/]+\/reassignment$/,
    schema: "reassignment",
  },
  {
    method: "POST",
    path: /^\/tenant\/dispatch-offers\/[^/]+\/acceptance$/,
    schema: "offerAcceptance",
  },
  {
    method: "POST",
    path: /^\/tenant\/dispatch-offers\/[^/]+\/decline$/,
    schema: "reasonCommand",
  },
  {
    method: "POST",
    path: /^\/tenant\/trips\/[^/]+\/(?:preparation|departure-to-pickup|arrival-at-pickup|patient-boarding|departure-to-destination|arrival-at-destination)$/,
    schema: "tripTransition",
  },
  {
    method: "POST",
    path: /^\/tenant\/trips\/[^/]+\/completion$/,
    schema: "tripCompletion",
  },
  {
    method: "POST",
    path: /^\/tenant\/trips\/[^/]+\/cancellation$/,
    schema: "tripCancellation",
  },
  {
    method: "POST",
    path: /^\/tenant\/safety-incidents\/[^/]+\/(?:acknowledgements|resolution)$/,
    schema: "incidentTransition",
  },
  {
    method: "POST",
    path: /^\/tenant\/safety-incidents\/[^/]+\/escalations$/,
    schema: "incidentEscalation",
  },
  {
    method: "POST",
    path: /^\/tenant\/trips\/[^/]+\/cash-collections$/,
    schema: "cash",
  },
  {
    method: "POST",
    path: /^\/tenant\/support\/tickets\/[^/]+\/messages$/,
    schema: "message",
  },
  {
    method: "POST",
    path: /^\/tenant\/support\/tickets\/[^/]+\/transitions$/,
    schema: "ticketTransition",
  },
  { method: "POST", path: /^\/tenant\/uploads$/, schema: "uploadCreation" },
  {
    method: "POST",
    path: /^\/tenant\/documents\/[^/]+\/reviews$/,
    schema: "documentReview",
  },
  {
    method: "POST",
    path: /^\/tenant\/driver-applications\/[^/]+\/(?:information-requests|rejections|approvals)$/,
    schema: "reason",
  },
  {
    method: "POST",
    path: /^\/tenant\/drivers\/[^/]+\/account-status-changes$/,
    schema: "driverAccountStatus",
  },
  {
    method: "POST",
    path: /^\/tenant\/drivers\/[^/]+\/duty-status-changes$/,
    schema: "driverDutyStatus",
  },
  { method: "POST", path: /^\/tenant\/ambulances$/, schema: "ambulance" },
  {
    method: "PATCH",
    path: /^\/tenant\/ambulances\/[^/]+$/,
    schema: "ambulanceUpdate",
  },
  {
    method: "POST",
    path: /^\/tenant\/ambulances\/[^/]+\/operational-status-changes$/,
    schema: "ambulanceStatus",
  },
  {
    method: "POST",
    path: /^\/tenant\/ambulances\/[^/]+\/maintenance-records$/,
    schema: "maintenance",
  },
  {
    method: "PUT",
    path: /^\/tenant\/ambulances\/[^/]+\/equipment$/,
    schema: "equipment",
  },
  {
    method: "POST",
    path: /^\/me\/session-revocations$/,
    schema: "sessionRevocations",
  },
  {
    method: "POST",
    path: /^\/me\/mfa\/totp-enrollments$/,
    schema: "totpEnrollment",
  },
  {
    method: "PUT",
    path: /^\/me\/notification-preferences$/,
    schema: "preferences",
  },
];

const noBodyWrites: readonly { method: Method; path: RegExp }[] = [
  { method: "POST", path: /^\/auth\/mfa-challenges$/ },
  { method: "POST", path: /^\/tenant\/uploads\/[^/]+\/finalization$/ },
  { method: "DELETE", path: /^\/auth\/sessions\/current$/ },
  { method: "DELETE", path: /^\/me\/sessions\/[^/]+$/ },
  { method: "PUT", path: /^\/me\/notifications\/[^/]+\/read$/ },
];

export function validateRequestBody(
  path: string,
  method: Method,
  body: unknown,
): { valid: true; serialized?: string } | { valid: false } {
  const route = routes.find(
    (candidate) => candidate.method === method && candidate.path.test(path),
  );
  if (route) {
    const parsed = schemas[route.schema].safeParse(body);
    return parsed.success
      ? { valid: true, serialized: JSON.stringify(parsed.data) }
      : { valid: false };
  }
  if (
    noBodyWrites.some(
      (candidate) => candidate.method === method && candidate.path.test(path),
    )
  )
    return body === undefined ? { valid: true } : { valid: false };
  return { valid: false };
}
