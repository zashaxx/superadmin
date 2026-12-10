"use client";

import { z } from "zod";
import { Button, Field, Input, NativeSelect } from "@/components/ui";
import { useUrlFilters } from "@/lib/navigation/use-url-filters";
import { PlatformHeading } from "./PlatformShell";
import {
  at,
  NoAccess,
  PagedTable,
  Panel,
  Status,
  Time,
  usePaged,
  usePermission,
  uuid,
} from "./shared";

const event = z.looseObject({
  id: uuid,
  occurredAt: at,
  actorType: z.enum(["USER", "WORKLOAD", "SYSTEM_POLICY", "BREAK_GLASS"]),
  actorId: uuid.nullable(),
  action: z.string(),
  resourceType: z.string(),
  resourceId: uuid.nullable(),
  outcome: z.enum(["ALLOWED", "DENIED", "FAILED"]),
});

const auditFilters = z.object({
  outcome: z.enum(["", "ALLOWED", "DENIED", "FAILED"]).catch(""),
  actorId: z.string().max(128).catch(""),
  action: z.string().max(200).catch(""),
  resourceType: z.string().max(200).catch(""),
  from: z.string().max(40).catch(""),
  to: z.string().max(40).catch(""),
});

export function Audit() {
  const can = usePermission();
  const [filters, setFilters] = useUrlFilters(auditFilters);
  const allowed = can("audit.read");
  const fromTime = filters.from ? Date.parse(filters.from) : null;
  const toTime = filters.to ? Date.parse(filters.to) : null;
  const datesValid =
    (fromTime === null || Number.isFinite(fromTime)) &&
    (toTime === null || Number.isFinite(toTime)) &&
    (fromTime === null || toTime === null || fromTime <= toTime);
  const actorValid =
    filters.actorId === "" || uuid.safeParse(filters.actorId).success;
  const params: Record<string, string | undefined> = {
    outcome: filters.outcome || undefined,
    actorId: filters.actorId || undefined,
    action: filters.action || undefined,
    resourceType: filters.resourceType || undefined,
    from:
      fromTime !== null && Number.isFinite(fromTime)
        ? new Date(fromTime).toISOString()
        : undefined,
    to:
      toTime !== null && Number.isFinite(toTime)
        ? new Date(toTime).toISOString()
        : undefined,
  };
  const { query, rows } = usePaged(
    "audit-events",
    "/authority/audit-events",
    event,
    { enabled: allowed && datesValid && actorValid, params },
  );
  if (!allowed) return <NoAccess what="the audit read permission" />;
  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="AUDIT"
        title="Authority audit trail"
        description="Immutable events within the selected authority grant. Payloads and personal data are not rendered. Export remains unavailable because no export endpoint is delivered."
      />
      <Panel title="Filters">
        <div className="grid-two">
          <Field label="Outcome">
            <NativeSelect
              value={filters.outcome}
              onChange={(event) =>
                setFilters((prev) => ({
                  ...prev,
                  outcome: auditFilters.shape.outcome.parse(event.target.value),
                }))
              }
            >
              <option value="">All outcomes</option>
              <option value="ALLOWED">Allowed</option>
              <option value="DENIED">Denied</option>
              <option value="FAILED">Failed</option>
            </NativeSelect>
          </Field>
          <Field label="Action">
            <Input
              value={filters.action}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, action: event.target.value }))
              }
              placeholder="e.g. tenant.branding.replace"
            />
          </Field>
          <Field label="Actor user ID">
            <Input
              value={filters.actorId}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, actorId: event.target.value }))
              }
            />
          </Field>
          <Field label="Resource type">
            <Input
              value={filters.resourceType}
              onChange={(event) =>
                setFilters((prev) => ({
                  ...prev,
                  resourceType: event.target.value,
                }))
              }
            />
          </Field>
          <Field label="From">
            <Input
              type="datetime-local"
              value={filters.from}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, from: event.target.value }))
              }
            />
          </Field>
          <Field label="To">
            <Input
              type="datetime-local"
              value={filters.to}
              onChange={(event) =>
                setFilters((prev) => ({ ...prev, to: event.target.value }))
              }
            />
          </Field>
        </div>
        {!datesValid && (
          <p className="inline-error" role="alert">
            Enter valid dates with the end at or after the start.
          </p>
        )}
        {!actorValid && (
          <p className="inline-error" role="alert">
            Enter a valid actor UUID.
          </p>
        )}
        <div className="form-actions">
          <Button
            variant="secondary"
            onClick={() =>
              setFilters({
                outcome: "",
                actorId: "",
                action: "",
                resourceType: "",
                from: "",
                to: "",
              })
            }
          >
            Clear filters
          </Button>
          <Button
            variant="secondary"
            disabled={query.isFetching || !datesValid || !actorValid}
            onClick={() => void query.refetch()}
          >
            Apply filters
          </Button>
          <Button
            variant="ghost"
            disabled
            title="No audit export endpoint is available"
          >
            Export unavailable
          </Button>
        </div>
      </Panel>
      <Panel title="Events">
        <PagedTable
          query={query}
          rows={rows}
          caption="Audit events"
          empty={<p className="muted">No audit events match these filters.</p>}
          columns={[
            {
              heading: "Occurred",
              cell: (row) => <Time value={row.occurredAt} />,
            },
            {
              heading: "Actor",
              cell: (row) => (
                <>
                  {row.actorType}
                  {row.actorId && (
                    <>
                      {" "}
                      <code>{row.actorId}</code>
                    </>
                  )}
                </>
              ),
            },
            { heading: "Action", cell: (row) => <code>{row.action}</code> },
            {
              heading: "Resource",
              cell: (row) => (
                <>
                  {row.resourceType}
                  {row.resourceId && (
                    <>
                      {" "}
                      <code>{row.resourceId}</code>
                    </>
                  )}
                </>
              ),
            },
            {
              heading: "Outcome",
              cell: (row) => <Status value={row.outcome} />,
            },
          ]}
        />
      </Panel>
    </div>
  );
}
