import { z } from "zod";
import type { components } from "@/lib/api/generated";

const operatingStatus = z.enum(["PENDING", "ACTIVE", "SUSPENDED", "CLOSED"]);
const identity = {
  id: z.uuid(),
  operatingStatus,
  version: z.number().int().positive(),
};

export const provider = z.looseObject({
  ...identity,
  legalName: z.string(),
  displayName: z.string(),
  registrationNumber: z.string().nullable(),
}) satisfies z.ZodType<components["schemas"]["ProviderDirectoryItemDto"]>;

export const facility = z.looseObject({
  ...identity,
  tenantId: z.uuid(),
  geographicUnitId: z.uuid(),
  name: z.string(),
  facilityType: z.string(),
  publicPhone: z.string().nullable(),
}) satisfies z.ZodType<components["schemas"]["FacilityDirectoryItemDto"]>;
