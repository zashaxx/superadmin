type BrowserPolicy = {
  readonly root: string;
  readonly apiOrigin: string;
  readonly development: boolean;
  readonly nonce: string;
  readonly platformOrigin?: string | undefined;
  readonly storageOrigins?: string | undefined;
  readonly mapTileUrl?: string | undefined;
  readonly mediaUrls?: readonly (string | undefined)[] | undefined;
};

function localHost(hostname: string) {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "[::1]" ||
    hostname.endsWith(".localhost")
  );
}

function sourceOrigin(value: string, development: boolean, originOnly = false) {
  const parsed = URL.parse(
    value.replace(/\{(?:z|x|y|tripId|ambulanceId|tenantId|facilityId)\}/g, "0"),
  );
  if (
    !parsed ||
    parsed.username ||
    parsed.password ||
    /[\s;*]/.test(value) ||
    parsed.hash ||
    (originOnly && parsed.origin !== value) ||
    (parsed.protocol !== "https:" &&
      !(
        development &&
        parsed.protocol === "http:" &&
        localHost(parsed.hostname)
      ))
  )
    throw new Error(
      "Browser resource origins must be exact HTTPS origins; localhost HTTP is development-only.",
    );
  return parsed.origin;
}

export function browserContentPolicy(options: BrowserPolicy): string {
  if (
    !/^[a-z0-9.-]+$/.test(options.root) ||
    !/^[a-zA-Z0-9+/_=-]+$/.test(options.nonce)
  )
    throw new Error("Invalid browser policy configuration.");
  const allowLocalHttp = options.development || localHost(options.root);
  const platform = sourceOrigin(
    options.platformOrigin ?? `https://admin.${options.root}`,
    allowLocalHttp,
    true,
  );
  if (new URL(platform).hostname !== `admin.${options.root}`)
    throw new Error(
      "Session coordination requires the configured platform host.",
    );
  const connect = new Set([
    "'self'",
    sourceOrigin(options.apiOrigin, allowLocalHttp, true),
  ]);
  const images = new Set([
    "'self'",
    "blob:",
    "data:",
    `https://assets.${options.root}`,
    `https://cdn.${options.root}`,
    `https://*.${options.root}`,
  ]);
  for (const value of (options.storageOrigins ?? "")
    .split(",")
    .map((value) => value.trim())
    .filter(Boolean)) {
    const origin = sourceOrigin(value, allowLocalHttp, true);
    connect.add(origin);
    images.add(origin);
  }
  images.add(
    sourceOrigin(
      options.mapTileUrl || "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      allowLocalHttp,
    ),
  );
  for (const value of options.mediaUrls ?? []) {
    if (value) connect.add(sourceOrigin(value, allowLocalHttp));
  }
  if (options.development) {
    connect.add(`ws://*.${options.root}:*`);
    connect.add(`wss://*.${options.root}:*`);
    connect.add("ws://127.0.0.1:*");
  }
  return `${[
    "default-src 'self'",
    `script-src 'self' 'nonce-${options.nonce}' 'strict-dynamic'${options.development ? " 'unsafe-eval'" : ""}`,
    // The inherited React, Radix, Leaflet and chart components use style attributes.
    "style-src 'self' 'unsafe-inline'",
    `connect-src ${[...connect].join(" ")}`,
    `img-src ${[...images].join(" ")}`,
    "font-src 'self'",
    "media-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    // A static sibling frame coordinates the API cookie across console origins.
    `frame-src 'self' ${platform}`,
    ...(localHost(options.root) ? [] : ["upgrade-insecure-requests"]),
  ].join("; ")};`;
}

export function browserSecurityHeaders(
  options: BrowserPolicy,
): Readonly<Record<string, string>> {
  return {
    "Content-Security-Policy": browserContentPolicy(options),
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Permissions-Policy":
      "camera=(), geolocation=(), microphone=(self), payment=(), display-capture=()",
    ...(!localHost(options.root) && {
      "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    }),
  };
}
