import { z } from "zod";

const reserved = new Set([
  "admin",
  "api",
  "app",
  "assets",
  "auth",
  "cdn",
  "docs",
  "iam",
  "mail",
  "platform",
  "static",
  "status",
  "support",
  "www",
]);

/** Local syntax feedback only; reservation and uniqueness remain transactional on the server. */
export const tenantSlugSchema = z
  .string()
  .regex(
    /^(?!.*--)[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/,
    "Use 3–63 lowercase letters, digits and single hyphens, with no edge hyphens.",
  )
  .refine(
    (value) => !reserved.has(value),
    "This hostname is reserved for RESQ infrastructure.",
  )
  .refine(
    (value) => !/^(pending|legacy)-[a-f0-9]{32}$/.test(value),
    "This hostname is reserved for tenant migration.",
  );
