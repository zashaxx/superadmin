"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, ShieldCheck } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { z } from "zod";
import { selfScope } from "@/components/auth/auth-requests";
import { TotpForm } from "@/components/auth/TotpForm";
import { useDeadline } from "@/components/auth/useDeadline";
import { Button, Card, Chip, EmptyState, Field, Input } from "@/components/ui";
import { verifiedSessionSchema } from "@/lib/api/auth-contracts";
import {
  createIdempotencyKey,
  queryKey,
  requestData,
} from "@/lib/api/console-client";
import type { components } from "@/lib/api/generated";
import { formatDateTime } from "@/lib/format";
import { browserSession } from "@/lib/session/browser-session";

const enrollment = z.looseObject({
  factorId: z.uuid(),
  sharedSecret: z.string().min(1),
  provisioningUri: z.url({ protocol: /^otpauth$/, hostname: /^totp$/ }),
  expiresAt: z.iso.datetime({ offset: true }),
}) satisfies z.ZodType<components["schemas"]["TotpEnrollment"]>;
const notification = z.looseObject({
  id: z.uuid(),
  kind: z.enum(["SUPPORT_UPDATED", "CASH_RECORDED"]),
  resourceId: z.uuid(),
  resourceVersion: z.number().int().positive(),
  read: z.boolean(),
  createdAt: z.iso.datetime({ offset: true }),
});
const notifications = z.object({
  items: z.array(notification),
  nextCursor: z.string().nullable(),
});
const preferences = z.looseObject({
  bookingUpdates: z.boolean(),
  tripUpdates: z.boolean(),
  supportUpdates: z.boolean(),
  marketing: z.boolean(),
  version: z.number().int().nonnegative(),
});
type Enrollment = z.infer<typeof enrollment>;
type Preferences = z.infer<typeof preferences>;
type Notification = z.infer<typeof notification>;

function errorText(error: unknown) {
  return error instanceof Error
    ? error.message
    : error
      ? "The request failed."
      : null;
}

