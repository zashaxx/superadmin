"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { useConsoleCommand } from "@/components/console/useConsoleCommand";
import {
  Button,
  EmptyState,
  Field,
  Input,
  NativeSelect,
  Textarea,
} from "@/components/ui";
import { isApiError, queryKey, requestData } from "@/lib/api/console-client";
import type { components } from "@/lib/api/generated";
import { formatDateTime } from "@/lib/format";
import { useUrlFilters } from "@/lib/navigation/use-url-filters";
import { ApplicationDocuments } from "./Compliance";
import { PlatformHeading } from "./PlatformShell";
import {
  at,
  ConfirmAction,
  InlineError,
  Loading,
  NoAccess,
  PagedTable,
  Panel,
  Problem,
  Status,
  Time,
  usePaged,
  usePermission,
  uuid,
} from "./shared";
import { tenantSlugSchema } from "./tenant-slug";

const statuses = [
  "DRAFT",
  "SUBMITTED",
  "PROVINCE_REVIEW",
  "NEEDS_INFORMATION",
  "PROVINCE_RECOMMENDED",
  "PLATFORM_REVIEW",
  "APPROVED",
  "REJECTED",
  "WITHDRAWN",
] as const;
const statusSchema = z.enum(statuses);

const summarySchema = z.looseObject({
  id: uuid,
  applicantUserId: uuid,
  legalName: z.string(),
  displayName: z.string(),
  registrationNumber: z.string(),
  geographicUnitId: uuid,
  facilityName: z.string(),
  facilityType: z.string(),
  publicPhone: z.string().nullable(),
  status: statusSchema,
  version: z.number().int().positive(),
  submittedAt: at.nullable(),
  decidedAt: at.nullable(),
  tenantId: uuid.nullable(),
  facilityId: uuid.nullable(),
}) satisfies z.ZodType<components["schemas"]["ProviderApplicationViewDto"]>;
type Summary = z.infer<typeof summarySchema>;

const decisionSchema = z.looseObject({
  decision: z.enum([
    "INFORMATION_REQUESTED",
    "RECOMMENDED",
    "PLATFORM_REVIEW_STARTED",
    "APPROVED",
    "REJECTED",
  ]),
  reviewerUserId: uuid,
  fromStatus: statusSchema,
  toStatus: statusSchema,
  createdAt: at,
});
const detailSchema = summarySchema.extend({
  recommendationReviewerUserId: uuid.nullable(),
  decisionHistory: z.array(decisionSchema),
}) satisfies z.ZodType<components["schemas"]["ProviderApplicationDetailDto"]>;
type Detail = z.infer<typeof detailSchema>;

const commandResponse = z.looseObject({
  id: uuid,
  status: statusSchema,
  version: z.number().int().positive().optional(),
  tenantId: uuid.optional(),
  facilityId: uuid.optional(),
  slug: z.string().nullable().optional(),
  url: z.string().nullable().optional(),
  provisioningStatus: z.string().optional(),
});

type Action = "information" | "recommend" | "reject" | "approve";
const actionPaths: Record<Action, string> = {
  information: "information-requests",
  recommend: "recommendations",
  reject: "rejections",
  approve: "approvals",
};

