"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Image from "next/image";
import type { CSSProperties } from "react";
import { useState } from "react";
import { z } from "zod";
import { Support } from "@/components/auth/AuthFrame";
import * as authStyles from "@/components/auth/auth-styles";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { useDeadline } from "@/components/auth/useDeadline";
import { useConsoleCommand } from "@/components/console/useConsoleCommand";
import {
  Button,
  EmptyState,
  Field,
  Input,
  NativeSelect,
  Textarea,
} from "@/components/ui";
import { queryKey, requestData } from "@/lib/api/console-client";
import type { operations } from "@/lib/api/generated";
import { formatDateTime } from "@/lib/format";
import { readableText, type TenantBranding } from "@/lib/host/public-branding";
import { useUrlFilters } from "@/lib/navigation/use-url-filters";
import { PlatformHeading } from "./PlatformShell";
import {
  at,
  ConfirmAction,
  InlineError,
  Loading,
  NoAccess,
  PagedTable,
  Panel,
  Problem,
  Status,
  Time,
  usePaged,
  usePermission,
  uuid,
} from "./shared";
import {
  type BrandingDraft,
  cleanedBrandingDraft,
  makeBrandingPreview,
  makeBrandingSchema,
} from "./tenant-branding";
import { tenantSlugSchema } from "./tenant-slug";

const statuses = [
  "PENDING",
  "SLUG_RESERVED",
  "DNS_PENDING",
  "TLS_PENDING",
  "ACTIVE",
  "SUSPENDED",
  "FAILED",
  "MANUAL_REQUIRED",
] as const;

const summary = z.looseObject({
  id: uuid,
  legalName: z.string(),
  displayName: z.string(),
  operatingStatus: z.string(),
  slug: z.string().nullable(),
  url: z.string().nullable(),
  provisioningStatus: z.string(),
  version: z.number().int().positive(),
});

const provisioningState = z.enum(["NOT_CHECKED", "PASSED", "FAILED"]);
const detail = z.looseObject({
  id: uuid,
  legalName: z.string(),
  displayName: z.string(),
  operatingStatus: z.string(),
  slug: z.string().nullable(),
  url: z.string().nullable(),
  provisioningStatus: z.string(),
  version: z.number().int().positive(),
  branding: z.object({
    displayName: z.string().optional(),
    logoUrl: z.string().optional(),
    primaryColor: z.string().optional(),
    accentColor: z.string().optional(),
    supportEmail: z.string().optional(),
    supportPhone: z.string().optional(),
    loginMessage: z.string().optional(),
  }),
  settings: z.object({
    timezone: z.string().optional(),
    locale: z.enum(["en-NP", "ne-NP"]).optional(),
    features: z
      .object({ customLoginMessage: z.boolean().optional() })
      .optional(),
    limits: z
      .object({ loginMessageMaxLength: z.number().int().optional() })
      .optional(),
  }),
  provisioning: z.looseObject({
    dns: provisioningState,
    tls: provisioningState,
    app: provisioningState,
    lastCheckedAt: at.nullable(),
    lastError: z.string().nullable(),
  }),
  facilitiesCount: z.number().int().nonnegative(),
  initialAdmin: z
    .looseObject({
      userId: uuid,
      facilityId: uuid,
      membershipStatus: z.string().nullable(),
      assignmentStatus: z.string().nullable(),
      assignmentExpiresAt: at.nullable(),
      credentialStatus: z.string(),
      credentialExpiresAt: at.nullable(),
    })
    .nullable(),
  pendingChange: z
    .looseObject({
      id: uuid,
      action: z.enum(["SUSPEND", "REACTIVATE"]),
      status: z.enum(["PENDING", "CONFIRMED"]),
      initiatedBy: uuid,
      initiatedAt: at,
      initiatingReason: z.string().nullable(),
    })
    .nullable(),
  provisionedAt: at.nullable(),
  suspendedAt: at.nullable(),
});
type Detail = z.infer<typeof detail>;

