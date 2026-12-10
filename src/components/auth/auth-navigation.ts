import { routeIds } from "../../navigation/routes";

export type SurfaceName = "hospital" | "platform";

const hospitalPaths = new Set(["/", ...routeIds.map((id) => `/${id}`)]);

export function safeReturnTo(surface: SurfaceName, value: unknown) {
  const rawPath = typeof value === "string" ? value.split(/[?#]/, 1)[0] : "";
  const path = rawPath?.replace(/\/$/, "") || "/";
  if (surface === "platform") return "/platform"; // Only authenticated operator route in Phase 1.
  return path && hospitalPaths.has(path) ? path : "/";
}

export function loginHref(surface: SurfaceName, from: string) {
  const login = surface === "platform" ? "/platform/login" : "/login";
  const path = safeReturnTo(surface, from);
  return path === safeReturnTo(surface, null)
    ? login
    : `${login}?returnTo=${encodeURIComponent(path)}`;
}
