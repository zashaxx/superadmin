import { permissionsByRole } from "../domain/accessPolicy";
import type {
  AdminData,
  Ambulance,
  Booking,
  Document,
  Driver,
  Facility,
  Trip,
} from "../types";

export function requiredFixtureValue<T>(value: T | undefined): T {
  if (value === undefined)
    throw new Error("The sample data fixture is incomplete.");
  return value;
}

export const DEMO_TENANT_ID = "sample-resq-provider";
export const DEMO_TENANTS = [
  { id: DEMO_TENANT_ID, name: "Sample Teaching Hospital" },
];
export { demoAllPermissions, permissionsByRole } from "../domain/accessPolicy";
export function createSampleData(now = Date.now()): AdminData {
  const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
  const future = (seconds: number) =>
    new Date(now + seconds * 1000).toISOString();
  const record = (id: string, facilityId?: string) => ({
    id,
    version: 1,
    createdAt: ago(3600),
    updatedAt: ago(8),
    ...(facilityId === undefined ? {} : { facilityId }),
  });
  const details = [
    ["Sample Teaching Hospital", "Maharajgunj", "Kathmandu", 27.7365, 85.3303],
  ] as const;
  const facilities = details.map((d, i) => ({
    ...record(`sample-facility-${i + 1}`),
    tenantId: DEMO_TENANT_ID,
    name: d[0],
    facilityType: "HOSPITAL",
    operatingStatus: "ACTIVE",
    publicPhone: `+9770000000${(100 + i).toString()}`,
    geographicUnitId: `sample-unit-${i + 1}`,
    geographicUnit: `Bagmati, ${d[2]}`,
    location: `${d[1]}, ${d[2]}`,
    latitude: d[3],
    longitude: d[4],
  })) satisfies Facility[];
  const data: AdminData = {
    providers: DEMO_TENANTS.map((t) => ({
      id: t.id,
      displayName: t.name,
      legalName: t.name,
      operatingStatus: "ACTIVE",
      registrationNumber: "SAMPLE-REGISTRY",
      version: 1,
    })),
    facilities,
    offers: [],
    bookings: [],
    trips: [],
    ambulances: [],
    drivers: [],
    incidents: [],
    documents: [],
    applications: [],
    roles: [],
    roleProfiles: [],
    assignments: [],
    maintenance: [],
  };
  const names = [
    "Suman Shrestha",
    "Prakash Thapa",
    "Bikash Tamang",
    "Rajesh Karki",
    "Sanjay Gurung",
    "Ramesh Adhikari",
    "Dipak Maharjan",
    "Nabin Basnet",
    "Anita Shrestha",
    "Sarita Poudel",
    "Rajan Bista",
    "Manoj Lama",
    "Binod KC",
    "Sunil Rai",
    "Sushma Karki",
    "Bishal Joshi",
    "Roshan Manandhar",
    "Milan Shakya",
    "Sabin Dhakal",
    "Kiran Raut",
    "Ashish Magar",
    "Prem Khadka",
  ];
  const pickups = [
    ["Baluwatar", 27.7257, 85.3318],
    ["Boudha", 27.7215, 85.362],
    ["Samakhusi", 27.734, 85.3147],
    ["Lazimpat", 27.7194, 85.323],
    ["Chabahil", 27.7173, 85.3488],
    ["Gongabu", 27.7375, 85.3165],
    ["Dillibazar", 27.706, 85.3295],
    ["Baneshwor", 27.692, 85.3418],
  ] as const;
  for (const [fi, facility] of facilities.entries()) {
    const prefix = `f${fi + 1}`;
    for (let i = 0; i < 18; i++) {
      const operationalStatus =
        i < 8
          ? "AVAILABLE"
          : i < 14
            ? "DISPATCHED"
            : i < 16
              ? "MAINTENANCE"
              : "OFFLINE";
      const reasons =
        i === 14
          ? ["MAINTENANCE_BLOCK"]
          : i === 15
            ? ["REQUIRED_EQUIPMENT_NOT_READY", "MAINTENANCE_BLOCK"]
            : i === 16
              ? ["DOCUMENTS_NOT_CURRENT", "COMPLIANCE_NOT_APPROVED"]
              : i === 17
                ? ["COMPLIANCE_NOT_APPROVED"]
                : [];
      const ambulance: Ambulance = {
        ...record(`${prefix}-ambulance-${i + 1}`, facility.id),
        plateNumber: `BA ${12 + fi} PA ${4821 + i * 103}`,
        category: i % 3 === 0 ? "ADVANCED_LIFE_SUPPORT" : "BASIC_LIFE_SUPPORT",
        operationalStatus,
        complianceStatus:
          i === 16 ? "EXPIRED" : i === 17 ? "PENDING_REVIEW" : "APPROVED",
        readinessStatus: reasons.length ? "NOT_READY" : "READY",
        readinessReasons: reasons,
        equipment: [
          { equipmentType: "OXYGEN_CYLINDER", required: true, present: true },
          { equipmentType: "STRETCHER", required: true, present: true },
          {
            equipmentType: "DEFIBRILLATOR",
            required: i % 3 === 0,
            present: i !== 15,
          },
        ],
      };
      data.ambulances.push(ambulance);
    }
    for (const [i, name] of names.entries()) {
      const dutyStatus =
        i < 8
          ? "AVAILABLE"
          : i < 14
            ? "ON_TRIP"
            : i < 18
              ? "OFF_DUTY"
              : "UNAVAILABLE";
      const reasons =
        i === 18
          ? ["VERIFICATION_NOT_VALID", "DOCUMENTS_NOT_CURRENT"]
          : i === 19
            ? ["ACCOUNT_NOT_ACTIVE"]
            : i === 20
              ? ["NO_ACTIVE_FACILITY_AFFILIATION"]
              : i === 21
                ? ["NOT_AVAILABLE_FOR_DUTY"]
                : i < 8
                  ? []
                  : [
                      "NOT_AVAILABLE_FOR_DUTY",
                      ...(i < 14 ? ["ACTIVE_TRIP_CONFLICT"] : []),
                    ];
      const driver: Driver = {
        ...record(`${prefix}-driver-${i + 1}`, facility.id),
        userId: `${prefix}-user-${i + 1}`,
        displayName: name,
        name,
        phone: `+9770000000${(200 + fi * 25 + i).toString()}`,
        accountStatus: i === 19 ? "SUSPENDED" : "ACTIVE",
        dutyStatus,
        verificationStatus: i === 18 ? "EXPIRED" : "VERIFIED",
        eligible: !reasons.length,
        eligibilityReasons: reasons,
        facilityIds: i === 20 ? [] : [facility.id],
        licenceNumber: `SAMPLE-${fi + 1}-${(10020 + i).toString()}`,
        licenceExpiresOn: i === 18 ? ago(86400 * 3) : future(86400 * 180),
      };
      data.drivers.push(driver);
    }
    const makeBooking = (
      id: string,
      status: string,
      i: number,
      created = ago(1200 - i * 90),
    ): Booking => {
      const [label, latitude, longitude] = requiredFixtureValue(
        pickups[i % pickups.length],
      );
      return {
        ...record(id, facility.id),
        bookingReference: `RESQ-${(now % 100000).toString().slice(0, 4)}-${(fi * 1000 + i + 1).toString().padStart(4, "0")}`,
        serviceCategory:
          i % 3 === 0 ? "ADVANCED_LIFE_SUPPORT" : "BASIC_LIFE_SUPPORT",
        urgency: i % 5 === 0 ? "EMERGENCY" : i % 3 === 0 ? "URGENT" : "ROUTINE",
        status,
        pickup: { label, latitude, longitude },
        destination: {
          label: facility.name,
          latitude: facility.latitude,
          longitude: facility.longitude,
        },
        consentFlags: {
          emergencyTransportConsent: true,
          locationSharingConsent: true,
        },
        searchDeadline: future(600),
        createdAt: created,
        timeline: [
          {
            id: `${id}-event-1`,
            toStatus: "REQUESTED",
            command: "REQUEST",
            occurredAt: created,
          },
          {
            id: `${id}-event-2`,
            fromStatus: "REQUESTED",
            toStatus: status,
            command: status === "ACTIVE" ? "DISPATCH_ACCEPTANCE" : "SEARCH",
            occurredAt: ago(600),
          },
        ],
      };
    };
    const activeTrips = [
      ["EN_ROUTE_TO_PICKUP", 4],
      ["PATIENT_ON_BOARD", 8],
      ["EN_ROUTE_TO_DESTINATION", 3],
      ["ARRIVED_AT_PICKUP", 0],
      ["PREPARING_TO_DEPART", 12],
      ["ARRIVED_AT_DESTINATION", 0],
    ] as const;
    for (const [i, [status, etaMinutes]] of activeTrips.entries()) {
      const booking = makeBooking(
        `${prefix}-booking-active-${i + 1}`,
        "ACTIVE",
        i,
      );
      data.bookings.push(booking);
      data.trips.push({
        ...record(`${prefix}-trip-${i + 1}`, facility.id),
        tenantId: facility.tenantId,
        bookingId: booking.id,
        bookingReference: booking.bookingReference,
        ambulanceId: `${prefix}-ambulance-${9 + i}`,
        driverId: `${prefix}-driver-${9 + i}`,
        status,
        etaMinutes,
        startedAt: ago(900 - i * 90),
        tracking: {
          tripId: `${prefix}-trip-${i + 1}`,
          position: {
            latitude: booking.pickup.latitude,
            longitude: booking.pickup.longitude,
            accuracyMeters: i === 2 ? 35 : 8,
            headingDegrees: 90 + i * 30,
            speedMetersPerSecond: i === 3 ? 0 : 8.2,
          },
          quality: i === 2 ? "REDUCED" : "GOOD",
          freshness: i === 2 ? "STALE" : "LIVE",
          ageSeconds: i === 2 ? 92 : 8,
          sequence: String(120 + i),
          capturedAt: ago(i === 2 ? 92 : 8),
          receivedAt: ago(i === 2 ? 90 : 7),
        },
      });
    }
    const pendingOffers = [
      {
        urgency: "EMERGENCY",
        expiresIn: 175,
        distanceKm: 2.4,
        etaMinutes: 6,
        age: 25,
      },
      {
        urgency: "URGENT",
        expiresIn: 248,
        distanceKm: 4.1,
        etaMinutes: 11,
        age: 14,
      },
      {
        urgency: "ROUTINE",
        expiresIn: 336,
        distanceKm: 3.7,
        etaMinutes: 9,
        age: 8,
      },
    ] as const;
    for (const [i, offer] of pendingOffers.entries()) {
      const booking = makeBooking(
        `${prefix}-booking-offer-${i + 1}`,
        "SEARCHING",
        i + 10,
      );
      booking.urgency = offer.urgency;
      data.bookings.push(booking);
      data.offers.push({
        ...record(`${prefix}-offer-${i + 1}`, facility.id),
        booking,
        status: "PENDING",
        expiresAt: future(offer.expiresIn),
        distanceKm: offer.distanceKm,
        etaMinutes: offer.etaMinutes,
        createdAt: ago(offer.age),
      });
    }
    for (const [day, count] of [18, 22, 16, 24, 21, 19, 23].entries()) {
      for (let i = 0; i < count + 3; i++) {
        const date = ago(day * 86400 + 3600 + i * 420);
        const status =
          i < count ? "COMPLETED" : i === count ? "CANCELLED" : "UNFULFILLED";
        const id = `${prefix}-history-${day}-${i}`;
        const booking = makeBooking(id, status, 100 + day * 30 + i, date);
        booking.updatedAt = date;
        if (status === "COMPLETED") booking.completedAt = date;
        data.bookings.push(booking);
        if (status === "COMPLETED") {
          const trip: Trip = {
            ...record(`${prefix}-historic-trip-${day}-${i}`, facility.id),
            bookingId: id,
            ambulanceId: `${prefix}-ambulance-${1 + (i % 8)}`,
            driverId: `${prefix}-driver-${1 + (i % 8)}`,
            status: "COMPLETED",
            startedAt: new Date(
              new Date(date).getTime() - 1800000,
            ).toISOString(),
            createdAt: new Date(
              new Date(date).getTime() - 1860000,
            ).toISOString(),
            updatedAt: date,
            completedAt: date,
            distanceMeters: String(4500 + i * 200),
            finalFare: {
              amountMinor: String(125000 + i * 5000),
              currency: "NPR",
              provenance: "ODOMETER",
            },
          };
          data.trips.push(trip);
        }
      }
    }
    data.incidents.push(
      {
        ...record(`${prefix}-incident-1`, facility.id),
        incidentType: "SOS",
        severity: "CRITICAL",
        status: "OPEN",
        escalationTier: 1,
        tripId: `${prefix}-trip-2`,
        bookingId: `${prefix}-booking-active-2`,
        details:
          "Driver activated SOS near Chabahil. Establish contact and confirm crew safety.",
        senderLocation: {
          latitude: 27.7179,
          longitude: 85.3467,
          label: "SOS sender near Chabahil",
          accuracyMeters: 12,
          capturedAt: ago(180),
        },
        createdAt: ago(180),
        updatedAt: ago(180),
      },
      {
        ...record(`${prefix}-incident-2`, facility.id),
        incidentType: "ROUTE_DEVIATION",
        severity: "HIGH",
        status: "ACKNOWLEDGED",
        escalationTier: 1,
        tripId: `${prefix}-trip-3`,
        details:
          "Route deviation detected near Boudha. Dispatcher is checking road conditions.",
        createdAt: ago(900),
        acknowledgedAt: ago(600),
      },
      {
        ...record(`${prefix}-incident-3`, facility.id),
        incidentType: "SAFETY_CONCERN",
        severity: "MEDIUM",
        status: "OPEN",
        escalationTier: 1,
        tripId: `${prefix}-trip-1`,
        details: "Equipment securing check requested by the transport crew.",
        createdAt: ago(1800),
      },
    );
    const documents = [
      ["AMBULANCE", 1, "VEHICLE_REGISTRATION", "Vehicle registration"],
      ["AMBULANCE", 2, "VEHICLE_INSURANCE", "Vehicle insurance"],
      ["AMBULANCE", 16, "EQUIPMENT_CERTIFICATE", "Equipment certificate"],
      ["AMBULANCE", 17, "VEHICLE_INSURANCE", "Vehicle insurance"],
      ["AMBULANCE", 3, "ROADWORTHINESS", "Roadworthiness certificate"],
      ["DRIVER", 1, "DRIVING_LICENCE", "Driving licence"],
      ["DRIVER", 19, "DRIVING_LICENCE", "Driving licence"],
      ["DRIVER", 2, "IDENTITY_DOCUMENT", "Identity document"],
    ] as const;
    for (const [
      i,
      [subjectType, number, documentType, name],
    ] of documents.entries()) {
      const subjectId = `${prefix}-${subjectType.toLowerCase()}-${number}`;
      const subjectLabel = requiredFixtureValue(
        subjectType === "AMBULANCE"
          ? data.ambulances.find((a) => a.id === subjectId)?.plateNumber
          : names[number - 1],
      );
      data.documents.push({
        ...record(`${prefix}-document-${i + 1}`, facility.id),
        subjectType,
        subjectId,
        subjectLabel,
        documentType,
        name,
        uploadStatus: i === 4 ? "SCANNING" : i === 7 ? "QUARANTINED" : "READY",
        reviewStatus:
          i === 2 || i === 6
            ? "EXPIRED"
            : i === 3
              ? "NEEDS_INFORMATION"
              : i === 4
                ? "PENDING"
                : "APPROVED",
        expiresOn:
          i === 2 || i === 6
            ? ago(86400 * 3)
            : i === 1
              ? future(86400 * 7)
              : future(86400 * (90 + i * 7)),
        sizeBytes: 245760,
        mimeType: "application/pdf",
      });
    }
    data.maintenance.push(
      {
        ...record(`${prefix}-maintenance-1`, facility.id),
        ambulanceId: `${prefix}-ambulance-15`,
        plateNumber: requiredFixtureValue(
          data.ambulances.find((a) => a.id === `${prefix}-ambulance-15`),
        ).plateNumber,
        maintenanceType: "PLANNED",
        status: "IN_PROGRESS",
        scheduledFor: ago(3600),
        odometerMeters: 84500000,
        notes: "Scheduled brake inspection and fluid replacement.",
      },
      {
        ...record(`${prefix}-maintenance-2`, facility.id),
        ambulanceId: `${prefix}-ambulance-16`,
        plateNumber: requiredFixtureValue(
          data.ambulances.find((a) => a.id === `${prefix}-ambulance-16`),
        ).plateNumber,
        maintenanceType: "INSPECTION",
        status: "SCHEDULED",
        scheduledFor: future(86400),
        notes: "Oxygen regulator inspection and equipment readiness check.",
      },
    );
    data.applications.push(
      {
        ...record(`${prefix}-application-1`, facility.id),
        displayName: "Aarav Shrestha",
        name: "Aarav Shrestha",
        licenceNumber: `SAMPLE-${fi + 1}-98721`,
        licenceExpiresOn: future(86400 * 320),
        status: "SUBMITTED",
      },
      {
        ...record(`${prefix}-application-2`, facility.id),
        displayName: "Nisha Tamang",
        name: "Nisha Tamang",
        licenceNumber: `SAMPLE-${fi + 1}-98119`,
        licenceExpiresOn: future(86400 * 190),
        status: "NEEDS_INFORMATION",
        reason: "Upload a clear licence photograph.",
      },
    );
    const submittedDocuments: Pick<
      Document,
      "documentType" | "name" | "side" | "pageNumber"
    >[][] = [
      [
        { documentType: "CITIZENSHIP", side: "FRONT", name: "Nagrikta front" },
        { documentType: "CITIZENSHIP", side: "BACK", name: "Nagrikta back" },
        { documentType: "DRIVER_PORTRAIT", name: "Full-face photo" },
        {
          documentType: "VEHICLE_REGISTRATION",
          pageNumber: 1,
          name: "Blue Book page 1",
        },
        {
          documentType: "VEHICLE_REGISTRATION",
          pageNumber: 2,
          name: "Blue Book page 2",
        },
        {
          documentType: "DRIVING_LICENCE",
          side: "FRONT",
          name: "Driving licence front",
        },
      ],
      [
        {
          documentType: "NATIONAL_ID",
          side: "FRONT",
          name: "National ID front",
        },
        { documentType: "DRIVER_PORTRAIT", name: "Full-face photo" },
        {
          documentType: "VEHICLE_REGISTRATION",
          pageNumber: 1,
          name: "Blue Book page 1",
        },
      ],
    ];
    submittedDocuments.forEach((uploads, applicationIndex) => {
      uploads.forEach((document, index) => {
        data.documents.push({
          ...record(
            `${prefix}-application-${applicationIndex + 1}-document-${index + 1}`,
            facility.id,
          ),
          ...document,
          subjectType: "DRIVER_APPLICATION",
          subjectId: `${prefix}-application-${applicationIndex + 1}`,
          uploadStatus: "READY",
          reviewStatus: "PENDING",
          mimeType: "image/jpeg",
        });
      });
    });
  }
  const staff = [
    [
      "dispatcher",
      "Dispatcher",
      "Dispatch, trips and safety operations",
      "Srijana Shrestha",
    ],
    [
      "fleet-manager",
      "Fleet Manager",
      "Fleet readiness, maintenance and documents",
      "Prakash Thapa",
    ],
    [
      "administrator",
      "Hospital Administrator",
      "Hospital and staff administration",
      "Anjali Karki",
    ],
    [
      "observer",
      "Read-only Observer",
      "Monitor operations without making changes",
      "Rajesh Adhikari",
    ],
  ] as const;
  for (const [i, [key, name, description, staffName]] of staff.entries()) {
    data.roles.push({
      ...record(`sample-role-${i + 1}`),
      name,
      description,
      permissionCodes: permissionsByRole[key],
      status: "ACTIVE",
    });
    data.roleProfiles.push({
      ...record(`sample-profile-${i + 1}`),
      name,
      description: `${name} access profile`,
      scopeCeiling: "FACILITY_SET",
      roleIds: [`sample-role-${i + 1}`],
      status: "ACTIVE",
    });
    data.assignments.push({
      ...record(`sample-assignment-${i + 1}`),
      userId: `sample-staff-${i + 1}`,
      displayName: staffName,
      name: staffName,
      roleProfileId: `sample-profile-${i + 1}`,
      roleProfileName: name,
      profileVersion: 1,
      scopeType: "FACILITY_SET",
      facilityIds: ["sample-facility-1"],
      validFrom: ago(86400 * 30),
      validUntil: future(86400 * 365),
      status: "ACTIVE",
    });
  }
  return data;
}
