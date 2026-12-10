import { describe, expect, it } from "vitest";
import { applyDemoMutation } from "../adapters/demoOperations";
import { mutationSpec } from "../adapters/http/mutationSpec";
import {
  createSampleData,
  requiredFixtureValue as required,
} from "../data/sample";
import {
  selectScopedData,
  selectTrackingFreshness,
} from "../domain/adminSelectors";
import type { AdminData } from "../domain/models";
import { validateMutation } from "./validateMutation";

const now = Date.UTC(2026, 10, 23);
const data = () => createSampleData(now);
function dispatchAssets(snapshot: AdminData, facilityId = "sample-facility-1") {
  const offer = required(
    snapshot.offers.find(
      (item) => item.facilityId === facilityId && item.status === "PENDING",
    ),
  );
  const ambulance = required(
    snapshot.ambulances.find(
      (item) =>
        item.facilityId === facilityId &&
        item.operationalStatus === "AVAILABLE" &&
        item.readinessStatus === "READY",
    ),
  );
  const driver = required(
    snapshot.drivers.find(
      (item) =>
        item.facilityIds.includes(facilityId) &&
        item.eligible &&
        item.dutyStatus === "AVAILABLE",
    ),
  );
  return {
    offer,
    ambulance,
    driver,
    payload: { ambulanceId: ambulance.id, driverId: driver.id },
  };
}

describe("operational command validation", () => {
  it("rejects expired offers even if the form was opened before expiry", () => {
    const snapshot = data();
    const { offer, payload } = dispatchAssets(snapshot);
    expect(
      validateMutation(
        snapshot,
        "offers",
        offer.id,
        "acceptance",
        payload,
        new Date(offer.expiresAt).getTime(),
      ),
    ).toContain("expired");
  });
  it("rejects unavailable and cross-facility assets before dispatch", () => {
    const snapshot = data();
    const { offer, ambulance, driver, payload } = dispatchAssets(snapshot);
    ambulance.operationalStatus = "DISPATCHED";
    expect(
      validateMutation(
        snapshot,
        "offers",
        offer.id,
        "acceptance",
        payload,
        now,
      ),
    ).toContain("dispatch-ready");
    ambulance.operationalStatus = "AVAILABLE";
    ambulance.facilityId = "another-facility";
    expect(
      validateMutation(
        snapshot,
        "offers",
        offer.id,
        "acceptance",
        payload,
        now,
      ),
    ).toContain("this hospital");
    ambulance.facilityId = required(offer.facilityId);
    driver.facilityIds = ["another-facility"];
    expect(
      validateMutation(
        snapshot,
        "offers",
        offer.id,
        "acceptance",
        payload,
        now,
      ),
    ).toContain("driver assigned");
  });
  it("requires a reason and validates integer money without Number precision loss", () => {
    const snapshot = data();
    const { offer } = dispatchAssets(snapshot);
    const trip = required(snapshot.trips[0]);
    expect(
      validateMutation(
        snapshot,
        "offers",
        offer.id,
        "decline",
        { reason: "  " },
        now,
      ),
    ).toContain("reason");
    expect(
      validateMutation(
        snapshot,
        "cash",
        trip.id,
        "create",
        { amountMinor: "900719925474099100" },
        now,
      ),
    ).toBeUndefined();
    expect(
      validateMutation(
        snapshot,
        "cash",
        trip.id,
        "create",
        { amountMinor: "-1" },
        now,
      ),
    ).toContain("non-negative");
    expect(
      validateMutation(
        snapshot,
        "cash",
        trip.id,
        "create",
        { amountMinor: "1.5" },
        now,
      ),
    ).toContain("non-negative");
  });
  it("enforces a single legal trip transition and monotonic completion odometers", () => {
    const snapshot = data();
    const trip = required(snapshot.trips[0]);
    trip.status = "ASSIGNED";
    expect(
      validateMutation(snapshot, "trips", trip.id, "completion", {}, now),
    ).toContain("one legal stage");
    trip.status = "ARRIVED_AT_DESTINATION";
    const payload = {
      distanceMeters: "100",
      finalFareMinor: "1000",
      pickupOdometerMeters: "200",
      completionOdometerMeters: "100",
      finalFareCurrency: "NPR",
      finalFareProvenance: "METER",
    };
    expect(
      validateMutation(snapshot, "trips", trip.id, "completion", payload, now),
    ).toContain("Completion odometer");
    expect(
      validateMutation(
        snapshot,
        "trips",
        trip.id,
        "completion",
        { ...payload, completionOdometerMeters: "300" },
        now,
      ),
    ).toBeUndefined();
  });
});

