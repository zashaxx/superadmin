"use client";

import { useQuery } from "@tanstack/react-query";
import dynamic from "next/dynamic";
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

const LocationMap = dynamic(() => import("@/components/LocationMap"), {
  ssr: false,
});

const position = z
  .object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
    accuracyMeters: z.number().nonnegative(),
    headingDegrees: z.number().optional(),
    speedMetersPerSecond: z.number().optional(),
  })
  .transform(({ headingDegrees, speedMetersPerSecond, ...coordinates }) => ({
    ...coordinates,
    ...(headingDegrees === undefined ? {} : { headingDegrees }),
    ...(speedMetersPerSecond === undefined ? {} : { speedMetersPerSecond }),
  }));
const tracking = z.union([
  z.object({
    tripId: uuid,
    position,
    quality: z.enum(["GOOD", "REDUCED", "POOR"]),
    freshness: z.enum(["LIVE", "STALE", "UNAVAILABLE"]),
    ageSeconds: z.number().nonnegative(),
    sequence: z.string(),
    capturedAt: at,
    receivedAt: at,
    version: z.number().int().positive(),
  }),
  z.object({ tripId: uuid, freshness: z.literal("UNAVAILABLE") }),
]) satisfies z.ZodType<components["schemas"]["TripTracking"]>;

export function TripTracking({
  tripId,
  onClose,
}: {
  tripId: string;
  onClose: () => void;
}) {
  const access = useConsoleAccess();
  const allowed = access.permissionCodes.includes("tracking.read");
  const query = useQuery({
    queryKey: queryKey(access.scope, "trip-tracking", tripId),
    queryFn: ({ signal }) =>
      requestData(
        `/authority/trips/${encodeURIComponent(tripId)}/tracking`,
        tracking,
        { scope: access.scope, signal },
      ),
    enabled: allowed,
    staleTime: 5_000,
    refetchInterval: 10_000,
    refetchIntervalInBackground: false,
    retry: false,
  });
  const data = query.data;
  const point = data && "position" in data ? data.position : null;
  if (!allowed) return <NoAccess what="the tracking read permission" />;
  return (
    <Panel
      title="Trip tracking"
      description={
        <>
          Trip <code>{tripId}</code>. Read-only positions refresh every 10
          seconds while this view is open.
        </>
      }
      actions={
        <Button compact variant="secondary" onClick={onClose}>
          Close tracking
        </Button>
      }
    >
      {query.isPending ? (
        <Loading label="Loading trip position" />
      ) : query.isError ? (
        <Problem error={query.error} retry={() => void query.refetch()} />
      ) : data && point && "position" in data ? (
        <>
          <dl className="details-grid">
            <div>
              <dt>Freshness</dt>
              <dd>
                <Status value={data.freshness} />
              </dd>
            </div>
            <div>
              <dt>Quality</dt>
              <dd>{data.quality}</dd>
            </div>
            <div>
              <dt>Captured</dt>
              <dd>
                <Time value={data.capturedAt} />
              </dd>
            </div>
            <div>
              <dt>Received</dt>
              <dd>
                <Time value={data.receivedAt} />
              </dd>
            </div>
            <div>
              <dt>Age reported by server</dt>
              <dd>{data.ageSeconds} seconds</dd>
            </div>
            <div>
              <dt>Coordinates</dt>
              <dd>
                {point.latitude.toFixed(5)}, {point.longitude.toFixed(5)} ·
                accuracy {point.accuracyMeters} m
              </dd>
            </div>
          </dl>
          {data.freshness !== "LIVE" && (
            <p className="callout callout-warning">
              This position is {data.freshness.toLowerCase()}. It does not
              establish the ambulance's current location.
            </p>
          )}
          <LocationMap
            title="Authority trip location"
            selectedMarkerId={tripId}
            markers={[
              {
                id: tripId,
                label: `Trip ${tripId.slice(0, 8)} · ${data.freshness.toLowerCase()}`,
                ...point,
                tone: data.freshness === "LIVE" ? "ambulance" : "stale",
              },
            ]}
          />
        </>
      ) : (
        <p className="muted" role="status">
          No position is available for this trip.
        </p>
      )}
      <Button
        variant="secondary"
        disabled={query.isFetching}
        onClick={() => void query.refetch()}
      >
        {query.isFetching ? "Refreshing…" : "Refresh position"}
      </Button>
    </Panel>
  );
}
