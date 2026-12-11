import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BrowserSession } from "./browser-session";
import { cookieLockOrigin } from "./cookie-lock";
import { deferred } from "./deferred.test-helper";

const userId = "00000000-0000-4000-8000-000000000001";
const sessionId = "00000000-0000-4000-8000-000000000002";
function tokens(accessToken: string, ttl = 600_000) {
  return {
    userId,
    sessionId,
    accessToken,
    accessTokenExpiresAt: new Date(Date.now() + ttl).toISOString(),
    assurance: "AAL1" as const,
  };
}
const ok = (data: unknown) =>
  Response.json({ data, meta: { requestId: "request" } });
const rejected = () =>
  Response.json(
    {
      error: {
        code: "AUTH.REFRESH_TOKEN_INVALID",
        message: "Sign in.",
        retryable: false,
      },
      meta: { requestId: "r" },
    },
    { status: 401 },
  );

class TestChannel extends EventTarget {
  static messages: unknown[] = [];
  static channels: TestChannel[] = [];
  constructor() {
    super();
    TestChannel.channels.push(this);
  }
  postMessage(data: unknown) {
    TestChannel.messages.push(data);
    for (const channel of TestChannel.channels)
      if (channel !== this)
        channel.dispatchEvent(new MessageEvent("message", { data }));
  }
}

function page() {
  const doc = Object.assign(new EventTarget(), { visibilityState: "visible" });
  let tail = Promise.resolve();
  const locks = {
    request: vi.fn(<T>(_name: string, work: () => Promise<T>) => {
      const result = tail.then(work);
      tail = result.then(
        () => {},
        () => {},
      );
      return result;
    }),
  };
  const win = Object.assign(new EventTarget(), {
    document: doc,
    location: new URL("http://admin.resq.localhost:5175"),
    navigator: { locks },
    BroadcastChannel: TestChannel,
    localStorage: { setItem: vi.fn() },
  });
  vi.stubGlobal("window", win);
  return win;
}

