"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { challengeSchema } from "@/lib/api/auth-contracts";
import { queryKey, requestData } from "@/lib/api/console-client";
import { browserSession } from "@/lib/session/browser-session";
import { authErrorMessage, selfScope, verifyChallenge } from "./auth-requests";
import * as styles from "./auth-styles";
import { TotpForm } from "./TotpForm";

export function StepUpDialog() {
  const cache = useQueryClient();
  const [open, setOpen] = useState(false);
  const waiter = useRef<((ok: boolean) => void) | null>(null);
  const origin = useRef<HTMLElement | null>(null);
  const challenge = useMutation({
    mutationFn: () =>
      requestData("/auth/mfa-challenges", challengeSchema, {
        method: "POST",
        scope: selfScope,
      }),
  });
  const { mutate: start, reset } = challenge;
  const close = useCallback(
    (ok: boolean) => {
      waiter.current?.(ok);
      waiter.current = null;
      setOpen(false);
      reset();
    },
    [reset],
  );

  useEffect(() => {
    const off = browserSession.onStepUp(
      () =>
        new Promise<boolean>((resolve) => {
          waiter.current = resolve;
          origin.current =
            document.activeElement instanceof HTMLElement
              ? document.activeElement
              : null;
          setOpen(true);
          start();
        }),
    );
    return () => {
      off();
      waiter.current?.(false);
      waiter.current = null;
    };
  }, [start]);

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close(false);
      }}
    >
      <DialogContent
        className="modal"
        showCloseButton={false}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          origin.current?.focus();
        }}
      >
        <DialogTitle>Verify protected action</DialogTitle>
        <DialogDescription>
          A recent authenticator code is required to continue with this action.
        </DialogDescription>
        {challenge.isPending && <p role="status">Starting verification…</p>}
        {challenge.isError && (
          <p role="alert" className={styles.error}>
            {authErrorMessage(challenge.error)}
          </p>
        )}
        {challenge.data && (
          <TotpForm
            expiresAt={challenge.data.expiresAt}
            actionLabel="Verify and continue"
            expiredMessage="This challenge has expired. Cancel and start the action again."
            verify={(code) =>
              verifyChallenge(challenge.data.challengeId, code, selfScope)
            }
            onVerified={(tokens) => {
              const session = browserSession.getSnapshot();
              if (
                !waiter.current ||
                session?.sessionId !== tokens.sessionId ||
                session.userId !== tokens.userId
              ) {
                close(false);
                return;
              }
              browserSession.accept(tokens);
              close(true); // The caller in the request core owns the single command retry.
              void cache.invalidateQueries(
                { queryKey: queryKey(selfScope, "me") },
                { cancelRefetch: false },
              );
            }}
          />
        )}
        <div className={styles.actions}>
          <button
            className="button button-secondary"
            type="button"
            onClick={() => close(false)}
          >
            Cancel
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
