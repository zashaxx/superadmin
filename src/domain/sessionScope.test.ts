import { describe, expect, it } from "vitest";
import type {
  AuthorizationScope,
  VerifiedCredentialRotation,
} from "./sessionScope";
import { isVerifiedCredentialRotation } from "./sessionScope";

const before: AuthorizationScope = {
  mode: "live",
  tenantId: "tenant-one",
  facilityId: "facility-one",
  token: "aal1-token",
};
const elevated: AuthorizationScope = { ...before, token: "aal2-token" };
const rotation: VerifiedCredentialRotation = {
  from: before,
  to: elevated,
  epoch: 7,
};

describe("verified credential scope continuity", () => {
  it("retains the authorization epoch for an explicitly verified token rotation in the same workspace", () => {
    expect(isVerifiedCredentialRotation(rotation, before, elevated, 7)).toBe(
      true,
    );
  });
  it("invalidates manual token replacement and a stale verification from an earlier session", () => {
    expect(isVerifiedCredentialRotation(null, before, elevated, 7)).toBe(false);
    expect(
      isVerifiedCredentialRotation(
        rotation,
        before,
        { ...elevated, token: "another-user-token" },
        7,
      ),
    ).toBe(false);
    expect(
      isVerifiedCredentialRotation(
        rotation,
        { ...before, token: "another-user-token" },
        elevated,
        7,
      ),
    ).toBe(false);
    expect(isVerifiedCredentialRotation(rotation, before, elevated, 8)).toBe(
      false,
    );
  });
  it("never carries a verified mutation across tenant, facility or environment changes", () => {
    for (const change of [
      { tenantId: "tenant-two" },
      { facilityId: "facility-two" },
      { mode: "demo" as const },
    ]) {
      const changed = { ...elevated, ...change };
      const crossScopeRotation = { ...rotation, to: changed };
      expect(
        isVerifiedCredentialRotation(crossScopeRotation, before, changed, 7),
      ).toBe(false);
    }
  });
});
