import {
  Activity,
  Ambulance,
  Building2,
  ClipboardList,
  FileBarChart2,
  FileCheck2,
  LayoutDashboard,
  LifeBuoy,
  LogOut,
  type LucideIcon,
  Map as MapIcon,
  Package,
  Radio,
  Settings as SettingsIcon,
  Shield,
  ShieldAlert,
  UserRound,
  Users,
  Wrench,
} from "lucide-react";
import type { Permission } from "../lib/permissions/catalog.generated";
import type { Role } from "../types";

interface NavItem {
  id: string;
  label: string;
  icon: LucideIcon;
  permission?: Permission | readonly Permission[];
}
export const groups: { label: string; items: NavItem[] }[] = [
  {
    label: "Overview",
    items: [{ id: "dashboard", label: "Dashboard", icon: LayoutDashboard }],
  },
  {
    label: "Dispatch",
    items: [
      {
        id: "offers",
        label: "Live offers",
        icon: Radio,
        permission: "dispatch.offer.read",
      },
      {
        id: "bookings",
        label: "Bookings",
        icon: ClipboardList,
        permission: "booking.read",
      },
      { id: "trips", label: "Trips", icon: Activity, permission: "trip.read" },
      {
        id: "map",
        label: "Live map",
        icon: MapIcon,
        permission: "tracking.read",
      },
    ],
  },
  {
    label: "Fleet",
    items: [
      {
        id: "ambulances",
        label: "Ambulances",
        icon: Ambulance,
        permission: "ambulance.read",
      },
      {
        id: "maintenance",
        label: "Maintenance",
        icon: Wrench,
        permission: "maintenance.read",
      },
      {
        id: "equipment",
        label: "Equipment",
        icon: Package,
        permission: "ambulance.read",
      },
      {
        id: "documents",
        label: "Documents",
        icon: FileCheck2,
        permission: "document.metadata.read",
      },
    ],
  },
  {
    label: "Workforce",
    items: [
      {
        id: "drivers",
        label: "Drivers",
        icon: Users,
        permission: "driver.read",
      },
      {
        id: "applications",
        label: "Driver applications",
        icon: UserRound,
        permission: "driver.verify",
      },
    ],
  },
  {
    label: "Safety",
    items: [
      {
        id: "incidents",
        label: "Incidents",
        icon: ShieldAlert,
        permission: "safety.incident.read",
      },
    ],
  },
  {
    label: "Administration",
    items: [
      {
        id: "facilities",
        label: "Hospital details",
        icon: Building2,
        permission: "facility.read",
      },
      {
        id: "staff",
        label: "Staff & roles",
        icon: Shield,
        permission: [
          "access.role.read",
          "access.assignment.read",
          "access.assignment.manage",
          "tenant.staff.manage",
          "session.revoke",
        ],
      },
      {
        id: "reports",
        label: "Reports",
        icon: FileBarChart2,
        permission: "report.tenant.read",
      },
      {
        id: "support",
        label: "Support",
        icon: LifeBuoy,
        permission: ["support.ticket.read", "support.ticket.manage"],
      },
    ],
  },
  {
    label: "Account",
    items: [
      { id: "profile", label: "Profile", icon: UserRound },
      { id: "settings", label: "Settings", icon: SettingsIcon },
      { id: "signout", label: "Sign out", icon: LogOut },
    ],
  },
];
export function permits(
  permission: string | readonly string[] | undefined,
  can: (permission: string) => boolean,
) {
  if (!permission) return true;
  return typeof permission === "string"
    ? can(permission)
    : permission.some((code) => can(code));
}
export const allItems = groups.flatMap((g) => g.items);
export const roleNames: Record<Role, string> = {
  administrator: "Hospital Administrator",
  dispatcher: "Dispatcher",
  "fleet-manager": "Fleet Manager",
  observer: "Read-only Observer",
};

export const routeIds = allItems
  .filter((item) => item.id !== "signout")
  .map((item) => item.id);
export function routePath(id: string) {
  if (!routeIds.includes(id)) return "/not-found";
  return id === "dashboard" ? "/" : `/${id}`;
}