const receipt = z.looseObject({
  id: uuid,
  slug: z.string().nullable(),
  url: z.string().nullable(),
  version: z.number().int().positive(),
  provisioningStatus: z.string(),
});
const credential = z
  .looseObject({
    tenantId: uuid,
    userId: uuid,
    purpose: z.enum(["INVITE", "RESET"]),
    version: z.number().int().positive(),
    expiresAt: at,
    invitationToken: z.string().optional(),
  })
  .transform(
    ({
      invitationToken,
      ...receipt
    }): operations["ConsoleIdentityController_bootstrap"]["responses"][201]["content"]["application/json"]["data"] => ({
      ...receipt,
      ...(invitationToken === undefined ? {} : { invitationToken }),
    }),
  ) satisfies z.ZodType<
  operations["ConsoleIdentityController_bootstrap"]["responses"][201]["content"]["application/json"]["data"]
>;

const commandResponse = receipt;

type Command = {
  path: string;
  method: "POST" | "PATCH" | "PUT";
  version: number;
  body: unknown;
};

function LoginBrandingPreview({ branding }: { branding: TenantBranding }) {
  const style: CSSProperties & Record<`--${string}`, string> = {};
  if (branding.primaryColor && /^#[0-9a-f]{6}$/i.test(branding.primaryColor)) {
    style["--hospital-primary"] = branding.primaryColor;
    style["--actionBg"] = branding.primaryColor;
    style["--actionBgPressed"] = branding.primaryColor;
    style["--onAction"] = readableText(branding.primaryColor);
  }
  if (branding.accentColor && /^#[0-9a-f]{6}$/i.test(branding.accentColor))
    style["--hospital-accent"] = branding.accentColor;

  return (
    <section className="stack gap-8" aria-label="Hospital login preview">
      <h4 className="panel-title">Hospital login preview</h4>
      <div className={authStyles.entry} style={{ margin: 0, padding: 0 }}>
        <header className={authStyles.brand}>
          <Image
            src={branding.logoUrl || "/favicon.svg"}
            alt=""
            width={36}
            height={36}
            unoptimized
            referrerPolicy="no-referrer"
          />
          <strong>{branding.displayName || "RESQ Nepal"}</strong>
        </header>
        <section
          className={authStyles.panel}
          style={style}
          aria-labelledby="hospital-brand-preview-title"
        >
          <p className={authStyles.eyebrow}>Sign in · Step 1 of 2</p>
          <h4 id="hospital-brand-preview-title" className="panel-title">
            Hospital staff access
          </h4>
          <p>
            {branding.loginMessage ||
              "Use your assigned staff identifier and password to access this hospital."}
          </p>
          <div className={authStyles.form}>
            <div>
              <label htmlFor="preview-staff-identifier">Staff identifier</label>
              <Input id="preview-staff-identifier" disabled />
            </div>
            <div>
              <label htmlFor="preview-staff-password">Password</label>
              <Input id="preview-staff-password" type="password" disabled />
            </div>
            <Button disabled>Continue</Button>
          </div>
          <Support branding={branding} />
        </section>
      </div>
    </section>
  );
}

function TenantDetail({
  tenant,
  onClose,
}: {
  tenant: Detail;
  onClose: () => void;
}) {
  const access = useConsoleAccess();
  const can = usePermission();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [names, setNames] = useState({
    legalName: tenant.legalName,
    displayName: tenant.displayName,
  });
  const [slug, setSlug] = useState(tenant.slug ?? "");
  const slugResult = tenantSlugSchema.safeParse(slug);
  const [branding, setBranding] = useState(tenant.branding);
  const [settings, setSettings] = useState(tenant.settings);
  const [receiptState, setReceiptState] = useState<z.infer<
    typeof receipt
  > | null>(null);
  const [invitation, setInvitation] = useState<z.infer<
    typeof credential
  > | null>(null);
  const [showInvitation, setShowInvitation] = useState(false);
  const [bootstrapBusy, setBootstrapBusy] = useState(false);
  const [bootstrapError, setBootstrapError] = useState<unknown>(null);
  const [identifier, setIdentifier] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const invitationExpired = useDeadline(
    invitation ? Date.parse(invitation.expiresAt) : Infinity,
  );
  const [actionError, setActionError] = useState("");
  const command = useConsoleCommand(access.scope, commandResponse, "tenants");
  const base = `/authority/tenants/${encodeURIComponent(tenant.id)}`;
  const version = tenant.version;
  const rootDomain = process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "resq.localhost";
  const brandingCandidate = cleanedBrandingDraft(branding);
  const brandingResult = makeBrandingSchema(
    rootDomain,
    tenant.slug,
    tenant.settings,
  ).safeParse(brandingCandidate);
  const brandingPreview = makeBrandingPreview(
    branding,
    tenant.slug,
    rootDomain,
  );
  const brandingError = (field: keyof BrandingDraft) =>
    brandingResult.success
      ? ""
      : (brandingResult.error.issues.find((issue) => issue.path[0] === field)
          ?.message ?? "");

  async function run(next: Command) {
    setActionError("");
    try {
      const result = await command.mutateAsync(next);
      setReceiptState(result);
      await queryClient.invalidateQueries({
        queryKey: queryKey(access.scope, "tenant", tenant.id),
      });
    } catch {
      /* The mutation retains the error. */
    }
  }

  async function bootstrap() {
    if (bootstrapBusy) return;
    setBootstrapBusy(true);
    setBootstrapError(null);
    setInvitation(null);
    setCopyStatus("");
    try {
      const result = await requestData(
        `${base}/staff-credentials`,
        credential,
        {
          scope: access.scope,
          method: "POST",
          version,
          body: {
            reason: reason.trim(),
            ...(identifier.trim() && { identifier: identifier.trim() }),
          },
        },
      );
      setInvitation(result);
      setShowInvitation(true);
      await queryClient.invalidateQueries({
        queryKey: queryKey(access.scope, "tenant", tenant.id),
      });
    } catch (error) {
      setBootstrapError(error);
    } finally {
      setBootstrapBusy(false);
    }
  }

  const change = tenant.pendingChange;
  const pendingSuspension =
    change?.status === "PENDING" && change.action === "SUSPEND";
  const pendingReactivation =
    change?.status === "PENDING" && change.action === "REACTIVATE";
  const canSuspend = can("tenant.suspend");
  const canProvision = can("tenant.provision");
  const canManage = can("tenant.manage");
  const canBrand = can("tenant.branding.manage");
  const active = tenant.operatingStatus === "ACTIVE";

  return (
    <Panel
      title={`${tenant.displayName} · tenant detail`}
      description={
        <>
          {tenant.legalName} · <Status value={tenant.operatingStatus} /> ·{" "}
          <Status value={tenant.provisioningStatus} />
        </>
      }
      actions={
        <Button variant="secondary" compact onClick={onClose}>
          Close detail
        </Button>
      }
    >
      <dl className="details-grid">
        <div>
          <dt>Tenant</dt>
          <dd>
            <code>{tenant.id}</code>
          </dd>
        </div>
        <div>
          <dt>Slug</dt>
          <dd>{tenant.slug ?? "Not reserved"}</dd>
        </div>
        <div>
          <dt>Allocated URL</dt>
          <dd>{tenant.url ?? "No hostname assigned"}</dd>
        </div>
        <div>
          <dt>Facilities</dt>
          <dd>{tenant.facilitiesCount}</dd>
        </div>
        <div>
          <dt>Provisioned</dt>
          <dd>
            <Time value={tenant.provisionedAt} />
          </dd>
        </div>
        <div>
          <dt>Suspended</dt>
          <dd>
            <Time value={tenant.suspendedAt} />
          </dd>
        </div>
        <div>
          <dt>Version</dt>
          <dd>{tenant.version}</dd>
        </div>
      </dl>

      {tenant.url && (
        <p className="caption muted">
          The allocated URL is not evidence the host is live. DNS, TLS and the
          app check below are the only provisioning evidence.
        </p>
      )}

      {receiptState && (
        <div className="callout" role="status">
          <div>
            <strong>Command accepted.</strong>
            <p>
              {receiptState.slug ?? "no slug"} ·{" "}
              {receiptState.url ?? "no allocated URL"} ·{" "}
              <Status value={receiptState.provisioningStatus} /> · version{" "}
              {receiptState.version}
            </p>
          </div>
        </div>
      )}

      <section className="stack gap-8">
        <h3>Provisioning evidence</h3>
        <dl className="details-grid">
          <div>
            <dt>DNS</dt>
            <dd>
              <Status value={tenant.provisioning.dns} />
            </dd>
          </div>
          <div>
            <dt>TLS</dt>
            <dd>
              <Status value={tenant.provisioning.tls} />
            </dd>
          </div>
          <div>
            <dt>App</dt>
            <dd>
              <Status value={tenant.provisioning.app} />
            </dd>
          </div>
          <div>
            <dt>Last checked</dt>
            <dd>
              <Time value={tenant.provisioning.lastCheckedAt} />
            </dd>
          </div>
          <div>
            <dt>Last error</dt>
            <dd>{tenant.provisioning.lastError ?? "None"}</dd>
          </div>
        </dl>
        {canProvision && (
          <form
            className="stack gap-8"
            onSubmit={(event) => {
              event.preventDefault();
              if (!reason.trim()) return;
              void run({
                path: `${base}/provisioning-checks`,
                method: "POST",
                version,
                body: { reason: reason.trim() },
              });
            }}
          >
            <Field label="Reason for provisioning check">
              <Textarea
                required
                minLength={3}
                maxLength={1024}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
            <Button
              type="submit"
              variant="secondary"
              disabled={command.isPending}
            >
              {command.isPending ? "Checking…" : "Check DNS, TLS and app"}
            </Button>
          </form>
        )}
        <InlineError error={command.error} />
        {tenant.provisioningStatus === "MANUAL_REQUIRED" && (
          <div className="callout callout-warning">
            <div>
              <strong>Operator action required</strong>
              <p>
                Hosted DNS and TLS remain a release gate. Follow{" "}
                <code>docs/hosts-and-environments.md</code> and{" "}
                <code>docs/contracts/tenant-control-plane.md</code>: confirm the
                authorized environment and wildcard ingress target, verify the
                DNS-01 owner and certificate expiry alert, check DNS/TLS/app
                reachability, then rerun these backend checks. Use the local
                HTTPS rehearsal only until a hosted staging environment is
                supplied.
              </p>
            </div>
          </div>
        )}
      </section>

      {tenant.initialAdmin && (
        <section className="stack gap-8">
          <h3>First administrator</h3>
          <dl className="details-grid">
            <div>
              <dt>User</dt>
              <dd>
                <code>{tenant.initialAdmin.userId}</code>
              </dd>
            </div>
            <div>
              <dt>Membership</dt>
              <dd>
                <Status value={tenant.initialAdmin.membershipStatus} />
              </dd>
            </div>
            <div>
              <dt>Assignment</dt>
              <dd>
                <Status value={tenant.initialAdmin.assignmentStatus} />
              </dd>
            </div>
            <div>
              <dt>Assignment expires</dt>
              <dd>
                <Time value={tenant.initialAdmin.assignmentExpiresAt} />
              </dd>
            </div>
            <div>
              <dt>Credential</dt>
              <dd>
                <Status value={tenant.initialAdmin.credentialStatus} />
              </dd>
            </div>
            <div>
              <dt>Credential expires</dt>
              <dd>
                <Time value={tenant.initialAdmin.credentialExpiresAt} />
              </dd>
            </div>
          </dl>
          <p className="caption muted">
            The bootstrap assignment is not self-renewing. Add a second Facility
            Administrator before it expires; this console has no renewal
            endpoint.
          </p>
          {canManage && (
            <div className="stack gap-8">
              <Field
                label="First administrator login identifier (optional)"
                hint="Supply an email, phone, or username if the applicant has no login identifier on file."
              >
                <Input
                  value={identifier}
                  maxLength={320}
                  autoComplete="off"
                  onChange={(event) => setIdentifier(event.target.value)}
                />
              </Field>
              <Field
                label="Reason for bootstrap credential issuance"
                hint="The invitation token is shown only once. The receipt is not retrievable later."
              >
                <Textarea
                  required
                  minLength={3}
                  maxLength={500}
                  value={reason}
                  onChange={(event) => setReason(event.target.value)}
                />
              </Field>
              <Button
                variant="secondary"
                disabled={bootstrapBusy || reason.trim().length < 3}
                onClick={() => void bootstrap()}
              >
                {bootstrapBusy ? "Issuing…" : "Issue one-time credential"}
              </Button>
              <InlineError error={bootstrapError} />
              {showInvitation && invitation && !invitationExpired && (
                <div className="callout callout-warning" role="alert">
                  <div>
                    <strong>Shown once. Copy it now.</strong>
                    <p>
                      User <code>{invitation.userId}</code> · expires{" "}
                      {formatDateTime(invitation.expiresAt)}
                    </p>
                    {invitation.invitationToken ? (
                      <>
                        <code className="secret">
                          {invitation.invitationToken}
                        </code>
                        {tenant.url && (
                          <Button
                            variant="secondary"
                            compact
                            onClick={async () => {
                              const token = invitation.invitationToken;
                              if (
                                !token ||
                                !tenant.url ||
                                Date.parse(invitation.expiresAt) <= Date.now()
                              )
                                return;
                              try {
                                await navigator.clipboard.writeText(
                                  `${new URL(tenant.url).origin}/onboarding?token=${encodeURIComponent(token)}`,
                                );
                                setCopyStatus("Onboarding link copied.");
                              } catch {
                                setCopyStatus(
                                  "Copy the token and open this hospital's onboarding page.",
                                );
                              }
                            }}
                          >
                            Copy administrator onboarding link
                          </Button>
                        )}
                        <span role="status">{copyStatus}</span>
                      </>
                    ) : (
                      <p>
                        The server returned a receipt without a new token. A
                        credential was already issued for this user.
                      </p>
                    )}
                    <Button
                      variant="secondary"
                      compact
                      onClick={() => {
                        setInvitation(null);
                        setShowInvitation(false);
                      }}
                    >
                      Hide credential
                    </Button>
                  </div>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {canManage && (
        <section className="stack gap-8">
          <h3>Names</h3>
          <div className="grid-two">
            <Field label="Legal name">
              <Input
                value={names.legalName}
                minLength={2}
                maxLength={256}
                onChange={(event) =>
                  setNames((prev) => ({
                    ...prev,
                    legalName: event.target.value,
                  }))
                }
              />
            </Field>
            <Field label="Display name">
              <Input
                value={names.displayName}
                minLength={2}
                maxLength={160}
                onChange={(event) =>
                  setNames((prev) => ({
                    ...prev,
                    displayName: event.target.value,
                  }))
                }
              />
            </Field>
          </div>
          <Field label="Reason">
            <Textarea
              required
              minLength={3}
              maxLength={1024}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <Button
            variant="secondary"
            disabled={command.isPending || reason.trim().length < 3}
            onClick={() =>
              void run({
                path: base,
                method: "PATCH",
                version,
                body: { reason: reason.trim(), ...names },
              })
            }
          >
            Save names
          </Button>
        </section>
      )}

      {canProvision && (
        <section className="stack gap-8">
          <h3>Subdomain</h3>
          <p className="caption muted">
            One non-reserved lowercase DNS label. The slug becomes immutable
            once the tenant is active; existing tenants keep their hostname.
          </p>
          <Field
            label="Slug"
            error={
              slug && !slugResult.success
                ? (slugResult.error.issues[0]?.message ?? "Invalid slug.")
                : ""
            }
          >
            <Input
              value={slug}
              pattern="(?!.*--)[a-z0-9][a-z0-9-]{1,61}[a-z0-9]"
              minLength={3}
              maxLength={63}
              autoComplete="off"
              disabled={tenant.provisionedAt !== null}
              onChange={(event) => setSlug(event.target.value)}
              aria-invalid={slug.length > 0 && !slugResult.success}
            />
          </Field>
          {slugResult.success && (
            <p className="caption">
              Allocated hostname:{" "}
              <code>
                https://{slugResult.data}.{rootDomain}
              </code>
            </p>
          )}
          <div className="form-actions">
            <Button
              variant="secondary"
              disabled={
                tenant.provisionedAt !== null ||
                command.isPending ||
                !slugResult.success ||
                reason.trim().length < 3
              }
              onClick={() =>
                void run({
                  path: `${base}/slug`,
                  method: "PUT",
                  version,
                  body: { reason: reason.trim(), slug: slug.trim() },
                })
              }
            >
              Save slug
            </Button>
          </div>
        </section>
      )}

      {canBrand && (
        <section className="stack gap-8">
          <h3>Branding</h3>
          <p className="caption muted">
            A full replacement. Clear a field to remove its override and inherit
            the RESQ default. The preview uses the same public branding checks
            as the hospital login.
          </p>
          <div className="grid-two">
            <div className="stack gap-8">
              {(
                [
                  ["displayName", "Display name", 160, "text"],
                  ["logoUrl", "Logo URL (HTTPS)", 512, "url"],
                  ["primaryColor", "Primary colour", 7, "text"],
                  ["accentColor", "Accent colour", 7, "text"],
                  ["supportEmail", "Support email", 254, "email"],
                  ["supportPhone", "Support phone (E.164)", 16, "tel"],
                ] as const
              ).map(([key, label, maxLength, type]) => (
                <Field key={key} label={label} error={brandingError(key)}>
                  <Input
                    type={type}
                    value={branding[key] ?? ""}
                    maxLength={maxLength}
                    onChange={(event) =>
                      setBranding((prev) => ({
                        ...prev,
                        [key]: event.target.value,
                      }))
                    }
                  />
                </Field>
              ))}
              <Field
                label="Login message"
                error={brandingError("loginMessage")}
              >
                <Textarea
                  maxLength={settings.limits?.loginMessageMaxLength ?? 500}
                  value={branding.loginMessage ?? ""}
                  onChange={(event) =>
                    setBranding((prev) => ({
                      ...prev,
                      loginMessage: event.target.value,
                    }))
                  }
                />
              </Field>
            </div>
            <LoginBrandingPreview branding={brandingPreview} />
          </div>
          <Button
            variant="secondary"
            disabled={
              command.isPending ||
              reason.trim().length < 3 ||
              !brandingResult.success
            }
            onClick={() => {
              if (!brandingResult.success) return;
              void run({
                path: `${base}/branding`,
                method: "PUT",
                version,
                body: { reason: reason.trim(), branding: brandingResult.data },
              });
            }}
          >
            Replace branding
          </Button>
        </section>
      )}

      {canManage && (
        <section className="stack gap-8">
          <h3>Settings</h3>
          <p className="caption muted">
            A full replacement. Omitted values revert to the platform default.
          </p>
          <div className="grid-two">
            <Field label="Timezone">
              <Input
                value={settings.timezone ?? ""}
                maxLength={100}
                onChange={(event) =>
                  setSettings((prev) => ({
                    ...prev,
                    timezone: event.target.value,
                  }))
                }
              />
            </Field>
            <Field label="Locale">
              <NativeSelect
                value={settings.locale ?? ""}
                onChange={(event) =>
                  setSettings((prev) => ({
                    ...prev,
                    locale: (event.target.value || undefined) as
                      | "en-NP"
                      | "ne-NP"
                      | undefined,
                  }))
                }
              >
                <option value="">Default</option>
                <option value="en-NP">English (Nepal)</option>
                <option value="ne-NP">Nepali (Nepal)</option>
              </NativeSelect>
            </Field>
            <Field label="Login message maximum length">
              <Input
                type="number"
                min={1}
                max={500}
                value={settings.limits?.loginMessageMaxLength ?? ""}
                onChange={(event) =>
                  setSettings((prev) => ({
                    ...prev,
                    limits: {
                      loginMessageMaxLength: event.target.value
                        ? Number(event.target.value)
                        : undefined,
                    },
                  }))
                }
              />
            </Field>
          </div>
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={settings.features?.customLoginMessage ?? true}
              onChange={(event) =>
                setSettings((prev) => ({
                  ...prev,
                  features: { customLoginMessage: event.target.checked },
                }))
              }
            />
            Allow the tenant login message
          </label>
          <Button
            variant="secondary"
            disabled={command.isPending || reason.trim().length < 3}
            onClick={() => {
              const payload = {
                ...(settings.timezone ? { timezone: settings.timezone } : {}),
                ...(settings.locale ? { locale: settings.locale } : {}),
                ...(settings.features ? { features: settings.features } : {}),
                ...(settings.limits?.loginMessageMaxLength
                  ? { limits: settings.limits }
                  : {}),
              };
              void run({
                path: `${base}/settings`,
                method: "PUT",
                version,
                body: { reason: reason.trim(), settings: payload },
              });
            }}
          >
            Replace settings
          </Button>
        </section>
      )}

      {canSuspend && (
        <section className="stack gap-8">
          <h3>Suspension</h3>
          <p className="caption muted">
            Confirmed suspension blocks hospital access, including existing
            sessions, and changes public hospital resolution to a suspended
            response. A request takes effect only after a different authorized
            operator confirms it. Confirmed reactivation restores access after a
            recent successful provisioning check.
          </p>
          {change && (
            <div className="callout callout-warning">
              <div>
                <strong>
                  {change.action === "SUSPEND" ? "Suspension" : "Reactivation"}{" "}
                  {change.status.toLowerCase()}
                </strong>
                <p>
                  Initiated by <code>{change.initiatedBy}</code> on{" "}
                  {formatDateTime(change.initiatedAt)}.{" "}
                  {change.initiatingReason ??
                    "Reason is restricted by your grant."}
                </p>
                <p className="caption">
                  A different operator whose grant includes tenant.suspend must
                  confirm. The initiator cannot confirm their own request.
                </p>
              </div>
            </div>
          )}
          <Field label="Reason">
            <Textarea
              required
              minLength={3}
              maxLength={1024}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <div className="form-actions">
            {active && !pendingSuspension && (
              <ConfirmAction
                label="Initiate suspension"
                resource={tenant.displayName}
                consequence="This records a suspension request. A different authorized operator must confirm before hospital access and existing sessions are blocked and the public hospital address reports suspension."
                reason={reason.trim()}
                disabled={command.isPending || reason.trim().length < 3}
                onConfirm={() =>
                  void run({
                    path: `${base}/suspensions`,
                    method: "POST",
                    version,
                    body: { reason: reason.trim() },
                  })
                }
              />
            )}
            {pendingSuspension && (
              <ConfirmAction
                label="Confirm suspension"
                resource={tenant.displayName}
                consequence="This applies the pending suspension immediately. Hospital access and existing sessions will be blocked, and the public hospital address will report suspension."
                reason={reason.trim()}
                disabled={
                  command.isPending ||
                  reason.trim().length < 3 ||
                  change.initiatedBy === access.userId
                }
                onConfirm={() =>
                  void run({
                    path: `${base}/suspensions`,
                    method: "POST",
                    version,
                    body: { reason: reason.trim(), requestId: change.id },
                  })
                }
              />
            )}
            {tenant.operatingStatus === "SUSPENDED" && !pendingReactivation && (
              <ConfirmAction
                label="Initiate reactivation"
                resource={tenant.displayName}
                consequence="This records a reactivation request. Hospital access stays blocked until a different authorized operator confirms after a recent successful provisioning check."
                reason={reason.trim()}
                danger={false}
                disabled={command.isPending || reason.trim().length < 3}
                onConfirm={() =>
                  void run({
                    path: `${base}/reactivations`,
                    method: "POST",
                    version,
                    body: { reason: reason.trim() },
                  })
                }
              />
            )}
            {pendingReactivation && (
              <ConfirmAction
                label="Confirm reactivation"
                resource={tenant.displayName}
                consequence="This applies the pending reactivation and restores hospital access and public resolution if the server accepts the recent provisioning evidence. Existing membership and permission checks still apply."
                reason={reason.trim()}
                danger={false}
                disabled={
                  command.isPending ||
                  reason.trim().length < 3 ||
                  change.initiatedBy === access.userId
                }
                onConfirm={() =>
                  void run({
                    path: `${base}/reactivations`,
                    method: "POST",
                    version,
                    body: { reason: reason.trim(), requestId: change.id },
                  })
                }
              />
            )}
          </div>
          <p className="caption muted">
            Reactivation requires a successful post-suspension provisioning
            check within 15 minutes. If the server rejects this request, run the
            provisioning check and retry; the console will not simulate success.
          </p>
          {actionError && (
            <p className="inline-error" role="alert">
              {actionError}
            </p>
          )}
          <InlineError error={command.error} />
        </section>
      )}
    </Panel>
  );
}

const tenantFilters = z.object({ status: z.enum(["", ...statuses]).catch("") });

export function Tenants() {
  const access = useConsoleAccess();
  const can = usePermission();
  const [{ status }, setFilters] = useUrlFilters(tenantFilters);
  const [selected, setSelected] = useState<string | null>(null);
  const allowed = can("tenant.read");
  const { query, rows } = usePaged("tenants", "/authority/tenants", summary, {
    enabled: allowed,
    params: status ? { status } : {},
  });
  const tenant = useQuery({
    queryKey: queryKey(access.scope, "tenant", selected),
    queryFn: ({ signal }) => {
      if (selected === null) throw new Error("No tenant selected.");
      return requestData(
        `/authority/tenants/${encodeURIComponent(selected)}`,
        detail,
        { scope: access.scope, signal },
      );
    },
    enabled: allowed && selected !== null,
    retry: false,
  });
  if (!allowed) return <NoAccess what="the tenant registry permission" />;
  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="SAAS CONTROL PLANE"
        title="Tenant registry"
        description="Provisioned hospitals, their allocated hostnames, provisioning evidence, and lifecycle state. The registry never reports a host as live without a passed check."
      />
      <Panel
        title="Hospitals"
        description="Cursor pages are loaded on demand. The loaded count is not an aggregate total."
      >
        <div className="toolbar">
          <Field label="Provisioning status">
            <NativeSelect
              value={status}
              onChange={(event) => {
                setFilters({
                  status: tenantFilters.shape.status.parse(event.target.value),
                });
                setSelected(null);
              }}
            >
              <option value="">All statuses</option>
              {statuses.map((value) => (
                <option key={value} value={value}>
                  {value.replaceAll("_", " ")}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Button
            variant="secondary"
            onClick={() => void query.refetch()}
            disabled={query.isFetching}
          >
            Refresh
          </Button>
        </div>
        <PagedTable
          query={query}
          rows={rows}
          caption="Tenants"
          empty={
            <EmptyState
              title="No tenants in this view"
              description="Approved provider applications create tenants here."
            />
          }
          columns={[
            {
              heading: "Hospital",
              cell: (row) => (
                <button
                  type="button"
                  className="link-button"
                  onClick={() => setSelected(row.id)}
                >
                  {row.displayName}
                </button>
              ),
            },
            { heading: "Legal name", cell: (row) => row.legalName },
            {
              heading: "Slug",
              cell: (row) => <code>{row.slug ?? "—"}</code>,
            },
            {
              heading: "Status",
              cell: (row) => <Status value={row.operatingStatus} />,
            },
            {
              heading: "Provisioning",
              cell: (row) => <Status value={row.provisioningStatus} />,
            },
            { heading: "Version", cell: (row) => row.version },
          ]}
        />
      </Panel>
      {selected && tenant.isPending && <Loading label="Loading tenant" />}
      {selected && tenant.isError && (
        <Problem error={tenant.error} retry={() => void tenant.refetch()} />
      )}
      {selected && tenant.data && !tenant.isError && (
        <TenantDetail
          key={tenant.data.id}
          tenant={tenant.data}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}
