import { z } from "zod";
import type {
  AdminRepository,
  AdminSnapshot,
} from "../../application/AdminRepository";
import { readPermissions } from "../../application/readPermissions";
import { createEmptyAdminData } from "../../domain/adminData";
import { maintenanceFields } from "../../domain/commandSchemas";
import type { AdminData } from "../../domain/models";
import { normalizeResource } from "./normalizeResource";
import { resourcePaths } from "./resourcePaths";
import type { TenantApi } from "./TenantApi";

const listRows = z.array(
  z.looseObject({
    id: z.string(),
    facilityId: z.string().exactOptional(),
    facilityIds: z.array(z.string()).exactOptional(),
  }),
);
export const legacyTrackingSchema = z.object({
  tripId: z.string(),
  freshness: z.enum(["LIVE", "STALE", "UNAVAILABLE"]),
  position: z
    .object({
      latitude: z.number(),
      longitude: z.number(),
      accuracyMeters: z.number(),
      headingDegrees: z.number().exactOptional(),
      speedMetersPerSecond: z.number().exactOptional(),
    })
    .exactOptional(),
  quality: z.enum(["GOOD", "REDUCED", "POOR"]).exactOptional(),
  ageSeconds: z.number().exactOptional(),
  sequence: z.string().exactOptional(),
  capturedAt: z.string().exactOptional(),
  receivedAt: z.string().exactOptional(),
  version: z.number().exactOptional(),
});
const maintenanceRows = z.array(
  z.looseObject({
    ...maintenanceFields.shape,
    id: z.string(),
    ambulanceId: z.string(),
    version: z.number(),
    facilityId: z.string().exactOptional(),
    plateNumber: z.string().exactOptional(),
    createdAt: z.string().exactOptional(),
    updatedAt: z.string().exactOptional(),
  }),
);

// Keep each result with its source, including on rejection; preserve input order.
function loadEach<T, R>(inputs: readonly T[], load: (input: T) => Promise<R>) {
  return Promise.all(
    inputs.map(async (input) => {
      try {
        return {
          input,
          status: "fulfilled" as const,
          value: await load(input),
        };
      } catch (reason) {
        return { input, status: "rejected" as const, reason };
      }
    }),
  );
}

type CacheResource = (
  key: keyof AdminData,
  loader: () => Promise<Record<string, unknown>[]>,
) => Promise<Record<string, unknown>[]>;
export class HttpAdminRepository implements AdminRepository {
  constructor(
    private api: TenantApi,
    private cache: CacheResource = (_key, loader) => loader(),
  ) {}
  async loadSnapshot(
    granted: readonly string[],
    previous: AdminData,
    signal: AbortSignal,
  ): Promise<AdminSnapshot> {
    const listKeys = Object.keys(readPermissions)
      .filter(
        (key): key is keyof AdminData =>
          key !== "maintenance" && Object.hasOwn(resourcePaths, key),
      )
      .filter((key) => granted.includes(readPermissions[key]));
    const results = await loadEach(listKeys, async (key) => {
      const items = await this.cache(key, async () => {
        const rows = await this.api.list<unknown>(
          `/api/v1/tenant/${resourcePaths[key]}`,
          signal,
        );
        const result = listRows.safeParse(rows);
        if (!result.success)
          throw new Error("The server returned an invalid resource list.");
        return result.data;
      });
      return { key, items };
    });
    const next = createEmptyAdminData();
    const failures: string[] = [];
    const restore = <K extends keyof AdminData>(key: K) => {
      next[key] = previous[key];
    };
    results.forEach((result) => {
      if (result.status === "fulfilled") {
        const { key, items } = result.value;
        (next as unknown as Record<string, unknown>)[key] = normalizeResource(
          key,
          items,
        );
      } else {
        const key = result.input;
        restore(key);
        failures.push(
          `${key}: ${result.reason instanceof Error ? result.reason.message : "Unable to load"}`,
        );
      }
    });
    const failedResources = results.filter(
      (result) => result.status === "rejected",
    ).length;
    if (granted.includes("tracking.read")) {
      next.trips = next.trips.map((trip) => ({ ...trip }));
      const active = next.trips.filter(
        (t) => !["COMPLETED", "CANCELLED"].includes(t.status),
      );
      const tracking = await loadEach(active, async (trip) => {
        const response = await this.api.request<unknown>(
          `/api/v1/tenant/trips/${encodeURIComponent(trip.id)}/tracking`,
          { signal },
        );
        const parsed = legacyTrackingSchema.parse(response);
        if (parsed.tripId !== trip.id)
          throw new Error("Tracking does not match the requested trip.");
        return parsed;
      });
      tracking.forEach((result) => {
        const trip = result.input;
        if (result.status === "fulfilled") trip.tracking = result.value;
        else {
          const cached = previous.trips.find((t) => t.id === trip.id)?.tracking;
          if (cached) trip.tracking = cached;
          else delete trip.tracking;
          failures.push(`Tracking unavailable for trip ${trip.id}.`);
        }
      });
    }
    if (granted.includes("maintenance.read") && next.ambulances.length) {
      const records = await loadEach(next.ambulances, async (ambulance) => {
        const rows = await this.api.list<unknown>(
          `/api/v1/tenant/ambulances/${encodeURIComponent(ambulance.id)}/maintenance-records`,
          signal,
        );
        const parsed = maintenanceRows.parse(rows);
        if (parsed.some((record) => record.ambulanceId !== ambulance.id))
          throw new Error(
            "Maintenance does not match the requested ambulance.",
          );
        return parsed;
      });
      records.forEach((result) => {
        if (result.status === "fulfilled")
          next.maintenance.push(...result.value);
        else {
          next.maintenance.push(
            ...previous.maintenance.filter(
              (record) => record.ambulanceId === result.input.id,
            ),
          );
          failures.push("Maintenance could not be fully loaded.");
        }
      });
    }
    return {
      data: next,
      failures,
      unavailable: failedResources === listKeys.length && listKeys.length > 0,
    };
  }
}
