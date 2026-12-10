import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { deferred } from "../session/deferred.test-helper";
import type { RequestScope } from "./console-client";

const tenant = {
  kind: "tenant",
  tenantId: "tenant-a",
  facilityId: "facility-b",
} as const;
const grant = { kind: "authority", grantId: "grant-c" } as const;
const self = { kind: "self" } as const,
  anonymous = { kind: "public" } as const;
const userId = "00000000-0000-4000-8000-000000000001",
  sessionId = "00000000-0000-4000-8000-000000000002";
const tokens = (accessToken: string) => ({
  userId,
  sessionId,
  accessToken,
  accessTokenExpiresAt: new Date(Date.now() + 600_000).toISOString(),
  assurance: "AAL1" as const,
});
const ok = (data: unknown) => Response.json({ data, meta: { requestId: "r" } });
const failure = (status: number, code: string) =>
  Response.json(
    {
      error: { code, message: "Server response", retryable: false },
      meta: { requestId: "r" },
    },
    { status },
  );
const expired = () => failure(401, "AUTH.ACCESS_TOKEN_EXPIRED"),
  stepUp = () => failure(403, "ACCESS.STEP_UP_REQUIRED");
function onSurface(scope: RequestScope) {
  window.location.hostname =
    scope.kind === "tenant"
      ? "city-care.resq.localhost"
      : "admin.resq.localhost";
}

