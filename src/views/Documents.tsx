import {
  AlertTriangle,
  CalendarDays,
  CheckCircle2,
  Download,
  FileCheck2,
  FileText,
  ShieldCheck,
  Upload,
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
import { formatDate, humanize } from "../lib/format";
import { useUrlFilter } from "../lib/navigation/use-url-filter";
import { useAdmin } from "../state/AdminContext";
import type { Document as ComplianceDocument } from "../types";

export default function Documents() {
  const {
    documents,
    ambulances,
    drivers,
    facilities,
    can,
    mutate,
    upload,
    downloadDocument,
    now,
    mode,
  } = useAdmin();
  const [filter, setFilter] = useUrlFilter("filter", "ALL");
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<ComplianceDocument | null>(null);
  const [decision, setDecision] = useState("APPROVED");
  const [reason, setReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [subjectType, setSubjectType] = useState("AMBULANCE");
  const [subjectId, setSubjectId] = useState(ambulances[0]?.id ?? "");
  const [documentType, setDocumentType] = useState("VEHICLE_REGISTRATION");
  const [expires, setExpires] = useState("");
  const days = (d: ComplianceDocument) =>
    d.expiresOn
      ? Math.ceil((new Date(d.expiresOn).getTime() - now) / 86400000)
      : null;
  const expired = (d: ComplianceDocument) => {
    const remaining = days(d);
    return (
      d.reviewStatus === "EXPIRED" || (remaining !== null && remaining < 0)
    );
  };
  const expiring = (d: ComplianceDocument) => {
    const remaining = days(d);
    return remaining !== null && remaining >= 0 && remaining <= 30;
  };
  const rows = documents.filter(
    (d) =>
      filter === "ALL" ||
      (filter === "EXPIRED"
        ? expired(d)
        : filter === "EXPIRING"
          ? expiring(d)
          : filter === "PENDING"
            ? d.reviewStatus === "PENDING"
            : d.reviewStatus === filter),
  );
  const subjects =
    subjectType === "AMBULANCE"
      ? ambulances.map((a) => ({ id: a.id, label: a.plateNumber }))
      : subjectType === "DRIVER"
        ? drivers.map((d) => ({
            id: d.id,
            label: d.displayName ?? d.name ?? d.id,
          }))
        : facilities.map((f) => ({ id: f.id, label: f.name }));
  const subjectLabel = (d: ComplianceDocument) =>
    d.subjectLabel ??
    (d.subjectType === "AMBULANCE"
      ? ambulances.find((a) => a.id === d.subjectId)?.plateNumber
      : d.subjectType === "DRIVER"
        ? drivers.find((s) => s.id === d.subjectId)?.displayName
        : facilities.find((f) => f.id === d.subjectId)?.name) ??
    d.subjectId;
  const save = async () => {
    if (!file || !subjectId) {
      setError("Select a subject and a document file.");
      return;
    }
    if (file.size === 0 || file.size > 15 * 1024 * 1024) {
      setError("Choose a non-empty document up to 15 MB.");
      return;
    }
    setBusy(true);
    const ok = await upload(file, {
      subjectType,
      subjectId,
      documentType,
      ...(expires ? { expiresOn: expires } : {}),
    });
    setBusy(false);
    if (ok) {
      setOpen(false);
      setFile(null);
      setExpires("");
    }
  };
  const review = async () => {
    if (!selected) return;
    if (reason.trim().length < 3) {
      setError("Add a decision reason with at least 3 characters.");
      return;
    }
    setBusy(true);
    const ok = await mutate("documents", selected.id, "reviews", {
      decision,
      reason,
    });
    setBusy(false);
    if (ok) setSelected(null);
  };
  const missing = [
    ...ambulances
      .filter((a) => a.readinessReasons.includes("DOCUMENTS_NOT_CURRENT"))
      .map((a) => ({ id: a.id, label: a.plateNumber, type: "AMBULANCE" })),
    ...drivers
      .filter((d) => d.eligibilityReasons.includes("DOCUMENTS_NOT_CURRENT"))
      .map((d) => ({
        id: d.id,
        label: d.displayName ?? d.name ?? d.id,
        type: "DRIVER",
      })),
  ];
  return (
    <>
      <PageHeading
        eyebrow="FLEET & WORKFORCE COMPLIANCE"
        title="Documents"
        description="Current documents keep your people and fleet ready for every response."
        actions={
          can("document.upload") ? (
            <Button
              onClick={() => {
                setOpen(true);
                setError("");
              }}
            >
              <Upload />
              Upload document
            </Button>
          ) : undefined
        }
      />
      <div className="card-grid management-stats">
        <Card>
          <div className="flex gap-8 muted">
            <FileCheck2 size={20} />
            Approved documents
          </div>
          <div className="metric-value">
            {
              documents.filter(
                (d) => d.reviewStatus === "APPROVED" && !expired(d),
              ).length
            }
          </div>
        </Card>
        <Card>
          <div className="flex gap-8 muted">
            <CalendarDays size={20} />
            Expiring in 30 days
          </div>
          <div className="metric-value">
            {documents.filter(expiring).length}
          </div>
        </Card>
        <Card>
          <div className="flex gap-8 muted">
            <AlertTriangle size={20} />
            Expired documents
          </div>
          <div className="metric-value">{documents.filter(expired).length}</div>
        </Card>
      </div>
      <Card>
        <div className="panel-header">
          <div>
            <h2 className="panel-title">Document register</h2>
            <p className="panel-description">
              Upload, security scan, review, and expiry are tracked separately.
            </p>
          </div>
          <NativeSelect
            aria-label="Filter documents"
            className="select"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
          >
            <option value="ALL">All documents</option>
            <option value="EXPIRING">Expiring soon</option>
            <option value="EXPIRED">Expired</option>
            <option value="PENDING">Pending review</option>
            <option value="APPROVED">Approved</option>
            <option value="NEEDS_INFORMATION">Needs information</option>
          </NativeSelect>
        </div>
        {rows.length ? (
          <div className="table-wrap">
            <LoadedPage rows={rows} label="documents" filterKey={filter}>
              {(visible) => (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Document / subject</th>
                      <th>Upload / scan</th>
                      <th>Review</th>
                      <th>Expires</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((d) => (
                      <tr key={d.id}>
                        <td data-label="Document">
                          <div className="flex gap-12">
                            <span className="table-icon">
                              <FileText size={20} />
                            </span>
                            <div>
                              <strong>{humanize(d.documentType)}</strong>
                              <p className="caption muted">
                                {subjectLabel(d)} · {humanize(d.subjectType)}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td data-label="Upload">
                          <Chip
                            tone={
                              d.uploadStatus === "READY"
                                ? "success"
                                : ["FAILED", "QUARANTINED"].includes(
                                      d.uploadStatus,
                                    )
                                  ? "danger"
                                  : "neutral"
                            }
                          >
                            {humanize(d.uploadStatus)}
                          </Chip>
                        </td>
                        <td data-label="Review">
                          <Chip
                            tone={
                              expired(d)
                                ? "danger"
                                : d.reviewStatus === "APPROVED"
                                  ? "success"
                                  : ["REJECTED", "REVOKED"].includes(
                                        d.reviewStatus,
                                      )
                                    ? "danger"
                                    : "warning"
                            }
                          >
                            {humanize(d.reviewStatus)}
                          </Chip>
                        </td>
                        <td data-label="Expiry">
                          <div
                            style={{
                              color: expired(d)
                                ? "var(--errorText)"
                                : expiring(d)
                                  ? "var(--warningText)"
                                  : undefined,
                            }}
                          >
                            {d.expiresOn
                              ? formatDate(d.expiresOn)
                              : "No expiry"}
                            {d.expiresOn && (
                              <p className="caption">
                                {expired(d)
                                  ? "Expired"
                                  : expiring(d)
                                    ? `${days(d)} days remaining`
                                    : "Current"}
                              </p>
                            )}
                          </div>
                        </td>
                        <td data-label="Actions">
                          <div className="flex gap-8">
                            {can("document.content.read") &&
                              d.uploadStatus === "READY" && (
                                <Button
                                  variant="ghost"
                                  compact
                                  onClick={() => void downloadDocument(d.id)}
                                  aria-label={`Download ${humanize(d.documentType)}`}
                                >
                                  <Download size={16} />
                                </Button>
                              )}
                            {can("document.review") &&
                              d.uploadStatus === "READY" && (
                                <Button
                                  variant="ghost"
                                  compact
                                  onClick={() => {
                                    setSelected(d);
                                    setReason("");
                                    setError("");
                                  }}
                                >
                                  Review
                                </Button>
                              )}
                          </div>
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
            icon={FileText}
            title="No documents match"
            description="Change the filter or upload a current compliance document."
            action={
              <Button variant="secondary" onClick={() => setFilter("ALL")}>
                Show all documents
              </Button>
            }
          />
        )}
      </Card>
      <div className="card-grid management-two">
        <Card>
          <div className="panel-header">
            <h2 className="panel-title">Expiry calendar</h2>
            <CalendarDays size={20} />
          </div>
          <div className="stack gap-16">
            {documents
              .filter(
                (d): d is ComplianceDocument & { expiresOn: string } =>
                  Boolean(d.expiresOn) && !expired(d),
              )
              .sort((a, b) => a.expiresOn.localeCompare(b.expiresOn))
              .slice(0, 6)
              .map((d) => (
                <div className="flex gap-12" key={d.id}>
                  <div className="date-tile">
                    <strong>{new Date(d.expiresOn).getUTCDate()}</strong>
                    <span className="caption">
                      {new Intl.DateTimeFormat("en-GB", {
                        month: "short",
                        timeZone: "Asia/Kathmandu",
                      }).format(new Date(d.expiresOn))}
                    </span>
                  </div>
                  <div style={{ flex: 1 }}>
                    <strong>{humanize(d.documentType)}</strong>
                    <p className="caption muted">{subjectLabel(d)}</p>
                  </div>
                  <Chip tone={expiring(d) ? "warning" : "neutral"}>
                    {days(d)} days
                  </Chip>
                </div>
              ))}
            {!documents.some((d) => d.expiresOn && !expired(d)) && (
              <p className="muted">No upcoming document expiries.</p>
            )}
          </div>
        </Card>
        <Card>
          <div className="panel-header">
            <h2 className="panel-title">Missing or outdated documents</h2>
            <ShieldCheck size={20} />
          </div>
          <p className="panel-description">
            Based on fleet readiness and driver eligibility checks.
          </p>
          <div className="stack gap-16">
            {missing.map((s) => (
              <div className="callout callout-warning" key={s.id}>
                <AlertTriangle size={20} />
                <div style={{ flex: 1 }}>
                  <strong>{s.label}</strong>
                  <p className="caption">Current documents required</p>
                </div>
                {can("document.upload") && (
                  <Button
                    variant="secondary"
                    compact
                    onClick={() => {
                      setSubjectType(s.type);
                      setSubjectId(s.id);
                      setOpen(true);
                    }}
                  >
                    Upload
                  </Button>
                )}
              </div>
            ))}
            {!missing.length && (
              <div className="callout">
                <CheckCircle2 />
                <p>No missing-document blocks reported in loaded operations.</p>
              </div>
            )}
          </div>
        </Card>
      </div>
      {open && (
        <Modal
          title="Upload compliance document"
          onClose={() => setOpen(false)}
        >
          <form
            className="stack gap-16"
            onSubmit={(e) => {
              e.preventDefault();
              void save();
            }}
          >
            {mode === "demo" && (
              <div className="callout">
                <FileText size={20} />
                <p>
                  Demo upload records sample document metadata. No file is sent
                  to the backend.
                </p>
              </div>
            )}
            <div className="detail-grid">
              <Field label="Document subject">
                <NativeSelect
                  className="select"
                  value={subjectType}
                  onChange={(e) => {
                    setSubjectType(e.target.value);
                    setSubjectId("");
                  }}
                >
                  <option value="AMBULANCE">Ambulance</option>
                  <option value="DRIVER">Driver</option>
                  <option value="FACILITY">Hospital</option>
                </NativeSelect>
              </Field>
              <Field label="Select subject">
                <NativeSelect
                  required
                  className="select"
                  value={subjectId}
                  onChange={(e) => setSubjectId(e.target.value)}
                >
                  <option value="">Select subject</option>
                  {subjects.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.label}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
            </div>
            <Field label="Document type">
              <NativeSelect
                className="select"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value)}
              >
                {[
                  "VEHICLE_REGISTRATION",
                  "INSURANCE",
                  "OPERATING_PERMIT",
                  "DRIVER_LICENCE",
                  "IDENTITY_DOCUMENT",
                  "FACILITY_REGISTRATION",
                ].map((t) => (
                  <option key={t} value={t}>
                    {humanize(t)}
                  </option>
                ))}
              </NativeSelect>
            </Field>
            <Field
              label="Document file"
              hint="PDF, JPEG, or PNG · Maximum 15 MB"
              error={error}
            >
              <Input
                type="file"
                className="input"
                accept="application/pdf,image/jpeg,image/png"
                required
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
            </Field>
            <Field label="Expiry date (optional)">
              <Input
                type="date"
                className="input"
                value={expires}
                onChange={(e) => setExpires(e.target.value)}
              />
            </Field>
            <p className="caption muted">
              Live uploads use a secure upload grant, checksum validation, and
              malware scanning. Documents remain unavailable until processing
              completes.
            </p>
            <Button type="submit" disabled={busy}>
              {busy ? "Uploading…" : "Upload document"}
            </Button>
          </form>
        </Modal>
      )}
      {selected && (
        <Modal
          title={`Review ${humanize(selected.documentType)}`}
          onClose={() => setSelected(null)}
        >
          <form
            className="stack gap-16"
            onSubmit={(e) => {
              e.preventDefault();
              void review();
            }}
          >
            <div className="callout">
              <ShieldCheck />
              <p>
                {subjectLabel(selected)} · {humanize(selected.uploadStatus)} ·
                Version {selected.version}. Review requires AAL2 verification.
              </p>
            </div>
            <Field label="Decision">
              <NativeSelect
                className="select"
                value={decision}
                onChange={(e) => setDecision(e.target.value)}
              >
                {["APPROVED", "NEEDS_INFORMATION", "REJECTED", "REVOKED"].map(
                  (s) => (
                    <option key={s} value={s}>
                      {humanize(s)}
                    </option>
                  ),
                )}
              </NativeSelect>
            </Field>
            <Field label="Review notes" error={error}>
              <Textarea
                className="textarea"
                required
                minLength={3}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Describe the verification or required corrections…"
              />
            </Field>
            <Button
              type="submit"
              variant={
                ["REJECTED", "REVOKED"].includes(decision)
                  ? "danger"
                  : "primary"
              }
              disabled={busy}
            >
              Confirm review
            </Button>
          </form>
        </Modal>
      )}
    </>
  );
}
