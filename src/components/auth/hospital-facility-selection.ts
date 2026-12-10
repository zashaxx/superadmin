import type { Facility } from "@/domain/models";

export function initialTenantFacility(
  scopeType: "TENANT" | "FACILITY_SET",
  tenantId: string,
  selectedFacilityId: string | null,
  facilities: readonly Pick<Facility, "id" | "tenantId" | "operatingStatus">[],
): string | null {
  if (scopeType !== "TENANT" || selectedFacilityId !== null) return null;
  return (
    facilities.find(
      (facility) =>
        facility.tenantId === tenantId && facility.operatingStatus === "ACTIVE",
    )?.id ?? null
  );
}
