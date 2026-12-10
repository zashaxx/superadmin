import { describe, expect, it } from "vitest";
import {
  browserContentPolicy,
  browserSecurityHeaders,
} from "./security-headers";

const configuration = {
  root: "resqnepal.com",
  apiOrigin: "https://api.resqnepal.com",
  development: false,
  nonce: "single-request-nonce",
};

describe("console browser security policy", () => {
  it("confines scripts to the request nonce and refuses framing and remote form submissions", () => {
    const policy = browserContentPolicy(configuration);
    expect(policy).toContain(
      "script-src 'self' 'nonce-single-request-nonce' 'strict-dynamic'",
    );
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).not.toContain("script-src 'self' 'unsafe-inline'");
    expect(policy).toContain("frame-ancestors 'none'");
    expect(policy).toContain("frame-src 'self' https://admin.resqnepal.com;");
    expect(policy).toContain("form-action 'self'");
    expect(policy).toContain("object-src 'none'");
    expect(policy).toContain("connect-src 'self' https://api.resqnepal.com;");
  });

  it("admits the exact HTTPS sibling coordinator port without allowing other frames", () => {
    const policy = browserContentPolicy({
      ...configuration,
      root: "resq.localhost",
      platformOrigin: "https://admin.resq.localhost:55174",
    });
    expect(policy).toContain(
      "frame-src 'self' https://admin.resq.localhost:55174;",
    );
    expect(policy).toContain("frame-ancestors 'none'");
    expect(() =>
      browserContentPolicy({
        ...configuration,
        platformOrigin: "https://evil.resqnepal.com",
      }),
    ).toThrow();
  });

  it("admits only configured storage and media origins without signing query strings", () => {
    const policy = browserContentPolicy({
      ...configuration,
      storageOrigins:
        "https://documents.resqnepal.com,https://uploads.resqnepal.com",
      mediaUrls: ["https://media.resqnepal.com/trips/{tripId}/whep"],
    });
    expect(policy).toContain("https://documents.resqnepal.com");
    expect(policy).toContain("https://uploads.resqnepal.com");
    expect(policy).toContain("https://media.resqnepal.com");
    expect(policy).not.toMatch(/\shttps:(?:\s|;)/);
  });

  it.each([
    "https://storage.example/path",
    "https://storage.example?secret=never",
    Object.assign(new URL("https://storage.example"), {
      username: "fixture-user",
      password: "invalid-credential",
    }).href,
    "http://storage.example",
    "https://*.example",
    "https://storage.example;script-src *",
  ])("rejects unsafe storage configuration %s", (storageOrigins) => {
    expect(() =>
      browserContentPolicy({ ...configuration, storageOrigins }),
    ).toThrow();
  });

  it("allows localhost development and its hot reload without upgrading local HTTP", () => {
    const options = {
      root: "resq.localhost",
      apiOrigin: "http://api.resq.localhost:8080",
      development: true,
      nonce: "local-nonce",
      storageOrigins: "http://127.0.0.1:9000",
    };
    const policy = browserContentPolicy(options);
    expect(policy).toContain("'unsafe-eval'");
    expect(policy).toContain("ws://*.resq.localhost:*");
    expect(policy).not.toContain("upgrade-insecure-requests");
    expect(browserSecurityHeaders(options)).not.toHaveProperty(
      "Strict-Transport-Security",
    );
  });

  it("enables HSTS for hosted domains and disables local camera capture", () => {
    const headers = browserSecurityHeaders(configuration);
    expect(headers["Strict-Transport-Security"]).toContain("includeSubDomains");
    expect(headers["X-Frame-Options"]).toBe("DENY");
    expect(headers["X-Content-Type-Options"]).toBe("nosniff");
    expect(headers["Permissions-Policy"]).toContain("camera=()");
    expect(headers["Permissions-Policy"]).toContain("microphone=(self)");
  });

  it("supports a local production build without enabling development script policy", () => {
    const policy = browserContentPolicy({
      ...configuration,
      root: "resq.localhost",
      apiOrigin: "http://api.resq.localhost:8080",
    });
    expect(policy).toContain(
      "connect-src 'self' http://api.resq.localhost:8080;",
    );
    expect(policy).not.toContain("'unsafe-eval'");
    expect(policy).not.toContain("ws://");
    expect(() =>
      browserContentPolicy({
        ...configuration,
        apiOrigin: "http://api.resq.localhost:8080",
      }),
    ).toThrow();
  });
});
