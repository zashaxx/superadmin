"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { useConsoleCommand } from "@/components/console/useConsoleCommand";
import { Button, Field, Input, NativeSelect, Textarea } from "@/components/ui";
import { queryKey, requestData } from "@/lib/api/console-client";
import { useUrlFilters } from "@/lib/navigation/use-url-filters";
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
  usePaged,
  usePermission,
  uuid,
} from "./shared";

const user = z
  .looseObject({
    userId: uuid,
    status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
    maskedIdentifier: z.string().nullable(),
    membershipCount: z.number().int().nonnegative(),
    assignmentCount: z.number().int().nonnegative(),
  })
  .transform((row) => ({ ...row, id: row.userId }));
const detail = z.looseObject({
  userId: uuid,
  status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
  maskedIdentifier: z.string().nullable(),
  membershipCount: z.number().int().nonnegative(),
  assignmentCount: z.number().int().nonnegative(),
});
const statusResult = z.looseObject({
  userId: uuid,
  status: z.string(),
  tokenVersion: z.number().int().nonnegative(),
  riskBlockedAt: at.nullable(),
});
const revocationResult = z.looseObject({
  revokedCount: z.number().int().nonnegative(),
});

function UserDetail({
  userId,
  onClose,
}: {
  userId: string;
  onClose: () => void;
}) {
  const access = useConsoleAccess();
  const can = usePermission();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState("");
  const [status, setStatus] = useState<"ACTIVE" | "SUSPENDED" | "DEACTIVATED">(
    "ACTIVE",
  );
  const [notice, setNotice] = useState("");
  const person = useQuery({
    queryKey: queryKey(access.scope, "user", userId),
    queryFn: ({ signal }) =>
      requestData(`/authority/users/${encodeURIComponent(userId)}`, detail, {
        scope: access.scope,
        signal,
      }),
    retry: false,
  });
  const statusCommand = useConsoleCommand(access.scope, statusResult, "users");
  const revokeCommand = useConsoleCommand(
    access.scope,
    revocationResult,
    "users",
  );
  const canStatus = can("session.revoke");
  const canRevoke = can("session.revoke");
  return (
    <Panel
      title="Person detail"
      description="Identifiers are masked by the server. This console never receives passwords, tokens, or unmasked PII."
      actions={
        <Button variant="secondary" compact onClick={onClose}>
          Close detail
        </Button>
      }
    >
      {person.isPending && <Loading label="Loading person" />}
      {person.isError && (
        <Problem error={person.error} retry={() => void person.refetch()} />
      )}
      {person.data && !person.isError && (
        <>
          <dl className="details-grid">
            <div>
              <dt>User</dt>
              <dd>
                <code>{person.data.userId}</code>
              </dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <Status value={person.data.status} />
              </dd>
            </div>
            <div>
              <dt>Identifier</dt>
              <dd>{person.data.maskedIdentifier ?? "Not recorded"}</dd>
            </div>
            <div>
              <dt>Memberships</dt>
              <dd>{person.data.membershipCount}</dd>
            </div>
            <div>
              <dt>Assignments</dt>
              <dd>{person.data.assignmentCount}</dd>
            </div>
          </dl>
          <Field label="Reason">
            <Textarea
              value={reason}
              minLength={3}
              maxLength={500}
              onChange={(event) => setReason(event.target.value)}
              required
            />
          </Field>
          {canStatus && (
            <div className="stack gap-8">
              <Field label="Account status">
                <NativeSelect
                  value={status}
                  onChange={(event) => {
                    const parsed = z
                      .enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"])
                      .safeParse(event.target.value);
                    if (parsed.success) setStatus(parsed.data);
                  }}
                >
                  <option value="ACTIVE">Active</option>
                  <option value="SUSPENDED">Suspended</option>
                  <option value="DEACTIVATED">Deactivated</option>
                </NativeSelect>
              </Field>
              <ConfirmAction
                label="Update account status"
                resource={`User ${person.data.maskedIdentifier ?? userId}`}
                consequence={`This changes the account status to ${status.toLowerCase()}. Suspending or deactivating blocks sign-in and invalidates existing access.`}
                reason={reason.trim()}
                danger={status !== "ACTIVE"}
                disabled={statusCommand.isPending || reason.trim().length < 3}
                onConfirm={async () => {
                  try {
                    await statusCommand.mutateAsync({
                      path: `/authority/users/${encodeURIComponent(userId)}/status`,
                      method: "POST",
                      body: { status, reason: reason.trim() },
                    });
                    setNotice("Account status updated.");
                    await person.refetch();
                    await queryClient.invalidateQueries({
                      queryKey: queryKey(access.scope, "users"),
                    });
                  } catch {
                    /* retained */
                  }
                }}
              />
            </div>
          )}
          {canRevoke && (
            <div className="stack gap-8">
              <h3>Session control</h3>
              <p className="caption muted">
                Revocation signs the person out of every browser session. It
                does not change their account status or assignments.
              </p>
              <ConfirmAction
                label="Revoke all sessions"
                resource={`User ${person.data.maskedIdentifier ?? userId}`}
                consequence="Every current browser session for this person will end. They must authenticate again; this does not change their account status or assignments."
                reason={reason.trim()}
                disabled={revokeCommand.isPending || reason.trim().length < 3}
                onConfirm={async () => {
                  try {
                    const result = await revokeCommand.mutateAsync({
                      path: `/authority/users/${encodeURIComponent(userId)}/session-revocations`,
                      method: "POST",
                      body: { reason: reason.trim() },
                    });
                    setNotice(`Revoked ${result.revokedCount} session(s).`);
                  } catch {
                    /* retained */
                  }
                }}
              />
            </div>
          )}
          {notice && (
            <p role="status" className="callout">
              {notice}
            </p>
          )}
          <InlineError error={statusCommand.error ?? revokeCommand.error} />
        </>
      )}
    </Panel>
  );
}

