"use client";

import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { Check, Copy, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { useConsoleCommand } from "@/components/console/useConsoleCommand";
import {
  Button,
  Card,
  Chip,
  EmptyState,
  Field,
  Input,
  Modal,
  NativeSelect,
  Textarea,
} from "@/components/ui";
import { isApiError, queryKey, requestData } from "@/lib/api/console-client";
import { Submission } from "@/lib/api/submission";
import { formatDateTime } from "@/lib/format";
import { cursorPage } from "@/lib/navigation/list-state";
import { StaffAccountActions } from "./StaffAccountActions";
import {
  assignmentSchema,
  credentialSchema,
  membershipCollectionSchema,
  membershipSchema,
  profileSchema,
} from "./staff-contracts";
import {
  isStaffAssignableProfile,
  isStaffOnboardingComplete,
} from "./staff-onboarding-policy";

const page = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    items: z.array(item).max(100),
    nextCursor: z.string().nullable(),
  });

type Credential = z.infer<typeof credentialSchema>;
type Membership = z.infer<typeof membershipSchema>;
type Assignment = z.infer<typeof assignmentSchema>;

function errorText(error: unknown) {
  if (!error) return null;
  if (isApiError(error) && /DELEGAT|PROFILE|SCOPE/.test(error.code))
    return "This profile or facility is outside your staffing authority. Refresh the profiles and choose an eligible facility profile within your access window.";
  if (error instanceof Error) return error.message;
  return "The request failed.";
}

