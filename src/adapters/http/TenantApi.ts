import type { Session } from "../../domain/models";
export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "",
    public requestId?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}
export interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  version?: number;
  idempotencyKey?: string;
  signal?: AbortSignal;
}
export function createIdempotencyKey() {
  return crypto.randomUUID();
}
export class TenantApi {
  constructor(
    private baseUrl: string,
    private session: Session,
    private fetcher: typeof fetch = fetch.bind(globalThis),
  ) {}
  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    if (!this.baseUrl)
      throw new ApiError(
        0,
        "Set NEXT_PUBLIC_API_BASE_URL before connecting to live operations.",
      );
    if (!this.session.token)
      throw new ApiError(401, "Sign in with an authorized staff access token.");
    const method = options.method ?? "GET";
    const headers: Record<string, string> = {
      Accept: "application/json",
      Authorization: `Bearer ${this.session.token}`,
      "X-Tenant-Id": this.session.tenantId,
    };
    if (this.session.facilityId)
      headers["X-Facility-Id"] = this.session.facilityId;
    if (options.body !== undefined)
      headers["Content-Type"] = "application/json";
    if (method !== "GET") {
      headers["Idempotency-Key"] =
        options.idempotencyKey ?? createIdempotencyKey();
      if (options.version !== undefined)
        headers["If-Match"] = `"${options.version}"`;
    }
    const key = headers["Idempotency-Key"];
    if (key && !/^[\x20-\x7E]{16,128}$/.test(key))
      throw new ApiError(0, "Invalid idempotency key.");
    let response: Response;
    try {
      response = await this.fetcher(
        `${this.baseUrl.replace(/\/$/, "")}${path}`,
        {
          method,
          headers,
          ...(options.body !== undefined && {
            body: JSON.stringify(options.body),
          }),
          ...(options.signal && { signal: options.signal }),
          credentials: "include",
        },
      );
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError")
        throw error;
      throw new ApiError(
        0,
        "Unable to reach RESQ. Check your connection and try again.",
      );
    }
    if (response.status === 204) return undefined as T;
    const result = (await response.json().catch(() => undefined)) as
      | {
          data?: T;
          meta?: { requestId?: string };
          error?: { message?: string; code?: string };
        }
      | undefined;
    if (!response.ok)
      throw new ApiError(
        response.status,
        result?.error?.message ??
          `Request failed (${response.status}). Please try again.`,
        result?.error?.code,
        result?.meta?.requestId,
      );
    if (!result || !Object.hasOwn(result, "data"))
      throw new ApiError(
        response.status,
        "The server returned an unexpected response. Please contact support.",
      );
    return result.data as T;
  }
  async list<T>(path: string, signal?: AbortSignal): Promise<T[]> {
    const items: T[] = [];
    const seen = new Set<string>();
    let cursor: string | null = null;
    do {
      const page: { items: T[]; nextCursor?: string | null } =
        await this.request<{ items: T[]; nextCursor?: string | null }>(
          `${path}${cursor ? `${path.includes("?") ? "&" : "?"}afterId=${encodeURIComponent(cursor)}` : ""}`,
          signal ? { signal } : {},
        );
      if (!Array.isArray(page.items))
        throw new ApiError(0, "The server returned an invalid list.");
      items.push(...page.items);
      cursor = page.nextCursor ?? null;
      if (cursor && seen.has(cursor))
        throw new ApiError(
          0,
          "Pagination stopped because the server repeated a cursor.",
        );
      if (cursor) seen.add(cursor);
    } while (cursor);
    return items;
  }
}
