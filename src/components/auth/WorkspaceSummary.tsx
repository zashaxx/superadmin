"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useSyncExternalStore } from "react";
import { z } from "zod";
import {
  createIdempotencyKey,
  queryKey,
  requestData,
} from "@/lib/api/console-client";
import type { components } from "@/lib/api/generated";
import { formatDateTime } from "@/lib/format";
import { browserSession } from "@/lib/session/browser-session";
import { authErrorMessage, selfScope } from "./auth-requests";
import * as styles from "./auth-styles";
import { useConsoleAccess } from "./ConsoleAccess";
import { nextSessionCursors, ownedSessionPage } from "./session-pagination";
import { useDeadline } from "./useDeadline";

type Schemas = components["schemas"];

function SessionDetails() {
  const cache = useQueryClient();
  const { assurance, assuranceExpiresAt } = useConsoleAccess();
  const snapshot = useSyncExternalStore(
    browserSession.subscribe,
    browserSession.getSnapshot,
    () => null,
  );
  const [expanded, setExpanded] = useState(false);
  const [sessionCursors, setSessionCursors] = useState<readonly string[]>([]);
  const [sessionPageError, setSessionPageError] = useState<string | null>(null);
  const sessionCursor = sessionCursors.at(-1);
  const [confirmationKey, setConfirmationKey] = useState<string | null>(null);
  const verify = useMutation({
    mutationFn: async () => {
      if (assurance === "AAL1" && snapshot?.assurance === "AAL2")
        await browserSession.refresh();
      return browserSession.requestStepUp();
    },
  });
  const sessionId = snapshot?.sessionId;
  const sessions = useQuery({
    queryKey: queryKey(
      selfScope,
      "sessions",
      sessionId,
      sessionCursor ?? "first",
    ),
    enabled: expanded && Boolean(sessionId),
    queryFn: ({ signal }) =>
      requestData("/me/sessions", ownedSessionPage, {
        scope: selfScope,
        signal,
        query: { limit: 25, cursor: sessionCursor },
      }),
    gcTime: 0,
    retry: false,
  });
  const current =
    !sessions.isError &&
    sessions.data?.items.find((row) => row.current && row.id === sessionId);
  const revokeOne = useMutation({
    mutationFn: (id: string) =>
      requestData(`/me/sessions/${encodeURIComponent(id)}`, z.undefined(), {
        scope: selfScope,
        method: "DELETE",
      }),
    onSuccess: async () => {
      await cache.invalidateQueries({
        queryKey: queryKey(selfScope, "sessions"),
      });
    },
  });
  const revoke = useMutation({
    mutationFn: (idempotencyKey: string) =>
      requestData(
        "/me/session-revocations",
        z.object({
          revokedCount: z.number().int().nonnegative(),
        }) satisfies z.ZodType<Schemas["SessionRevocationResult"]>,
        {
          method: "POST",
          scope: selfScope,
          body: { scope: "ALL" } satisfies Schemas["SessionRevocationsDto"],
          idempotencyKey,
        },
      ),
    onSuccess: () => browserSession.loseSession(),
  });
  const soon = useDeadline(
    snapshot ? Date.parse(snapshot.accessTokenExpiresAt) - 60_000 : Infinity,
  );
  return (
    <>
      {(assurance === "AAL1" || snapshot?.assurance === "AAL1") && (
        <div className={styles.form}>
          <p>Sensitive actions require a recent authenticator code.</p>
          <div className={styles.actions}>
            <button
              type="button"
              className="button button-secondary"
              disabled={verify.isPending}
              onClick={() => verify.mutate()}
            >
              Verify with authenticator
            </button>
          </div>
          {verify.isError && (
            <p role="alert" className={styles.error}>
              {authErrorMessage(verify.error)}
            </p>
          )}
        </div>
      )}
      {soon && (
        <p role="status" className={styles.notice}>
          Your access token expires shortly. Keep this tab online to renew it.
        </p>
      )}
      <details onToggle={(e) => setExpanded(e.currentTarget.open)}>
        <summary>Session and security</summary>
        {expanded && (
          <div className={styles.form}>
            {assurance === "AAL2" &&
              assuranceExpiresAt &&
              snapshot?.assurance === "AAL2" && (
                <p>
                  Authenticator verification valid until{" "}
                  <time dateTime={assuranceExpiresAt}>
                    {formatDateTime(assuranceExpiresAt)}
                  </time>
                  .
                </p>
              )}
            {snapshot && (
              <p>
                Access token valid until{" "}
                <time dateTime={snapshot.accessTokenExpiresAt}>
                  {formatDateTime(snapshot.accessTokenExpiresAt)}
                </time>
                .
              </p>
            )}
            {current ? (
              <p>
                Session expires after inactivity at{" "}
                {formatDateTime(current.idleExpiresAt)}, and no later than{" "}
                {formatDateTime(current.absoluteExpiresAt)}.
              </p>
            ) : (
              <p role="status">
                {sessions.isPending
                  ? "Checking session expiry…"
                  : "Session expiry details are unavailable."}
              </p>
            )}
            {sessions.isError && (
              <p role="alert" className={styles.error}>
                {authErrorMessage(sessions.error)}
              </p>
            )}
            {!sessions.isError && sessions.data && (
              <>
                <ul className="stack gap-8">
                  {sessions.data.items.map((row) => (
                    <li key={row.id}>
                      <span>
                        {row.current
                          ? "This session"
                          : `Session ${row.id.slice(0, 8)}`}{" "}
                        · expires {formatDateTime(row.absoluteExpiresAt)}
                      </span>
                      {!row.current && (
                        <button
                          type="button"
                          className="button button-secondary"
                          disabled={revokeOne.isPending}
                          onClick={() => revokeOne.mutate(row.id)}
                        >
                          Revoke session {row.id.slice(0, 8)}
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <nav className={styles.actions} aria-label="Session pages">
                  {sessionCursors.length > 0 && (
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={sessions.isFetching}
                      onClick={() => {
                        setSessionCursors((cursors) => cursors.slice(0, -1));
                        setSessionPageError(null);
                      }}
                    >
                      Previous sessions
                    </button>
                  )}
                  {sessions.data.nextCursor && (
                    <button
                      type="button"
                      className="button button-secondary"
                      disabled={sessions.isFetching}
                      onClick={() => {
                        const next = sessions.data?.nextCursor;
                        if (!next) return;
                        try {
                          setSessionCursors(
                            nextSessionCursors(sessionCursors, next),
                          );
                          setSessionPageError(null);
                        } catch (error) {
                          setSessionPageError(
                            error instanceof Error
                              ? error.message
                              : "Unable to open the next session page.",
                          );
                        }
                      }}
                    >
                      Next sessions
                    </button>
                  )}
                </nav>
                <p className="caption muted">
                  Session page {sessionCursors.length + 1}. One server page is
                  displayed at a time.
                </p>
              </>
            )}
            {sessionPageError && (
              <p role="alert" className={styles.error}>
                {sessionPageError}
              </p>
            )}
            {revokeOne.isError && (
              <p role="alert" className={styles.error}>
                {authErrorMessage(revokeOne.error)}
              </p>
            )}
            {confirmationKey ? (
              <>
                <p>Sign out on every device, including this one?</p>
                <div className={styles.actions}>
                  <button
                    className="button button-primary"
                    type="button"
                    disabled={revoke.isPending}
                    onClick={() => revoke.mutate(confirmationKey)}
                  >
                    Confirm sign out on all devices
                  </button>
                  <button
                    className="button button-secondary"
                    type="button"
                    disabled={revoke.isPending}
                    onClick={() => {
                      setConfirmationKey(null);
                      revoke.reset();
                    }}
                  >
                    Cancel
                  </button>
                </div>
              </>
            ) : (
              <div className={styles.actions}>
                <button
                  className="button button-secondary"
                  type="button"
                  onClick={() => setConfirmationKey(createIdempotencyKey())}
                >
                  Sign out on all devices
                </button>
              </div>
            )}
            {revoke.isError && (
              <p role="alert" className={styles.error}>
                {authErrorMessage(revoke.error)}
              </p>
            )}
          </div>
        )}
      </details>
    </>
  );
}

export function WorkspaceSummary() {
  const { assignment, grant, scope, permissionCodes } = useConsoleAccess();
  return (
    <>
      <h2>Selected access</h2>
      <dl className={styles.details}>
        {assignment && scope.kind === "tenant" && (
          <>
            <div>
              <dt>Assignment</dt>
              <dd>{assignment.profileName}</dd>
            </div>
            <div>
              <dt>Facility scope</dt>
              <dd>{scope.facilityId ?? "Hospital-wide"}</dd>
            </div>
            <div>
              <dt>Assignment expires</dt>
              <dd>
                <time dateTime={assignment.validUntil}>
                  {formatDateTime(assignment.validUntil)}
                </time>
              </dd>
            </div>
          </>
        )}
        {grant && (
          <>
            <div>
              <dt>Authority level</dt>
              <dd>
                {grant.level === "PLATFORM"
                  ? "Platform"
                  : "Province · scoped provider review only"}
              </dd>
            </div>
            <div>
              <dt>Grant purpose</dt>
              <dd>{grant.purpose}</dd>
            </div>
            <div>
              <dt>Grant expires</dt>
              <dd>
                <time dateTime={grant.expiresAt}>
                  {formatDateTime(grant.expiresAt)}
                </time>
              </dd>
            </div>
            <div>
              <dt>Geography</dt>
              <dd>
                {grant.nationalScope
                  ? "National"
                  : grant.geographicUnitIds.join(", ") || "No geographic units"}
              </dd>
            </div>
            <div>
              <dt>Resource classes</dt>
              <dd>{grant.resourceClasses.join(", ") || "None"}</dd>
            </div>
            <div>
              <dt>Grant flags</dt>
              <dd>
                <ul>
                  <li>
                    Personal information:{" "}
                    {grant.allowsPii ? "allowed" : "restricted"}
                  </li>
                  <li>
                    Document content:{" "}
                    {grant.allowsDocumentContent ? "allowed" : "restricted"}
                  </li>
                  <li>
                    Export: {grant.allowsExport ? "allowed" : "restricted"}
                  </li>
                  <li>
                    Intervention:{" "}
                    {grant.allowsIntervention ? "allowed" : "restricted"}
                  </li>
                </ul>
              </dd>
            </div>
          </>
        )}
      </dl>
      <details>
        <summary>Effective permissions ({permissionCodes.length})</summary>
        {permissionCodes.length ? (
          <ul>
            {permissionCodes.map((code) => (
              <li key={code}>{code}</li>
            ))}
          </ul>
        ) : (
          <p>No permissions have been assigned to this access.</p>
        )}
      </details>
      <SessionDetails />
    </>
  );
}
