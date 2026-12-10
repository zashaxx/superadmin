import { describe, expect, it } from "vitest";
import { initialTenantFacility } from "./hospital-facility-selection";

const active = {
  id: "00000000-0000-4000-8000-000000000001",
  tenantId: "00000000-0000-4000-8000-000000000002",
  operatingStatus: "ACTIVE",
};

describe("tenant facility context", () => {
  it("selects only an active facility in the selected tenant for an initial tenant-wide context", () => {
    expect(
      initialTenantFacility("TENANT", active.tenantId, null, [
        { ...active, id: "foreign", tenantId: "another-tenant" },
        { ...active, id: "suspended", operatingStatus: "SUSPENDED" },
        active,
      ]),
    ).toBe(active.id);
  });

  it("does not select for a facility-set assignment, replace an existing choice, or invent a facility", () => {
    expect(
      initialTenantFacility("FACILITY_SET", active.tenantId, null, [active]),
    ).toBeNull();
    expect(
      initialTenantFacility("TENANT", active.tenantId, "chosen", [active]),
    ).toBeNull();
    expect(
      initialTenantFacility("TENANT", active.tenantId, null, []),
    ).toBeNull();
  });
});
