import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { ApiError, apiOrigin, apiPath, isApiError, sendData } from "./http";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("console API transport boundary", () => {
  it("enforces the origin pin on a real 307 redirect", async () => {
    let forwarded = 0;
    async function listen(server: Server) {
      server.listen(0, "127.0.0.1");
      await once(server, "listening");
      const address = server.address();
      if (!address || typeof address === "string")
        throw new Error("No loopback address.");
      return `http://127.0.0.1:${address.port}`;
    }
    const destination = createServer((_request, response) => {
      forwarded++;
      response.end();
    });
    const target = await listen(destination);
    const source = createServer((_request, response) => {
      response.writeHead(307, { Location: `${target}/unexpected` });
      response.end();
    });
    try {
      vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", await listen(source));
      await expect(
        sendData("/me", z.unknown(), {
          headers: { Authorization: "Bearer synthetic" },
        }),
      ).rejects.toMatchObject({ code: "CLIENT.NETWORK" });
      expect(forwarded).toBe(0);
    } finally {
      await Promise.all(
        [source, destination].map(
          (server) =>
            new Promise<void>((resolve) => server.close(() => resolve())),
        ),
      );
    }
  });
  it("accepts an asynchronous data schema", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://api.resq.localhost:8080");
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ data: 7, meta: { requestId: "r" } })),
    );
    await expect(
      sendData(
        "/me",
        z.number().transform(async (value) => value + 1),
        {},
      ),
    ).resolves.toBe(8);
  });
  it.each([
    "http://localhost:8080",
    "http://127.0.0.1:8080",
    "http://[::1]:8080",
    "http://api.localhost:8080",
    "http://api.resq.localhost:8080",
    "https://api.resqnepal.com",
    "https://api.staging.resqnepal.com",
  ])("accepts the configured origin %s", (origin) => {
    expect(apiOrigin(`${origin}/`)).toBe(origin);
  });
  it.each([
    "",
    "//api.test",
    "http://api.resqnepal.com",
    "http://localhost.example",
    "https://user@api.example",
    "https://api.example/auth/..",
    "https://api.example/?",
    "https://api.example/#x",
    "ftp://api.example",
    "https://api.example\\@other.test",
  ])("rejects invalid origins (%s)", (origin) => {
    expect(() => apiOrigin(origin)).toThrow(ApiError);
  });
  it("pins the API sibling to the deployed console", () => {
    expect(
      apiOrigin(
        "https://api.staging.example.org",
        "https://admin.staging.example.org",
      ),
    ).toBe("https://api.staging.example.org");
    expect(() =>
      apiOrigin(
        "https://api.resqnepal.com.bad.test",
        "https://city.resqnepal.com",
      ),
    ).toThrow(ApiError);
    expect(() =>
      apiOrigin("http://api.localhost", "https://admin.resqnepal.com"),
    ).toThrow(ApiError);
  });
  it("honors the configured console root and rejects tenant hosts acting as the live API", () => {
    vi.stubEnv("NEXT_PUBLIC_ROOT_DOMAIN", "resq.localhost");
    expect(() =>
      apiOrigin(
        "http://other.resq.localhost:8080",
        "http://city-care.resq.localhost:5174",
      ),
    ).toThrow(ApiError);
    expect(() =>
      apiOrigin(
        "http://api.resq.localhost:8080",
        "http://admin.another.localhost:5174",
      ),
    ).toThrow(ApiError);
    const local = "http://city-care.resq.localhost:5174";
    expect(() => apiOrigin(local, local)).toThrow(ApiError);
    vi.stubEnv("NEXT_PUBLIC_DEMO_MODE", "true");
    expect(apiOrigin(local, local)).toBe(local);
  });
  it.each([
    "https://example.test/me",
    "//example.test",
    "/me/../tenant",
    "/me/%2e",
    "/me//abc",
    "/me?a=x",
    "/me#x",
    "/me\\abc",
    "/me\nx",
  ])("rejects noncanonical paths before networking (%s)", (path) => {
    expect(() => apiPath(path)).toThrow(ApiError);
  });

  const mockResponse = (response: Response) => {
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", "http://api.resq.localhost:8080");
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(response);
    vi.stubGlobal("fetch", fetcher);
    return fetcher;
  };
  it("validates and returns only data; encodes query separately and does not follow redirects", async () => {
    const fetcher = mockResponse(
      Response.json({ data: { number: "7" }, meta: { requestId: "r1" } }),
    );
    const signal = new AbortController().signal;
    await expect(
      sendData(
        "/api/v1/me",
        z.object({ number: z.coerce.number() }),
        { signal },
        { label: "a&b", unused: undefined, limit: 3 },
      ),
    ).resolves.toEqual({ number: 7 });
    expect(fetcher).toHaveBeenCalledWith(
      "http://api.resq.localhost:8080/api/v1/me?label=a%26b&limit=3",
      expect.objectContaining({
        signal,
        redirect: "error",
        cache: "no-store",
        credentials: "include",
        referrerPolicy: "no-referrer",
      }),
    );
  });
  it.each([
    { meta: { requestId: "r" } },
    { data: 7 },
    { data: 7, meta: {} },
    { data: "wrong", meta: { requestId: "r" } },
  ])("rejects a malformed success envelope", async (json) => {
    mockResponse(Response.json(json));
    await expect(sendData("/me", z.number(), {})).rejects.toMatchObject({
      code: "CLIENT.INVALID_RESPONSE",
      status: 200,
      retryable: false,
    });
  });
  it("checks the caller's schema even on 204", async () => {
    mockResponse(new Response(null, { status: 204 }));
    await expect(sendData("/me", z.undefined(), {})).resolves.toBeUndefined();
    await expect(sendData("/me", z.string(), {})).rejects.toBeInstanceOf(
      ApiError,
    );
  });
  it("preserves error details, request identity, retryability and Retry-After from the backend", async () => {
    const details = [{ field: "status", code: "INVALID" }];
    mockResponse(
      Response.json(
        {
          error: {
            code: "RATE_LIMIT.EXCEEDED",
            message: "Too many requests.",
            retryable: true,
            details,
          },
          meta: { requestId: "from-api" },
        },
        { status: 429, headers: { "Retry-After": "30" } },
      ),
    );
    await expect(sendData("/me", z.string(), {})).rejects.toMatchObject({
      status: 429,
      code: "RATE_LIMIT.EXCEEDED",
      message: "Too many requests.",
      retryable: true,
      details,
      requestId: "from-api",
      retryAfterSeconds: 30,
    });
  });
  it("does not expose an undecodable proxy response and preserves its request ID", async () => {
    mockResponse(
      new Response("<html>private proxy data", {
        status: 503,
        headers: { "X-Request-Id": "from-proxy" },
      }),
    );
    const failure: unknown = await sendData("/me", z.string(), {}).catch(
      (error: unknown) => error,
    );
    expect(isApiError(failure)).toBe(true);
    expect(failure).toMatchObject({
      requestId: "from-proxy",
      status: 503,
      retryable: true,
    });
    expect(String(failure)).not.toContain("private");
    expect(isApiError({ status: 503 })).toBe(false);
  });
  it("types network failure and preserves cancellation", async () => {
    const fetcher = mockResponse(new Response());
    fetcher.mockRejectedValueOnce(new TypeError("sensitive network detail"));
    await expect(sendData("/me", z.string(), {})).rejects.toMatchObject({
      status: 0,
      code: "CLIENT.NETWORK",
      retryable: true,
    });
    const abort = new DOMException("Stopped", "AbortError");
    fetcher.mockRejectedValueOnce(abort);
    await expect(sendData("/me", z.string(), {})).rejects.toBe(abort);
  });
});
