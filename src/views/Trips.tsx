import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Ambulance as AmbulanceIcon,
  ArrowRight,
  Banknote,
  Check,
  CheckCircle2,
  Clock3,
  Gauge,
  MapPin,
  Navigation,
  Search,
  ShieldAlert,
  UserRound,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { z } from "zod";
import { legacyTrackingSchema } from "../adapters/http/HttpAdminRepository";
import {
  booking as bookingSchema,
  tracking as trackingSchema,
} from "../adapters/http/hospitalSchemas";
import AmbulanceCommunications from "../components/AmbulanceCommunications";
import OperationsMap from "../components/OperationsMap";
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
import { trackingLocation } from "../domain/geography";
import {
  formatDateTime,
  formatMoney,
  humanize,
  relativeTime,
} from "../lib/format";
import { useUrlFilter } from "../lib/navigation/use-url-filter";
import { useAdmin } from "../state/AdminContext";
import type { Tracking, Trip } from "../types";

export const tripStages = [
  "ASSIGNED",
  "PREPARING_TO_DEPART",
  "EN_ROUTE_TO_PICKUP",
  "ARRIVED_AT_PICKUP",
  "PATIENT_ON_BOARD",
  "EN_ROUTE_TO_DESTINATION",
  "ARRIVED_AT_DESTINATION",
  "COMPLETED",
];
const stageLabels = [
  "Assigned",
  "Preparing",
  "To pickup",
  "At pickup",
  "Patient on board",
  "To destination",
  "At destination",
  "Completed",
];
const nextActions = [
  "preparation",
  "departure-to-pickup",
  "arrival-at-pickup",
  "patient-boarding",
  "departure-to-destination",
  "arrival-at-destination",
  "completion",
];
const actionLabels = [
  "Start preparation",
  "Depart for pickup",
  "Confirm arrival at pickup",
  "Confirm patient on board",
  "Depart for destination",
  "Confirm arrival at destination",
  "Complete trip",
];
const completionSchema = z
  .object({
    pickup: z.coerce.number().min(0).max(9999999),
    completion: z.coerce.number().min(0).max(9999999),
    fare: z.coerce.number().min(0).max(9999999),
    provenance: z.enum([
      "ODOMETER_RECORDED",
      "DISPATCHER_CONFIRMED",
      "MANUAL_ADJUSTMENT",
    ]),
  })
  .refine((v) => v.completion > v.pickup, {
    message: "Completion odometer must be greater than the pickup odometer.",
    path: ["completion"],
  });

