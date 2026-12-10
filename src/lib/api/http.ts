import { z } from "zod";
import { resolveSurface } from "../host/surface";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly retryable: boolean,
    readonly requestId?: string,
    readonly details?: unknown,
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isApiError(value: unknown): value is ApiError {
  return value instanceof ApiError;
}

const originSyntax = z
  .string()
  .regex(/^https?:\/\/(?:[a-zA-Z0-9.-]+|\[::1\])(?::[1-9]\d{0,4})?\/?$/);
const dnsLabel = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function directLoopback(host: string): boolean {
  return (
    host === "localhost" ||
    /^127(?:\.\d{1,3}){3}$/.test(host) ||
    host === "[::1]"
  );
}
function isLoopback(host: string): boolean {
  return directLoopback(host) || host.endsWith(".localhost");
}

export function apiOrigin(value: unknown, pageOrigin?: string): string {
  const configError = () =>
    new ApiError(
      0,
      "CLIENT.API_CONFIGURATION",
      "Set NEXT_PUBLIC_API_BASE_URL to the console's API origin.",
      false,
    );
  const parsed = originSyntax.safeParse(value);
  if (!parsed.success || parsed.data.trim() !== parsed.data)
    throw configError();
  const url = URL.parse(parsed.data);
  if (
    !url ||
    (url.hostname !== "[::1]" &&
      !url.hostname.split(".").every((label) => dnsLabel.test(label)))
  )
    throw configError();
  const local = isLoopback(url.hostname);
  if (!local && (url.protocol !== "https:" || !url.hostname.startsWith("api.")))
    throw configError();
  const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
  if (root && !isLoopback(root) && local) throw configError();
  const page = pageOrigin ? URL.parse(pageOrigin) : null;
  if (pageOrigin && !page) throw configError();
  const suffix = root ?? page?.hostname.split(".").slice(1).join(".");
  const localFixture =
    local &&
    process.env.NEXT_PUBLIC_DEMO_MODE === "true" &&
    page?.origin === url.origin;
  if (
    suffix &&
    url.hostname !== `api.${suffix}` &&
    !directLoopback(url.hostname) &&
    !localFixture
  )
    throw configError();
  if (page) {
    if (
      local !== isLoopback(page.hostname) ||
      (!local && page.protocol !== "https:")
    )
      throw configError();
    if (suffix && !directLoopback(page.hostname)) {
      const surface = resolveSurface(page.host, suffix);
      if (surface.kind !== "platform" && surface.kind !== "hospital")
        throw configError();
    }
  }
  return url.origin;
}

export function apiPath(path: string): string {
  // Validate the original bytes before URL can normalize authority, escapes or dot segments.
  if (
    typeof path !== "string" ||
    !/^(?:\/[A-Za-z0-9_-]+)+$/.test(path) ||
    path.trim() !== path
  ) {
    throw new ApiError(
      0,
      "CLIENT.INVALID_PATH",
      "Invalid console API path.",
      false,
    );
  }
  return path.startsWith("/api/v1/") ? path.slice("/api/v1".length) : path;
}

const metaSchema = z.object({ requestId: z.string().min(1) });
const successSchema = z.object({ meta: metaSchema, data: z.unknown() });
const errorSchema = z.object({
  meta: metaSchema,
  error: z.object({
    code: z.string().min(1),
    message: z.string().min(1),
    retryable: z.boolean(),
    details: z.unknown().optional(),
  }),
});

function retryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  if (/^\d+$/.test(value)) {
    const seconds = Number(value);
    return Number.isSafeInteger(seconds) ? seconds : undefined;
  }
  // HTTP-date (including the obsolete HTTP date formats), never a decimal or signed number.
  if (!/[a-z]/i.test(value)) return undefined;
  const date = Date.parse(value);
  return Number.isFinite(date)
    ? Math.max(0, Math.ceil((date - Date.now()) / 1000))
    : undefined;
}

export type Query = Readonly<Record<string, string | number | undefined>>;

export async function sendData<T>(
  path: string,
  schema: z.ZodType<T>,
  init: Pick<
    RequestInit,
    "method" | "headers" | "body" | "signal" | "credentials"
  >,
  query?: Query,
): Promise<T> {
  const origin = apiOrigin(
    process.env.NEXT_PUBLIC_API_BASE_URL,
    typeof window === "undefined" ? undefined : window.location.origin,
  );
  const url = new URL(`/api/v1${apiPath(path)}`, origin);
  for (const [name, value] of Object.entries(query ?? {})) {
    if (value !== undefined) url.searchParams.set(name, String(value));
  }
  let response: Response;
  try {
    response = await fetch(url.href, {
      ...init,
      credentials: init.credentials ?? "include",
      cache: "no-store",
      redirect: "error",
      referrerPolicy: "no-referrer",
    });
  } catch (error: unknown) {
    init.signal?.throwIfAborted();
    if (error instanceof Error && error.name === "AbortError") throw error;
    throw new ApiError(
      0,
      "CLIENT.NETWORK",
      "Unable to reach RESQ. Check your connection.",
      true,
    );
  }
  const status = response.status;
  let requestId = response.headers.get("X-Request-Id") ?? undefined;
  const invalid = () =>
    new ApiError(
      status,
      "CLIENT.INVALID_RESPONSE",
      "The server returned an unexpected response.",
      status >= 500 || status === 429,
      requestId,
      undefined,
      retryAfter(response.headers.get("Retry-After")),
    );
  if (
    response.redirected ||
    (response.url && new URL(response.url).origin !== origin)
  )
    throw invalid();
  let data: unknown;
  if (status !== 204) {
    const json: unknown = await response.json().catch(() => undefined);
    init.signal?.throwIfAborted();
    if (!response.ok) {
      const result = errorSchema.safeParse(json);
      if (!result.success) throw invalid();
      const { error, meta } = result.data;
      throw new ApiError(
        status,
        error.code,
        error.message,
        error.retryable,
        meta.requestId,
        error.details,
        retryAfter(response.headers.get("Retry-After")),
      );
    }
    const parsed = successSchema.safeParse(json);
    if (!parsed.success || !Object.hasOwn(parsed.data, "data")) throw invalid();
    requestId = parsed.data.meta.requestId;
    data = parsed.data.data;
  }
  const validated = await schema.safeParseAsync(data);
  init.signal?.throwIfAborted();
  if (!validated.success) throw invalid();
  return validated.data;
}
