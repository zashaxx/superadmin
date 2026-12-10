import { describe, expect, it } from "vitest";
import {
  createSampleData,
  DEMO_TENANT_ID,
  requiredFixtureValue,
} from "../data/sample";
import { selectScopedData } from "./adminSelectors";

const hospital = { tenantId: DEMO_TENANT_ID, facilityId: "sample-facility-1" };

describe("single hospital operations", () => {
  it("supplies one hospital in the demo and binds staff assignments to it", () => {
    const data = createSampleData();
    expect(data.facilities).toHaveLength(1);
    expect(data.providers).toHaveLength(1);
    expect(
      data.assignments.every(
        (assignment) =>
          assignment.scopeType === "FACILITY_SET" &&
          assignment.facilityIds.length === 1 &&
          assignment.facilityIds[0] === hospital.facilityId,
      ),
    ).toBe(true);
    expect(
      data.roleProfiles.every(
        (profile) => profile.scopeCeiling === "FACILITY_SET",
      ),
    ).toBe(true);
  });

  it.each(["demo", "live"] as const)(
    "never falls back to all hospitals when %s hospital setup is missing",
    (mode) => {
      const data = createSampleData();
      for (const missing of [
        { ...hospital, facilityId: "" },
        { ...hospital, tenantId: "" },
      ]) {
        const selected = selectScopedData(data, mode, missing);
        expect(
          Object.values(selected).every((records) => records.length === 0),
        ).toBe(true);
      }
    },
  );

  it.each(["demo", "live"] as const)(
    "excludes explicit out-of-hospital records in %s mode",
    (mode) => {
      const data = createSampleData();
      data.facilities.push({
        ...requiredFixtureValue(data.facilities[0]),
        id: "other-hospital",
        name: "Other Hospital",
      });
      data.bookings.push({
        ...requiredFixtureValue(data.bookings[0]),
        id: "foreign-booking",
        facilityId: "other-hospital",
      });
      data.drivers.push({
        ...requiredFixtureValue(data.drivers[0]),
        id: "foreign-driver",
        facilityId: "other-hospital",
        facilityIds: ["other-hospital"],
      });
      data.applications.push({
        ...requiredFixtureValue(data.applications[0]),
        id: "foreign-application",
        facilityId: "other-hospital",
      });
      const assignment = requiredFixtureValue(data.assignments[0]);
      data.assignments.push({
        ...assignment,
        id: "foreign-assignment",
        facilityIds: ["other-hospital"],
      });
      data.assignments.push(
        {
          ...assignment,
          id: "organization-assignment",
          scopeType: "TENANT",
          facilityIds: [],
        },
        {
          ...assignment,
          id: "shared-assignment",
          facilityIds: [hospital.facilityId, "other-hospital"],
        },
      );
      const selected = selectScopedData(data, mode, hospital);
      expect(
        selected.assignments.every(
          (record) =>
            record.scopeType === "FACILITY_SET" &&
            record.facilityIds.length === 1 &&
            record.facilityIds[0] === hospital.facilityId,
        ),
      ).toBe(true);
      expect(selected.facilities.map((record) => record.id)).toEqual([
        hospital.facilityId,
      ]);
      expect(
        selected.bookings.some((record) => record.id === "foreign-booking"),
      ).toBe(false);
      expect(
        selected.drivers.some((record) => record.id === "foreign-driver"),
      ).toBe(false);
      expect(
        selected.applications.some(
          (record) => record.id === "foreign-application",
        ),
      ).toBe(false);
      expect(
        selected.assignments.some(
          (record) => record.id === "foreign-assignment",
        ),
      ).toBe(false);
    },
  );

  it("keeps live projections whose scope is supplied by the required request header", () => {
    const data = createSampleData();
    const booking = requiredFixtureValue(data.bookings[0]);
    delete booking.facilityId;
    const selected = selectScopedData(data, "live", hospital);
    expect(selected.bookings).toContain(booking);
  });
});
