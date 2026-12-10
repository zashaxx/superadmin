import type { AdminData } from "../domain/models";

export const readPermissions: Record<keyof AdminData, string> = {
  providers: "provider.read",
  facilities: "facility.read",
  offers: "dispatch.offer.read",
  bookings: "booking.read",
  trips: "trip.read",
  ambulances: "ambulance.read",
  drivers: "driver.read",
  incidents: "safety.incident.read",
  documents: "document.metadata.read",
  applications: "driver.verify",
  roles: "access.role.read",
  roleProfiles: "access.role.read",
  assignments: "access.assignment.read",
  maintenance: "maintenance.read",
};
