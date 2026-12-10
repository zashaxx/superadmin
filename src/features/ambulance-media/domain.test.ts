import { describe, expect, it } from "vitest";
import { readIceConfiguration } from "./configuration";
import { resolveMediaEndpoint } from "./domain";

const scope = {
  tenantId: "tenant-a",
  facilityId: "hospital-b",
  ambulanceId: "ambulance-c",
  tripId: "trip-d",
};

describe("scoped ambulance media endpoints", () => {
  it("resolves an explicitly configured gateway with encoded selection identifiers", () => {
    expect(
      resolveMediaEndpoint(
        "https://media.example/{tenantId}/{facilityId}/{ambulanceId}/{tripId}",
        {
          ...scope,
          ambulanceId: "ambulance/other",
        },
      ),
    ).toBe(
      "https://media.example/tenant-a/hospital-b/ambulance%2Fother/trip-d",
    );
  });

  it("rejects gateways that cannot bind the selected ambulance or trip", () => {
    for (const template of [
      undefined,
      "",
      "https://media.example/static",
      "https://media.example/{unknown}/{tripId}",
    ])
      expect(resolveMediaEndpoint(template, scope)).toBeNull();
    for (const tripId of ["", ".", ".."])
      expect(
        resolveMediaEndpoint("https://media.example/{tripId}", {
          ...scope,
          tripId,
        }),
      ).toBeNull();
  });

  it("requires a secure gateway except explicit local development", () => {
    for (const template of [
      "http://media.example/{tripId}",
      "https://user:dummy@media.example/{tripId}",
      "javascript:alert({tripId})",
      "rtsp://media.example/{tripId}",
    ])
      expect(resolveMediaEndpoint(template, scope)).toBeNull();
    expect(resolveMediaEndpoint("http://127.0.0.1:5175/{tripId}", scope)).toBe(
      "http://127.0.0.1:5175/trip-d",
    );
  });
});

describe("optional WebRTC ICE configuration", () => {
  it("allows host-only defaults and standard STUN/TURN configurations", () => {
    expect(readIceConfiguration(undefined)).toEqual({});
    expect(
      readIceConfiguration(
        '[{"urls":"stun:stun.example:3478"},{"urls":["turns:turn.example:5349"],"username":"session-user","credential":"session-credential"}]',
      ),
    ).toEqual({
      rtcConfiguration: {
        iceServers: [
          { urls: ["stun:stun.example:3478"] },
          {
            urls: ["turns:turn.example:5349"],
            username: "session-user",
            credential: "session-credential",
          },
        ],
      },
    });
  });

  it("reports invalid configuration without throwing during client initialization", () => {
    for (const value of [
      "not json",
      "{}",
      "[null]",
      '[{"urls":[]}]',
      '[{"urls":"https://example.com"}]',
      '[{"urls":"stun:example.com","credential":12}]',
    ])
      expect(readIceConfiguration(value).configurationError).toContain(
        "invalid",
      );
  });
});
