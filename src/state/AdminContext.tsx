import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { z } from "zod";
import { applyDemoMutation } from "../adapters/demoOperations";
import {
  commandResponse,
  finalizedDocument,
  uploadDocument,
} from "../adapters/http/commandResponses";
import { HospitalOperations } from "../adapters/http/HospitalOperations";
import { HttpAdminRepository } from "../adapters/http/HttpAdminRepository";
import { booking as bookingSchema } from "../adapters/http/hospitalSchemas";
import { mutationSpec } from "../adapters/http/mutationSpec";
import { validateMutation } from "../application/validateMutation";
import { ConsoleAccessContext } from "../components/auth/ConsoleAccess";
import { createSampleData, DEMO_TENANT_ID } from "../data/sample";
import {
  assignedRole,
  demoAllPermissions,
  permissionsByRole,
} from "../domain/accessPolicy";
import { createEmptyAdminData } from "../domain/adminData";
import {
  selectScopedData,
  selectTrackingFreshness,
} from "../domain/adminSelectors";
import { uploadFileSchema } from "../domain/commandSchemas";
import {
  authorizationScope,
  isVerifiedCredentialRotation,
  sameAuthorizationScope,
  type VerifiedCredentialRotation,
} from "../domain/sessionScope";
import {
  isApiError,
  type RequestScope,
  requestData,
} from "../lib/api/console-client";
import { Submission } from "../lib/api/submission";
import { browserSession } from "../lib/session/browser-session";
import { ApiError, resourcePaths, TenantApi } from "../services/tenantApi";
import type { AdminData, Mode, Role, Session, Toast, Tone } from "../types";

const EMPTY = createEmptyAdminData();
export interface AdminContextValue extends AdminData {
  mode: Mode;
  session: Session;
  now: number;
  loading: boolean;
  error: string | null;
  connection: "LIVE" | "STALE" | "UNAVAILABLE";
  updatedAt: number;
  permissions: string[];
  toasts: Toast[];
  pendingStepUp: { description: string } | null;
  stepUpError: string | null;
  stepUpLoading: boolean;
  can: (permission: string) => boolean;
  setRole: (role: Role) => void;
  setSession: (value: Partial<Session>) => void;
  setMode: (mode: Mode) => void;
  resetDemo: () => void;
  refresh: () => Promise<void>;
  governed: boolean;
  signOut: () => Promise<void>;
  mutate: (
    resource: string,
    id: string,
    action: string,
    payload?: Record<string, unknown>,
  ) => Promise<boolean>;
  notify: (message: string, tone?: Tone) => void;
  dismissToast: (id: string) => void;
  loadDetail: <T = unknown>(
    resource: keyof AdminData,
    id: string,
    schema: z.ZodType<T>,
    suffix?: string,
  ) => Promise<T | undefined>;
  upload: (
    file: File,
    payload: {
      subjectType: string;
      subjectId: string;
      documentType: string;
      expiresOn?: string;
    },
  ) => Promise<boolean>;
  downloadDocument: (
    id: string,
    onOpen?: (url: string, expiresAt: string) => void,
  ) => Promise<void>;
  requireStepUp: (
    callback: () => Promise<boolean> | Promise<void> | void,
  ) => Promise<boolean>;
  completeStepUp: (code: string) => Promise<boolean>;
  cancelStepUp: () => void;
}
const AdminContext = createContext<AdminContextValue | null>(null);
export function useAdmin() {
  const context = useContext(AdminContext);
  if (!context) throw new Error("AdminProvider is missing");
  return context;
}
const baseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "";
const defaultMode: Mode =
  process.env.NEXT_PUBLIC_DEMO_MODE === "true" ? "demo" : "live";
