"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { useConsoleCommand } from "@/components/console/useConsoleCommand";
import { Button, Field, Input, NativeSelect, Textarea } from "@/components/ui";
import { queryKey } from "@/lib/api/console-client";
import type { components } from "@/lib/api/generated";
import { PlatformHeading } from "./PlatformShell";
import {
  at,
  ConfirmAction,
  CursorControls,
  InlineError,
  Loading,
  NoAccess,
  Panel,
  Problem,
  Status,
  Time,
  usePaged,
  usePermission,
  uuid,
} from "./shared";

const grant = z.looseObject({
  id: uuid,
  roleProfileId: uuid,
  level: z.enum(["PROVINCE", "PLATFORM"]),
  nationalScope: z.boolean(),
  validFrom: at,
  expiresAt: at,
  permissionCodes: z.array(z.string()),
  resourceClasses: z.array(z.string()),
  geographicUnitIds: z.array(uuid),
  allowsPii: z.boolean(),
  allowsDocumentContent: z.boolean(),
  allowsExport: z.boolean(),
  allowsIntervention: z.boolean(),
  version: z.number().int().positive(),
  status: z.string(),
  purpose: z.string().optional(),
  subjectUserId: uuid.optional(),
  issuedByUserId: uuid.optional(),
  canApprove: z.boolean().optional(),
  detailsVisible: z.boolean().optional(),
  approvedByUserId: uuid.nullable().optional(),
});
type Grant = z.infer<typeof grant>;

const receipt = z.looseObject({
  id: uuid,
  status: z.string(),
  version: z.number().int().positive().optional(),
});
const revocationReceipt = z.looseObject({
  id: uuid,
  status: z.literal("REVOKED"),
});
const creationSchema = z.object({
  subjectUserId: uuid,
  roleProfileId: uuid,
  level: z.enum(["PROVINCE", "PLATFORM"]),
  nationalScope: z.boolean(),
  purpose: z.string().trim().min(3).max(200),
  humanReason: z.string().trim().min(3).max(512),
  validFrom: at,
  expiresAt: at,
  permissionCodes: z.array(z.string().min(1)).min(1),
  resourceClasses: z.array(z.string().min(1)).min(1),
  geographicUnitIds: z.array(uuid),
  allowsPii: z.boolean(),
  allowsDocumentContent: z.boolean(),
  allowsExport: z.boolean(),
  allowsIntervention: z.boolean(),
}) satisfies z.ZodType<components["schemas"]["AuthorityGrantCreationDto"]>;

const separated = (value: string) => [
  ...new Set(
    value
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean),
  ),
];
const isoDate = (value: string) => {
  const time = Date.parse(value);
  return Number.isFinite(time) ? new Date(time).toISOString() : "";
};