export function AuthenticatorEnrollment({ surface }: { surface: string }) {
  const [label, setLabel] = useState(`RESQ ${surface} console`);
  const [factor, setFactor] = useState<Enrollment | null>(null);
  const [done, setDone] = useState(false);
  const [copyStatus, setCopyStatus] = useState("");
  const [cleared, setCleared] = useState(false);
  const lifetime = useRef(new AbortController());
  const expired = useDeadline(factor ? Date.parse(factor.expiresAt) : Infinity);
  useEffect(() => {
    if (!expired) return;
    setFactor(null);
    setCopyStatus("");
    setCleared(true);
  }, [expired]);
  useEffect(() => {
    if (lifetime.current.signal.aborted)
      lifetime.current = new AbortController();
    const clear = () => {
      lifetime.current.abort();
      lifetime.current = new AbortController();
      setFactor(null);
      setCopyStatus("");
      setCleared(true);
    };
    const stop = browserSession.onInvalidation(clear);
    window.addEventListener("pagehide", clear);
    return () => {
      lifetime.current.abort();
      stop();
      window.removeEventListener("pagehide", clear);
    };
  }, []);
  const start = useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async () => {
      const signal = lifetime.current.signal;
      const data = await requestData("/me/mfa/totp-enrollments", enrollment, {
        scope: selfScope,
        method: "POST",
        body: { label: label.trim() },
        signal,
      });
      signal.throwIfAborted();
      if (Date.parse(data.expiresAt) <= Date.now())
        throw new Error("The enrollment expired. Start again.");
      setCopyStatus("");
      setCleared(false);
      setFactor(data);
      // Resolve without a value so the mutation cache never holds the secret.
    },
  });
  if (done)
    return (
      <p role="status" className="callout">
        Authenticator enrolled. This session now has AAL2 assurance.
      </p>
    );
  if (!factor || expired)
    return (
      <form
        className="stack gap-8"
        onSubmit={(event) => {
          event.preventDefault();
          if (label.trim().length >= 2) start.mutate();
        }}
      >
        <p className="caption muted">
          Enrolling a new authenticator requires a current AAL2 session. Your
          server issues a one-time secret; it is not stored by the console.
        </p>
        {(cleared || expired) && (
          <p role="status" className="callout">
            Enrollment expired or was cleared. Start a new enrollment to
            continue.
          </p>
        )}
        <Field label="Authenticator label">
          <Input
            value={label}
            minLength={2}
            maxLength={160}
            onChange={(event) => setLabel(event.target.value)}
            required
          />
        </Field>
        {start.isError && (
          <p role="alert" className="inline-error">
            {errorText(start.error)}
          </p>
        )}
        <Button type="submit" variant="secondary" disabled={start.isPending}>
          {start.isPending ? "Starting…" : "Start authenticator enrollment"}
        </Button>
      </form>
    );
  return (
    <div className="stack gap-8">
      <p>
        Add this key to your authenticator, then verify. The key is shown only
        here.
      </p>
      <dl className="details-grid">
        <div>
          <dt>Setup key</dt>
          <dd>
            <code className="secret">{factor.sharedSecret}</code>
          </dd>
        </div>
        <div>
          <dt>Setup URI</dt>
          <dd>
            <code className="secret">{factor.provisioningUri}</code>
          </dd>
        </div>
        <div>
          <dt>Expires</dt>
          <dd>{formatDateTime(factor.expiresAt)}</dd>
        </div>
      </dl>
      <div className="flex gap-8">
        <Button
          variant="secondary"
          compact
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(factor.sharedSecret);
              setCopyStatus("Setup key copied.");
            } catch {
              setCopyStatus("Select the key and copy it manually.");
            }
          }}
        >
          Copy setup key
        </Button>
        <span role="status" className="caption muted">
          {copyStatus}
        </span>
      </div>
      <TotpForm
        expiresAt={factor.expiresAt}
        actionLabel="Verify enrollment"
        expiredMessage="Enrollment expired. Start again."
        verify={(code) =>
          requestData(
            `/me/mfa/totp-enrollments/${factor.factorId}/verification`,
            verifiedSessionSchema,
            {
              scope: selfScope,
              method: "POST",
              body: { code },
            },
          )
        }
        onVerified={(tokens) => {
          const current = browserSession.getSnapshot();
          if (
            current?.sessionId !== tokens.sessionId ||
            current.userId !== tokens.userId
          )
            throw new Error(
              "The active account changed. Start a new enrollment.",
            );
          browserSession.accept(tokens);
          setFactor(null);
          setDone(true);
        }}
      />
      {start.isError && (
        <p role="alert" className="inline-error">
          {errorText(start.error)}
        </p>
      )}
    </div>
  );
}

export function NotificationPreferencesPanel() {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<Preferences | null>(null);
  const current = useQuery({
    queryKey: queryKey(selfScope, "notification-preferences"),
    queryFn: ({ signal }) =>
      requestData("/me/notification-preferences", preferences, {
        scope: selfScope,
        signal,
      }),
    retry: false,
  });
  const update = useMutation({
    mutationFn: (value: Preferences) =>
      requestData("/me/notification-preferences", preferences, {
        scope: selfScope,
        method: "PUT",
        version: value.version,
        idempotencyKey: createIdempotencyKey(),
        body: {
          bookingUpdates: value.bookingUpdates,
          tripUpdates: value.tripUpdates,
          supportUpdates: value.supportUpdates,
          marketing: value.marketing,
        },
      }),
    onSuccess: (value) => {
      queryClient.setQueryData(
        queryKey(selfScope, "notification-preferences"),
        value,
      );
      setDraft(null);
    },
  });
  if (current.isPending) return <p role="status">Loading preferences…</p>;
  if (current.isError)
    return (
      <p role="alert" className="inline-error">
        {errorText(current.error)}
      </p>
    );
  const value = draft ?? current.data;
  const dirty =
    draft !== null &&
    (draft.bookingUpdates !== current.data.bookingUpdates ||
      draft.tripUpdates !== current.data.tripUpdates ||
      draft.supportUpdates !== current.data.supportUpdates ||
      draft.marketing !== current.data.marketing);
  const toggle = (key: keyof Omit<Preferences, "version">) => {
    if (!value) return;
    setDraft({ ...value, [key]: !value[key] });
  };
  if (!value)
    return <p className="muted">Notification preferences are unavailable.</p>;
  return (
    <div className="stack gap-8">
      {(
        [
          [
            "bookingUpdates",
            "Booking updates",
            "Booking changes that affect the hospital's response.",
          ],
          [
            "tripUpdates",
            "Trip updates",
            "Trip assignment, progress, and completion notices.",
          ],
          [
            "supportUpdates",
            "Support updates",
            "Replies and status changes on your support cases.",
          ],
          [
            "marketing",
            "Product announcements",
            "Non-operational product news. Off by default.",
          ],
        ] as const
      ).map(([key, title, description]) => (
        <label className="checkbox-row" key={key}>
          <input
            type="checkbox"
            checked={value[key]}
            onChange={() => toggle(key)}
          />
          <span>
            <strong>{title}</strong>
            <span className="caption muted"> {description}</span>
          </span>
        </label>
      ))}
      <div className="flex gap-8">
        <Button
          variant="secondary"
          compact
          disabled={!dirty || update.isPending}
          onClick={() => {
            if (draft) update.mutate(draft);
          }}
        >
          {update.isPending ? "Saving…" : "Save preferences"}
        </Button>
        <Button
          variant="ghost"
          compact
          disabled={!draft || update.isPending}
          onClick={() => {
            setDraft(null);
            update.reset();
          }}
        >
          Reset
        </Button>
        <span className="caption muted">Version {value.version}</span>
      </div>
      {update.isError && (
        <p role="alert" className="inline-error">
          {errorText(update.error)}
        </p>
      )}
      {update.isSuccess && !dirty && <p role="status">Preferences saved.</p>}
    </div>
  );
}

