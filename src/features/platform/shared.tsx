"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useState } from "react";
import { z } from "zod";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import {
  type RecordColumn,
  RecordTable,
} from "@/components/console/RecordTable";
import { RequestProblem } from "@/components/console/RequestProblem";
import { Button, Card, EmptyState, Modal, Skeleton } from "@/components/ui";
import { isApiError, queryKey, requestData } from "@/lib/api/console-client";
import { cursorPage } from "@/lib/navigation/list-state";
import type { Permission } from "@/lib/permissions/catalog.generated";
import styles from "./Panel.module.css";
import { platformQueryPolicy } from "./query-policy";

const { panel, heading } = styles;

export const uuid = z.uuid();
export const at = z.iso.datetime({ offset: true });

export function ConfirmAction({
  label,
  resource,
  consequence,
  reason,
  disabled,
  danger = true,
  onConfirm,
}: {
  label: string;
  resource: string;
  consequence: string;
  reason: string;
  disabled?: boolean;
  danger?: boolean;
  onConfirm: () => void | Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={danger ? "danger" : "secondary"}
        disabled={disabled}
        onClick={() => setOpen(true)}
      >
        {label}
      </Button>
      {open && (
        <Modal
          title={`${label}: ${resource}`}
          onClose={() => setOpen(false)}
          focusTitle
        >
          <div className="modal-body stack gap-16">
            <p>{consequence}</p>
            <p>
              <strong>Resource:</strong> {resource}
            </p>
            {reason && (
              <p>
                <strong>Recorded reason:</strong> {reason}
              </p>
            )}
            <div className="form-actions">
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                variant={danger ? "danger" : "primary"}
                disabled={disabled}
                onClick={() => {
                  setOpen(false);
                  void onConfirm();
                }}
              >
                Confirm {label.toLowerCase()}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </>
  );
}
export const pageSchema = <T extends z.ZodTypeAny>(item: T) =>
  z.object({
    items: z.array(item).max(100),
    nextCursor: z.string().nullable(),
  });

export function Panel({
  title,
  description,
  actions,
  children,
  id,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  id?: string;
}) {
  return (
    <Card className={panel} id={id}>
      <div className={heading}>
        <div>
          <h2 className="panel-title">{title}</h2>
          {description && <p className="caption muted">{description}</p>}
        </div>
        {actions}
      </div>
      {children}
    </Card>
  );
}

export function Status({ value }: { value: string | null | undefined }) {
  const label = value ? value.replaceAll("_", " ").toLowerCase() : "unknown";
  const tone =
    /^(active|approved|ready|live|passed|resolved|verified|allowed)$/.test(
      label,
    )
      ? "success"
      : /suspend|reject|fail|expired|critical|blocked|cancel/i.test(label)
        ? "danger"
        : /pending|wait|review|manual|stale|information/i.test(label)
          ? "warning"
          : "neutral";
  return <span className={`status status-${tone}`}>{label}</span>;
}

export function Time({ value }: { value: string | null | undefined }) {
  if (!value) return <span className="muted">—</span>;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <span>{value}</span>;
  return (
    <time dateTime={value} title={value}>
      {new Intl.DateTimeFormat("en-NP", {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date)}
    </time>
  );
}

export function Problem({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  if (!error) return null;
  if (!retry) return <RequestProblem error={error} />;
  return <RequestProblem error={error} retry={retry} />;
}

export function InlineError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="inline-error">
      {isApiError(error)
        ? `${error.message}${error.requestId ? ` (request ${error.requestId})` : ""}`
        : error instanceof Error
          ? error.message
          : "The request could not be completed."}
    </p>
  );
}

export function Loading({ label = "Loading records" }: { label?: string }) {
  return (
    <div className="stack gap-8" role="status" aria-label={label}>
      <Skeleton />
      <Skeleton />
      <Skeleton />
    </div>
  );
}

export function NoAccess({ what }: { what: string }) {
  return (
    <EmptyState
      title="Access denied"
      description={`Your selected authority grant does not include ${what}.`}
    />
  );
}

export function usePermission() {
  const access = useConsoleAccess();
  return (permission: Permission) =>
    access.permissionCodes.includes(permission);
}

type PagedOptions = {
  readonly enabled?: boolean;
  readonly params?: Readonly<Record<string, string | undefined>>;
};

/**
 * Reads one opaque-cursor collection for the selected authority grant.
 * Only records returned by the server are rendered; no totals are fabricated.
 */
export function usePaged<T extends { readonly id: string }>(
  resource: string,
  path: string,
  item: z.ZodType<T>,
  options: PagedOptions = {},
) {
  const access = useConsoleAccess();
  const params = options.params ?? {};
  const scope = access.scope;
  const key = queryKey(scope, resource, JSON.stringify(params));
  const selectionKey = JSON.stringify(key);
  const [selection, setSelection] = useState({ key: selectionKey, page: 0 });
  const query = useInfiniteQuery({
    ...platformQueryPolicy(resource),
    queryKey: key,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) =>
      requestData(path, pageSchema(item), {
        scope,
        signal,
        query: {
          limit: "25",
          ...Object.fromEntries(
            Object.entries(params).filter((entry): entry is [string, string] =>
              Boolean(entry[1]),
            ),
          ),
          ...(pageParam ? { cursor: pageParam } : {}),
        },
      }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    enabled: options.enabled ?? true,
    retry: false,
  });
  const pages = query.data?.pages ?? [];
  const page = cursorPage(
    pages,
    selection.key === selectionKey ? selection.page : 0,
  );
  const selectPage = (index: number) =>
    setSelection({ key: selectionKey, page: index });
  const next = async () => {
    if (page.pageIndex < pages.length - 1) selectPage(page.pageIndex + 1);
    else {
      const result = await query.fetchNextPage();
      if (!result.isError && (result.data?.pages.length ?? 0) > pages.length)
        selectPage(page.pageIndex + 1);
    }
  };
  return {
    query: {
      ...query,
      pageIndex: page.pageIndex,
      loadedCount: page.loadedCount,
      hasPreviousPage: page.pageIndex > 0,
      hasNextLoadedPage: page.pageIndex < pages.length - 1,
      previous: () => selectPage(Math.max(0, page.pageIndex - 1)),
      next,
    },
    rows: page.rows,
  };
}

export function CursorControls<T extends { readonly id: string }>({
  query,
}: {
  query: ReturnType<typeof usePaged<T>>["query"];
}) {
  return (
    <>
      <fieldset className="form-actions" aria-label="Cursor page navigation">
        {query.hasPreviousPage && (
          <Button
            variant="secondary"
            disabled={query.isFetching}
            onClick={query.previous}
          >
            Previous
          </Button>
        )}
        {(query.hasNextLoadedPage || query.hasNextPage) && (
          <Button
            variant="secondary"
            disabled={query.isFetching}
            onClick={() => void query.next()}
          >
            {query.isFetchingNextPage
              ? "Loading…"
              : query.hasNextLoadedPage
                ? "Next"
                : "Load more"}
          </Button>
        )}
      </fieldset>
      <p className="caption muted" role="status">
        Page {query.pageIndex + 1}. {query.loadedCount} unique records loaded
        {query.hasNextPage ? " so far" : ""}. One cursor page is displayed at a
        time. This list is not an aggregate count.
      </p>
    </>
  );
}

export function PagedTable<T extends { readonly id: string }>({
  query,
  rows,
  columns,
  caption,
  empty,
  onRetry,
}: {
  query: ReturnType<typeof usePaged<T>>["query"];
  rows: readonly T[];
  columns: readonly RecordColumn<T>[];
  caption: string;
  empty: ReactNode;
  onRetry?: () => void;
}) {
  if (query.isPending) return <Loading />;
  if (query.isError)
    return (
      <Problem
        error={query.error}
        retry={onRetry ?? (() => void query.refetch())}
      />
    );
  return (
    <>
      {rows.length ? (
        <RecordTable rows={rows} columns={columns} caption={caption} />
      ) : (
        empty
      )}
      <CursorControls query={query} />
    </>
  );
}

export function FormActions({
  submit,
  busy,
  label,
  danger = false,
}: {
  submit: ReactNode;
  busy?: boolean;
  label: string;
  danger?: boolean;
}) {
  return (
    <div className="form-actions">
      <Button
        type="submit"
        variant={danger ? "danger" : "primary"}
        disabled={busy}
      >
        {busy ? "Saving…" : (submit ?? label)}
      </Button>
    </div>
  );
}

export const inputClass = "input";
