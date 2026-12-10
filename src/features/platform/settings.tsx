"use client";

import { useMemo } from "react";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { EmptyState } from "@/components/ui";
import { PlatformHeading } from "./PlatformShell";
import { Panel } from "./shared";

export function PlatformSettings() {
  const access = useConsoleAccess();
  const grant = access.grant;

  const envVars = useMemo(() => {
    const shown: Array<{ label: string; value: string }> = [];
    const api = process.env.NEXT_PUBLIC_API_BASE_URL;
    const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN;
    const platformHost = process.env.NEXT_PUBLIC_PLATFORM_HOST;
    const demo = process.env.NEXT_PUBLIC_DEMO_MODE;
    const support = process.env.NEXT_PUBLIC_SUPPORT_URL;
    if (api) shown.push({ label: "API base URL", value: api });
    if (root) shown.push({ label: "Root domain", value: root });
    if (platformHost)
      shown.push({ label: "Platform host", value: platformHost });
    if (demo !== undefined) shown.push({ label: "Demo mode", value: demo });
    if (support) shown.push({ label: "Support URL", value: support });
    return shown;
  }, []);

  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="PLATFORM SETTINGS"
        title="Platform configuration"
        description="Read-only environment configuration visible to platform operators. Tenant-level branding and settings are managed per tenant on the Tenants page."
      />

      <Panel title="Environment configuration">
        {envVars.length === 0 ? (
          <EmptyState
            title="No environment variables"
            description="No environment variables are exposed to the browser."
          />
        ) : (
          <dl className="details-grid stack gap-8">
            {envVars.map(({ label, value }) => (
              <div
                key={label}
                className="flex justify-between items-baseline p-3 border rounded"
              >
                <span className="text-sm">{label}</span>
                <code className="text-sm">{value}</code>
              </div>
            ))}
          </dl>
        )}
      </Panel>

      <Panel title="Grant scope">
        {grant ? (
          <dl className="details-grid stack gap-8">
            <div className="flex justify-between items-baseline p-3 border rounded">
              <span className="text-sm">Grant level</span>
              <span className="text-sm font-medium">{grant.level}</span>
            </div>
            <div className="flex justify-between items-baseline p-3 border rounded">
              <span className="text-sm">Purpose</span>
              <span className="text-sm">
                {grant.purpose ?? "Not specified"}
              </span>
            </div>
            <div className="flex justify-between items-baseline p-3 border rounded">
              <span className="text-sm">Geography</span>
              <span className="text-sm">
                {grant.nationalScope ? "National" : "Scoped"}
              </span>
            </div>
            <div className="flex justify-between items-baseline p-3 border rounded">
              <span className="text-sm">Expires</span>
              <span className="text-sm">{grant.expiresAt}</span>
            </div>
          </dl>
        ) : (
          <EmptyState
            title="No grant selected"
            description="No authority grant is currently selected."
          />
        )}
      </Panel>

      <Panel title="Unavailable settings">
        <div className="callout callout-info">
          <p>
            The following platform-level settings are not exposed by the backend
            and are not simulated in this UI:
          </p>
          <ul className="list-disc list-inside text-sm mt-4 space-y-2">
            <li>Billing and payment configuration</li>
            <li>Subscription plan management</li>
            <li>Custom domain configuration</li>
            <li>Audit log export</li>
          </ul>
          <p className="mt-4 text-sm muted">
            These require backend capability and are documented as out of scope
            in the feature audit.
          </p>
        </div>
      </Panel>
    </div>
  );
}
