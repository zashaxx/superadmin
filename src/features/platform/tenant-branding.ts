import { z } from "zod";
import type { operations } from "../../lib/api/generated";
import {
  parseTenantEntry,
  type TenantBranding,
} from "../../lib/host/public-branding";

type BrandingCommand =
  operations["AuthorityTenantsController_replaceBranding"]["requestBody"]["content"]["application/json"]["branding"];

export type BrandingDraft = {
  [Key in keyof TenantBranding]?: TenantBranding[Key] | undefined;
};

type BrandingSettings = {
  readonly features?:
    | {
        readonly customLoginMessage?: boolean | undefined;
      }
    | undefined;
  readonly limits?:
    | {
        readonly loginMessageMaxLength?: number | undefined;
      }
    | undefined;
};

const plainText = (maximum: number) =>
  z
    .string()
    .regex(/^[^<>\p{Cc}\u202a-\u202e\u2066-\u2069]+$/u)
    .refine((value) => {
      const length = Array.from(value).length;
      return length >= 1 && length <= maximum && value.trim() === value;
    }, `Use 1 to ${maximum} plain-text characters without surrounding spaces.`);

function allowedLogo(value: string, root: string, slug?: string | null) {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  const hosts = [`assets.${root}`, `cdn.${root}`];
  if (slug) hosts.push(`${slug}.${root}`);
  return (
    hosts.includes(url.hostname) &&
    (value === `https://${url.hostname}${url.pathname}` ||
      value === `https://${url.hostname}:443${url.pathname}`) &&
    /^\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_.-]+\.(?:png|webp|jpe?g)$/i.test(
      url.pathname,
    )
  );
}

export function makeBrandingSchema(
  root: string,
  slug?: string | null,
  settings: BrandingSettings = {},
) {
  const maximumMessageLength = settings.limits?.loginMessageMaxLength ?? 500;
  const schema = z
    .strictObject({
      displayName: plainText(160).exactOptional(),
      logoUrl: z
        .string()
        .max(512)
        .refine(
          (value) => allowedLogo(value, root, slug),
          "Use a canonical HTTPS PNG, JPEG, or WebP on the RESQ assets, CDN, or this hospital's reserved hostname.",
        )
        .exactOptional(),
      primaryColor: z
        .string()
        .regex(
          /^#[0-9a-fA-F]{6}$/,
          "Use a six-digit hex color, such as #1A2B3C.",
        )
        .exactOptional(),
      accentColor: z
        .string()
        .regex(
          /^#[0-9a-fA-F]{6}$/,
          "Use a six-digit hex color, such as #1A2B3C.",
        )
        .exactOptional(),
      supportEmail: z.email().max(254).exactOptional(),
      supportPhone: z
        .string()
        .regex(
          /^\+[1-9]\d{6,14}$/,
          "Use an E.164 phone number, such as +9779812345678.",
        )
        .exactOptional(),
      loginMessage: plainText(
        Math.min(500, maximumMessageLength),
      ).exactOptional(),
    })
    .superRefine((branding, context) => {
      if (
        branding.loginMessage !== undefined &&
        settings.features?.customLoginMessage === false
      ) {
        context.addIssue({
          code: "custom",
          path: ["loginMessage"],
          message: "Tenant settings currently disable a custom login message.",
        });
      }
    });
  return schema satisfies z.ZodType<BrandingCommand>;
}

export function makeBrandingPreview(
  branding: BrandingDraft,
  tenantSlug: string | null,
  root: string,
): TenantBranding {
  const slug = tenantSlug ?? "preview";
  const safeBranding = {
    ...branding,
    ...(!branding.logoUrl || allowedLogo(branding.logoUrl, root, tenantSlug)
      ? {}
      : { logoUrl: undefined }),
  };
  const entry = parseTenantEntry(
    slug,
    200,
    {
      data: {
        slug,
        provisioningStatus: "ACTIVE",
        branding: safeBranding,
      },
    },
    root,
  );
  return entry.kind === "active"
    ? entry.branding
    : { displayName: "RESQ Nepal" };
}

export function cleanedBrandingDraft(branding: BrandingDraft) {
  return Object.fromEntries(
    Object.entries(branding).filter(([, value]) => Boolean(value)),
  );
}
