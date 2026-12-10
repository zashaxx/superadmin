"use client";

import { useMemo } from "react";
import { type GeoPoint, readGeoPoint } from "../domain/geography";
import { formatDateTime } from "../lib/format";
import LocationMap from "./LocationMap";

export default function GeographicMap({
  point,
  title,
  markerLabel = "GPS location",
}: {
  point: GeoPoint;
  title: string;
  markerLabel?: string;
}) {
  const valid = useMemo(() => readGeoPoint(point), [point]);
  const markers = useMemo(
    () =>
      valid
        ? [{ ...valid, id: "sender", label: markerLabel, tone: "sos" as const }]
        : [],
    [valid, markerLabel],
  );
  if (!valid)
    return (
      <p role="status">
        GPS location unavailable. No valid sender coordinates were received.
      </p>
    );
  return (
    <div className="geographic-point">
      <LocationMap title={title} markers={markers} selectedMarkerId="sender" />
      <div className="geographic-point-details">
        <strong>
          {valid.latitude.toFixed(5)}, {valid.longitude.toFixed(5)}
        </strong>
        {valid.accuracyMeters !== undefined && (
          <span>Accuracy: {valid.accuracyMeters} m</span>
        )}
        {valid.capturedAt && (
          <span>Reported {formatDateTime(valid.capturedAt)}</span>
        )}
      </div>
    </div>
  );
}