function localInput(iso: string) {
  const date = new Date(iso);
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

export function StaffOnboarding() {
  const access = useConsoleAccess();
  const queryClient = useQueryClient();
  const tenantScope = access.scope.kind === "tenant";
  const facilityId = tenantScope ? access.scope.facilityId : null;
  const contextKey = JSON.stringify({
    scope: access.scope,
    assignmentId: access.assignment?.assignmentId ?? null,
    assignmentValidUntil: access.assignment?.validUntil ?? null,
    assignmentFacilityIds: access.assignment?.facilityIds ?? [],
  });
  const contextKeyRef = useRef(contextKey);
  contextKeyRef.current = contextKey;
  const credentialSubmission = useRef(new Submission());
  const [workflowContextKey, setWorkflowContextKey] = useState(contextKey);
  const [identifier, setIdentifier] = useState("");
  const [reason, setReason] = useState("");
  const [credential, setCredential] = useState<Pick<
    Credential,
    "userId" | "status" | "expiresAt"
  > | null>(null);
  const [credentialBusy, setCredentialBusy] = useState(false);
  const [credentialError, setCredentialError] = useState<unknown>(null);
  const [issuedToken, setIssuedToken] = useState(false);
  const [membership, setMembership] = useState<Membership | null>(null);
  const [assignment, setAssignment] = useState<Assignment | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [profileId, setProfileId] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [ending, setEnding] = useState<string | null>(null);
  const [assignmentStart, setAssignmentStart] = useState<string | null>(null);
  const [membershipNotice, setMembershipNotice] = useState("");
  const [memberPage, setMemberPage] = useState(0);
  const [profilePage, setProfilePage] = useState(0);

  const ceiling = access.assignment?.validUntil;
  const suggested = Math.min(
    Date.now() + 7 * 86_400_000,
    ceiling ? Date.parse(ceiling) : Number.POSITIVE_INFINITY,
  );
  const [validUntil, setValidUntil] = useState(() =>
    localInput(new Date(suggested).toISOString()),
  );

  useEffect(() => {
    if (workflowContextKey === contextKey) return;
    credentialSubmission.current = new Submission();
    setIdentifier("");
    setReason("");
    setCredential(null);
    setCredentialError(null);
    setIssuedToken(false);
    setMembership(null);
    setAssignment(null);
    setToken(null);
    setProfileId("");
    setCopyStatus("");
    setEnding(null);
    setAssignmentStart(null);
    setMembershipNotice("");
    setMemberPage(0);
    setProfilePage(0);
    setValidUntil(localInput(new Date(suggested).toISOString()));
    setWorkflowContextKey(contextKey);
  }, [contextKey, suggested, workflowContextKey]);

  const memberships = useQuery({
    queryKey: queryKey(access.scope, "memberships"),
    queryFn: ({ signal }) =>
      requestData("/tenant/memberships", membershipCollectionSchema, {
        scope: access.scope,
        signal,
      }),
    enabled:
      tenantScope && access.permissionCodes.includes("access.assignment.read"),
    retry: false,
  });
  const allMembers = memberships.isError ? [] : (memberships.data?.items ?? []);
  const memberPageIndex = Math.max(
    0,
    Math.min(memberPage, Math.ceil(allMembers.length / 25) - 1),
  );
  const memberRows = allMembers.slice(
    memberPageIndex * 25,
    (memberPageIndex + 1) * 25,
  );
  const memberPages = (
    <MemberPages
      page={memberPageIndex}
      count={allMembers.length}
      onChange={setMemberPage}
    />
  );
  const profiles = useInfiniteQuery({
    queryKey: queryKey(access.scope, "role-profiles", "staff-assignable"),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      requestData("/tenant/access/role-profiles", page(profileSchema), {
        scope: access.scope,
        signal,
        query: { limit: "25", ...(pageParam ? { cursor: pageParam } : {}) },
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled:
      tenantScope && access.permissionCodes.includes("tenant.staff.manage"),
    retry: false,
  });
  const profileWindow = cursorPage(profiles.data?.pages ?? [], profilePage);
  const assignable = profiles.isError
    ? []
    : profileWindow.rows.filter(isStaffAssignableProfile);
  async function nextProfiles() {
    setProfileId("");
    if (profileWindow.pageIndex + 1 < (profiles.data?.pages.length ?? 0))
      setProfilePage(profileWindow.pageIndex + 1);
    else {
      const result = await profiles.fetchNextPage();
      if (!result.isError) setProfilePage(profileWindow.pageIndex + 1);
    }
  }
  useEffect(() => {
    if (!credential || !token) return;
    const expiry = Date.parse(credential.expiresAt);
    const timer = window.setTimeout(
      () => setToken(null),
      Math.min(Math.max(0, expiry - Date.now()), 2_147_483_647),
    );
    return () => window.clearTimeout(timer);
  }, [credential, token]);

  const selectedProfile = assignable.find(
    (profile) => profile.id === profileId,
  );

  const membershipCommand = useConsoleCommand(
    access.scope,
    membershipSchema,
    "memberships",
  );
  const assignmentCommand = useConsoleCommand(
    access.scope,
    assignmentSchema,
    "assignments",
  );

  const reset = () => {
    setIdentifier("");
    setReason("");
    setCredential(null);
    setMembership(null);
    setAssignment(null);
    setToken(null);
    setIssuedToken(false);
    setCredentialError(null);
    setProfileId("");
    setCopyStatus("");
    setEnding(null);
    setAssignmentStart(null);
    setMembershipNotice("");
  };

  const canManageStaff =
    tenantScope && access.permissionCodes.includes("tenant.staff.manage");
  const canManageMemberships =
    tenantScope && access.permissionCodes.includes("access.assignment.manage");
  if (workflowContextKey !== contextKey)
    return (
      <Card>
        <p role="status">
          Changing hospital access context. One-time setup data was cleared.
        </p>
      </Card>
    );
  if (!canManageStaff)
    return (
      <Card>
        <EmptyState
          icon={UserPlus}
          title="Staff onboarding requires tenant.staff.manage"
          description="Your selected assignment does not include the scoped staffing profile picker. Membership and account controls below are available according to your existing permissions."
        />
        <Field label="Reason for membership changes">
          <Textarea
            value={reason}
            minLength={3}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
          />
        </Field>
        {membershipNotice && <p role="status">{membershipNotice}</p>}
        <MembershipList
          memberships={memberRows}
          loading={memberships.isLoading}
          error={memberships.error}
          canManage={canManageMemberships}
          reason={reason}
          ending={ending}
          setEnding={setEnding}
          onAction={(target, action) => void changeMembership(target, action)}
          busy={membershipCommand.isPending}
        />
        {memberPages}
        {!memberships.isError && (
          <StaffAccountActions memberships={memberRows} />
        )}
      </Card>
    );
  if (!facilityId)
    return (
      <Card>
        <EmptyState
          icon={UserPlus}
          title="Select a facility first"
          description="Staff assignments are bounded to the facility selected in your hospital access context."
        />
        {memberPages}
        {!memberships.isError && (
          <StaffAccountActions memberships={memberRows} />
        )}
      </Card>
    );

  const maxUntil = ceiling ?? null;
  const untilValid =
    Boolean(validUntil) &&
    Date.parse(validUntil) > Date.now() &&
    (!maxUntil || Date.parse(validUntil) <= Date.parse(maxUntil));

  async function provision() {
    if (credentialBusy || credential || !canManageMemberships) return;
    setCredentialBusy(true);
    setCredentialError(null);
    const body = { identifier: identifier.trim(), reason: reason.trim() };
    const idempotencyKey = credentialSubmission.current.key({
      scope: access.scope,
      method: "POST",
      path: "/tenant/staff-credentials",
      body,
    });
    try {
      const { invitationToken, ...result } = await requestData(
        "/tenant/staff-credentials",
        credentialSchema,
        {
          scope: access.scope,
          method: "POST",
          body,
          idempotencyKey,
        },
      );
      credentialSubmission.current.complete(idempotencyKey);
      if (contextKeyRef.current !== contextKey) return;
      setCredential(result);
      setToken(invitationToken ?? null);
      setIssuedToken(Boolean(invitationToken));
      setMembership(null);
      setAssignment(null);
      setProfileId("");
      // The membership endpoint returns the full collection, not the visible local page.
      if (memberships.data && !memberships.isError) {
        const existing =
          memberships.data.items.find(
            (item) => item.userId === result.userId && item.status !== "ENDED",
          ) ?? null;
        setMembership(existing);
      }
    } catch (error) {
      if (contextKeyRef.current === contextKey) setCredentialError(error);
    } finally {
      setCredentialBusy(false);
    }
  }

  async function invite() {
    if (!credential || !canManageMemberships) return;
    try {
      const result = await membershipCommand.mutateAsync({
        path: "/tenant/memberships/invitations",
        method: "POST",
        body: {
          userId: credential.userId,
          identifier: identifier.trim(),
          reason: reason.trim(),
        },
      });
      if (contextKeyRef.current !== contextKey) return;
      setMembership(result);
    } catch {
      /* retained */
    }
  }

  async function activate() {
    if (membership?.status !== "INVITED" || !canManageMemberships) return;
    try {
      const result = await membershipCommand.mutateAsync({
        path: `/tenant/memberships/${encodeURIComponent(membership.id)}/activation`,
        method: "POST",
        body: { reason: reason.trim() },
      });
      if (contextKeyRef.current !== contextKey) return;
      setMembership(result);
    } catch {
      /* retained */
    }
  }

  async function assign() {
    if (
      !credential ||
      membership?.status !== "ACTIVE" ||
      !selectedProfile ||
      !facilityId
    )
      return;
    const validFrom = assignmentStart ?? new Date().toISOString();
    setAssignmentStart(validFrom);
    try {
      const result = await assignmentCommand.mutateAsync({
        path: "/tenant/access/assignments",
        method: "POST",
        body: {
          userId: credential.userId,
          roleProfileId: selectedProfile.id,
          scopeType: "FACILITY_SET",
          facilityIds: [facilityId],
          validFrom,
          validUntil: new Date(validUntil).toISOString(),
          reason: reason.trim(),
        },
      });
      if (contextKeyRef.current !== contextKey) return;
      setAssignment(result);
    } catch {
      /* retained */
    }
  }

  async function changeMembership(
    target: Membership,
    action: "activation" | "suspension" | "reinstatement" | "end",
  ) {
    if (reason.trim().length < 3 || !canManageMemberships) return;
    try {
      const result = await membershipCommand.mutateAsync({
        path: `/tenant/memberships/${encodeURIComponent(target.id)}/${action}`,
        method: "POST",
        body: { reason: reason.trim() },
      });
      if (contextKeyRef.current !== contextKey) return;
      setEnding(null);
      setMembershipNotice(
        action === "reinstatement"
          ? "Membership reinstated. Revoked assignments were not restored. Create a new access assignment explicitly."
          : `Membership is now ${result.status}.`,
      );
      if (
        membership?.id === target.id &&
        (action === "suspension" || action === "end")
      ) {
        setAssignment(null);
        setAssignmentStart(null);
      }
      setMembership((current) =>
        current?.id === target.id ? result : current,
      );
      await queryClient.invalidateQueries({
        queryKey: queryKey(access.scope, "memberships"),
      });
    } catch {
      /* retained */
    }
  }

  const setupComplete = Boolean(
    credential &&
      membership &&
      assignment &&
      profileId &&
      facilityId &&
      isStaffOnboardingComplete(membership, assignment, {
        userId: credential.userId,
        profileId,
        facilityId,
        tenantId: access.scope.kind === "tenant" ? access.scope.tenantId : "",
      }),
  );

  return (
    <div className="stack gap-16">
      <Card className="stack gap-12">
        <div>
          <div className="spread">
            <h2 className="panel-title">New staff onboarding</h2>
            <Button
              variant="secondary"
              compact
              disabled={memberships.isFetching || profiles.isFetching}
              onClick={() => {
                if (access.permissionCodes.includes("access.assignment.read"))
                  void memberships.refetch();
                void profiles.refetch();
              }}
            >
              Refresh staff records
            </Button>
          </div>
          <p className="caption muted">
            The chain is enforced by the server: credential → invitation →
            activation → facility assignment. The one-time setup link becomes
            available after the membership and facility access are ready.
          </p>
        </div>
        <Field label="Reason for this onboarding">
          <Textarea
            value={reason}
            minLength={3}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Explain why this person needs hospital access."
            required
          />
        </Field>
        <ol className="stack gap-8">
          <Step
            done={Boolean(credential)}
            number={1}
            title="Provision a credential"
          >
            <p className="caption muted">
              Creates or finds the user and returns a one-time setup token. Use
              the staff member's real email or phone identifier.
            </p>
            <Field label="Staff identifier">
              <Input
                value={identifier}
                minLength={3}
                maxLength={320}
                autoComplete="off"
                disabled={Boolean(credential) || credentialBusy}
                onChange={(event) => setIdentifier(event.target.value)}
                placeholder="name@hospital.example or +977…"
              />
            </Field>
            <Button
              variant="secondary"
              disabled={
                credentialBusy ||
                !canManageMemberships ||
                Boolean(credential) ||
                memberships.isPending ||
                memberships.isError ||
                identifier.trim().length < 3 ||
                reason.trim().length < 3
              }
              onClick={() => void provision()}
            >
              {credentialBusy ? "Provisioning…" : "Provision credential"}
            </Button>
            {!canManageMemberships && (
              <p className="caption muted">
                Credential issuance and membership setup require
                access.assignment.manage. Your staffing capability permits only
                eligible profile assignment.
              </p>
            )}
            {memberships.isPending && (
              <p role="status" className="caption muted">
                Loading memberships before issuing a credential…
              </p>
            )}
            {memberships.isError && (
              <p role="alert" className="inline-error">
                Memberships must load before onboarding can start.{" "}
                {errorText(memberships.error)}
              </p>
            )}
            {credential && (
              <p role="status" className="caption muted">
                User <code>{credential.userId}</code> · status{" "}
                {credential.status} · expires{" "}
                {formatDateTime(credential.expiresAt)}
                {issuedToken ? " · one-time token held" : " · no new token"}
              </p>
            )}
          </Step>
          <Step
            done={Boolean(membership)}
            number={2}
            title="Invite the membership"
          >
            <p className="caption muted">
              The membership starts as invited. If this person already belongs
              to the hospital, the existing membership is reused.
            </p>
            <Button
              variant="secondary"
              disabled={
                !credential ||
                membershipCommand.isPending ||
                reason.trim().length < 3 ||
                Boolean(membership)
              }
              onClick={() => void invite()}
            >
              {membershipCommand.isPending ? "Inviting…" : "Create invitation"}
            </Button>
            {membership && (
              <p role="status" className="caption muted">
                Membership <code>{membership.id}</code> · {membership.status}
              </p>
            )}
          </Step>
          <Step
            done={membership?.status === "ACTIVE"}
            number={3}
            title="Activate the membership"
          >
            <p className="caption muted">
              Assignment creation requires an active membership. Activation does
              not grant any permission by itself.
            </p>
            <Button
              variant="secondary"
              disabled={
                membership?.status !== "INVITED" ||
                membershipCommand.isPending ||
                reason.trim().length < 3
              }
              onClick={() => void activate()}
            >
              {membershipCommand.isPending
                ? "Activating…"
                : "Activate membership"}
            </Button>
            {membership?.status === "SUSPENDED" && (
              <p role="status" className="caption muted">
                This membership is suspended. Reinstate it from the membership
                list before assigning access.
              </p>
            )}
            {membership?.status === "ENDED" && (
              <p role="status" className="caption muted">
                This membership has ended and cannot be activated. Follow the
                hospital's membership policy before continuing.
              </p>
            )}
          </Step>
          <Step
            done={Boolean(assignment)}
            number={4}
            title="Assign facility access"
          >
            <p className="caption muted">
              Only profiles marked staff-assignable are offered. The assignment
              is bounded to your selected facility and cannot outlive your own
              access.
            </p>
            <div className="grid-two">
              <Field label="Staff-assignable profile">
                <NativeSelect
                  value={profileId}
                  disabled={Boolean(assignment)}
                  onChange={(event) => setProfileId(event.target.value)}
                >
                  <option value="">Select profile</option>
                  {assignable.map((profile) => (
                    <option key={profile.id} value={profile.id}>
                      {profile.name} · v{profile.version}
                    </option>
                  ))}
                </NativeSelect>
              </Field>
              <Field
                label="Access valid until"
                hint={
                  maxUntil
                    ? `Cannot exceed your assignment expiry, ${formatDateTime(maxUntil)}.`
                    : "Cannot exceed your own assignment expiry."
                }
              >
                <Input
                  type="datetime-local"
                  value={validUntil}
                  max={maxUntil ? localInput(maxUntil) : undefined}
                  onChange={(event) => setValidUntil(event.target.value)}
                />
              </Field>
            </div>
            {selectedProfile && (
              <div className="callout">
                <div>
                  <strong>Effective permissions</strong>
                  <p className="caption">
                    {selectedProfile.permissionCodes.length
                      ? selectedProfile.permissionCodes.join(", ")
                      : "This profile carries no permission codes."}
                  </p>
                </div>
              </div>
            )}
            {profiles.isPending && (
              <p role="status" className="caption muted">
                Loading staff-assignable profiles…
              </p>
            )}
            {profiles.isSuccess && assignable.length === 0 && (
              <p role="status" className="caption muted">
                No active facility profiles on this cursor page. Navigate to
                remaining pages to inspect other eligible profiles.
              </p>
            )}
            <fieldset className="form-actions" aria-label="Profile pages">
              {profileWindow.pageIndex > 0 && (
                <Button
                  variant="secondary"
                  compact
                  disabled={profiles.isFetching || Boolean(assignment)}
                  onClick={() => {
                    setProfileId("");
                    setProfilePage(profileWindow.pageIndex - 1);
                  }}
                >
                  Previous profiles
                </Button>
              )}
              {(profiles.hasNextPage ||
                profileWindow.pageIndex + 1 <
                  (profiles.data?.pages.length ?? 0)) && (
                <Button
                  variant="secondary"
                  compact
                  disabled={profiles.isFetching || Boolean(assignment)}
                  onClick={() => void nextProfiles()}
                >
                  {profiles.isFetchingNextPage ? "Loading…" : "More profiles"}
                </Button>
              )}
            </fieldset>
            {profiles.isError && (
              <p role="alert" className="inline-error">
                {errorText(profiles.error)}
              </p>
            )}
            <Button
              variant="secondary"
              disabled={
                membership?.status !== "ACTIVE" ||
                Boolean(assignment) ||
                !selectedProfile ||
                !untilValid ||
                assignmentCommand.isPending ||
                reason.trim().length < 3
              }
              onClick={() => void assign()}
            >
              {assignmentCommand.isPending
                ? "Assigning…"
                : "Create facility assignment"}
            </Button>
          </Step>
        </ol>
        {(credentialError ||
          membershipCommand.error ||
          assignmentCommand.error) && (
          <p role="alert" className="inline-error">
            {errorText(
              credentialError ??
                membershipCommand.error ??
                assignmentCommand.error,
            )}
          </p>
        )}
        {setupComplete && (
          <div className="callout callout-warning" role="status">
            <div>
              <strong>Setup chain complete.</strong>
              <p>
                The membership is active and the assignment is recorded. Send
                the one-time invitation link only now.
              </p>
              {token ? (
                <>
                  <code className="secret">{token}</code>
                  <div className="flex gap-8">
                    <Button
                      variant="secondary"
                      compact
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(
                            `${window.location.origin}/onboarding?token=${encodeURIComponent(token)}`,
                          );
                          setCopyStatus("Invitation link copied.");
                        } catch {
                          setCopyStatus("Copy the token manually.");
                        }
                      }}
                    >
                      <Copy size={14} aria-hidden /> Copy invitation link
                    </Button>
                    <span role="status" className="caption muted">
                      {copyStatus}
                    </span>
                  </div>
                  <p className="caption">
                    The token is shown once and is not retrievable after you
                    reset this form.
                  </p>
                </>
              ) : issuedToken ? (
                <p>
                  The one-time token has been cleared from this screen. If it
                  was not delivered, issue a replacement credential.
                </p>
              ) : (
                <p>
                  This receipt does not contain a token. Replayed issuance never
                  returns a one-time secret. If the original link was not
                  delivered, issue a replacement credential.
                </p>
              )}
              <div className="flex gap-8">
                <Button variant="secondary" compact onClick={reset}>
                  Start another onboarding
                </Button>
                <Button
                  variant="ghost"
                  compact
                  onClick={() => {
                    setToken(null);
                    setCopyStatus("");
                  }}
                  disabled={!token}
                >
                  Hide one-time token
                </Button>
              </div>
            </div>
          </div>
        )}
      </Card>
      <Card className="stack gap-8">
        <h2 className="panel-title">Memberships</h2>
        <Field label="Reason for membership changes">
          <Textarea
            value={reason}
            minLength={3}
            maxLength={500}
            onChange={(event) => setReason(event.target.value)}
            placeholder="Required before activating, suspending, reinstating, or ending a membership."
          />
        </Field>
        {membershipNotice && <p role="status">{membershipNotice}</p>}
        <MembershipList
          memberships={memberRows}
          loading={memberships.isLoading}
          error={memberships.error}
          canManage={canManageMemberships}
          reason={reason}
          ending={ending}
          setEnding={setEnding}
          onAction={(target, action) => void changeMembership(target, action)}
          busy={membershipCommand.isPending}
        />
        {memberPages}
      </Card>
      {!memberships.isError && <StaffAccountActions memberships={memberRows} />}
    </div>
  );
}

