import { type NextRequest, NextResponse } from "next/server";
import { browserSecurityHeaders } from "./lib/host/security-headers";
import { resolveSurface } from "./lib/host/surface";

const development = process.env.NODE_ENV === "development";
const { RESQ_ROOT_DOMAIN, RESQ_PLATFORM_HOST, RESQ_CONSOLE_BASE_URL } =
  process.env;
const root =
  RESQ_ROOT_DOMAIN ??
  process.env.NEXT_PUBLIC_ROOT_DOMAIN ??
  (development ? "resq.localhost" : "resqnepal.com");
const localRoot = root === "localhost" || root.endsWith(".localhost");
const platformHost = `admin.${root}`;

function route(request: NextRequest, policy: string): NextResponse {
  // The ingress must preserve Host. Forwarded host/selector headers are never credentials.
  const authority = request.headers.get("host");
  const primary = resolveSurface(authority, root);
  const legacyLocalHost =
    primary.kind === "invalid" && development && root === "resq.localhost";
  const surface = legacyLocalHost
    ? resolveSurface(authority, "localhost")
    : primary;
  const missing = () => new NextResponse("Not found", { status: 404 });
  if (
    !authority ||
    surface.kind === "invalid" ||
    surface.kind === "hospital" ||
    (RESQ_PLATFORM_HOST && RESQ_PLATFORM_HOST !== platformHost)
  )
    return missing();
  const path = request.nextUrl.pathname;
  // All current route names and resource IDs are plain ASCII. Do not classify
  // an encoded path differently from the downstream filesystem router.
  if (path.includes("%") || path.includes("\\")) return missing();
  const platformPath = /^\/platform(?:\/|$)/i.test(path);
  const cookieBroker =
    surface.kind === "platform" && path === "/session-coordination.html";

  const localPort = localRoot ? new URL(`http://${authority}`).port : "";
  const configured = RESQ_CONSOLE_BASE_URL
    ? URL.parse(RESQ_CONSOLE_BASE_URL)
    : null;
  if (
    RESQ_CONSOLE_BASE_URL &&
    (!configured ||
      configured.hostname !== root ||
      configured.origin !== RESQ_CONSOLE_BASE_URL ||
      (configured.protocol !== "https:" &&
        !(localRoot && configured.protocol === "http:")))
  )
    return missing();
  const protocol = configured?.protocol ?? (localRoot ? "http:" : "https:");
  const port = configured?.port ?? localPort;
  const platformOrigin = `${protocol}//${platformHost}${port ? `:${port}` : ""}`;
  if (surface.kind === "root")
    return NextResponse.redirect(`${platformOrigin}/platform/login`);
  if (surface.kind === "platform") {
    if (path === "/")
      return NextResponse.redirect(`${platformOrigin}/platform`);
    if (!platformPath && path !== "/.well-known/resq-console" && !cookieBroker)
      return missing();
  }

  if (legacyLocalHost) {
    if (request.nextUrl.searchParams.has("token")) return missing();
    const target = new URL(
      `${protocol}//${platformHost}${port ? `:${port}` : ""}`,
    );
    target.pathname = path;
    return NextResponse.redirect(target);
  }

  const headers = new Headers(request.headers);
  // Next reads this trusted request policy and applies its nonce to framework scripts.
  headers.set("Content-Security-Policy", policy);
  headers.delete("x-nonce");
  headers.delete("x-forwarded-host");
  headers.delete("x-resq-tenant-slug");
  headers.set("x-resq-surface", surface.kind);
  return NextResponse.next({ request: { headers } });
}

export function proxy(request: NextRequest) {
  const consoleBase = RESQ_CONSOLE_BASE_URL
    ? URL.parse(RESQ_CONSOLE_BASE_URL)
    : null;
  const consolePort =
    consoleBase?.port ??
    (localRoot ? URL.parse(`http://${request.headers.get("host")}`)?.port : "");
  const consoleProtocol =
    consoleBase?.protocol ?? (localRoot ? "http:" : "https:");
  const policyHeaders = browserSecurityHeaders({
    root,
    platformOrigin: `${consoleProtocol}//${platformHost}${consolePort ? `:${consolePort}` : ""}`,
    apiOrigin:
      process.env.NEXT_PUBLIC_API_BASE_URL ||
      `${localRoot ? "http" : "https"}://api.${root}${localRoot ? ":8080" : ""}`,
    development,
    nonce: Buffer.from(crypto.randomUUID()).toString("base64"),
    storageOrigins: process.env.RESQ_DOCUMENT_STORAGE_ORIGINS,
    mapTileUrl: process.env.NEXT_PUBLIC_MAP_TILE_URL,
    mediaUrls: [
      process.env.NEXT_PUBLIC_AMBULANCE_FRONT_WHEP_URL,
      process.env.NEXT_PUBLIC_AMBULANCE_BACK_WHEP_URL,
      process.env.NEXT_PUBLIC_AMBULANCE_TALK_WHIP_URL,
    ],
  });
  const response = route(
    request,
    policyHeaders["Content-Security-Policy"] ?? "default-src 'none'",
  );
  const cookieBroker =
    resolveSurface(request.headers.get("host"), root).kind === "platform" &&
    request.nextUrl.pathname === "/session-coordination.html";
  if (cookieBroker) {
    response.headers.set(
      "Content-Security-Policy",
      `default-src 'none'; script-src 'unsafe-inline'; frame-ancestors ${consoleProtocol}//admin.${root}${consolePort ? `:${consolePort}` : ""} ${consoleProtocol}//*.${root}${localRoot ? ":5174" : ""}`,
    );
    response.headers.delete("X-Frame-Options");
  } else {
    response.headers.set(
      "Content-Security-Policy",
      policyHeaders["Content-Security-Policy"] ?? "default-src 'none'",
    );
  }
  for (const [name, value] of Object.entries(policyHeaders)) {
    if (name !== "Content-Security-Policy" && name !== "X-Frame-Options")
      response.headers.set(name, value);
    if (name === "X-Frame-Options" && !cookieBroker)
      response.headers.set(name, value);
  }
  response.headers.append("Vary", "Host");
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set("X-Robots-Tag", "noindex, nofollow");
  return response;
}

export const config = { matcher: ["/((?!_next/|favicon\\.svg$).*)"] };
