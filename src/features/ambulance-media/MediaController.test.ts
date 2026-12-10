import { describe, expect, it, vi } from "vitest";
import type { AmbulanceMediaPort, MediaSession } from "./domain";
import { MediaController } from "./MediaController";

const scope = {
  tenantId: "tenant",
  facilityId: "facility",
  ambulanceId: "ambulance",
  tripId: "trip",
};
const session = (name: string): MediaSession<string> => ({
  stream: name,
  close: vi.fn(),
});
const deferred = <T>() => {
  let resolve: ((value: T) => void) | undefined;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve: (value: T) => resolve?.(value) };
};

function port(
  overrides: Partial<AmbulanceMediaPort<string>> = {},
): AmbulanceMediaPort<string> {
  return {
    cameraAvailable: () => true,
    talkAvailable: () => true,
    openCamera: async (_scope, camera) => session(camera),
    openTalk: async () => session("microphone"),
    ...overrides,
  };
}

describe("ambulance media session lifecycle", () => {
  it("connects front/back/talk independently and closes only the chosen channel", async () => {
    const front = session("front");
    const back = session("back");
    const talk = session("talk");
    const controller = new MediaController(
      port({
        openCamera: async (_scope, camera) =>
          camera === "front" ? front : back,
        openTalk: async () => talk,
      }),
      scope,
    );
    await Promise.all([
      controller.connect("front"),
      controller.connect("back"),
      controller.connect("talk"),
    ]);
    controller.disconnect("front");
    expect(front.close).toHaveBeenCalledOnce();
    expect(back.close).not.toHaveBeenCalled();
    expect(controller.getSnapshot().talk.stream).toBe("talk");
    controller.dispose();
    expect(back.close).toHaveBeenCalledOnce();
    expect(talk.close).toHaveBeenCalledOnce();
    expect(controller.getSnapshot().talk.stream).toBeUndefined();
  });

  it("closes a late session after cancellation instead of showing it as live", async () => {
    const pending = deferred<MediaSession<string>>();
    const late = session("late-camera");
    const controller = new MediaController(
      port({ openCamera: () => pending.promise }),
      scope,
    );
    const connecting = controller.connect("front");
    controller.disconnect("front");
    pending.resolve(late);
    await connecting;
    expect(late.close).toHaveBeenCalledOnce();
    expect(controller.getSnapshot().cameras.front).toEqual({ phase: "idle" });
  });

  it("prevents disposed requests from restoring cameras or transmitting audio", async () => {
    const pending = deferred<MediaSession<string>>();
    const late = session("late-microphone");
    const controller = new MediaController(
      port({ openTalk: () => pending.promise }),
      scope,
    );
    const connecting = controller.connect("talk");
    controller.dispose();
    pending.resolve(late);
    await connecting;
    expect(late.close).toHaveBeenCalledOnce();
    expect(controller.getSnapshot().talk).toEqual({ phase: "idle" });
  });

  it("never opens an unavailable microphone and retains a recoverable gateway error", async () => {
    const openTalk = vi.fn(async () => session("talk"));
    const controller = new MediaController(
      port({
        talkAvailable: () => false,
        openTalk,
        openCamera: async () => {
          throw new Error("Gateway denied this ambulance");
        },
      }),
      scope,
    );
    await controller.connect("talk");
    await controller.connect("front");
    expect(openTalk).not.toHaveBeenCalled();
    expect(controller.getSnapshot().talk.phase).toBe("unconfigured");
    expect(controller.getSnapshot().cameras.front).toEqual({
      phase: "error",
      error: "Gateway denied this ambulance",
    });
  });
});
