import { describe, expect, it, vi } from "vitest";
import type { z } from "zod";
import { ApiError, type RequestOptions } from "../../lib/api/console-client";
import { HospitalOperations } from "./HospitalOperations";

const tenantId = "10000000-0000-4000-8000-000000000001";
const facilityId = "10000000-0000-4000-8000-000000000002";
const other = "10000000-0000-4000-8000-000000000003";
const id = "10000000-0000-4000-8000-000000000004";
const at = "2026-12-10T12:00:00.000Z";
const scope = { kind: "tenant", tenantId, facilityId } as const;
const booking = {
  id,
  version: 3,
  createdAt: at,
  updatedAt: at,
  bookingReference: "B-1",
  pickup: { latitude: 0, longitude: 0 },
  status: "ACTIVE",
  urgency: "EMERGENCY",
  serviceCategory: "BLS",
  searchDeadline: at,
};

function transport(
  replies: (path: string, options: RequestOptions) => unknown,
) {
  return async <T>(
    path: string,
    schema: z.ZodType<T>,
    options: RequestOptions,
  ): Promise<T> => schema.parse(replies(path, options));
}

describe("authenticated hospital operations", () => {
  it("refuses malformed access profiles instead of casting them into staff state", async () => {
    const api = new HospitalOperations(
      scope,
      transport(() => ({
        items: [{ id, version: 1, name: 42 }],
        nextCursor: null,
      })),
    );
    const result = await api.snapshot(
      ["access.role.read"],
      new AbortController().signal,
    );
    expect(result.data.roles).toEqual([]);
    expect(result.data.roleProfiles).toEqual([]);
    expect(result.unavailable).toBe(true);
  });
  it("requests only granted resources, following opaque cursors and de-duplicating IDs", async () => {
    const replies = vi.fn((_path: string, options: RequestOptions) => {
      const { cursor } = options.query ?? {};
      return { items: [booking], nextCursor: cursor ? null : "opaque-2" };
    });
    const api = new HospitalOperations(scope, transport(replies));
    const snapshot = await api.snapshot(
      ["booking.read"],
      new AbortController().signal,
    );
    expect(snapshot.data.bookings).toHaveLength(1);
    expect(replies.mock.calls.map(([path]) => path)).toEqual([
      "/api/v1/tenant/bookings",
      "/api/v1/tenant/bookings",
    ]);
    expect(replies.mock.calls[1]?.[1]).toMatchObject({
      scope,
      query: { cursor: "opaque-2" },
    });
  });
  it.each([401, 403, 423])(
    "drops data after an access refusal (%s) and never takes a foreign facility from a scoped response",
    async (status) => {
      const send = transport(() => ({
        items: [
          {
            id: other,
            tenantId,
            facilityType: "HOSPITAL",
            name: "Another facility",
            operatingStatus: "ACTIVE",
            geographicUnitId: id,
            version: 1,
            publicPhone: null,
          },
        ],
        nextCursor: null,
      }));
      const api = new HospitalOperations(scope, send);
      expect(
        (await api.snapshot(["facility.read"], new AbortController().signal))
          .data.facilities,
      ).toEqual([]);
      const cached = await new HospitalOperations(
        scope,
        transport(() => ({ items: [booking], nextCursor: null })),
      ).snapshot(["booking.read"], new AbortController().signal);
      const denied = new HospitalOperations(
        scope,
        transport(() => {
          throw new ApiError(status, "ACCESS.FORBIDDEN", "Denied", false);
        }),
      );
      const result = await denied.snapshot(
        ["booking.read"],
        new AbortController().signal,
        cached.data,
      );
      expect(result.data.bookings).toEqual([]);
      expect(result.unavailable).toBe(true);
    },
  );
  it("rejects malformed live coordinates and never replaces them with sample data", async () => {
    const api = new HospitalOperations(
      scope,
      transport(() => ({
        items: [{ ...booking, pickup: { latitude: "0", longitude: 0 } }],
        nextCursor: null,
      })),
    );
    const result = await api.snapshot(
      ["booking.read"],
      new AbortController().signal,
    );
    expect(result.unavailable).toBe(true);
    expect(result.data.bookings).toEqual([]);
  });
});
