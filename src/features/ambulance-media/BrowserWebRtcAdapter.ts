import type {
  AmbulanceMediaPort,
  AmbulanceMediaScope,
  CameraPosition,
  MediaPhase,
  MediaSession,
} from "./domain";
import { resolveMediaEndpoint } from "./domain";

export interface BrowserMediaConfiguration {
  frontWhepUrl?: string;
  backWhepUrl?: string;
  talkWhipUrl?: string;
  rtcConfiguration?: RTCConfiguration;
  useGatewayCookies?: boolean;
  configurationError?: string;
}
export interface BrowserMediaDependencies {
  fetcher: typeof fetch;
  createPeer: (configuration?: RTCConfiguration) => RTCPeerConnection;
  createStream: () => MediaStream;
  getMicrophone: () => Promise<MediaStream>;
  timeoutMs?: number;
}
function browserDependencies(): BrowserMediaDependencies {
  return {
    fetcher: fetch.bind(globalThis),
    createPeer: (configuration) => new RTCPeerConnection(configuration),
    createStream: () => new MediaStream(),
    getMicrophone: () =>
      navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false,
      }),
    timeoutMs: 15000,
  };
}
function stopStream(stream: MediaStream) {
  for (const track of stream.getTracks()) track.stop();
}
function acquireMicrophone(
  dependencies: BrowserMediaDependencies,
  signal: AbortSignal,
): Promise<MediaStream> {
  return new Promise((resolve, reject) => {
    const abort = () =>
      reject(
        signal.reason ?? new DOMException("Microphone canceled", "AbortError"),
      );
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) {
      abort();
      return;
    }
    dependencies.getMicrophone().then(
      (stream) => {
        signal.removeEventListener("abort", abort);
        if (signal.aborted) {
          stopStream(stream);
          return;
        }
        resolve(stream);
      },
      (error: unknown) => {
        signal.removeEventListener("abort", abort);
        reject(error);
      },
    );
  });
}
function mediaError(error: unknown): Error {
  if (error instanceof Error && error.name === "NotAllowedError")
    return new Error(
      "Microphone access was denied. Allow microphone access in your browser and try again.",
    );
  if (error instanceof Error && error.name === "NotFoundError")
    return new Error(
      "No microphone was found. Connect a microphone and try again.",
    );
  return error instanceof Error
    ? error
    : new Error("Unable to connect the media session.");
}
function waitForPeer(
  peer: RTCPeerConnection,
  event: "icegatheringstatechange" | "connectionstatechange",
  ready: () => boolean,
  signal: AbortSignal,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      peer.removeEventListener(event, check);
      signal.removeEventListener("abort", abort);
    };
    const abort = () => {
      cleanup();
      reject(
        signal.reason ?? new DOMException("Connection canceled", "AbortError"),
      );
    };
    const check = () => {
      if (signal.aborted) {
        abort();
        return;
      }
      if (
        peer.connectionState === "failed" ||
        peer.connectionState === "closed"
      ) {
        cleanup();
        reject(
          new Error("The media gateway could not establish a connection."),
        );
        return;
      }
      if (ready()) {
        cleanup();
        resolve();
      }
    };
    peer.addEventListener(event, check);
    signal.addEventListener("abort", abort, { once: true });
    check();
  });
}

