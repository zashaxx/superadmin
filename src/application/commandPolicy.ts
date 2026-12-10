import type { AdminData } from "../domain/models";
import { tripActions } from "../domain/trip";

export interface CommandPolicy {
  key: keyof AdminData;
  permission: string;
  highRisk: boolean;
}
interface CommandStrategy {
  key: keyof AdminData;
  actions: readonly string[];
  permission: string | ((action: string) => string);
  highRisk?: boolean;
}
const strategies: Readonly<Record<string, CommandStrategy>> = {
  offers: {
    key: "offers",
    actions: ["acceptance", "decline"],
    permission: "dispatch.respond",
  },
  trips: {
    key: "trips",
    actions: [...tripActions, "cancellation", "cash-collections"],
    permission: (action) =>
      action === "cancellation"
        ? "trip.cancel"
        : action === "cash-collections"
          ? "cash.record"
          : "trip.transition",
  },
  ambulances: {
    key: "ambulances",
    actions: [
      "create",
      "update",
      "operational-status-changes",
      "maintenance-records",
      "equipment",
    ],
    permission: (action) =>
      action === "operational-status-changes"
        ? "ambulance.status.change"
        : action === "maintenance-records"
          ? "maintenance.manage"
          : "ambulance.manage",
  },
  drivers: {
    key: "drivers",
    actions: ["account-status-changes", "duty-status-changes"],
    permission: (action) =>
      action === "account-status-changes" ? "driver.suspend" : "driver.manage",
  },
  incidents: {
    key: "incidents",
    actions: ["acknowledgements", "escalations", "resolution"],
    permission: "safety.incident.manage",
  },
  documents: {
    key: "documents",
    actions: ["reviews"],
    permission: "document.review",
    highRisk: true,
  },
  applications: {
    key: "applications",
    actions: ["information-requests", "rejections", "approvals"],
    permission: "driver.verify",
    highRisk: true,
  },
  roles: {
    key: "roles",
    actions: ["create", "update", "retirement"],
    permission: "access.role.manage",
    highRisk: true,
  },
  roleProfiles: {
    key: "roleProfiles",
    actions: ["create", "update", "retirement"],
    permission: "access.role.manage",
    highRisk: true,
  },
  assignments: {
    key: "assignments",
    actions: ["create", "revocation"],
    permission: "access.assignment.manage",
    highRisk: true,
  },
  maintenance: {
    key: "ambulances",
    actions: ["create", "maintenance-records"],
    permission: "maintenance.manage",
  },
  equipment: {
    key: "ambulances",
    actions: ["update", "equipment"],
    permission: "ambulance.manage",
  },
  cash: {
    key: "trips",
    actions: ["cash-collections", "create"],
    permission: "cash.record",
    highRisk: true,
  },
};

export function resolveCommandPolicy(
  resource: string,
  action: string,
): CommandPolicy {
  const strategy = Object.hasOwn(strategies, resource)
    ? strategies[resource]
    : undefined;
  if (!strategy?.actions.includes(action)) {
    throw new Error("This action is not supported by the connected backend.");
  }
  return {
    key: strategy.key,
    permission:
      typeof strategy.permission === "string"
        ? strategy.permission
        : strategy.permission(action),
    highRisk:
      strategy.highRisk === true ||
      [
        "cash-collections",
        "operational-status-changes",
        "account-status-changes",
      ].includes(action),
  };
}
