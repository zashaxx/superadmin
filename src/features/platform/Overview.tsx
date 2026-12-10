"use client";

import { ClipboardCheck, ClipboardList, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { Card, EmptyState } from "@/components/ui";
import { PlatformHeading } from "./PlatformShell";
import { Status, Time, usePaged, usePermission } from "./shared";

const application = z.looseObject({
  id: z.uuid(),
  displayName: z.string(),
  legalName: z.string(),
  status: z.string(),
  submittedAt: z.iso.datetime({ offset: true }).nullable(),
});
const grant = z.looseObject({
  id: z.uuid(),
  level: z.string(),
  purpose: z.string().optional(),
  status: z.string(),
  expiresAt: z.iso.datetime({ offset: true }),
});
const provider = z.looseObject({
  id: z.uuid(),
  displayName: z.string(),
  operatingStatus: z.string(),
  version: z.number().int().positive(),
});
const facility = z.looseObject({
  id: z.uuid(),
  name: z.string(),
  operatingStatus: z.string(),
  facilityType: z.string(),
});

function Count({
  title,
  detail,
  href,
  children,
}: {
  title: string;
  detail: string;
  href: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="stack gap-8">
      <p className="caption muted">{title}</p>
      {children}
      <p className="caption muted">{detail}</p>
      <Link href={href} className="link-button">
        Open view
      </Link>
    </Card>
  );
}

export function Overview() {
  const access = useConsoleAccess();
  const can = usePermission();
  const province = access.grant?.level === "PROVINCE";
  const applications = usePaged(
    "provider-applications",
    "/authority/provider-applications",
    application,
    {
      enabled: can("provider.review"),
    },
  );
  const grants = usePaged("grants", "/authority/grants", grant, {
    enabled: !province && can("access.authority.grant"),
  });
  const providers = usePaged("providers", "/authority/providers", provider, {
    enabled: !province && can("provider.read"),
  });
  const facilities = usePaged("facilities", "/authority/facilities", facility, {
    enabled: !province && can("facility.read"),
  });

  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="PLATFORM CONSOLE"
        title="Overview"
        description="Live queues within your selected authority grant. Counts describe only pages loaded in this browser; they are not platform-wide totals."
      />
      {province && (
        <div className="callout callout-warning">
          <ShieldCheck size={20} />
          <div>
            <strong>Provincial review workspace.</strong>
            This grant is limited to the provider review queue for its
            geography. Tenant lifecycle, authority grants, people, and audit are
            unavailable and are not shown as disabled controls.
          </div>
        </div>
      )}
      <div className="card-grid">
        {can("provider.review") && (
          <Count
            title="Onboarding queue"
            detail={`${applications.rows.length} loaded application${applications.rows.length === 1 ? "" : "s"} on this page.`}
            href="/platform/applications"
          >
            <p className="metric-value">{applications.rows.length}</p>
            {applications.rows.length ? (
              <ul className="stack gap-8">
                {applications.rows.slice(0, 3).map((row) => (
                  <li key={row.id}>
                    <Link className="link-button" href="/platform/applications">
                      {row.displayName}
                    </Link>{" "}
                    <Status value={row.status} />{" "}
                    <span className="caption muted">
                      <Time value={row.submittedAt} />
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                {applications.query.isPending
                  ? "Loading the queue…"
                  : applications.query.isError
                    ? "The queue could not be loaded."
                    : "No applications are currently in this view."}
              </p>
            )}
          </Count>
        )}
        {!province && can("access.authority.grant") && (
          <Count
            title="Authority grants"
            detail={`${grants.rows.length} loaded grant${grants.rows.length === 1 ? "" : "s"}.`}
            href="/platform/grants"
          >
            <p className="metric-value">{grants.rows.length}</p>
            {grants.rows.length ? (
              <ul className="stack gap-8">
                {grants.rows.slice(0, 3).map((row) => (
                  <li key={row.id}>
                    {row.level} · {row.purpose ?? "Purpose restricted"} ·{" "}
                    <Status value={row.status} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                {grants.query.isPending
                  ? "Loading grants…"
                  : grants.query.isError
                    ? "Grants could not be loaded."
                    : "No participated grants."}
              </p>
            )}
          </Count>
        )}
        {!province && can("provider.read") && (
          <Count
            title="Providers"
            detail={`${providers.rows.length} loaded provider${providers.rows.length === 1 ? "" : "s"}.`}
            href="/platform/registry"
          >
            <p className="metric-value">{providers.rows.length}</p>
            {providers.rows.length ? (
              <ul className="stack gap-8">
                {providers.rows.slice(0, 3).map((row) => (
                  <li key={row.id}>
                    {row.displayName} · <Status value={row.operatingStatus} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                {providers.query.isPending
                  ? "Loading registry…"
                  : providers.query.isError
                    ? "The provider registry could not be loaded."
                    : "No providers visible to this grant."}
              </p>
            )}
          </Count>
        )}
        {!province && can("facility.read") && (
          <Count
            title="Facilities"
            detail={`${facilities.rows.length} loaded facilit${facilities.rows.length === 1 ? "y" : "ies"}.`}
            href="/platform/registry"
          >
            <p className="metric-value">{facilities.rows.length}</p>
            {facilities.rows.length ? (
              <ul className="stack gap-8">
                {facilities.rows.slice(0, 3).map((row) => (
                  <li key={row.id}>
                    {row.name} · <Status value={row.operatingStatus} />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted">
                {facilities.query.isPending
                  ? "Loading facilities…"
                  : facilities.query.isError
                    ? "Facilities could not be loaded."
                    : "No facilities visible to this grant."}
              </p>
            )}
          </Count>
        )}
      </div>
      {!can("provider.review") &&
        !can("provider.read") &&
        !can("facility.read") &&
        !can("access.authority.grant") &&
        !can("tenant.read") && (
          <EmptyState
            icon={ClipboardList}
            title="No platform overview permission"
            description="Your authority grant does not include any of the read permissions used by this overview."
          />
        )}
      <Card className="stack gap-8">
        <h2 className="panel-title">What this console can do</h2>
        <p>
          Provider onboarding, tenant lifecycle, subdomain provisioning,
          branding, authority delegation, compliance review, support, and audit
          are all enforced by the server. A control appears only when the
          selected grant carries its permission and the server accepts the
          command.
        </p>
        <p className="caption muted">
          <ClipboardCheck size={14} aria-hidden /> Approval needs an independent
          provincial recommendation. Suspension and reactivation need a second
          operator.
        </p>
      </Card>
    </div>
  );
}
