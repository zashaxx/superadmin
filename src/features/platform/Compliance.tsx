"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { useDeadline } from "@/components/auth/useDeadline";
import { useConsoleCommand } from "@/components/console/useConsoleCommand";
import { Button, Field, NativeSelect, Textarea } from "@/components/ui";
import { queryKey, requestData } from "@/lib/api/console-client";
import { useUrlFilters } from "@/lib/navigation/use-url-filters";
import { PlatformHeading } from "./PlatformShell";
import {
  at,
  ConfirmAction,
  CursorControls,
  InlineError,
  Loading,
  NoAccess,
  PagedTable,
  Panel,
  Problem,
  Status,
  usePaged,
  usePermission,
  uuid,
} from "./shared";

const subject = z.looseObject({
  type: z.enum([
    "USER_IDENTITY",
    "PROVIDER_APPLICATION",
    "DRIVER_APPLICATION",
    "DRIVER",
    "AMBULANCE",
    "FACILITY",
  ]),
  userId: uuid.optional(),
  applicationId: uuid.optional(),
  driverId: uuid.optional(),
  ambulanceId: uuid.optional(),
  facilityId: uuid.optional(),
});
const document = z.looseObject({
  id: uuid,
  subject,
  documentType: z.string(),
  sizeBytes: z.number().int().positive(),
  declaredMimeType: z.string(),
  uploadStatus: z.string(),
  reviewStatus: z.string(),
  version: z.number().int().positive(),
  detectedMimeType: z.string().nullable(),
  expiresOn: z.string().nullable(),
});
const contentGrant = z.looseObject({
  url: z.url({ protocol: /^https?$/ }),
  expiresAt: at,
});
const reviewReceipt = z.looseObject({
  id: uuid,
  reviewStatus: z.string(),
  uploadStatus: z.string(),
  version: z.number().int().positive(),
});
const driver = z.looseObject({
  id: uuid,
  tenantId: uuid,
  licenceNumber: z.string(),
  licenceExpiresOn: z.string(),
  verificationStatus: z.string(),
  accountStatus: z.string(),
  dutyStatus: z.string(),
  eligible: z.boolean(),
  version: z.number().int().positive(),
});
const ambulance = z.looseObject({
  id: uuid,
  tenantId: uuid,
  plateNumber: z.string(),
  category: z.string(),
  complianceStatus: z.string(),
  operationalStatus: z.string(),
  readinessStatus: z.string(),
  version: z.number().int().positive(),
});
const ambulanceReceipt = z.looseObject({
  id: uuid,
  complianceStatus: z.string(),
  version: z.number().int().positive(),
});

const tabFilters = z.object({
  tab: z.enum(["documents", "drivers", "ambulances"]).catch("documents"),
});

