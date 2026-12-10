import {
  type ColumnDef,
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Ambulance as AmbulanceIcon,
  ArrowRight,
  Check,
  CheckCircle2,
  Clock3,
  Download,
  HeartPulse,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  X,
} from "lucide-react";
import { memo, useMemo, useRef, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import OperationsMap from "../components/OperationsMap";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Modal,
  NativeSelect,
  PageHeading,
  PanelLink,
  Textarea,
} from "../components/ui";
import {
  countdown,
  downloadCsv,
  formatDateTime,
  humanize,
  relativeTime,
} from "../lib/format";
import { useAdmin } from "../state/AdminContext";
import type { Offer, Trip } from "../types";
import styles from "./Dashboard.module.css";

const dayKey = (v: string | number) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kathmandu",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(v));

const RequestChart = memo(function RequestChart({
  data,
}: {
  data: { day: string; requests: number; completed: number }[];
}) {
  return (
    <div className="request-chart">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart
          data={data}
          barGap={4}
          barSize={12}
          margin={{ top: 16, right: 8, left: -24, bottom: 0 }}
        >
          <CartesianGrid
            vertical={false}
            stroke="var(--border)"
            strokeDasharray="3 3"
          />
          <XAxis
            dataKey="day"
            tickLine={false}
            axisLine={false}
            tick={{
              fontSize: 12,
              fill: "var(--textSecondary)",
              fontFamily: "Noto Sans",
            }}
            dy={8}
          />
          <YAxis
            allowDecimals={false}
            tickLine={false}
            axisLine={false}
            tick={{
              fontSize: 12,
              fill: "var(--textSecondary)",
              fontFamily: "Noto Sans",
            }}
          />
          <Tooltip
            cursor={{ fill: "var(--navyTint)" }}
            contentStyle={{
              background: "var(--surface)",
              border: "1px solid var(--border)",
              borderRadius: 12,
              fontSize: 12,
              color: "var(--navy)",
            }}
          />
          <Bar
            isAnimationActive={false}
            name="Requests"
            dataKey="requests"
            fill="var(--actionBg)"
            radius={[4, 4, 0, 0]}
          />
          <Bar
            isAnimationActive={false}
            name="Completed"
            dataKey="completed"
            fill="var(--accent)"
            radius={[4, 4, 0, 0]}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
});

function OperationsTable({
  onNavigate,
}: {
  onNavigate: (page: string) => void;
}) {
  const { trips, bookings, ambulances, drivers, now } = useAdmin();
  const parent = useRef<HTMLDivElement>(null);
  const active = useMemo(
    () => trips.filter((t) => !["COMPLETED", "CANCELLED"].includes(t.status)),
    [trips],
  );
  const columns = useMemo<ColumnDef<Trip>[]>(
    () => [
      {
        header: "Trip / booking",
        accessorKey: "id",
        cell: ({ row }) => (
          <>
            <button
              type="button"
              className="table-reference panel-link"
              onClick={() => onNavigate("trips")}
            >
              {bookings.find((b) => b.id === row.original.bookingId)
                ?.bookingReference ??
                row.original.bookingReference ??
                row.original.id}
              <ArrowRight size={12} />
              <span className="table-subtext">
                {bookings.find((b) => b.id === row.original.bookingId)?.pickup
                  .label ?? "Pickup coordinates"}
              </span>
            </button>
          </>
        ),
      },
      {
        header: "Stage",
        accessorKey: "status",
        cell: ({ getValue }) => (
          <Chip tone="teal">
            {humanize(getValue<string>())
              .replace("En route to destination", "To destination")
              .replace("En route to pickup", "To pickup")}
          </Chip>
        ),
      },
      {
        header: "Crew",
        accessorKey: "ambulanceId",
        cell: ({ row }) => (
          <>
            <strong>
              {ambulances.find((a) => a.id === row.original.ambulanceId)
                ?.plateNumber ?? "Unassigned"}
            </strong>
            <span className="table-subtext">
              {drivers.find((d) => d.id === row.original.driverId)
                ?.displayName ??
                drivers.find((d) => d.id === row.original.driverId)?.name ??
                "Driver assigned"}
            </span>
          </>
        ),
      },
      {
        header: "ETA",
        accessorKey: "etaMinutes",
        cell: ({ getValue }) => (
          <strong>
            {getValue<number>() ? `${getValue<number>()} min` : "—"}
          </strong>
        ),
      },
      {
        header: "Signal",
        id: "freshness",
        cell: ({ row }) => (
          <div
            title={
              row.original.tracking?.capturedAt
                ? formatDateTime(row.original.tracking.capturedAt)
                : "No tracking received"
            }
            className="row-freshness"
          >
            <span
              className={`live-dot ${row.original.tracking?.freshness === "STALE" ? "stale-dot" : row.original.tracking?.freshness !== "LIVE" ? "unavailable-dot" : ""}`}
            />
            <span>
              {row.original.tracking?.freshness === "LIVE"
                ? "Live"
                : row.original.tracking?.freshness === "STALE"
                  ? `${row.original.tracking.ageSeconds ?? "—"}s old`
                  : "Unavailable"}
            </span>
          </div>
        ),
      },
    ],
    [bookings, ambulances, drivers, onNavigate],
  );
  const table = useReactTable({
    data: active,
    columns,
    getCoreRowModel: getCoreRowModel(),
  });
  const rows = table.getRowModel().rows;
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parent.current,
    estimateSize: () => 76,
    overscan: 4,
    enabled: rows.length > 12,
  });
  if (!active.length)
    return (
      <EmptyState
        icon={AmbulanceIcon}
        title="No active trips"
        description="Accepted dispatch offers appear here when a crew is assigned."
        action={
          <Button compact onClick={() => onNavigate("offers")}>
            Review offers
          </Button>
        }
      />
    );
  const rendered =
    rows.length > 12
      ? virtual.getVirtualItems().flatMap(({ index }) => {
          const row = rows[index];
          return row ? [row] : [];
        })
      : rows;
  return (
    <>
      <div
        className="table-wrap operations-table-wrap"
        ref={parent}
        style={{ maxHeight: 352 }}
      >
        <table className="data-table">
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((h) => (
                  <th key={h.id}>
                    {flexRender(h.column.columnDef.header, h.getContext())}
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.length > 12 && (
              // biome-ignore lint/a11y/noAriaHiddenOnFocusable: Empty virtualization spacer rows contain no controls.
              <tr
                style={{ height: virtual.getVirtualItems()[0]?.start ?? 0 }}
                aria-hidden="true"
              >
                <td colSpan={5} />
              </tr>
            )}
            {rendered.map((row) => (
              <tr key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <td key={cell.id}>
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </td>
                ))}
              </tr>
            ))}
            {rows.length > 12 && (
              // biome-ignore lint/a11y/noAriaHiddenOnFocusable: Empty virtualization spacer rows contain no controls.
              <tr
                style={{
                  height: Math.max(
                    0,
                    virtual.getTotalSize() -
                      (virtual.getVirtualItems().at(-1)?.end ?? 0),
                  ),
                }}
                aria-hidden="true"
              >
                <td colSpan={5} />
              </tr>
            )}
          </tbody>
        </table>
      </div>
      <div className="mobile-card-list">
        {active.slice(0, 3).map((t) => (
          <article className="mobile-operation-card" key={t.id}>
            <div className="mobile-operation-top">
              <strong>
                {bookings.find((b) => b.id === t.bookingId)?.bookingReference ??
                  t.bookingReference ??
                  t.id}
              </strong>
              <Chip tone="teal">{humanize(t.status)}</Chip>
            </div>
            <div className="mobile-operation-info">
              <div>
                <span className="caption muted">Ambulance / driver</span>
                <span className="caption">
                  {ambulances.find((a) => a.id === t.ambulanceId)
                    ?.plateNumber ?? "Assigned"}
                </span>
                <span className="caption muted">
                  {drivers.find((d) => d.id === t.driverId)?.displayName ??
                    "Driver assigned"}
                </span>
              </div>
              <div>
                <span className="caption muted">ETA / tracking</span>
                <span className="caption">
                  {t.etaMinutes ? `${t.etaMinutes} min` : "ETA unavailable"} ·{" "}
                  {t.tracking?.freshness ?? "UNAVAILABLE"}
                </span>
                <button
                  type="button"
                  className="panel-link"
                  onClick={() => onNavigate("trips")}
                >
                  Open trip <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>
      <div className="table-footer">
        <span>
          {active.length} active trips · {relativeTime(now, now)}
        </span>
        <PanelLink onClick={() => onNavigate("trips")}>
          View all trips
        </PanelLink>
      </div>
    </>
  );
}

export default function Dashboard({
  onNavigate,
}: {
  onNavigate: (page: string) => void;
}) {
  const {
    offers,
    trips,
    bookings,
    ambulances,
    drivers,
    incidents,
    documents,
    now,
    mode,
    can,
    mutate,
    refresh,
    updatedAt,
    connection,
  } = useAdmin();
  const [offer, setOffer] = useState<Offer | null>(null);
  const [offerAction, setOfferAction] = useState<"acceptance" | "decline">(
    "acceptance",
  );
  const [ambulanceId, setAmbulanceId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const pending = offers
    .filter(
      (o) => o.status === "PENDING" && new Date(o.expiresAt).getTime() > now,
    )
    .sort(
      (a, b) =>
        new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime(),
    );
  const active = trips.filter(
    (t) => !["COMPLETED", "CANCELLED"].includes(t.status),
  );
  const available = ambulances.filter(
    (a) =>
      a.operationalStatus === "AVAILABLE" &&
      a.readinessStatus === "READY" &&
      a.complianceStatus === "APPROVED" &&
      !a.readinessReasons.length,
  );
  const eligible = drivers.filter(
    (d) => d.eligible && d.dutyStatus === "AVAILABLE",
  );
  const open = incidents
    .filter((i) => i.status !== "RESOLVED")
    .sort(
      (a, b) =>
        (a.severity === "CRITICAL" ? -1 : 1) -
        (b.severity === "CRITICAL" ? -1 : 1),
    );
  const critical = open.filter((i) => i.severity === "CRITICAL");
  const ready = ambulances.filter(
    (a) =>
      a.complianceStatus === "APPROVED" &&
      !a.readinessReasons.some((r) => r !== "ACTIVE_TRIP_CONFLICT") &&
      !["MAINTENANCE", "OUT_OF_SERVICE", "OFFLINE"].includes(
        a.operationalStatus,
      ),
  ).length;
  const readiness = ambulances.length
    ? Math.round((ready / ambulances.length) * 100)
    : 0;
  const completed = trips.filter(
    (t) =>
      t.status === "COMPLETED" &&
      t.completedAt &&
      dayKey(t.completedAt) === dayKey(now),
  );
  const responseTimes = trips
    .map((t) => {
      const b = bookings.find((b) => b.id === t.bookingId);
      return t.startedAt && b
        ? Math.max(
            0,
            (new Date(t.startedAt).getTime() -
              new Date(b.createdAt).getTime()) /
              60000,
          )
        : null;
    })
    .filter((n): n is number => n !== null);
  const avg = responseTimes.length
    ? responseTimes.reduce((a, b) => a + b, 0) / responseTimes.length
    : null;
  const todayStart = new Date(`${dayKey(now)}T00:00:00+05:45`).getTime();
  const chartData = useMemo(
    () =>
      Array.from({ length: 7 }, (_, i) => {
        const date = new Date(todayStart - (6 - i) * 86400000);
        return {
          day: new Intl.DateTimeFormat("en-GB", {
            weekday: "short",
            timeZone: "Asia/Kathmandu",
          }).format(date),
          requests: bookings.filter(
            (b) => dayKey(b.createdAt) === dayKey(date.getTime()),
          ).length,
          completed: trips.filter(
            (t) =>
              t.completedAt && dayKey(t.completedAt) === dayKey(date.getTime()),
          ).length,
        };
      }),
    [bookings, trips, todayStart],
  );
  const nextOffer = pending[0];
  const criticalIncident = critical[0];
  const { dashboard, summary, metric, value, unit, context } = styles;
  const kpis: {
    label: string;
    value: string | number;
    unit?: string;
    foot: string;
    footTone?: string;
    permission?: string;
  }[] = [
    {
      permission: "trip.read",
      label: "Active trips",
      value: active.length,
      foot: "In progress",
    },
    {
      permission: "ambulance.read",
      label: "Available ambulances",
      value: available.length,
      foot: `${ambulances.length} total in your fleet`,
    },
    {
      permission: "dispatch.offer.read",
      label: "Pending dispatch offers",
      value: pending.length,
      foot: nextOffer
        ? `Next expires in ${countdown(nextOffer.expiresAt, now)}`
        : "Queue is clear",
      ...(nextOffer && { footTone: "danger-text" }),
    },
    {
      permission: "driver.read",
      label: "On-duty drivers",
      value: drivers.filter(
        (d) =>
          !["OFF_DUTY", "UNAVAILABLE"].includes(d.dutyStatus) &&
          d.accountStatus === "ACTIVE",
      ).length,
      foot: `${eligible.length} ready for assignment`,
    },
    {
      permission: "safety.incident.read",
      label: "Open safety incidents",
      value: open.length,
      foot: critical.length
        ? `${critical.length} critical · needs attention`
        : "No critical incidents",
      ...(criticalIncident && { footTone: "danger-text" }),
    },
    {
      permission: "ambulance.read",
      label: "Fleet readiness",
      value: readiness,
      unit: "%",
      foot: `${ready} of ${ambulances.length} operationally ready`,
    },
    {
      permission: "trip.read",
      label: "Avg. response time",
      value: avg === null ? "—" : avg.toFixed(1),
      ...(avg !== null && { unit: "min" }),
      foot: "Request to crew assignment",
    },
    {
      permission: "trip.read",
      label: "Completed today",
      value: completed.length,
      foot: "Since midnight · Nepal time",
    },
  ];
  function openOffer(o: Offer, action: "acceptance" | "decline") {
    setOffer(o);
    setOfferAction(action);
    setAmbulanceId(available[0]?.id ?? "");
    setDriverId(eligible[0]?.id ?? "");
    setReason("");
    setError("");
  }
  async function submitOffer(e: React.FormEvent) {
    e.preventDefault();
    if (!offer) return;
    if (new Date(offer.expiresAt).getTime() <= now) {
      setError("This offer has expired. Review the refreshed queue.");
      return;
    }
    if (offerAction === "decline" && reason.trim().length < 3) {
      setError("Enter a reason with at least 3 characters.");
      return;
    }
    if (offerAction === "acceptance" && (!ambulanceId || !driverId)) {
      setError("Select a ready ambulance and eligible driver.");
      return;
    }
    setBusy(true);
    const ok = await mutate(
      "offers",
      offer.id,
      offerAction,
      offerAction === "acceptance"
        ? { ambulanceId, driverId }
        : { reasonCode: "FACILITY_DECLINED", reason: reason.trim() },
    );
    setBusy(false);
    if (ok) setOffer(null);
  }
  const fleetCategories = [
    { name: "Available", count: available.length, color: "var(--accent)" },
    {
      name: "Dispatched",
      count: ambulances.filter((a) =>
        ["DISPATCHED", "RESERVED"].includes(a.operationalStatus),
      ).length,
      color: "var(--actionBg)",
    },
    {
      name: "Maintenance",
      count: ambulances.filter((a) => a.operationalStatus === "MAINTENANCE")
        .length,
      color: "var(--warning)",
    },
    {
      name: "Offline / blocked",
      count:
        ambulances.length -
        available.length -
        ambulances.filter((a) =>
          ["DISPATCHED", "RESERVED", "MAINTENANCE"].includes(
            a.operationalStatus,
          ),
        ).length,
      color: "var(--textSecondary)",
    },
  ];
  const expiring = documents.filter(
    (d) => d.expiresOn && new Date(d.expiresOn).getTime() < now + 30 * 86400000,
  ).length;
  return (
    <div className={dashboard}>
      <PageHeading
        title="Hospital overview"
        actions={
          <>
            <Button
              variant="secondary"
              compact
              onClick={() =>
                downloadCsv(
                  "resq-operations.csv",
                  trips.map((t) => ({
                    trip: t.id,
                    status: t.status,
                    ambulance:
                      ambulances.find((a) => a.id === t.ambulanceId)
                        ?.plateNumber ?? "",
                    booking: t.bookingReference ?? t.bookingId,
                  })),
                )
              }
            >
              <Download size={16} />
              Export
            </Button>
            <Button compact onClick={() => void refresh()}>
              <RefreshCw size={16} />
              Refresh
            </Button>
          </>
        }
      />
      {criticalIncident && (
        <div className="callout callout-danger overview-alert">
          <div className="alert-content">
            <span className="alert-icon">
              <ShieldAlert size={20} />
            </span>
            <div>
              <div className="alert-title">
                Critical safety incident requires attention
              </div>
              <div className="alert-text">
                {humanize(criticalIncident.incidentType)} ·{" "}
                {criticalIncident.tripId ?? "Linked booking"} · Escalation tier{" "}
                {criticalIncident.escalationTier}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="alert-link"
            onClick={() => onNavigate("incidents")}
          >
            <span>Review incident</span>
            <ArrowRight size={16} />
          </button>
        </div>
      )}
      <dl className={summary} aria-label="Operations summary">
        {kpis.map((k) => (
          <div key={k.label} className={`kpi-card ${metric}`}>
            <dt>{k.label}</dt>
            <dd className={value}>
              {k.permission && !can(k.permission) ? "—" : k.value}
              {k.unit && (!k.permission || can(k.permission)) && (
                <span className={unit}>{k.unit}</span>
              )}
            </dd>
            <dd className={`${context} ${k.footTone ?? ""}`}>
              {k.permission && !can(k.permission)
                ? "Outside your staff access"
                : k.foot}
            </dd>
          </div>
        ))}
      </dl>
      <div className="operations-grid">
        <Card>
          <div className="panel-header">
            <h2 className="panel-title">
              <span className="live-dot" />
              Live operations <Chip tone="neutral">{active.length}</Chip>
            </h2>
            <PanelLink onClick={() => onNavigate("trips")}>
              Open trip board
            </PanelLink>
          </div>
          {can("trip.read") ? (
            <OperationsTable onNavigate={onNavigate} />
          ) : (
            <EmptyState
              icon={ShieldCheck}
              title="Trip access is restricted"
              description="Your staff profile does not include trip records."
            />
          )}
        </Card>
        <Card>
          <div className="panel-header">
            <h2 className="panel-title">
              Dispatch queue{" "}
              <span className="queue-count">{pending.length}</span>
            </h2>
            <PanelLink onClick={() => onNavigate("offers")}>View all</PanelLink>
          </div>
          <div
            className="queue-list"
            aria-live="polite"
            aria-relevant="additions removals"
          >
            {pending.slice(0, 2).map((o) => (
              <article
                key={o.id}
                className={`queue-item ${o.booking.urgency === "EMERGENCY" ? "emergency" : ""}`}
              >
                <div className="queue-item-top">
                  <Chip
                    tone={
                      o.booking.urgency === "EMERGENCY"
                        ? "danger"
                        : o.booking.urgency === "URGENT"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    {o.booking.urgency === "EMERGENCY" ? (
                      <HeartPulse size={12} />
                    ) : (
                      <Clock3 size={12} />
                    )}{" "}
                    {humanize(o.booking.urgency)}
                  </Chip>
                  <span
                    className={`countdown ${o.booking.urgency === "EMERGENCY" ? "countdown-danger" : ""}`}
                    aria-live="off"
                  >
                    <Clock3 size={12} />
                    {countdown(o.expiresAt, now)}
                  </span>
                </div>
                <div className="queue-reference">
                  {o.booking.bookingReference} ·{" "}
                  {humanize(o.booking.serviceCategory)}
                </div>
                <div className="queue-location">
                  <MapPin size={12} />
                  {o.booking.pickup.label ??
                    `${o.booking.pickup.latitude.toFixed(4)}, ${o.booking.pickup.longitude.toFixed(4)}`}
                </div>
                <div className="queue-actions">
                  <span className="queue-meta">
                    {o.distanceKm
                      ? `${o.distanceKm} km away`
                      : "Distance unavailable"}
                    {o.etaMinutes ? ` · ${o.etaMinutes} min` : ""}
                  </span>
                  <div className="flex gap-8">
                    <Button
                      className="queue-mini-button"
                      compact
                      variant="danger"
                      disabled={!can("dispatch.respond")}
                      onClick={() => openOffer(o, "decline")}
                      aria-label={`Decline ${o.booking.bookingReference}`}
                    >
                      <X size={16} />
                    </Button>
                    <Button
                      className="queue-mini-button"
                      compact
                      disabled={!can("dispatch.respond")}
                      onClick={() => openOffer(o, "acceptance")}
                    >
                      <Check size={16} />
                      Accept
                    </Button>
                  </div>
                </div>
              </article>
            ))}
            {!pending.length && (
              <EmptyState
                icon={CheckCircle2}
                title="Queue is clear"
                description="New offers will appear here automatically."
              />
            )}
          </div>
        </Card>
      </div>
      <div className="bottom-grid">
        <Card>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Response map</h2>
              <p className="panel-description">
                Kathmandu Valley · active ambulance positions
              </p>
            </div>
            <PanelLink onClick={() => onNavigate("map")}>
              Open live map
            </PanelLink>
          </div>
          <OperationsMap />
        </Card>
        <Card>
          <div className="panel-header">
            <h2 className="panel-title">Fleet readiness</h2>
            <PanelLink onClick={() => onNavigate("ambulances")}>
              Manage fleet
            </PanelLink>
          </div>
          <div className="readiness-content">
            <div className="readiness-number">
              <span className="metric-value">
                {readiness}
                <span className="metric-unit">%</span>
              </span>
              <div>
                <strong className="caption">Fleet operational readiness</strong>
                <p className="caption muted">
                  {ready} of {ambulances.length} ambulances ready
                </p>
              </div>
            </div>
            <div
              className="readiness-bar"
              role="img"
              aria-label={fleetCategories
                .map((c) => `${c.name}: ${c.count}`)
                .join(", ")}
            >
              {fleetCategories
                .filter((c) => c.count > 0)
                .map((c) => (
                  <span
                    key={c.name}
                    style={{ flex: c.count, background: c.color }}
                  />
                ))}
            </div>
            <div className="readiness-legend">
              {fleetCategories.map((c) => (
                <div key={c.name} className="legend-item">
                  <span className="legend-item-label">
                    <span
                      className="legend-dot"
                      style={{ background: c.color }}
                    />
                    {c.name}
                  </span>
                  <strong>{c.count}</strong>
                </div>
              ))}
            </div>
            {expiring > 0 && (
              <div className="readiness-note">
                <ShieldAlert size={16} />
                <div>
                  <strong>{expiring} documents need attention</strong>
                  <p>Review expiry dates to keep your fleet ready.</p>
                </div>
              </div>
            )}
          </div>
        </Card>
      </div>
      <div className="bottom-grid">
        <Card>
          <div className="panel-header">
            <div>
              <h2 className="panel-title">Requests & completions</h2>
              <p className="panel-description">
                Last 7 days · derived from loaded records
              </p>
            </div>
            <div className="chart-legend">
              <span>
                <i
                  className="legend-dot"
                  style={{ background: "var(--actionBg)" }}
                />
                Requests
              </span>
              <span>
                <i
                  className="legend-dot"
                  style={{ background: "var(--accent)" }}
                />
                Completed
              </span>
            </div>
          </div>
          <RequestChart data={chartData} />
        </Card>
        <Card>
          <div className="panel-header">
            <h2 className="panel-title">Safety watch</h2>
            <PanelLink onClick={() => onNavigate("incidents")}>
              View all
            </PanelLink>
          </div>
          <div className="incident-feed">
            {open.slice(0, 3).map((i) => (
              <div className="incident-feed-row" key={i.id}>
                <span
                  className={`incident-feed-icon ${i.severity === "CRITICAL" ? "critical" : ""}`}
                >
                  <ShieldAlert size={18} />
                </span>
                <div style={{ flex: 1 }}>
                  <div className="incident-feed-title">
                    {humanize(i.incidentType)}{" "}
                    <Chip
                      tone={i.severity === "CRITICAL" ? "danger" : "warning"}
                    >
                      {humanize(i.severity)}
                    </Chip>
                  </div>
                  <p className="caption muted">
                    {i.tripId ?? i.bookingId} · {humanize(i.status)}
                  </p>
                  <p
                    className="caption muted"
                    title={formatDateTime(i.createdAt)}
                  >
                    {relativeTime(i.createdAt, now)}
                  </p>
                </div>
              </div>
            ))}
            {!open.length && (
              <EmptyState
                icon={ShieldCheck}
                title="No open incidents"
                description="Your safety watch is clear."
              />
            )}
          </div>
        </Card>
      </div>
      <footer className="content-footer">
        <span>
          {mode === "demo" ? "DEMO · Sample data only" : "Hospital operations"}{" "}
          · {connection} · Updated{" "}
          {updatedAt ? relativeTime(updatedAt, now) : "—"} · NPT (UTC +05:45)
        </span>
      </footer>
      {offer && (
        <Modal
          title={
            offerAction === "acceptance"
              ? "Accept & assign crew"
              : "Decline dispatch offer"
          }
          onClose={() => setOffer(null)}
        >
          <form onSubmit={submitOffer} className="stack">
            <div className="callout">
              <MapPin size={20} />
              <div>
                <strong>{offer.booking.bookingReference}</strong>
                <p>
                  {offer.booking.pickup.label ?? "Pickup coordinates"} · Expires
                  in {countdown(offer.expiresAt, now)}
                </p>
              </div>
            </div>
            {offerAction === "acceptance" ? (
              <>
                <Field label="Dispatch-ready ambulance">
                  <NativeSelect
                    className="select"
                    value={ambulanceId}
                    onChange={(e) => setAmbulanceId(e.target.value)}
                    required
                  >
                    <option value="">Select ambulance</option>
                    {available.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.plateNumber} · {a.category}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="Eligible on-duty driver">
                  <NativeSelect
                    className="select"
                    value={driverId}
                    onChange={(e) => setDriverId(e.target.value)}
                    required
                  >
                    <option value="">Select driver</option>
                    {eligible.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.displayName ?? d.name ?? d.id}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
              </>
            ) : (
              <Field
                label="Reason for declining"
                hint="This reason is included in the dispatch audit trail."
              >
                <Textarea
                  className="textarea"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  required
                  minLength={3}
                />
              </Field>
            )}
            {error && (
              <p role="alert" className="inline-error">
                {error}
              </p>
            )}
            <div className="form-actions">
              <Button variant="secondary" onClick={() => setOffer(null)}>
                Keep offer
              </Button>
              <Button
                type="submit"
                variant={offerAction === "decline" ? "danger" : "primary"}
                disabled={busy || new Date(offer.expiresAt).getTime() <= now}
              >
                {busy
                  ? "Processing…"
                  : offerAction === "acceptance"
                    ? "Accept & assign"
                    : "Decline offer"}
              </Button>
            </div>
            <p className="caption muted">
              {mode === "demo"
                ? "DEMO: this changes sample operations only."
                : "The offer version is checked before this action is applied."}
            </p>
          </form>
        </Modal>
      )}
    </div>
  );
}
