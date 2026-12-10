import type { Role } from "./models";

export const permissionsByRole: Record<Role, string[]> = {
  dispatcher: [
    "facility.read",
    "driver.read",
    "ambulance.read",
    "booking.read",
    "dispatch.offer.read",
    "dispatch.respond",
    "trip.read",
    "trip.transition",
    "trip.cancel",
    "tracking.read",
    "safety.incident.read",
    "safety.incident.manage",
    "cash.record",
  ],
  "fleet-manager": [
    "facility.read",
    "driver.read",
    "driver.manage",
    "ambulance.read",
    "ambulance.manage",
    "ambulance.status.change",
    "maintenance.read",
    "maintenance.manage",
    "document.metadata.read",
    "document.content.read",
    "document.upload",
  ],
  administrator: [
    "provider.read",
    "facility.read",
    "facility.manage",
    "access.assignment.read",
    "access.assignment.manage",
    "access.role.read",
    "access.role.manage",
    "report.tenant.read",
  ],
  observer: [
    "facility.read",
    "driver.read",
    "ambulance.read",
    "booking.read",
    "dispatch.offer.read",
    "trip.read",
    "tracking.read",
    "safety.incident.read",
    "maintenance.read",
    "document.metadata.read",
  ],
};
export const demoAllPermissions = [
  ...new Set(
    Object.values(permissionsByRole)
      .flat()
      .concat(["driver.suspend", "driver.verify", "document.review"]),
  ),
];
export function assignedRole(profileName: string): Role | undefined {
  const roles: Readonly<Record<string, Role>> = {
    Dispatcher: "dispatcher",
    "Fleet Manager": "fleet-manager",
    "Hospital Administrator": "administrator",
    "Facility Dispatcher": "dispatcher",
    "Facility Fleet Manager": "fleet-manager",
    "Facility Administrator": "administrator",
  };
  return Object.hasOwn(roles, profileName) ? roles[profileName] : undefined;
}
