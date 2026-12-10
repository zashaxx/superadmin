import { createEmptyAdminData } from "./adminData";
import type { AdminData, Mode, Session } from "./models";

export function selectScopedData(
  data: AdminData,
  mode: Mode,
  session: Pick<Session, "tenantId" | "facilityId">,
): AdminData {
  if (!session.tenantId || !session.facilityId) return createEmptyAdminData();
  const matches = (item: { facilityId?: string; facilityIds?: string[] }) => {
    if (item.facilityId) return item.facilityId === session.facilityId;
    if (item.facilityIds) return item.facilityIds.includes(session.facilityId);
    // Some live projections omit scope metadata; the required hospital header
    // scopes these records on the server.
    return mode === "live";
  };
  return {
    ...data,
    providers: data.providers.filter((p) => p.id === session.tenantId),
    facilities: data.facilities.filter((f) => f.id === session.facilityId),
    offers: data.offers.filter(matches),
    bookings: data.bookings.filter(matches),
    trips: data.trips.filter(matches),
    ambulances: data.ambulances.filter(matches),
    drivers: data.drivers.filter(matches),
    incidents: data.incidents.filter(matches),
    documents: data.documents.filter(matches),
    applications: data.applications.filter(matches),
    maintenance: data.maintenance.filter(matches),
    assignments: data.assignments.filter(
      (assignment) =>
        assignment.scopeType === "FACILITY_SET" &&
        assignment.facilityIds.length === 1 &&
        assignment.facilityIds[0] === session.facilityId,
    ),
  };
}

export function selectTrackingFreshness(
  data: AdminData,
  now: number,
): AdminData {
  return {
    ...data,
    trips: data.trips.map((trip) => {
      const tracking = trip.tracking;
      if (!tracking?.capturedAt) return trip;
      const ageSeconds = Math.max(
        0,
        Math.floor((now - new Date(tracking.capturedAt).getTime()) / 1000),
      );
      return {
        ...trip,
        tracking: {
          ...tracking,
          ageSeconds,
          freshness:
            tracking.freshness === "UNAVAILABLE"
              ? ("UNAVAILABLE" as const)
              : ageSeconds > 30
                ? ("STALE" as const)
                : tracking.freshness,
        },
      };
    }),
  };
}
