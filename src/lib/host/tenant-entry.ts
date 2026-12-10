import "server-only";
import { headers } from "next/headers";
import { cache } from "react";
import { parseTenantEntry, type TenantEntry } from "./public-branding";
import { resolveSurface } from "./surface";

export const resolveHospitalEntry = cache(async (): Promise<TenantEntry> => {
  const incoming = await headers();
  const { RESQ_ROOT_DOMAIN } = process.env;
  const root =
    RESQ_ROOT_DOMAIN ??
    process.env.NEXT_PUBLIC_ROOT_DOMAIN ??
    (process.env.NODE_ENV === "production"
      ? "resqnepal.com"
      : "resq.localhost");
  const surface = resolveSurface(incoming.get("host"), root);
  if (
    surface.kind !== "hospital" ||
    surface.slug !== incoming.get("x-resq-tenant-slug") ||
    incoming.get("x-resq-surface") !== "hospital"
  )
    return { kind: "missing" };
  const api =
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    (process.env.NODE_ENV === "production"
      ? "https://api.resqnepal.com"
      : "http://api.resq.localhost:8080");
  try {
    // React memoizes within this render only. A suspension must be visible on the next request.
    const response = await fetch(
      new URL(
        `/api/v1/public/tenants/${encodeURIComponent(surface.slug)}`,
        api,
      ),
      {
        credentials: "omit",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(4500),
        headers: { Accept: "application/json" },
      },
    );
    if (response.status === 404) return { kind: "missing" };
    const body: unknown = await response.json();
    return parseTenantEntry(surface.slug, response.status, body, root);
  } catch {
    return { kind: "unavailable" };
  }
});
