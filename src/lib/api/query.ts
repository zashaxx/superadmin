import { z } from "zod";
import { ApiError } from "./http";

const selectorId = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
export const scopeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("public") }),
  z.strictObject({ kind: z.literal("self") }),
  z.strictObject({
    kind: z.literal("tenant"),
    tenantId: selectorId,
    facilityId: selectorId.nullable(),
  }),
  z.strictObject({ kind: z.literal("authority"), grantId: selectorId }),
]);
export type RequestScope = Readonly<z.infer<typeof scopeSchema>>;

function querySurface(scope: RequestScope) {
  if (scope.kind === "authority") return "platform";
  if (scope.kind === "tenant") return "hospital";
  if (typeof window === "undefined") return "server";
  return window.location.hostname.startsWith("admin.")
    ? "platform"
    : "hospital";
}

export function queryKey(
  scope: RequestScope,
  resource: string,
  ...parts: readonly unknown[]
) {
  return [
    querySurface(scope),
    scope.kind === "tenant" ? scope.tenantId : null,
    scope.kind === "tenant" ? scope.facilityId : null,
    scope.kind === "authority" ? scope.grantId : null,
    scope.kind,
    resource,
    ...parts,
  ] as const;
}

const lifecycle = [
  "tenants",
  "provisioning",
  "branding",
  "settings",
  "users",
  "access-contexts",
] as const;
const dispatch = [
  "dispatch-offers",
  "bookings",
  "trips",
  "tracking",
  "ambulances",
  "drivers",
  "dashboard",
] as const;
const support = ["support/tickets", "support/messages"] as const;
const documents = [
  "documents",
  "driver-applications",
  "provider-applications",
  "drivers",
  "ambulances",
] as const;
const invalidates = {
  "dispatch-offers": dispatch,
  bookings: dispatch,
  trips: dispatch,
  tracking: ["tracking", "trips"],
  "cash-collections": ["trips", "bookings", "reports", "reports/cash"],
  reports: ["reports", "reports/cash"],
  ambulances: [
    "ambulances",
    "maintenance-records",
    "equipment",
    "dispatch-offers",
    "dashboard",
  ],
  equipment: ["equipment", "ambulances"],
  "maintenance-records": ["maintenance-records", "ambulances", "dashboard"],
  drivers: ["drivers", "dispatch-offers", "dashboard"],
  "driver-applications": ["driver-applications", "drivers", "documents"],
  "safety-incidents": ["safety-incidents", "trips", "dashboard"],
  "support/tickets": support,
  "support/messages": support,
  documents,
  uploads: documents,
  assignments: [
    "assignments",
    "permissions",
    "memberships",
    "users",
    "access-contexts",
  ],
  roles: ["roles", "role-profiles", "permissions", "access-contexts"],
  "role-profiles": ["role-profiles", "roles", "permissions", "access-contexts"],
  grants: ["grants", "users", "access-contexts"],
  memberships: [
    "memberships",
    "assignments",
    "permissions",
    "users",
    "access-contexts",
  ],
  sessions: ["sessions"],
  profile: ["me"],
  notifications: ["notifications", "notification-preferences"],
  tenants: lifecycle,
  suspensions: lifecycle,
  reactivations: lifecycle,
  provisioning: ["provisioning", "tenants"],
  settings: ["settings", "tenants"],
  branding: ["branding", "tenants"],
  users: ["users", "sessions", "memberships", "assignments", "access-contexts"],
  "staff-credentials": ["users", "memberships", "tenants"],
  "provider-applications": [
    "provider-applications",
    "providers",
    "facilities",
    "tenants",
    "provisioning",
    "documents",
  ],
  facilities: ["facilities", "providers", "tenants"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type MutationResource = keyof typeof invalidates;
export function invalidationKeys(
  scope: RequestScope,
  mutation: MutationResource,
) {
  const keys = invalidates[mutation].map((resource) =>
    queryKey(
      resource === "access-contexts" ? { kind: "self" } : scope,
      resource,
    ),
  );
  if (scope.kind === "authority") keys.push(queryKey(scope, "audit-events"));
  if (
    mutation === "branding" ||
    mutation === "suspensions" ||
    mutation === "reactivations"
  )
    keys.push(queryKey({ kind: "public" }, "branding"));
  return keys;
}

export class CursorStack {
  private cursors: string[] = [];
  constructor(private filterKey: string) {}

  get current(): string | undefined {
    return this.cursors.at(-1);
  }

  next(cursor: string | null | undefined): boolean {
    if (!cursor) return false;
    if (this.cursors.includes(cursor))
      throw new ApiError(
        0,
        "CLIENT.REPEATED_CURSOR",
        "The server repeated a page cursor.",
        false,
      );
    this.cursors.push(cursor);
    return true;
  }
  previous(): void {
    this.cursors.pop();
  }
  setFilter(key: string): void {
    if (key !== this.filterKey) {
      this.cursors = [];
      this.filterKey = key;
    }
  }
}

export function deduplicateById<T extends { readonly id: string }>(
  pages: readonly (readonly T[])[],
): T[] {
  const seen = new Set<string>();
  return pages.flatMap((page) =>
    page.filter((item) => {
      if (seen.has(item.id)) return false;
      seen.add(item.id);
      return true;
    }),
  );
}
