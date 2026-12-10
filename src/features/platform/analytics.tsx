"use client";

import Link from "next/link";
import { useMemo } from "react";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { Card, EmptyState } from "@/components/ui";
import { usePermission } from "@/features/platform/shared";
import { PlatformHeading } from "./PlatformShell";
import { Loading, Panel, Problem, usePaged } from "./shared";

// Lightweight aggregates from existing endpoints — no dedicated analytics API.
const application = z.looseObject({
  id: z.uuid(),
  status: z.string(),
  submittedAt: z.iso.datetime({ offset: true }).nullable(),
});
const grant = z.looseObject({
  id: z.uuid(),
  level: z.string(),
  status: z.string(),
  expiresAt: z.iso.datetime({ offset: true }),
});
const tenant = z.looseObject({
  id: z.uuid(),
  provisioningStatus: z.string(),
  slug: z.string().nullable(),
});

function CountCard({
  title,
  value,
  detail,
  href,
}: {
  title: string;
  value: number | "--";
  detail: string;
  href?: string;
}) {
  return (
    <Card className="stack gap-8">
      <p className="caption muted">{title}</p>
      {typeof value === "number" ? (
        <p className="text-2xl font-semibold">{value.toLocaleString()}</p>
      ) : (
        <p className="text-2xl font-semibold muted">--</p>
      )}
      <p className="caption muted">{detail}</p>
      {href && (
        <Link href={href} className="link-button">
          Open view
        </Link>
      )}
    </Card>
  );
}

export function PlatformAnalytics() {
  const access = useConsoleAccess();
  const can = usePermission();
  const platform = access.grant?.level === "PLATFORM";

  const apps = usePaged(
    "analytics-applications",
    "/authority/provider-applications",
    application,
    {
      enabled: can("provider.review"),
    },
  );
  const grants = usePaged("analytics-grants", "/authority/grants", grant, {
    enabled: platform && can("access.authority.grant"),
  });
  const tenants = usePaged("analytics-tenants", "/authority/tenants", tenant, {
    enabled: platform && can("tenant.read"),
  });

  const loading =
    apps.query.isPending || grants.query.isPending || tenants.query.isPending;
  const error =
    apps.query.isError || grants.query.isError || tenants.query.isError;

  const appData = apps.rows ?? [];
  const grantData = grants.rows ?? [];
  const tenantData = tenants.rows ?? [];

  const aggregates = useMemo(() => {
    const byStatus: Record<string, number> = {};
    for (const app of appData)
      byStatus[app.status] = (byStatus[app.status] ?? 0) + 1;

    const byLevel: Record<string, number> = {};
    for (const g of grantData) byLevel[g.level] = (byLevel[g.level] ?? 0) + 1;

    const byProvisioning: Record<string, number> = {};
    for (const t of tenantData)
      byProvisioning[t.provisioningStatus] =
        (byProvisioning[t.provisioningStatus] ?? 0) + 1;

    return { byStatus, byLevel, byProvisioning };
  }, [appData, grantData, tenantData]);

  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="PLATFORM ANALYTICS"
        title="Platform overview"
        description="Aggregated counts from applications, tenants, and authority grants within your selected grant scope. Counts describe pages loaded in this browser; they are not platform-wide totals."
      />

      {loading && <Loading label="Loading platform analytics" />}

      {error && (
        <Problem
          error={error as unknown}
          retry={() => void apps.query.refetch()}
        />
      )}

      {!loading && !error && (
        <>
          <div className="grid gap-8 md:grid-cols-2 lg:grid-cols-4">
            <CountCard
              title="Provider applications"
              value={appData.length}
              detail="Submitted applications across all statuses"
              href="/platform/applications"
            />
            <CountCard
              title="Authority grants"
              value={platform ? grantData.length : "--"}
              detail={
                platform
                  ? "Active grants under your scope"
                  : "Not available at province level"
              }
              href="/platform/grants"
            />
            <CountCard
              title="Tenants"
              value={platform ? tenantData.length : "--"}
              detail={
                platform
                  ? "Provisioned and suspended tenants"
                  : "Not available at province level"
              }
              href="/platform/tenants"
            />
            <CountCard
              title="Active applications"
              value={
                appData.filter(
                  (a) =>
                    a.status === "SUBMITTED" || a.status === "PROVINCE_REVIEW",
                ).length
              }
              detail="Awaiting provincial review or decision"
              href="/platform/applications"
            />
          </div>

          <Panel title="Applications by status">
            {Object.entries(aggregates.byStatus).length === 0 ? (
              <EmptyState
                title="No applications"
                description="No provider applications have been loaded yet."
              />
            ) : (
              <div className="stack gap-4">
                {Object.entries(aggregates.byStatus)
                  .sort(([, a], [, b]) => (b as number) - (a as number))
                  .map(([status, count]) => (
                    <div
                      key={status}
                      className="flex justify-between items-center p-3 border rounded"
                    >
                      <span className="text-sm">
                        {status.replace(/_/g, " ").toLowerCase()}
                      </span>
                      <span className="text-sm font-medium">{count}</span>
                    </div>
                  ))}
              </div>
            )}
          </Panel>

          {platform && (
            <>
              <Panel title="Grants by level">
                {Object.entries(aggregates.byLevel).length === 0 ? (
                  <EmptyState
                    title="No grants"
                    description="No authority grants have been loaded yet."
                  />
                ) : (
                  <div className="stack gap-4">
                    {Object.entries(aggregates.byLevel)
                      .sort(([, a], [, b]) => (b as number) - (a as number))
                      .map(([level, count]) => (
                        <div
                          key={level}
                          className="flex justify-between items-center p-3 border rounded"
                        >
                          <span className="text-sm">{level.toLowerCase()}</span>
                          <span className="text-sm font-medium">{count}</span>
                        </div>
                      ))}
                  </div>
                )}
              </Panel>

              <Panel title="Tenants by provisioning status">
                {Object.entries(aggregates.byProvisioning).length === 0 ? (
                  <EmptyState
                    title="No tenants"
                    description="No tenants have been loaded yet."
                  />
                ) : (
                  <div className="stack gap-4">
                    {Object.entries(aggregates.byProvisioning)
                      .sort(([, a], [, b]) => (b as number) - (a as number))
                      .map(([status, count]) => (
                        <div
                          key={status}
                          className="flex justify-between items-center p-3 border rounded"
                        >
                          <span className="text-sm">
                            {status.toLowerCase()}
                          </span>
                          <span className="text-sm font-medium">{count}</span>
                        </div>
                      ))}
                  </div>
                )}
              </Panel>
            </>
          )}
        </>
      )}
    </div>
  );
}
