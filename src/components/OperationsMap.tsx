"use client";

import { Ambulance as AmbulanceIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { readGeoPoint, trackingLocation } from "../domain/geography";
import type { Tracking } from "../domain/models";
import { useAdmin } from "../state/AdminContext";
import LocationMap, { type LocationMarker } from "./LocationMap";

export default function OperationsMap({
  tripId,
  tracking,
  compact,
  large,
  selectedTripId,
  onSelectTrip,
}: {
  tripId?: string;
  tracking?: Tracking;
  compact?: boolean;
  large?: boolean;
  selectedTripId?: string;
  onSelectTrip?: (id: string) => void;
}) {
  const { trips, ambulances, facilities, mode, now, can } = useAdmin();
  const [selection, setSelection] = useState<string>();
  const active = useMemo(
    () =>
      trips.filter(
        (trip) =>
          !["COMPLETED", "CANCELLED"].includes(trip.status) &&
          (!tripId || trip.id === tripId),
      ),
    [trips, tripId],
  );
  const points = useMemo(
    () =>
      can("tracking.read")
        ? active.flatMap((trip) => {
            const location = trackingLocation(
              trip.id === tripId && tracking ? tracking : trip.tracking,
              now,
            );
            if (!location.point || location.freshness === "UNAVAILABLE")
              return [];
            return [{ trip, ...location }];
          })
        : [],
    [active, tripId, tracking, now, can],
  );
  const markers = useMemo<LocationMarker[]>(
    () => [
      ...points.flatMap(({ trip, point, freshness }) =>
        point
          ? [
              {
                ...point,
                id: trip.id,
                label: `Track ${ambulances.find((item) => item.id === trip.ambulanceId)?.plateNumber ?? trip.id}`,
                tone:
                  freshness === "STALE"
                    ? ("stale" as const)
                    : ("ambulance" as const),
              },
            ]
          : [],
      ),
      ...(tripId
        ? []
        : facilities.flatMap((facility) => {
            const point = readGeoPoint(facility);
            return point
              ? [
                  {
                    ...point,
                    id: `facility:${facility.id}`,
                    label: facility.name,
                    tone: "facility" as const,
                  },
                ]
              : [];
          })),
    ],
    [points, ambulances, facilities, tripId],
  );
  const selectedMarkerId = tripId ?? selectedTripId ?? selection;
  const selected =
    points.find(({ trip }) => trip.id === selectedMarkerId) ?? points[0];
  return (
    <div
      className={`operations-map ${compact ? "map-compact" : ""} ${large ? "map-large" : ""}`}
    >
      <LocationMap
        title="Ambulance GPS map"
        markers={markers}
        {...(selectedMarkerId !== undefined && { selectedMarkerId })}
        onMarkerSelect={(id) => {
          if (!id.startsWith("facility:")) {
            setSelection(id);
            onSelectTrip?.(id);
          }
        }}
      />
      <div className="map-caption">
        {mode === "demo" ? "SAMPLE GPS POSITIONS" : "REPORTED AMBULANCE GPS"}
      </div>
      {!points.length && (
        <div className="gps-map-empty" role="status">
          No valid ambulance GPS position received.
        </div>
      )}
      {selected?.point && (
        <div className="map-vehicle-pill">
          <span className="vehicle-symbol">
            <AmbulanceIcon size={20} />
          </span>
          <div>
            <strong>
              {ambulances.find(
                (ambulance) => ambulance.id === selected.trip.ambulanceId,
              )?.plateNumber ?? "Ambulance"}
            </strong>
            <span className="caption muted">
              {selected.freshness} · {selected.ageSeconds ?? "—"}s old
            </span>
            <span className="caption muted">
              {selected.point.latitude.toFixed(5)},{" "}
              {selected.point.longitude.toFixed(5)}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
