import { describe, expect, it } from "vitest";
import {
  membershipCollectionSchema,
  membershipSchema,
  profileSchema,
} from "./staff-contracts";

const id = "10000000-0000-4000-8000-000000000001";
const at = "2026-12-10T12:00:00.000Z";

describe("staff read contracts", () => {
  it("treats memberships as a complete server collection for existing-member checks", () => {
    const items = Array.from({ length: 26 }, () => ({
      id,
      tenantId: id,
      userId: id,
      status: "ACTIVE",
      joinedAt: at,
      createdAt: at,
      updatedAt: at,
    }));
    expect(
      membershipCollectionSchema.parse({ items, nextCursor: null }).items,
    ).toHaveLength(26);
    expect(
      membershipCollectionSchema.safeParse({ items, nextCursor: "unsupported" })
        .success,
    ).toBe(false);
  });
  it("accepts an active membership read with no end timestamp", () => {
    expect(
      membershipSchema.parse({
        id,
        tenantId: id,
        userId: id,
        status: "ACTIVE",
        joinedAt: at,
        createdAt: at,
        updatedAt: at,
      }).endedAt,
    ).toBeNull();
  });

  it("accepts a system profile read with no tenant owner", () => {
    expect(
      profileSchema.parse({
        id,
        ownerType: "SYSTEM",
        name: "Facility Dispatcher",
        description: "Scoped dispatch",
        permissionCodes: ["dispatch.respond"],
        active: true,
        version: 1,
        roleIds: [id],
        staffAssignable: true,
        scopeCeiling: "FACILITY_SET",
      }).tenantId,
    ).toBeNull();
  });

  it("refuses malformed optional ownership and membership timestamps", () => {
    expect(
      membershipSchema.safeParse({
        id,
        tenantId: id,
        userId: id,
        status: "ACTIVE",
        joinedAt: at,
        createdAt: at,
        updatedAt: at,
        endedAt: 0,
      }).success,
    ).toBe(false);
    expect(
      profileSchema.safeParse({
        id,
        ownerType: "TENANT",
        name: "Dispatcher",
        description: "Scoped dispatch",
        permissionCodes: ["dispatch.respond"],
        active: true,
        version: 1,
        roleIds: [id],
        staffAssignable: false,
        scopeCeiling: "FACILITY_SET",
        tenantId: "foreign-not-an-id",
      }).success,
    ).toBe(false);
  });
});
