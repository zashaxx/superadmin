import { z } from "zod";
import { createEmptyAdminData } from "../../domain/adminData";
import type { AdminData } from "../../domain/models";
import {
  ApiError,
  type RequestOptions,
  type RequestScope,
} from "../../lib/api/console-client";
import * as schemas from "./hospitalSchemas";

export type HospitalTransport = <T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestOptions,
) => Promise<T>;

function isPermissionRefusal(error: unknown) {
  return error instanceof ApiError && [401, 403, 423].includes(error.status);
}

function failureMessage(error: unknown) {
  return error instanceof Error ? error.message : "Unable to load";
}

export class HospitalOperations {
  constructor(
    private scope: RequestScope,
    private transport: HospitalTransport,
  ) {}

  async collect<T extends { id: string }>(
    path: string,
    item: z.ZodType<T>,
    signal: AbortSignal,
  ): Promise<T[]> {
    const items: T[] = [];
    const ids = new Set<string>();
    const cursors = new Set<string>();
    let cursor: string | undefined;
    for (let page = 0; page < 100; page += 1) {
      const body = await this.transport(
        `/api/v1/tenant/${path}`,
        z.object({ items: z.array(item), nextCursor: z.string().nullable() }),
        {
          scope: this.scope,
          signal,
          ...(cursor && { query: { cursor } }),
        },
      );
      for (const row of body.items) {
        if (ids.has(row.id)) continue;
        ids.add(row.id);
        items.push(row);
      }
      if (!body.nextCursor) return items;
      if (cursors.has(body.nextCursor))
        throw new Error("The server repeated a page cursor.");
      cursors.add(body.nextCursor);
      cursor = body.nextCursor;
    }
    throw new Error("The server returned too many pages.");
  }

  async snapshot(
    granted: readonly string[],
    signal: AbortSignal,
    previous?: AdminData,
  ): Promise<{ data: AdminData; failures: string[]; unavailable: boolean }> {
    const next = createEmptyAdminData();
    const failures: string[] = [];
    let attempted = 0;
    let succeeded = 0;
    const load = async <T extends { id: string }>(
      path: string,
      permission: string,
      schema: z.ZodType<T>,
      apply: (rows: T[]) => void,
      restore: () => void,
    ) => {
      if (!granted.includes(permission)) return;
      attempted += 1;
      try {
        apply(await this.collect(path, schema, signal));
        succeeded += 1;
      } catch (error) {
        if (!isPermissionRefusal(error)) restore();
        failures.push(`${path}: ${failureMessage(error)}`);
      }
    };
    await Promise.all([
      load(
        "providers",
        "provider.read",
        schemas.provider,
        (rows) => {
          next.providers = rows;
        },
        () => {
          next.providers = previous?.providers ?? [];
        },
      ),
      load(
        "facilities",
        "facility.read",
        schemas.facility,
        (rows) => {
          next.facilities = rows.filter(
            (row) =>
              this.scope.kind === "tenant" &&
              row.tenantId === this.scope.tenantId &&
              (this.scope.facilityId === null ||
                row.id === this.scope.facilityId),
          );
        },
        () => {
          next.facilities = previous?.facilities ?? [];
        },
      ),
      load(
        "dispatch-offers",
        "dispatch.offer.read",
        schemas.offer,
        (rows) => {
          next.offers = rows;
        },
        () => {
          next.offers = previous?.offers ?? [];
        },
      ),
      load(
        "bookings",
        "booking.read",
        schemas.booking,
        (rows) => {
          next.bookings = rows;
        },
        () => {
          next.bookings = previous?.bookings ?? [];
        },
      ),
      load(
        "trips",
        "trip.read",
        schemas.trip,
        (rows) => {
          next.trips = rows;
        },
        () => {
          next.trips = previous?.trips ?? [];
        },
      ),
      load(
        "ambulances",
        "ambulance.read",
        schemas.ambulance,
        (rows) => {
          next.ambulances = rows;
        },
        () => {
          next.ambulances = previous?.ambulances ?? [];
        },
      ),
      load(
        "drivers",
        "driver.read",
        schemas.driver,
        (rows) => {
          next.drivers = rows;
        },
        () => {
          next.drivers = previous?.drivers ?? [];
        },
      ),
      load(
        "safety-incidents",
        "safety.incident.read",
        schemas.incident,
        (rows) => {
          next.incidents = rows;
        },
        () => {
          next.incidents = previous?.incidents ?? [];
        },
      ),
      load(
        "documents",
        "document.metadata.read",
        schemas.hospitalDocument,
        (rows) => {
          next.documents = rows;
        },
        () => {
          next.documents = previous?.documents ?? [];
        },
      ),
      load(
        "driver-applications",
        "driver.verify",
        schemas.application,
        (rows) => {
          next.applications = rows;
        },
        () => {
          next.applications = previous?.applications ?? [];
        },
      ),
      load(
        "access/roles",
        "access.role.read",
        schemas.role,
        (rows) => {
          next.roles = rows;
        },
        () => {
          next.roles = previous?.roles ?? [];
        },
      ),
      load(
        "access/role-profiles",
        "access.role.read",
        schemas.roleProfile,
        (rows) => {
          next.roleProfiles = rows;
        },
        () => {
          next.roleProfiles = previous?.roleProfiles ?? [];
        },
      ),
      load(
        "access/assignments",
        "access.assignment.read",
        schemas.assignment,
        (rows) => {
          next.assignments = rows;
        },
        () => {
          next.assignments = previous?.assignments ?? [];
        },
      ),
    ]);
    if (granted.includes("tracking.read")) {
      await Promise.all(
        next.trips
          .filter((row) => !["COMPLETED", "CANCELLED"].includes(row.status))
          .map(async (trip) => {
            try {
              const result = await this.transport(
                `/api/v1/tenant/trips/${encodeURIComponent(trip.id)}/tracking`,
                schemas.tracking,
                { scope: this.scope, signal },
              );
              if (result.tripId !== trip.id)
                throw new Error("Tracking does not match the requested trip.");
              trip.tracking = result;
            } catch (error) {
              const cached = previous?.trips.find(
                (row) => row.id === trip.id,
              )?.tracking;
              if (cached && !isPermissionRefusal(error)) trip.tracking = cached;
              failures.push(`Tracking unavailable for trip ${trip.id}.`);
            }
          }),
      );
    }
    if (granted.includes("maintenance.read")) {
      await Promise.all(
        next.ambulances.map(async (ambulance) => {
          try {
            const rows = await this.collect(
              `ambulances/${encodeURIComponent(ambulance.id)}/maintenance-records`,
              schemas.maintenance,
              signal,
            );
            if (rows.some((row) => row.ambulanceId !== ambulance.id))
              throw new Error("Maintenance does not match the ambulance.");
            next.maintenance.push(...rows);
          } catch (error) {
            failures.push(`maintenance: ${failureMessage(error)}`);
          }
        }),
      );
    }
    return {
      data: next,
      failures,
      unavailable: attempted > 0 && succeeded === 0,
    };
  }
}
