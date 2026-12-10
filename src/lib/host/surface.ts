import { z } from "zod";

const reserved = new Set([
  "admin",
  "api",
  "iam", // Existing Keycloak ingress (k8s/README.md).
  "auth",
  "www",
  "status",
  "support",
  "static",
  "assets",
  "cdn",
  "mail",
  "docs",
  "app",
  "platform",
]);

const slug = z
  .string()
  .min(3)
  .max(63)
  .regex(/^[a-z0-9][a-z0-9-]*[a-z0-9]$/)
  .refine((value) => !value.includes("--") && !reserved.has(value));

const host = z
  .string()
  .max(259)
  .regex(/^[a-z0-9.-]+(?::[1-9][0-9]{0,4})?$/i);
const rootDomain = z
  .string()
  .max(253)
  .refine((value) =>
    value
      .split(".")
      .every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label)),
  );

export type Surface =
  | { readonly kind: "invalid" | "root" | "platform" }
  | { readonly kind: "hospital"; readonly slug: string };

export function resolveSurface(
  authority: string | null,
  root: string,
): Surface {
  if (
    !rootDomain.safeParse(root).success ||
    !authority ||
    !host.safeParse(authority).success
  )
    return { kind: "invalid" };
  const [name, port] = authority.toLowerCase().split(":");
  if (!name || name.length > 253 || (port && Number(port) > 65535))
    return { kind: "invalid" };
  if (name === root || name === `www.${root}`) return { kind: "root" };
  if (name === `admin.${root}`) return { kind: "platform" };
  if (!name.endsWith(`.${root}`)) return { kind: "invalid" };
  const parsed = slug.safeParse(name.slice(0, -(root.length + 1)));
  return parsed.success
    ? { kind: "hospital", slug: parsed.data }
    : { kind: "invalid" };
}
