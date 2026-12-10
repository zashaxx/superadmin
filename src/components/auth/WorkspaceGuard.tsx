"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
} from "react";
import { isApiError, queryKey, requestData } from "@/lib/api/console-client";
import { browserSession } from "@/lib/session/browser-session";
import { allItems, permits } from "@/navigation/routes";
import { AuthFrame, Support } from "./AuthFrame";
import { AuthQueries } from "./AuthQueries";
import {
  accessContextsSchema,
  type ConsoleEntry,
  profileSchema,
  resolveAccess,
  type Selection,
} from "./access-policy";
import { loginHref } from "./auth-navigation";
import {
  authErrorMessage,
  completedStaffSetups,
  publicScope,
  selfScope,
} from "./auth-requests";
import * as styles from "./auth-styles";
import {
  type ConsoleAccess,
  ConsoleAccessContext,
  type ContextSelectionControls,
} from "./ConsoleAccess";
import { StepUpDialog } from "./StepUpDialog";
import { useDeadline } from "./useDeadline";
import { WorkspaceChoices } from "./WorkspaceChoices";

type GuardProps = { entry: ConsoleEntry; children: ReactNode };
type IdentityProps = GuardProps & {
  sessionId: string;
  sessionAssurance: ConsoleAccess["assurance"];
  userId: string;
  signOut: () => Promise<void>;
};

function Restoring({ onSignedOut }: { onSignedOut: () => void }) {
  const boot = useQuery({
    queryKey: queryKey(publicScope, "restore-session"),
    queryFn: async () => {
      await browserSession.refresh();
      return true; // The bearer belongs only to the in-memory session.
    },
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (
      isApiError(boot.error) &&
      (boot.error.status === 401 ||
        boot.error.code === "CLIENT.API_CONFIGURATION")
    )
      onSignedOut();
  }, [boot.error, onSignedOut]);
  if (boot.isError)
    return (
      <AuthFrame title="Unable to open workspace">
        <p role="alert" className={styles.error}>
          {authErrorMessage(boot.error)}
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className="button button-primary"
            disabled={boot.isFetching}
            onClick={() => void boot.refetch()}
          >
            Check again
          </button>
          <button
            type="button"
            className="button button-secondary"
            onClick={onSignedOut}
          >
            Go to sign-in
          </button>
        </div>
      </AuthFrame>
    );
  return (
    <AuthFrame title="Opening workspace">
      <p role="status">Checking your session…</p>
    </AuthFrame>
  );
}

export function WorkspaceGuard({ entry, children }: GuardProps) {
  const router = useRouter();
  const pathname = usePathname();
  const login = loginHref(entry.surface, pathname);
  const session = useSyncExternalStore(
    browserSession.subscribe,
    browserSession.getSnapshot,
    () => null,
  );
  const [leaving, setLeaving] = useState(false);
  const toLogin = useCallback(() => router.replace(login), [router, login]);
  useEffect(
    () =>
      browserSession.onSignedOut((reason) => {
        setLeaving(true);
        if (reason !== "logout") toLogin();
      }),
    [toLogin],
  );
  const signOut = useCallback(async () => {
    try {
      await browserSession.logout();
      toLogin();
    } catch {
      router.replace(
        `${login}${login.includes("?") ? "&" : "?"}logout=unconfirmed`,
      );
    }
  }, [login, router, toLogin]);
  const expired = useDeadline(
    session ? Date.parse(session.accessTokenExpiresAt) : Infinity,
  );
  if (leaving)
    return (
      <AuthFrame title="Closing workspace">
        <p role="status">Returning to sign-in…</p>
      </AuthFrame>
    );
  if (!session || expired)
    return (
      <AuthQueries>
        <Restoring onSignedOut={toLogin} />
      </AuthQueries>
    );
  return (
    <AuthenticatedWorkspace
      key={session.sessionId}
      entry={entry}
      sessionId={session.sessionId}
      sessionAssurance={session.assurance}
      userId={session.userId}
      signOut={signOut}
    >
      {children}
    </AuthenticatedWorkspace>
  );
}

