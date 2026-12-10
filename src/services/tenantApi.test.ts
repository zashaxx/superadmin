import { describe, expect, it, vi } from "vitest";
import { createSampleData } from "../data/sample";
import { formatMoney } from "../lib/format";
import type { Session } from "../types";
import {
  ApiError,
  legalNextAction,
  TenantApi,
  tripActions,
  tripStages,
} from "./tenantApi";

const session: Session = {
  tenantId: "tenant-alpha",
  facilityId: "facility-beta",
  role: "dispatcher",
  token: "test-token",
  aal2: false,
};
const envelope = (data: unknown, status = 200) =>
  new Response(
    JSON.stringify({ data, meta: { requestId: "request-sample" } }),
    { status, headers: { "Content-Type": "application/json" } },
  );
describe("tenant HTTP contract", () => {
  it("sends tenant scope, quoted version and a printable idempotency key on mutations", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(envelope({ id: "offer-1", status: "ACCEPTED" }));
    const api = new TenantApi("https://example.invalid/", session, fetcher);
    await api.request("/api/v1/tenant/dispatch-offers/offer-1/acceptance", {
      method: "POST",
      version: 7,
      body: { ambulanceId: "ambulance-1", driverId: "driver-1" },
    });
    const call = fetcher.mock.calls[0];
    if (!call) throw new Error("Expected a tenant API request");
    const [url, options] = call;
    const headers = new Headers(options?.headers);
    expect(url).toBe(
      "https://example.invalid/api/v1/tenant/dispatch-offers/offer-1/acceptance",
    );
    expect(Object.fromEntries(headers)).toMatchObject({
      authorization: "Bearer test-token",
      "x-tenant-id": "tenant-alpha",
      "x-facility-id": "facility-beta",
      "if-match": '"7"',
    });
    expect(headers.get("Idempotency-Key")).toMatch(/^[\x20-\x7E]{16,128}$/);
    expect(JSON.parse(String(options?.body))).toEqual({
      ambulanceId: "ambulance-1",
      driverId: "driver-1",
    });
  });
  it("omits optional facility scope when the tenant-wide session has no facility selected", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(envelope({ items: [] }));
    await new TenantApi(
      "https://example.invalid",
      { ...session, facilityId: "" },
      fetcher,
    ).request("/api/v1/tenant/bookings");
    expect(fetcher).toHaveBeenCalledTimes(1);
    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
    expect(headers.get("X-Tenant-Id")).toBe(session.tenantId);
    expect(headers.has("X-Facility-Id")).toBe(false);
  });
  it("follows nextCursor with the documented afterId parameter", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        envelope({ items: [{ id: "a" }], nextCursor: "a" }),
      )
      .mockResolvedValueOnce(
        envelope({ items: [{ id: "b" }], nextCursor: null }),
      );
    const rows = await new TenantApi(
      "https://example.invalid",
      session,
      fetcher,
    ).list("/api/v1/tenant/bookings");
    expect(rows).toEqual([{ id: "a" }, { id: "b" }]);
    expect(fetcher.mock.calls[1]?.[0]).toBe(
      "https://example.invalid/api/v1/tenant/bookings?afterId=a",
    );
  });
  it("stops an invalid repeated pagination cursor instead of looping forever", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementation(async () => envelope({ items: [], nextCursor: "a" }));
    await expect(
      new TenantApi("https://example.invalid", session, fetcher).list(
        "/api/v1/tenant/bookings",
      ),
    ).rejects.toThrow("repeated a cursor");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("surfaces a 409 for the caller to roll back and refetch", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: { code: "STALE_VERSION", message: "Offer changed" },
          meta: { requestId: "request-conflict" },
        }),
        { status: 409 },
      ),
    );
    const failure = await new TenantApi(
      "https://example.invalid",
      session,
      fetcher,
    )
      .request("/api/v1/tenant/dispatch-offers/a/acceptance", {
        method: "POST",
        version: 1,
      })
      .catch((e) => e);
    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 409,
      code: "STALE_VERSION",
      requestId: "request-conflict",
    });
  });
  it("rejects a successful response without the required data envelope", async () => {
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ status: "SUCCESS" }), { status: 200 }),
      );
    await expect(
      new TenantApi("https://example.invalid", session, fetcher).request(
        "/api/v1/tenant/trips",
      ),
    ).rejects.toThrow("unexpected response");
  });
  it("does not fall back to demo data when live configuration or authentication is missing", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(
      new TenantApi("", session, fetcher).request("/api/v1/tenant/trips"),
    ).rejects.toThrow("NEXT_PUBLIC_API_BASE_URL");
    await expect(
      new TenantApi(
        "https://example.invalid",
        { ...session, token: "" },
        fetcher,
      ).request("/api/v1/tenant/trips"),
    ).rejects.toMatchObject({ status: 401 });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("rejects malformed mutation idempotency keys before sending", async () => {
    const fetcher = vi.fn<typeof fetch>();
    await expect(
      new TenantApi("https://example.invalid", session, fetcher).request(
        "/api/v1/tenant/trips/a/completion",
        { method: "POST", version: 1, idempotencyKey: "short" },
      ),
    ).rejects.toThrow("Invalid idempotency");
    expect(fetcher).not.toHaveBeenCalled();
  });
});
describe("operational model", () => {
  it("advances each trip stage through exactly one documented endpoint", () => {
    expect(tripStages).toHaveLength(8);
    expect(tripActions).toHaveLength(7);
    tripStages.slice(0, -1).forEach((status, i) => {
      expect(legalNextAction(status)).toBe(tripActions[i]);
    });
    expect(legalNextAction("COMPLETED")).toBeUndefined();
    expect(legalNextAction("CANCELLED")).toBeUndefined();
    expect(legalNextAction("UNKNOWN")).toBeUndefined();
  });
  it("contains dispatch-ready demo offers, maintenance blocks, critical incidents and non-routable contacts", () => {
    const now = Date.now();
    const data = createSampleData(now);
    const facility = "sample-facility-1";
    const fleet = data.ambulances.filter((a) => a.facilityId === facility);
    expect(
      fleet.filter(
        (a) =>
          a.operationalStatus === "AVAILABLE" &&
          a.readinessStatus === "READY" &&
          !a.readinessReasons.length,
      ),
    ).toHaveLength(8);
    expect(
      data.offers.filter(
        (o) =>
          o.facilityId === facility &&
          o.status === "PENDING" &&
          new Date(o.expiresAt).getTime() > now,
      ),
    ).toHaveLength(3);
    expect(
      data.incidents.some(
        (i) =>
          i.facilityId === facility &&
          i.severity === "CRITICAL" &&
          i.status === "OPEN",
      ),
    ).toBe(true);
    expect(
      fleet.some((a) => a.readinessReasons.includes("MAINTENANCE_BLOCK")),
    ).toBe(true);
    expect(data.drivers.every((d) => d.phone?.startsWith("+9770000000"))).toBe(
      true,
    );
    expect(data.facilities.every((f) => f.name.startsWith("Sample "))).toBe(
      true,
    );
  });
  it("formats NPR minor-unit strings without dropping large integer precision", () => {
    expect(formatMoney("125000")).toBe("Rs 1,250");
    expect(formatMoney("125050")).toBe("Rs 1,250.50");
    expect(formatMoney("900719925474099100")).toBe("Rs 9,007,199,254,740,991");
  });
});
