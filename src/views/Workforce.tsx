import {
  ArrowUpRight,
  CheckCircle2,
  CircleUserRound,
  FileCheck2,
  ShieldCheck,
  UserCheck,
  Users,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import ApplicationDocuments from "../components/ApplicationDocuments";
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
import { formatDate, humanize, initials } from "../lib/format";
import { useUrlFilter } from "../lib/navigation/use-url-filter";
import { useAdmin } from "../state/AdminContext";
import type { Driver, DriverApplication } from "../types";

const eligibility: Record<string, [string, string]> = {
  VERIFICATION_NOT_VALID: [
    "Verification needs attention",
    "Review the licence and driver verification application.",
  ],
  ACCOUNT_NOT_ACTIVE: [
    "Driver account is not active",
    "Review the account restriction before restoring access.",
  ],
  NOT_AVAILABLE_FOR_DUTY: [
    "Not available for duty",
    "Set duty status to Available once the driver is ready.",
  ],
  NO_ACTIVE_FACILITY_AFFILIATION: [
    "No active hospital affiliation",
    "Ask your hospital administrator to review access and affiliation.",
  ],
  DOCUMENTS_NOT_CURRENT: [
    "Documents are missing or expired",
    "Upload current driver licence and identity documents.",
  ],
  ACTIVE_TRIP_CONFLICT: [
    "Already assigned to a trip",
    "Complete the active trip before a new assignment.",
  ],
};
const driverName = (d: Driver) =>
  d.displayName ?? d.name ?? `Driver ${d.id.slice(0, 8)}`;

export function Drivers() {
  const { drivers, can, mutate, session } = useAdmin();
  const [search, setSearch] = useUrlFilter("search", "");
  const [filter, setFilter] = useUrlFilter("filter", "ALL");
  const [selected, setSelected] = useState<Driver | null>(null);
  const [action, setAction] = useState("duty-status-changes");
  const [status, setStatus] = useState("AVAILABLE");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const rows = drivers.filter(
    (d) =>
      [driverName(d), d.licenceNumber ?? ""]
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()) &&
      (filter === "ALL" ||
        (filter === "ELIGIBLE" ? d.eligible : d.dutyStatus === filter)),
  );
  const active = selected
    ? (drivers.find((d) => d.id === selected.id) ?? selected)
    : null;
  const submit = async () => {
    if (!active) return;
    if (reason.trim().length < 3) {
      setError("Add a reason with at least 3 characters.");
      return;
    }
    setBusy(true);
    const ok = await mutate("drivers", active.id, action, { status, reason });
    setBusy(false);
    if (ok) setSelected(null);
  };
  return (
    <>
      <PageHeading
        eyebrow="WORKFORCE"
        title="Drivers"
        description="The people behind every response. Keep their readiness clear."
      />
      <div className="card-grid management-stats">
        <Card>
          <div className="flex gap-8 muted">
            <Users size={20} />
            Registered drivers
          </div>
          <div className="metric-value">{drivers.length}</div>
        </Card>
        <Card>
          <div className="flex gap-8 muted">
            <UserCheck size={20} />
            Eligible for dispatch
          </div>
          <div className="metric-value">
            {drivers.filter((d) => d.eligible).length}
          </div>
        </Card>
        <Card>
          <div className="flex gap-8 muted">
            <ShieldCheck size={20} />
            On a trip
          </div>
          <div className="metric-value">
            {drivers.filter((d) => d.dutyStatus === "ON_TRIP").length}
          </div>
        </Card>
      </div>
      <Card>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Driver roster</h2>
            <p className="panel-description">
              Only verified, eligible, available drivers can receive
              assignments.
            </p>
          </div>
        </div>
        <div className="toolbar">
          <Input
            className="input"
            aria-label="Search drivers"
            placeholder="Search name or licence number…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <NativeSelect
            className="select"
            aria-label="Filter drivers"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="ALL">All drivers</option>
            <option value="ELIGIBLE">Dispatch eligible</option>
            {[
              "AVAILABLE",
              "ON_TRIP",
              "RESERVED",
              "OFF_DUTY",
              "UNAVAILABLE",
            ].map((s) => (
              <option key={s} value={s}>
                {humanize(s)}
              </option>
            ))}
          </NativeSelect>
        </div>
        {rows.length ? (
          <div className="table-wrap">
            <LoadedPage rows={rows} label="drivers" filterKey={search + filter}>
              {(visible) => (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Driver</th>
                      <th>Duty</th>
                      <th>Verification</th>
                      <th>Eligibility</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((d) => (
                      <tr key={d.id}>
                        <td data-label="Driver">
                          <div className="flex gap-12">
                            <span className="avatar">
                              {initials(driverName(d))}
                            </span>
                            <div>
                              <strong>{driverName(d)}</strong>
                              <p className="caption muted">
                                {d.licenceNumber ?? "Licence not supplied"}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td data-label="Duty">
                          <Chip
                            tone={
                              d.dutyStatus === "AVAILABLE" ? "teal" : "neutral"
                            }
                          >
                            {humanize(d.dutyStatus)}
                          </Chip>
                        </td>
                        <td data-label="Verification">
                          <Chip
                            tone={
                              d.verificationStatus === "VERIFIED"
                                ? "success"
                                : ["EXPIRED", "REJECTED"].includes(
                                      d.verificationStatus,
                                    )
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {humanize(d.verificationStatus)}
                          </Chip>
                        </td>
                        <td data-label="Eligibility">
                          <span
                            className="flex gap-8"
                            style={{
                              color: d.eligible
                                ? "var(--accentText)"
                                : "var(--textSecondary)",
                            }}
                          >
                            {d.eligible ? (
                              <CheckCircle2 size={16} />
                            ) : (
                              <XCircle size={16} />
                            )}{" "}
                            {d.eligible
                              ? "Eligible"
                              : `${d.eligibilityReasons.length} eligibility ${d.eligibilityReasons.length === 1 ? "issue" : "issues"}`}
                          </span>
                        </td>
                        <td data-label="Actions">
                          <Button
                            variant="ghost"
                            compact
                            onClick={() => {
                              setSelected(d);
                              setAction("duty-status-changes");
                              setStatus("AVAILABLE");
                              setReason("");
                              setError("");
                            }}
                          >
                            View driver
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
            icon={CircleUserRound}
            title="No drivers match"
            description="Clear filters to see all drivers at this hospital."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setFilter("ALL");
                  setSearch("");
                }}
              >
                Clear filters
              </Button>
            }
          />
        )}
      </Card>
      {active && (
        <Modal title={driverName(active)} onClose={() => setSelected(null)}>
          <div className="stack gap-16">
            <div className="detail-grid">
              <div className="detail-field">
                <span className="caption muted">ACCOUNT</span>
                <Chip
                  tone={
                    active.accountStatus === "ACTIVE" ? "success" : "danger"
                  }
                >
                  {humanize(active.accountStatus)}
                </Chip>
              </div>
              <div className="detail-field">
                <span className="caption muted">LICENCE EXPIRES</span>
                <strong>
                  {active.licenceExpiresOn
                    ? formatDate(active.licenceExpiresOn)
                    : "Not supplied"}
                </strong>
              </div>
              <div className="detail-field">
                <span className="caption muted">HOSPITAL AFFILIATION</span>
                <strong>
                  {active.facilityIds.includes(session.facilityId)
                    ? "Active"
                    : "Not affiliated"}
                </strong>
              </div>
              <div className="detail-field">
                <span className="caption muted">PHONE</span>
                <strong>{active.phone ?? "Not supplied"}</strong>
              </div>
            </div>
            <h3 className="panel-title">Dispatch eligibility</h3>
            {active.eligibilityReasons.length ? (
              active.eligibilityReasons.map((r) => (
                <div className="callout callout-warning" key={r}>
                  <XCircle size={20} />
                  <div>
                    <strong>{eligibility[r]?.[0] ?? humanize(r)}</strong>
                    <p>
                      {eligibility[r]?.[1] ??
                        "Resolve this issue before assigning a trip."}
                    </p>
                  </div>
                </div>
              ))
            ) : (
              <div className="callout">
                <CheckCircle2 />
                <p>This driver passes all dispatch eligibility checks.</p>
              </div>
            )}
            {(can("driver.manage") || can("driver.suspend")) && (
              <>
                <Field label="Change type">
                  <NativeSelect
                    className="select"
                    value={action}
                    onChange={(e) => {
                      setAction(e.target.value);
                      setStatus(
                        e.target.value === "account-status-changes"
                          ? "SUSPENDED"
                          : "AVAILABLE",
                      );
                    }}
                  >
                    {can("driver.manage") && (
                      <option value="duty-status-changes">Duty status</option>
                    )}
                    {can("driver.suspend") && (
                      <option value="account-status-changes">
                        Account status · requires AAL2
                      </option>
                    )}
                  </NativeSelect>
                </Field>
                <Field label="New status">
                  <NativeSelect
                    className="select"
                    value={status}
                    onChange={(e) => setStatus(e.target.value)}
                  >
                    {(action === "account-status-changes"
                      ? ["ACTIVE", "SUSPENDED", "DEACTIVATED"]
                      : ["AVAILABLE", "OFF_DUTY", "UNAVAILABLE"]
                    ).map((s) => (
                      <option key={s} value={s}>
                        {humanize(s)}
                      </option>
                    ))}
                  </NativeSelect>
                </Field>
                {action === "account-status-changes" && status !== "ACTIVE" && (
                  <div className="callout callout-danger">
                    <ShieldCheck />
                    <p>
                      {humanize(status)} drivers cannot accept assignments.
                      Record a reason before continuing.
                    </p>
                  </div>
                )}
                <Field label="Reason" error={error}>
                  <Textarea
                    className="textarea"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    placeholder="Explain this change…"
                  />
                </Field>
                <Button
                  variant={
                    action === "account-status-changes" && status !== "ACTIVE"
                      ? "danger"
                      : "primary"
                  }
                  disabled={busy}
                  onClick={submit}
                >
                  Confirm {humanize(status).toLowerCase()}
                </Button>
              </>
            )}
          </div>
        </Modal>
      )}
    </>
  );
}

export function Applications() {
  const { applications, can, mutate } = useAdmin();
  const [selected, setSelected] = useState<DriverApplication | null>(null);
  const [decision, setDecision] = useState("approvals");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    if (!selected) return;
    if (reason.trim().length < 3) {
      setError("Explain your decision in at least 3 characters.");
      return;
    }
    setBusy(true);
    const ok = await mutate("applications", selected.id, decision, { reason });
    setBusy(false);
    if (ok) setSelected(null);
  };
  return (
    <>
      <PageHeading
        eyebrow="WORKFORCE REVIEW"
        title="Driver applications"
        description="Review identity, driver photos, vehicle documents, and licences with a recorded decision."
      />
      <Card>
        <div className="panel-header">
          <h2 className="panel-title">Application queue</h2>
          <Chip tone="warning">
            {
              applications.filter((a) =>
                ["SUBMITTED", "NEEDS_INFORMATION"].includes(a.status),
              ).length
            }{" "}
            awaiting review
          </Chip>
        </div>
        {applications.length ? (
          <div className="table-wrap">
            <LoadedPage rows={applications} label="applications" filterKey={""}>
              {(visible) => (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Applicant</th>
                      <th>Licence expiry</th>
                      <th>Status</th>
                      <th>Review</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((a) => (
                      <tr key={a.id}>
                        <td data-label="Applicant">
                          <strong>
                            {a.displayName ??
                              a.name ??
                              `Applicant ${a.id.slice(0, 8)}`}
                          </strong>
                          <p className="caption muted">
                            Licence {a.licenceNumber}
                          </p>
                        </td>
                        <td data-label="Licence expiry">
                          {formatDate(a.licenceExpiresOn)}
                        </td>
                        <td data-label="Status">
                          <Chip
                            tone={
                              a.status === "APPROVED"
                                ? "success"
                                : a.status === "REJECTED"
                                  ? "danger"
                                  : "warning"
                            }
                          >
                            {humanize(a.status)}
                          </Chip>
                        </td>
                        <td data-label="Review">
                          {can("driver.verify") &&
                          ["SUBMITTED", "NEEDS_INFORMATION"].includes(
                            a.status,
                          ) ? (
                            <Button
                              variant="ghost"
                              compact
                              onClick={() => {
                                setSelected(a);
                                setDecision("approvals");
                                setReason("");
                                setError("");
                              }}
                            >
                              Review application
                              <ArrowUpRight size={16} />
                            </Button>
                          ) : (
                            <span className="caption muted">
                              Decision recorded
                            </span>
                          )}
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
            icon={FileCheck2}
            title="No applications awaiting review"
            description="New driver submissions will appear here with their licence and supporting documents."
          />
        )}
      </Card>
      {selected && (
        <Modal
          title={`Review · ${selected.displayName ?? selected.name ?? "Driver application"}`}
          onClose={() => setSelected(null)}
          wide
          focusTitle
        >
          <form
            className="stack gap-16"
            onSubmit={(e) => {
              e.preventDefault();
              void submit();
            }}
          >
            <div className="callout">
              <FileCheck2 />
              <p>
                Licence {selected.licenceNumber} · expires{" "}
                {formatDate(selected.licenceExpiresOn)}. Verify supporting
                documents before approval.
              </p>
            </div>
            <ApplicationDocuments
              key={selected.id}
              applicationId={selected.id}
            />
            <Field label="Review decision">
              <NativeSelect
                className="select"
                value={decision}
                onChange={(e) => setDecision(e.target.value)}
              >
                <option value="approvals">Approve application</option>
                <option value="information-requests">
                  Request more information
                </option>
                <option value="rejections">Reject application</option>
              </NativeSelect>
            </Field>
            <Field label="Decision reason" error={error}>
              <Textarea
                className="textarea"
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe your review and any required corrections…"
              />
            </Field>
            <p className="caption muted">
              All application decisions require AAL2 verification.
            </p>
            <Button
              type="submit"
              variant={decision === "rejections" ? "danger" : "primary"}
              disabled={busy}
            >
              {busy ? "Submitting…" : "Confirm decision"}
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
