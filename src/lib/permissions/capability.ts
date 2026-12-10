import type { Permission } from "./catalog.generated";

type GrantFlag =
  | "allowsPii"
  | "allowsDocumentContent"
  | "allowsExport"
  | "allowsIntervention";

export type Capability =
  | { readonly context: "SELF" }
  | { readonly context: "TENANT"; readonly permission: Permission }
  | {
      readonly context: "AUTHORITY";
      readonly permission: Permission;
      readonly resourceClass?: string;
      readonly provinceReview?: boolean;
      readonly flag?: GrantFlag;
    };

export interface CapabilitySource {
  readonly scope: { readonly kind: "self" | "tenant" | "authority" };
  readonly permissionCodes: readonly string[];
  readonly grant?:
    | ({
        readonly level: "PROVINCE" | "PLATFORM";
        readonly expiresAt: string;
        readonly resourceClasses: readonly string[];
      } & Readonly<Record<GrantFlag, boolean>>)
    | null
    | undefined;
}

export function permits(
  access: CapabilitySource,
  rule: Capability,
  now = Date.now(),
): boolean {
  if (rule.context === "SELF") return true;
  if (!access.permissionCodes.includes(rule.permission)) return false;
  if (rule.context === "TENANT") return access.scope.kind === "tenant";
  const grant = access.grant;
  if (
    access.scope.kind !== "authority" ||
    !grant ||
    !(Date.parse(grant.expiresAt) > now)
  )
    return false;
  return (
    (grant.level === "PLATFORM" || rule.provinceReview === true) &&
    (!rule.resourceClass ||
      grant.resourceClasses.includes(rule.resourceClass)) &&
    (!rule.flag || grant[rule.flag])
  );
}
