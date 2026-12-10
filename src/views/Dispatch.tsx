import {
  Ambulance as AmbulanceIcon,
  ArrowRight,
  Check,
  Clock3,
  MapPin,
  Radio,
  Search,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { LoadedPage } from "../components/console/LoadedPage";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Input,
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
import { countdown, formatDateTime, humanize } from "../lib/format";
import { useUrlFilter } from "../lib/navigation/use-url-filter";
import { useAdmin } from "../state/AdminContext";
import type { Offer } from "../types";

export default function Dispatch() {
  const { offers, ambulances, drivers, now, can, mutate, mode } = useAdmin();
  const [tab, setTab] = useUrlFilter("tab", "pending");
  const [search, setSearch] = useUrlFilter("search", "");
  const [selected, setSelected] = useState<Offer | null>(null);
  const [action, setAction] = useState<"acceptance" | "decline">("acceptance");
  const [ambulanceId, setAmbulanceId] = useState("");
  const [driverId, setDriverId] = useState("");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const available = ambulances.filter(
    (a) =>
      a.operationalStatus === "AVAILABLE" &&
      a.complianceStatus === "APPROVED" &&
      a.readinessReasons.length === 0 &&
      a.readinessStatus === "READY",
  );
  const eligible = drivers.filter(
    (d) => d.eligible && d.dutyStatus === "AVAILABLE",
  );
  const pendingCount = offers.filter(
    (o) => o.status === "PENDING" && new Date(o.expiresAt).getTime() > now,
  ).length;
  const filtered = useMemo(
    () =>
      offers
        .filter((o) => {
          const pending =
            o.status === "PENDING" && new Date(o.expiresAt).getTime() > now;
          return (
            (tab === "pending" ? pending : !pending) &&
            `${o.booking.bookingReference} ${o.booking.pickup.label ?? ""} ${o.booking.urgency}`
              .toLowerCase()
              .includes(search.toLowerCase())
          );
        })
        .sort(
          (a, b) =>
            new Date(a.expiresAt).getTime() - new Date(b.expiresAt).getTime(),
        ),
    [offers, now, search, tab],
  );
  function open(offer: Offer, nextAction: "acceptance" | "decline") {
    setSelected(offer);
    setAction(nextAction);
    setAmbulanceId(available[0]?.id ?? "");
    setDriverId(eligible[0]?.id ?? "");
    setReason("");
    setError("");
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    if (new Date(selected.expiresAt).getTime() <= now) {
      setError(
        "This offer has expired. Refresh the queue to see current offers.",
      );
      return;
    }
    if (action === "acceptance" && (!ambulanceId || !driverId)) {
      setError(
        "Select a dispatch-ready ambulance and an eligible on-duty driver.",
      );
      return;
    }
    if (action === "decline" && reason.trim().length < 3) {
      setError("Enter a reason with at least 3 characters.");
      return;
    }
    setBusy(true);
    const ok = await mutate(
      "offers",
      selected.id,
      action,
      action === "acceptance"
        ? { ambulanceId, driverId }
        : { reasonCode: "FACILITY_DECLINED", reason: reason.trim() },
    );
    setBusy(false);
    if (ok) setSelected(null);
  }
  return (
    <Tabs className="block" value={tab} onValueChange={setTab}>
      <PageHeading
        eyebrow="Dispatch / Live offers"
        title="Live dispatch offers"
        description="Review incoming requests and connect each emergency to the right crew."
        actions={
          <Chip tone="teal">
            <Radio size={16} /> {mode === "demo" ? "Demo queue" : "Live queue"}
          </Chip>
        }
      />
      <div className="callout">
        <ShieldCheck size={20} />
        <div>
          <strong>Ready before dispatch.</strong>
          <span>
            {" "}
            Only compliant ambulances and eligible, available drivers can be
            assigned.
          </span>
        </div>
      </div>
      <div className="toolbar">
        <TabsList className="filter-tabs h-auto" aria-label="Offer status">
          <TabsTrigger className="filter-tab" value="pending">
            Pending <span className="count-badge">{pendingCount}</span>
          </TabsTrigger>
          <TabsTrigger className="filter-tab" value="history">
            History
          </TabsTrigger>
        </TabsList>
        <div className="search-field">
          <Search size={18} />
          <Input
            aria-label="Search dispatch offers"
            placeholder="Search reference or pickup…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <TabsContent value={tab}>
        <p className="sr-only" aria-live="polite">
          {pendingCount} pending dispatch offers.
        </p>
        <LoadedPage
          rows={filtered}
          label="offers"
          filterKey={`${tab}:${search}`}
        >
          {(visibleOffers) => (
            <div className="offer-grid">
              {visibleOffers.map((offer) => {
                const expired = new Date(offer.expiresAt).getTime() <= now;
                const actionable = offer.status === "PENDING" && !expired;
                const remaining =
                  (new Date(offer.expiresAt).getTime() - now) / 1000;
                return (
                  <Card
                    key={offer.id}
                    className={`offer-card ${offer.booking.urgency === "EMERGENCY" ? "emergency-offer" : ""}`}
                  >
                    <div className="offer-top">
                      <Chip
                        tone={
                          offer.booking.urgency === "EMERGENCY"
                            ? "danger"
                            : offer.booking.urgency === "URGENT"
                              ? "warning"
                              : "neutral"
                        }
                      >
                        {offer.booking.urgency === "EMERGENCY" ? (
                          <Radio size={14} />
                        ) : null}
                        {humanize(offer.booking.urgency)}
                      </Chip>
                      <span
                        className={`countdown ${remaining < 30 && actionable ? "countdown-danger" : "countdown-warning"}`}
                        title={formatDateTime(offer.expiresAt)}
                      >
                        <Clock3 size={16} />
                        {actionable
                          ? countdown(offer.expiresAt, now)
                          : expired && offer.status === "PENDING"
                            ? "Expired"
                            : humanize(offer.status)}
                      </span>
                    </div>
                    <p className="caption muted">
                      {offer.booking.bookingReference} ·{" "}
                      {humanize(offer.booking.serviceCategory)}
                    </p>
                    <div className="offer-location">
                      <MapPin size={20} />
                      <div>
                        <strong>
                          {offer.booking.pickup.label ?? "Pickup coordinates"}
                        </strong>
                        <p className="caption muted">
                          {offer.booking.pickup.latitude.toFixed(5)},{" "}
                          {offer.booking.pickup.longitude.toFixed(5)}
                        </p>
                      </div>
                    </div>
                    <div className="offer-meta">
                      <span>
                        <AmbulanceIcon size={16} />
                        {offer.distanceKm !== undefined
                          ? `${offer.distanceKm.toFixed(1)} km away`
                          : "Distance unavailable"}
                      </span>
                      <span>
                        <Clock3 size={16} />
                        {offer.etaMinutes !== undefined
                          ? `${offer.etaMinutes} min ETA`
                          : "ETA unavailable"}
                      </span>
                    </div>
                    {actionable ? (
                      <div className="offer-actions">
                        <Button
                          compact
                          variant="danger"
                          disabled={!can("dispatch.respond")}
                          onClick={() => open(offer, "decline")}
                        >
                          <X size={18} />
                          Decline
                        </Button>
                        <Button
                          compact
                          disabled={!can("dispatch.respond")}
                          onClick={() => open(offer, "acceptance")}
                        >
                          <Check size={18} />
                          Accept offer
                          <ArrowRight size={16} />
                        </Button>
                      </div>
                    ) : (
                      <p className="caption muted">
                        Response recorded · Version {offer.version}
                      </p>
                    )}
                  </Card>
                );
              })}
            </div>
          )}
        </LoadedPage>
        {!filtered.length && (
          <EmptyState
            icon={Radio}
            title={
              tab === "pending"
                ? "The dispatch queue is clear"
                : "No matching offers"
            }
            description={
              tab === "pending"
                ? "New offers appear here automatically. Your available crews are ready."
                : "Try another search or view the pending queue."
            }
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setTab("pending");
                }}
              >
                View pending offers
              </Button>
            }
          />
        )}
        {selected && (
          <Modal
            title={
              action === "acceptance"
                ? "Accept dispatch offer"
                : "Decline dispatch offer"
            }
            onClose={() => !busy && setSelected(null)}
          >
            <p className="muted">
              {selected.booking.bookingReference} ·{" "}
              {selected.booking.pickup.label ?? "Pickup coordinates"}
            </p>
            <div className="callout callout-warning">
              <Clock3 size={20} />
              <span>
                Offer expires in{" "}
                <strong>{countdown(selected.expiresAt, now)}</strong>.
                Assignment is confirmed only after the response is accepted.
              </span>
            </div>
            <form onSubmit={submit} className="stack gap-16">
              {action === "acceptance" ? (
                <>
                  <Field label="Dispatch-ready ambulance">
                    <NativeSelect
                      className="select"
                      value={ambulanceId}
                      onChange={(e) => setAmbulanceId(e.target.value)}
                      required
                    >
                      <option value="">Select an ambulance</option>
                      {available.map((a) => (
                        <option key={a.id} value={a.id}>
                          {a.plateNumber} · {humanize(a.category)}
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
                      <option value="">Select a driver</option>
                      {eligible.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.displayName ??
                            d.name ??
                            `Driver ${d.id.slice(0, 8)}`}
                        </option>
                      ))}
                    </NativeSelect>
                  </Field>
                  {(!available.length || !eligible.length) && (
                    <div className="callout callout-warning">
                      <UserRound size={20} />
                      <span>
                        No eligible crew is available. Check fleet readiness and
                        driver duty status before accepting.
                      </span>
                    </div>
                  )}
                </>
              ) : (
                <Field
                  label="Reason for declining"
                  hint="This reason is recorded in the booking timeline."
                >
                  <Textarea
                    className="textarea"
                    rows={4}
                    maxLength={1024}
                    placeholder="Explain why your hospital cannot fulfil this request"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    required
                    minLength={3}
                  />
                </Field>
              )}
              {error && (
                <p className="inline-error" role="alert">
                  {error}
                </p>
              )}
              <div className="form-actions">
                <Button
                  variant="secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => setSelected(null)}
                >
                  Keep reviewing
                </Button>
                <Button
                  type="submit"
                  variant={action === "decline" ? "danger" : "primary"}
                  disabled={
                    busy ||
                    new Date(selected.expiresAt).getTime() <= now ||
                    (action === "acceptance" &&
                      (!available.length || !eligible.length))
                  }
                >
                  {busy
                    ? "Submitting…"
                    : action === "acceptance"
                      ? "Confirm assignment"
                      : "Decline offer"}
                </Button>
              </div>
              {mode === "demo" && (
                <p className="caption muted">
                  DEMO · This action changes sample operations only.
                </p>
              )}
            </form>
          </Modal>
        )}
      </TabsContent>
    </Tabs>
  );
}
