import { describe, expect, it } from "vitest";
import { readGeoPoint, trackingLocation } from "./geography";

describe("received GPS locations", () => {
  it("keeps valid zero and worldwide locations instead of projecting them into Kathmandu", () => {
    expect(readGeoPoint({ latitude: 0, longitude: 0 })).toEqual({
      latitude: 0,
      longitude: 0,
    });
    expect(readGeoPoint({ latitude: -33.8688, longitude: 151.2093 })).toEqual({
      latitude: -33.8688,
      longitude: 151.2093,
    });
  });

  it("rejects malformed and out-of-range GPS without coercing missing values to zero", () => {
    for (const value of [
      undefined,
      {},
      { latitude: 95, longitude: 85 },
      { latitude: 27, longitude: 181 },
      { latitude: Number.NaN, longitude: 85 },
      { latitude: null, longitude: null },
    ])
      expect(readGeoPoint(value)).toBeUndefined();
  });

  it("marks the last received position stale after thirty seconds", () => {
    const now = Date.parse("2026-11-24T06:00:00Z");
    expect(
      trackingLocation(
        {
          tripId: "trip",
          freshness: "LIVE",
          capturedAt: "2026-11-24T05:59:29Z",
          position: { latitude: 27.7, longitude: 85.3, accuracyMeters: 10 },
        },
        now,
      ),
    ).toMatchObject({ freshness: "STALE", ageSeconds: 31 });
  });

  it("does not display invalid GPS as live even when the source claims it is live", () => {
    expect(
      trackingLocation(
        {
          tripId: "trip",
          freshness: "LIVE",
          position: { latitude: 95, longitude: 85, accuracyMeters: 10 },
        },
        Date.now(),
      ),
    ).toMatchObject({ freshness: "UNAVAILABLE", point: undefined });
  });

  it("uses a finite reported age when a timestamp is invalid", () => {
    expect(
      trackingLocation(
        {
          tripId: "trip",
          freshness: "LIVE",
          capturedAt: "invalid",
          ageSeconds: 45,
          position: { latitude: 0, longitude: 0, accuracyMeters: 0 },
        },
        Date.now(),
      ),
    ).toMatchObject({ ageSeconds: 45, freshness: "STALE" });
  });
});
