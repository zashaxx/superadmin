export type Role =
  | "administrator"
  | "dispatcher"
  | "fleet-manager"
  | "observer";
export type Mode = "demo" | "live";
export type Tone = "neutral" | "success" | "warning" | "danger";
export interface Session {
  tenantId: string;
  facilityId: string;
  role: Role;
  token: string;
  aal2: boolean;
}
export interface BaseRecord {
  id: string;
  version: number;
  facilityId?: string;
  createdAt?: string;
  updatedAt?: string;
}
interface TimedRecord extends BaseRecord {
  createdAt: string;
  updatedAt: string;
}
export interface Coordinates {
  latitude: number;
  longitude: number;
  label?: string;
}
export interface Provider {
  id: string;
  displayName: string;
  legalName: string;
  operatingStatus: string;
  registrationNumber?: string;
  version: number;
}
export interface Facility extends BaseRecord {
  tenantId?: string;
  name: string;
  facilityName?: string;
  displayName?: string;
  facilityType: string;
  operatingStatus: string;
  publicPhone?: string;
  geographicUnitId?: string;
  location?: string;
  geographicUnit?: string;
  latitude?: number;
  longitude?: number;
}
export interface TimelineEvent {
  id: string;
  fromStatus?: string;
  toStatus: string;
  command: string;
  reason?: string;
  reasonCode?: string;
  occurredAt: string;
  aggregateVersion?: number;
}
export interface Booking extends TimedRecord {
  bookingReference: string;
  serviceCategory: string;
  urgency: "ROUTINE" | "URGENT" | "EMERGENCY";
  status: string;
  pickup: Coordinates;
  destination?: Coordinates;
  consentFlags?: {
    emergencyTransportConsent?: boolean;
    locationSharingConsent?: boolean;
  };
  searchDeadline: string;
  completedAt?: string;
  timeline?: TimelineEvent[];
}
export interface Offer extends TimedRecord {
  booking: Booking;
  status: string;
  expiresAt: string;
  distanceKm?: number;
  etaMinutes?: number;
}
export interface Tracking {
  tripId: string;
  position?: {
    latitude: number;
    longitude: number;
    accuracyMeters: number;
    headingDegrees?: number;
    speedMetersPerSecond?: number;
  };
  quality?: "GOOD" | "REDUCED" | "POOR";
  freshness: "LIVE" | "STALE" | "UNAVAILABLE";
  ageSeconds?: number;
  sequence?: string;
  capturedAt?: string;
  receivedAt?: string;
  version?: number;
}
export interface Trip extends TimedRecord {
  bookingId: string;
  assignmentId?: string;
  tenantId?: string;
  driverId: string;
  ambulanceId: string;
  status: string;
  startedAt?: string;
  completedAt?: string;
  cancelledAt?: string;
  distanceMeters?: string;
  finalFare?: { amountMinor: string; currency: "NPR"; provenance: string };
  tracking?: Tracking;
  etaMinutes?: number;
  bookingReference?: string;
  cashCollectedMinor?: string;
}
export interface Equipment {
  equipmentType: string;
  required: boolean;
  present: boolean;
  expiresOn?: string;
}
export interface Ambulance extends BaseRecord {
  plateNumber: string;
  category: string;
  operationalStatus: string;
  complianceStatus: string;
  readinessStatus: string;
  readinessReasons: string[];
  equipment?: Equipment[];
  vin?: string;
}
export interface Driver extends BaseRecord {
  userId?: string;
  displayName?: string;
  name?: string;
  phone?: string;
  accountStatus: string;
  dutyStatus: string;
  verificationStatus: string;
  eligible: boolean;
  eligibilityReasons: string[];
  facilityIds: string[];
  licenceNumber?: string;
  licenceExpiresOn?: string;
}
export interface IncidentLocation extends Coordinates {
  accuracyMeters?: number;
  capturedAt?: string;
}
export interface Incident extends TimedRecord {
  incidentType: "SOS" | "SAFETY_CONCERN" | "ROUTE_DEVIATION";
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  status: string;
  escalationTier: number;
  tripId?: string;
  bookingId?: string;
  details?: string;
  /** GPS reported by the SOS sender; separate from vehicle or booking positions. */
  senderLocation?: IncidentLocation;
  acknowledgedAt?: string;
  resolvedAt?: string;
  resolutionCode?: string;
  notes?: string;
}
export interface Document extends BaseRecord {
  subjectType: string;
  subjectId: string;
  documentType: string;
  uploadStatus: string;
  reviewStatus: string;
  expiresOn?: string;
  sizeBytes?: number;
  mimeType?: string;
  name?: string;
  subjectLabel?: string;
  reviewReason?: string;
  side?: "FRONT" | "BACK";
  pageNumber?: number;
}
export interface DriverApplication extends BaseRecord {
  userId?: string;
  displayName?: string;
  name?: string;
  licenceNumber: string;
  licenceExpiresOn: string;
  status: string;
  tenantId?: string;
  reason?: string;
}
export interface StaffRole extends BaseRecord {
  ownerType?: "SYSTEM" | "TENANT";
  active?: boolean;
  name: string;
  description: string;
  permissionCodes: string[];
  status?: string;
  retiredAt?: string;
}
export interface RoleProfile extends BaseRecord {
  ownerType?: "SYSTEM" | "TENANT";
  active?: boolean;
  name: string;
  description: string;
  scopeCeiling: string;
  roleIds: string[];
  status?: string;
  retiredAt?: string;
}
export interface Assignment extends BaseRecord {
  userId: string;
  displayName?: string;
  name?: string;
  roleProfileId: string;
  roleProfileName?: string;
  profileVersion?: number;
  scopeType: "TENANT" | "FACILITY_SET";
  facilityIds: string[];
  validFrom: string;
  validUntil: string;
  revokedAt?: string;
  status?: string;
}
// The live maintenance projection omits audit timestamps; demo records carry them.
export interface Maintenance
  extends Pick<BaseRecord, "id" | "version" | "facilityId"> {
  createdAt?: string;
  updatedAt?: string;
  ambulanceId: string;
  maintenanceType: string;
  status: string;
  scheduledFor: string;
  odometerMeters?: number;
  notes: string;
  plateNumber?: string;
}
export interface Toast {
  id: string;
  message: string;
  tone: Tone;
}
export interface AdminData {
  providers: Provider[];
  facilities: Facility[];
  offers: Offer[];
  bookings: Booking[];
  trips: Trip[];
  ambulances: Ambulance[];
  drivers: Driver[];
  incidents: Incident[];
  documents: Document[];
  applications: DriverApplication[];
  roles: StaffRole[];
  roleProfiles: RoleProfile[];
  assignments: Assignment[];
  maintenance: Maintenance[];
}