/** Standard WHEP receive / WHIP publish adapter; URLs belong to the configured media gateway. */
export class BrowserWebRtcAdapter implements AmbulanceMediaPort<MediaStream> {
  constructor(
    private configuration: BrowserMediaConfiguration,
    private dependencies?: BrowserMediaDependencies,
  ) {}
  cameraAvailable(camera: CameraPosition, scope: AmbulanceMediaScope) {
    return (
      resolveMediaEndpoint(
        camera === "front"
          ? this.configuration.frontWhepUrl
          : this.configuration.backWhepUrl,
        scope,
      ) !== null
    );
  }
  talkAvailable(scope: AmbulanceMediaScope) {
    return resolveMediaEndpoint(this.configuration.talkWhipUrl, scope) !== null;
  }
  openCamera(
    scope: AmbulanceMediaScope,
    camera: CameraPosition,
    signal: AbortSignal,
    onPhase: (phase: MediaPhase) => void,
  ) {
    const endpoint = resolveMediaEndpoint(
      camera === "front"
        ? this.configuration.frontWhepUrl
        : this.configuration.backWhepUrl,
      scope,
    );
    return this.open(endpoint, false, signal, onPhase);
  }
  openTalk(
    scope: AmbulanceMediaScope,
    signal: AbortSignal,
    onPhase: (phase: MediaPhase) => void,
  ) {
    return this.open(
      resolveMediaEndpoint(this.configuration.talkWhipUrl, scope),
      true,
      signal,
      onPhase,
    );
  }
  private async open(
    endpoint: string | null,
    microphone: boolean,
    signal: AbortSignal,
    onPhase: (phase: MediaPhase) => void,
  ): Promise<MediaSession<MediaStream>> {
    if (this.configuration.configurationError)
      throw new Error(this.configuration.configurationError);
    if (!endpoint)
      throw new Error(
        microphone
          ? "Driver audio is not configured."
          : "This ambulance camera is not configured.",
      );
    if (
      !this.dependencies &&
      (typeof RTCPeerConnection === "undefined" || !globalThis.isSecureContext)
    )
      throw new Error(
        "Use a supported browser over HTTPS to connect ambulance media.",
      );
    if (
      microphone &&
      !this.dependencies &&
      !navigator.mediaDevices?.getUserMedia
    )
      throw new Error("Microphone capture is unavailable in this browser.");
    const deps = this.dependencies ?? browserDependencies();
    const connectionAbort = new AbortController();
    const forwardAbort = () => connectionAbort.abort(signal.reason);
    signal.addEventListener("abort", forwardAbort, { once: true });
    if (signal.aborted) forwardAbort();
    const timeout = setTimeout(
      () =>
        connectionAbort.abort(
          new Error("The media connection timed out. Reconnect to try again."),
        ),
      deps.timeoutMs ?? 15000,
    );
    let peer: RTCPeerConnection | undefined;
    let stream: MediaStream | undefined;
    let sessionUrl: string | undefined;
    let closed = false;
    const close = () => {
      if (closed) return;
      closed = true;
      clearTimeout(timeout);
      signal.removeEventListener("abort", forwardAbort);
      connectionAbort.abort();
      peer?.close();
      if (stream) stopStream(stream);
      if (sessionUrl)
        void deps
          .fetcher(sessionUrl, {
            method: "DELETE",
            credentials: this.configuration.useGatewayCookies
              ? "include"
              : "same-origin",
            keepalive: true,
          })
          .catch(() => undefined);
    };
    try {
      if (connectionAbort.signal.aborted) throw connectionAbort.signal.reason;
      stream = microphone
        ? await acquireMicrophone(deps, connectionAbort.signal)
        : deps.createStream();
      if (connectionAbort.signal.aborted) throw connectionAbort.signal.reason;
      peer = deps.createPeer(this.configuration.rtcConfiguration);
      const mediaStream = stream;
      peer.addEventListener("track", (event: RTCTrackEvent) => {
        if (closed) {
          event.track.stop();
          return;
        }
        if (
          !mediaStream.getTracks().some((track) => track.id === event.track.id)
        )
          mediaStream.addTrack(event.track);
      });
      peer.addEventListener("connectionstatechange", () => {
        if (closed || !peer) return;
        if (peer.connectionState === "disconnected") onPhase("reconnecting");
        else if (peer.connectionState === "connected") onPhase("live");
        else if (
          peer.connectionState === "failed" ||
          peer.connectionState === "closed"
        ) {
          onPhase("error");
          close();
        }
      });
      if (microphone) {
        for (const track of stream.getAudioTracks()) {
          track.addEventListener("ended", () => {
            if (!closed) {
              onPhase("error");
              close();
            }
          });
          peer.addTransceiver(track, {
            direction: "sendonly",
            streams: [stream],
          });
        }
      } else {
        peer.addTransceiver("video", { direction: "recvonly" });
        peer.addTransceiver("audio", { direction: "recvonly" });
      }
      await peer.setLocalDescription(await peer.createOffer());
      await waitForPeer(
        peer,
        "icegatheringstatechange",
        () => peer?.iceGatheringState === "complete",
        connectionAbort.signal,
      );
      const offer = peer.localDescription?.sdp;
      if (!offer)
        throw new Error("The browser could not prepare a media connection.");
      const response = await deps.fetcher(endpoint, {
        method: "POST",
        headers: {
          "Content-Type": "application/sdp",
          Accept: "application/sdp",
        },
        body: offer,
        credentials: this.configuration.useGatewayCookies
          ? "include"
          : "same-origin",
        signal: connectionAbort.signal,
      });
      if (!response.ok)
        throw new Error(
          response.status === 401 || response.status === 403
            ? "The media gateway did not authorize this ambulance session."
            : `The media gateway returned ${response.status}. Try again.`,
        );
      const location = response.headers.get("Location");
      if (!location)
        throw new Error("The media gateway did not return a session URL.");
      const resource = new URL(location, endpoint);
      if (
        resource.origin !== new URL(endpoint).origin ||
        resource.username ||
        resource.password
      )
        throw new Error("The media gateway returned an invalid session URL.");
      sessionUrl = resource.href;
      const answer = await response.text();
      if (!answer.trim().startsWith("v=0"))
        throw new Error(
          "The media gateway returned an invalid session description.",
        );
      await peer.setRemoteDescription({ type: "answer", sdp: answer });
      await waitForPeer(
        peer,
        "connectionstatechange",
        () => peer?.connectionState === "connected",
        connectionAbort.signal,
      );
      clearTimeout(timeout);
      signal.removeEventListener("abort", forwardAbort);
      signal.addEventListener("abort", close, { once: true });
      return {
        stream,
        close: () => {
          signal.removeEventListener("abort", close);
          close();
        },
      };
    } catch (error) {
      const failure = connectionAbort.signal.aborted
        ? connectionAbort.signal.reason
        : error;
      close();
      throw mediaError(failure);
    }
  }
}