interface LiveAssignment {
  tenantId: string;
  tenantName: string;
  profileId: string;
  profileName: string;
  scopeType: string;
  facilityIds: string[];
  validUntil: string;
}
interface SendOptions {
  method?: "GET" | "POST" | "PATCH" | "PUT" | "DELETE";
  body?: unknown;
  version?: number;
  idempotencyKey?: string;
  signal?: AbortSignal;
}
const browserToken = "browser-session";
export function AdminProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const access = useContext(ConsoleAccessContext);
  const governed = access?.scope.kind === "tenant";
  const [mode, setModeState] = useState<Mode>(governed ? "live" : defaultMode);
  const [session, setSessionState] = useState<Session>(() => {
    if (governed && access?.scope.kind === "tenant") {
      return {
        tenantId: access.scope.tenantId,
        facilityId: access.scope.facilityId ?? "",
        role: assignedRole(access.assignment?.profileName ?? "") ?? "observer",
        token: browserToken,
        aal2: access.assurance === "AAL2",
      };
    }
    return {
      tenantId: defaultMode === "demo" ? DEMO_TENANT_ID : "",
      facilityId: defaultMode === "demo" ? "sample-facility-1" : "",
      role: "administrator",
      token: "",
      aal2: false,
    };
  });
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const [sample, setSample] = useState(() => createSampleData());
  const sampleRef = useRef(sample);
  const [live, setLive] = useState<AdminData>(EMPTY);
  const liveRef = useRef(live);
  liveRef.current = live;
  const updateSample = (update: (previous: AdminData) => AdminData) => {
    const next = update(sampleRef.current);
    sampleRef.current = next;
    setSample(next);
  };
  const liveLoadedRef = useRef(false);
  const busyMutations = useRef(new Set<string>());
  const commandSubmissions = useRef(new Map<string, Submission>());
  const lifetime = useRef(new AbortController());
  useEffect(() => {
    const controller = new AbortController();
    lifetime.current = controller;
    return () => controller.abort();
  }, []);
  const [livePermissions, setLivePermissions] = useState<string[]>([]);
  const [now, setNow] = useState(Date.now());
  const [updatedAt, setUpdatedAt] = useState(Date.now());
  const [loading, setLoading] = useState(false);
  const [degraded, setDegraded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pendingStepUp, setPendingStepUp] = useState<{
    description: string;
  } | null>(null);
  const [stepUpError, setStepUpError] = useState<string | null>(null);
  const [stepUpLoading, setStepUpLoading] = useState(false);
  const stepUpRef = useRef<{
    callback: () => Promise<boolean> | Promise<void> | void;
    resolve: (result: boolean) => void;
    challengeId?: string;
  } | null>(null);
  const epoch = useRef(0);
  const previousScopeRef = useRef(authorizationScope(session, mode));
  const verifiedRotationRef = useRef<VerifiedCredentialRotation | null>(null);
  const activeAbort = useRef<AbortController | null>(null);
  const permissions = useMemo(
    () =>
      governed
        ? [...(access?.permissionCodes ?? [])]
        : mode === "demo"
          ? session.role === "administrator"
            ? demoAllPermissions
            : (permissionsByRole[session.role] ?? [])
          : session.role === "observer"
            ? livePermissions.filter((p) => p.endsWith(".read"))
            : livePermissions,
    [access?.permissionCodes, governed, mode, session.role, livePermissions],
  );
  const can = useCallback(
    (permission: string) => permissions.includes(permission),
    [permissions],
  );
  const notify = useCallback((message: string, tone: Tone = "neutral") => {
    const id = crypto.randomUUID();
    setToasts((prev) => [...prev.slice(-3), { id, message, tone }]);
    window.setTimeout(
      () => setToasts((prev) => prev.filter((t) => t.id !== id)),
      6500,
    );
  }, []);
  const dismissToast = useCallback(
    (id: string) => setToasts((prev) => prev.filter((t) => t.id !== id)),
    [],
  );
  const governedScope =
    access?.scope.kind === "tenant" ? access.scope : undefined;
  const governedTenantId = governedScope?.tenantId ?? "";
  const governedScopeFacilityId = governedScope?.facilityId ?? null;
  const governedProfile = access?.assignment?.profileName ?? "";
  const governedAssurance = access?.assurance;
  useEffect(() => {
    if (!governedTenantId) return;
    setModeState("live");
    const next: Session = {
      tenantId: governedTenantId,
      facilityId: governedScopeFacilityId ?? "",
      role: assignedRole(governedProfile) ?? "observer",
      token: browserToken,
      aal2: governedAssurance === "AAL2",
    };
    if (
      sessionRef.current.tenantId === next.tenantId &&
      sessionRef.current.facilityId === next.facilityId &&
      sessionRef.current.role === next.role &&
      sessionRef.current.token === next.token &&
      sessionRef.current.aal2 === next.aal2
    )
      return;
    sessionRef.current = next;
    setSessionState(next);
  }, [
    governedAssurance,
    governedProfile,
    governedScopeFacilityId,
    governedTenantId,
  ]);
  const apiFor = useCallback(
    (s = sessionRef.current) => new TenantApi(baseUrl, s),
    [],
  );
  const governedRequest = useCallback(async function governedRequest<T>(
    path: string,
    schema: z.ZodType<T>,
    options: SendOptions = {},
  ): Promise<T> {
    const scope: RequestScope = {
      kind: "tenant",
      tenantId: sessionRef.current.tenantId,
      facilityId: sessionRef.current.facilityId || null,
    };
    return requestData(path, schema, {
      scope,
      ...options,
    });
  }, []);
  const request = useCallback(
    async function request<T>(
      path: string,
      schema: z.ZodType<T>,
      options: SendOptions = {},
    ): Promise<T> {
      if (governed) return governedRequest(path, schema, options);
      return schema.parse(await apiFor().request<unknown>(path, options));
    },
    [apiFor, governed, governedRequest],
  );
  const refreshGoverned = useCallback(async () => {
    if (access?.scope.kind !== "tenant") {
      setLive(EMPTY);
      setUnavailable(true);
      setError("An active hospital assignment is required.");
      setLoading(false);
      return;
    }
    const generation = epoch.current;
    activeAbort.current?.abort();
    const controller = new AbortController();
    activeAbort.current = controller;
    const signal = controller.signal;
    if (!liveLoadedRef.current) setLoading(true);
    setError(null);
    try {
      const scope: RequestScope = {
        kind: "tenant",
        tenantId: access.scope.tenantId,
        facilityId: access.scope.facilityId,
      };
      const operations = new HospitalOperations(
        scope,
        (path, schema, options) => requestData(path, schema, options),
      );
      const snapshot = await operations.snapshot(
        access.permissionCodes,
        signal,
        liveRef.current,
      );
      if (epoch.current !== generation || signal.aborted) return;
      setLive(snapshot.data);
      setLivePermissions([...access.permissionCodes]);
      liveLoadedRef.current = true;
      setUpdatedAt(Date.now());
      setDegraded(snapshot.failures.length > 0);
      setUnavailable(snapshot.unavailable);
      setError(
        snapshot.failures.length
          ? `Some operations could not be loaded. ${snapshot.failures.join(" ")}`
          : null,
      );
    } catch (e) {
      if (signal.aborted || epoch.current !== generation) return;
      setUnavailable(true);
      setError(e instanceof Error ? e.message : "Unable to load operations.");
    } finally {
      if (epoch.current === generation && !signal.aborted) setLoading(false);
    }
  }, [access]);
  const refresh = useCallback(async () => {
    if (governed) {
      await refreshGoverned();
      return;
    }
    if (modeRef.current === "demo") {
      setUpdatedAt(Date.now());
      setUnavailable(false);
      setError(null);
      return;
    }
    const s = sessionRef.current;
    const generation = epoch.current;
    if (!s.token) {
      setError(
        "Connect an authorized staff session in Settings to load live operations.",
      );
      setLoading(false);
      setUnavailable(true);
      return;
    }
    if (!s.tenantId || !s.facilityId) {
      setLive(EMPTY);
      setLivePermissions([]);
      setError(
        "Configure the organization and hospital IDs in Settings before loading hospital operations.",
      );
      setLoading(false);
      setUnavailable(true);
      return;
    }
    activeAbort.current?.abort();
    const controller = new AbortController();
    activeAbort.current = controller;
    const signal = controller.signal;
    if (!liveLoadedRef.current) setLoading(true);
    setError(null);
    const api = apiFor(s);
    try {
      const contexts = await api.request<{
        tenantAssignments: LiveAssignment[];
      }>("/api/v1/me/access-contexts", { signal });
      if (epoch.current !== generation || signal.aborted) return;
      const assignments = contexts.tenantAssignments.filter(
        (a) => new Date(a.validUntil).getTime() > Date.now(),
      );
      if (
        !assignments.some((assignment) => assignment.tenantId === s.tenantId)
      ) {
        setLive(EMPTY);
        setLivePermissions([]);
        setError(
          "This session has no active access assignment for the configured hospital organization.",
        );
        setUnavailable(true);
        return;
      }
      const scopedAssignments = assignments.filter(
        (a) => a.tenantId === s.tenantId,
      );
      const assignment = scopedAssignments.find(
        (a) => a.scopeType === "TENANT" || a.facilityIds.includes(s.facilityId),
      );
      if (!assignment) {
        setLive(EMPTY);
        setLivePermissions([]);
        setError(
          "This hospital is outside your assigned access. Check the hospital connection settings.",
        );
        setUnavailable(true);
        return;
      }
      const role = assignment
        ? assignedRole(assignment.profileName)
        : undefined;
      let granted = role ? permissionsByRole[role] : [];
      try {
        const catalog = await api.list<{ code: string }>(
          "/api/v1/access/permissions",
          signal,
        );
        granted = catalog.map((p) => p.code);
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 403)) throw e;
      }
      if (s.role === "observer")
        granted = granted.filter((p) => p.endsWith(".read"));
      if (epoch.current !== generation || signal.aborted) return;
      setLivePermissions(granted);
      const repository = new HttpAdminRepository(api, (key, queryFn) =>
        queryClient.fetchQuery({
          queryKey: ["tenant", s.tenantId, s.facilityId, s.token, key],
          queryFn,
          staleTime: 0,
          retry: false,
        }),
      );
      const {
        data: next,
        failures,
        unavailable: snapshotUnavailable,
      } = await repository.loadSnapshot(granted, liveRef.current, signal);
      if (epoch.current !== generation || signal.aborted) return;
      setLive(next);
      if (role && s.role !== "observer")
        setSessionState((previous) =>
          previous.role === role ? previous : { ...previous, role },
        );
      liveLoadedRef.current = true;
      if (!failures.length) setUpdatedAt(Date.now());
      setDegraded(!!failures.length);
      setUnavailable(snapshotUnavailable);
      setError(
        failures.length
          ? `Some operations could not be loaded. ${failures.join(" ")}`
          : null,
      );
    } catch (e) {
      if (signal.aborted || epoch.current !== generation) return;
      setUnavailable(true);
      setError(e instanceof Error ? e.message : "Unable to load operations.");
    } finally {
      if (epoch.current === generation && !signal.aborted) setLoading(false);
    }
  }, [apiFor, governed, queryClient, refreshGoverned]);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    // Ignore an obsolete effect if a newer session scope has already rendered.
    if (
      sessionRef.current.tenantId !== session.tenantId ||
      sessionRef.current.facilityId !== session.facilityId ||
      sessionRef.current.token !== session.token ||
      modeRef.current !== mode
    )
      return;
    const nextScope = authorizationScope(
      {
        ...sessionRef.current,
        tenantId: session.tenantId,
        facilityId: session.facilityId,
        token: session.token,
      },
      mode,
    );
    const verifiedRotation = isVerifiedCredentialRotation(
      verifiedRotationRef.current,
      previousScopeRef.current,
      nextScope,
      epoch.current,
    );
    previousScopeRef.current = nextScope;
    verifiedRotationRef.current = null;
    if (!verifiedRotation) {
      epoch.current++;
      if (stepUpRef.current) {
        stepUpRef.current.resolve(false);
        stepUpRef.current = null;
        setPendingStepUp(null);
        setStepUpError(null);
      }
      liveLoadedRef.current = false;
      setDegraded(false);
      liveRef.current = EMPTY;
      setLive(EMPTY);
      setLivePermissions([]);
    }
    void refresh();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 10000);
    return () => {
      window.clearInterval(timer);
      activeAbort.current?.abort();
    };
  }, [session.tenantId, session.facilityId, session.token, mode, refresh]);
  const updateSession = useCallback(
    (value: Partial<Session>) =>
      setSessionState((prev) => ({ ...prev, ...value })),
    [],
  );
  const setRole = useCallback(
    (role: Role) => {
      if (governed) {
        notify(
          "Live permissions come from your server-assigned staff profile.",
          "warning",
        );
        return;
      }
      if (modeRef.current === "live" && role !== "observer") {
        notify(
          "Live permissions come from your server-assigned staff profile.",
          "warning",
        );
        return;
      }
      updateSession({ role, aal2: false });
    },
    [governed, notify, updateSession],
  );
  const setMode = useCallback(
    (next: Mode) => {
      if (governed) return;
      epoch.current++;
      setModeState(next);
      setError(null);
      setUnavailable(next === "live");
      if (next === "live") {
        updateSession({ tenantId: "", facilityId: "", aal2: false });
      } else {
        updateSession({
          tenantId: DEMO_TENANT_ID,
          facilityId: "sample-facility-1",
          role: "administrator",
          token: "",
          aal2: false,
        });
      }
    },
    [governed, updateSession],
  );
  const resetDemo = useCallback(() => {
    const next = createSampleData();
    sampleRef.current = next;
    setSample(next);
    notify("Sample operations reset. No live data was changed.", "neutral");
  }, [notify]);
  const requireStepUp = useCallback(
    (
      callback: () => Promise<boolean> | Promise<void> | void,
    ): Promise<boolean> => {
      // The shared browser transport opens its own step-up dialog and retries
      // the original command with the same idempotency key and version.
      if (governed)
        return Promise.resolve(callback()).then((result) => result !== false);
      if (sessionRef.current.aal2)
        return Promise.resolve(callback()).then((result) => result !== false);
      if (stepUpRef.current) {
        notify("Complete the pending verification first.", "warning");
        return Promise.resolve(false);
      }
      return new Promise((resolve) => {
        stepUpRef.current = { callback, resolve };
        setPendingStepUp({
          description:
            "Verify your identity to authorize this protected action.",
        });
        setStepUpError(null);
        if (modeRef.current === "live") {
          setStepUpLoading(true);
          apiFor()
            .request<{ challengeId: string }>("/api/v1/auth/mfa-challenges", {
              method: "POST",
            })
            .then((result) => {
              if (stepUpRef.current)
                stepUpRef.current.challengeId = result.challengeId;
            })
            .catch((e) =>
              setStepUpError(
                e instanceof Error
                  ? e.message
                  : "Unable to start verification.",
              ),
            )
            .finally(() => setStepUpLoading(false));
        }
      });
    },
    [apiFor, governed, notify],
  );
  const completeStepUp = useCallback(
    async (code: string) => {
      const pending = stepUpRef.current;
      if (!pending) return false;
      const verificationEpoch = epoch.current;
      const verificationScope = authorizationScope(
        sessionRef.current,
        modeRef.current,
      );
      if (!/^\d{6}$/.test(code)) {
        setStepUpError("Enter the six-digit authenticator code.");
        return false;
      }
      setStepUpLoading(true);
      setStepUpError(null);
      try {
        let token = sessionRef.current.token;
        if (modeRef.current === "demo") {
          if (code !== "123456")
            throw new Error("Use 123456 for this labeled demo verification.");
        } else {
          if (!pending.challengeId)
            throw new Error(
              "The verification challenge is unavailable. Cancel and try the action again.",
            );
          const result = await apiFor().request<{
            assurance: string;
            accessToken: string;
          }>(
            `/api/v1/auth/mfa-challenges/${encodeURIComponent(pending.challengeId)}/verifications`,
            { method: "POST", body: { code } },
          );
          if (result.assurance !== "AAL2")
            throw new Error("The session was not verified at AAL2.");
          token = result.accessToken;
        }
        if (
          epoch.current !== verificationEpoch ||
          !sameAuthorizationScope(
            verificationScope,
            authorizationScope(sessionRef.current, modeRef.current),
          ) ||
          stepUpRef.current !== pending
        )
          return false;
        const elevated = { ...sessionRef.current, aal2: true, token };
        if (modeRef.current === "live" && token !== verificationScope.token) {
          verifiedRotationRef.current = {
            from: verificationScope,
            to: authorizationScope(elevated, modeRef.current),
            epoch: verificationEpoch,
          };
        }
        sessionRef.current = elevated;
        setSessionState(elevated);
        stepUpRef.current = null;
        setPendingStepUp(null);
        const result = await pending.callback();
        pending.resolve(result !== false);
        return result !== false;
      } catch (e) {
        setStepUpError(
          e instanceof Error ? e.message : "Verification failed. Try again.",
        );
        return false;
      } finally {
        setStepUpLoading(false);
      }
    },
    [apiFor],
  );
  const cancelStepUp = useCallback(() => {
    stepUpRef.current?.resolve(false);
    stepUpRef.current = null;
    setPendingStepUp(null);
    setStepUpError(null);
  }, []);
  const data = mode === "demo" ? sample : live;
  const visible = useMemo(
    () =>
      selectScopedData(data, mode, {
        tenantId: session.tenantId,
        facilityId: session.facilityId,
      }),
    [data, mode, session.facilityId, session.tenantId],
  );
  const mutate = async (
    resource: string,
    id: string,
    action: string,
    payload: Record<string, unknown> = {},
  ) => {
    let spec: ReturnType<typeof mutationSpec>;
    try {
      spec = mutationSpec(resource, id, action);
    } catch (e) {
      notify(e instanceof Error ? e.message : "Unsupported action.", "danger");
      return false;
    }
    if (!can(spec.permission)) {
      notify("You do not have permission to make this change.", "warning");
      return false;
    }
    const run = async (steppedUp = false): Promise<boolean> => {
      const current =
        modeRef.current === "demo" ? sampleRef.current : liveRef.current;
      const record = current[spec.key].find((item) => item.id === id);
      if (id && !record) {
        notify(
          "This record is no longer available. Refresh the page.",
          "warning",
        );
        return false;
      }
      const validationError = validateMutation(
        current,
        resource,
        id,
        action,
        payload,
        Date.now(),
      );
      if (validationError) {
        notify(validationError, "warning");
        return false;
      }
      if (modeRef.current === "demo") {
        const timestamp = new Date().toISOString();
        updateSample((previous) =>
          applyDemoMutation(previous, resource, id, action, payload, {
            timestamp,
            facilityId: sessionRef.current.facilityId,
            createId: () => crypto.randomUUID(),
          }),
        );
        setUpdatedAt(Date.now());
        notify(
          `Demo: ${action.replaceAll("-", " ")} recorded in sample operations.`,
          "success",
        );
        return true;
      }
      const mutationEpoch = epoch.current;
      const optimistic = resource === "offers";
      const before = current.offers;
      if (optimistic)
        setLive((prev) => ({
          ...prev,
          offers: prev.offers.map((o) =>
            o.id === id
              ? {
                  ...o,
                  status: action === "acceptance" ? "ACCEPTED" : "DECLINED",
                }
              : o,
          ),
        }));
      try {
        let body = payload;
        if (resource === "trips" && action === "cancellation") {
          const trip = current.trips.find((t) => t.id === id);
          if (!trip) return false;
          const booking = await request(
            `/api/v1/tenant/bookings/${encodeURIComponent(trip.bookingId)}`,
            bookingSchema,
          );
          body = { ...payload, expectedBookingVersion: booking.version };
        }
        if (epoch.current !== mutationEpoch) return false;
        const commandScope: RequestScope = {
          kind: "tenant",
          tenantId: sessionRef.current.tenantId,
          facilityId: sessionRef.current.facilityId || null,
        };
        const commandId = `${resource}:${id}:${action}`;
        let receipt = commandSubmissions.current.get(commandId);
        if (!receipt) {
          receipt = new Submission();
          commandSubmissions.current.set(commandId, receipt);
        }
        const key = receipt.key({
          scope: commandScope,
          path: spec.path,
          method: spec.method,
          body,
          ...(record && { version: record.version }),
        });
        await request(spec.path, commandResponse(resource, action), {
          method: spec.method,
          body,
          idempotencyKey: key,
          signal: lifetime.current.signal,
          ...(record && { version: record.version }),
        });
        receipt.complete(key);
        if (epoch.current !== mutationEpoch) return false;
        await refresh();
        if (lifetime.current.signal.aborted || epoch.current !== mutationEpoch)
          return false;
        notify("Change recorded by RESQ.", "success");
        return true;
      } catch (e) {
        if (lifetime.current.signal.aborted || epoch.current !== mutationEpoch)
          return false;
        if (optimistic) setLive((prev) => ({ ...prev, offers: before }));
        if ((e instanceof ApiError || isApiError(e)) && e.status === 409) {
          await refresh();
          if (
            lifetime.current.signal.aborted ||
            epoch.current !== mutationEpoch
          )
            return false;
          notify(
            resource === "offers"
              ? "This offer changed — refreshed"
              : "This record changed — refreshed. Your form input is preserved.",
            "warning",
          );
        } else if (
          !governed &&
          e instanceof ApiError &&
          (e.status === 403 || e.status === 401) &&
          /AAL2|ASSURANCE|STEP_UP/i.test(`${e.code} ${e.message}`)
        ) {
          sessionRef.current = { ...sessionRef.current, aal2: false };
          updateSession({ aal2: false });
          if (!steppedUp) return requireStepUp(() => run(true));
          notify(
            "Your verified session could not authorize this protected action. Try again.",
            "warning",
          );
        } else
          notify(
            e instanceof Error
              ? e.message
              : "Unable to save this change. Try again.",
            "danger",
          );
        return false;
      }
    };
    const mutationKey = `${resource}:${id}`;
    if (busyMutations.current.has(mutationKey)) {
      notify("This record already has an action in progress.", "warning");
      return false;
    }
    busyMutations.current.add(mutationKey);
    try {
      return await (spec.highRisk ? requireStepUp(() => run()) : run());
    } finally {
      busyMutations.current.delete(mutationKey);
    }
  };
  const loadDetail = useCallback(
    async <T = unknown>(
      resource: keyof AdminData,
      id: string,
      schema: z.ZodType<T>,
      suffix = "",
    ): Promise<T | undefined> => {
      if (modeRef.current === "demo") {
        const current = sampleRef.current;
        const records = current[resource];
        const record = records.find((r) => r.id === id);
        if (suffix === "timeline")
          return schema.safeParse({
            items: current.bookings.find((b) => b.id === id)?.timeline ?? [],
            nextCursor: null,
          }).data;
        if (suffix === "tracking")
          return schema.safeParse(
            current.trips.find((t) => t.id === id)?.tracking,
          ).data;
        return schema.safeParse(record).data;
      }
      const path = resourcePaths[resource];
      if (!path) {
        notify(
          "This resource is not supported by the connected backend.",
          "warning",
        );
        return undefined;
      }
      try {
        return await request(
          `/api/v1/tenant/${path}/${encodeURIComponent(id)}${suffix ? `/${suffix}` : ""}`,
          schema,
        );
      } catch (e) {
        notify(
          e instanceof Error ? e.message : "Unable to load details.",
          "danger",
        );
        return undefined;
      }
    },
    [notify, request],
  );
  const upload = async (
    file: File,
    payload: {
      subjectType: string;
      subjectId: string;
      documentType: string;
      expiresOn?: string;
    },
  ) => {
    if (!can("document.upload")) {
      notify("You do not have permission to upload documents.", "warning");
      return false;
    }
    if (!uploadFileSchema.pick({ size: true }).safeParse(file).success) {
      notify("Choose a non-empty document up to 15 MB.", "warning");
      return false;
    }
    if (!uploadFileSchema.pick({ type: true }).safeParse(file).success) {
      notify("Choose a PDF, JPEG or PNG document.", "warning");
      return false;
    }
    try {
      if (modeRef.current === "demo") {
        const timestamp = new Date().toISOString();
        updateSample((prev) => ({
          ...prev,
          documents: [
            ...prev.documents,
            {
              ...payload,
              id: crypto.randomUUID(),
              version: 1,
              createdAt: timestamp,
              updatedAt: timestamp,
              facilityId: sessionRef.current.facilityId,
              name: file.name,
              mimeType: file.type,
              sizeBytes: file.size,
              uploadStatus: "UPLOADED",
              reviewStatus: "NOT_SUBMITTED",
            },
          ],
        }));
        notify(
          "Demo: document added to sample uploads. No bytes were sent to RESQ.",
          "success",
        );
        return true;
      }
      const uploadEpoch = epoch.current;
      const uploadScope: RequestScope = {
        kind: "tenant",
        tenantId: sessionRef.current.tenantId,
        facilityId: sessionRef.current.facilityId || null,
      };
      const uploadSignal = governed
        ? AbortSignal.any([
            lifetime.current.signal,
            browserSession.contextSignal,
          ])
        : lifetime.current.signal;
      const checkUpload = () => {
        uploadSignal.throwIfAborted();
        if (
          epoch.current !== uploadEpoch ||
          sessionRef.current.tenantId !== uploadScope.tenantId ||
          (sessionRef.current.facilityId || null) !== uploadScope.facilityId
        )
          throw new Error(
            "Hospital access changed. Restart the upload in the selected workspace.",
          );
      };
      const bytes = await file.arrayBuffer();
      checkUpload();
      const hash = await crypto.subtle.digest("SHA-256", bytes);
      checkUpload();
      const sha256 = Array.from(new Uint8Array(hash), (n) =>
        n.toString(16).padStart(2, "0"),
      ).join("");
      const result = await request("/api/v1/tenant/uploads", uploadDocument, {
        method: "POST",
        signal: uploadSignal,
        body: {
          ...payload,
          sha256,
          sizeBytes: file.size,
          mimeType: file.type,
        },
      });
      checkUpload();
      if (Date.parse(result.upload.expiresAt) <= Date.now())
        throw new Error("The upload link expired. Start a new upload.");
      const sent = await fetch(result.upload.url, {
        method: "PUT",
        headers: result.upload.requiredHeaders,
        body: file,
        signal: uploadSignal,
        credentials: "omit",
        redirect: "error",
        referrerPolicy: "no-referrer",
      });
      checkUpload();
      if (!sent.ok)
        throw new Error("The file could not be stored. Retry the upload.");
      await request(
        `/api/v1/tenant/uploads/${encodeURIComponent(result.document.id)}/finalization`,
        finalizedDocument,
        {
          method: "POST",
          version: result.document.version,
          signal: uploadSignal,
        },
      );
      checkUpload();
      await refresh();
      notify(
        "Document uploaded. Malware scanning and review are pending.",
        "success",
      );
      return true;
    } catch (e) {
      notify(
        e instanceof Error ? e.message : "Upload failed. Try again.",
        "danger",
      );
      return false;
    }
  };
  const downloadDocument = async (
    id: string,
    onOpen?: (url: string, expiresAt: string) => void,
  ) => {
    if (!can("document.content.read")) {
      notify("You do not have permission to view document content.", "warning");
      return;
    }
    const run = async () => {
      if (modeRef.current === "demo") {
        notify(
          "Demo documents contain sample metadata only. There is no stored file.",
          "neutral",
        );
        return false;
      }
      const documentEpoch = epoch.current;
      const documentScope = authorizationScope(
        sessionRef.current,
        modeRef.current,
      );
      try {
        const result = await request(
          `/api/v1/tenant/documents/${encodeURIComponent(id)}/content-grant`,
          z.object({
            url: z.url(),
            expiresAt: z.iso.datetime({ offset: true }),
          }),
        );
        if (Date.parse(result.expiresAt) <= Date.now())
          throw new Error(
            "The document link expired. Open the document again.",
          );
        const target = new URL(result.url);
        if (
          !["https:", "http:"].includes(target.protocol) ||
          target.username ||
          target.password
        )
          throw new Error("The document link is invalid.");
        if (
          epoch.current !== documentEpoch ||
          !sameAuthorizationScope(
            documentScope,
            authorizationScope(sessionRef.current, modeRef.current),
          )
        )
          return false;
        if (onOpen) {
          onOpen(result.url, result.expiresAt);
          return true;
        }
        const link = document.createElement("a");
        link.href = result.url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        link.click();
        return true;
      } catch (e) {
        notify(
          e instanceof Error ? e.message : "Unable to open the document.",
          "danger",
        );
        return false;
      }
    };
    await requireStepUp(run);
  };
  const timedVisible = useMemo(
    () => selectTrackingFreshness(visible, now),
    [visible, now],
  );
  const connection: AdminContextValue["connection"] = unavailable
    ? "UNAVAILABLE"
    : degraded || now - updatedAt > 30000
      ? "STALE"
      : "LIVE";
  const value: AdminContextValue = {
    ...timedVisible,
    mode,
    session,
    governed,
    signOut:
      access?.signOut ??
      (async () => {
        updateSession({ token: "", aal2: false });
      }),
    now,
    loading,
    error,
    connection,
    updatedAt,
    permissions,
    toasts,
    pendingStepUp,
    stepUpError,
    stepUpLoading,
    can,
    setRole,
    setSession: updateSession,
    setMode,
    resetDemo,
    refresh,
    mutate,
    notify,
    dismissToast,
    loadDetail,
    upload,
    downloadDocument,
    requireStepUp,
    completeStepUp,
    cancelStepUp,
  };
  return (
    <AdminContext.Provider value={value}>{children}</AdminContext.Provider>
  );
}
