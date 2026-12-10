import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

beforeEach(() => {
  vi.stubEnv("NODE_ENV", "development");
  vi.stubEnv("RESQ_ROOT_DOMAIN", "resq.localhost");
  vi.stubEnv("RESQ_PLATFORM_HOST", "admin.resq.localhost");
  vi.resetModules();
});
afterEach(() => vi.unstubAllEnvs());

describe("standalone platform ingress", () => {
  it("rejects hospital hosts even for the ingress identity route", async () => {
    const { proxy } = await import("./proxy");
    for (const path of ["/", "/dashboard", "/.well-known/resq-console"]) {
      const response = proxy(
        new NextRequest(`http://city-care.resq.localhost:5175${path}`, {
          headers: { host: "city-care.resq.localhost:5175" },
        }),
      );
      expect(response.status).toBe(404);
      expect(response.headers.get("location")).toBeNull();
      expect(response.headers.get("cache-control")).toBe("private, no-store");
    }
  });

  it("preserves platform entry and rejects hospital routes", async () => {
    const { proxy } = await import("./proxy");
    const request = (path: string) =>
      new NextRequest(`http://admin.resq.localhost:5175${path}`, {
        headers: { host: "admin.resq.localhost:5175" },
      });
    expect(proxy(request("/")).headers.get("location")).toBe(
      "http://admin.resq.localhost:5175/platform",
    );
    expect(proxy(request("/platform/login")).status).toBe(200);
    expect(proxy(request("/dashboard")).status).toBe(404);
  });
});
