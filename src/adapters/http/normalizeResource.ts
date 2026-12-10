import { z } from "zod";
import { readGeoPoint } from "../../domain/geography";
import type { AdminData, IncidentLocation } from "../../domain/models";

const fields = z.record(z.string(), z.unknown());

function coordinateNumber(value: unknown): number | undefined {
  if (typeof value === "number")
    return Number.isFinite(value) ? value : undefined;
  if (typeof value !== "string" || !/^-?\d+(?:\.\d+)?$/.test(value.trim()))
    return undefined;
  const number = Number(value);
  return Number.isFinite(number) ? number : undefined;
}

function senderLocation(value: unknown): IncidentLocation | undefined {
  const parsed = fields.safeParse(value);
  if (!parsed.success) return undefined;
  const { latitude, longitude, label, accuracyMeters, capturedAt } =
    parsed.data;
  return readGeoPoint({
    latitude: coordinateNumber(latitude),
    longitude: coordinateNumber(longitude),
    accuracyMeters: coordinateNumber(accuracyMeters),
    capturedAt,
    ...(typeof label === "string" && label.trim() && { label: label.trim() }),
  });
}

function normalizeIncident(item: Record<string, unknown>) {
  const { senderLocation: reported, incidentType, details } = item;
  if (Object.hasOwn(item, "senderLocation"))
    return { ...item, senderLocation: senderLocation(reported) };
  // Compatibility with the audited mobile SOS message; never read trip GPS as sender GPS.
  const coordinates =
    incidentType === "SOS" && typeof details === "string"
      ? /^SOS emergency alert triggered at coordinates (-?\d+(?:\.\d+)?), (-?\d+(?:\.\d+)?)\.$/.exec(
          details.trim(),
        )
      : null;
  return {
    ...item,
    senderLocation: coordinates
      ? senderLocation({ latitude: coordinates[1], longitude: coordinates[2] })
      : undefined,
  };
}

function firstString(...values: unknown[]) {
  return values.find((value) => typeof value === "string");
}

function normalizeDocument(item: Record<string, unknown>) {
  const { subject, subjectType, subjectId, mimeType, ...rest } = item;
  const parsed = fields.safeParse(subject);
  const { type, ambulanceId, driverId, facilityId, applicationId, userId } =
    parsed.data ?? {};
  const { detectedMimeType, declaredMimeType } = item;
  const mime = firstString(mimeType, detectedMimeType, declaredMimeType);
  return {
    ...rest,
    ...(subject !== undefined && { subject }),
    subjectType:
      firstString(subjectType, type) ??
      (typeof applicationId === "string" && applicationId
        ? "DRIVER_APPLICATION"
        : ""),
    subjectId:
      firstString(
        subjectId,
        ambulanceId,
        driverId,
        facilityId,
        applicationId,
        userId,
      ) ?? "",
    ...(mime !== undefined && { mimeType: mime }),
  };
}

export function normalizeResource(
  key: keyof AdminData,
  items: Record<string, unknown>[],
): unknown[] {
  if (key === "incidents") return items.map(normalizeIncident);
  if (key === "documents") return items.map(normalizeDocument);
  if (key === "roles" || key === "roleProfiles")
    return items.map(({ active, ...item }) => ({
      ...item,
      ...(active !== undefined && { active }),
      status: active === false ? "RETIRED" : "ACTIVE",
    }));
  if (key === "assignments")
    return items.map(({ roleProfileName, ...item }) => {
      const { profileName } = item;
      const name = firstString(profileName, roleProfileName);
      return { ...item, ...(name !== undefined && { roleProfileName: name }) };
    });
  return items;
}
