import {
  type CommandPolicy,
  resolveCommandPolicy,
} from "../../application/commandPolicy";
import { resourcePaths } from "./resourcePaths";

export interface MutationSpec extends CommandPolicy {
  path: string;
  method: "POST" | "PATCH" | "PUT";
}

/** Translate an authorized application command into the tenant HTTP contract. */
export function mutationSpec(
  resource: string,
  id: string,
  action: string,
): MutationSpec {
  const policy = resolveCommandPolicy(resource, action);
  const aliases: Readonly<Record<string, string>> = {
    maintenance: "maintenance-records",
    equipment: "equipment",
    cash: "cash-collections",
  };
  const suffix = Object.hasOwn(aliases, resource)
    ? aliases[resource]
    : action === "create" || action === "update"
      ? ""
      : action;
  return {
    ...policy,
    path: `/api/v1/tenant/${resourcePaths[policy.key]}${id ? `/${encodeURIComponent(id)}` : ""}${suffix ? `/${suffix}` : ""}`,
    method:
      suffix === "equipment" ? "PUT" : action === "update" ? "PATCH" : "POST",
  };
}
