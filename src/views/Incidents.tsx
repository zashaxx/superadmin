import {
  ArrowUpRight,
  CheckCheck,
  Clock3,
  MapPinOff,
  ShieldAlert,
  ShieldCheck,
  Siren,
} from "lucide-react";
import { useMemo, useState } from "react";
import { LoadedPage } from "../components/console/LoadedPage";
import GeographicMap from "../components/GeographicMap";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Modal,
  NativeSelect,
  PageHeading,
  Textarea,
} from "../components/ui";
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "../components/ui/tabs";
import { formatDateTime, humanize, relativeTime } from "../lib/format";
import { useUrlFilter } from "../lib/navigation/use-url-filter";
import { useAdmin } from "../state/AdminContext";
import type { Incident } from "../types";

type Action = "acknowledgements" | "escalations" | "resolution";

function SosSenderLocation({ incident }: { incident: Incident }) {
  if (incident.incidentType !== "SOS") return null;
  return (
    <div className="sos-sender-location">
      {incident.senderLocation ? (
        <GeographicMap
          point={incident.senderLocation}
          title="SOS sender location"
          markerLabel="SOS sender"
        />
      ) : (
        <div className="callout sos-location-unavailable">
          <MapPinOff size={20} />
          <div>
            <strong>SOS sender location unavailable</strong>
            <p className="caption muted">
              This alert did not include valid sender GPS coordinates. Confirm
              the sender’s location through approved contact channels.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}

export default function Incidents() {
  const { incidents, bookings, trips, now, can, mutate, mode } = useAdmin();
  const [filter, setFilter] = useUrlFilter("filter", "open");
  const [selected, setSelected] = useState<Incident | null>(null);
  const [action, setAction] = useState<Action>("acknowledgements");
  const [reason, setReason] = useState("");
  const [tier, setTier] = useState("2");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const filtered = useMemo(
    () =>
      incidents
        .filter(
          (i) =>
            filter === "all" ||
            (filter === "open"
              ? i.status !== "RESOLVED"
              : i.status === "RESOLVED"),
        )
        .sort(
          (a, b) =>
            (a.severity === "CRITICAL" ? 0 : a.severity === "HIGH" ? 1 : 2) -
              (b.severity === "CRITICAL" ? 0 : b.severity === "HIGH" ? 1 : 2) ||
            new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime(),
        ),
    [incidents, filter],
  );
  const criticalCount = incidents.filter(
    (i) => i.severity === "CRITICAL" && i.status !== "RESOLVED",
  ).length;
  function open(incident: Incident, nextAction: Action) {
    setSelected(incident);
    setAction(nextAction);
    setReason("");
    setTier(String(Math.min(5, incident.escalationTier + 1)));
    setError("");
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    if (reason.trim().length < 3) {
      setError(
        "Add a note with at least 3 characters to record this response.",
      );
      return;
    }
    setBusy(true);
    const ok = await mutate("incidents", selected.id, action, {
      outcomeCode:
        action === "acknowledgements"
          ? "ACKNOWLEDGED"
          : action === "escalations"
            ? "ESCALATED"
            : "RESOLVED",
      reason: reason.trim(),
      ...(action === "escalations" ? { targetTier: Number(tier) } : {}),
    });
    setBusy(false);
    if (ok) setSelected(null);
  }
  return (
    <Tabs className="block" value={filter} onValueChange={setFilter}>
      <PageHeading
        eyebrow="Safety / Incidents"
        title="Safety incidents"
        description="Acknowledge quickly. Escalate clearly. Keep every response accountable."
        actions={
          <Chip tone={criticalCount ? "danger" : "teal"}>
            <ShieldAlert size={16} />
            {criticalCount} critical open
          </Chip>
        }
      />
      {criticalCount > 0 && (
        <div className="callout callout-danger">
          <Siren size={24} />
          <div>
            <strong>
              {criticalCount === 1
                ? "A critical incident needs attention."
                : `${criticalCount} critical incidents need attention.`}
            </strong>
            <p className="caption">
              Critical incidents are pinned first. Confirm the crew’s safety and
              record your response.
            </p>
          </div>
        </div>
      )}
      <div className="toolbar">
        <TabsList className="filter-tabs h-auto" aria-label="Incident status">
          {(
            [
              ["open", "Open incidents"],
              ["resolved", "Resolved"],
              ["all", "All incidents"],
            ] as const
          ).map(([value, label]) => (
            <TabsTrigger className="filter-tab" key={value} value={value}>
              {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <span className="caption muted">
          {filtered.length} incidents · Updated from operations
        </span>
      </div>
      <TabsContent value={filter}>
        <LoadedPage rows={filtered} label="incidents" filterKey={filter}>
          {(visibleIncidents) => (
            <div className="stack gap-16">
              {visibleIncidents.map((incident) => {
                const trip = trips.find((t) => t.id === incident.tripId);
                const booking = bookings.find(
                  (b) => b.id === (incident.bookingId ?? trip?.bookingId),
                );
                const active = incident.status !== "RESOLVED";
                const critical = incident.severity === "CRITICAL" && active;
                return (
                  <Card
                    key={incident.id}
                    className={`incident-card ${critical ? "incident-critical" : ""}`}
                  >
                    <div className="incident-layout">
                      <div
                        className={`incident-icon ${critical ? "critical" : ""}`}
                      >
                        {incident.incidentType === "SOS" ? (
                          <Siren size={24} />
                        ) : (
                          <ShieldAlert size={24} />
                        )}
                      </div>
                      <div className="incident-content">
                        <div className="offer-top">
                          <div className="flex gap-8">
                            <Chip
                              tone={
                                incident.severity === "CRITICAL"
                                  ? "danger"
                                  : incident.severity === "HIGH"
                                    ? "warning"
                                    : "neutral"
                              }
                            >
                              {critical
                                ? "Critical · Pinned"
                                : humanize(incident.severity)}
                            </Chip>
                            <Chip
                              tone={
                                incident.status === "RESOLVED"
                                  ? "success"
                                  : incident.status === "ESCALATED"
                                    ? "warning"
                                    : "neutral"
                              }
                            >
                              {humanize(incident.status)}
                            </Chip>
                          </div>
                          <span
                            className="caption muted"
                            title={formatDateTime(incident.createdAt)}
                          >
                            <Clock3 size={14} />{" "}
                            {relativeTime(incident.createdAt, now)}
                          </span>
                        </div>
                        <h2 className="panel-title">
                          {incident.incidentType === "SOS"
                            ? "SOS emergency alert"
                            : incident.incidentType === "ROUTE_DEVIATION"
                              ? "Route deviation reported"
                              : "Safety concern reported"}
                        </h2>
                        <p className="muted">
                          {incident.details ??
                            "Incident details are restricted in the tenant response. Contact the assigned crew using approved channels."}
                        </p>
                        <div className="incident-meta">
                          <span>
                            Booking{" "}
                            <strong>
                              {booking?.bookingReference ??
                                (incident.bookingId
                                  ? incident.bookingId.slice(0, 8)
                                  : "Not linked")}
                            </strong>
                          </span>
                          <span>
                            Trip{" "}
                            <strong>
                              {trip?.bookingReference ??
                                (incident.tripId
                                  ? incident.tripId.slice(0, 8)
                                  : "Not linked")}
                            </strong>
                          </span>
                          <span>
                            Escalation{" "}
                            <strong>Tier {incident.escalationTier}</strong>
                          </span>
                          <span>
                            Version <strong>{incident.version}</strong>
                          </span>
                        </div>
                        {incident.acknowledgedAt && (
                          <p className="caption muted">
                            Acknowledged{" "}
                            {formatDateTime(incident.acknowledgedAt)}
                          </p>
                        )}
                        {incident.resolvedAt && (
                          <p className="caption muted">
                            Resolved {formatDateTime(incident.resolvedAt)} ·{" "}
                            {humanize(incident.resolutionCode)}
                          </p>
                        )}
                        {incident.notes && (
                          <p className="caption">
                            Latest note: {incident.notes}
                          </p>
                        )}
                        {active && (
                          <div className="incident-actions">
                            {["OPEN", "ESCALATED"].includes(
                              incident.status,
                            ) && (
                              <Button
                                compact
                                disabled={!can("safety.incident.manage")}
                                onClick={() =>
                                  open(incident, "acknowledgements")
                                }
                              >
                                <CheckCheck size={18} />
                                Acknowledge
                              </Button>
                            )}
                            {incident.escalationTier < 5 && (
                              <Button
                                compact
                                variant="secondary"
                                disabled={!can("safety.incident.manage")}
                                onClick={() => open(incident, "escalations")}
                              >
                                <ArrowUpRight size={18} />
                                Escalate
                              </Button>
                            )}
                            <Button
                              compact
                              variant="secondary"
                              disabled={!can("safety.incident.manage")}
                              onClick={() => open(incident, "resolution")}
                            >
                              <ShieldCheck size={18} />
                              Resolve
                            </Button>
                          </div>
                        )}
                        <SosSenderLocation incident={incident} />
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </LoadedPage>
        {!filtered.length && (
          <EmptyState
            icon={ShieldCheck}
            title={
              filter === "open"
                ? "No open safety incidents"
                : "No incidents in this view"
            }
            description={
              filter === "open"
                ? "Your operations have no outstanding safety alerts. New incidents appear here automatically."
                : "Choose another view to see the safety register."
            }
            action={
              <Button variant="secondary" onClick={() => setFilter("all")}>
                View all incidents
              </Button>
            }
          />
        )}
        {selected && (
          <Modal
            title={
              action === "acknowledgements"
                ? "Acknowledge incident"
                : action === "escalations"
                  ? "Escalate incident"
                  : "Resolve incident"
            }
            onClose={() => !busy && setSelected(null)}
          >
            <div
              className={`callout ${selected.severity === "CRITICAL" ? "callout-danger" : ""}`}
            >
              <ShieldAlert size={24} />
              <div>
                <strong>
                  {humanize(selected.severity)} ·{" "}
                  {humanize(selected.incidentType)}
                </strong>
                <p className="caption">
                  Current status: {humanize(selected.status)} · Escalation tier{" "}
                  {selected.escalationTier}
                </p>
              </div>
            </div>
            <form className="stack gap-16" onSubmit={submit}>
              {action === "escalations" && (
                <Field label="Escalation tier">
                  <NativeSelect
                    className="select"
                    value={tier}
                    onChange={(e) => setTier(e.target.value)}
                  >
                    {[1, 2, 3, 4, 5]
                      .filter((v) => v > selected.escalationTier)
                      .map((v) => (
                        <option value={v} key={v}>
                          Tier {v}
                        </option>
                      ))}
                  </NativeSelect>
                </Field>
              )}
              <Field
                label={
                  action === "resolution"
                    ? "Resolution notes"
                    : "Response notes"
                }
                hint="Record what you checked, who you contacted, and the next action."
              >
                <Textarea
                  className="textarea"
                  rows={4}
                  required
                  minLength={3}
                  maxLength={1024}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder={
                    action === "resolution"
                      ? "Confirm the incident outcome and safe continuation of care"
                      : "Describe the response and handoff"
                  }
                />
              </Field>
              {action === "resolution" && (
                <label className="checkbox-row">
                  <input type="checkbox" required />
                  <span>
                    I have confirmed the safety outcome before closing this
                    incident.
                  </span>
                </label>
              )}
              {error && (
                <p className="inline-error" role="alert">
                  {error}
                </p>
              )}
              <div className="form-actions">
                <Button
                  type="button"
                  variant="secondary"
                  disabled={busy}
                  onClick={() => setSelected(null)}
                >
                  Cancel
                </Button>
                <Button type="submit" disabled={busy}>
                  {busy
                    ? "Recording…"
                    : action === "acknowledgements"
                      ? "Record acknowledgement"
                      : action === "escalations"
                        ? "Record escalation"
                        : "Confirm resolution"}
                </Button>
              </div>
              {mode === "demo" && (
                <p className="caption muted">
                  DEMO · Changes affect sample incidents only.
                </p>
              )}
            </form>
          </Modal>
        )}
      </TabsContent>
    </Tabs>
  );
}
