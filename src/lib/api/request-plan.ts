import { z } from "zod";
import { resolveSurface } from "../host/surface";
import {
  passwordSessionBody,
  staffConsumeBody,
  verificationBody,
} from "./auth-contracts";
import { ApiError, apiPath, type Query } from "./http";
import { type RequestScope, scopeSchema } from "./query";
import { validateRequestBody } from "./request-bodies";

const methodSchema = z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]);
type Method = z.infer<typeof methodSchema>;
export type RequestOptions = {
  readonly scope: RequestScope;
  readonly method?: Method;
  readonly body?: unknown;
  readonly signal?: AbortSignal;
  readonly idempotencyKey?: string;
  readonly version?: number;
  readonly query?: Query;
};
const invalid = (message: string) =>
  new ApiError(0, "CLIENT.INVALID_REQUEST", message, false);
const verification = /^\/auth\/mfa-challenges\/[^/]+\/verifications$/;
const refreshPath = "/auth/tokens/refresh",
  logoutPath = "/auth/sessions/current";

export function createIdempotencyKey(): string {
  return crypto.randomUUID();
}
export function quoteVersion(version: number): string {
  if (!Number.isSafeInteger(version) || version < 1)
    throw invalid("A positive record version is required.");
  return `"${version}"`;
}

function allows(scope: RequestScope, path: string, method: Method): boolean {
  switch (scope.kind) {
    case "public":
      if (method === "GET") return path.startsWith("/public/");
      return (
        method === "POST" &&
        (path === refreshPath ||
          path === "/auth/password-sessions" ||
          path === "/auth/staff-credentials/consume" ||
          verification.test(path))
      );
    case "self":
      if (path === "/me" || path.startsWith("/me/")) return true;
      if (path === logoutPath) return method === "DELETE";
      return (
        method === "POST" &&
        (path === "/auth/mfa-challenges" || verification.test(path))
      );
    case "tenant":
      return (
        path.startsWith("/tenant/") ||
        (method === "GET" && path === "/access/permissions")
      );
    case "authority":
      return path.startsWith("/authority/");
  }
}

function checkSurface(scope: RequestScope): void {
  if (
    typeof window === "undefined" ||
    (scope.kind !== "tenant" && scope.kind !== "authority")
  )
    return;
  const page = window.location;
  const root =
    process.env.NEXT_PUBLIC_ROOT_DOMAIN ??
    page.hostname.split(".").slice(1).join(".");
  const actual = resolveSurface(page.host, root).kind;
  if (actual !== (scope.kind === "tenant" ? "hospital" : "platform"))
    throw invalid(
      "The selected workspace does not belong to this console host.",
    );
}

function credentialSchema(path: string) {
  if (path === "/auth/password-sessions") return passwordSessionBody;
  if (path === "/auth/staff-credentials/consume") return staffConsumeBody;
  if (
    verification.test(path) ||
    /^\/me\/(mfa|staff-credentials)\/totp-enrollments\/[^/]+\/verification$/i.test(
      path,
    )
  )
    return verificationBody;
  return undefined;
}
function serializeBody(
  path: string,
  method: Exclude<Method, "GET">,
  body: unknown,
): string | undefined {
  const schema = credentialSchema(path);
  if (schema) {
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw invalid("Invalid browser credential request.");
    return JSON.stringify(parsed.data);
  }
  const result = validateRequestBody(path, method, body);
  if (!result.valid)
    throw invalid("Request body does not match the API contract.");
  return result.serialized;
}

export function prepareRequest(input: string, options: RequestOptions) {
  const path = apiPath(input);
  const parsedMethod = methodSchema.safeParse(options.method ?? "GET");
  if (!parsedMethod.success) throw invalid("Unsupported console API method.");
  const method = parsedMethod.data;
  const parsed = scopeSchema.safeParse(options.scope);
  if (!parsed.success || !allows(parsed.data, path, method))
    throw invalid("The API path does not belong to this request scope.");
  const scope = parsed.data;
  checkSurface(scope);
  const headers = new Headers({ Accept: "application/json" });
  if (scope.kind === "tenant") {
    headers.set("X-Tenant-Id", scope.tenantId);
    if (scope.facilityId !== null)
      headers.set("X-Facility-Id", scope.facilityId);
  } else if (scope.kind === "authority")
    headers.set("X-Authority-Grant-Id", scope.grantId);
  const sessionOperation =
    path === refreshPath
      ? "refresh"
      : path === logoutPath
        ? "logout"
        : undefined;
  if (method === "GET" || sessionOperation) {
    if (
      options.body !== undefined ||
      options.version !== undefined ||
      options.idempotencyKey !== undefined
    )
      throw invalid(
        "This API request does not accept a body or command headers.",
      );
  } else {
    const key = options.idempotencyKey ?? createIdempotencyKey();
    if (!/^[!-~]{16,128}$/.test(key) || key !== key.trim())
      throw invalid("Invalid idempotency key.");
    headers.set("Idempotency-Key", key);
    if (options.version !== undefined)
      headers.set(
        "If-Match",
        path === "/me/notification-preferences" &&
          method === "PUT" &&
          options.version === 0
          ? '"0"'
          : quoteVersion(options.version),
      );
  }
  // Express also matches mixed-case SELF subpaths. Those still represent a
  // credential attempt, even if an identifier segment happens to use capitals.
  const credentialAttempt =
    path.startsWith("/auth/") || /^\/me\/(mfa|staff-credentials)\//i.test(path);
  if (credentialAttempt && options.query && Object.keys(options.query).length)
    throw invalid("Authentication requests cannot carry query parameters.");
  const body =
    method === "GET" || sessionOperation
      ? undefined
      : serializeBody(path, method, options.body);
  if (body !== undefined) headers.set("Content-Type", "application/json");
  const writesCookie =
    path === "/auth/staff-credentials/consume" || verification.test(path);
  return {
    path,
    method,
    headers,
    body,
    sessionOperation,
    writesCookie,
    credentialAttempt,
    authenticated: scope.kind !== "public",
    query: { ...options.query },
  };
}
