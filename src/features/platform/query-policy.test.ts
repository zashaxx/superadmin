import { describe, expect, it } from "vitest";
import { platformQueryPolicy } from "./query-policy";

describe("platform collection freshness", () => {
  it.each(["bookings", "trips", "safety-incidents"])(
    "refreshes %s while visible",
    (resource) => {
      expect(platformQueryPolicy(resource)).toEqual({
        staleTime: 15_000,
        refetchInterval: 15_000,
        refetchIntervalInBackground: false,
      });
    },
  );
  it.each(["providers", "facilities", "tenants", "grants"])(
    "does not poll static %s",
    (resource) => {
      expect(platformQueryPolicy(resource)).toEqual({
        staleTime: 300_000,
        refetchInterval: false,
        refetchIntervalInBackground: false,
      });
    },
  );
});
