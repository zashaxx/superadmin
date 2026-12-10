"use client";

import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { Button, Field, Input, NativeSelect, Textarea } from "@/components/ui";
import { isApiError, queryKey, requestData } from "@/lib/api/console-client";
import type { components } from "@/lib/api/generated";
import { Submission } from "@/lib/api/submission";
import { formatDateTime } from "@/lib/format";
import { cursorPage } from "@/lib/navigation/list-state";
import { useUrlFilter } from "@/lib/navigation/use-url-filter";

const ticket = z.looseObject({
  id: z.uuid(),
  tripId: z.uuid().nullable(),
  category: z.enum(["SERVICE", "BILLING", "ACCOUNT", "OTHER"]),
  status: z.enum(["OPEN", "IN_PROGRESS", "RESOLVED"]),
  version: z.number().int().positive(),
  resolutionCode: z.string().nullable(),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
}) satisfies z.ZodType<components["schemas"]["SupportTicket"]>;
type Ticket = z.infer<typeof ticket>;
const detail = ticket;
const message = z.looseObject({
  id: z.uuid(),
  ticketId: z.uuid(),
  authorUserId: z.uuid(),
  message: z.string(),
  createdAt: z.iso.datetime({ offset: true }),
}) satisfies z.ZodType<components["schemas"]["SupportMessage"]>;
const page = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    items: z.array(item).max(100),
    nextCursor: z.string().nullable(),
  });
const reply = z.looseObject({
  id: z.uuid(),
  ticketId: z.uuid(),
  version: z.number().int().positive(),
}) satisfies z.ZodType<components["schemas"]["SupportReplyResult"]>;
const transitionReceipt = z.looseObject({
  id: z.uuid(),
  status: z.enum(["IN_PROGRESS", "RESOLVED"]),
  version: z.number().int().positive(),
}) satisfies z.ZodType<components["schemas"]["SupportTransitionResult"]>;

function errorMessage(error: unknown) {
  if (!error) return null;
  if (isApiError(error))
    return `${error.message}${error.requestId ? ` (request ${error.requestId})` : ""}`;
  return error instanceof Error ? error.message : "The request failed.";
}