describe("browser session lifecycle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T10:00:00Z"));
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://api.resq.localhost:8080");
    TestChannel.channels = [];
    TestChannel.messages = [];
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("cannot install a token or refresh during Next server rendering", async () => {
    const session = new BrowserSession();
    expect(session.getSnapshot()).toBeNull();
    expect(() => session.accept(tokens("token"))).toThrow();
    await expect(session.refresh()).rejects.toThrow();
    expect(session.getSnapshot()).toBeNull();
  });
  it("only publishes an immutable five-field snapshot, and unsubscribes", () => {
    const win = page(),
      session = new BrowserSession(),
      listener = vi.fn();
    const off = session.subscribe(listener);
    const input = {
      ...tokens("private-token"),
      sharedSecret: "private-TOTP",
      refreshToken: "private-refresh",
    };
    session.accept(input);
    expect(session.getSnapshot()).toEqual(tokens("private-token"));
    expect(Object.isFrozen(session.getSnapshot())).toBe(true);
    expect(listener).toHaveBeenCalledOnce();
    off();
    session.accept(tokens("replacement"));
    expect(listener).toHaveBeenCalledOnce();
    expect(
      JSON.stringify([
        TestChannel.messages,
        win.localStorage.setItem.mock.calls,
      ]),
    ).not.toContain("private");
    expect(() => session.accept(tokens("old", -1))).toThrow();
  });
  it("uses a bodyless cookie-only refresh; same-tab waiters share one rotation", async () => {
    page();
    const session = new BrowserSession();
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(ok(tokens("new")));
    vi.stubGlobal("fetch", fetcher);
    const [a, b] = await Promise.all([session.refresh(), session.refresh()]);
    expect(a).toBe(b);
    expect(session.getSnapshot()).toBe(a);
    expect(fetcher).toHaveBeenCalledTimes(1);
    const [url, init] = fetcher.mock.calls[0] ?? [];
    expect(url).toBe(
      "http://api.resq.localhost:8080/api/v1/auth/tokens/refresh",
    );
    expect(init).toMatchObject({ method: "POST", credentials: "include" });
    expect(init?.body).toBeUndefined();
    expect(new Headers(init?.headers).has("Authorization")).toBe(false);
  });
  it("serializes cookie use between tabs, obtaining a distinct bearer for each without messaging it", async () => {
    const win = page(),
      a = new BrowserSession(),
      b = new BrowserSession();
    let busy = false,
      generation = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        expect(busy).toBe(false);
        busy = true;
        await Promise.resolve();
        busy = false;
        return ok(tokens(`private-${++generation}`));
      }),
    );
    const results = await Promise.all([a.refresh(), b.refresh()]);
    expect(results.map((s) => s.accessToken)).toEqual([
      "private-1",
      "private-2",
    ]);
    expect(win.navigator.locks.request).toHaveBeenCalledTimes(2);
    expect(JSON.stringify(TestChannel.messages)).not.toContain("private");
  });
  it("does not broadcast a fresh boot rejection, but clears and signs out an established session on refresh failure", async () => {
    page();
    const session = new BrowserSession(),
      lost = vi.fn(),
      clear = vi.fn();
    session.onSignedOut(lost);
    session.onInvalidation(clear);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => rejected()),
    );
    await expect(session.refresh()).rejects.toMatchObject({ status: 401 });
    expect(lost).not.toHaveBeenCalled();
    expect(TestChannel.messages).toEqual([]);
    session.accept(tokens("private"));
    await expect(session.refresh()).rejects.toMatchObject({ status: 401 });
    expect(lost).toHaveBeenCalledWith("session-lost");
    expect(clear).toHaveBeenCalled();
    expect(session.getSnapshot()).toBeNull();
    expect(TestChannel.messages).toHaveLength(1);
  });
  it("drops an in-flight refresh at context switch without signing out the current account", async () => {
    page();
    const session = new BrowserSession(),
      lost = vi.fn();
    session.onSignedOut(lost);
    session.accept(tokens("old"));
    const pending = deferred<Response>(),
      started = deferred<void>();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        started.resolve();
        return pending.promise;
      }),
    );
    const rotation = session.refresh();
    await started.promise;
    session.invalidateContext();
    pending.resolve(ok(tokens("late")));
    await expect(rotation).rejects.toMatchObject({
      code: "CLIENT.CONTEXT_CHANGED",
    });
    expect(session.getSnapshot()?.accessToken).toBe("old");
    expect(lost).not.toHaveBeenCalled();
  });
  it("a late 401 cannot clear a newer login or a newer same-session step-up", async () => {
    page();
    const session = new BrowserSession();
    session.accept(tokens("old"));
    const pending = deferred<Response>(),
      started = deferred<void>();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        started.resolve();
        return pending.promise;
      }),
    );
    const rotation = session.refresh();
    await started.promise;
    session.accept({ ...tokens("fresh-step-up"), assurance: "AAL2" });
    pending.resolve(rejected());
    await expect(rotation).resolves.toMatchObject({
      accessToken: "fresh-step-up",
    });
    expect(session.getSnapshot()?.assurance).toBe("AAL2");
  });
  it("does not adopt another account if the shared API cookie was replaced", async () => {
    page();
    const session = new BrowserSession();
    session.accept(tokens("old"));
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        ok({ ...tokens("other"), sessionId: crypto.randomUUID() }),
      ),
    );
    await expect(session.refresh()).rejects.toMatchObject({
      code: "AUTH.SESSION_CHANGED",
    });
    expect(session.getSnapshot()).toBeNull();
  });
  it("revokes once behind a rotation; logout clears memory immediately, even if revocation fails", async () => {
    page();
    const session = new BrowserSession();
    session.accept(tokens("existing"));
    const pending = deferred<Response>(),
      started = deferred<void>();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(() => {
        started.resolve();
        return pending.promise;
      })
      .mockResolvedValueOnce(new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetcher);
    const rotation = session.refresh();
    await started.promise;
    const logout = session.logout(),
      duplicate = session.logout();
    expect(session.getSnapshot()).toBeNull();
    pending.resolve(ok(tokens("rotated")));
    await expect(rotation).rejects.toMatchObject({
      code: "CLIENT.CONTEXT_CHANGED",
    });
    await expect(logout).rejects.toMatchObject({ status: 503 });
    await expect(duplicate).rejects.toMatchObject({ status: 503 });
    expect(fetcher).toHaveBeenCalledTimes(2);
    const [url, init] = fetcher.mock.calls[1] ?? [];
    expect(url).toMatch(/\/auth\/sessions\/current$/);
    expect(init?.method).toBe("DELETE");
    expect(new Headers(init?.headers).get("Authorization")).toBe(
      "Bearer rotated",
    );
    await expect(session.refresh()).rejects.toMatchObject({ status: 401 });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("propagates context change and logout once without secrets, selectors or a second DELETE", async () => {
    const win = page(),
      a = new BrowserSession(),
      b = new BrowserSession(),
      clear = vi.fn(),
      lost = vi.fn();
    a.accept(tokens("private-a"));
    b.accept(tokens("private-b"));
    b.onInvalidation(clear);
    b.onSignedOut(lost);
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetcher);
    a.invalidateContext();
    expect(clear).toHaveBeenCalledOnce();
    expect(b.getSnapshot()?.accessToken).toBe("private-b");
    await a.logout();
    expect(b.getSnapshot()).toBeNull();
    expect(lost).toHaveBeenCalledWith("remote");
    expect(fetcher).toHaveBeenCalledTimes(1);
    for (const value of ["private", userId, sessionId])
      expect(
        JSON.stringify([
          TestChannel.messages,
          win.localStorage.setItem.mock.calls,
        ]),
      ).not.toContain(value);
  });
  it("rotates before expiry with jitter, pauses while hidden and revalidates on return from sleep", async () => {
    const win = page(),
      session = new BrowserSession();
    vi.spyOn(Math, "random").mockReturnValue(0.5);
    const fetcher = vi.fn(async () => ok(tokens("rotated", 120_000)));
    vi.stubGlobal("fetch", fetcher);
    session.accept(tokens("initial", 120_000));
    await vi.advanceTimersByTimeAsync(59_000);
    expect(fetcher).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(59_000);
    expect(fetcher).toHaveBeenCalledOnce();
    win.document.visibilityState = "hidden";
    win.document.dispatchEvent(new Event("visibilitychange"));
    await vi.advanceTimersByTimeAsync(250_000);
    expect(fetcher).toHaveBeenCalledOnce();
    win.document.visibilityState = "visible";
    win.document.dispatchEvent(new Event("visibilitychange"));
    win.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("revalidates a long-unfocused but unexpired session and on a storage clear", async () => {
    const win = page(),
      session = new BrowserSession();
    session.accept(tokens("initial"));
    const fetcher = vi.fn(async () => ok(tokens("new")));
    vi.stubGlobal("fetch", fetcher);
    await vi.advanceTimersByTimeAsync(121_000);
    win.dispatchEvent(new Event("focus"));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledOnce();
    win.dispatchEvent(Object.assign(new Event("storage"), { key: null }));
    await vi.advanceTimersByTimeAsync(0);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("uses one site-wide lock origin for API-cookie siblings", () => {
    for (const label of ["admin", "city-care", "mountain"]) {
      expect(
        cookieLockOrigin(new URL(`http://${label}.resq.localhost:5174`)),
      ).toBe("http://admin.resq.localhost:5175");
      expect(cookieLockOrigin(new URL(`https://${label}.resqnepal.com`))).toBe(
        "https://admin.resqnepal.com",
      );
    }
  });

  it("a pending sign-out cannot swallow a later account's sign-out", async () => {
    page();
    const session = new BrowserSession();
    session.accept(tokens("first"));
    const first = deferred<Response>(),
      sent = deferred<void>();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(() => {
        sent.resolve();
        return first.promise;
      })
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetcher);
    const a = session.logout();
    await sent.promise;
    session.accept({ ...tokens("second"), sessionId: crypto.randomUUID() });
    const b = session.logout();
    expect(session.getSnapshot()).toBeNull();
    first.resolve(new Response(null, { status: 204 }));
    await Promise.all([a, b]);
    expect(
      fetcher.mock.calls.map(([, init]) =>
        new Headers(init?.headers).get("Authorization"),
      ),
    ).toEqual(["Bearer first", "Bearer second"]);
  });
  it("only reports a completed step-up when a fresh AAL2 bearer was actually installed", async () => {
    page();
    const session = new BrowserSession();
    session.accept({ ...tokens("old"), assurance: "AAL2" });
    session.onStepUp(async () => true);
    await expect(session.requestStepUp()).resolves.toBe(false);
  });

  it("consumes storage-only peer signals and ignores duplicate, malformed and unrelated messages", async () => {
    const win = page(),
      session = new BrowserSession(),
      clear = vi.fn();
    Reflect.deleteProperty(win, "BroadcastChannel");
    session.accept(tokens("old"));
    session.onInvalidation(clear);
    session.invalidateContext();
    const [topic, message] = win.localStorage.setItem.mock.lastCall ?? [];
    expect(typeof topic).toBe("string");
    for (const [key, newValue] of [
      [topic, "{"],
      ["another", message],
      [topic, JSON.stringify({ type: "signout", token: "untrusted" })],
      [topic, message],
      [topic, message],
    ])
      win.dispatchEvent(Object.assign(new Event("storage"), { key, newValue }));
    expect(clear).toHaveBeenCalledTimes(2);
    expect(session.getSnapshot()).not.toBeNull();
  });
});
