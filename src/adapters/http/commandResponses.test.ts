import { describe, expect, it } from "vitest";
import { commandResponse, finalizedDocument } from "./commandResponses";

const id = "10000000-0000-4000-8000-000000000001";
const at = "2026-12-10T12:00:00.000Z";

describe("hospital command wire responses", () => {
  it("refuses empty/partial command receipts instead of reporting success", () => {
    for (const [resource, action] of [
      ["offers", "acceptance"],
      ["offers", "decline"],
      ["trips", "completion"],
      ["ambulances", "update"],
      ["roles", "create"],
      ["assignments", "create"],
    ]) {
      if (!resource || !action) throw new Error("Invalid test case");
      const schema = commandResponse(resource, action);
      expect(schema.safeParse({}).success).toBe(false);
      expect(schema.safeParse({ id, version: 2 }).success).toBe(false);
    }
  });

  it("validates the complete documented decline response", () => {
    const declined = {
      id,
      facilityId: id,
      bookingId: id,
      tenantId: id,
      status: "DECLINED",
      version: 2,
      expiresAt: at,
      createdAt: at,
      updatedAt: at,
      respondedAt: at,
      responseReasonCode: "NO_VEHICLE",
    };
    const schema = commandResponse("offers", "decline");
    expect(schema.safeParse(declined).success).toBe(true);
    expect(schema.safeParse({ ...declined, status: "ACCEPTED" }).success).toBe(
      false,
    );
    expect(schema.safeParse({ ...declined, tenantId: "wrong" }).success).toBe(
      false,
    );
  });

  it("accepts only a validated SCANNING finalization, never an invented successful scan", () => {
    const result = {
      id,
      version: 2,
      subject: { type: "AMBULANCE", ambulanceId: id },
      documentType: "VEHICLE_REGISTRATION",
      sizeBytes: 100,
      declaredMimeType: "application/pdf",
      detectedMimeType: "application/pdf",
      uploadStatus: "SCANNING",
      reviewStatus: "NOT_SUBMITTED",
      linkId: id,
    };
    expect(finalizedDocument.safeParse(result).success).toBe(true);
    expect(finalizedDocument.safeParse({}).success).toBe(false);
    expect(
      finalizedDocument.safeParse({ ...result, uploadStatus: "READY" }).success,
    ).toBe(false);
  });
});