function MemberPages({
  page,
  count,
  onChange,
}: {
  page: number;
  count: number;
  onChange: (page: number) => void;
}) {
  return (
    <div className="stack gap-8">
      <p className="caption muted">
        Memberships and the account picker show up to 25 members at a time from
        the complete server collection. Page {page + 1}.
      </p>
      <fieldset className="form-actions" aria-label="Membership pages">
        {page > 0 && (
          <Button
            variant="secondary"
            compact
            onClick={() => onChange(page - 1)}
          >
            Previous members
          </Button>
        )}
        {(page + 1) * 25 < count && (
          <Button
            variant="secondary"
            compact
            onClick={() => onChange(page + 1)}
          >
            Next members
          </Button>
        )}
      </fieldset>
    </div>
  );
}

function Step({
  number,
  title,
  done,
  children,
}: {
  number: number;
  title: string;
  done: boolean;
  children: React.ReactNode;
}) {
  return (
    <li className="stack gap-8">
      <div className="flex gap-8">
        <span
          aria-hidden
          className="avatar"
          style={{ width: 28, height: 28, fontSize: 13 }}
        >
          {done ? <Check size={16} /> : number}
        </span>
        <strong>{title}</strong>
        {done && <Chip tone="teal">Done</Chip>}
      </div>
      <div className="stack gap-8" style={{ paddingInlineStart: 36 }}>
        {children}
      </div>
    </li>
  );
}

