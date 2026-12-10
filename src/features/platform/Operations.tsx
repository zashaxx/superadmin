"use client";

import { useState } from "react";
import { z } from "zod";
import { Button } from "@/components/ui";
import { useUrlFilters } from "@/lib/navigation/use-url-filters";
import { OperationsDetail, type OperationsSelection } from "./OperationsDetail";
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
import { TripTracking } from "./TripTracking";

const booking = z.looseObject({
  id: uuid,
  bookingReference: z.string(),
  serviceCategory: z.string(),
  urgency: z.string(),
  status: z.string(),
  version: z.number().int().positive(),
  createdAt: at,
  updatedAt: at,
});
const trip = z.looseObject({
  id: uuid,
  bookingId: uuid,
  tenantId: uuid,
  facilityId: uuid,
  status: z.string(),
  version: z.number().int().positive(),
  createdAt: at,
  updatedAt: at,
});
const incident = z.looseObject({
  id: uuid,
  incidentType: z.enum(["SOS", "SAFETY_CONCERN", "ROUTE_DEVIATION"]),
  severity: z.enum(["CRITICAL", "HIGH", "MEDIUM"]),
  status: z.enum(["OPEN", "ACKNOWLEDGED", "ESCALATED", "RESOLVED"]),
  escalationTier: z.number().int().nonnegative(),
  version: z.number().int().positive(),
  createdAt: at,
  tenantId: uuid.optional(),
});

const tabFilters = z.object({
  tab: z.enum(["bookings", "trips", "incidents"]).catch("bookings"),
});

export function Operations() {
  const can = usePermission();
  const [{ tab: selectedTab }, setFilters] = useUrlFilters(tabFilters);
  const [trackedTrip, setTrackedTrip] = useState<string | null>(null);
  const [selected, setSelected] = useState<OperationsSelection | null>(null);
  const tabs = (
    [
      { value: "bookings", label: "Bookings", permission: "booking.read" },
      { value: "trips", label: "Trips", permission: "trip.read" },
      {
        value: "incidents",
        label: "Safety incidents",
        permission: "safety.incident.read",
      },
    ] as const
  ).filter((item) => can(item.permission));
  const tab =
    tabs.find((item) => item.value === selectedTab)?.value ?? tabs[0]?.value;
  const bookings = usePaged("bookings", "/authority/bookings", booking, {
    enabled: tab === "bookings" && can("booking.read"),
  });
  const trips = usePaged("trips", "/authority/trips", trip, {
    enabled: tab === "trips" && can("trip.read"),
  });
  const incidents = usePaged(
    "safety-incidents",
    "/authority/safety-incidents",
    incident,
    { enabled: tab === "incidents" && can("safety.incident.read") },
  );
  if (!can("booking.read") && !can("trip.read") && !can("safety.incident.read"))
    return <NoAccess what="an operations read permission" />;
  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="OVERSIGHT"
        title="Operations"
        description="Read-only oversight across the selected authority grant. The platform console never mutates tenant operations."
      />
      <fieldset className="toolbar" aria-label="Operations oversight">
        {tabs.map(({ value, label }) => (
          <Button
            key={value}
            aria-pressed={tab === value}
            variant={tab === value ? "primary" : "secondary"}
            compact
            onClick={() => {
              setFilters({ tab: value });
              setSelected(null);
              setTrackedTrip(null);
            }}
          >
            {label}
          </Button>
        ))}
      </fieldset>
      {tab === "bookings" && can("booking.read") && (
        <Panel title="Bookings">
          <PagedTable
            query={bookings.query}
            rows={bookings.rows}
            caption="Bookings"
            empty={
              <p className="muted">No bookings are visible to this grant.</p>
            }
            columns={[
              {
                heading: "Reference",
                cell: (row) => (
                  <button
                    type="button"
                    className="link-button"
                    aria-label={`View bookings ${row.id}: ${row.bookingReference}`}
                    onClick={() =>
                      setSelected({ kind: "bookings", id: row.id })
                    }
                  >
                    <code>{row.bookingReference}</code>
                  </button>
                ),
              },
              { heading: "Category", cell: (row) => row.serviceCategory },
              { heading: "Urgency", cell: (row) => row.urgency },
              {
                heading: "Status",
                cell: (row) => <Status value={row.status} />,
              },
              {
                heading: "Updated",
                cell: (row) => <Time value={row.updatedAt} />,
              },
            ]}
          />
        </Panel>
      )}
      {tab === "trips" && can("trip.read") && (
        <Panel title="Trips">
          <PagedTable
            query={trips.query}
            rows={trips.rows}
            caption="Trips"
            empty={<p className="muted">No trips are visible to this grant.</p>}
            columns={[
              {
                heading: "Trip",
                cell: (row) => (
                  <div className="flex gap-8">
                    <button
                      type="button"
                      className="link-button"
                      aria-label={`View trips ${row.id}`}
                      onClick={() => setSelected({ kind: "trips", id: row.id })}
                    >
                      <code>{row.id.slice(0, 8)}</code>
                    </button>
                    {can("tracking.read") && (
                      <button
                        type="button"
                        className="link-button"
                        onClick={() => setTrackedTrip(row.id)}
                        aria-label={`Track trip ${row.id}`}
                      >
                        Track
                      </button>
                    )}
                  </div>
                ),
              },
              { heading: "Tenant", cell: (row) => <code>{row.tenantId}</code> },
              {
                heading: "Status",
                cell: (row) => <Status value={row.status} />,
              },
              {
                heading: "Updated",
                cell: (row) => <Time value={row.updatedAt} />,
              },
              { heading: "Version", cell: (row) => row.version },
            ]}
          />
        </Panel>
      )}
      {tab === "incidents" && can("safety.incident.read") && (
        <Panel title="Safety incidents">
          <PagedTable
            query={incidents.query}
            rows={incidents.rows}
            caption="Safety incidents"
            empty={
              <p className="muted">No incidents are visible to this grant.</p>
            }
            columns={[
              {
                heading: "Type",
                cell: (row) => (
                  <button
                    type="button"
                    className="link-button"
                    aria-label={`View safety-incidents ${row.id}: ${row.incidentType}`}
                    onClick={() =>
                      setSelected({ kind: "safety-incidents", id: row.id })
                    }
                  >
                    {row.incidentType}
                  </button>
                ),
              },
              {
                heading: "Severity",
                cell: (row) => <Status value={row.severity} />,
              },
              {
                heading: "Status",
                cell: (row) => <Status value={row.status} />,
              },
              { heading: "Escalation", cell: (row) => row.escalationTier },
              {
                heading: "Raised",
                cell: (row) => <Time value={row.createdAt} />,
              },
            ]}
          />
        </Panel>
      )}
      {selected && (
        <OperationsDetail
          key={`${selected.kind}-${selected.id}`}
          selection={selected}
          onClose={() => setSelected(null)}
        />
      )}
      {trackedTrip && (
        <TripTracking
          key={trackedTrip}
          tripId={trackedTrip}
          onClose={() => setTrackedTrip(null)}
        />
      )}
    </div>
  );
}
