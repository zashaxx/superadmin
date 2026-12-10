import { z } from "zod";
import type { Facility, Provider } from "../../domain/models";
import type { components } from "../../lib/api/generated";

type Wire = components["schemas"];
export const id = z.uuid();
export const version = z.number().int().positive();
const time = z.iso.datetime({ offset: true });
const date = z.iso.date();
const decimal = z.string().regex(/^(0|[1-9]\d*)$/);
const base = { id, version };
const timed = { ...base, createdAt: time, updatedAt: time };
const location = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
}) satisfies z.ZodType<Wire["Coordinates"]>;
const bookingStatus = z.enum([
  "REQUESTED",
  "SEARCHING",
  "PROVIDER_ACCEPTED",
  "ACTIVE",
  "COMPLETED",
  "CANCELLED",
  "UNFULFILLED",
]);
const tripStatus = z.enum([
  "ASSIGNED",
  "PREPARING_TO_DEPART",
  "EN_ROUTE_TO_PICKUP",
  "ARRIVED_AT_PICKUP",
  "PATIENT_ON_BOARD",
  "EN_ROUTE_TO_DESTINATION",
  "ARRIVED_AT_DESTINATION",
  "COMPLETED",
  "CANCELLED",
]);
const offerStatus = z.enum([
  "PENDING",
  "ACCEPTED",
  "DECLINED",
  "EXPIRED",
  "WITHDRAWN",
  "SUPERSEDED",
]);
export const booking = z.object({
  ...timed,
  bookingReference: z.string(),
  serviceCategory: z.string(),
  urgency: z.enum(["ROUTINE", "URGENT", "EMERGENCY"]),
  status: bookingStatus,
  pickup: location,
  searchDeadline: time,
}) satisfies z.ZodType<Wire["TenantBooking"]>;
export const offer = z.object({
  ...timed,
  facilityId: id,
  status: offerStatus,
  expiresAt: time,
  booking,
  respondedAt: time.exactOptional(),
  responseReasonCode: z.string().exactOptional(),
}) satisfies z.ZodType<Wire["TenantDispatchOffer"]>;
export const trip = z.object({
  ...timed,
  bookingId: id,
  assignmentId: id,
  tenantId: id,
  facilityId: id,
  driverId: id,
  ambulanceId: id,
  status: tripStatus,
  startedAt: time.exactOptional(),
  completedAt: time.exactOptional(),
  cancelledAt: time.exactOptional(),
  distanceMeters: decimal.exactOptional(),
  finalFare: z
    .object({
      amountMinor: decimal,
      currency: z.literal("NPR"),
      provenance: z.string(),
    })
    .exactOptional(),
}) satisfies z.ZodType<Wire["TenantTrip"]>;
const timelineFields = {
  id,
  command: z.string(),
  reasonCode: z.string(),
  reason: z.string().exactOptional(),
  aggregateVersion: version,
  occurredAt: time,
};
export const timelineEvent = z.discriminatedUnion("aggregateType", [
  z.object({
    ...timelineFields,
    aggregateType: z.literal("BOOKING"),
    fromStatus: bookingStatus.exactOptional(),
    toStatus: bookingStatus,
  }),
  z.object({
    ...timelineFields,
    aggregateType: z.literal("TRIP"),
    fromStatus: tripStatus.exactOptional(),
    toStatus: tripStatus,
  }),
]) satisfies z.ZodType<Wire["BookingTimelineEntry"]>;
export const tracking = z.union([
  z.strictObject({ tripId: id, freshness: z.literal("UNAVAILABLE") }),
  z.object({
    tripId: id,
    position: location.extend({
      accuracyMeters: z.number().nonnegative(),
      headingDegrees: z.number().exactOptional(),
      speedMetersPerSecond: z.number().exactOptional(),
    }),
    quality: z.enum(["GOOD", "REDUCED", "POOR"]),
    freshness: z.enum(["LIVE", "STALE", "UNAVAILABLE"]),
    ageSeconds: z.number().int().nonnegative(),
    sequence: decimal,
    capturedAt: time,
    receivedAt: time,
    version,
  }),
]) satisfies z.ZodType<Wire["TripTracking"]>;
export const incident = z.object({
  ...timed,
  incidentType: z.enum(["SOS", "SAFETY_CONCERN", "ROUTE_DEVIATION"]),
  severity: z.enum(["CRITICAL", "HIGH", "MEDIUM"]),
  status: z.enum(["OPEN", "ACKNOWLEDGED", "ESCALATED", "RESOLVED"]),
  escalationTier: z.number().int().min(0).max(5),
  tripId: id.exactOptional(),
  bookingId: id.exactOptional(),
  tenantId: id.exactOptional(),
  facilityId: id.exactOptional(),
  acknowledgedAt: time.exactOptional(),
  resolvedAt: time.exactOptional(),
  resolutionCode: z.string().exactOptional(),
}) satisfies z.ZodType<Wire["TenantSafetyIncident"]>;

