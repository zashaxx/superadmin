"use client";

import { PlatformHeading } from "./PlatformShell";
import { facility, provider } from "./registry-contracts";
import { PagedTable, Panel, Status, usePaged, usePermission } from "./shared";

export function Registry() {
  const can = usePermission();
  const canProviders = can("provider.read");
  const canFacilities = can("facility.read");
  const providers = usePaged("providers", "/authority/providers", provider, {
    enabled: canProviders,
  });
  const facilities = usePaged("facilities", "/authority/facilities", facility, {
    enabled: canFacilities,
  });
  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="REGISTRY"
        title="Providers and facilities"
        description="Read-only registry across the selected authority grant. These lists are cursor-paginated by the server and do not imply an aggregate total."
      />
      {canProviders && (
        <Panel title="Providers">
          <PagedTable
            query={providers.query}
            rows={providers.rows}
            caption="Providers"
            empty={
              <p className="muted">No providers are visible to this grant.</p>
            }
            columns={[
              { heading: "Display name", cell: (row) => row.displayName },
              { heading: "Legal name", cell: (row) => row.legalName },
              {
                heading: "Registration",
                cell: (row) => (
                  <code>{row.registrationNumber ?? "Not recorded"}</code>
                ),
              },
              {
                heading: "Status",
                cell: (row) => <Status value={row.operatingStatus} />,
              },
              { heading: "Version", cell: (row) => row.version },
            ]}
          />
        </Panel>
      )}
      {canFacilities && (
        <Panel title="Facilities">
          <PagedTable
            query={facilities.query}
            rows={facilities.rows}
            caption="Facilities"
            empty={
              <p className="muted">No facilities are visible to this grant.</p>
            }
            columns={[
              { heading: "Name", cell: (row) => row.name },
              { heading: "Type", cell: (row) => row.facilityType },
              {
                heading: "Phone",
                cell: (row) => row.publicPhone ?? "—",
              },
              {
                heading: "Status",
                cell: (row) => <Status value={row.operatingStatus} />,
              },
              {
                heading: "Tenant",
                cell: (row) => <code>{row.tenantId}</code>,
              },
            ]}
          />
        </Panel>
      )}
      {!canProviders && !canFacilities && (
        <Panel title="Registry unavailable">
          <p>
            Your authority grant does not include provider or facility read.
          </p>
        </Panel>
      )}
      <Panel title="Contract note">
        <p>
          Update and detail endpoints for the provider/facility registry are not
          exposed. This screen is deliberately read-only; it does not fabricate
          editing capabilities.
        </p>
      </Panel>
    </div>
  );
}
