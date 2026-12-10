import { describe, expect, it } from "vitest";
import { readWebEnvironment } from "./environment";

describe("console environment", () => {
  it("defaults to a same-site API host with samples disabled", () => {
    expect(readWebEnvironment({ NODE_ENV: "development" })).toMatchObject({
      root: "resq.localhost",
      platform: "admin.resq.localhost",
      api: "http://api.resq.localhost:8080",
      demo: false,
    });
    expect(readWebEnvironment({ NODE_ENV: "production" })).toMatchObject({
      root: "resqnepal.com",
      api: "https://api.resqnepal.com",
      demo: false,
    });
  });
  it("only accepts an origin on the configured root for live credentials", () => {
    for (const url of [
      "https://unrelated.example",
      "http://api.resqnepal.com",
      "https://user@api.resqnepal.com",
      "https://api.resqnepal.com/path",
      "https://api.resqnepal.com?token=q",
    ])
      expect(() =>
        readWebEnvironment({
          NODE_ENV: "production",
          NEXT_PUBLIC_API_BASE_URL: url,
        }),
      ).toThrow();
    expect(() =>
      readWebEnvironment({
        NODE_ENV: "production",
        NEXT_PUBLIC_DEMO_MODE: "true",
      }),
    ).toThrow();
    expect(() =>
      readWebEnvironment({
        RESQ_ROOT_DOMAIN: "resqnepal.com",
        RESQ_PLATFORM_HOST: "admin.other.example",
      }),
    ).toThrow();
  });
  it("allows an explicit local same-origin template adapter only in demo", () => {
    expect(
      readWebEnvironment({
        NODE_ENV: "development",
        RESQ_ROOT_DOMAIN: "localhost",
        NEXT_PUBLIC_API_BASE_URL: "http://city-care.localhost:5174",
        NEXT_PUBLIC_DEMO_MODE: "true",
      }).demo,
    ).toBe(true);
  });
});