function NotificationRow({
  entry,
  onRead,
  busy,
}: {
  entry: Notification;
  onRead: (id: string) => void;
  busy: boolean;
}) {
  return (
    <li className="spread">
      <span>
        <strong>{entry.kind.replaceAll("_", " ")}</strong> ·{" "}
        <code>{entry.resourceId.slice(0, 8)}</code> · version{" "}
        {entry.resourceVersion} · {formatDateTime(entry.createdAt)}
      </span>
      {entry.read ? (
        <Chip tone="neutral">Read</Chip>
      ) : (
        <Button
          variant="secondary"
          compact
          disabled={busy}
          onClick={() => onRead(entry.id)}
        >
          Mark read
        </Button>
      )}
    </li>
  );
}

export function NotificationsPanel() {
  const queryClient = useQueryClient();
  const [cursor, setCursor] = useState<string | undefined>();
  const list = useQuery({
    queryKey: queryKey(selfScope, "notifications", cursor ?? "first"),
    queryFn: ({ signal }) =>
      requestData("/me/notifications", notifications, {
        scope: selfScope,
        signal,
        query: { limit: "25", ...(cursor ? { cursor } : {}) },
      }),
    retry: false,
  });
  const markRead = useMutation({
    mutationFn: (id: string) =>
      requestData(
        `/me/notifications/${encodeURIComponent(id)}/read`,
        z.object({ id: z.uuid(), read: z.literal(true) }),
        { scope: selfScope, method: "PUT" },
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: queryKey(selfScope, "notifications"),
      });
    },
  });
  return (
    <Card className="stack gap-8">
      <div className="spread">
        <div>
          <h2 className="panel-title">Notifications</h2>
          <p className="caption muted">
            Operational notices raised by the server. This is not a live chat.
          </p>
        </div>
        <Bell size={20} aria-hidden />
      </div>
      {list.isPending ? (
        <p role="status">Loading notifications…</p>
      ) : list.isError ? (
        <p role="alert" className="inline-error">
          {errorText(list.error)}
        </p>
      ) : list.data?.items.length ? (
        <>
          <ul className="stack gap-8">
            {list.data.items.map((entry) => (
              <NotificationRow
                key={entry.id}
                entry={entry}
                busy={markRead.isPending}
                onRead={(id) => markRead.mutate(id)}
              />
            ))}
          </ul>
          {markRead.isError && (
            <p role="alert" className="inline-error">
              {errorText(markRead.error)}
            </p>
          )}
          {list.data.nextCursor ? (
            <Button
              variant="secondary"
              compact
              onClick={() => setCursor(list.data?.nextCursor ?? undefined)}
            >
              Load older notifications
            </Button>
          ) : null}
        </>
      ) : (
        <EmptyState
          icon={ShieldCheck}
          title="No notifications"
          description="Operational notices addressed to you will appear here."
        />
      )}
    </Card>
  );
}
