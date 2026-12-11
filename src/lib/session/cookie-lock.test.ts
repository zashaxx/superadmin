import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { afterEach, expect, it, vi } from "vitest";
import { cookieLockOrigin, withCookieLock } from "./cookie-lock";
import { deferred } from "./deferred.test-helper";
import { listenForSessionSignals } from "./session-signals";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("coordinates hospital and platform tabs on their host-only cookie origin", () => {
  expect(cookieLockOrigin(new URL("https://city-care.resqnepal.com"))).toBe(
    "https://admin.resqnepal.com",
  );
  expect(
    cookieLockOrigin(new URL("http://city-care.resq.localhost:5174")),
  ).toBe("http://admin.resq.localhost:5175");
  expect(cookieLockOrigin(new URL("http://127.0.0.1:5174"))).toBe(
    "http://127.0.0.1:5174",
  );
});

it("the shipped broker admits only its sibling parent and only forwards the two-field signal", async () => {
  const html = await readFile(
    `${import.meta.dirname}/cookie-lock.html`,
    "utf8",
  );
  const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1];
  if (!script) throw new Error("Missing broker script");
  const frame = new EventTarget(),
    parent = {},
    publish = vi.fn(),
    persist = vi.fn();
  class Bus extends EventTarget {
    postMessage = publish;
  }
  const port = {
    onmessage: undefined as ((event: { data: unknown }) => void) | undefined,
    postMessage: vi.fn(),
  };
  runInNewContext(script, {
    window: frame,
    parent,
    URL,
    location: new URL("https://admin.resqnepal.com"),
    BroadcastChannel: Bus,
    localStorage: { setItem: persist },
  });
  const connect = (origin: string, source: object) =>
    frame.dispatchEvent(
      Object.assign(new Event("message"), {
        origin,
        source,
        data: "resq-console-session-v1",
        ports: [port],
      }),
    );
  connect("https://city-care.resqnepal.com.other.test", parent);
  connect("https://city-care.resqnepal.com", {});
  connect("http://city-care.resqnepal.com", parent);
  expect(port.onmessage).toBeUndefined();
  connect("https://city-care.resqnepal.com", parent);
  const signal = { type: "invalidate", id: crypto.randomUUID() };
  port.onmessage?.({ data: { ...signal, accessToken: "forbidden" } });
  port.onmessage?.({ data: signal });
  expect(publish.mock.calls).toEqual([[signal]]);
  expect(persist.mock.calls).toEqual([
    ["resq-console-session-v1", JSON.stringify(signal)],
  ]);
});

it("ships identical session broker assets in the standalone application and embedded hospital tab", async () => {
  const [application, hospital] = await Promise.all([
    readFile(`${import.meta.dirname}/cookie-lock.html`, "utf8"),
    readFile(
      `${import.meta.dirname}/../../../public/session-coordination.html`,
      "utf8",
    ),
  ]);
  expect(hospital).toBe(application);
});

it("fails closed when origin-scoped Web Locks are unavailable", async () => {
  vi.stubGlobal("window", {
    navigator: {},
    location: new URL("https://admin.resqnepal.com"),
  });
  const work = vi.fn(async () => true);
  await expect(withCookieLock(work)).rejects.toMatchObject({
    code: "CLIENT.COOKIE_LOCK_UNAVAILABLE",
  });
  expect(work).not.toHaveBeenCalled();
});

function hospitalFrame() {
  const localRequest = vi.fn();
  vi.stubGlobal(
    "window",
    Object.assign(new EventTarget(), {
      navigator: { locks: { request: localRequest } },
      location: new URL("https://city-care.resqnepal.com"),
    }),
  );
  const frame = {
    src: "",
    remove: vi.fn(),
    onload: () => {},
    onerror: () => {},
    contentWindow: {
      postMessage:
        vi.fn<
          (message: unknown, origin: string, ports: MessagePort[]) => void
        >(),
    },
  };
  vi.stubGlobal("document", {
    createElement: () => frame,
    body: { append: () => frame.onload() },
  });
  return { frame, localRequest };
}

it("does not fall back to a tenant-origin lock when the shared origin is blocked", async () => {
  vi.useFakeTimers();
  const { frame, localRequest } = hospitalFrame();
  const work = vi.fn(async () => true);
  const failure = expect(withCookieLock(work)).rejects.toMatchObject({
    code: "CLIENT.COOKIE_LOCK_UNAVAILABLE",
  });
  await vi.runAllTimersAsync();
  await failure;
  expect(work).not.toHaveBeenCalled();
  expect(localRequest).not.toHaveBeenCalled();
  expect(frame.remove).toHaveBeenCalledOnce();
});

it("uses a private port, a pinned origin, and keeps the shared frame until the cookie operation settles", async () => {
  const { frame, localRequest } = hospitalFrame(),
    started = deferred<void>(),
    complete = deferred<boolean>();
  frame.contentWindow.postMessage.mockImplementation(
    (message, origin, [port]) => {
      expect(message).toBe("resq-console-cookie-v1");
      expect(origin).toBe("https://admin.resqnepal.com");
      port?.postMessage("acquired");
    },
  );
  const work = withCookieLock(() => {
    started.resolve();
    return complete.promise;
  });
  await started.promise;
  expect(new URL(frame.src).origin).toBe("https://admin.resqnepal.com");
  expect(frame.remove).not.toHaveBeenCalled();
  complete.resolve(true);
  await expect(work).resolves.toBe(true);
  expect(frame.remove).toHaveBeenCalledOnce();
  expect(localRequest).not.toHaveBeenCalled();
});

it("relays sign-out and invalidation between sibling origins without forwarding session data", async () => {
  const { frame } = hospitalFrame();
  const ready = deferred<MessagePort>(),
    inbound = deferred<string>();
  frame.contentWindow.postMessage.mockImplementation(
    (topic, origin, [port]) => {
      expect(topic).toBe("resq-console-session-v1");
      expect(origin).toBe("https://admin.resqnepal.com");
      if (port) ready.resolve(port);
    },
  );
  const receive = vi.fn((type: string) => inbound.resolve(type));
  const publish = listenForSessionSignals(receive, vi.fn());
  expect(frame.contentWindow.postMessage).toHaveBeenCalledOnce();
  const peer = await ready.promise,
    outbound = deferred<unknown>();
  peer.onmessage = ({ data }: MessageEvent<unknown>) => outbound.resolve(data);
  publish("invalidate");
  await expect(outbound.promise).resolves.toEqual({
    type: "invalidate",
    id: expect.any(String),
  });
  peer.postMessage({
    type: "invalidate",
    id: crypto.randomUUID(),
    accessToken: "forbidden",
  });
  peer.postMessage({ type: "signout", id: crypto.randomUUID() });
  await expect(inbound.promise).resolves.toBe("signout");
  expect(receive).toHaveBeenCalledTimes(1);
  peer.close();
});
