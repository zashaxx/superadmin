import { z } from "zod";
import {
  cashCollectionSchema,
  maintenanceFields,
  tripCompletionSchema,
} from "../domain/commandSchemas";
import type { AdminData, BaseRecord } from "../domain/models";
import { tripActions, tripStages } from "../domain/trip";

const ambulanceFields = z.object({
  plateNumber: z.string(),
  category: z.string(),
  vin: z.string().exactOptional(),
});
const roleFields = z.object({
  name: z.string(),
  description: z.string(),
  permissionCodes: z.array(z.string()),
});
const profileFields = z.object({
  name: z.string(),
  description: z.string(),
  scopeCeiling: z.string(),
  roleIds: z.array(z.string()),
});
const assignmentFields = z.object({
  userId: z.string(),
  roleProfileId: z.string(),
  scopeType: z.enum(["TENANT", "FACILITY_SET"]),
  facilityIds: z.array(z.string()),
  validFrom: z.string(),
  validUntil: z.string(),
});
const equipmentFields = z.object({
  equipmentType: z.string(),
  required: z.boolean(),
  present: z.boolean(),
  expiresOn: z.string().exactOptional(),
});

function requireRecord<T extends { id: string }>(records: T[], id: string): T {
  const record = records.find((item) => item.id === id);
  if (!record)
    throw new Error("This record is no longer available. Refresh the page.");
  return record;
}

