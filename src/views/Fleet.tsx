import {
  Ambulance as AmbulanceIcon,
  ArrowUpRight,
  CheckCircle2,
  ClipboardCheck,
  Plus,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { useState } from "react";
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
import { formatDateTime, humanize } from "../lib/format";
import { useUrlFilter } from "../lib/navigation/use-url-filter";
import { useAdmin } from "../state/AdminContext";
import type { Ambulance } from "../types";

const readiness: Record<string, [string, string]> = {
  COMPLIANCE_NOT_APPROVED: [
    "Compliance approval required",
    "Review ambulance compliance documents before dispatch.",
  ],
  DOCUMENTS_NOT_CURRENT: [
    "Documents need attention",
    "Upload current registration, insurance, and operating documents.",
  ],
  REQUIRED_EQUIPMENT_NOT_READY: [
    "Required equipment unavailable",
    "Inspect and replenish required ambulance equipment.",
  ],
  MAINTENANCE_BLOCK: [
    "Maintenance blocks dispatch",
    "Complete the maintenance inspection before returning to service.",
  ],
  ACTIVE_TRIP_CONFLICT: [
    "Assigned to an active trip",
    "Finish the current trip before another assignment.",
  ],
};
const canDispatch = (a: Ambulance) =>
  a.operationalStatus === "AVAILABLE" &&
  a.complianceStatus === "APPROVED" &&
  a.readinessStatus === "READY" &&
  !a.readinessReasons.length;
const statusTone = (status: string) =>
  status === "AVAILABLE"
    ? "teal"
    : status === "MAINTENANCE"
      ? "warning"
      : status === "OUT_OF_SERVICE"
        ? "danger"
        : "neutral";

export function Ambulances() {
  const admin = useAdmin();
  const { ambulances, can, mutate, session } = admin;
  const [search, setSearch] = useUrlFilter("search", "");
  const [filter, setFilter] = useUrlFilter("filter", "ALL");
  const [selected, setSelected] = useState<Ambulance | null>(null);
  const [editing, setEditing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [status, setStatus] = useState("OFFLINE");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [plate, setPlate] = useState("");
  const [category, setCategory] = useState("BLS");
  const ready = ambulances.filter(canDispatch).length;
  const rows = ambulances.filter(
    (a) =>
      a.plateNumber.toLowerCase().includes(search.toLowerCase()) &&
      (filter === "ALL" ||
        (filter === "READY" ? canDispatch(a) : a.operationalStatus === filter)),
  );
  const active = selected
    ? (ambulances.find((a) => a.id === selected.id) ?? selected)
    : null;
  const save = async () => {
    if (!/^[A-Za-z0-9 -]{3,32}$/.test(plate)) {
      setError(
        "Enter a valid plate number using letters, numbers, spaces, or hyphens.",
      );
      return;
    }
    if (creating && !session.facilityId) {
      setError("Connect this hospital before adding an ambulance.");
      return;
    }
    if (!creating && !active) return;
    setBusy(true);
    const ok = await mutate(
      "ambulances",
      creating ? "" : (active?.id ?? ""),
      creating ? "create" : "update",
      {
        plateNumber: plate,
        category,
        ...(creating ? { facilityId: session.facilityId } : {}),
      },
    );
    setBusy(false);
    if (ok) {
      setCreating(false);
      setEditing(false);
    }
  };
  const change = async () => {
    if (!active) return;
    if (reason.trim().length < 3) {
      setError("Provide a reason of at least 3 characters.");
      return;
    }
    setBusy(true);
    const ok = await mutate(
      "ambulances",
      active.id,
      "operational-status-changes",
      { status, reason },
    );
    setBusy(false);
    if (ok) {
      setSelected(null);
      setReason("");
    }
  };
  return (
    <>
      <PageHeading
        eyebrow="FLEET MANAGEMENT"
        title="Ambulances"
        description="Every vehicle accounted for. Every dispatch ready."
        actions={
          can("ambulance.manage") ? (
            <Button
              onClick={() => {
                setCreating(true);
                setPlate("");
                setCategory("BLS");
                setError("");
              }}
            >
              <Plus />
              Add ambulance
            </Button>
          ) : undefined
        }
      />
      <div className="card-grid management-stats">
        {(
          [
            [AmbulanceIcon, "Total fleet", ambulances.length],
            [ShieldCheck, "Dispatch ready", ready],
            [
              ArrowUpRight,
              "On assignment",
              ambulances.filter((a) =>
                ["DISPATCHED", "RESERVED"].includes(a.operationalStatus),
              ).length,
            ],
            [
              Wrench,
              "Maintenance",
              ambulances.filter((a) => a.operationalStatus === "MAINTENANCE")
                .length,
            ],
          ] as const
        ).map(([Icon, label, value]) => (
          <Card key={label}>
            <div className="flex gap-8 muted">
              <Icon size={20} />
              <span>{label}</span>
            </div>
            <div className="metric-value">{value}</div>
          </Card>
        ))}
      </div>
      <Card>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Fleet registry</h2>
            <p className="panel-description">
              Availability requires operational, equipment, and compliance
              readiness.
            </p>
          </div>
          <Chip tone="teal">{ready} ready for dispatch</Chip>
        </div>
        <div className="toolbar">
          <Input
            className="input"
            aria-label="Search ambulance plates"
            placeholder="Search by plate number…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <NativeSelect
            className="select"
            aria-label="Fleet status filter"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="ALL">All statuses</option>
            <option value="READY">Dispatch ready</option>
            {[
              "DISPATCHED",
              "RESERVED",
              "MAINTENANCE",
              "OFFLINE",
              "OUT_OF_SERVICE",
            ].map((s) => (
              <option key={s}>{s}</option>
            ))}
          </NativeSelect>
        </div>
        {rows.length ? (
          <div className="table-wrap">
            <LoadedPage
              rows={rows}
              label="ambulances"
              filterKey={search + filter}
            >
              {(visible) => (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Ambulance</th>
                      <th>Operational status</th>
                      <th>Compliance</th>
                      <th>Dispatch readiness</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((a) => (
                      <tr key={a.id}>
                        <td data-label="Ambulance">
                          <div className="flex gap-12">
                            <span className="table-icon">
                              <AmbulanceIcon size={20} />
                            </span>
                            <div>
                              <strong>{a.plateNumber}</strong>
                              <p className="caption muted">
                                {humanize(a.category)} · Version {a.version}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td data-label="Status">
                          <Chip tone={statusTone(a.operationalStatus)}>
                            {a.operationalStatus === "AVAILABLE" &&
                            !canDispatch(a)
                              ? "Availability blocked"
                              : humanize(a.operationalStatus)}
                          </Chip>
                        </td>
                        <td data-label="Compliance">
                          <Chip
                            tone={
                              a.complianceStatus === "APPROVED"
                                ? "success"
                                : ["EXPIRED", "REJECTED", "SUSPENDED"].includes(
                                      a.complianceStatus,
                                    )
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {humanize(a.complianceStatus)}
                          </Chip>
                        </td>
                        <td data-label="Readiness">
                          {canDispatch(a) ? (
                            <span
                              className="flex gap-8"
                              style={{ color: "var(--accentText)" }}
                            >
                              <CheckCircle2 size={16} />
                              Ready
                            </span>
                          ) : (
                            <span className="flex gap-8 muted">
                              <XCircle size={16} />
                              {a.readinessReasons.length
                                ? `${a.readinessReasons.length} readiness ${a.readinessReasons.length === 1 ? "issue" : "issues"}`
                                : "Currently unavailable"}
                            </span>
                          )}
                        </td>
                        <td data-label="Actions">
                          <Button
                            variant="ghost"
                            compact
                            onClick={() => {
                              setSelected(a);
                              setStatus(a.operationalStatus);
                              setReason("");
                              setError("");
                            }}
                          >
                            View details
                            <ArrowUpRight size={16} />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </LoadedPage>
          </div>
        ) : (
          <EmptyState
            icon={AmbulanceIcon}
            title="No ambulances match"
            description="Change the filter or add your hospital’s first ambulance."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setSearch("");
                  setFilter("ALL");
                }}
              >
                Clear filters
              </Button>
            }
          />
        )}
      </Card>
      {active && !editing && (
        <Modal title={active.plateNumber} onClose={() => setSelected(null)}>
          <div className="stack gap-16">
            <div className="detail-grid">
              <div className="detail-field">
                <span className="caption muted">CATEGORY</span>
                <strong>{humanize(active.category)}</strong>
              </div>
              <div className="detail-field">
                <span className="caption muted">COMPLIANCE</span>
                <Chip
                  tone={
                    active.complianceStatus === "APPROVED"
                      ? "success"
                      : "warning"
                  }
                >
                  {humanize(active.complianceStatus)}
                </Chip>
              </div>
            </div>
            <h3 className="panel-title">Dispatch readiness checklist</h3>
            {active.readinessReasons.length ? (
              active.readinessReasons.map((r) => (
                <div className="callout callout-warning" key={r}>
                  <ClipboardCheck size={20} />
                  <div>
                    <strong>{readiness[r]?.[0] ?? humanize(r)}</strong>
                    <p>
                      {readiness[r]?.[1] ??
                        "Resolve this requirement before dispatch."}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="callout">
                <CheckCircle2 />
                <p>
                  Compliance, documents, equipment, and trip conflict checks
                  passed.
                </p>
              </div>
            )}
            {can("ambulance.status.change") && (
              <>
                <Field label="Operational status">
                  <NativeSelect
                    className="select"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    {[
                      "OFFLINE",
                      "AVAILABLE",
                      "MAINTENANCE",
                      "OUT_OF_SERVICE",
                    ].map((s) => (
                      <option
                        key={s}
                        value={s}
                        disabled={
                          s === "AVAILABLE" &&
                          active.readinessReasons.length > 0
                        }
                      >
                        {humanize(s)}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                <Field label="Reason for change" error={error}>
                  <Textarea
                    className="textarea"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Describe the operational reason…"
                  />
                </Field>
                <p className="caption muted">
                  This action requires a verified AAL2 session.
                </p>
                <Button
                  onClick={change}
                  disabled={busy || status === active.operationalStatus}
                >
                  Update operational status
                </Button>
              </>
            )}
            {can("ambulance.manage") && (
              <Button
                variant="secondary"
                onClick={() => {
                  setEditing(true);
                  setPlate(active.plateNumber);
                  setCategory(active.category);
                  setError("");
                }}
              >
                Edit vehicle details
              </Button>
            )}
          </div>
        </Modal>
      )}
      {(creating || editing) && (
        <Modal
          title={creating ? "Add ambulance" : "Edit ambulance"}
          onClose={() => {
            setCreating(false);
            setEditing(false);
          }}
        >
          <form
            className="stack gap-16"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label="Plate number" error={error}>
              <Input
                className="input"
                value={plate}
                onChange={(e) => setPlate(e.target.value)}
                placeholder="BA 12 PA 4821"
                required
              />
            </Field>
            <Field label="Service category">
              <NativeSelect
                className="select"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="BLS">Basic life support (BLS)</option>
                <option value="ALS">Advanced life support (ALS)</option>
                <option value="PATIENT_TRANSPORT">Patient transport</option>
              </NativeSelect>
            </Field>
            {creating && (
              <div className="detail-field">
                <span>Hospital</span>
                <strong>
                  {admin.facilities.find(
                    (facility) => facility.id === session.facilityId,
                  )?.name ?? "Connected hospital"}
                </strong>
              </div>
            )}
            <div className="callout">
              <ShieldCheck size={20} />
              <p>
                New ambulances start offline and require compliance approval
                before dispatch.
              </p>
            </div>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : creating ? "Add ambulance" : "Save vehicle"}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function Maintenance() {
  const { maintenance, ambulances, can, mutate } = useAdmin();
  const [open, setOpen] = useState(false);
  const [ambulanceId, setAmbulanceId] = useState(ambulances[0]?.id ?? "");
  const [type, setType] = useState("PLANNED");
  const [status, setStatus] = useState("SCHEDULED");
  const [date, setDate] = useState("");
  const [odometer, setOdometer] = useState("");
  const [notes, setNotes] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!ambulanceId || !date || notes.trim().length < 3) {
      setError(
        "Select an ambulance, scheduled date, and add at least 3 characters of notes.",
      );
      return;
    }
    if (
      odometer &&
      (!Number.isFinite(Number(odometer)) || Number(odometer) < 0)
    ) {
      setError("Odometer must be zero or greater.");
      return;
    }
    setBusy(true);
    const ok = await mutate("maintenance", ambulanceId, "create", {
      maintenanceType: type,
      status,
      scheduledFor: new Date(date).toISOString(),
      notes,
      ...(odometer
        ? { odometerMeters: Math.round(Number(odometer) * 1000) }
        : {}),
    });
    setBusy(false);
    if (ok) {
      setOpen(false);
      setNotes("");
    }
  };
  return (
    <>
      <PageHeading
        eyebrow="FLEET CARE"
        title="Maintenance"
        description="Plan inspections and keep downtime visible to dispatch."
        actions={
          can("maintenance.manage") ? (
            <Button onClick={() => setOpen(true)}>
              <Plus />
              Schedule maintenance
            </Button>
          ) : undefined
        }
      />
      <div className="card-grid management-stats">
        {["SCHEDULED", "IN_PROGRESS", "COMPLETED"].map((s) => (
          <Card key={s}>
            <span className="muted">{humanize(s)}</span>
            <div className="metric-value">
              {maintenance.filter((m) => m.status === s).length}
            </div>
          </Card>
        ))}
      </div>
      <Card>
        <div className="panel-header">
          <h2 className="panel-title">Maintenance log</h2>
          <Chip tone="neutral">{maintenance.length} records</Chip>
        </div>
        {maintenance.length ? (
          <div className="table-wrap">
            <LoadedPage rows={maintenance} label="maintenance" filterKey={""}>
              {(visible) => (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Ambulance</th>
                      <th>Type / notes</th>
                      <th>Scheduled</th>
                      <th>Status</th>
                      <th>Odometer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((m) => (
                      <tr key={m.id}>
                        <td data-label="Ambulance">
                          <strong>
                            {ambulances.find((a) => a.id === m.ambulanceId)
                              ?.plateNumber ??
                              m.plateNumber ??
                              m.ambulanceId}
                          </strong>
                        </td>
                        <td data-label="Type">
                          <strong>{humanize(m.maintenanceType)}</strong>
                          <p className="caption muted">{m.notes}</p>
                        </td>
                        <td data-label="Scheduled">
                          {formatDateTime(m.scheduledFor)}
                        </td>
                        <td data-label="Status">
                          <Chip
                            tone={
                              m.status === "IN_PROGRESS"
                                ? "warning"
                                : m.status === "COMPLETED"
                                  ? "success"
                                  : "neutral"
                            }
                          >
                            {humanize(m.status)}
                          </Chip>
                        </td>
                        <td data-label="Odometer">
                          {m.odometerMeters !== undefined
                            ? `${(m.odometerMeters / 1000).toLocaleString()} km`
                            : "Not recorded"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </LoadedPage>
          </div>
        ) : (
          <EmptyState
            icon={Wrench}
            title="No maintenance records"
            description="Schedule an inspection to start the service history."
            action={
              can("maintenance.manage") ? (
                <Button onClick={() => setOpen(true)}>
                  Schedule inspection
                </Button>
              ) : undefined
            }
          />
        )}
      </Card>
      {open && (
        <Modal title="Schedule maintenance" onClose={() => setOpen(false)}>
          <form
            className="stack gap-16"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <Field label="Ambulance">
              <NativeSelect
                className="select"
                value={ambulanceId}
                onChange={(e) => setAmbulanceId(e.target.value)}
                required
              >
                <option value="">Select ambulance</option>
                {ambulances.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.plateNumber}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <div className="detail-grid">
              <Field label="Maintenance type">
                <NativeSelect
                  className="select"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                >
                  {["PLANNED", "UNPLANNED", "INSPECTION"].map((t) => (
                    <option key={t} value={t}>
                      {humanize(t)}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field label="Status">
                <NativeSelect
                  className="select"
                  value={status}
                  onChange={(e) => setStatus(e.target.value)}
                >
                  {["SCHEDULED", "IN_PROGRESS", "COMPLETED", "CANCELLED"].map(
                    (t) => (
                      <option key={t} value={t}>
                        {humanize(t)}
                      </option>
                    ),
                  )}
                </NativeSelect>
              </Field>
            </div>
            <Field label="Scheduled date and time (your local time)">
              <Input
                type="datetime-local"
                className="input"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Field label="Odometer (km)">
              <Input
                type="number"
                min="0"
                step="0.001"
                className="input"
                value={odometer}
                onChange={(e) => setOdometer(e.target.value)}
              />
            </Field>
            <Field label="Service notes" error={error}>
              <Textarea
                className="textarea"
                required
                minLength={3}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </Field>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save maintenance record"}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}

export function Equipment() {
  const { ambulances, can, mutate } = useAdmin();
  const [ambulanceId, setAmbulanceId] = useState(ambulances[0]?.id ?? "");
  const [open, setOpen] = useState(false);
  const [equipmentType, setEquipmentType] = useState("OXYGEN");
  const [required, setRequired] = useState(true);
  const [present, setPresent] = useState(true);
  const [expires, setExpires] = useState("");
  const [busy, setBusy] = useState(false);
  const active = ambulances.find((a) => a.id === ambulanceId);
  const items = active?.equipment ?? [];
  const save = async () => {
    setBusy(true);
    const ok = await mutate("equipment", ambulanceId, "update", {
      equipmentType,
      required,
      present,
      ...(expires ? { expiresOn: expires } : {}),
    });
    setBusy(false);
    if (ok) setOpen(false);
  };
  return (
    <>
      <PageHeading
        eyebrow="FLEET READINESS"
        title="Equipment"
        description="Check critical supplies before an ambulance enters service."
        actions={
          can("ambulance.manage") ? (
            <Button disabled={!active} onClick={() => setOpen(true)}>
              <Plus />
              Record equipment
            </Button>
          ) : undefined
        }
      />
      <Card>
        <div className="toolbar">
          <Field label="Ambulance">
            <NativeSelect
              className="select"
              value={ambulanceId}
              onChange={(e) => setAmbulanceId(e.target.value)}
            >
              <option value="">Select ambulance</option>
              {ambulances.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.plateNumber} · {humanize(a.category)}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {active && (
            <Chip
              tone={active.readinessStatus === "READY" ? "teal" : "warning"}
            >
              {humanize(active.readinessStatus)}
            </Chip>
          )}
        </div>
        <div className="callout">
          <ClipboardCheck />
          <p>
            Equipment is checked against fleet readiness. Live inventory details
            are unavailable through the current read API; use readiness reasons
            to identify missing requirements.
          </p>
        </div>
        {active?.readinessReasons.includes("REQUIRED_EQUIPMENT_NOT_READY") && (
          <div className="callout callout-warning">
            <XCircle />
            <p>
              Required equipment is missing or expired. Inspect this vehicle
              before dispatch.
            </p>
          </div>
        )}
        {items.length ? (
          <div className="table-wrap">
            <LoadedPage rows={items} label="equipment" filterKey={""}>
              {(visible) => (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Equipment</th>
                      <th>Required</th>
                      <th>Present</th>
                      <th>Expiry</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((i) => (
                      <tr key={i.equipmentType}>
                        <td data-label="Equipment">
                          {humanize(i.equipmentType)}
                        </td>
                        <td data-label="Required">
                          {i.required ? "Required" : "Optional"}
                        </td>
                        <td data-label="Present">
                          <Chip tone={i.present ? "success" : "warning"}>
                            {i.present ? "Present" : "Missing"}
                          </Chip>
                        </td>
                        <td data-label="Expiry">
                          {i.expiresOn ?? "No expiry recorded"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </LoadedPage>
          </div>
        ) : (
          <EmptyState
            icon={ClipboardCheck}
            title="No inventory details loaded"
            description="Record equipment for this vehicle. The readiness checklist remains the source of dispatch eligibility."
          />
        )}
      </Card>
      {open && (
        <Modal
          title={`Record equipment · ${active?.plateNumber}`}
          onClose={() => setOpen(false)}
        >
          <form
            className="stack gap-16"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            <Field label="Equipment type">
              <NativeSelect
                className="select"
                value={equipmentType}
                onChange={(e) => setEquipmentType(e.target.value)}
              >
                {[
                  "OXYGEN",
                  "STRETCHER",
                  "DEFIBRILLATOR",
                  "FIRST_AID_KIT",
                  "SUCTION_UNIT",
                  "VENTILATOR",
                ].map((t) => (
                  <option key={t} value={t}>
                    {humanize(t)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <label className="flex gap-12">
              <input
                type="checkbox"
                checked={required}
                onChange={(e) => setRequired(e.target.checked)}
              />
              Required for this ambulance
            </label>
            <label className="flex gap-12">
              <input
                type="checkbox"
                checked={present}
                onChange={(e) => setPresent(e.target.checked)}
              />
              Present and ready to use
            </label>
            <Field label="Expiry date (optional)">
              <Input
                type="date"
                className="input"
                value={expires}
                onChange={(e) => setExpires(e.target.value)}
              />
            </Field>
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : "Save equipment record"}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
