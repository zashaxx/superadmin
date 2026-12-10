import {
  cashCollectionSchema,
  reasonSchema,
  tripCompletionSchema,
} from "../domain/commandSchemas";
import type { AdminData } from "../domain/models";
import { legalNextAction } from "../domain/trip";

/** Validate a command against the latest snapshot before either adapter executes it. */
export function validateMutation(
  current: AdminData,
  resource: string,
  id: string,
  action: string,
  payload: Record<string, unknown>,
  now: number,
): string | undefined {
  const { reason, ambulanceId, driverId, status } = payload;
  const reasonRequired =
    action === "decline" ||
    [
      "operational-status-changes",
      "account-status-changes",
      "duty-status-changes",
      "information-requests",
      "rejections",
      "approvals",
      "reviews",
      "retirement",
      "revocation",
      "cancellation",
    ].includes(action) ||
    ["roles", "roleProfiles", "assignments"].includes(resource);
  if (reasonRequired && !reasonSchema.safeParse(reason).success) {
    return "Add a reason of at least three characters.";
  }
  if (resource === "offers" && action === "decline") {
    const offer = current.offers.find((o) => o.id === id);
    if (
      offer?.status !== "PENDING" ||
      new Date(offer.expiresAt).getTime() <= now
    ) {
      return "This offer has expired or changed. Refresh the queue.";
    }
  }
  if (resource === "offers" && action === "acceptance") {
    const offer = current.offers.find((o) => o.id === id);
    const ambulance = current.ambulances.find((a) => a.id === ambulanceId);
    const driver = current.drivers.find((d) => d.id === driverId);
    if (
      offer?.status !== "PENDING" ||
      new Date(offer.expiresAt).getTime() <= now
    ) {
      return "This offer has expired or changed. Refresh the queue.";
    }
    if (
      ambulance?.operationalStatus !== "AVAILABLE" ||
      ambulance.readinessStatus !== "READY" ||
      ambulance.readinessReasons.length
    ) {
      return "Select a dispatch-ready available ambulance.";
    }
    if (offer.facilityId && ambulance.facilityId !== offer.facilityId) {
      return "Select an ambulance assigned to this hospital.";
    }
    if (
      !driver?.eligible ||
      driver.dutyStatus !== "AVAILABLE" ||
      driver.eligibilityReasons.length
    ) {
      return "Select an eligible available driver.";
    }
    if (offer.facilityId && !driver.facilityIds.includes(offer.facilityId)) {
      return "Select a driver assigned to this hospital.";
    }
  }
  if (
    resource === "trips" &&
    action !== "cancellation" &&
    action !== "cash-collections"
  ) {
    const trip = current.trips.find((t) => t.id === id);
    if (!trip || legalNextAction(trip.status) !== action) {
      return "Advance the trip by one legal stage. The trip may have changed.";
    }
    if (action === "completion") {
      const result = tripCompletionSchema.safeParse(payload);
      if (!result.success) {
        return "Enter valid odometers, distance, fare and fare provenance.";
      }
      if (
        BigInt(result.data.completionOdometerMeters) <
        BigInt(result.data.pickupOdometerMeters)
      ) {
        return "Completion odometer must be at least the pickup odometer.";
      }
    }
  }
  if (
    (resource === "cash" ||
      (resource === "trips" && action === "cash-collections")) &&
    !cashCollectionSchema.safeParse(payload).success
  ) {
    return "Enter a valid non-negative cash amount in NPR minor units.";
  }
  if (
    resource === "ambulances" &&
    action === "operational-status-changes" &&
    status === "AVAILABLE"
  ) {
    const ambulance = current.ambulances.find((a) => a.id === id);
    if (
      ambulance?.readinessReasons.length ||
      ambulance?.complianceStatus !== "APPROVED"
    ) {
      return "Resolve readiness and compliance issues before marking this ambulance available.";
    }
  }
  return undefined;
}
