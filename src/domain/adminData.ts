import type { AdminData } from "./models";

export function createEmptyAdminData(): AdminData {
  return {
    providers: [],
    facilities: [],
    offers: [],
    bookings: [],
    trips: [],
    ambulances: [],
    drivers: [],
    incidents: [],
    documents: [],
    applications: [],
    roles: [],
    roleProfiles: [],
    assignments: [],
    maintenance: [],
  };
}
