import { z } from "zod";
import type { components } from "../api/generated";

const color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const publicBranding = z.object({
  displayName: z.string().trim().min(1).max(160).catch("RESQ Nepal"),
  logoUrl: z.string().max(2048).optional().catch(undefined),
  primaryColor: color.optional().catch(undefined),
  accentColor: color.optional().catch(undefined),
  supportEmail: z.email().max(320).optional().catch(undefined),
  supportPhone: z
    .string()
    .regex(/^\+?[0-9][0-9 ()-]{5,29}$/)
    .optional()
    .catch(undefined),
  loginMessage: z.string().trim().min(1).max(1024).optional().catch(undefined),
});

const envelope = z.object({
  data: z.object({
    slug: z.string(),
    provisioningStatus: z.enum(["ACTIVE", "SUSPENDED"]),
    branding: publicBranding,
  }),
});

export type TenantBranding = components["schemas"]["PublicBrandingDto"];
const errorMeta = z.object({
  meta: z.object({
    requestId: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._:-]{15,127}$/),
  }),
});

export type TenantEntry =
  | {
      kind: "active" | "suspended";
      slug: string;
      branding: TenantBranding;
      requestId?: string;
    }
  | { kind: "missing" | "unavailable"; requestId?: string };

function approvedLogo(
  value: string | undefined,
  slug: string,
  root: string,
): string | undefined {
  if (!value || !URL.canParse(value)) return undefined;
  const url = new URL(value);
  if (
    url.protocol !== "https:" ||
    url.username ||
    url.password ||
    url.port ||
    url.search ||
    url.hash
  )
    return undefined;
  return [`assets.${root}`, `cdn.${root}`, `${slug}.${root}`].includes(
    url.hostname,
  )
    ? url.href
    : undefined;
}

export function parseTenantEntry(
  slug: string,
  status: number,
  body: unknown,
  root: string,
): TenantEntry {
  if (status === 404) return { kind: "missing" };
  const meta = errorMeta.safeParse(body);
  const receipt = meta.success ? { requestId: meta.data.meta.requestId } : {};
  if (status !== 200 && status !== 423)
    return { kind: "unavailable", ...receipt };
  const parsed = envelope.safeParse(body);
  if (!parsed.success || parsed.data.data.slug !== slug)
    return { kind: "unavailable", ...receipt };
  const { branding, provisioningStatus } = parsed.data.data;
  if ((status === 423) !== (provisioningStatus === "SUSPENDED"))
    return { kind: "unavailable", ...receipt };
  const logoUrl = approvedLogo(branding.logoUrl, slug, root);
  return {
    kind: status === 423 ? "suspended" : "active",
    ...(status === 423 && receipt),
    slug,
    branding: {
      displayName: branding.displayName,
      ...(logoUrl && { logoUrl }),
      ...(branding.primaryColor && { primaryColor: branding.primaryColor }),
      ...(branding.accentColor && { accentColor: branding.accentColor }),
      ...(branding.loginMessage && { loginMessage: branding.loginMessage }),
      ...(branding.supportEmail && { supportEmail: branding.supportEmail }),
      ...(branding.supportPhone && { supportPhone: branding.supportPhone }),
    },
  };
}

/** Select the higher WCAG contrast against a verified six-digit sRGB background. */
export function readableText(background: string): string {
  if (!color.safeParse(background).success) return "#ffffff";
  const linearChannel = (start: number) => {
    const component =
      Number.parseInt(background.slice(start, start + 2), 16) / 255;
    return component <= 0.04045
      ? component / 12.92
      : ((component + 0.055) / 1.055) ** 2.4;
  };
  const luminance =
    0.2126 * linearChannel(1) +
    0.7152 * linearChannel(3) +
    0.0722 * linearChannel(5);
  return (luminance + 0.05) / 0.05 >= 1.05 / (luminance + 0.05)
    ? "#000000"
    : "#ffffff";
}