function DocumentActions({ row }: { row: z.infer<typeof document> }) {
  const access = useConsoleAccess();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<
    "APPROVED" | "NEEDS_INFORMATION" | "REJECTED" | "REVOKED"
  >("APPROVED");
  const [link, setLink] = useState<{ url: string; expiresAt: string } | null>(
    null,
  );
  const [notice, setNotice] = useState("");
  const review = useConsoleCommand(access.scope, reviewReceipt, "documents");
  const [contentBusy, setContentBusy] = useState(false);
  const [contentError, setContentError] = useState<unknown>(null);
  const expired = useDeadline(link ? Date.parse(link.expiresAt) : Infinity);
  async function openContent() {
    if (contentBusy) return;
    setContentBusy(true);
    setContentError(null);
    setLink(null);
    try {
      const result = await requestData(
        `/authority/documents/${encodeURIComponent(row.id)}/content-grant`,
        contentGrant,
        { scope: access.scope },
      );
      if (Date.parse(result.expiresAt) <= Date.now())
        throw new Error("The content link expired. Request another link.");
      setLink(result);
    } catch (error) {
      setContentError(error);
    } finally {
      setContentBusy(false);
    }
  }
  const canReview = access.permissionCodes.includes("document.review");
  const canContent =
    access.permissionCodes.includes("document.content.read") &&
    access.grant?.allowsDocumentContent === true;
  return (
    <div className="stack gap-8" style={{ paddingBottom: 12 }}>
      <div className="spread">
        <div>
          <strong>{row.documentType}</strong>{" "}
          <span className="caption muted">
            {row.subject.type} · {row.declaredMimeType} ·{" "}
            {Math.ceil(row.sizeBytes / 1024)} KB
          </span>
        </div>
        <div className="flex gap-8">
          <Status value={row.uploadStatus} />
          <Status value={row.reviewStatus} />
        </div>
      </div>
      <div className="caption muted">
        Document <code>{row.id}</code> · version {row.version} · expires{" "}
        {row.expiresOn ?? "not recorded"}
      </div>
      {canContent && (
        <div className="stack gap-8">
          <p className="caption muted">
            Sensitive document content may contain personal information. Open it
            only for this review; access is audited. Do not share or cache the
            short-lived link.
          </p>
          <Button
            variant="secondary"
            compact
            disabled={contentBusy || row.uploadStatus !== "READY"}
            onClick={() => void openContent()}
          >
            {contentBusy ? "Authorising…" : "Open short-lived content"}
          </Button>
          {link && !expired && (
            <span className="caption muted" role="status">
              <a href={link.url} target="_blank" rel="noreferrer noopener">
                Open document
              </a>{" "}
              · expires {new Date(link.expiresAt).toLocaleTimeString()} · do not
              cache
            </span>
          )}
        </div>
      )}
      {contentError !== null && <InlineError error={contentError} />}
      {notice && <p role="status">{notice}</p>}
      {canReview && (
        <div className="stack gap-8">
          <div className="grid-two">
            <Field label="Decision">
              <NativeSelect
                value={decision}
                onChange={(event) => {
                  const parsed = z
                    .enum([
                      "APPROVED",
                      "NEEDS_INFORMATION",
                      "REJECTED",
                      "REVOKED",
                    ])
                    .safeParse(event.target.value);
                  if (parsed.success) setDecision(parsed.data);
                }}
              >
                <option value="APPROVED">Approve</option>
                <option value="NEEDS_INFORMATION">Request information</option>
                <option value="REJECTED">Reject</option>
                <option value="REVOKED">Revoke</option>
              </NativeSelect>
            </Field>
            <Field label="Reason">
              <Textarea
                value={reason}
                minLength={3}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </div>
          <InlineError error={review.error} />
          <ConfirmAction
            label="Record review"
            resource={`Document ${row.documentType} (${row.id})`}
            consequence={`This records ${decision.toLowerCase().replaceAll("_", " ")} in the document's review history and may affect driver or fleet eligibility. The server enforces malware-scan readiness and expiry.`}
            reason={reason.trim()}
            danger={decision === "REJECTED" || decision === "REVOKED"}
            disabled={
              review.isPending ||
              reason.trim().length < 3 ||
              row.uploadStatus !== "READY"
            }
            onConfirm={async () => {
              try {
                await review.mutateAsync({
                  path: `/authority/documents/${encodeURIComponent(row.id)}/reviews`,
                  method: "POST",
                  version: row.version,
                  body: { decision, reason: reason.trim() },
                });
                setReason("");
                setNotice("Document review recorded.");
                await queryClient.invalidateQueries({
                  queryKey: queryKey(access.scope, "documents"),
                });
              } catch {
                /* retained */
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

function DocumentDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const access = useConsoleAccess();
  const allowed = access.permissionCodes.includes("document.metadata.read");
  const detail = useQuery({
    queryKey: queryKey(access.scope, "documents", "detail", id),
    queryFn: ({ signal }) =>
      requestData(`/authority/documents/${encodeURIComponent(id)}`, document, {
        scope: access.scope,
        signal,
      }),
    enabled: allowed,
    retry: false,
  });
  if (!allowed) return <NoAccess what="document.metadata.read" />;
  return (
    <Panel
      title="Document detail"
      description="Server-authoritative metadata and version. Content requires a separate short-lived grant."
      actions={
        <Button variant="secondary" compact onClick={onClose}>
          Close document detail
        </Button>
      }
    >
      {detail.isPending && <Loading label="Loading document detail" />}
      {detail.isError && (
        <Problem error={detail.error} retry={() => void detail.refetch()} />
      )}
      {detail.data && !detail.isError && (
        <DocumentActions
          key={`${id}-${detail.data.version}`}
          row={detail.data}
        />
      )}
    </Panel>
  );
}

export function ApplicationDocuments({
  applicationId,
}: {
  applicationId: string;
}) {
  const can = usePermission();
  const [selected, setSelected] = useState<string | null>(null);
  const allowed = can("document.metadata.read");
  const documents = usePaged("documents", "/authority/documents", document, {
    enabled: allowed,
  });
  const rows = documents.rows.filter(
    (row) =>
      row.subject.type === "PROVIDER_APPLICATION" &&
      row.subject.applicationId === applicationId,
  );
  if (!allowed)
    return (
      <p className="muted">
        Your grant does not include document metadata access.
      </p>
    );
  return (
    <section className="stack gap-8" aria-label="Application documents">
      <h3>Application documents</h3>
      <p className="caption muted">
        Linked documents on the current cursor page. Navigate pages to inspect
        remaining documents.
      </p>
      {documents.query.isPending ? (
        <p role="status">Loading application documents…</p>
      ) : documents.query.isError ? (
        <InlineError error={documents.query.error} />
      ) : rows.length ? (
        rows.map((row) => (
          <div key={`${row.id}-${row.version}`} className="stack gap-8">
            <Button
              variant="secondary"
              compact
              aria-label={`View document ${row.id}: View document detail`}
              onClick={() => setSelected(row.id)}
            >
              View document detail
            </Button>
            <DocumentActions row={row} />
          </div>
        ))
      ) : (
        <p className="muted">No linked documents on this cursor page.</p>
      )}
      <CursorControls query={documents.query} />
      {selected && (
        <DocumentDetail
          key={selected}
          id={selected}
          onClose={() => setSelected(null)}
        />
      )}
    </section>
  );
}

function AmbulanceActions({ row }: { row: z.infer<typeof ambulance> }) {
  const access = useConsoleAccess();
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<
    "APPROVED" | "NEEDS_INFORMATION" | "REJECTED" | "SUSPENDED"
  >("APPROVED");
  const [reason, setReason] = useState("");
  const command = useConsoleCommand(
    access.scope,
    ambulanceReceipt,
    "ambulances",
  );
  if (!access.permissionCodes.includes("ambulance.read")) return null;
  return (
    <div className="stack gap-8" style={{ paddingBottom: 12 }}>
      <div className="spread">
        <div>
          <strong>{row.plateNumber}</strong>{" "}
          <span className="caption muted">
            {row.category} · readiness {row.readinessStatus}
          </span>
        </div>
        <div className="flex gap-8">
          <Status value={row.complianceStatus} />
          <Status value={row.operationalStatus} />
        </div>
      </div>
      <div className="caption muted">
        Ambulance <code>{row.id}</code> · version {row.version}
      </div>
      {access.permissionCodes.includes("ambulance.manage") && (
        <div className="stack gap-8">
          <div className="grid-two">
            <Field label="Compliance decision">
              <NativeSelect
                value={status}
                onChange={(event) => {
                  const parsed = z
                    .enum([
                      "APPROVED",
                      "NEEDS_INFORMATION",
                      "REJECTED",
                      "SUSPENDED",
                    ])
                    .safeParse(event.target.value);
                  if (parsed.success) setStatus(parsed.data);
                }}
              >
                <option value="APPROVED">Approve</option>
                <option value="NEEDS_INFORMATION">Request information</option>
                <option value="REJECTED">Reject</option>
                <option value="SUSPENDED">Suspend</option>
              </NativeSelect>
            </Field>
            <Field label="Reason">
              <Textarea
                value={reason}
                minLength={3}
                maxLength={500}
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
          </div>
          <InlineError error={command.error} />
          <ConfirmAction
            label="Record compliance review"
            resource={`Ambulance ${row.plateNumber} (${row.id})`}
            consequence={`This records ${status.toLowerCase().replaceAll("_", " ")} compliance and can change the ambulance's dispatch eligibility. The decision remains in audit history.`}
            reason={reason.trim()}
            danger={status === "REJECTED" || status === "SUSPENDED"}
            disabled={command.isPending || reason.trim().length < 3}
            onConfirm={async () => {
              try {
                await command.mutateAsync({
                  path: `/authority/ambulances/${encodeURIComponent(row.id)}/compliance-reviews`,
                  method: "POST",
                  version: row.version,
                  body: { status, reason: reason.trim() },
                });
                setReason("");
                await queryClient.invalidateQueries({
                  queryKey: queryKey(access.scope, "ambulances"),
                });
              } catch {
                /* retained */
              }
            }}
          />
        </div>
      )}
    </div>
  );
}

export function Compliance() {
  const can = usePermission();
  const [selected, setSelected] = useState<string | null>(null);
  const [{ tab: selectedTab }, setFilters] = useUrlFilters(tabFilters);
  const tabs = (
    [
      {
        value: "documents",
        label: "Documents",
        permission: "document.metadata.read",
      },
      { value: "drivers", label: "Drivers", permission: "driver.read" },
      {
        value: "ambulances",
        label: "Ambulances",
        permission: "ambulance.read",
      },
    ] as const
  ).filter((item) => can(item.permission));
  const tab =
    tabs.find((item) => item.value === selectedTab)?.value ?? tabs[0]?.value;
  const documents = usePaged("documents", "/authority/documents", document, {
    enabled: tab === "documents" && can("document.metadata.read"),
  });
  const drivers = usePaged("drivers", "/authority/drivers", driver, {
    enabled: tab === "drivers" && can("driver.read"),
  });
  const ambulances = usePaged(
    "ambulances",
    "/authority/ambulances",
    ambulance,
    { enabled: tab === "ambulances" && can("ambulance.read") },
  );
  if (
    !can("document.metadata.read") &&
    !can("driver.read") &&
    !can("ambulance.read")
  )
    return <NoAccess what="a compliance read permission" />;
  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="COMPLIANCE"
        title="Compliance review"
        description="Document content is short-lived and never cached. Decisions are versioned, idempotent, AAL2-protected, and audited."
      />
      <fieldset className="toolbar" aria-label="Compliance queues">
        {tabs.map(({ value, label }) => (
          <Button
            key={value}
            aria-pressed={tab === value}
            variant={tab === value ? "primary" : "secondary"}
            compact
            onClick={() => {
              setFilters({ tab: value });
              setSelected(null);
            }}
          >
            {label}
          </Button>
        ))}
      </fieldset>
      {tab === "documents" && can("document.metadata.read") && (
        <Panel title="Documents">
          <PagedTable
            query={documents.query}
            rows={documents.rows}
            caption="Documents"
            empty={
              <p className="muted">No documents are visible to this grant.</p>
            }
            columns={[
              {
                heading: "Type",
                cell: (row) => (
                  <button
                    type="button"
                    className="link-button"
                    aria-label={`View document ${row.id}: ${row.documentType}`}
                    onClick={() => setSelected(row.id)}
                  >
                    {row.documentType}
                  </button>
                ),
              },
              { heading: "Subject", cell: (row) => row.subject.type },
              {
                heading: "Status",
                cell: (row) => (
                  <>
                    <Status value={row.uploadStatus} />{" "}
                    <Status value={row.reviewStatus} />
                  </>
                ),
              },
              { heading: "Expires", cell: (row) => row.expiresOn ?? "—" },
              { heading: "Version", cell: (row) => row.version },
            ]}
          />
          <div className="stack gap-8">
            {documents.rows.map((row) => (
              <DocumentActions key={`${row.id}-${row.version}`} row={row} />
            ))}
          </div>
        </Panel>
      )}
      {tab === "drivers" && can("driver.read") && (
        <Panel title="Drivers">
          <PagedTable
            query={drivers.query}
            rows={drivers.rows}
            caption="Drivers"
            empty={
              <p className="muted">No drivers are visible to this grant.</p>
            }
            columns={[
              {
                heading: "Licence",
                cell: (row) => <code>{row.licenceNumber}</code>,
              },
              { heading: "Expires", cell: (row) => row.licenceExpiresOn },
              {
                heading: "Eligibility",
                cell: (row) => (row.eligible ? "Eligible" : "Blocked"),
              },
              {
                heading: "Status",
                cell: (row) => <Status value={row.verificationStatus} />,
              },
              {
                heading: "Duty",
                cell: (row) => <Status value={row.dutyStatus} />,
              },
            ]}
          />
        </Panel>
      )}
      {tab === "ambulances" && can("ambulance.read") && (
        <Panel title="Ambulances">
          <PagedTable
            query={ambulances.query}
            rows={ambulances.rows}
            caption="Ambulances"
            empty={
              <p className="muted">No ambulances are visible to this grant.</p>
            }
            columns={[
              { heading: "Plate", cell: (row) => row.plateNumber },
              { heading: "Category", cell: (row) => row.category },
              {
                heading: "Compliance",
                cell: (row) => <Status value={row.complianceStatus} />,
              },
              {
                heading: "Operational",
                cell: (row) => <Status value={row.operationalStatus} />,
              },
              { heading: "Version", cell: (row) => row.version },
            ]}
          />
          <div className="stack gap-8">
            {ambulances.rows.map((row) => (
              <AmbulanceActions key={`${row.id}-${row.version}`} row={row} />
            ))}
          </div>
        </Panel>
      )}
      {selected && tab === "documents" && (
        <DocumentDetail
          key={selected}
          id={selected}
          onClose={() => setSelected(null)}
        />
      )}
      <Panel title="Document processing">
        <p>
          Uploaded content cannot be opened until a successful malware scan is
          recorded. Processing and review status appear on each document.
        </p>
      </Panel>
    </div>
  );
}
