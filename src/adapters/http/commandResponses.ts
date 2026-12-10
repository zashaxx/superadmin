import { z } from "zod";
import type { components } from "../../lib/api/generated";
import * as schemas from "./hospitalSchemas";

type Wire = components["schemas"];
const id = z.uuid();
const version = z.number().int().positive();
const at = z.iso.datetime({ offset: true });
const date = z.iso.date();
const decimal = z.string().regex(/^(0|[1-9][0-9]*)$/);
const subject = z.discriminatedUnion("type", [
  z.object({ type: z.literal("USER_IDENTITY"), userId: id }),
  z.object({ type: z.literal("PROVIDER_APPLICATION"), applicationId: id }),
  z.object({ type: z.literal("DRIVER_APPLICATION"), applicationId: id }),
  z.object({ type: z.literal("DRIVER"), driverId: id }),
  z.object({ type: z.literal("AMBULANCE"), ambulanceId: id }),
  z.object({ type: z.literal("FACILITY"), facilityId: id }),
]) satisfies z.ZodType<Wire["DocumentSubject"]>;
const documentFields = {
  id,
  version,
  subject,
  documentType: z.string(),
  sizeBytes: z.number().int().nonnegative(),
  declaredMimeType: z.string(),
  linkId: id,
  reviewStatus: z.enum([
    "NOT_SUBMITTED",
    "PENDING",
    "APPROVED",
    "NEEDS_INFORMATION",
    "REJECTED",
    "EXPIRED",
    "REVOKED",
  ]),
  expiresOn: date.exactOptional(),
};
export const uploadDocument = z.object({
  document: z.object({
    ...documentFields,
    declaredMimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
    uploadStatus: z.literal("PENDING_UPLOAD"),
    reviewStatus: z.literal("NOT_SUBMITTED"),
    version: z.literal(1),
  }),
  upload: z.object({
    url: z.url(),
    expiresAt: at,
    requiredHeaders: z.record(z.string(), z.string()),
  }),
}) satisfies z.ZodType<Wire["DocumentUploadResult"]>;
export const finalizedDocument = z.object({
  ...documentFields,
  uploadStatus: z.literal("SCANNING"),
  detectedMimeType: z.enum(["application/pdf", "image/jpeg", "image/png"]),
}) satisfies z.ZodType<Wire["FinalizedDocument"]>;
const reviewedDocument = z.object({
  ...documentFields,
  uploadStatus: z.literal("READY"),
  reviewStatus: z.enum([
    "APPROVED",
    "NEEDS_INFORMATION",
    "REJECTED",
    "REVOKED",
  ]),
  detectedMimeType: z.string().exactOptional(),
}) satisfies z.ZodType<Wire["ReviewedDocument"]>;
const dispatchOffer = schemas.offer.omit({ booking: true }).extend({
  bookingId: id,
  tenantId: id,
}) satisfies z.ZodType<Wire["DispatchOfferRecord"]>;
const declinedOffer = dispatchOffer.extend({
  status: z.literal("DECLINED"),
  respondedAt: at,
  responseReasonCode: z.string(),
}) satisfies z.ZodType<Wire["DeclinedDispatchOffer"]>;
const acceptedOffer = z.object({
  offer: dispatchOffer,
  assignment: z.object({
    id,
    bookingId: id,
    offerId: id,
    tenantId: id,
    facilityId: id,
    driverId: id,
    ambulanceId: id,
    acceptedAt: at,
    version,
  }),
  tripId: id,
}) satisfies z.ZodType<Wire["DispatchOfferAcceptance"]>;
const completedTrip = schemas.trip.extend({
  status: z.literal("COMPLETED"),
  completedAt: at,
  distanceMeters: decimal,
  finalFare: z.object({
    amountMinor: decimal,
    currency: z.literal("NPR"),
    provenance: z.string(),
  }),
}) satisfies z.ZodType<Wire["CompletedTrip"]>;
const coordinates = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});
const cancelledBooking = schemas.booking.extend({
  status: z.literal("CANCELLED"),
  cancelledAt: at,
  pickupGeographicUnitId: id,
  paymentMethod: z.literal("CASH"),
  destination: coordinates,
  consentFlags: z.record(z.string(), z.boolean()),
  fareQuoteId: id.exactOptional(),
  destinationGeographicUnitId: id.exactOptional(),
  completedAt: at.exactOptional(),
}) satisfies z.ZodType<Wire["CancelledDispatchBooking"]>;
const cash = z.object({
  id,
  tripId: id,
  amount: z.object({ amountMinor: decimal, currency: z.literal("NPR") }),
  status: z.literal("RECORDED"),
  version: z.literal(1),
}) satisfies z.ZodType<Wire["CashCollection"]>;
const maintenance = schemas.maintenance.omit({
  tenantId: true,
  facilityId: true,
}) satisfies z.ZodType<Wire["MaintenanceCreationResult"]>;
const equipment = z.object({
  ambulanceId: id,
  equipmentType: z.string(),
  required: z.boolean(),
  present: z.boolean(),
  expiresOn: date.exactOptional(),
}) satisfies z.ZodType<Wire["EquipmentUpsertResult"]>;
const retirement = z.object({
  id,
  active: z.literal(false),
  version,
}) satisfies z.ZodType<Wire["AccessRetirement"]>;
const revocation = z.object({
  id,
  status: z.literal("REVOKED"),
}) satisfies z.ZodType<Wire["AccessRevocationDto"]>;
const role = schemas.roleProfileFields
  .omit({ roleIds: true, staffAssignable: true, scopeCeiling: true })
  .extend({ tenantId: id.nullable() }) satisfies z.ZodType<
  Wire["AccessRoleResult"]
>;
const profile = schemas.roleProfileFields.extend({
  tenantId: id.nullable(),
}) satisfies z.ZodType<Wire["AccessRoleProfileResult"]>;
const application = schemas.applicationFields.extend({
  submittedAt: at.exactOptional(),
}) satisfies z.ZodType<Wire["DriverApplicationResult"]>;

/** Select the actual documented response, even when a command's result is only used as a receipt. */
export function commandResponse(resource: string, action: string): z.ZodType {
  switch (resource) {
    case "offers":
      return action === "acceptance" ? acceptedOffer : declinedOffer;
    case "trips":
      if (action === "cancellation") return cancelledBooking;
      if (action === "cash-collections") return cash;
      if (action === "completion") return completedTrip;
      return schemas.trip;
    case "cash":
      return cash;
    case "incidents":
      return schemas.incident;
    case "drivers":
      return schemas.driver;
    case "documents":
      return reviewedDocument;
    case "applications":
      return action === "approvals" ? schemas.driver : application;
    case "maintenance":
      return maintenance;
    case "equipment":
      return equipment;
    case "ambulances":
      if (action === "equipment") return equipment;
      if (action === "maintenance-records") return maintenance;
      return schemas.ambulance;
    case "roles":
      return action === "retirement" ? retirement : role;
    case "roleProfiles":
      return action === "retirement" ? retirement : profile;
    case "assignments":
      return action === "revocation" ? revocation : schemas.assignmentFields;
    default:
      throw new Error("No response contract exists for this command.");
  }
}
