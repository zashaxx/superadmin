import type { Tracking } from "./models";

export interface GeoPoint {
  latitude: number;
  longitude: number;
  label?: string;
  accuracyMeters?: number;
  capturedAt?: string;
}

export function readGeoPoint(value: unknown): GeoPoint | undefined {
  if (
    !value ||
    typeof value !== "object" ||
    !("latitude" in value) ||
    !("longitude" in value)
  )
    return undefined;
  const { latitude, longitude } = value;
  if (
    typeof latitude !== "number" ||
    typeof longitude !== "number" ||
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  )
    return undefined;
  const label = "label" in value ? value.label : undefined;
  const accuracyMeters =
    "accuracyMeters" in value ? value.accuracyMeters : undefined;
  const capturedAt = "capturedAt" in value ? value.capturedAt : undefined;
  return {
    latitude,
    longitude,
    ...(typeof label === "string" && { label }),
    ...(typeof accuracyMeters === "number" &&
      Number.isFinite(accuracyMeters) &&
      accuracyMeters >= 0 && { accuracyMeters }),
    ...(typeof capturedAt === "string" &&
      Number.isFinite(Date.parse(capturedAt)) && { capturedAt }),
  };
}

export function trackingLocation(tracking: Tracking | undefined, now: number) {
  const point = readGeoPoint(tracking?.position);
  const captured = tracking?.capturedAt
    ? Date.parse(tracking.capturedAt)
    : Number.NaN;
  const ageSeconds = Number.isFinite(captured)
    ? Math.max(0, Math.floor((now - captured) / 1000))
    : typeof tracking?.ageSeconds === "number" &&
        Number.isFinite(tracking.ageSeconds)
      ? Math.max(0, tracking.ageSeconds)
      : undefined;
  const freshness =
    !point || tracking?.freshness === "UNAVAILABLE"
      ? "UNAVAILABLE"
      : tracking?.freshness === "STALE" ||
          (ageSeconds !== undefined && ageSeconds > 30)
        ? "STALE"
        : (tracking?.freshness ?? "UNAVAILABLE");
  return { point, ageSeconds, freshness } as const;
}
