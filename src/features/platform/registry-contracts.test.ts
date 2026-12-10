import { describe, expect, it } from "vitest";
import { facility, provider } from "./registry-contracts";

const id = "10000000-0000-4000-8000-000000000001";

describe("platform registry wire contracts", () => {
  it("accepts an existing provider whose registration number is not recorded", () => {
    expect(
      provider.parse({
        id,
        legalName: "Existing Hospital",
        displayName: "Existing Hospital",
        registrationNumber: null,
        operatingStatus: "ACTIVE",
        version: 1,
      }).registrationNumber,
    ).toBeNull();
  });
  it("keeps facility public contacts nullable and refuses an invented operating state", () => {
    const record = {
      id,
      tenantId: id,
      geographicUnitId: id,
      name: "Hospital base",
      facilityType: "BASE",
      publicPhone: null,
      operatingStatus: "ACTIVE",
      version: 1,
    };
    expect(facility.parse(record).publicPhone).toBeNull();
    expect(
      facility.safeParse({ ...record, operatingStatus: "PROVISIONED" }).success,
    ).toBe(false);
  });
});
