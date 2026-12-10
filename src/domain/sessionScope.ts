import type { Mode, Session } from "./models";

export interface AuthorizationScope {
  mode: Mode;
  tenantId: string;
  facilityId: string;
  token: string;
}
export interface VerifiedCredentialRotation {
  from: AuthorizationScope;
  to: AuthorizationScope;
  epoch: number;
}
export function authorizationScope(
  session: Session,
  mode: Mode,
): AuthorizationScope {
  return {
    mode,
    tenantId: session.tenantId,
    facilityId: session.facilityId,
    token: session.token,
  };
}
export function sameAuthorizationScope(
  left: AuthorizationScope,
  right: AuthorizationScope,
): boolean {
  return (
    left.mode === right.mode &&
    left.tenantId === right.tenantId &&
    left.facilityId === right.facilityId &&
    left.token === right.token
  );
}

/** Only a verified credential transport change may retain the current authorization epoch. */
export function isVerifiedCredentialRotation(
  rotation: VerifiedCredentialRotation | null,
  previous: AuthorizationScope,
  next: AuthorizationScope,
  epoch: number,
): boolean {
  return (
    rotation !== null &&
    rotation.epoch === epoch &&
    previous.mode === "live" &&
    next.mode === "live" &&
    previous.tenantId === next.tenantId &&
    previous.facilityId === next.facilityId &&
    previous.token !== next.token &&
    sameAuthorizationScope(rotation.from, previous) &&
    sameAuthorizationScope(rotation.to, next)
  );
}
