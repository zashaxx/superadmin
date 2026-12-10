export type CameraPosition = "front" | "back";
export interface AmbulanceMediaScope {
  tenantId: string;
  facilityId: string;
  ambulanceId: string;
  tripId: string;
}
export type MediaPhase =
  | "unconfigured"
  | "idle"
  | "connecting"
  | "live"
  | "reconnecting"
  | "error";
export interface MediaChannelState<TStream> {
  phase: MediaPhase;
  stream?: TStream;
  error?: string;
}
export interface MediaState<TStream> {
  cameras: Record<CameraPosition, MediaChannelState<TStream>>;
  talk: MediaChannelState<TStream>;
}
export interface MediaSession<TStream> {
  stream: TStream;
  close(): void;
}
export interface AmbulanceMediaPort<TStream> {
  cameraAvailable(camera: CameraPosition, scope: AmbulanceMediaScope): boolean;
  talkAvailable(scope: AmbulanceMediaScope): boolean;
  openCamera(
    scope: AmbulanceMediaScope,
    camera: CameraPosition,
    signal: AbortSignal,
    onPhase: (phase: MediaPhase) => void,
  ): Promise<MediaSession<TStream>>;
  openTalk(
    scope: AmbulanceMediaScope,
    signal: AbortSignal,
    onPhase: (phase: MediaPhase) => void,
  ): Promise<MediaSession<TStream>>;
}

export function resolveMediaEndpoint(
  template: string | undefined,
  scope: AmbulanceMediaScope,
): string | null {
  if (
    !template?.trim() ||
    (!template.includes("{ambulanceId}") && !template.includes("{tripId}"))
  )
    return null;
  for (const field of ["ambulanceId", "tripId"] as const) {
    if (
      template.includes(`{${field}}`) &&
      (!scope[field] || scope[field] === "." || scope[field] === "..")
    )
      return null;
  }
  const expanded = template.replace(
    /\{(tenantId|facilityId|ambulanceId|tripId)\}/g,
    (_, field: keyof AmbulanceMediaScope) => encodeURIComponent(scope[field]),
  );
  if (/\{[^}]*\}/.test(expanded)) return null;
  try {
    const url = new URL(expanded);
    if (url.username || url.password) return null;
    if (
      url.protocol !== "https:" &&
      !(
        url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
      )
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}
