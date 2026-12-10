import { describe, expect, it, vi } from "vitest";
import { createSampleData, requiredFixtureValue } from "../../data/sample";
import { createEmptyAdminData } from "../../domain/adminData";
import type { Session } from "../../domain/models";
import { HttpAdminRepository } from "./HttpAdminRepository";
import { TenantApi } from "./TenantApi";

const session: Session = {
  tenantId: "tenant-1",
  facilityId: "facility-1",
  role: "administrator",
  token: "test-token",
  aal2: false,
};
const envelope = (data: unknown) =>
  new Response(JSON.stringify({ data }), { status: 200 });
const list = (items: unknown[]) => envelope({ items, nextCursor: null });
function repository(fetcher: typeof fetch) {
  return new HttpAdminRepository(
    new TenantApi("https://example.invalid", session, fetcher),
  );
}

describe("live snapshot loading", () => {
  it("retains the affected cached resource when a list contains a malformed row", async () => {
    const previous = createSampleData();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(list([null]));
    const result = await repository(fetcher).loadSnapshot(
      ["booking.read"],
      previous,
      new AbortController().signal,
    );
    expect(result.data.bookings).toBe(previous.bookings);
    expect(result.failures[0]).toContain("bookings");
    expect(result.unavailable).toBe(true);
  });

  it("retains tracking only for the trip that owns it after an invalid response", async () => {
    const previous = createSampleData();
    const first = requiredFixtureValue(previous.trips[0]);
    const second = requiredFixtureValue(previous.trips[1]);
    const { tracking: _tracking, ...withoutTracking } = second;
    previous.trips = [first, withoutTracking];
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(list(previous.trips))
      .mockResolvedValueOnce(envelope({ tripId: second.id, freshness: "LIVE" }))
      .mockResolvedValueOnce(
        envelope({ tripId: second.id, freshness: "unknown" }),
      );
    const result = await repository(fetcher).loadSnapshot(
      ["trip.read", "tracking.read"],
      previous,
      new AbortController().signal,
    );
    expect(result.data.trips[0]?.tracking).toEqual(first.tracking);
    expect(result.data.trips[1]).not.toHaveProperty("tracking");
    expect(result.failures).toEqual([
      `Tracking unavailable for trip ${first.id}.`,
      `Tracking unavailable for trip ${second.id}.`,
    ]);
  });
  it("preserves successful resources and cached failed resources during a partial outage", async () => {
    const before = createSampleData();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(list([{ id: "new-booking" }]))
      .mockResolvedValueOnce(new Response("", { status: 503 }));
    const result = await repository(fetcher).loadSnapshot(
      ["booking.read", "ambulance.read"],
      before,
      new AbortController().signal,
    );
    expect(result.data.bookings).toEqual([{ id: "new-booking" }]);
    expect(result.data.ambulances).toBe(before.ambulances);
    expect(result.failures[0]).toContain("ambulances");
    expect(result.unavailable).toBe(false);
  });
  it("does not mutate cached trip records when list loading fails but tracking succeeds", async () => {
    const before = createSampleData();
    const trip = requiredFixtureValue(before.trips[0]);
    before.trips = [trip];
    trip.status = "ASSIGNED";
    const original = structuredClone(before);
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("", { status: 503 }))
      .mockResolvedValueOnce(
        envelope({
          tripId: trip.id,
          freshness: "LIVE",
          capturedAt: "2026-11-23T00:00:00Z",
        }),
      );
    const result = await repository(fetcher).loadSnapshot(
      ["trip.read", "tracking.read"],
      before,
      new AbortController().signal,
    );
    expect(before).toEqual(original);
    expect(result.data.trips[0]?.tracking?.capturedAt).toBe(
      "2026-11-23T00:00:00Z",
    );
    expect(result.unavailable).toBe(true);
  });
  it("starts each maintenance snapshot with fresh arrays and retains cached maintenance on failure", async () => {
    const before = createSampleData();
    const ambulance = requiredFixtureValue(before.ambulances[0]);
    const maintenance = {
      ...requiredFixtureValue(before.maintenance[0]),
      ambulanceId: ambulance.id,
    };
    before.maintenance = [maintenance];
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(list([ambulance]))
      .mockResolvedValueOnce(list([maintenance]))
      .mockResolvedValueOnce(list([ambulance]))
      .mockResolvedValueOnce(new Response("", { status: 503 }));
    const adapter = repository(fetcher);
    const first = await adapter.loadSnapshot(
      ["ambulance.read", "maintenance.read"],
      before,
      new AbortController().signal,
    );
    const second = await adapter.loadSnapshot(
      ["ambulance.read", "maintenance.read"],
      first.data,
      new AbortController().signal,
    );
    expect(first.data.maintenance).toEqual([maintenance]);
    expect(second.data.maintenance).toEqual([maintenance]);
    expect(second.failures).toContain("Maintenance could not be fully loaded.");
    expect(createEmptyAdminData().maintenance).toEqual([]);
  });
  it("normalizes live document metadata and retired role flags at the adapter boundary", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        list([
          {
            id: "document-1",
            subject: { type: "AMBULANCE", ambulanceId: "asset-1" },
            declaredMimeType: "application/pdf",
          },
        ]),
      )
      .mockResolvedValueOnce(list([{ id: "role-1", active: false }]))
      .mockResolvedValueOnce(list([{ id: "profile-1", active: false }]));
    const result = await repository(fetcher).loadSnapshot(
      ["document.metadata.read", "access.role.read"],
      createEmptyAdminData(),
      new AbortController().signal,
    );
    expect(result.data.documents[0]).toMatchObject({
      subjectType: "AMBULANCE",
      subjectId: "asset-1",
      mimeType: "application/pdf",
    });
    expect(result.data.roles[0]?.status).toBe("RETIRED");
    expect(result.data.roleProfiles[0]?.status).toBe("RETIRED");
    expect(result.failures).toEqual([]);
  });
});
