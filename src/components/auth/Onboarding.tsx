"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { z } from "zod";
import { Input } from "@/components/ui/input";
import {
  sessionTokensSchema,
  staffConsumeBody,
  staffEnrollmentSchema,
  verificationBody,
  verifiedSessionSchema,
} from "@/lib/api/auth-contracts";
import { isApiError, requestData } from "@/lib/api/console-client";
import type { components } from "@/lib/api/generated";
import type { TenantBranding } from "@/lib/host/public-branding";
import { browserSession } from "@/lib/session/browser-session";
import { AuthFrame, Support } from "./AuthFrame";
import { AuthQueries } from "./AuthQueries";
import {
  authErrorMessage,
  completedStaffSetups,
  deviceLabel,
  publicScope,
  selfScope,
} from "./auth-requests";
import * as styles from "./auth-styles";
import { TotpForm } from "./TotpForm";
import { useDeadline } from "./useDeadline";

type Schemas = components["schemas"];
type Enrollment = z.infer<typeof staffEnrollmentSchema>;
type Setup = Pick<Enrollment, "factorId" | "sessionId" | "enrollmentExpiresAt">;
type Secret = Pick<Enrollment, "sharedSecret" | "provisioningUri">;

function takeInvitation() {
  const url = new URL(window.location.href);
  const tokens = url.searchParams.getAll("token");
  if (url.search || url.hash)
    window.history.replaceState(null, "", url.pathname);
  const token = tokens.length === 1 ? tokens[0] : undefined;
  return token && staffConsumeBody.shape.token.safeParse(token).success
    ? token
    : null;
}

export function DiscardInvitation() {
  useLayoutEffect(() => {
    takeInvitation();
  }, []);
  return null;
}

function CredentialForm({
  token,
  onConsumed,
}: {
  token: string;
  onConsumed: (data: Enrollment) => void;
}) {
  const [incomplete, setIncomplete] = useState(false);
  const mutation = useMutation({
    mutationFn: (password: string) => {
      const body = staffConsumeBody.parse({
        token,
        password,
        deviceLabel: deviceLabel("hospital"),
        clientType: "BROWSER",
      } satisfies Schemas["StaffCredentialConsumeDto"]);
      return requestData(
        "/auth/staff-credentials/consume",
        staffEnrollmentSchema,
        { scope: publicScope, method: "POST", body },
      );
    },
  });
  const used =
    isApiError(mutation.error) &&
    mutation.error.code === "IDENTITY.CREDENTIAL_TOKEN_INVALID";
  const uncertain =
    isApiError(mutation.error) &&
    (mutation.error.code === "CLIENT.NETWORK" ||
      mutation.error.code === "CLIENT.INVALID_RESPONSE" ||
      mutation.error.status >= 500);
  if (incomplete || uncertain)
    return (
      <p className={styles.notice} role="alert">
        {uncertain && authErrorMessage(mutation.error)} We could not confirm
        your one-time setup. Contact your administrator for help with a
        replacement link.
      </p>
    );
  if (used)
    return (
      <p className={styles.notice} role="alert">
        {authErrorMessage(mutation.error)}
      </p>
    );
  return (
    <form
      method="post"
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (mutation.isPending) return;
        const password = String(
          new FormData(event.currentTarget).get("password"),
        );
        mutation.mutate(password, {
          onSuccess: (enrollment) => {
            try {
              onConsumed(enrollment);
            } catch {
              mutation.reset();
              setIncomplete(true);
            }
          },
        });
      }}
    >
      <div>
        <label htmlFor="setup-password">New password</label>
        <Input
          type="password"
          name="password"
          id="setup-password"
          autoComplete="new-password"
          minLength={12}
          maxLength={1024}
          required
          aria-describedby="password-hint"
        />
      </div>
      <p id="password-hint">
        Use at least 12 characters. This password will be used with your
        authenticator when you sign in.
      </p>
      {mutation.isError && (
        <p role="alert" className={styles.error}>
          {authErrorMessage(mutation.error)}
        </p>
      )}
      <div className={styles.actions}>
        <button
          className="button button-primary"
          type="submit"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Setting up…" : "Set password and continue"}
        </button>
      </div>
    </form>
  );
}