export default function Trips() {
  const {
    trips,
    bookings,
    ambulances,
    drivers,
    now,
    mode,
    governed,
    can,
    mutate,
    loadDetail,
  } = useAdmin();
  const [tab, setTab] = useUrlFilter("tab", "active");
  const [search, setSearch] = useUrlFilter("search", "");
  const [selectedId, setSelectedId] = useState("");
  const [tracking, setTracking] = useState<Tracking | undefined>();
  const [dialog, setDialog] = useState<
    "completion" | "cancellation" | "cash" | null
  >(null);
  const [pickup, setPickup] = useState("");
  const [completion, setCompletion] = useState("");
  const [fare, setFare] = useState("");
  const [provenance, setProvenance] = useState("DISPATCHER_CONFIRMED");
  const [reason, setReason] = useState("");
  const [override, setOverride] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const filtered = useMemo(
    () =>
      trips
        .filter(
          (t) =>
            (tab === "active"
              ? !["COMPLETED", "CANCELLED"].includes(t.status)
              : ["COMPLETED", "CANCELLED"].includes(t.status)) &&
            `${t.bookingReference ?? bookings.find((b) => b.id === t.bookingId)?.bookingReference ?? t.id} ${ambulances.find((a) => a.id === t.ambulanceId)?.plateNumber ?? ""}`
              .toLowerCase()
              .includes(search.toLowerCase()),
        )
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        ),
    [trips, bookings, ambulances, tab, search],
  );
  const selected = filtered.find((t) => t.id === selectedId) ?? filtered[0];
  const selectedRef = useRef(selected);
  selectedRef.current = selected;
  const selectorRef = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState(() =>
    typeof window === "undefined"
      ? 3
      : window.innerWidth < 768
        ? 1
        : window.innerWidth < 1024
          ? 2
          : 3,
  );
  useEffect(() => {
    const update = () =>
      setColumns(
        window.innerWidth < 768 ? 1 : window.innerWidth < 1024 ? 2 : 3,
      );
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);
  const virtualized = filtered.length > 50;
  const selectorVirtualizer = useVirtualizer({
    count: Math.ceil(filtered.length / columns),
    getScrollElement: () => selectorRef.current,
    estimateSize: () => 128,
    overscan: 3,
    enabled: virtualized,
  });
  const previousFilters = useRef({ tab, search });
  useEffect(() => {
    if (
      previousFilters.current.tab !== tab ||
      previousFilters.current.search !== search
    ) {
      selectorRef.current?.scrollTo({ top: 0 });
      previousFilters.current = { tab, search };
    }
  }, [tab, search]);
  function tripButton(t: Trip) {
    const a = ambulances.find((item) => item.id === t.ambulanceId);
    return (
      <button
        type="button"
        key={t.id}
        className={`trip-select-card ${selected?.id === t.id ? "active" : ""}`}
        onClick={() => setSelectedId(t.id)}
        aria-pressed={selected?.id === t.id}
      >
        <span className="caption muted">
          {t.bookingReference ??
            bookings.find((b) => b.id === t.bookingId)?.bookingReference ??
            t.id.slice(0, 8)}
        </span>
        <strong>
          <AmbulanceIcon size={18} />
          {a?.plateNumber ?? "Ambulance unavailable"}
        </strong>
        <span className="caption">{humanize(t.status)}</span>
      </button>
    );
  }
  const booking = selected
    ? bookings.find((b) => b.id === selected.bookingId)
    : undefined;
  const ambulance = selected
    ? ambulances.find((a) => a.id === selected.ambulanceId)
    : undefined;
  const driver = selected
    ? drivers.find((d) => d.id === selected.driverId)
    : undefined;
  const stageIndex = selected ? tripStages.indexOf(selected.status) : -1;
  const patientOnBoard = stageIndex >= 4 && stageIndex < 7;
  const selectedTripId = selected?.id;
  useEffect(() => {
    const initial = selectedRef.current;
    if (!initial || initial.id !== selectedTripId) {
      setTracking(undefined);
      return;
    }
    let current = true;
    setTracking(initial.tracking);
    const tripId = initial.id;
    async function readTracking() {
      const result = await loadDetail<Tracking>(
        "trips",
        tripId,
        governed ? trackingSchema : legacyTrackingSchema,
        "tracking",
      );
      if (current && result) setTracking(result);
    }
    void readTracking();
    const timer = window.setInterval(() => void readTracking(), 10000);
    return () => {
      current = false;
      window.clearInterval(timer);
    };
  }, [selectedTripId, loadDetail, governed]);
  async function advance(trip: Trip) {
    const index = tripStages.indexOf(trip.status);
    const action = nextActions[index];
    if (!action) return;
    if (action === "completion") {
      setDialog("completion");
      setError("");
      setPickup("");
      setCompletion("");
      setFare("");
      return;
    }
    setBusy(true);
    await mutate("trips", trip.id, action, {
      reasonCode: "FACILITY_CONFIRMED",
    });
    setBusy(false);
  }
  function openCancel() {
    setDialog("cancellation");
    setReason("");
    setOverride(false);
    setError("");
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!selected) return;
    let payload: Record<string, unknown>;
    if (dialog === "cash") {
      const amount = Number(fare);
      if (
        fare.trim() === "" ||
        !Number.isFinite(amount) ||
        amount < 0 ||
        amount > 9999999
      ) {
        setError("Enter a valid non-negative cash amount in rupees.");
        return;
      }
      payload = { amountMinor: String(Math.round(amount * 100)) };
    } else if (dialog === "completion") {
      const result = completionSchema.safeParse({
        pickup,
        completion,
        fare,
        provenance,
      });
      if (!pickup || !completion || !fare) {
        setError(
          "Enter both odometer readings and the final fare. A zero fare is allowed.",
        );
        return;
      }
      if (!result.success) {
        setError(
          result.error.issues[0]?.message ??
            "Enter valid trip completion details.",
        );
        return;
      }
      const values = result.data;
      payload = {
        reasonCode: "TRIP_COMPLETED",
        pickupOdometerMeters: String(Math.round(values.pickup * 1000)),
        completionOdometerMeters: String(Math.round(values.completion * 1000)),
        distanceMeters: String(
          Math.round((values.completion - values.pickup) * 1000),
        ),
        finalFareMinor: String(Math.round(values.fare * 100)),
        finalFareCurrency: "NPR",
        finalFareProvenance: values.provenance,
      };
    } else {
      if (reason.trim().length < 3) {
        setError("Enter a cancellation reason with at least 3 characters.");
        return;
      }
      if (patientOnBoard && !override) {
        setError("Confirm the patient safety override before cancelling.");
        return;
      }
      setBusy(true);
      const latestBooking = await loadDetail(
        "bookings",
        selected.bookingId,
        bookingSchema,
      );
      const currentBooking = latestBooking ?? booking;
      if (!currentBooking) {
        setError(
          "The current booking version is unavailable. Refresh before cancelling.",
        );
        setBusy(false);
        return;
      }
      payload = {
        expectedBookingVersion: currentBooking.version,
        reasonCode: patientOnBoard
          ? "PATIENT_SAFETY_OVERRIDE"
          : "FACILITY_CANCELLED",
        reason: reason.trim(),
      };
    }
    setBusy(true);
    const ok = await mutate(
      "trips",
      selected.id,
      dialog === "cash"
        ? "cash-collections"
        : dialog === "completion"
          ? "completion"
          : "cancellation",
      payload,
    );
    setBusy(false);
    if (ok) setDialog(null);
  }
  const {
    ageSeconds: trackingAge,
    freshness,
    point: trackingPoint,
  } = trackingLocation(tracking, now);
  return (
    <Tabs
      className="block"
      value={tab}
      onValueChange={(value) => {
        setTab(value);
        setSelectedId("");
      }}
    >
      <PageHeading
        eyebrow="Dispatch / Trips"
        title="Trip operations"
        description="Follow every journey, confirm each handoff, and keep your crews connected."
        actions={
          <Chip tone="teal">
            <Navigation size={16} />
            {
              trips.filter(
                (t) => !["COMPLETED", "CANCELLED"].includes(t.status),
              ).length
            }{" "}
            active trips
          </Chip>
        }
      />
      <div className="toolbar">
        <TabsList className="filter-tabs h-auto" aria-label="Trip status">
          <TabsTrigger className="filter-tab" value="active">
            Active trips
          </TabsTrigger>
          <TabsTrigger className="filter-tab" value="history">
            Completed &amp; cancelled
          </TabsTrigger>
        </TabsList>
        <div className="search-field">
          <Search size={18} />
          <Input
            aria-label="Search trips"
            placeholder="Search reference or ambulance…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>
      <TabsContent value={tab}>
        {!filtered.length ? (
          <EmptyState
            icon={AmbulanceIcon}
            title={
              search
                ? "No trips match your search"
                : tab === "active"
                  ? "No active trips right now"
                  : "No completed trips loaded"
            }
            description={
              tab === "active"
                ? "Accepted dispatch offers create an assigned trip. Review the queue to start the next journey."
                : "Completed and cancelled trips appear here with their recorded outcomes."
            }
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setTab("active");
                }}
              >
                View active trips
              </Button>
            }
          />
        ) : (
          <>
            {virtualized ? (
              <>
                <section
                  ref={selectorRef}
                  aria-label="Choose a trip, scroll to browse"
                  // biome-ignore lint/a11y/noNoninteractiveTabindex: Keyboard users must be able to scroll this viewport.
                  tabIndex={0}
                  style={{
                    height: columns === 1 ? 384 : 400,
                    overflow: "auto",
                    overflowAnchor: "none",
                    marginBottom: 16,
                  }}
                >
                  <div
                    style={{
                      height: selectorVirtualizer.getTotalSize(),
                      position: "relative",
                    }}
                  >
                    {selectorVirtualizer.getVirtualItems().map((row) => (
                      <div
                        key={row.key}
                        ref={selectorVirtualizer.measureElement}
                        data-index={row.index}
                        style={{
                          position: "absolute",
                          top: 0,
                          left: 0,
                          width: "100%",
                          transform: `translateY(${row.start}px)`,
                          display: "grid",
                          gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
                          gap: 16,
                          paddingBottom: 16,
                        }}
                      >
                        {filtered
                          .slice(row.index * columns, (row.index + 1) * columns)
                          .map(tripButton)}
                      </div>
                    ))}
                  </div>
                </section>
                <p className="caption muted" style={{ marginBottom: 24 }}>
                  {filtered.length} loaded trips · Most recently updated first ·
                  Scroll to browse
                </p>
              </>
            ) : (
              <section className="trip-selector" aria-label="Choose a trip">
                {filtered.map(tripButton)}
              </section>
            )}
            {selected && (
              <Card className="panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title">
                      {selected.bookingReference ??
                        booking?.bookingReference ??
                        `Trip ${selected.id.slice(0, 8)}`}
                    </h2>
                    <p className="panel-description">
                      {humanize(selected.status)} · Updated{" "}
                      <span title={formatDateTime(selected.updatedAt)}>
                        {relativeTime(selected.updatedAt, now)}
                      </span>{" "}
                      · Version {selected.version}
                    </p>
                  </div>
                  <Chip
                    tone={
                      selected.status === "CANCELLED"
                        ? "neutral"
                        : selected.status === "COMPLETED"
                          ? "success"
                          : "teal"
                    }
                  >
                    {selected.status === "COMPLETED" ? (
                      <CheckCircle2 size={16} />
                    ) : (
                      <Navigation size={16} />
                    )}
                    {humanize(selected.status)}
                  </Chip>
                </div>
                <ol className="progress-rail" aria-label="Trip progress">
                  {tripStages.map((stage, index) => (
                    <li
                      key={stage}
                      className={`progress-step ${index < stageIndex ? "is-complete" : index === stageIndex ? "is-current" : ""}`}
                      aria-current={index === stageIndex ? "step" : undefined}
                    >
                      <span className="progress-number">
                        {index < stageIndex ? <Check size={14} /> : index + 1}
                      </span>
                      <span>{stageLabels[index]}</span>
                    </li>
                  ))}
                </ol>
                <div className="detail-grid">
                  <div className="detail-field">
                    <span className="caption muted">
                      <AmbulanceIcon size={14} /> Ambulance
                    </span>
                    <strong>{ambulance?.plateNumber ?? "Unavailable"}</strong>
                    <span className="caption">
                      {humanize(ambulance?.category)}
                    </span>
                  </div>
                  <div className="detail-field">
                    <span className="caption muted">
                      <UserRound size={14} /> Driver
                    </span>
                    <strong>
                      {driver?.displayName ??
                        driver?.name ??
                        "Driver identity not included"}
                    </strong>
                    <span className="caption">
                      {driver?.phone ?? humanize(driver?.dutyStatus)}
                    </span>
                  </div>
                  <div className="detail-field">
                    <span className="caption muted">
                      <MapPin size={14} /> Pickup
                    </span>
                    <strong>
                      {booking?.pickup.label ?? "Pickup coordinates"}
                    </strong>
                    <span className="caption">
                      {booking
                        ? `${booking.pickup.latitude.toFixed(5)}, ${booking.pickup.longitude.toFixed(5)}`
                        : "Not included in loaded requests"}
                    </span>
                  </div>
                  <div className="detail-field">
                    <span className="caption muted">
                      <Clock3 size={14} /> ETA
                    </span>
                    <strong>
                      {selected.etaMinutes !== undefined
                        ? `${selected.etaMinutes} min`
                        : "Unavailable"}
                    </strong>
                    <span className="caption">
                      {selected.finalFare
                        ? formatMoney(selected.finalFare.amountMinor)
                        : "Final fare recorded at completion"}
                    </span>
                  </div>
                </div>
                {stageIndex >= 0 && stageIndex < 7 && (
                  <div className="trip-actions">
                    <Button
                      variant="danger"
                      disabled={busy || !can("trip.cancel")}
                      onClick={openCancel}
                    >
                      <X size={18} />
                      Cancel trip
                    </Button>
                    <Button
                      disabled={busy || !can("trip.transition")}
                      onClick={() => advance(selected)}
                    >
                      {busy ? "Confirming…" : actionLabels[stageIndex]}
                      <ArrowRight size={18} />
                    </Button>
                  </div>
                )}
                {selected.status === "COMPLETED" && can("cash.record") && (
                  <div className="trip-actions">
                    <p className="caption muted">
                      Cash recording requires identity verification.
                    </p>
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setDialog("cash");
                        setFare(
                          selected.finalFare
                            ? String(
                                Number(selected.finalFare.amountMinor) / 100,
                              )
                            : "",
                        );
                        setError("");
                      }}
                    >
                      <Banknote size={18} />
                      Record cash received
                    </Button>
                  </div>
                )}
              </Card>
            )}
            {selected && (
              <Card className="panel">
                <div className="panel-header">
                  <div>
                    <h2 className="panel-title">Ambulance tracking</h2>
                    <p className="panel-description">
                      {mode === "demo"
                        ? "Sample Kathmandu Valley positions"
                        : "Latest position from trip tracking"}
                    </p>
                  </div>
                  <Chip
                    tone={
                      freshness === "LIVE"
                        ? "teal"
                        : freshness === "STALE"
                          ? "warning"
                          : "neutral"
                    }
                  >
                    <span className="status-dot" />
                    {freshness}
                    {trackingAge !== undefined ? ` · ${trackingAge}s old` : ""}
                  </Chip>
                </div>
                <OperationsMap
                  tripId={selected.id}
                  {...(tracking && { tracking })}
                />
                <div className="tracking-stats">
                  {[
                    [
                      "Position",
                      trackingPoint
                        ? `${trackingPoint.latitude.toFixed(5)}, ${trackingPoint.longitude.toFixed(5)}`
                        : "Unavailable",
                    ],
                    [
                      "Accuracy",
                      tracking?.position
                        ? `${tracking.position.accuracyMeters} m`
                        : "Unavailable",
                    ],
                    [
                      "Heading",
                      tracking?.position?.headingDegrees !== undefined
                        ? `${tracking.position.headingDegrees}°`
                        : "Unavailable",
                    ],
                    [
                      "Speed",
                      tracking?.position?.speedMetersPerSecond !== undefined
                        ? `${Math.round(tracking.position.speedMetersPerSecond * 3.6)} km/h`
                        : "Unavailable",
                    ],
                    ["Quality", tracking?.quality ?? "Unavailable"],
                    ["Sequence", tracking?.sequence ?? "Unavailable"],
                  ].map(([label, value]) => (
                    <div className="detail-field" key={label}>
                      <span className="caption muted">{label}</span>
                      <strong>{value}</strong>
                    </div>
                  ))}
                </div>
              </Card>
            )}
            {selected && <AmbulanceCommunications tripId={selected.id} />}
          </>
        )}
        {dialog && selected && (
          <Modal
            title={
              dialog === "cash"
                ? "Record cash received"
                : dialog === "completion"
                  ? "Complete trip"
                  : "Cancel trip"
            }
            onClose={() => !busy && setDialog(null)}
          >
            <p className="muted">
              {selected.bookingReference ??
                booking?.bookingReference ??
                selected.id.slice(0, 8)}{" "}
              · {ambulance?.plateNumber}
            </p>
            <form onSubmit={submit} className="stack gap-16">
              {dialog === "cash" ? (
                <>
                  <div className="callout">
                    <Banknote size={20} />
                    <span>
                      Record cash collected for this completed trip. Recorded
                      fare:{" "}
                      <strong>
                        {selected.finalFare
                          ? formatMoney(selected.finalFare.amountMinor)
                          : "Unavailable"}
                      </strong>
                      .
                    </span>
                  </div>
                  <Field label="Cash received (Rs)">
                    <Input
                      className="input"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      max="9999999"
                      step="0.01"
                      required
                      value={fare}
                      onChange={(e) => setFare(e.target.value)}
                    />
                  </Field>
                  <p className="caption muted">
                    Verify the received amount before recording. This is a
                    protected action.
                  </p>
                </>
              ) : dialog === "completion" ? (
                <>
                  <div className="callout">
                    <Gauge size={20} />
                    <span>
                      Record odometer readings in kilometres. The fare is stored
                      in NPR minor units.
                    </span>
                  </div>
                  <div className="detail-grid">
                    <Field label="Pickup odometer (km)">
                      <Input
                        className="input"
                        inputMode="decimal"
                        type="number"
                        min="0"
                        step="0.001"
                        required
                        value={pickup}
                        onChange={(e) => setPickup(e.target.value)}
                        placeholder="e.g. 42810.500"
                      />
                    </Field>
                    <Field label="Completion odometer (km)">
                      <Input
                        className="input"
                        inputMode="decimal"
                        type="number"
                        min="0"
                        step="0.001"
                        required
                        value={completion}
                        onChange={(e) => setCompletion(e.target.value)}
                        placeholder="e.g. 42818.250"
                      />
                    </Field>
                  </div>
                  <div className="callout">
                    <Navigation size={20} />
                    <span>
                      Distance travelled:{" "}
                      <strong>
                        {pickup &&
                        completion &&
                        Number(completion) > Number(pickup)
                          ? `${(Number(completion) - Number(pickup)).toFixed(3)} km`
                          : "Enter odometer readings"}
                      </strong>
                    </span>
                  </div>
                  <Field label="Final fare (Rs)">
                    <Input
                      className="input"
                      inputMode="decimal"
                      type="number"
                      min="0"
                      step="0.01"
                      required
                      value={fare}
                      onChange={(e) => setFare(e.target.value)}
                      placeholder="e.g. 1250"
                    />
                  </Field>
                  <Field label="Fare provenance">
                    <NativeSelect
                      className="select"
                      value={provenance}
                      onChange={(e) => setProvenance(e.target.value)}
                    >
                      <option value="DISPATCHER_CONFIRMED">
                        Dispatcher confirmed
                      </option>
                      <option value="ODOMETER_RECORDED">
                        Odometer recorded
                      </option>
                      <option value="MANUAL_ADJUSTMENT">
                        Manual adjustment
                      </option>
                    </NativeSelect>
                  </Field>
                  <p className="caption muted">
                    Final fare:{" "}
                    {fare
                      ? formatMoney(String(Math.round(Number(fare) * 100)))
                      : "Not entered"}
                  </p>
                </>
              ) : (
                <>
                  {patientOnBoard && (
                    <div className="callout callout-danger">
                      <ShieldAlert size={24} />
                      <div>
                        <strong>A patient is already on board.</strong>
                        <p>
                          Confirm a safe handover and transport arrangement
                          before cancelling. This override is recorded for
                          review.
                        </p>
                      </div>
                    </div>
                  )}
                  <Field
                    label="Cancellation reason"
                    hint="The reason becomes part of the booking and trip audit trail."
                  >
                    <Textarea
                      className="textarea"
                      rows={4}
                      minLength={3}
                      maxLength={1024}
                      required
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="Explain the cancellation and safe handover plan"
                    />
                  </Field>
                  {patientOnBoard && (
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={override}
                        onChange={(e) => setOverride(e.target.checked)}
                      />
                      <span>
                        I confirm a safe patient handover and authorize this
                        cancellation override.
                      </span>
                    </label>
                  )}
                </>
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
                  onClick={() => setDialog(null)}
                >
                  {dialog === "cash" ? "Cancel" : "Keep trip open"}
                </Button>
                <Button
                  type="submit"
                  variant={dialog === "cancellation" ? "danger" : "primary"}
                  disabled={
                    busy ||
                    (dialog === "cancellation" && patientOnBoard && !override)
                  }
                >
                  {busy
                    ? "Submitting…"
                    : dialog === "cash"
                      ? "Record cash collection"
                      : dialog === "completion"
                        ? "Record completion"
                        : "Confirm cancellation"}
                </Button>
              </div>
              {mode === "demo" && (
                <p className="caption muted">
                  DEMO · Changes affect sample operations only.
                </p>
              )}
            </form>
          </Modal>
        )}
      </TabsContent>
    </Tabs>
  );
}
