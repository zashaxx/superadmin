import { z } from "zod";
import {
  challengeSchema,
  passwordSessionBody,
  type SessionSnapshot,
  verificationBody,
  verifiedSessionSchema,
} from "@/lib/api/auth-contracts";
import {
  type ApiError,
  isApiError,
  requestData,
} from "@/lib/api/console-client";
import type { SurfaceName } from "./auth-navigation";

export const selfScope = { kind: "self" } as const;
export const publicScope = { kind: "public" } as const;
export type Challenge = z.infer<typeof challengeSchema>;
export type VerifiedSession = z.infer<typeof verifiedSessionSchema>;
// This hint affects only the pending-membership message after an invitation.
// A WeakSet neither retains tokens nor survives the end of the browser session.
export const completedStaffSetups = new WeakSet<SessionSnapshot>();

export function deviceLabel(surface: SurfaceName) {
  return surface === "hospital"
    ? "RESQ hospital console"
    : "RESQ platform console";
}

export function startPasswordSession(
  identifier: string,
  password: string,
  surface: SurfaceName,
) {
  const body = passwordSessionBody.parse({
    identifier: identifier.trim(),
    password,
    clientType: "BROWSER",
    deviceLabel: deviceLabel(surface),
  });
  return requestData("/auth/password-sessions", challengeSchema, {
    scope: publicScope,
    method: "POST",
    body,
  });
}

export function verifyChallenge(
  id: string,
  code: string,
  scope: typeof publicScope | typeof selfScope,
) {
  const body = verificationBody.parse({ code });
  return requestData(
    `/auth/mfa-challenges/${id}/verifications`,
    verifiedSessionSchema,
    { scope, method: "POST", body },
  );
}

export function authErrorMessage(error: unknown) {
  if (error instanceof z.ZodError)
    return "Check the form requirements and try again.";
  if (!isApiError(error))
    return "We couldn’t reach the service. Check your connection and try again.";
  const message = describeApiError(error);
  return error.requestId &&
    /^[A-Za-z0-9][A-Za-z0-9._:-]{15,127}$/.test(error.requestId)
    ? `${message} Request ID: ${error.requestId}.`
    : message;
}

function describeApiError(error: ApiError) {
  const wait = error.retryAfterSeconds
    ? ` Try again in ${Math.ceil(error.retryAfterSeconds / 60)} min.`
    : " Wait before trying again.";
  switch (error.code) {
    case "AUTH.CREDENTIALS_INVALID":
      return "The staff identifier or password was not accepted.";
    case "AUTH.MFA_INVALID":
      return "That code was not accepted. Try a fresh code before the challenge expires.";
    case "AUTH.ACCOUNT_LOCKED":
      return `Sign-in is temporarily locked.${wait}`;
    case "AUTH.MFA_ATTEMPTS_EXCEEDED":
      return "Too many incorrect codes. Wait, then start a new challenge.";
    case "AUTH.ORIGIN_REJECTED":
      return "This address is not approved for staff sign-in. Use the workspace address from your administrator.";
    case "AUTH.MFA_ENROLLMENT_REQUIRED":
      return "An enrolled authenticator is required. Use the one-time setup link issued by your administrator, or contact them for help.";
    case "IDENTITY.CREDENTIAL_TOKEN_INVALID":
      return "This setup link has expired or has already been used. Ask your administrator for a new link.";
    case "IDENTITY.TOTP_ENROLLMENT_INVALID":
      return "The code was not accepted or setup has expired. Try a fresh code, or ask your administrator for a new setup link.";
    case "ACCESS.STEP_UP_REQUIRED":
      return "Recent verification is required. The action could not be completed.";
    case "CLIENT.API_CONFIGURATION":
      return "Sign-in is unavailable at this address. Contact your workspace administrator.";
    case "CLIENT.INVALID_SESSION":
      return "The session received from the service is no longer valid. Start sign-in again.";
    case "CLIENT.INVALID_RESPONSE":
      return "The service returned information this workspace could not verify. Try again or contact support.";
    default:
      if (error.status === 429) return `Too many requests.${wait}`;
      if (error.status === 403)
        return "Your account is not permitted to complete this action.";
      if (error.status === 401)
        return "Your session is no longer valid. Sign in again.";
      if (!error.status)
        return "We couldn’t reach the service. Check your connection and try again.";
      return "The service could not complete the request. Please try again.";
  }
}
