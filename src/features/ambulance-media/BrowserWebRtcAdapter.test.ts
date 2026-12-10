import { describe, expect, it, vi } from "vitest";
import {
  type BrowserMediaDependencies,
  BrowserWebRtcAdapter,
} from "./BrowserWebRtcAdapter";

const scope = {
  tenantId: "tenant",
  facilityId: "facility",
  ambulanceId: "ambulance",
  tripId: "trip",
};
const configuration = {
  frontWhepUrl: "https://gateway.example/{tripId}/front",
  backWhepUrl: "https://gateway.example/{tripId}/back",
  talkWhipUrl: "https://gateway.example/{tripId}/talk",
};

class FakeTrack extends EventTarget {
  stop = vi.fn();
  constructor(
    public id: string,
    public kind: "audio" | "video",
  ) {
    super();
  }
  asTrack() {
    return this as unknown as MediaStreamTrack;
  }
}
class FakeStream {
  constructor(private tracks: MediaStreamTrack[] = []) {}
  getTracks() {
    return [...this.tracks];
  }
  getAudioTracks() {
    return this.tracks.filter((track) => track.kind === "audio");
  }
  addTrack(track: MediaStreamTrack) {
    this.tracks.push(track);
  }
  asStream() {
    return this as unknown as MediaStream;
  }
}
class FakePeer extends EventTarget {
  iceGatheringState: RTCIceGatheringState = "new";
  connectionState: RTCPeerConnectionState = "new";
  localDescription: RTCSessionDescriptionInit | undefined;
  addTransceiver = vi.fn();
  addTrack = vi.fn();
  close = vi.fn(() => {
    this.connectionState = "closed";
    this.dispatchEvent(new Event("connectionstatechange"));
  });
  async createOffer() {
    return { type: "offer" as const, sdp: "v=0\r\n" };
  }
  async setLocalDescription(description: RTCSessionDescriptionInit) {
    this.localDescription = description;
    this.iceGatheringState = "complete";
    this.dispatchEvent(new Event("icegatheringstatechange"));
  }
  async setRemoteDescription() {
    this.connectionState = "connected";
    this.dispatchEvent(new Event("connectionstatechange"));
  }
  emitTrack(track: MediaStreamTrack) {
    this.dispatchEvent(Object.assign(new Event("track"), { track }));
  }
}

function setup(overrides: Partial<BrowserMediaDependencies> = {}) {
  const peer = new FakePeer();
  const microphone = new FakeTrack("microphone", "audio");
  const captured = new FakeStream([microphone.asTrack()]);
  const received = new FakeStream();
  const fetcher = vi.fn(
    async () =>
      new Response("v=0\r\n", {
        status: 201,
        headers: {
          "Content-Type": "application/sdp",
          Location: "/sessions/session-1",
        },
      }),
  );
  const getMicrophone = vi.fn(async () => captured.asStream());
  const dependencies: BrowserMediaDependencies = {
    fetcher: fetcher as typeof fetch,
    createPeer: () => peer as unknown as RTCPeerConnection,
    createStream: () => received.asStream(),
    getMicrophone,
    timeoutMs: 1000,
    ...overrides,
  };
  return {
    peer,
    microphone,
    captured,
    received,
    fetcher,
    getMicrophone,
    dependencies,
  };
}

