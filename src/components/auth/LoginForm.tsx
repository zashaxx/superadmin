"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Input } from "@/components/ui/input";
import { browserSession } from "@/lib/session/browser-session";
import { AuthFrame, Support } from "./AuthFrame";
import { AuthQueries } from "./AuthQueries";
import type { ConsoleEntry } from "./access-policy";
import { type SurfaceName, safeReturnTo } from "./auth-navigation";
import {
  authErrorMessage,
  type Challenge,
  publicScope,
  startPasswordSession,
  verifyChallenge,
} from "./auth-requests";
import * as styles from "./auth-styles";
import { TotpForm } from "./TotpForm";

function PasswordForm({
  surface,
  onChallenge,
}: {
  surface: SurfaceName;
  onChallenge: (challenge: Challenge) => void;
}) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);
  const mutation = useMutation({
    mutationFn: ({
      identifier,
      password,
    }: {
      identifier: string;
      password: string;
    }) => startPasswordSession(identifier, password, surface),
  });
  return (
    <form
      method="post"
      className={styles.form}
      onSubmit={(event) => {
        event.preventDefault();
        if (mutation.isPending) return;
        const fields = new FormData(event.currentTarget);
        mutation.mutate(
          {
            identifier: String(fields.get("identifier")),
            password: String(fields.get("password")),
          },
          { onSuccess: onChallenge },
        );
      }}
    >
      <div>
        <noscript>Enable JavaScript to use staff sign-in.</noscript>
        <label htmlFor="staff-identifier">Staff identifier</label>
        <Input
          id="staff-identifier"
          name="identifier"
          disabled={!ready}
          autoComplete="username"
          autoCapitalize="none"
          spellCheck={false}
          required
          minLength={3}
          maxLength={320}
        />
      </div>
      <div>
        <label htmlFor="staff-password">Password</label>
        <Input
          id="staff-password"
          name="password"
          disabled={!ready}
          type="password"
          autoComplete="current-password"
          required
          minLength={12}
          maxLength={1024}
        />
      </div>
      {mutation.isError && (
        <p role="alert" className={styles.error}>
          {authErrorMessage(mutation.error)}
        </p>
      )}
      <div className={styles.actions}>
        <button
          className="button button-primary"
          type="submit"
          disabled={!ready || mutation.isPending}
        >
          {mutation.isPending ? "Checking credentials…" : "Continue"}
        </button>
      </div>
    </form>
  );
}

export function LoginForm({ entry }: { entry: ConsoleEntry }) {
  const router = useRouter();
  const [challenge, setChallenge] = useState<Challenge | null>(null);
  const [unconfirmed, setUnconfirmed] = useState(false);
  useEffect(() => {
    setUnconfirmed(
      new URLSearchParams(window.location.search).get("logout") ===
        "unconfirmed",
    );
  }, []);
  const hospital = entry.surface === "hospital";
  const branding = hospital ? entry.branding : undefined;
  return (
    <AuthFrame
      branding={branding}
      eyebrow={challenge ? "Sign in · Step 2 of 2" : "Sign in · Step 1 of 2"}
      title={
        challenge
          ? "Verify your sign-in"
          : hospital
            ? "Hospital staff access"
            : "Platform console"
      }
      description={
        challenge
          ? "Confirm this sign-in with your registered authenticator."
          : branding?.loginMessage ||
            (hospital
              ? "Use your assigned staff identifier and password to access this hospital."
              : "Sign in with your operator credentials to access your authority grants.")
      }
    >
      {unconfirmed && (
        <p role="alert" className={styles.notice}>
          You’re signed out of this tab. The service could not confirm session
          revocation. Contact your administrator if this is a shared device.
        </p>
      )}
      <AuthQueries>
        {challenge ? (
          <>
            <TotpForm
              expiresAt={challenge.expiresAt}
              verify={(code) =>
                verifyChallenge(challenge.challengeId, code, publicScope)
              }
              actionLabel="Verify and sign in"
              expiredMessage="This sign-in challenge has expired. Start again with your password."
              onVerified={(tokens) => {
                browserSession.accept(tokens);
                const target = safeReturnTo(
                  entry.surface,
                  new URLSearchParams(window.location.search).get("returnTo"),
                );
                router.replace(target);
              }}
            />
            <div className={styles.actions}>
              <button
                type="button"
                className="button button-secondary"
                onClick={() => setChallenge(null)}
              >
                Start again
              </button>
            </div>
          </>
        ) : (
          <PasswordForm surface={entry.surface} onChallenge={setChallenge} />
        )}
      </AuthQueries>
      <Support branding={branding} />
    </AuthFrame>
  );
}