export function SupportQueue({
  surface,
}: {
  surface: "platform" | "hospital";
}) {
  const access = useConsoleAccess();
  const queryClient = useQueryClient();
  const base =
    surface === "platform"
      ? "/authority/support/tickets"
      : "/tenant/support/tickets";
  const canRead =
    access.permissionCodes.includes("support.ticket.read") ||
    access.permissionCodes.includes("support.ticket.manage");
  const canManage = access.permissionCodes.includes("support.ticket.manage");
  const [filter, setFilter] = useUrlFilter("status");
  const [ticketPage, setTicketPage] = useState(0);
  const [messagePage, setMessagePage] = useState(0);
  const [selected, setSelected] = useState<Ticket | null>(null);
  const [text, setText] = useState("");
  const [resolution, setResolution] = useState("CUSTOMER_CONTACTED");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [replySubmission] = useState(() => new Submission());
  const [transitionSubmission] = useState(() => new Submission());

  const tickets = useInfiniteQuery({
    queryKey: queryKey(access.scope, "support-tickets", filter),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      requestData(base, page(ticket), {
        scope: access.scope,
        signal,
        query: {
          limit: "25",
          ...(filter ? { status: filter } : {}),
          ...(pageParam ? { cursor: pageParam } : {}),
        },
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: canRead,
    retry: false,
  });
  const ticketWindow = cursorPage(tickets.data?.pages ?? [], ticketPage);
  const rows = ticketWindow.rows;
  const messages = useInfiniteQuery({
    queryKey: queryKey(access.scope, "support-messages", selected?.id),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => {
      if (!selected) throw new Error("No ticket selected.");
      return requestData(
        `${base}/${encodeURIComponent(selected.id)}/messages`,
        page(message),
        {
          scope: access.scope,
          signal,
          query: { limit: "50", ...(pageParam ? { cursor: pageParam } : {}) },
        },
      );
    },
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: canRead && selected !== null,
    retry: false,
    refetchInterval: selected ? 15_000 : false,
  });
  const messageWindow = cursorPage(messages.data?.pages ?? [], messagePage);
  const messageRows = messageWindow.rows;

  async function nextTicketPage() {
    if (ticketWindow.pageIndex + 1 < (tickets.data?.pages.length ?? 0)) {
      setTicketPage(ticketWindow.pageIndex + 1);
    } else {
      const result = await tickets.fetchNextPage();
      if (!result.isError) setTicketPage(ticketWindow.pageIndex + 1);
    }
  }

  async function nextMessagePage() {
    if (messageWindow.pageIndex + 1 < (messages.data?.pages.length ?? 0)) {
      setMessagePage(messageWindow.pageIndex + 1);
    } else {
      const result = await messages.fetchNextPage();
      if (!result.isError) setMessagePage(messageWindow.pageIndex + 1);
    }
  }
  const currentDetail = useQuery({
    queryKey: queryKey(access.scope, "support-ticket", selected?.id),
    queryFn: ({ signal }) => {
      if (!selected) throw new Error("No ticket selected.");
      return requestData(`${base}/${encodeURIComponent(selected.id)}`, detail, {
        scope: access.scope,
        signal,
      });
    },
    enabled: canRead && selected !== null,
    retry: false,
  });
  const detailDenied = [
    tickets.error,
    currentDetail.error,
    messages.error,
  ].some(
    (value) => isApiError(value) && [401, 403, 423].includes(value.status),
  );

  async function send() {
    if (
      busy ||
      !canManage ||
      currentDetail.isError ||
      messages.isError ||
      !selected ||
      !text.trim() ||
      !currentDetail.data ||
      currentDetail.data.status === "RESOLVED"
    )
      return;
    setBusy(true);
    setError(null);
    try {
      const command = {
        path: `${base}/${encodeURIComponent(selected.id)}/messages`,
        scope: access.scope,
        method: "POST" as const,
        body: { message: text.trim() },
      };
      const key = replySubmission.key(command);
      await requestData(command.path, reply, {
        ...command,
        idempotencyKey: key,
      });
      replySubmission.complete(key);
      setText("");
      setNotice("Reply recorded.");
      await queryClient.invalidateQueries({
        queryKey: queryKey(access.scope, "support-messages", selected.id),
      });
      await queryClient.invalidateQueries({
        queryKey: queryKey(access.scope, "support-tickets"),
      });
      await currentDetail.refetch();
    } catch (value) {
      setError(value);
    } finally {
      setBusy(false);
    }
  }

  async function transition(action: "START" | "RESOLVE") {
    if (
      busy ||
      !canManage ||
      currentDetail.isError ||
      messages.isError ||
      !selected ||
      !currentDetail.data
    )
      return;
    setBusy(true);
    setError(null);
    try {
      const command = {
        path: `${base}/${encodeURIComponent(selected.id)}/transitions`,
        scope: access.scope,
        method: "POST" as const,
        version: currentDetail.data.version,
        body:
          action === "RESOLVE"
            ? { action, resolutionCode: resolution }
            : { action },
      };
      const key = transitionSubmission.key(command);
      const result = await requestData(command.path, transitionReceipt, {
        ...command,
        idempotencyKey: key,
      });
      transitionSubmission.complete(key);
      setNotice(`Ticket is now ${result.status.toLowerCase()}.`);
      setSelected(null);
      await queryClient.invalidateQueries({
        queryKey: queryKey(access.scope, "support-tickets"),
      });
    } catch (value) {
      setError(value);
    } finally {
      setBusy(false);
    }
  }

  if (!canRead)
    return (
      <div className="callout callout-warning">
        <div>
          <strong>Support access denied</strong>
          <p>
            Your selected access does not include the support ticket read
            permission.
          </p>
        </div>
      </div>
    );

  return (
    <div className="stack gap-16">
      <div className="toolbar">
        <Field label="Status filter">
          <NativeSelect
            value={filter}
            onChange={(event) => {
              setFilter(event.target.value);
              setTicketPage(0);
              setSelected(null);
            }}
          >
            <option value="">All tickets</option>
            <option value="OPEN">Open</option>
            <option value="IN_PROGRESS">In progress</option>
            <option value="RESOLVED">Resolved</option>
          </NativeSelect>
        </Field>
        <Button
          variant="secondary"
          onClick={() => void tickets.refetch()}
          disabled={tickets.isFetching}
        >
          Refresh
        </Button>
      </div>
      {notice && (
        <p role="status" className="callout">
          {notice}
        </p>
      )}
      {errorMessage(error) && (
        <p role="alert" className="inline-error">
          {errorMessage(error)}
        </p>
      )}
      {tickets.isPending ? (
        <p role="status">Loading tickets…</p>
      ) : tickets.isError ? (
        <p role="alert" className="inline-error">
          {errorMessage(tickets.error)}
        </p>
      ) : rows.length ? (
        <div className="console-record-table">
          <table className="data-table">
            <caption className="sr-only">Support tickets</caption>
            <thead>
              <tr>
                <th scope="col">Ticket</th>
                <th scope="col">Category</th>
                <th scope="col">Status</th>
                <th scope="col">Updated</th>
                <th scope="col">Version</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id}>
                  <td data-label="Ticket">
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        setSelected(row);
                        setMessagePage(0);
                        setError(null);
                        setText("");
                        setNotice("");
                      }}
                    >
                      {row.id.slice(0, 8)}
                    </button>
                    {row.tripId && (
                      <p className="caption muted">Trip {row.tripId}</p>
                    )}
                  </td>
                  <td data-label="Category">{row.category}</td>
                  <td data-label="Status">{row.status}</td>
                  <td data-label="Updated">{formatDateTime(row.updatedAt)}</td>
                  <td data-label="Version">{row.version}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="muted">No support tickets match this filter.</p>
      )}
      <nav className="form-actions" aria-label="Ticket pages">
        {ticketWindow.pageIndex > 0 && (
          <Button
            variant="secondary"
            onClick={() => setTicketPage(ticketWindow.pageIndex - 1)}
          >
            Previous tickets
          </Button>
        )}
        {(tickets.hasNextPage ||
          ticketWindow.pageIndex + 1 < (tickets.data?.pages.length ?? 0)) && (
          <Button
            variant="secondary"
            disabled={tickets.isFetchingNextPage}
            onClick={() => void nextTicketPage()}
          >
            {tickets.isFetchingNextPage ? "Loading…" : "Load more"}
          </Button>
        )}
      </nav>
      <p className="caption muted">
        Showing {rows.length} tickets on page {ticketWindow.pageIndex + 1}.
        Earlier pages remain available.
      </p>

      {selected && detailDenied && (
        <p className="inline-error" role="alert">
          Ticket access is unavailable for this session or scope. Protected
          detail and actions have been cleared.
        </p>
      )}
      {selected && !detailDenied && (
        <div className="card stack gap-8">
          <div className="spread">
            <h2 className="panel-title">Ticket {selected.id.slice(0, 8)}</h2>
            <Button
              variant="secondary"
              compact
              onClick={() => setSelected(null)}
            >
              Close ticket
            </Button>
          </div>
          <dl className="details-grid">
            <div>
              <dt>Status</dt>
              <dd>{currentDetail.data?.status ?? selected.status}</dd>
            </div>
            <div>
              <dt>Category</dt>
              <dd>{selected.category}</dd>
            </div>
            <div>
              <dt>Version</dt>
              <dd>{currentDetail.data?.version ?? selected.version}</dd>
            </div>
            <div>
              <dt>Resolution</dt>
              <dd>
                {currentDetail.data?.resolutionCode ??
                  selected.resolutionCode ??
                  "Not resolved"}
              </dd>
            </div>
          </dl>
          {currentDetail.isPending && (
            <p role="status">Loading current ticket state…</p>
          )}
          {currentDetail.isError && (
            <p className="inline-error" role="alert">
              {errorMessage(currentDetail.error)}{" "}
              <Button
                compact
                variant="secondary"
                onClick={() => void currentDetail.refetch()}
              >
                Retry ticket detail
              </Button>
            </p>
          )}
          <p className="caption muted">
            Personal information and attachments are redacted by default. The
            server enforces the selected grant's PII and document flags. Opening
            a ticket and reading messages requires AAL2; the console prompts for
            step-up and retries once.
          </p>
          <h3>Messages</h3>
          {messages.isPending ? (
            <p role="status">Loading messages…</p>
          ) : messages.isError ? (
            <p role="alert" className="inline-error">
              {errorMessage(messages.error)}
            </p>
          ) : messageRows.length ? (
            <ol className="stack gap-8">
              {messageRows.map((entry) => (
                <li key={entry.id}>
                  <p>{entry.message}</p>
                  <p className="caption muted">
                    Author <code>{entry.authorUserId}</code> ·{" "}
                    {formatDateTime(entry.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          ) : (
            <p className="muted">No messages on this ticket.</p>
          )}
          <nav className="form-actions" aria-label="Message pages">
            {messageWindow.pageIndex > 0 && (
              <Button
                compact
                variant="secondary"
                onClick={() => setMessagePage(messageWindow.pageIndex - 1)}
              >
                Previous messages
              </Button>
            )}
            {(messages.hasNextPage ||
              messageWindow.pageIndex + 1 <
                (messages.data?.pages.length ?? 0)) && (
              <Button
                compact
                variant="secondary"
                disabled={messages.isFetchingNextPage}
                onClick={() => void nextMessagePage()}
              >
                {messages.isFetchingNextPage
                  ? "Loading…"
                  : "Load more messages"}
              </Button>
            )}
          </nav>
          {canManage &&
            !currentDetail.isError &&
            !messages.isError &&
            currentDetail.data &&
            currentDetail.data.status !== "RESOLVED" && (
              <form
                className="stack gap-8"
                onSubmit={(event) => {
                  event.preventDefault();
                  void send();
                }}
              >
                <Field label="Reply">
                  <Textarea
                    value={text}
                    maxLength={4000}
                    onChange={(event) => setText(event.target.value)}
                    required
                  />
                </Field>
                <div className="form-actions">
                  <Button type="submit" disabled={busy || !text.trim()}>
                    {busy ? "Sending…" : "Send reply"}
                  </Button>
                </div>
              </form>
            )}
          {canManage &&
            !currentDetail.isError &&
            !messages.isError &&
            currentDetail.data &&
            currentDetail.data.status !== "RESOLVED" && (
              <div className="stack gap-8">
                <h3>Transition</h3>
                {currentDetail.data.status === "OPEN" && (
                  <Button
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void transition("START")}
                  >
                    Start working
                  </Button>
                )}
                <Field label="Resolution code">
                  <Input
                    value={resolution}
                    pattern="[A-Z][A-Z0-9_]{2,63}"
                    onChange={(event) => setResolution(event.target.value)}
                  />
                </Field>
                <Button
                  variant="secondary"
                  disabled={busy || !/^[A-Z][A-Z0-9_]{2,63}$/.test(resolution)}
                  onClick={() => void transition("RESOLVE")}
                >
                  Resolve ticket
                </Button>
              </div>
            )}
        </div>
      )}
    </div>
  );
}