function CreateGrant({ knownProfiles }: { knownProfiles: readonly string[] }) {
  const access = useConsoleAccess();
  const queryClient = useQueryClient();
  const [level, setLevel] = useState<"PROVINCE" | "PLATFORM">("PROVINCE");
  const [subjectUserId, setSubjectUserId] = useState("");
  const [roleProfileId, setRoleProfileId] = useState(knownProfiles[0] ?? "");
  const [purpose, setPurpose] = useState("");
  const [humanReason, setHumanReason] = useState("");
  const [permissions, setPermissions] = useState("");
  const [resources, setResources] = useState("");
  const [geography, setGeography] = useState("");
  const [nationalScope, setNationalScope] = useState(false);
  const [validFrom, setValidFrom] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [flags, setFlags] = useState({
    allowsPii: false,
    allowsDocumentContent: false,
    allowsExport: false,
    allowsIntervention: false,
  });
  const command = useConsoleCommand(access.scope, receipt, "grants");
  const [notice, setNotice] = useState("");
  const candidate = creationSchema.safeParse({
    subjectUserId,
    roleProfileId,
    level,
    nationalScope,
    purpose: purpose.trim(),
    humanReason: humanReason.trim(),
    validFrom: isoDate(validFrom),
    expiresAt: isoDate(expiresAt),
    permissionCodes: separated(permissions),
    resourceClasses: separated(resources),
    geographicUnitIds: nationalScope ? [] : separated(geography),
    ...flags,
  });
  const ceiling = access.grant;
  const scopeIssue =
    subjectUserId === access.userId
      ? "You cannot propose authority for yourself. Select a different operator."
      : expiresAt &&
          (Date.parse(expiresAt) <= Date.parse(validFrom) ||
            Date.parse(expiresAt) <= Date.now())
        ? "Expiry must be after the start and in the future."
        : ceiling &&
            expiresAt &&
            Date.parse(expiresAt) > Date.parse(ceiling.expiresAt)
          ? "The new grant must expire within your selected authority window."
          : level === "PROVINCE" && nationalScope
            ? "A provincial grant requires geographic unit IDs."
            : !nationalScope && separated(geography).length === 0
              ? "Select a geography or national scope for a platform grant."
              : ceiling &&
                  !ceiling.nationalScope &&
                  (nationalScope ||
                    separated(geography).some(
                      (id) => !ceiling.geographicUnitIds.includes(id),
                    ))
                ? "Requested geography must be within your selected grant."
                : ceiling &&
                    separated(resources).some(
                      (resource) => !ceiling.resourceClasses.includes(resource),
                    )
                  ? "Requested resource classes must be within your selected grant."
                  : "";
  const ready = candidate.success && !scopeIssue;
  const fieldError = (field: string, entered: string) =>
    entered && !candidate.success
      ? (candidate.error.issues.find((issue) => issue.path[0] === field)
          ?.message ?? "")
      : "";
  return (
    <Panel
      title="Propose an authority grant"
      description="A second authorised operator must confirm the grant. The proposer cannot approve their own grant, and no operator can grant a level or resource class above their own authority."
    >
      <p className="caption muted">
        The predefined Platform Onboarding Administrator profile can be issued
        and confirmed by two distinct Platform Security Owners under the bounded
        delegation policy. It does not give either owner provider approval
        rights.
      </p>
      <Button
        compact
        variant="secondary"
        onClick={() => {
          setRoleProfileId("019a45f0-0000-7000-8200-000000000011");
          setLevel("PLATFORM");
          setPermissions(
            "provider.read, provider.review, document.metadata.read, document.content.read, document.review, tenant.read, tenant.manage, tenant.provision, tenant.branding.manage",
          );
          setResources("provider, document, tenant");
          setFlags({
            allowsPii: false,
            allowsDocumentContent: false,
            allowsExport: false,
            allowsIntervention: false,
          });
        }}
      >
        Use Platform Onboarding Administrator profile
      </Button>
      <div className="grid-two">
        <Field
          label="Subject user ID"
          error={fieldError("subjectUserId", subjectUserId)}
        >
          <Input
            value={subjectUserId}
            onChange={(event) => setSubjectUserId(event.target.value)}
            placeholder="UUID of the person receiving authority"
            required
          />
        </Field>
        <Field
          label="Role profile ID"
          error={fieldError("roleProfileId", roleProfileId)}
          hint={
            knownProfiles.length
              ? "Profile IDs observed in your grants. The server enforces the delegation ceiling."
              : "No profile IDs are visible from your current grants; enter the profile ID issued by governance."
          }
        >
          <Input
            value={roleProfileId}
            onChange={(event) => setRoleProfileId(event.target.value)}
            list="known-role-profiles"
            required
          />
        </Field>
        <datalist id="known-role-profiles">
          {knownProfiles.map((id) => (
            <option key={id} value={id} />
          ))}
        </datalist>
        <Field label="Authority level">
          <NativeSelect
            value={level}
            onChange={(event) => {
              const parsed = z
                .enum(["PROVINCE", "PLATFORM"])
                .safeParse(event.target.value);
              if (parsed.success) {
                setLevel(parsed.data);
                if (parsed.data === "PROVINCE") setNationalScope(false);
              }
            }}
          >
            <option value="PROVINCE">Province</option>
            {ceiling?.level === "PLATFORM" && (
              <option value="PLATFORM">Platform</option>
            )}
          </NativeSelect>
        </Field>
        <Field label="Purpose">
          <Input
            value={purpose}
            onChange={(event) => setPurpose(event.target.value)}
            minLength={3}
            maxLength={200}
            required
          />
        </Field>
        <Field label="Valid from">
          <Input
            type="datetime-local"
            value={validFrom}
            onChange={(event) => setValidFrom(event.target.value)}
            required
          />
        </Field>
        <Field label="Expires at">
          <Input
            type="datetime-local"
            value={expiresAt}
            onChange={(event) => setExpiresAt(event.target.value)}
            required
          />
        </Field>
      </div>
      {ceiling && (
        <p className="caption muted">
          Your selected grant expires <Time value={ceiling.expiresAt} />. The
          proposed validity must fit inside that window.
        </p>
      )}
      <Field label="Human reason">
        <Textarea
          value={humanReason}
          onChange={(event) => setHumanReason(event.target.value)}
          minLength={3}
          maxLength={512}
          required
        />
      </Field>
      <Field
        label="Permission codes"
        hint="Comma-separated codes. The server rejects anything above the issuer's ceiling."
      >
        <Input
          value={permissions}
          onChange={(event) => setPermissions(event.target.value)}
          placeholder="provider.review, tenant.read"
        />
      </Field>
      <div className="grid-two">
        <Field label="Resource classes">
          <Input
            value={resources}
            onChange={(event) => setResources(event.target.value)}
            placeholder="provider, tenant"
          />
        </Field>
        <Field label="Geographic unit IDs">
          <Input
            value={geography}
            onChange={(event) => setGeography(event.target.value)}
            placeholder="Comma-separated UUIDs when not national"
            disabled={nationalScope}
          />
        </Field>
      </div>
      <label className="checkbox-row">
        <input
          type="checkbox"
          checked={nationalScope}
          disabled={level === "PROVINCE" || ceiling?.nationalScope !== true}
          onChange={(event) => setNationalScope(event.target.checked)}
        />
        National scope
      </label>
      <fieldset className="stack gap-8">
        <legend>Grant flags</legend>
        {(
          [
            ["allowsPii", "Allow personal information"],
            ["allowsDocumentContent", "Allow document content"],
            ["allowsExport", "Allow export"],
            ["allowsIntervention", "Allow intervention"],
          ] as const
        ).map(([key, label]) => (
          <label className="checkbox-row" key={key}>
            <input
              type="checkbox"
              checked={flags[key]}
              disabled={ceiling?.[key] !== true}
              onChange={(event) =>
                setFlags((prev) => ({ ...prev, [key]: event.target.checked }))
              }
            />
            {label}
          </label>
        ))}
      </fieldset>
      <InlineError error={command.error} />
      {scopeIssue && (
        <p className="caption muted" role="status">
          {scopeIssue}
        </p>
      )}
      {notice && (
        <p className="callout" role="status">
          {notice}
        </p>
      )}
      <div className="form-actions">
        <Button
          disabled={!ready || command.isPending}
          onClick={async () => {
            if (!ready || !candidate.success) return;
            try {
              const result = await command.mutateAsync({
                path: "/authority/grants",
                method: "POST",
                body: candidate.data,
              });
              setNotice(
                `Grant ${result.id} proposed (${result.status.toLowerCase().replaceAll("_", " ")}). An independent eligible operator must confirm it.`,
              );
              setSubjectUserId("");
              setPurpose("");
              setHumanReason("");
              setPermissions("");
              setResources("");
              setGeography("");
              setValidFrom("");
              setExpiresAt("");
              await queryClient.invalidateQueries({
                queryKey: queryKey(access.scope, "grants"),
              });
            } catch {
              /* The mutation retains the error. */
            }
          }}
        >
          {command.isPending ? "Proposing…" : "Propose grant"}
        </Button>
      </div>
    </Panel>
  );
}