function MembershipList({
  memberships,
  loading,
  error,
  canManage,
  reason,
  ending,
  setEnding,
  onAction,
  busy,
}: {
  memberships: readonly Membership[];
  loading: boolean;
  error: unknown;
  canManage: boolean;
  reason: string;
  ending: string | null;
  setEnding: (id: string | null) => void;
  onAction: (
    target: Membership,
    action: "activation" | "suspension" | "reinstatement" | "end",
  ) => void;
  busy: boolean;
}) {
  const [suspending, setSuspending] = useState<Membership | null>(null);
  if (loading) return <p role="status">Loading memberships…</p>;
  if (error)
    return (
      <p role="alert" className="inline-error">
        {errorText(error)}
      </p>
    );
  if (!memberships.length)
    return (
      <EmptyState
        icon={UserPlus}
        title="No memberships"
        description="Provision a credential and invite a membership to begin."
      />
    );
  return (
    <div className="table-wrap">
      <table className="data-table">
        <caption className="sr-only">Hospital memberships</caption>
        <thead>
          <tr>
            <th scope="col">User</th>
            <th scope="col">Status</th>
            <th scope="col">Joined</th>
            <th scope="col">Ended</th>
            <th scope="col">Action</th>
          </tr>
        </thead>
        <tbody>
          {memberships.map((item) => (
            <tr key={item.id}>
              <td data-label="User">
                <code>{item.userId}</code>
              </td>
              <td data-label="Status">
                <Chip
                  tone={
                    item.status === "ACTIVE"
                      ? "teal"
                      : item.status === "INVITED"
                        ? "warning"
                        : item.status === "SUSPENDED"
                          ? "danger"
                          : "neutral"
                  }
                >
                  {item.status}
                </Chip>
              </td>
              <td data-label="Joined">{formatDateTime(item.joinedAt)}</td>
              <td data-label="Ended">
                {item.endedAt ? formatDateTime(item.endedAt) : "—"}
              </td>
              <td data-label="Action">
                {!canManage ? (
                  "Read only"
                ) : ending === item.id ? (
                  <div className="stack gap-8">
                    <p className="caption">
                      End membership for <code>{item.userId}</code>. This
                      permanently ends this membership and revokes its access
                      assignments. Reinstatement cannot restore an ended
                      membership.
                    </p>
                    <p className="caption">Recorded reason: {reason.trim()}</p>
                    <div className="flex gap-8">
                      <Button
                        variant="danger"
                        compact
                        disabled={busy || reason.trim().length < 3}
                        onClick={() => onAction(item, "end")}
                      >
                        Confirm end
                      </Button>
                      <Button
                        variant="secondary"
                        compact
                        onClick={() => setEnding(null)}
                      >
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-8">
                    {item.status === "INVITED" && (
                      <Button
                        variant="secondary"
                        compact
                        disabled={busy || reason.trim().length < 3}
                        onClick={() => onAction(item, "activation")}
                      >
                        Activate
                      </Button>
                    )}
                    {item.status === "ACTIVE" && (
                      <Button
                        variant="secondary"
                        compact
                        disabled={busy || reason.trim().length < 3}
                        onClick={() => setSuspending(item)}
                      >
                        Suspend
                      </Button>
                    )}
                    {item.status === "SUSPENDED" && (
                      <Button
                        variant="secondary"
                        compact
                        disabled={busy || reason.trim().length < 3}
                        onClick={() => onAction(item, "reinstatement")}
                      >
                        Reinstate
                      </Button>
                    )}
                    {item.status !== "ENDED" && (
                      <Button
                        variant="ghost"
                        compact
                        disabled={busy || reason.trim().length < 3}
                        onClick={() => setEnding(item.id)}
                      >
                        End
                      </Button>
                    )}
                  </div>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {suspending && (
        <Modal
          title={`Suspend: User ${suspending.userId}`}
          onClose={() => setSuspending(null)}
          focusTitle
        >
          <div className="modal-body stack gap-16">
            <p>
              Suspending membership for <code>{suspending.userId}</code> blocks
              access through this hospital membership and revokes its access
              assignments. Reinstatement requires new assignments before access
              resumes.
            </p>
            <p>Recorded reason: {reason.trim()}</p>
            <div className="form-actions">
              <Button variant="secondary" onClick={() => setSuspending(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={busy || reason.trim().length < 3}
                onClick={() => {
                  onAction(suspending, "suspension");
                  setSuspending(null);
                }}
              >
                Confirm suspend
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