describe("pure demo adapter", () => {
  const context = {
    timestamp: new Date(now).toISOString(),
    facilityId: "sample-facility-1",
    createId: () => "deterministic-id",
  };
  it("accepts an offer atomically and leaves the input snapshot unchanged", () => {
    const before = data();
    const { offer, ambulance, driver, payload } = dispatchAssets(before);
    const original = structuredClone(before);
    const after = applyDemoMutation(
      before,
      "offers",
      offer.id,
      "acceptance",
      payload,
      context,
    );
    expect(before).toEqual(original);
    expect(after.offers.find((item) => item.id === offer.id)?.status).toBe(
      "ACCEPTED",
    );
    expect(
      after.bookings.find((item) => item.id === offer.booking.id)?.status,
    ).toBe("PROVIDER_ACCEPTED");
    expect(
      after.ambulances.find((item) => item.id === ambulance.id)
        ?.operationalStatus,
    ).toBe("DISPATCHED");
    expect(after.drivers.find((item) => item.id === driver.id)).toMatchObject({
      dutyStatus: "ON_TRIP",
      eligible: false,
    });
    expect(after.trips.at(-1)).toMatchObject({
      status: "ASSIGNED",
      bookingId: offer.booking.id,
      driverId: driver.id,
      ambulanceId: ambulance.id,
    });
  });
  it("releases assigned assets on cancellation while retaining other driver eligibility blocks", () => {
    const snapshot = data();
    const { offer, driver, payload } = dispatchAssets(snapshot);
    const accepted = applyDemoMutation(
      snapshot,
      "offers",
      offer.id,
      "acceptance",
      payload,
      context,
    );
    const trip = required(accepted.trips.at(-1));
    const booking = required(
      accepted.bookings.find((item) => item.id === trip.bookingId),
    );
    booking.completedAt = context.timestamp;
    accepted.drivers
      .find((item) => item.id === driver.id)
      ?.eligibilityReasons.push("DOCUMENT_EXPIRED");
    const cancelled = applyDemoMutation(
      accepted,
      "trips",
      trip.id,
      "cancellation",
      { reason: "Patient cancelled" },
      context,
    );
    expect(cancelled.trips.at(-1)?.status).toBe("CANCELLED");
    const cancelledBooking = required(
      cancelled.bookings.find((item) => item.id === booking.id),
    );
    expect(cancelledBooking).not.toHaveProperty("completedAt");
    expect(booking.completedAt).toBe(context.timestamp);
    expect(
      cancelled.drivers.find((item) => item.id === driver.id),
    ).toMatchObject({
      dutyStatus: "AVAILABLE",
      eligible: false,
      eligibilityReasons: ["DOCUMENT_EXPIRED"],
    });
    expect(
      cancelled.ambulances.find((item) => item.id === trip.ambulanceId)
        ?.operationalStatus,
    ).toBe("AVAILABLE");
  });
  it("records the cash alias with precise additive minor units", () => {
    const snapshot = data();
    const trip = required(snapshot.trips[0]);
    trip.cashCollectedMinor = "900719925474099100";
    const after = applyDemoMutation(
      snapshot,
      "cash",
      trip.id,
      "create",
      { amountMinor: "50" },
      context,
    );
    expect(after.trips[0]?.cashCollectedMinor).toBe("900719925474099150");
    expect(snapshot.trips[0]?.cashCollectedMinor).toBe("900719925474099100");
  });
});

describe("scope and tracking selectors", () => {
  it("isolates hospital drivers who have affiliations but no scalar facility id", () => {
    const snapshot = data();
    snapshot.drivers.forEach((driver) => {
      delete driver.facilityId;
    });
    const selected = selectScopedData(snapshot, "demo", {
      tenantId: "sample-resq-provider",
      facilityId: "sample-facility-1",
    });
    expect(selected.drivers.length).toBeGreaterThan(0);
    expect(
      selected.drivers.every((driver) =>
        driver.facilityIds.some((id) =>
          selected.facilities.some((facility) => facility.id === id),
        ),
      ),
    ).toBe(true);
  });
  it("ages live tracking to stale and preserves unavailable positions without mutating the snapshot", () => {
    const snapshot = data();
    const live = required(snapshot.trips[0]);
    const unavailable = required(snapshot.trips[1]);
    live.tracking = {
      tripId: live.id,
      capturedAt: new Date(now - 31000).toISOString(),
      freshness: "LIVE",
    };
    unavailable.tracking = {
      tripId: unavailable.id,
      capturedAt: new Date(now - 31000).toISOString(),
      freshness: "UNAVAILABLE",
    };
    const selected = selectTrackingFreshness(snapshot, now);
    expect(selected.trips[0]?.tracking).toMatchObject({
      ageSeconds: 31,
      freshness: "STALE",
    });
    expect(selected.trips[1]?.tracking?.freshness).toBe("UNAVAILABLE");
    expect(snapshot.trips[0]?.tracking?.freshness).toBe("LIVE");
  });
});

describe("tenant command HTTP adapter", () => {
  it("maps asset subresources and keeps protected actions behind step-up", () => {
    expect(mutationSpec("maintenance", "asset/one", "create")).toMatchObject({
      path: "/api/v1/tenant/ambulances/asset%2Fone/maintenance-records",
      method: "POST",
      permission: "maintenance.manage",
    });
    expect(mutationSpec("equipment", "asset-1", "update")).toMatchObject({
      path: "/api/v1/tenant/ambulances/asset-1/equipment",
      method: "PUT",
    });
    expect(mutationSpec("trips", "trip-1", "cash-collections").highRisk).toBe(
      true,
    );
    expect(mutationSpec("documents", "document-1", "reviews").highRisk).toBe(
      true,
    );
    expect(() => mutationSpec("trips", "trip-1", "skip-to-completion")).toThrow(
      "not supported",
    );
    expect(() => mutationSpec("constructor", "id", "create")).toThrow(
      "not supported",
    );
  });
});