function AuthenticatedWorkspace(props: IdentityProps) {
  const [selection, setSelection] = useState<Selection>({});
  const [fromStaffSetup] = useState(() => {
    const session = browserSession.getSnapshot();
    return session !== null && completedStaffSetups.has(session);
  });
  function choose(next: Selection) {
    setSelection(next);
    browserSession.invalidateContext();
  }
  return (
    <AuthQueries protectedScope>
      <StepUpDialog />
      <ResolveWorkspace
        {...props}
        selection={selection}
        fromStaffSetup={fromStaffSetup}
        choose={choose}
        remember={setSelection}
      />
    </AuthQueries>
  );
}

function ResolveWorkspace({
  entry,
  userId,
  sessionId,
  sessionAssurance,
  signOut,
  children,
  selection,
  fromStaffSetup,
  choose,
  remember,
}: IdentityProps & {
  selection: Selection;
  fromStaffSetup: boolean;
  choose: (next: Selection) => void;
  remember: (next: Selection) => void;
}) {
  const path = usePathname().replace(/\/$/, "") || "/";
  const me = useQuery({
    queryKey: queryKey(selfScope, "me", sessionId),
    queryFn: ({ signal }) =>
      requestData("/me", profileSchema, { scope: selfScope, signal }),
    refetchInterval: 60_000,
  });
  const contexts = useQuery({
    queryKey: queryKey(selfScope, "access-contexts", sessionId),
    enabled:
      me.data?.id === userId && me.data.status === "ACTIVE" && !me.isError,
    queryFn: ({ signal }) =>
      requestData("/me/access-contexts", accessContextsSchema, {
        scope: selfScope,
        signal,
      }),
    refetchInterval: 60_000,
  });
  const now = Date.now();
  const decision = contexts.data
    ? resolveAccess(entry, contexts.data, selection, now)
    : null;
  // Remove options and unmount children at the exact expiry, even between polls.
  const deadlines = decision
    ? [
        ...decision.assignments.map((a) => Date.parse(a.validUntil)),
        ...decision.grants.map((g) => Date.parse(g.expiresAt)),
      ]
    : [];
  useDeadline(Math.min(...deadlines));
  const assuranceExpiresAt = me.data?.assuranceExpiresAt ?? null;
  const assuranceExpired = useDeadline(
    assuranceExpiresAt ? Date.parse(assuranceExpiresAt) : Infinity,
  );
  const grantId = decision?.grant?.grantId;
  const assignmentId = decision?.assignment?.assignmentId;
  const facilityId =
    decision?.kind === "allowed" && decision.scope.kind === "tenant"
      ? (decision.scope.facilityId ?? undefined)
      : undefined;
  useEffect(() => {
    // Pin even a sole automatically chosen context. A later expiry must ask
    // before switching to a different grant, assignment or facility.
    if (
      (grantId && !selection.grantId) ||
      (assignmentId && !selection.assignmentId) ||
      (facilityId && !selection.facilityId)
    )
      remember({ grantId, assignmentId, facilityId });
  }, [grantId, assignmentId, facilityId, selection, remember]);
  const branding = entry.surface === "hospital" ? entry.branding : undefined;
  const exit = (
    <div className={styles.actions}>
      <button
        className="button button-secondary"
        type="button"
        onClick={() => void signOut()}
      >
        Sign out
      </button>
    </div>
  );
  const error = me.error ?? contexts.error;
  if (error)
    return (
      <AuthFrame
        title={
          isApiError(error) && error.code === "AUTH.MFA_ENROLLMENT_REQUIRED"
            ? "Authenticator setup required"
            : "Workspace access unavailable"
        }
        branding={branding}
      >
        <p role="alert">{authErrorMessage(error)}</p>
        <div className={styles.actions}>
          <button
            className="button button-primary"
            type="button"
            onClick={() => {
              if (me.error) void me.refetch();
              else void contexts.refetch();
            }}
          >
            Check again
          </button>
        </div>
        {exit}
        <Support branding={branding} />
      </AuthFrame>
    );
  if (me.data && (me.data.id !== userId || me.data.status !== "ACTIVE"))
    return (
      <AuthFrame
        title="Access denied"
        branding={branding}
        description="An active staff account is required."
      >
        {exit}
        <Support branding={branding} />
      </AuthFrame>
    );
  if (!me.data || !decision || !contexts.data)
    return (
      <AuthFrame title="Opening workspace" branding={branding}>
        <p role="status">Checking your access…</p>
      </AuthFrame>
    );
  if (decision.kind === "denied") {
    const hospital = entry.surface === "hospital";
    const pending =
      hospital &&
      (fromStaffSetup ||
        (contexts.data.tenantAssignments.length === 0 &&
          contexts.data.authorityGrants.length === 0));
    return (
      <AuthFrame
        title={
          pending
            ? "Access pending administrator activation"
            : hospital
              ? "No access to this hospital"
              : "No access to the platform console"
        }
        branding={branding}
        eyebrow="Workspace access · 403"
        description={
          pending
            ? "Your sign-in is set up. A hospital administrator must activate your membership and assign access before you can open this workspace."
            : hospital
              ? "Your account has no current assignment for this hospital."
              : "Your account has no current platform or provincial authority grant."
        }
      >
        {exit}
        <Support branding={branding} />
      </AuthFrame>
    );
  }
  const controls: ContextSelectionControls = {
    selectGrant: (id) => {
      if (decision.grants.some((g) => g.grantId === id))
        choose({ grantId: id });
    },
    selectAssignment: (id) => {
      if (decision.assignments.some((a) => a.assignmentId === id))
        choose({ assignmentId: id });
    },
    selectFacility: (id) => {
      if (
        decision.assignment &&
        (decision.assignment.scopeType === "TENANT" ||
          decision.assignment.facilityIds.includes(id))
      )
        choose({
          assignmentId: decision.assignment.assignmentId,
          facilityId: id,
        });
    },
  };
  const choices = <WorkspaceChoices decision={decision} controls={controls} />;
  if (decision.kind !== "allowed")
    return (
      <AuthFrame
        title="Choose your workspace access"
        branding={branding}
        description="Select the access you want to use for this workspace."
      >
        {choices}
        {exit}
      </AuthFrame>
    );
  const { assignment, grant, scope, permissionCodes, grants, assignments } =
    decision;
  const access: ConsoleAccess = {
    ...controls,
    userId,
    scope,
    permissionCodes,
    assurance:
      sessionAssurance === "AAL2" &&
      me.data.assurance === "AAL2" &&
      assuranceExpiresAt &&
      !assuranceExpired
        ? "AAL2"
        : "AAL1",
    assuranceExpiresAt,
    grants,
    assignments,
    autoSelectFacility:
      scope.kind === "tenant" &&
      assignment?.scopeType === "TENANT" &&
      selection.facilityId === undefined,
    signOut,
    ...(assignment && { assignment }),
    ...(grant && { grant }),
    ...(entry.surface === "hospital" && { tenantSlug: entry.slug }),
  };
  const required =
    entry.surface === "hospital"
      ? allItems.find((item) => `/${item.id}` === path)?.permission
      : undefined;
  const outsideProvinceReview =
    grant?.level === "PROVINCE" &&
    path !== "/platform" &&
    path !== "/platform/profile" &&
    !/^\/platform\/applications(?:\/|$)/.test(path);
  if (
    (required &&
      !permits(required, (code) => permissionCodes.includes(code))) ||
    outsideProvinceReview
  )
    return (
      <AuthFrame
        title="Screen access denied"
        branding={branding}
        description="Your selected access does not include this screen."
        eyebrow="Workspace access · 403"
      >
        {choices}
        <Link
          href={entry.surface === "hospital" ? "/" : "/platform"}
          className={styles.link}
        >
          Return to workspace
        </Link>
        {exit}
      </AuthFrame>
    );
  return (
    <ConsoleAccessContext.Provider
      key={
        scope.kind === "tenant"
          ? `${assignment?.assignmentId}:${scope.facilityId ?? "all"}`
          : scope.grantId
      }
      value={access}
    >
      {children}
    </ConsoleAccessContext.Provider>
  );
}
