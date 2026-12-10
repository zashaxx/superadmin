"use client";

import { Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { useConsoleCommand } from "@/components/console/useConsoleCommand";
import {
  Button,
  Card,
  Field,
  Input,
  NativeSelect,
  Textarea,
} from "@/components/ui";
import { requestData } from "@/lib/api/console-client";
import type { components } from "@/lib/api/generated";
import { Submission } from "@/lib/api/submission";
import { formatDateTime } from "@/lib/format";
import { credentialSchema } from "./staff-contracts";

const at = z.iso.datetime({ offset: true });
const statusSchema = z.looseObject({
  userId: z.uuid(),
  status: z.enum(["ACTIVE", "SUSPENDED", "DEACTIVATED"]),
  tokenVersion: z.number().int(),
  riskBlockedAt: at.nullable(),
}) satisfies z.ZodType<components["schemas"]["ManagedUserStatusResult"]>;
const revokedSchema = z.object({
  revokedCount: z.number().int().nonnegative(),
});
const actionSchema = z.enum([
  "RESET",
  "REVOKE",
  "ACTIVE",
  "SUSPENDED",
  "DEACTIVATED",
]);
type Action = z.infer<typeof actionSchema>;
type Membership = Pick<
  components["schemas"]["MembershipResult"],
  "userId" | "status"
>;

export function StaffAccountActions({
  memberships,
}: {
  memberships: readonly Membership[];
}) {
  const access = useConsoleAccess();
  const canReset = access.permissionCodes.includes("access.assignment.manage");
  const canRevoke = access.permissionCodes.includes("session.revoke");
  const [userId, setUserId] = useState("");
  const [action, setAction] = useState<Action>(canReset ? "RESET" : "REVOKE");
  const [reason, setReason] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [resetBusy, setResetBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [success, setSuccess] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [receipt, setReceipt] = useState<z.infer<
    typeof credentialSchema
  > | null>(null);
  const resetSubmission = useRef(new Submission());
  const contextKey = JSON.stringify({
    scope: access.scope,
    assignmentId: access.assignment?.assignmentId,
  });
  const currentContext = useRef(contextKey);
  currentContext.current = contextKey;
  const [formContext, setFormContext] = useState(contextKey);
  const statusCommand = useConsoleCommand(access.scope, statusSchema, "users");
  const revokeCommand = useConsoleCommand(access.scope, revokedSchema, "users");

  useEffect(() => {
    if (formContext === contextKey) return;
    setUserId("");
    setReason("");
    setConfirmed(false);
    setError(null);
    setSuccess("");
    setReceipt(null);
    setCopyStatus("");
    resetSubmission.current = new Submission();
    setFormContext(contextKey);
  }, [contextKey, formContext]);

  useEffect(() => {
    if (!receipt?.invitationToken) return;
    const delay = Math.max(0, Date.parse(receipt.expiresAt) - Date.now());
    const timer = window.setTimeout(
      () => setReceipt(null),
      Math.min(delay, 2_147_483_647),
    );
    return () => window.clearTimeout(timer);
  }, [receipt]);

  if (!canReset && !canRevoke) return null;
  if (formContext !== contextKey)
    return (
      <p role="status">Clearing account controls for the new access context…</p>
    );
  const busy = resetBusy || statusCommand.isPending || revokeCommand.isPending;
  const validTarget =
    z.uuid().safeParse(userId).success && userId !== access.userId;
  const allowed = action === "RESET" ? canReset : canRevoke;
  const consequence = {
    RESET:
      "This issues a one-time replacement link. The recipient must set a new password and enroll an authenticator when they consume it. Deliver the link securely; it cannot be retrieved later.",
    REVOKE:
      "Every current browser session for this person will end. They must sign in again; their memberships and assignments are unchanged.",
    ACTIVE:
      "This activates the user account and ends existing sessions. Hospital membership and access assignment checks still apply; revoked assignments are not restored.",
    SUSPENDED:
      "This suspends the user account, blocks sign-in, and ends every current session for this person.",
    DEACTIVATED:
      "This deactivates the user account, blocks sign-in, and ends every current session for this person.",
  }[action];

  async function submit() {
    if (
      busy ||
      !confirmed ||
      !validTarget ||
      !allowed ||
      reason.trim().length < 3
    )
      return;
    setError(null);
    setSuccess("");
    setReceipt(null);
    setCopyStatus("");
    const body = { reason: reason.trim() };
    try {
      if (action === "RESET") {
        setResetBusy(true);
        const path = `/tenant/users/${encodeURIComponent(userId)}/credential-resets`;
        const key = resetSubmission.current.key({
          scope: access.scope,
          method: "POST",
          path,
          body,
        });
        const result = await requestData(path, credentialSchema, {
          scope: access.scope,
          method: "POST",
          body,
          idempotencyKey: key,
        });
        resetSubmission.current.complete(key);
        if (currentContext.current !== contextKey) return;
        setReceipt(result);
        setSuccess(
          result.invitationToken
            ? "Replacement credential issued. Deliver the one-time link securely."
            : "Issuance receipt returned without a token. The original one-time secret cannot be retrieved.",
        );
      } else if (action === "REVOKE") {
        const result = await revokeCommand.mutateAsync({
          path: `/tenant/users/${encodeURIComponent(userId)}/session-revocations`,
          method: "POST",
          body,
        });
        if (currentContext.current !== contextKey) return;
        setSuccess(`${result.revokedCount} staff session(s) revoked.`);
      } else {
        const result = await statusCommand.mutateAsync({
          path: `/tenant/users/${encodeURIComponent(userId)}/status`,
          method: "POST",
          body: { ...body, status: action },
        });
        if (currentContext.current !== contextKey) return;
        setSuccess(
          `User status changed to ${result.status}. Existing sessions were revoked.`,
        );
      }
      setConfirmed(false);
    } catch (failure) {
      if (currentContext.current === contextKey) setError(failure);
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <Card className="stack gap-12">
      <h2 className="panel-title">Staff account controls</h2>
      <p className="caption muted">
        Credential resets require access.assignment.manage. Account status and
        session revocation require session.revoke. These commands require an
        authenticator check and are audited.
      </p>
      <form
        className="stack gap-12"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <Field label="Staff member">
          <NativeSelect
            value={userId}
            onChange={(event) => {
              setUserId(event.target.value);
              setConfirmed(false);
              setReceipt(null);
            }}
            disabled={busy}
          >
            <option value="">Select a hospital member</option>
            {memberships
              .filter((member) => member.userId !== access.userId)
              .map((member) => (
                <option key={member.userId} value={member.userId}>
                  {member.userId} · {member.status}
                </option>
              ))}
          </NativeSelect>
        </Field>
        {!memberships.length && (
          <Field
            label="Staff user ID"
            hint="Enter the ID of a user in your permitted hospital scope. The server verifies membership and facility access."
          >
            <Input
              value={userId}
              onChange={(event) => {
                setUserId(event.target.value);
                setConfirmed(false);
              }}
              disabled={busy}
            />
          </Field>
        )}
        <Field label="Account action">
          <NativeSelect
            value={action}
            onChange={(event) => {
              const next = actionSchema.safeParse(event.target.value);
              if (next.success) {
                setAction(next.data);
                setConfirmed(false);
                setReceipt(null);
              }
            }}
            disabled={busy}
          >
            {canReset && (
              <option value="RESET">Issue replacement credential</option>
            )}
            {canRevoke && (
              <>
                <option value="REVOKE">Revoke all user sessions</option>
                <option value="SUSPENDED">Suspend user account</option>
                <option value="ACTIVE">Activate user account</option>
                <option value="DEACTIVATED">Deactivate user account</option>
              </>
            )}
          </NativeSelect>
        </Field>
        <Field label="Reason for account action">
          <Textarea
            value={reason}
            minLength={3}
            maxLength={500}
            required
            disabled={busy}
            onChange={(event) => {
              setReason(event.target.value);
              setConfirmed(false);
            }}
          />
        </Field>
        <label className="flex gap-8">
          <input
            type="checkbox"
            checked={confirmed}
            disabled={busy}
            onChange={(event) => setConfirmed(event.target.checked)}
          />
          I confirm the selected staff member and account action.
        </label>
        <div className="callout callout-warning">
          <div>
            <strong>Target: {userId || "Select a staff member"}</strong>
            <p>{consequence}</p>
          </div>
        </div>
        <Button
          type="submit"
          variant={
            action === "RESET" || action === "ACTIVE" ? "secondary" : "danger"
          }
          disabled={
            !validTarget ||
            !confirmed ||
            reason.trim().length < 3 ||
            busy ||
            !allowed
          }
        >
          {busy ? "Applying…" : "Apply account action"}
        </Button>
      </form>
      {Boolean(error) && (
        <p role="alert" className="inline-error">
          {error instanceof Error
            ? error.message
            : "The account action could not be completed."}
        </p>
      )}
      {success && <p role="status">{success}</p>}
      {receipt?.invitationToken && (
        <div className="callout callout-warning">
          <div>
            <strong>One-time replacement credential</strong>
            <p>
              Expires {formatDateTime(receipt.expiresAt)}. The recipient must
              set a new password and enroll an authenticator.
            </p>
            <code className="secret">{receipt.invitationToken}</code>
            <div className="flex gap-8">
              <Button
                compact
                variant="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(
                      `${window.location.origin}/onboarding?token=${encodeURIComponent(receipt.invitationToken ?? "")}`,
                    );
                    setCopyStatus("Replacement link copied.");
                  } catch {
                    setCopyStatus("Copy the one-time token manually.");
                  }
                }}
              >
                <Copy size={14} aria-hidden />
                Copy replacement link
              </Button>
              <Button compact variant="ghost" onClick={() => setReceipt(null)}>
                Hide replacement token
              </Button>
            </div>
            {copyStatus && <p role="status">{copyStatus}</p>}
          </div>
        </div>
      )}
    </Card>
  );
}