describe("scoped console requests", () => {
  let api: typeof import("./console-client"),
    session: typeof import("../session/browser-session").browserSession;
  let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;
  beforeEach(async () => {
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://api.resq.localhost:8080");
    vi.stubGlobal(
      "window",
      Object.assign(new EventTarget(), {
        location: new URL("http://admin.resq.localhost:5174"),
        document: Object.assign(new EventTarget(), {
          visibilityState: "hidden",
        }),
        navigator: {
          locks: {
            request: <T>(_name: string, run: () => Promise<T>) => run(),
          },
        },
      }),
    );
    fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal("fetch", fetcher);
    api = await import("./console-client");
    ({ browserSession: session } = await import("../session/browser-session"));
    session.accept(tokens("original"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it.each<
    readonly [
      string,
      RequestScope,
      string | null,
      string | null,
      string | null,
      string | null,
    ]
  >([
    [
      "/tenant/bookings",
      tenant,
      "tenant-a",
      "facility-b",
      null,
      "Bearer original",
    ],
    [
      "/access/permissions",
      { ...tenant, facilityId: null },
      "tenant-a",
      null,
      null,
      "Bearer original",
    ],
    ["/authority/grants", grant, null, null, "grant-c", "Bearer original"],
    ["/api/v1/me", self, null, null, null, "Bearer original"],
    ["/me/access-contexts", self, null, null, null, "Bearer original"],
    ["/public/tenants/city-care", anonymous, null, null, null, null],
  ])(
    "binds exactly the selectors for %s",
    async (path, scope, tenantId, facilityId, grantId, authorization) => {
      onSurface(scope);
      fetcher.mockResolvedValueOnce(ok("result"));
      await expect(api.requestData(path, z.string(), { scope })).resolves.toBe(
        "result",
      );
      const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
      expect(
        [
          "X-Tenant-Id",
          "X-Facility-Id",
          "X-Authority-Grant-Id",
          "Authorization",
        ].map((k) => headers.get(k)),
      ).toEqual([tenantId, facilityId, grantId, authorization]);
      expect(headers.has("Idempotency-Key")).toBe(false);
      expect(headers.has("Content-Type")).toBe(false);
    },
  );
  it.each<readonly [string, RequestScope]>([
    ["/me", tenant],
    ["/me/access-contexts", grant],
    ["/access/permissions", self],
    ["/access/permissions", grant],
    ["/tenant/drivers", grant],
    ["/authority/users", tenant],
    ["/authority/grants", anonymous],
    ["/public/tenants/city-care", self],
    ["/auth/password-sessions", self],
    ["/auth/mfa-challenges", anonymous],
    ["/auth/staff-credentials/consume", self],
    ["/me/staff-credentials/totp-enrollments/f/verification", anonymous],
    ["/auth/not-a-console-route", self],
    ["/tenantish/users", tenant],
    ["/tenant/drivers", { ...tenant, tenantId: "bad, scope" }],
    ["//other.example/tenant", tenant],
  ])(
    "refuses an unbound path or selector before fetch (%s)",
    async (path, scope) => {
      await expect(
        api.requestData(path, z.unknown(), { scope }),
      ).rejects.toBeInstanceOf(api.ApiError);
      expect(fetcher).not.toHaveBeenCalled();
    },
  );
  it("binds the optional bearer on MFA verification to verification intent, and keeps password/consume public", async () => {
    const credentials = {
      password: "test-fixture-password",
      clientType: "BROWSER",
    };
    for (const [path, scope, body, bearer] of [
      [
        "/auth/password-sessions",
        anonymous,
        { ...credentials, identifier: "tester" },
        null,
      ],
      [
        "/auth/staff-credentials/consume",
        anonymous,
        { ...credentials, token: "a".repeat(32) },
        null,
      ],
      ["/auth/mfa-challenges", self, undefined, "Bearer original"],
      [
        "/auth/mfa-challenges/c/verifications",
        anonymous,
        { code: "123456" },
        null,
      ],
      [
        "/auth/mfa-challenges/c/verifications",
        self,
        { code: "123456" },
        "Bearer original",
      ],
      [
        "/me/staff-credentials/totp-enrollments/f/verification",
        self,
        { code: "123456" },
        "Bearer original",
      ],
    ] as const) {
      fetcher.mockResolvedValueOnce(ok(true));
      await api.requestData(path, z.boolean(), { scope, method: "POST", body });
      expect(
        new Headers(fetcher.mock.lastCall?.[1]?.headers).get("Authorization"),
      ).toBe(bearer);
    }
    await expect(
      api.requestData("/auth/password-sessions", z.unknown(), {
        scope: anonymous,
        method: "POST",
        body: { ...credentials, identifier: "test", clientType: "MOBILE" },
      }),
    ).rejects.toBeInstanceOf(api.ApiError);
  });
  it("delegates the raw refresh path to the session and will not post a body token", async () => {
    await expect(
      api.requestData("/auth/tokens/refresh", z.unknown(), {
        scope: anonymous,
        method: "POST",
        body: { refreshToken: "forbidden" },
      }),
    ).rejects.toBeInstanceOf(api.ApiError);
    fetcher.mockResolvedValueOnce(ok(tokens("renewed")));
    await expect(
      api.requestData(
        "/auth/tokens/refresh",
        z.object({ accessToken: z.string() }),
        { scope: anonymous, method: "POST" },
      ),
    ).resolves.toEqual({ accessToken: "renewed" });
    expect(session.getSnapshot()?.accessToken).toBe("renewed");
    expect(fetcher.mock.calls).toHaveLength(1);
  });
  it("updates initial notification preferences at version zero without accepting zero on other commands", async () => {
    fetcher.mockResolvedValueOnce(ok({ version: 1 }));
    await expect(
      api.requestData(
        "/me/notification-preferences",
        z.object({ version: z.number() }),
        {
          scope: self,
          method: "PUT",
          version: 0,
          body: {
            bookingUpdates: false,
            tripUpdates: true,
            supportUpdates: true,
            marketing: false,
          },
        },
      ),
    ).resolves.toEqual({ version: 1 });
    expect(
      new Headers(fetcher.mock.calls[0]?.[1]?.headers).get("If-Match"),
    ).toBe('"0"');
    await expect(
      api.requestData("/authority/grants/g/revocation", z.unknown(), {
        scope: grant,
        method: "POST",
        version: 0,
      }),
    ).rejects.toBeInstanceOf(api.ApiError);
    expect(fetcher).toHaveBeenCalledOnce();
  });
  it("fails closed on malformed JavaScript scopes and cross-surface callers", async () => {
    vi.stubEnv("NEXT_PUBLIC_ROOT_DOMAIN", "resq.localhost");
    const fromJson: RequestScope = JSON.parse(
      '{"kind":"self","grantId":"forbidden"}',
    );
    await expect(
      api.requestData("/me", z.unknown(), { scope: fromJson }),
    ).rejects.toBeInstanceOf(api.ApiError);
    await expect(
      api.requestData("/tenant/drivers", z.unknown(), { scope: tenant }),
    ).rejects.toBeInstanceOf(api.ApiError);
    vi.stubGlobal(
      "window",
      Object.assign(new EventTarget(), {
        location: new URL("http://city-care.resq.localhost:5174"),
      }),
    );
    await expect(
      api.requestData("/authority/grants", z.unknown(), { scope: grant }),
    ).rejects.toBeInstanceOf(api.ApiError);
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("quotes only positive safe versions and generates a printable unique submission key", () => {
    expect(api.quoteVersion(7)).toBe('"7"');
    for (const value of [0, -1, 0.5, NaN, Infinity, 2 ** 53])
      expect(() => api.quoteVersion(value)).toThrow(api.ApiError);
    const key = api.createIdempotencyKey();
    expect(key).toMatch(/^[!-~]{16,128}$/);
    expect(api.createIdempotencyKey()).not.toBe(key);
  });
  it("validates versioned operation bodies before sending and rejects unknown write contracts", async () => {
    onSurface(tenant);
    await expect(
      api.requestData("/tenant/staff-credentials", z.boolean(), {
        scope: tenant,
        method: "POST",
        body: { identifier: "staff@example.org", reason: "x" },
      }),
    ).rejects.toMatchObject({ code: "CLIENT.INVALID_REQUEST" });
    await expect(
      api.requestData("/tenant/unregistered-command", z.boolean(), {
        scope: tenant,
        method: "POST",
        body: { reason: "A valid-looking request" },
      }),
    ).rejects.toMatchObject({ code: "CLIENT.INVALID_REQUEST" });
    expect(fetcher).not.toHaveBeenCalled();
  });
  it("accepts a valid staff credential DTO and binds an idempotency key", async () => {
    onSurface(tenant);
    fetcher.mockResolvedValueOnce(ok(true));
    await expect(
      api.requestData("/tenant/staff-credentials", z.boolean(), {
        scope: tenant,
        method: "POST",
        body: {
          identifier: "staff@example.org",
          reason: "Provision staff access",
        },
      }),
    ).resolves.toBe(true);
    const headers = new Headers(fetcher.mock.calls[0]?.[1]?.headers);
    expect(headers.get("Idempotency-Key")).toMatch(/^[!-~]{16,128}$/);
  });
  it("replays a documented command only once using the original key, payload, version, query and scope", async () => {
    const body = {
        reason: "Update hospital branding",
        branding: { displayName: "original" },
      },
      query = { limit: 2 },
      key = api.createIdempotencyKey();
    fetcher
      .mockResolvedValueOnce(expired())
      .mockImplementationOnce(async () => {
        body.branding.displayName = "changed";
        query.limit = 99;
        return ok(tokens("new"));
      })
      .mockResolvedValueOnce(ok(true));
    await expect(
      api.requestData("/authority/tenants/t/branding", z.boolean(), {
        scope: grant,
        method: "PUT",
        body,
        version: 2,
        query,
        idempotencyKey: key,
      }),
    ).resolves.toBe(true);
    const [first, rotate, retry] = fetcher.mock.calls;
    expect(rotate?.[0]).toMatch(/\/auth\/tokens\/refresh$/);
    expect(retry?.[0]).toBe(first?.[0]);
    expect(retry?.[1]?.body).toBe(
      '{"reason":"Update hospital branding","branding":{"displayName":"original"}}',
    );
    for (const call of [first, retry]) {
      const h = new Headers(call?.[1]?.headers);
      expect([
        h.get("If-Match"),
        h.get("Idempotency-Key"),
        h.get("X-Authority-Grant-Id"),
      ]).toEqual(['"2"', key, "grant-c"]);
    }
    expect(new Headers(retry?.[1]?.headers).get("Authorization")).toBe(
      "Bearer new",
    );
  });
  it("shares a single step-up and preserves a separate key per concurrent logical write", async () => {
    const done = deferred<boolean>(),
      open = deferred<void>();
    const handler = vi.fn(() => {
      open.resolve();
      return done.promise;
    });
    session.onStepUp(handler);
    fetcher.mockImplementation(async (_url, init) =>
      new Headers(init?.headers).get("Authorization") === "Bearer original"
        ? stepUp()
        : ok(true),
    );
    const put = () =>
      api.requestData("/authority/tenants/t/branding", z.boolean(), {
        scope: grant,
        method: "PUT",
        version: 3,
        body: {
          reason: "Update hospital branding",
          branding: { displayName: "new" },
        },
      });
    const result = Promise.all([put(), put()]);
    await open.promise;
    session.accept({ ...tokens("verified"), assurance: "AAL2" });
    done.resolve(true);
    await expect(result).resolves.toEqual([true, true]);
    expect(handler).toHaveBeenCalledTimes(1);
    const keys = fetcher.mock.calls.map(([, init]) =>
      new Headers(init?.headers).get("Idempotency-Key"),
    );
    expect(keys[0]).not.toBe(keys[1]);
    expect(keys.slice(2)).toEqual(keys.slice(0, 2));
  });
  it("keeps the original 403 on a cancelled or unverified step-up; ignores unrelated denials", async () => {
    const handler = vi.fn(async () => false);
    session.onStepUp(handler);
    fetcher
      .mockResolvedValueOnce(stepUp())
      .mockResolvedValueOnce(failure(403, "ACCESS.PERMISSION_DENIED"));
    for (const code of ["ACCESS.STEP_UP_REQUIRED", "ACCESS.PERMISSION_DENIED"])
      await expect(
        api.requestData("/me", z.unknown(), { scope: self }),
      ).rejects.toMatchObject({ status: 403, code });
    expect(handler).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(session.getSnapshot()).not.toBeNull();
  });
  it("never loops on a second authentication failure", async () => {
    const lost = vi.fn();
    session.onSignedOut(lost);
    fetcher
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(ok(tokens("new")))
      .mockResolvedValueOnce(expired());
    await expect(
      api.requestData("/me", z.unknown(), { scope: self }),
    ).rejects.toMatchObject({ code: "AUTH.ACCESS_TOKEN_EXPIRED" });
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(session.getSnapshot()).toBeNull();
    expect(lost).toHaveBeenCalledWith("session-lost");
  });
  it("does not refresh or retry a revoked session even on a replayable path", async () => {
    fetcher.mockResolvedValueOnce(failure(401, "AUTH.SESSION_REVOKED"));
    await expect(
      api.requestData("/me", z.unknown(), { scope: self }),
    ).rejects.toMatchObject({ status: 401 });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(session.getSnapshot()).toBeNull();
  });
  it.each<readonly [string, RequestScope, "POST" | "DELETE", unknown]>([
    [
      "/auth/password-sessions",
      anonymous,
      "POST",
      {
        identifier: "tester",
        password: "test-fixture-password",
        clientType: "BROWSER",
      },
    ],
    [
      "/auth/staff-credentials/consume",
      anonymous,
      "POST",
      {
        token: "x".repeat(32),
        password: "test-fixture-password",
        clientType: "BROWSER",
      },
    ],
    ["/auth/mfa-challenges", self, "POST", undefined],
    ["/auth/mfa-challenges/id/verifications", self, "POST", { code: "123456" }],
    [
      "/me/staff-credentials/totp-enrollments/f/verification",
      self,
      "POST",
      { code: "123456" },
    ],
    [
      "/me/MFA/totp-enrollments/f/verification",
      self,
      "POST",
      { code: "123456" },
    ],
  ])(
    "never replays an authentication or enrollment attempt: %s",
    async (path, scope, method, body) => {
      onSurface(scope);
      fetcher.mockResolvedValueOnce(expired());
      await expect(
        api.requestData(path, z.unknown(), {
          scope,
          body,
          method,
          idempotencyKey: api.createIdempotencyKey(),
        }),
      ).rejects.toMatchObject({ status: 401 });
      expect(fetcher).toHaveBeenCalledOnce();
    },
  );
  it("does not turn a bad authenticator code into loss of the current session", async () => {
    fetcher.mockResolvedValueOnce(failure(401, "AUTH.MFA_INVALID"));
    await expect(
      api.requestData("/auth/mfa-challenges/id/verifications", z.unknown(), {
        scope: self,
        method: "POST",
        body: { code: "000000" },
      }),
    ).rejects.toMatchObject({ code: "AUTH.MFA_INVALID" });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(session.getSnapshot()?.accessToken).toBe("original");
  });
  it.each([200, 401, 403])(
    "does not deliver an old workspace result (%i) after invalidation",
    async (status) => {
      onSurface(tenant);
      const pending = deferred<Response>(),
        started = deferred<void>();
      fetcher.mockImplementationOnce(() => {
        started.resolve();
        return pending.promise;
      });
      const request = api.requestData("/tenant/drivers", z.string(), {
        scope: tenant,
      });
      await started.promise;
      session.invalidateContext();
      pending.resolve(
        status === 200
          ? ok("private")
          : failure(status, "AUTH.SESSION_REVOKED"),
      );
      await expect(request).rejects.toMatchObject({
        code: "CLIENT.CONTEXT_CHANGED",
      });
      expect(fetcher).toHaveBeenCalledOnce();
      expect(session.getSnapshot()?.accessToken).toBe("original");
    },
  );
  it("an aborted command never resumes after the step-up dialog", async () => {
    onSurface(tenant);
    const closed = deferred<boolean>(),
      opened = deferred<void>();
    session.onStepUp(() => {
      opened.resolve();
      return closed.promise;
    });
    fetcher.mockResolvedValueOnce(stepUp());
    const controller = new AbortController();
    const request = api.requestData("/tenant/access/assignments", z.unknown(), {
      scope: tenant,
      method: "POST",
      body: {
        userId,
        roleProfileId: sessionId,
        scopeType: "FACILITY_SET",
        facilityIds: [sessionId],
        validFrom: new Date().toISOString(),
        validUntil: new Date(Date.now() + 60_000).toISOString(),
        reason: "Assign a hospital role",
      },
      signal: controller.signal,
    });
    await opened.promise;
    controller.abort();
    session.accept({ ...tokens("new"), assurance: "AAL2" });
    closed.resolve(true);
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher).toHaveBeenCalledOnce();
  });

  it("holds the cookie lock while an exchange settles even if its caller aborts", async () => {
    const pending = deferred<Response>(),
      started = deferred<void>();
    fetcher.mockImplementationOnce(() => {
      started.resolve();
      return pending.promise;
    });
    const controller = new AbortController();
    const request = api.requestData(
      "/auth/mfa-challenges/id/verifications",
      z.unknown(),
      {
        scope: anonymous,
        method: "POST",
        body: { code: "000000" },
        signal: controller.signal,
      },
    );
    await started.promise;
    controller.abort();
    await expect(request).rejects.toMatchObject({ name: "AbortError" });
    expect(fetcher.mock.calls[0]?.[1]?.signal?.aborted).not.toBe(true);
    pending.resolve(ok(tokens("unused")));
  });
  it("resumes a confirmed suspension after a guard 401 then a step-up guard 403 with the exact original command", async () => {
    const tenantId = crypto.randomUUID(),
      requestId = crypto.randomUUID();
    const body = { reason: "Confirm the reviewed suspension.", requestId };
    const receipt = {
      id: tenantId,
      slug: "city-care",
      url: "https://city-care.resqnepal.com",
      version: 8,
      provisioningStatus: "SUSPENDED",
      changeRequest: {
        id: requestId,
        action: "SUSPEND",
        status: "CONFIRMED",
        initiatedBy: crypto.randomUUID(),
        initiatedAt: new Date().toISOString(),
      },
    };
    const handler = vi.fn(async () => {
      session.accept({ ...tokens("new"), assurance: "AAL2" });
      return true;
    });
    session.onStepUp(handler);
    fetcher
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(ok(tokens("refreshed")))
      .mockResolvedValueOnce(stepUp())
      .mockResolvedValueOnce(ok(receipt));
    const key = api.createIdempotencyKey();
    await expect(
      api.requestData(
        `/authority/tenants/${tenantId}/suspensions`,
        z.object({
          version: z.number(),
          changeRequest: z.object({ status: z.literal("CONFIRMED") }),
        }),
        {
          scope: grant,
          method: "POST",
          body,
          version: 7,
          idempotencyKey: key,
        },
      ),
    ).resolves.toEqual({ version: 8, changeRequest: { status: "CONFIRMED" } });
    expect(handler).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledTimes(4);
    const commands = fetcher.mock.calls.filter(([url]) =>
      String(url).endsWith("/suspensions"),
    );
    expect(commands).toHaveLength(3);
    expect(
      commands.map(([, init]) =>
        new Headers(init?.headers).get("Authorization"),
      ),
    ).toEqual(["Bearer original", "Bearer refreshed", "Bearer new"]);
    for (const [, init] of commands) {
      const headers = new Headers(init?.headers);
      expect(init?.body).toBe(JSON.stringify(body));
      expect(headers.get("If-Match")).toBe('"7"');
      expect(headers.get("Idempotency-Key")).toBe(key);
      expect(headers.get("X-Authority-Grant-Id")).toBe("grant-c");
    }
  });
  it("never opens the step-up dialog twice on one content grant", async () => {
    const handler = vi.fn(async () => {
      session.accept({ ...tokens("elevated"), assurance: "AAL2" });
      return true;
    });
    session.onStepUp(handler);
    fetcher.mockImplementation(async () => stepUp());
    await expect(
      api.requestData("/authority/documents/abc/content-grant", z.unknown(), {
        scope: grant,
      }),
    ).rejects.toMatchObject({ code: "ACCESS.STEP_UP_REQUIRED" });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(handler).toHaveBeenCalledOnce();
  });
  it("aborts an old grant's command when its context changes during MFA", async () => {
    const open = deferred<void>(),
      close = deferred<boolean>();
    session.onStepUp(() => {
      open.resolve();
      return close.promise;
    });
    fetcher
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(ok(tokens("next")))
      .mockResolvedValueOnce(stepUp());
    const submit = api.requestData(
      "/authority/grants/g/approval",
      z.unknown(),
      { scope: grant, method: "POST", body: { reason: "test" } },
    );
    await open.promise;
    session.invalidateContext();
    close.resolve(true);
    await expect(submit).rejects.toMatchObject({
      code: "CLIENT.CONTEXT_CHANGED",
    });
    expect(fetcher).toHaveBeenCalledTimes(3);
  });
  it("does not replay a protected command on a business 401 or an ambiguous network failure", async () => {
    fetcher
      .mockResolvedValueOnce(failure(401, "AUTH.MFA_INVALID"))
      .mockRejectedValueOnce(new TypeError("connection lost"));
    const submit = () =>
      api.requestData("/authority/grants/g/revocation", z.unknown(), {
        scope: grant,
        method: "POST",
        body: { reason: "test" },
      });
    await expect(submit()).rejects.toMatchObject({ code: "AUTH.MFA_INVALID" });
    await expect(submit()).rejects.toMatchObject({ code: "CLIENT.NETWORK" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("uses the already rotated bearer when a second 401 arrives late", async () => {
    const late = deferred<Response>(),
      sent = deferred<void>();
    fetcher
      .mockImplementationOnce(() => {
        sent.resolve();
        return late.promise;
      })
      .mockResolvedValueOnce(expired())
      .mockResolvedValueOnce(ok(tokens("next")))
      .mockResolvedValueOnce(ok("one"))
      .mockResolvedValueOnce(ok("two"));
    const delayed = api.requestData("/me", z.string(), { scope: self });
    await sent.promise;
    await expect(
      api.requestData("/me", z.string(), { scope: self }),
    ).resolves.toBe("one");
    late.resolve(expired());
    await expect(delayed).resolves.toBe("two");
    expect(
      fetcher.mock.calls.filter(([url]) =>
        String(url).endsWith("/tokens/refresh"),
      ),
    ).toHaveLength(1);
  });
  it.each([409, 412, 428, 429, 503])(
    "does not silently retry a rejected write on HTTP %i",
    async (status) => {
      fetcher.mockResolvedValueOnce(failure(status, "REQUEST.REJECTED"));
      await expect(
        api.requestData("/authority/tenants/t/settings", z.unknown(), {
          scope: grant,
          method: "PUT",
          version: 1,
          body: { reason: "Replace tenant settings", settings: {} },
        }),
      ).rejects.toMatchObject({ status });
      expect(fetcher).toHaveBeenCalledOnce();
    },
  );
});