function GrantRow({ row, onDone }: { row: Grant; onDone: () => void }) {
  const access = useConsoleAccess();
  const [reason, setReason] = useState("");
  const [expanded, setExpanded] = useState(false);
  const approval = useConsoleCommand(access.scope, receipt, "grants");
  const revokeCommand = useConsoleCommand(
    access.scope,
    revocationReceipt,
    "grants",
  );
  const hidden = row.detailsVisible === false;
  async function approve() {
    if (!reason.trim()) return;
    try {
      await approval.mutateAsync({
        path: `/authority/grants/${encodeURIComponent(row.id)}/approval`,
        method: "POST",
        version: row.version,
        body: { reason: reason.trim() },
      });
      onDone();
    } catch {
      /* retained */
    }
  }
  async function revoke() {
    if (!reason.trim()) return;
    try {
      await revokeCommand.mutateAsync({
        path: `/authority/grants/${encodeURIComponent(row.id)}/revocation`,
        method: "POST",
        body: { reason: reason.trim() },
      });
      onDone();
    } catch {
      /* retained */
    }
  }
  return (
    <li
      className="stack gap-8"
      style={{ borderBottom: "1px solid var(--border)", paddingBottom: 12 }}
    >
      <div className="spread">
        <div>
          <strong>
            {row.level === "PLATFORM" ? "Platform grant" : "Provincial grant"} ·{" "}
            {row.purpose ?? "Purpose restricted"}
          </strong>
          <p className="caption muted">
            <Status value={row.status} /> · expires{" "}
            <Time value={row.expiresAt} />
            {row.subjectUserId ? (
              <>
                {" "}
                · subject <code>{row.subjectUserId}</code>
              </>
            ) : (
              " · eligible independent approval"
            )}
          </p>
        </div>
        <div className="flex gap-8">
          {row.canApprove && (
            <Button
              variant="secondary"
              compact
              onClick={() => setExpanded((v) => !v)}
            >
              Review approval
            </Button>
          )}
          <Button
            variant="secondary"
            compact
            onClick={() => setExpanded((v) => !v)}
          >
            Details
          </Button>
        </div>
      </div>
      {expanded && (
        <div className="stack gap-8">
          <dl className="details-grid">
            <div>
              <dt>Grant</dt>
              <dd>
                <code>{row.id}</code>
              </dd>
            </div>
            <div>
              <dt>Role profile</dt>
              <dd>
                <code>{row.roleProfileId}</code>
              </dd>
            </div>
            <div>
              <dt>Valid from</dt>
              <dd>
                <Time value={row.validFrom} />
              </dd>
            </div>
            <div>
              <dt>Scope</dt>
              <dd>
                {row.nationalScope
                  ? "National"
                  : row.geographicUnitIds.join(", ") || "Restricted"}
              </dd>
            </div>
            <div>
              <dt>Permissions</dt>
              <dd>{hidden ? "Restricted" : row.permissionCodes.join(", ")}</dd>
            </div>
            <div>
              <dt>Resource classes</dt>
              <dd>{hidden ? "Restricted" : row.resourceClasses.join(", ")}</dd>
            </div>
            <div>
              <dt>Flags</dt>
              <dd>
                PII {row.allowsPii ? "allowed" : "masked"} · documents{" "}
                {row.allowsDocumentContent ? "allowed" : "masked"} · export{" "}
                {row.allowsExport ? "allowed" : "blocked"} · intervention{" "}
                {row.allowsIntervention ? "allowed" : "blocked"}
              </dd>
            </div>
            {row.approvedByUserId && (
              <div>
                <dt>Approved by</dt>
                <dd>
                  <code>{row.approvedByUserId}</code>
                </dd>
              </div>
            )}
          </dl>
          {row.canApprove && (
            <div className="callout">
              <div>
                <strong>Independent confirmation required.</strong>
                <p>
                  Your approval is recorded against the current grant version.
                  If you proposed this grant, the server will refuse.
                </p>
              </div>
            </div>
          )}
          <Field label="Reason">
            <Textarea
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              minLength={3}
              maxLength={512}
            />
          </Field>
          <InlineError error={approval.error ?? revokeCommand.error} />
          <div className="form-actions">
            {row.canApprove && (
              <ConfirmAction
                label="Approve grant"
                resource={`Authority grant ${row.id}`}
                consequence="This independently confirms the proposed time-bound authority. The server rechecks both operators' scope, validity and delegation policy."
                reason={reason.trim()}
                danger={false}
                disabled={approval.isPending || reason.trim().length < 3}
                onConfirm={approve}
              />
            )}
            {!hidden && ["ACTIVE", "PENDING_APPROVAL"].includes(row.status) && (
              <ConfirmAction
                label="Revoke grant"
                resource={`Authority grant ${row.id}`}
                consequence="This permanently revokes the selected authority grant and ends the access it confers. A replacement grant requires the normal independent approval process."
                reason={reason.trim()}
                disabled={revokeCommand.isPending || reason.trim().length < 3}
                onConfirm={revoke}
              />
            )}
          </div>
        </div>
      )}
    </li>
  );
}