function EnrollmentSecret({
  secret,
  onHide,
}: {
  secret: Secret;
  onHide: () => void;
}) {
  const [feedback, setFeedback] = useState("");
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setFeedback("Copied to clipboard.");
    } catch {
      setFeedback("Select the value and copy it manually.");
    }
  }
  return (
    <div className={styles.form}>
      <p>
        In your authenticator app, add a time-based account using this setup
        key. The key and setup URI are shown only here.
      </p>
      <dl className={styles.details}>
        <div>
          <dt>Setup key</dt>
          <dd>
            <code className={styles.secret}>{secret.sharedSecret}</code>
          </dd>
        </div>
        <div>
          <dt>Setup URI</dt>
          <dd>
            <code className={styles.secret}>{secret.provisioningUri}</code>
          </dd>
        </div>
      </dl>
      <div className={styles.actions}>
        <button
          className="button button-secondary"
          type="button"
          onClick={() => void copy(secret.sharedSecret)}
        >
          Copy key
        </button>
        <button
          className="button button-secondary"
          type="button"
          onClick={() => void copy(secret.provisioningUri)}
        >
          Copy URI
        </button>
        <button
          className="button button-secondary"
          type="button"
          onClick={onHide}
        >
          Hide setup details
        </button>
      </div>
      <span role="status">{feedback}</span>
    </div>
  );
}

function StaffSetup({ branding }: { branding: TenantBranding }) {
  const router = useRouter();
  const processed = useRef(false);
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [setup, setSetup] = useState<Setup | null>(null);
  const [secret, setSecret] = useState<Secret | null>(null);
  const session = useSyncExternalStore(
    browserSession.subscribe,
    browserSession.getSnapshot,
    () => null,
  );
  const expired = useDeadline(
    setup ? Date.parse(setup.enrollmentExpiresAt) : Infinity,
  );
  const inactive =
    setup !== null && (expired || setup.sessionId !== session?.sessionId);

  useLayoutEffect(() => {
    if (processed.current) return;
    processed.current = true;
    setToken(takeInvitation());
  }, []);
  useEffect(() => {
    const clear = () => {
      setToken(null);
      setSecret(null);
    };
    window.addEventListener("pagehide", clear);
    return () => window.removeEventListener("pagehide", clear);
  }, []);
  useEffect(() => {
    if (inactive) setSecret(null);
  }, [inactive]);

  const accepted = (data: Enrollment) => {
    browserSession.accept(sessionTokensSchema.parse(data));
    setToken(null);
    setSetup({
      factorId: data.factorId,
      sessionId: data.sessionId,
      enrollmentExpiresAt: data.enrollmentExpiresAt,
    });
    setSecret({
      sharedSecret: data.sharedSecret,
      provisioningUri: data.provisioningUri,
    });
  };
  return (
    <AuthFrame
      title={setup ? "Set up your authenticator" : "Set up staff access"}
      eyebrow="Staff invitation"
      branding={branding}
    >
      {setup ? (
        inactive ? (
          <p className={styles.notice} role="alert">
            This setup session has ended. Ask your administrator for a new setup
            link.
          </p>
        ) : (
          <>
            {secret && (
              <EnrollmentSecret
                secret={secret}
                onHide={() => setSecret(null)}
              />
            )}
            <TotpForm
              expiresAt={setup.enrollmentExpiresAt}
              actionLabel="Verify and continue"
              expiredMessage="Setup has expired. Ask your administrator for a new link."
              verify={(code) =>
                requestData(
                  `/me/staff-credentials/totp-enrollments/${setup.factorId}/verification`,
                  verifiedSessionSchema,
                  {
                    method: "POST",
                    scope: selfScope,
                    body: verificationBody.parse({ code }),
                  },
                )
              }
              onVerified={(tokens) => {
                const current = browserSession.getSnapshot();
                if (
                  tokens.sessionId !== setup.sessionId ||
                  current?.sessionId !== setup.sessionId ||
                  current.userId !== tokens.userId
                )
                  return;
                setSecret(null);
                browserSession.accept(tokens);
                const enrolled = browserSession.getSnapshot();
                if (enrolled) completedStaffSetups.add(enrolled);
                router.replace("/");
              }}
            />
          </>
        )
      ) : token === undefined ? (
        <p role="status">Checking the setup link…</p>
      ) : token ? (
        <CredentialForm token={token} onConsumed={accepted} />
      ) : (
        <p className={styles.notice} role="alert">
          A one-time invitation is required. Open the link sent by your
          administrator, or request a new one.
        </p>
      )}
      <Support branding={branding} />
    </AuthFrame>
  );
}

export function Onboarding({ branding }: { branding: TenantBranding }) {
  return (
    <AuthQueries>
      <StaffSetup branding={branding} />
    </AuthQueries>
  );
}
