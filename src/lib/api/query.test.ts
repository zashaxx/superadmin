import { expect, it } from "vitest";
import {
  CursorStack,
  deduplicateById,
  invalidationKeys,
  queryKey,
} from "./query";

it("partitions keys by kind, surface and all three selectors; invalidates only that scope", () => {
  const tenant = {
    kind: "tenant",
    tenantId: "tenant-a",
    facilityId: null,
  } as const;
  const facility = { ...tenant, facilityId: "facility-a" };
  const grant = { kind: "authority", grantId: "grant-a" } as const;
  expect(queryKey(tenant, "permissions")).toEqual([
    "hospital",
    "tenant-a",
    null,
    null,
    "tenant",
    "permissions",
  ]);
  expect(queryKey(grant, "grants", "abc")).toEqual([
    "platform",
    null,
    null,
    "grant-a",
    "authority",
    "grants",
    "abc",
  ]);
  expect(queryKey(tenant, "permissions")).not.toEqual(
    queryKey(facility, "permissions"),
  );
  expect(queryKey({ kind: "public" }, "me")).not.toEqual(
    queryKey({ kind: "self" }, "me"),
  );
  expect(invalidationKeys(facility, "assignments")).toContainEqual(
    queryKey(facility, "permissions"),
  );
  expect(invalidationKeys(facility, "assignments")).toContainEqual(
    queryKey({ kind: "self" }, "access-contexts"),
  );
});

it("keeps opaque previous cursors, rejects cycles, resets when the filter changes", () => {
  const pages = new CursorStack("active");
  expect(pages.current).toBeUndefined();
  expect(pages.next("opaque-a:==")).toBe(true);
  expect(pages.next("opaque-b")).toBe(true);
  expect(() => pages.next("opaque-a:==")).toThrow();
  pages.previous();
  expect(pages.current).toBe("opaque-a:==");
  expect(pages.next(null)).toBe(false);
  pages.setFilter("active");
  expect(pages.current).toBe("opaque-a:==");
  pages.setFilter("closed");
  pages.previous();
  expect(pages.current).toBeUndefined();
  expect(
    deduplicateById([
      [{ id: "a", n: 1 }],
      [
        { id: "a", n: 2 },
        { id: "b", n: 3 },
      ],
    ]),
  ).toEqual([
    { id: "a", n: 1 },
    { id: "b", n: 3 },
  ]);
});

it("targets related operational, support, reporting and governance reads in the selected workspace", () => {
  const scope = { kind: "tenant", tenantId: "one", facilityId: "a" } as const;
  for (const [mutation, resource] of [
    ["dispatch-offers", "bookings"],
    ["trips", "tracking"],
    ["cash-collections", "reports/cash"],
    ["equipment", "ambulances"],
    ["support/tickets", "support/messages"],
    ["documents", "driver-applications"],
    ["uploads", "documents"],
  ] as const) {
    const keys = invalidationKeys(scope, mutation);
    expect(keys).toContainEqual(queryKey(scope, resource));
    expect(keys).not.toContainEqual(
      queryKey({ ...scope, facilityId: "b" }, resource),
    );
  }
  const grant = { kind: "authority", grantId: "g" } as const;
  for (const [mutation, resource] of [
    ["provider-applications", "tenants"],
    ["provisioning", "tenants"],
    ["suspensions", "provisioning"],
    ["users", "audit-events"],
    ["settings", "tenants"],
  ] as const)
    expect(invalidationKeys(grant, mutation)).toContainEqual(
      queryKey(grant, resource),
    );
  expect(invalidationKeys(grant, "suspensions")).toContainEqual(
    queryKey({ kind: "self" }, "access-contexts"),
  );
  expect(invalidationKeys(grant, "branding")).toContainEqual(
    queryKey({ kind: "public" }, "branding"),
  );
});