export const ambulance = z.object({
  ...base,
  tenantId: id,
  facilityId: id,
  plateNumber: z.string(),
  category: z.string(),
  gpsQuality: z.enum(["LIVE", "LAST_KNOWN", "STALE", "UNAVAILABLE"]),
  operationalStatus: z.enum([
    "OFFLINE",
    "AVAILABLE",
    "MAINTENANCE",
    "OUT_OF_SERVICE",
    "RESERVED",
    "DISPATCHED",
  ]),
  complianceStatus: z.enum([
    "PENDING_REVIEW",
    "APPROVED",
    "NEEDS_INFORMATION",
    "REJECTED",
    "SUSPENDED",
    "EXPIRED",
  ]),
  readinessStatus: z.enum(["READY", "BLOCKED"]),
  readinessReasons: z.array(z.string()),
  readinessVersion: version,
  vin: z.string().exactOptional(),
}) satisfies z.ZodType<Wire["Ambulance"]>;
export const driver = z.object({
  ...base,
  tenantId: id,
  userId: id,
  licenceNumber: z.string(),
  licenceExpiresOn: date,
  verificationStatus: z.enum([
    "PENDING",
    "NEEDS_INFORMATION",
    "VERIFIED",
    "REJECTED",
    "EXPIRED",
  ]),
  accountStatus: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
  dutyStatus: z.enum([
    "OFF_DUTY",
    "AVAILABLE",
    "UNAVAILABLE",
    "RESERVED",
    "ON_TRIP",
  ]),
  facilityIds: z.array(id),
  eligible: z.boolean(),
  eligibilityReasons: z.array(
    z.enum([
      "VERIFICATION_NOT_VALID",
      "ACCOUNT_NOT_ACTIVE",
      "NOT_AVAILABLE_FOR_DUTY",
      "NO_ACTIVE_FACILITY_AFFILIATION",
      "DOCUMENTS_NOT_CURRENT",
      "ACTIVE_TRIP_CONFLICT",
    ]),
  ),
}) satisfies z.ZodType<Wire["Driver"]>;
export const applicationFields = z.object({
  ...base,
  applicantUserId: id,
  tenantId: id,
  facilityId: id,
  licenceNumber: z.string(),
  licenceExpiresOn: date,
  status: z.enum([
    "DRAFT",
    "SUBMITTED",
    "NEEDS_INFORMATION",
    "APPROVED",
    "REJECTED",
    "WITHDRAWN",
  ]),
});
const applicationWire = applicationFields.extend({
  submittedAt: time.nullable(),
}) satisfies z.ZodType<Wire["DriverApplication"]>;
export const application = applicationWire.transform(
  ({ applicantUserId, ...fields }) => ({ ...fields, userId: applicantUserId }),
);
export const maintenance = z.object({
  ...base,
  tenantId: id,
  facilityId: id,
  ambulanceId: id,
  maintenanceType: z.enum(["PLANNED", "UNPLANNED", "INSPECTION"]),
  status: z.enum(["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]),
  scheduledFor: time,
  notes: z.string(),
  odometerMeters: z.number().int().nonnegative().exactOptional(),
}) satisfies z.ZodType<Wire["MaintenanceRecord"]>;

const operatingStatus = z.enum(["PENDING", "ACTIVE", "SUSPENDED", "CLOSED"]);
export const provider = z
  .object({
    ...base,
    legalName: z.string(),
    displayName: z.string(),
    operatingStatus,
    registrationNumber: z.string().nullable(),
  })
  .transform(({ registrationNumber, ...fields }) => ({
    ...fields,
    ...(registrationNumber !== null && { registrationNumber }),
  })) satisfies z.ZodType<Provider>;
export const facility = z
  .object({
    ...base,
    tenantId: id,
    geographicUnitId: id,
    name: z.string(),
    facilityType: z.string(),
    operatingStatus,
    publicPhone: z.string().nullable(),
  })
  .transform(({ publicPhone, ...fields }) => ({
    ...fields,
    ...(publicPhone !== null && { publicPhone }),
  })) satisfies z.ZodType<Facility>;

const subject = z.discriminatedUnion("type", [
  z.object({ type: z.literal("USER_IDENTITY"), userId: id }),
  z.object({ type: z.literal("PROVIDER_APPLICATION"), applicationId: id }),
  z.object({ type: z.literal("DRIVER_APPLICATION"), applicationId: id }),
  z.object({ type: z.literal("DRIVER"), driverId: id }),
  z.object({ type: z.literal("AMBULANCE"), ambulanceId: id }),
  z.object({ type: z.literal("FACILITY"), facilityId: id }),
]) satisfies z.ZodType<Wire["DocumentSubject"]>;
type Subject = z.infer<typeof subject>;
function subjectId(subject: Subject): string {
  switch (subject.type) {
    case "USER_IDENTITY":
      return subject.userId;
    case "PROVIDER_APPLICATION":
    case "DRIVER_APPLICATION":
      return subject.applicationId;
    case "DRIVER":
      return subject.driverId;
    case "AMBULANCE":
      return subject.ambulanceId;
    case "FACILITY":
      return subject.facilityId;
  }
}
export const documentFields = z.object({
  ...base,
  subject,
  documentType: z.string(),
  sizeBytes: z.number().int().positive(),
  declaredMimeType: z.string(),
  uploadStatus: z.enum([
    "PENDING_UPLOAD",
    "UPLOADED",
    "QUARANTINED",
    "SCANNING",
    "READY",
    "FAILED",
    "REMOVED",
  ]),
  reviewStatus: z.enum([
    "NOT_SUBMITTED",
    "PENDING",
    "APPROVED",
    "NEEDS_INFORMATION",
    "REJECTED",
    "EXPIRED",
    "REVOKED",
  ]),
});
const documentWire = documentFields.extend({
  detectedMimeType: z.string().nullable(),
  expiresOn: date.nullable(),
}) satisfies z.ZodType<Wire["DocumentMetadata"]>;
export const hospitalDocument = documentWire.transform(
  ({ subject, detectedMimeType, declaredMimeType, expiresOn, ...fields }) => ({
    ...fields,
    subjectType: subject.type,
    subjectId: subjectId(subject),
    mimeType: detectedMimeType ?? declaredMimeType,
    ...(expiresOn !== null && { expiresOn }),
  }),
);

const roleFields = z.object({
  ...base,
  ownerType: z.enum(["SYSTEM", "TENANT"]),
  name: z.string(),
  description: z.string(),
  permissionCodes: z.array(z.string()),
  active: z.boolean(),
  tenantId: id.exactOptional(),
}) satisfies z.ZodType<Wire["AccessRole"]>;
export const role = roleFields.transform((row) => ({
  ...row,
  status: row.active ? "ACTIVE" : "RETIRED",
}));
export const roleProfileFields = roleFields.extend({
  roleIds: z.array(id),
  staffAssignable: z.boolean(),
  scopeCeiling: z.enum([
    "SELF",
    "ASSIGNED_TRIP",
    "FACILITY_SET",
    "TENANT",
    "PROVINCE_GRANT",
    "PLATFORM_GRANT",
  ]),
}) satisfies z.ZodType<Wire["AccessRoleProfile"]>;
export const roleProfile = roleProfileFields.transform((row) => ({
  ...row,
  status: row.active ? "ACTIVE" : "RETIRED",
}));
export const assignmentFields = z.object({
  ...base,
  tenantId: id,
  userId: id,
  roleProfileId: id,
  profileName: z.string(),
  profileVersion: z.number().int(),
  scopeType: z.enum(["TENANT", "FACILITY_SET"]),
  facilityIds: z.array(id),
  validFrom: time,
  validUntil: time,
  status: z.enum(["ACTIVE", "SUSPENDED", "REVOKED", "EXPIRED"]),
}) satisfies z.ZodType<Wire["AccessAssignmentDto"]>;
export const assignment = assignmentFields.transform((row) => ({
  ...row,
  roleProfileName: row.profileName,
}));
