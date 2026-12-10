import type { AdminData } from "../../domain/models";

export const resourcePaths: Readonly<Partial<Record<keyof AdminData, string>>> =
  {
    offers: "dispatch-offers",
    bookings: "bookings",
    trips: "trips",
    ambulances: "ambulances",
    drivers: "drivers",
    incidents: "safety-incidents",
    documents: "documents",
    applications: "driver-applications",
    roles: "access/roles",
    roleProfiles: "access/role-profiles",
    assignments: "access/assignments",
    facilities: "facilities",
    providers: "providers",
  };
