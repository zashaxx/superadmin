"use client";

import { useQuery } from "@tanstack/react-query";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { Button } from "@/components/ui";
import { queryKey, requestData } from "@/lib/api/console-client";
import type { components } from "@/lib/api/generated";
import {
  at,
  Loading,
  NoAccess,
  Panel,
  Problem,
  Status,
  Time,
  uuid,
} from "./shared";

const common = {
  id: uuid,
  version: z.number().int().positive(),
  createdAt: at,
  updatedAt: at,
};
const booking = z
  .object({
    ...common,
    bookingReference: z.string(),
    serviceCategory: z.string(),
    urgency: z.enum(["ROUTINE", "URGENT", "EMERGENCY"]),
    status: z.enum([
      "REQUESTED",
      "SEARCHING",
      "PROVIDER_ACCEPTED",
      "ACTIVE",
      "COMPLETED",
      "CANCELLED",
      "UNFULFILLED",
    ]),
    pickupGeographicUnitId: uuid,
    destinationGeographicUnitId: uuid.optional(),
  })
  .transform(({ destinationGeographicUnitId, ...row }) => ({
    ...row,
    ...(destinationGeographicUnitId === undefined
      ? {}
      : { destinationGeographicUnitId }),
  })) satisfies z.ZodType<components["schemas"]["AuthorityBooking"]>;
const trip = z
  .object({
    ...common,
    bookingId: uuid,
    tenantId: uuid,
    facilityId: uuid,
    status: z.enum([
      "ASSIGNED",
      "PREPARING_TO_DEPART",
      "EN_ROUTE_TO_PICKUP",
      "ARRIVED_AT_PICKUP",
      "PATIENT_ON_BOARD",
      "EN_ROUTE_TO_DESTINATION",
      "ARRIVED_AT_DESTINATION",
      "COMPLETED",
      "CANCELLED",
    ]),
    startedAt: at.optional(),
    completedAt: at.optional(),
    cancelledAt: at.optional(),
  })
  .transform(({ startedAt, completedAt, cancelledAt, ...row }) => ({
    ...row,
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(completedAt === undefined ? {} : { completedAt }),
    ...(cancelledAt === undefined ? {} : { cancelledAt }),
  })) satisfies z.ZodType<components["schemas"]["AuthorityTrip"]>;
const incident = z
  .object({
    ...common,
    incidentType: z.enum(["SOS", "SAFETY_CONCERN", "ROUTE_DEVIATION"]),
    severity: z.enum(["CRITICAL", "HIGH", "MEDIUM"]),
    status: z.enum(["OPEN", "ACKNOWLEDGED", "ESCALATED", "RESOLVED"]),
    escalationTier: z.number().int().nonnegative(),
    tripId: uuid.optional(),
    bookingId: uuid.optional(),
    tenantId: uuid.optional(),
    facilityId: uuid.optional(),
  })
  .transform(({ tripId, bookingId, tenantId, facilityId, ...row }) => ({
    ...row,
    ...(tripId === undefined ? {} : { tripId }),
    ...(bookingId === undefined ? {} : { bookingId }),
    ...(tenantId === undefined ? {} : { tenantId }),
    ...(facilityId === undefined ? {} : { facilityId }),
  })) satisfies z.ZodType<components["schemas"]["AuthoritySafetyIncident"]>;

const records = {
  bookings: { permission: "booking.read" },
  trips: { permission: "trip.read" },
  "safety-incidents": { permission: "safety.incident.read" },
} as const;
export type OperationsSelection = {
  readonly kind: keyof typeof records;
  readonly id: string;
};

export function OperationsDetail({
  selection,
  onClose,
}: {
  selection: OperationsSelection;
  onClose: () => void;
}) {
  const access = useConsoleAccess();
  const { kind, id } = selection;
  const config = records[kind];
  const allowed = access.permissionCodes.includes(config.permission);
  const detail = useQuery({
    queryKey: queryKey(access.scope, kind, "detail", id),
    queryFn: async ({
      signal,
    }): Promise<
      z.infer<typeof booking> | z.infer<typeof trip> | z.infer<typeof incident>
    > => {
      const path = `/authority/${kind}/${encodeURIComponent(id)}`;
      const options = { scope: access.scope, signal };
      switch (kind) {
        case "bookings":
          return requestData(path, booking, options);
        case "trips":
          return requestData(path, trip, options);
        case "safety-incidents":
          return requestData(path, incident, options);
      }
    },
    enabled: allowed,
    retry: false,
  });
  if (!allowed) return <NoAccess what={config.permission} />;
  return (
    <Panel
      title="Record detail"
      description="Read-only authority projection. Patient details and tenant commands are not exposed."
      actions={
        <Button variant="secondary" compact onClick={onClose}>
          Close record detail
        </Button>
      }
    >
      {detail.isPending && <Loading label="Loading record detail" />}
      {detail.isError && (
        <Problem error={detail.error} retry={() => void detail.refetch()} />
      )}
      {detail.data && !detail.isError && (
        <dl className="details-grid">
          {Object.entries(detail.data).map(([name, value]) => (
            <div key={name}>
              <dt>
                {name
                  .replace(/([A-Z])/g, " $1")
                  .replace(/^./, (letter) => letter.toUpperCase())}
              </dt>
              <dd>
                {name.endsWith("At") && typeof value === "string" ? (
                  <Time value={value} />
                ) : name === "status" || name === "severity" ? (
                  <Status value={String(value)} />
                ) : (
                  String(value)
                )}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </Panel>
  );
}
