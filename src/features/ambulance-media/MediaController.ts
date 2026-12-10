import type {
  AmbulanceMediaPort,
  AmbulanceMediaScope,
  CameraPosition,
  MediaChannelState,
  MediaPhase,
  MediaSession,
  MediaState,
} from "./domain";

type Channel = CameraPosition | "talk";
/** Owns independent sessions; stale connection promises cannot revive a disconnected scope. */
export class MediaController<TStream> {
  private state: MediaState<TStream>;
  private listeners = new Set<() => void>();
  private sessions = new Map<Channel, MediaSession<TStream>>();
  private requests = new Map<Channel, AbortController>();
  private disposed = false;

  constructor(
    private port: AmbulanceMediaPort<TStream>,
    private scope: AmbulanceMediaScope,
  ) {
    this.state = this.initialState();
  }
  private initialState(): MediaState<TStream> {
    return {
      cameras: {
        front: {
          phase: this.port.cameraAvailable("front", this.scope)
            ? "idle"
            : "unconfigured",
        },
        back: {
          phase: this.port.cameraAvailable("back", this.scope)
            ? "idle"
            : "unconfigured",
        },
      },
      talk: {
        phase: this.port.talkAvailable(this.scope) ? "idle" : "unconfigured",
      },
    };
  }
  activate() {
    this.disposed = false;
  }
  getSnapshot = () => this.state;
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  private publish(channel: Channel, value: MediaChannelState<TStream>) {
    if (this.disposed) return;
    this.state =
      channel === "talk"
        ? { ...this.state, talk: value }
        : {
            ...this.state,
            cameras: { ...this.state.cameras, [channel]: value },
          };
    for (const listener of this.listeners) listener();
  }
  private available(channel: Channel) {
    return channel === "talk"
      ? this.port.talkAvailable(this.scope)
      : this.port.cameraAvailable(channel, this.scope);
  }
  disconnect(channel: Channel) {
    this.requests.get(channel)?.abort();
    this.requests.delete(channel);
    this.sessions.get(channel)?.close();
    this.sessions.delete(channel);
    this.publish(channel, {
      phase: this.available(channel) ? "idle" : "unconfigured",
    });
  }
  async connect(channel: Channel): Promise<void> {
    if (this.disposed || !this.available(channel)) return;
    this.disconnect(channel);
    const request = new AbortController();
    this.requests.set(channel, request);
    this.publish(channel, { phase: "connecting" });
    const onPhase = (phase: MediaPhase) => {
      if (this.requests.get(channel) !== request || request.signal.aborted)
        return;
      const stream = this.sessions.get(channel)?.stream;
      this.publish(channel, {
        phase,
        ...(stream !== undefined && { stream }),
        ...(phase === "error"
          ? { error: "The media connection was lost. Reconnect to try again." }
          : {}),
      });
    };
    try {
      const session = await (channel === "talk"
        ? this.port.openTalk(this.scope, request.signal, onPhase)
        : this.port.openCamera(this.scope, channel, request.signal, onPhase));
      if (
        this.disposed ||
        request.signal.aborted ||
        this.requests.get(channel) !== request
      ) {
        session.close();
        return;
      }
      this.sessions.set(channel, session);
      this.publish(channel, { phase: "live", stream: session.stream });
    } catch (error) {
      if (
        request.signal.aborted ||
        this.disposed ||
        this.requests.get(channel) !== request
      )
        return;
      this.publish(channel, {
        phase: "error",
        error:
          error instanceof Error
            ? error.message
            : "Unable to connect. Try again.",
      });
    }
  }
  dispose() {
    this.disposed = true;
    for (const request of this.requests.values()) request.abort();
    for (const session of this.sessions.values()) session.close();
    this.requests.clear();
    this.sessions.clear();
    this.state = this.initialState();
    this.listeners.clear();
  }
}
