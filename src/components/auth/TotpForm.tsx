"use client";

import { useMutation } from "@tanstack/react-query";
import { useEffect, useId, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";
import { authErrorMessage, type VerifiedSession } from "./auth-requests";
import * as styles from "./auth-styles";
import { useDeadline } from "./useDeadline";

export function TotpForm({
  expiresAt,
  verify,
  onVerified,
  actionLabel,
  expiredMessage,
}: {
  expiresAt: string;
  verify: (code: string) => Promise<VerifiedSession>;
  onVerified: (tokens: VerifiedSession) => void;
  actionLabel: string;
  expiredMessage: string;
}) {
  const id = useId();
  const codeInput = useRef<HTMLInputElement>(null);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const mutation = useMutation({ mutationFn: verify });
  const expired = useDeadline(Date.parse(expiresAt));
  useEffect(() => {
    codeInput.current?.focus();
  }, []);
  if (expired)
    return (
      <p role="alert" className={styles.notice}>
        {expiredMessage}
      </p>
    );
  return (
    <form
      className={styles.form}
      method="post"
      onSubmit={(event) => {
        event.preventDefault();
        const input = codeInput.current;
        if (!input || mutation.isPending) return;
        const code = input.value;
        input.value = "";
        setAcceptError(null);
        mutation.mutate(code, {
          onSuccess: (tokens) => {
            mutation.reset();
            try {
              onVerified(tokens);
            } catch (error) {
              setAcceptError(authErrorMessage(error));
            }
          },
        });
      }}
    >
      <div>
        <label htmlFor={id}>Authenticator code</label>
        <Input
          id={id}
          ref={codeInput}
          name="code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          required
          pattern="[0-9]{6}"
          minLength={6}
          maxLength={6}
          aria-describedby={`${id}-hint`}
        />
      </div>
      <p id={`${id}-hint`}>
        Enter the six-digit code from your authenticator app. Verify before{" "}
        <time dateTime={expiresAt}>{formatDateTime(expiresAt)}</time>.
      </p>
      {(mutation.isError || acceptError) && (
        <p role="alert" className={styles.error}>
          {acceptError ?? authErrorMessage(mutation.error)}
        </p>
      )}
      <div className={styles.actions}>
        <button
          className="button button-primary"
          type="submit"
          disabled={mutation.isPending}
        >
          {mutation.isPending ? "Verifying…" : actionLabel}
        </button>
      </div>
    </form>
  );
}