export interface DemoCommandContext {
  timestamp: string;
  facilityId: string;
  createId: () => string;
}
/** Pure demo adapter: returns a new snapshot without mutating existing records. */
export function applyDemoMutation(
  prev: AdminData,
  resource: string,
  id: string,
  action: string,
  payload: Record<string, unknown>,
  context: DemoCommandContext,
): AdminData {
  const { timestamp } = context;
  const next = { ...prev };
  const update = <T extends BaseRecord>(
    records: T[],
    recordId: string,
    changes: Partial<NoInfer<T>> | ((previous: T) => T),
  ): T[] =>
    records.map((item) => {
      if (item.id !== recordId) return item;
      const updated =
        typeof changes === "function" ? changes(item) : { ...item, ...changes };
      return { ...updated, updatedAt: timestamp, version: item.version + 1 };
    });
  if (resource === "offers") {
    const offer = requireRecord(prev.offers, id);
    next.offers = update(prev.offers, id, {
      status: action === "acceptance" ? "ACCEPTED" : "DECLINED",
    });
    if (action === "acceptance") {
      const { ambulanceId, driverId } = z
        .object({ ambulanceId: z.string(), driverId: z.string() })
        .parse(payload);
      next.bookings = update(prev.bookings, offer.booking.id, {
        status: "PROVIDER_ACCEPTED",
      });
      next.ambulances = update(prev.ambulances, ambulanceId, {
        operationalStatus: "DISPATCHED",
      });
      next.drivers = update(prev.drivers, driverId, {
        dutyStatus: "ON_TRIP",
        eligible: false,
        eligibilityReasons: ["NOT_AVAILABLE_FOR_DUTY", "ACTIVE_TRIP_CONFLICT"],
      });
      next.trips = [
        ...prev.trips,
        {
          id: `sample-trip-${context.createId()}`,
          version: 1,
          createdAt: timestamp,
          updatedAt: timestamp,
          ...(offer.facilityId !== undefined && {
            facilityId: offer.facilityId,
          }),
          bookingId: offer.booking.id,
          bookingReference: offer.booking.bookingReference,
          driverId,
          ambulanceId,
          status: "ASSIGNED",
          tracking: { tripId: "", freshness: "UNAVAILABLE" },
        },
      ];
    }
  } else if (resource === "trips" || resource === "cash") {
    const trip = requireRecord(prev.trips, id);
    if (action === "cancellation" || action === "completion") {
      const completion =
        action === "completion"
          ? tripCompletionSchema.parse(payload)
          : undefined;
      next.trips = update(
        prev.trips,
        id,
        completion
          ? {
              status: "COMPLETED",
              completedAt: timestamp,
              distanceMeters: completion.distanceMeters,
              finalFare: {
                amountMinor: completion.finalFareMinor,
                currency: "NPR",
                provenance: completion.finalFareProvenance,
              },
            }
          : { status: "CANCELLED", cancelledAt: timestamp },
      );
      next.bookings = update(
        prev.bookings,
        trip.bookingId,
        ({ completedAt: _previousCompletion, ...booking }) =>
          completion
            ? { ...booking, status: "COMPLETED", completedAt: timestamp }
            : { ...booking, status: "CANCELLED" },
      );
      const ambulance = prev.ambulances.find((a) => a.id === trip.ambulanceId);
      next.ambulances = update(prev.ambulances, trip.ambulanceId, {
        operationalStatus: ambulance?.readinessReasons.length
          ? "OFFLINE"
          : "AVAILABLE",
      });
      const driver = prev.drivers.find((d) => d.id === trip.driverId);
      const remainingReasons =
        driver?.eligibilityReasons.filter(
          (r) =>
            !["ACTIVE_TRIP_CONFLICT", "NOT_AVAILABLE_FOR_DUTY"].includes(r),
        ) ?? [];
      next.drivers = update(prev.drivers, trip.driverId, {
        dutyStatus: "AVAILABLE",
        eligible: !remainingReasons.length,
        eligibilityReasons: remainingReasons,
      });
    } else if (action === "cash-collections" || resource === "cash") {
      const { amountMinor } = cashCollectionSchema.parse(payload);
      next.trips = update(prev.trips, id, {
        cashCollectedMinor: String(
          BigInt(trip.cashCollectedMinor ?? "0") + BigInt(amountMinor),
        ),
      });
    } else {
      const actions: readonly string[] = tripActions;
      const index = actions.indexOf(action);
      const status = index >= 0 ? tripStages[index + 1] : undefined;
      if (!status) throw new Error("Unknown trip transition.");
      next.trips = update(prev.trips, id, {
        status,
        startedAt: trip.startedAt ?? timestamp,
      });
      if (index === 0)
        next.bookings = update(prev.bookings, trip.bookingId, {
          status: "ACTIVE",
        });
    }
  } else if (resource === "incidents") {
    const { targetTier, reason } = payload;
    next.incidents = update(
      prev.incidents,
      id,
      ({ notes: _previousNotes, ...incident }) => ({
        ...incident,
        status:
          action === "acknowledgements"
            ? "ACKNOWLEDGED"
            : action === "escalations"
              ? "ESCALATED"
              : "RESOLVED",
        ...(action === "acknowledgements" ? { acknowledgedAt: timestamp } : {}),
        ...(action === "resolution" ? { resolvedAt: timestamp } : {}),
        ...(action === "escalations"
          ? { escalationTier: z.number().parse(targetTier ?? 2) }
          : {}),
        ...(reason !== undefined && { notes: z.string().parse(reason) }),
      }),
    );
  } else if (
    resource === "ambulances" &&
    action === "operational-status-changes"
  ) {
    const { status } = payload;
    next.ambulances = update(prev.ambulances, id, {
      operationalStatus: z.string().parse(status),
    });
  } else if (resource === "drivers") {
    const driver = requireRecord(prev.drivers, id);
    const { status } = payload;
    const accountStatus =
      action === "account-status-changes"
        ? z.string().parse(status)
        : driver.accountStatus;
    const dutyStatus =
      action === "duty-status-changes"
        ? z.string().parse(status)
        : driver.dutyStatus;
    const preserved = driver.eligibilityReasons.filter(
      (r) =>
        ![
          "ACCOUNT_NOT_ACTIVE",
          "NOT_AVAILABLE_FOR_DUTY",
          "VERIFICATION_NOT_VALID",
          "NO_ACTIVE_FACILITY_AFFILIATION",
        ].includes(r),
    );
    const eligibilityReasons = [
      ...preserved,
      ...(accountStatus !== "ACTIVE" ? ["ACCOUNT_NOT_ACTIVE"] : []),
      ...(dutyStatus !== "AVAILABLE" ? ["NOT_AVAILABLE_FOR_DUTY"] : []),
      ...(driver.verificationStatus !== "VERIFIED"
        ? ["VERIFICATION_NOT_VALID"]
        : []),
      ...(!driver.facilityIds.length ? ["NO_ACTIVE_FACILITY_AFFILIATION"] : []),
    ];
    next.drivers = update(prev.drivers, id, {
      accountStatus,
      dutyStatus,
      eligible: !eligibilityReasons.length,
      eligibilityReasons,
    });
  } else if (resource === "documents") {
    const { decision, reason } = payload;
    next.documents = update(
      prev.documents,
      id,
      ({ reviewReason: _previousReason, ...document }) => ({
        ...document,
        reviewStatus: z.string().parse(decision),
        ...(reason !== undefined && { reviewReason: z.string().parse(reason) }),
      }),
    );
  } else if (resource === "applications") {
    const { reason } = payload;
    next.applications = update(
      prev.applications,
      id,
      ({ reason: _previousReason, ...application }) => ({
        ...application,
        status:
          action === "approvals"
            ? "APPROVED"
            : action === "rejections"
              ? "REJECTED"
              : "NEEDS_INFORMATION",
        ...(reason !== undefined && { reason: z.string().parse(reason) }),
      }),
    );
  } else if (
    resource === "maintenance" ||
    (resource === "ambulances" && action === "maintenance-records")
  ) {
    const { facilityId } = requireRecord(prev.ambulances, id);
    const fields = maintenanceFields.parse(payload);
    next.maintenance = [
      ...prev.maintenance,
      {
        ...fields,
        id: context.createId(),
        ambulanceId: id,
        ...(facilityId !== undefined && { facilityId }),
        version: 1,
        createdAt: timestamp,
        updatedAt: timestamp,
      },
    ];
  } else if (
    resource === "equipment" ||
    (resource === "ambulances" && action === "equipment")
  ) {
    const ambulance = requireRecord(prev.ambulances, id);
    const equipment = equipmentFields.parse(payload);
    next.ambulances = update(prev.ambulances, id, {
      equipment: [
        ...(ambulance.equipment ?? []).filter(
          (e) => e.equipmentType !== equipment.equipmentType,
        ),
        equipment,
      ],
    });
  } else if (action === "create") {
    const { facilityId, reason } = payload;
    const item = {
      ...(typeof reason === "string" && { reason }),
      id: context.createId(),
      version: 1,
      createdAt: timestamp,
      updatedAt: timestamp,
      facilityId: z.string().parse(facilityId ?? context.facilityId),
    };
    if (resource === "assignments") {
      const assignment = assignmentFields.parse(payload);
      const profile = prev.roleProfiles.find(
        (p) => p.id === assignment.roleProfileId,
      );
      next.assignments = [
        ...prev.assignments,
        {
          ...item,
          ...assignment,
          status: "ACTIVE",
          ...(profile && {
            profileVersion: profile.version,
            roleProfileName: profile.name,
          }),
        },
      ];
    } else if (resource === "ambulances") {
      next.ambulances = [
        ...prev.ambulances,
        {
          ...item,
          ...ambulanceFields.parse(payload),
          operationalStatus: "OFFLINE",
          complianceStatus: "PENDING_REVIEW",
          readinessStatus: "NOT_READY",
          readinessReasons: [
            "COMPLIANCE_NOT_APPROVED",
            "DOCUMENTS_NOT_CURRENT",
          ],
        },
      ];
    } else if (resource === "roles") {
      next.roles = [...prev.roles, { ...item, ...roleFields.parse(payload) }];
    } else if (resource === "roleProfiles") {
      next.roleProfiles = [
        ...prev.roleProfiles,
        { ...item, ...profileFields.parse(payload) },
      ];
    } else throw new Error("Unsupported resource creation.");
  } else if (action === "update") {
    const { reason } = payload;
    const audit = typeof reason === "string" ? { reason } : {};
    if (resource === "ambulances") {
      const fields = ambulanceFields.parse({
        ...requireRecord(prev.ambulances, id),
        ...payload,
      });
      next.ambulances = update(prev.ambulances, id, fields);
    } else if (resource === "roles") {
      const fields = roleFields.parse({
        ...requireRecord(prev.roles, id),
        ...payload,
      });
      next.roles = update(prev.roles, id, { ...audit, ...fields });
    } else if (resource === "roleProfiles") {
      const fields = profileFields.parse({
        ...requireRecord(prev.roleProfiles, id),
        ...payload,
      });
      next.roleProfiles = update(prev.roleProfiles, id, {
        ...audit,
        ...fields,
      });
    }
  } else if (action === "retirement") {
    const retired = { status: "RETIRED", retiredAt: timestamp };
    if (resource === "roles") next.roles = update(prev.roles, id, retired);
    if (resource === "roleProfiles")
      next.roleProfiles = update(prev.roleProfiles, id, retired);
  } else if (action === "revocation")
    next.assignments = update(prev.assignments, id, {
      status: "REVOKED",
      revokedAt: timestamp,
    });
  return next;
}