const directoryFilters = z.object({
  query: z.string().max(200).catch(""),
  status: z.enum(["", "ACTIVE", "SUSPENDED", "DEACTIVATED"]).catch(""),
});

export function People() {
  const can = usePermission();
  const [{ query, status }, setFilters] = useUrlFilters(directoryFilters);
  const [selected, setSelected] = useState<string | null>(null);
  const allowed = can("access.assignment.read");
  const { query: users, rows } = usePaged("users", "/authority/users", user, {
    enabled: allowed,
    params: {
      query: query || undefined,
      status: status || undefined,
    },
  });
  if (!allowed)
    return <NoAccess what="the platform people directory permission" />;
  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="PLATFORM ACCESS"
        title="People"
        description="A minimal, masked directory. Status changes and session revocation are separate permissions and require AAL2."
      />
      <Panel title="Directory">
        <div className="toolbar">
          <Field label="Filter">
            <Input
              value={query}
              onChange={(event) => {
                setFilters((prev) => ({ ...prev, query: event.target.value }));
                setSelected(null);
              }}
              placeholder="Masked identifier"
            />
          </Field>
          <Field label="Status">
            <NativeSelect
              value={status}
              onChange={(event) => {
                setFilters((prev) => ({
                  ...prev,
                  status: directoryFilters.shape.status.parse(
                    event.target.value,
                  ),
                }));
                setSelected(null);
              }}
            >
              <option value="">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="SUSPENDED">Suspended</option>
              <option value="DEACTIVATED">Deactivated</option>
            </NativeSelect>
          </Field>
        </div>
        <PagedTable
          query={users}
          rows={rows}
          caption="Platform people"
          empty={<p className="muted">No people match this filter.</p>}
          columns={[
            {
              heading: "User",
              cell: (row) => (
                <button
                  type="button"
                  className="link-button"
                  onClick={() => setSelected(row.userId)}
                >
                  {row.maskedIdentifier ?? row.userId.slice(0, 8)}
                </button>
              ),
            },
            {
              heading: "Status",
              cell: (row) => <Status value={row.status} />,
            },
            {
              heading: "Memberships",
              cell: (row) => row.membershipCount,
            },
            {
              heading: "Assignments",
              cell: (row) => row.assignmentCount,
            },
          ]}
        />
      </Panel>
      {selected && (
        <UserDetail userId={selected} onClose={() => setSelected(null)} />
      )}
    </div>
  );
}