export function Grants() {
  const access = useConsoleAccess();
  const can = usePermission();
  const queryClient = useQueryClient();
  const allowed = can("access.authority.grant");
  const { query, rows } = usePaged("grants", "/authority/grants", grant, {
    enabled: allowed,
  });
  if (!allowed) return <NoAccess what="the authority grant permission" />;
  const profiles = [...new Set(rows.map((row) => row.roleProfileId))];
  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="DELEGATION"
        title="Authority grants"
        description="Time-bound platform and provincial authority, its scope, flags, and independent approvals. No operator can approve their own proposal or exceed their delegation ceiling."
        actions={
          <Button
            variant="secondary"
            onClick={() =>
              void queryClient.invalidateQueries({
                queryKey: queryKey(access.scope, "grants"),
              })
            }
          >
            Refresh
          </Button>
        }
      />
      <Panel
        title="Participated and pending grants"
        description="Details are masked when the server withholds them for the selected grant."
      >
        {query.isPending ? (
          <Loading label="Loading grants" />
        ) : query.isError ? (
          <Problem error={query.error} retry={() => void query.refetch()} />
        ) : rows.length || query.hasPreviousPage ? (
          <>
            <ul className="stack gap-8">
              {rows.map((row) => (
                <GrantRow
                  key={`${row.id}-${row.version}`}
                  row={row}
                  onDone={() =>
                    void queryClient.invalidateQueries({
                      queryKey: queryKey(access.scope, "grants"),
                    })
                  }
                />
              ))}
            </ul>
            <CursorControls query={query} />
          </>
        ) : (
          <p className="muted">No grants are visible to this authority.</p>
        )}
      </Panel>
      <CreateGrant knownProfiles={profiles} />
    </div>
  );
}