describe("standard browser ambulance media gateway", () => {
  it("receives the selected camera without requesting a microphone or forwarding hospital credentials", async () => {
    const fixture = setup();
    const adapter = new BrowserWebRtcAdapter(
      configuration,
      fixture.dependencies,
    );
    const session = await adapter.openCamera(
      scope,
      "back",
      new AbortController().signal,
      vi.fn(),
    );
    const request = fixture.fetcher.mock.calls[0] as unknown as [
      string,
      RequestInit,
    ];
    expect(request[0]).toBe("https://gateway.example/trip/back");
    expect(request[1]).toMatchObject({
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/sdp", Accept: "application/sdp" },
    });
    expect(request[1].headers).not.toHaveProperty("Authorization");
    expect(fixture.getMicrophone).not.toHaveBeenCalled();
    expect(fixture.peer.addTransceiver).toHaveBeenCalledWith("video", {
      direction: "recvonly",
    });
    const video = new FakeTrack("remote-video", "video");
    fixture.peer.emitTrack(video.asTrack());
    session.close();
    expect(video.stop).toHaveBeenCalledOnce();
    expect(fixture.peer.close).toHaveBeenCalledOnce();
    expect(fixture.fetcher).toHaveBeenCalledWith(
      "https://gateway.example/sessions/session-1",
      expect.objectContaining({ method: "DELETE", keepalive: true }),
    );
    session.close();
    expect(fixture.peer.close).toHaveBeenCalledOnce();
  });

  it("stops microphone tracks and the gateway resource when staff ends transmission", async () => {
    const fixture = setup();
    const adapter = new BrowserWebRtcAdapter(
      configuration,
      fixture.dependencies,
    );
    const session = await adapter.openTalk(
      scope,
      new AbortController().signal,
      vi.fn(),
    );
    expect(fixture.getMicrophone).toHaveBeenCalledOnce();
    expect(fixture.peer.addTransceiver).toHaveBeenCalledWith(
      fixture.microphone.asTrack(),
      { direction: "sendonly", streams: [fixture.captured.asStream()] },
    );
    session.close();
    expect(fixture.microphone.stop).toHaveBeenCalledOnce();
    expect(fixture.fetcher).toHaveBeenLastCalledWith(
      "https://gateway.example/sessions/session-1",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("releases a microphone that resolves after staff cancels the permission prompt", async () => {
    let provideMicrophone: ((stream: MediaStream) => void) | undefined;
    const waiting = new Promise<MediaStream>((resolve) => {
      provideMicrophone = resolve;
    });
    const fixture = setup({ getMicrophone: () => waiting });
    const adapter = new BrowserWebRtcAdapter(
      configuration,
      fixture.dependencies,
    );
    const cancellation = new AbortController();
    const connection = adapter.openTalk(scope, cancellation.signal, vi.fn());
    cancellation.abort();
    await expect(connection).rejects.toMatchObject({ name: "AbortError" });
    provideMicrophone?.(fixture.captured.asStream());
    await Promise.resolve();
    expect(fixture.microphone.stop).toHaveBeenCalledOnce();
    expect(fixture.fetcher).not.toHaveBeenCalled();
  });

  it("reports denied microphone permission without contacting the gateway", async () => {
    const fixture = setup({
      getMicrophone: async () => {
        throw new DOMException("Denied", "NotAllowedError");
      },
    });
    const adapter = new BrowserWebRtcAdapter(
      configuration,
      fixture.dependencies,
    );
    await expect(
      adapter.openTalk(scope, new AbortController().signal, vi.fn()),
    ).rejects.toThrow("Microphone access was denied");
    expect(fixture.fetcher).not.toHaveBeenCalled();
  });

  it("never requests a microphone for an already canceled or unconfigured connection", async () => {
    const fixture = setup();
    const adapter = new BrowserWebRtcAdapter(
      configuration,
      fixture.dependencies,
    );
    const cancellation = new AbortController();
    cancellation.abort();
    await expect(
      adapter.openTalk(scope, cancellation.signal, vi.fn()),
    ).rejects.toMatchObject({ name: "AbortError" });
    await expect(
      new BrowserWebRtcAdapter({}, fixture.dependencies).openTalk(
        scope,
        new AbortController().signal,
        vi.fn(),
      ),
    ).rejects.toThrow("not configured");
    expect(fixture.getMicrophone).not.toHaveBeenCalled();
  });

  it("cleans capture after a rejected gateway or invalid session response", async () => {
    for (const response of [
      new Response("Denied", { status: 403 }),
      new Response("v=0\r\n", { status: 201 }),
      new Response("v=0\r\n", {
        status: 201,
        headers: { Location: "https://untrusted.example/session" },
      }),
    ]) {
      const fixture = setup({
        fetcher: vi.fn(async () => response) as typeof fetch,
      });
      const adapter = new BrowserWebRtcAdapter(
        configuration,
        fixture.dependencies,
      );
      await expect(
        adapter.openTalk(scope, new AbortController().signal, vi.fn()),
      ).rejects.toThrow();
      expect(fixture.microphone.stop).toHaveBeenCalledOnce();
      expect(fixture.peer.close).toHaveBeenCalledOnce();
    }
  });

  it("stops transmitting when the microphone device ends unexpectedly", async () => {
    const fixture = setup();
    const onPhase = vi.fn();
    const adapter = new BrowserWebRtcAdapter(
      configuration,
      fixture.dependencies,
    );
    const session = await adapter.openTalk(
      scope,
      new AbortController().signal,
      onPhase,
    );
    fixture.microphone.dispatchEvent(new Event("ended"));
    expect(onPhase).toHaveBeenLastCalledWith("error");
    expect(fixture.microphone.stop).toHaveBeenCalledOnce();
    expect(fixture.peer.close).toHaveBeenCalledOnce();
    session.close();
  });
});
