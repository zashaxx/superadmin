import { expect, it } from "vitest";
import {
  challengeSchema,
  sessionTokensSchema,
  staffEnrollmentSchema,
  verifiedSessionSchema,
} from "./auth-contracts";

it("projects only browser access fields even when staff setup also returns enrollment secrets", () => {
  const fields = {
    userId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    accessToken: "bearer",
    assurance: "AAL1",
    accessTokenExpiresAt: "2026-12-10T14:00:00Z",
  };
  const enrollment = {
    ...fields,
    factorId: crypto.randomUUID(),
    sharedSecret: "setup-only",
    provisioningUri: "otpauth://totp/RESQ?secret=setup",
    enrollmentExpiresAt: fields.accessTokenExpiresAt,
    totpEnrollmentRequired: true,
  };
  expect(staffEnrollmentSchema.parse(enrollment)).toEqual(enrollment);
  expect(
    staffEnrollmentSchema.safeParse({ ...enrollment, assurance: "AAL2" })
      .success,
  ).toBe(false);
  expect(
    sessionTokensSchema.parse({
      ...enrollment,
      refreshToken: "not-for-browser",
    }),
  ).toEqual(fields);
  expect(
    staffEnrollmentSchema.safeParse({
      ...enrollment,
      provisioningUri: "https://other.test",
    }).success,
  ).toBe(false);
  expect(
    challengeSchema.safeParse({
      challengeId: crypto.randomUUID(),
      expiresAt: fields.accessTokenExpiresAt,
      nextStep: "TOTP",
    }).success,
  ).toBe(true);
  expect(
    sessionTokensSchema.safeParse({ ...fields, assurance: "AAL3" }).success,
  ).toBe(false);
});

it("accepts either assurance on rotation but requires AAL2 for completed MFA", () => {
  const base = {
    userId: crypto.randomUUID(),
    sessionId: crypto.randomUUID(),
    accessToken: "token",
    accessTokenExpiresAt: "2027-01-01T01:00:00Z",
  };
  for (const assurance of ["AAL1", "AAL2"])
    expect(sessionTokensSchema.safeParse({ ...base, assurance }).success).toBe(
      true,
    );
  expect(
    verifiedSessionSchema.safeParse({ ...base, assurance: "AAL1" }).success,
  ).toBe(false);
  const verified = { ...base, assurance: "AAL2" };
  expect(
    verifiedSessionSchema.parse({
      ...verified,
      refreshToken: "not-for-browser",
    }),
  ).toEqual(verified);
});