function DetailPanel({
  application,
  onClose,
}: {
  application: Detail;
  onClose: () => void;
}) {
  const access = useConsoleAccess();
  const queryClient = useQueryClient();
  const can = usePermission();
  const [action, setAction] = useState<Action>("information");
  const [reason, setReason] = useState("");
  const [slug, setSlug] = useState("");
  const slugResult = tenantSlugSchema.safeParse(slug);
  const hospitalUrl = slugResult.success
    ? `https://${slugResult.data}.${process.env.NEXT_PUBLIC_ROOT_DOMAIN ?? "resq.localhost"}`
    : null;
  const [receipt, setReceipt] = useState<{
    tenantId?: string | undefined;
    facilityId?: string | undefined;
    slug?: string | null | undefined;
    url?: string | null | undefined;
    provisioningStatus?: string | undefined;
  } | null>(null);
  const command = useConsoleCommand(
    access.scope,
    commandResponse,
    "provider-applications",
  );
  const province = access.grant?.level === "PROVINCE";
  const platform = access.grant?.level === "PLATFORM";
  const applicant = application.applicantUserId === access.userId;
  const recommender =
    application.recommendationReviewerUserId === access.userId;
  const canReview = can("provider.review");
  const canApprove =
    platform &&
    canReview &&
    !applicant &&
    !recommender &&
    ["PROVINCE_RECOMMENDED", "PLATFORM_REVIEW"].includes(application.status);
  const canRecommend =
    province &&
    canReview &&
    !applicant &&
    ["SUBMITTED", "PROVINCE_REVIEW"].includes(application.status);
  const canRequest =
    canReview &&
    !applicant &&
    ["SUBMITTED", "PROVINCE_REVIEW", "PLATFORM_REVIEW"].includes(
      application.status,
    );

  const options: { value: Action; label: string }[] = [];
  if (canRequest)
    options.push({ value: "information", label: "Request information" });
  if (canRecommend)
    options.push({ value: "recommend", label: "Recommend to platform" });
  if (
    canReview &&
    !applicant &&
    [
      "SUBMITTED",
      "PROVINCE_REVIEW",
      "PROVINCE_RECOMMENDED",
      "PLATFORM_REVIEW",
    ].includes(application.status)
  )
    options.push({ value: "reject", label: "Reject application" });
  if (canApprove)
    options.push({ value: "approve", label: "Approve and provision" });
  const effectiveAction = options.some((option) => option.value === action)
    ? action
    : options[0]?.value;

  async function submit(event?: React.FormEvent) {
    event?.preventDefault();
    if (!reason.trim() || !effectiveAction) return;
    const path = `/authority/provider-applications/${encodeURIComponent(application.id)}/${actionPaths[effectiveAction]}`;
    try {
      if (effectiveAction === "approve") {
        if (!slugResult.success) return;
        const result = await command.mutateAsync({
          path,
          method: "POST",
          version: application.version,
          body: {
            reason: reason.trim(),
            slug: slugResult.data,
          },
        });
        if (result.tenantId) {
          setReceipt({
            tenantId: result.tenantId,
            facilityId: result.facilityId,
            slug: result.slug,
            url: result.url,
            provisioningStatus: result.provisioningStatus,
          });
        }
      } else {
        await command.mutateAsync({
          path,
          method: "POST",
          version: application.version,
          body: { reason: reason.trim() },
        });
      }
      setReason("");
      setSlug("");
      await queryClient.invalidateQueries({
        queryKey: queryKey(
          access.scope,
          "provider-applications",
          application.id,
        ),
      });
    } catch {
      // The mutation retains the request error for the inline alert.
    }
  }

  return (
    <Panel
      title={`${application.displayName} · application detail`}
      description={
        <>
          {application.legalName} · {application.facilityName} ·{" "}
          <Status value={application.status} />
        </>
      }
      actions={
        <Button variant="secondary" compact onClick={onClose}>
          Close detail
        </Button>
      }
    >
      <dl className="details-grid">
        <div>
          <dt>Application</dt>
          <dd>
            <code>{application.id}</code>
          </dd>
        </div>
        <div>
          <dt>Registration</dt>
          <dd>{application.registrationNumber}</dd>
        </div>
        <div>
          <dt>Facility</dt>
          <dd>
            {application.facilityName} · {application.facilityType}
          </dd>
        </div>
        <div>
          <dt>Public phone</dt>
          <dd>{application.publicPhone ?? "Not supplied"}</dd>
        </div>
        <div>
          <dt>Submitted</dt>
          <dd>
            <Time value={application.submittedAt} />
          </dd>
        </div>
        <div>
          <dt>Version</dt>
          <dd>{application.version}</dd>
        </div>
        <div>
          <dt>Applicant</dt>
          <dd>
            <code>{application.applicantUserId}</code>
          </dd>
        </div>
        <div>
          <dt>Recommended by</dt>
          <dd>
            {application.recommendationReviewerUserId ? (
              <code>{application.recommendationReviewerUserId}</code>
            ) : (
              "Not yet recommended"
            )}
          </dd>
        </div>
      </dl>

      {receipt && (
        <div className="callout" role="status">
          <div>
            <strong>Approval recorded; tenant and facility created.</strong>
            <p>
              Tenant <code>{receipt.tenantId}</code> · slug{" "}
              <code>{receipt.slug ?? "not reserved"}</code> ·{" "}
              {receipt.url ?? "no public URL yet"} ·{" "}
              <Status value={receipt.provisioningStatus} />
            </p>
            {receipt.facilityId && (
              <p>
                Facility <code>{receipt.facilityId}</code>
              </p>
            )}
            <p>
              Open the tenant registry to inspect DNS, TLS and app checks, then
              issue the first administrator's one-time credential. The allocated
              hostname becomes usable only after those checks pass.
            </p>
            <a href="/platform/tenants" className="link-button">
              Open tenant provisioning
            </a>
          </div>
        </div>
      )}

      {(applicant || recommender) && (
        <p className="callout callout-warning">
          {applicant
            ? "You are the applicant. Approval is blocked by two-person control."
            : "You recommended this application. A different platform operator must approve it."}
        </p>
      )}

      <h3>Decision history</h3>
      {application.decisionHistory.length ? (
        <ol className="stack gap-8">
          {application.decisionHistory.map((entry) => (
            <li key={`${entry.decision}-${entry.createdAt}`}>
              <strong>{entry.decision.replaceAll("_", " ")}</strong>{" "}
              <span className="caption muted">
                {entry.fromStatus} → {entry.toStatus} ·{" "}
                {formatDateTime(entry.createdAt)} · reviewer{" "}
                <code>{entry.reviewerUserId}</code>
              </span>
            </li>
          ))}
        </ol>
      ) : (
        <p className="muted">No decisions recorded.</p>
      )}

      <ApplicationDocuments applicationId={application.id} />
      {options.length ? (
        <form
          className="stack gap-8"
          onSubmit={(event) => event.preventDefault()}
        >
          <h3>Review action</h3>
          <Field label="Action">
            <NativeSelect
              value={effectiveAction}
              onChange={(event) => {
                const selected = options.find(
                  (row) => row.value === event.target.value,
                );
                if (selected) setAction(selected.value);
              }}
            >
              {options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </NativeSelect>
          </Field>
          {effectiveAction === "approve" && (
            <Field
              label="Hospital slug"
              hint="A unique lowercase DNS label; the server reserves it atomically with approval. Uniqueness is checked on submission."
              error={
                slug && !slugResult.success
                  ? (slugResult.error.issues[0]?.message ?? "Invalid slug.")
                  : ""
              }
            >
              <Input
                value={slug}
                onChange={(event) => setSlug(event.target.value)}
                required
                minLength={3}
                pattern="(?!.*--)[a-z0-9][a-z0-9-]{1,61}[a-z0-9]"
                maxLength={63}
                autoComplete="off"
                aria-invalid={slug.length > 0 && !slugResult.success}
              />
            </Field>
          )}
          {effectiveAction === "approve" && hospitalUrl && (
            <p className="caption">
              Allocated hostname: <code>{hospitalUrl}</code>
            </p>
          )}
          <Field
            label="Reason"
            hint="Stored in the immutable audit trail and shown to the applicant."
          >
            <Textarea
              required
              minLength={3}
              maxLength={1024}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
            />
          </Field>
          <InlineError error={command.error} />
          <div className="form-actions">
            <ConfirmAction
              label="Record decision"
              resource={`${application.displayName} (${application.id})`}
              consequence={
                effectiveAction === "approve"
                  ? `Approval creates the tenant, facility and first administrator assignment, reserving ${hospitalUrl ?? "the selected hostname"}. Provisioning checks must pass before access is live.`
                  : effectiveAction === "reject"
                    ? "This rejects the provider application and records the decision in its permanent history. This console cannot undo rejection."
                    : `This records ${effectiveAction === "recommend" ? "your provincial recommendation for an independent platform approver" : "an information request to the applicant"} in the application's permanent history.`
              }
              reason={reason.trim()}
              danger={effectiveAction === "reject"}
              onConfirm={() => submit()}
              disabled={
                command.isPending ||
                reason.trim().length < 3 ||
                (effectiveAction === "approve" && !slugResult.success)
              }
            />
            <span className="caption muted">
              Protected actions use a one-time idempotency key, the current
              version and AAL2 step-up.
            </span>
          </div>
        </form>
      ) : (
        <p className="muted">
          No application decision is available to this grant at the current
          status.
        </p>
      )}
    </Panel>
  );
}

const applicationFilters = z.object({
  status: z.enum(["", ...statuses]).catch(""),
  geographicUnitId: z.string().max(128).catch(""),
});

export function Applications() {
  const access = useConsoleAccess();
  const can = usePermission();
  const queryClient = useQueryClient();
  const [{ status: filter, geographicUnitId: geography }, setFilters] =
    useUrlFilters(applicationFilters);
  const setFilter = (status: string) =>
    setFilters((prev) => ({
      ...prev,
      status: applicationFilters.shape.status.parse(status),
    }));
  const setGeography = (geographicUnitId: string) =>
    setFilters((prev) => ({ ...prev, geographicUnitId }));
  const validGeography = geography === "" || uuid.safeParse(geography).success;
  const [selected, setSelected] = useState<string | null>(null);
  const allowed = can("provider.review");
  const { query, rows } = usePaged(
    "provider-applications",
    "/authority/provider-applications",
    summarySchema,
    {
      enabled: allowed && validGeography,
      params: {
        status: filter || undefined,
        geographicUnitId: geography || undefined,
      },
    },
  );
  const detail = useQuery({
    queryKey: queryKey(access.scope, "provider-applications", selected),
    queryFn: ({ signal }) => {
      if (selected === null) throw new Error("No application selected.");
      return requestData(
        `/authority/provider-applications/${encodeURIComponent(selected)}`,
        detailSchema,
        { scope: access.scope, signal },
      );
    },
    enabled: allowed && selected !== null,
    retry: false,
  });

  if (!allowed)
    return <NoAccess what="the provider application review permission" />;

  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="ONBOARDING"
        title="Provider applications"
        description="Review provider applications in the geography covered by your selected grant. A different platform operator approves a provincial recommendation."
      />
      <Panel
        title="Onboarding queue"
        description="Applications are ordered by the server. Cursor pages are loaded on demand; no totals are inferred."
      >
        <div className="toolbar">
          <Field label="Status filter">
            <NativeSelect
              value={filter}
              onChange={(event) => {
                setFilter(event.target.value);
                setSelected(null);
              }}
            >
              <option value="">All statuses</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {status.replaceAll("_", " ")}
                </option>
              ))}
            </NativeSelect>
          </Field>
          <Field
            label="Geographic unit ID"
            hint="Optional UUID; the server limits results to your grant's geography."
            error={validGeography ? "" : "Enter a valid geographic unit UUID."}
          >
            <Input
              value={geography}
              onChange={(event) => {
                setGeography(event.target.value);
                setSelected(null);
              }}
              aria-invalid={!validGeography}
            />
          </Field>
          <Button
            variant="secondary"
            onClick={() =>
              void queryClient.invalidateQueries({
                queryKey: queryKey(access.scope, "provider-applications"),
              })
            }
          >
            Refresh
          </Button>
        </div>
        <PagedTable
          query={query}
          rows={rows}
          caption="Provider applications"
          empty={
            <EmptyState
              title="No applications in this view"
              description="No provider application matches the selected status."
            />
          }
          columns={[
            {
              heading: "Facility",
              cell: (row: Summary) => (
                <button
                  type="button"
                  className="link-button"
                  onClick={() => setSelected(row.id)}
                >
                  {row.displayName}
                </button>
              ),
            },
            { heading: "Legal name", cell: (row) => row.legalName },
            {
              heading: "Status",
              cell: (row) => <Status value={row.status} />,
            },
            {
              heading: "Submitted",
              cell: (row) => <Time value={row.submittedAt} />,
            },
            { heading: "Version", cell: (row) => row.version },
          ]}
        />
        {detailsError(detail.error)}
      </Panel>

      {selected && detail.isPending && <Loading label="Loading application" />}
      {selected && detail.isError && (
        <Problem error={detail.error} retry={() => void detail.refetch()} />
      )}
      {selected && detail.data && !detail.isError && (
        <DetailPanel
          key={detail.data.id}
          application={detail.data}
          onClose={() => setSelected(null)}
        />
      )}
    </div>
  );
}

function detailsError(error: unknown) {
  if (!error) return null;
  return (
    <p className="inline-error" role="alert">
      {isApiError(error)
        ? error.message
        : "Application detail could not be loaded."}
    </p>
  );
}
