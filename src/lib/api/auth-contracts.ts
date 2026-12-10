import { z } from "zod";
import type { components, operations } from "./generated";

type Schemas = components["schemas"];
type Challenge =
  operations["AuthenticationController_passwordSession"]["responses"][202]["content"]["application/json"]["data"];
type Exchange =
  operations["AuthenticationController_verifyMfaChallenge"]["responses"][200]["content"]["application/json"]["data"];
type Rotation =
  operations["AuthenticationController_refresh"]["responses"][200]["content"]["application/json"]["data"];

const timestamp = z.iso.datetime({ offset: true });
export const challengeSchema = z.object({
  challengeId: z.uuid(),
  expiresAt: timestamp,
  nextStep: z.literal("TOTP"),
}) satisfies z.ZodType<Challenge>;
export const sessionTokensSchema = z.object({
  userId: z.uuid(),
  sessionId: z.uuid(),
  assurance: z.enum(["AAL1", "AAL2"]),
  accessToken: z.string().regex(/^[A-Za-z0-9._~-]+$/),
  accessTokenExpiresAt: timestamp,
}) satisfies z.ZodType<Rotation>;
export type SessionSnapshot = Readonly<z.infer<typeof sessionTokensSchema>>;

export const verifiedSessionSchema = sessionTokensSchema.extend({
  assurance: z.literal("AAL2"),
}) satisfies z.ZodType<Exchange & Schemas["VerifiedEnrollmentSession"]>;

export const staffEnrollmentSchema = sessionTokensSchema.extend({
  assurance: z.literal("AAL1"),
  factorId: z.uuid(),
  sharedSecret: z.string().min(1),
  provisioningUri: z.url({ protocol: /^otpauth$/, hostname: /^totp$/ }),
  enrollmentExpiresAt: timestamp,
  totpEnrollmentRequired: z.literal(true),
}) satisfies z.ZodType<Schemas["StaffCredentialEnrollment"]>;

const browserCredentials = {
  clientType: z.literal("BROWSER"),
  password: z.string().min(12).max(1024),
  deviceLabel: z.string().max(160).exactOptional(),
};
export const passwordSessionBody = z.strictObject({
  ...browserCredentials,
  identifier: z.string().min(3).max(320),
}) satisfies z.ZodType<Schemas["PasswordSessionDto"]>;
export const staffConsumeBody = z.strictObject({
  ...browserCredentials,
  token: z.string().min(20).max(512),
});
export const verificationBody = z.strictObject({
  code: z.string().regex(/^\d{6}$/),
}) satisfies z.ZodType<Schemas["MfaVerificationDto"]>;
