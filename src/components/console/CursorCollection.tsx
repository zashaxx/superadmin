"use client";

import { useQuery } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { z } from "zod";
import {
  CursorStack,
  deduplicateById,
  queryKey,
  type RequestScope,
  requestData,
} from "@/lib/api/console-client";
import { Button, EmptyState, Skeleton } from "../ui";
import { RequestProblem } from "./RequestProblem";

type QueryFilter = Readonly<Record<string, string | number | undefined>>;
interface Props<Row extends { readonly id: string }> {
  scope: RequestScope;
  resource: string;
  path: string;
  item: z.ZodType<Row>;
  filters?: QueryFilter;
  label: string;
  empty: string;
  pollMs?: number;
  children: (rows: readonly Row[]) => ReactNode;
}

function CursorPage<Row extends { readonly id: string }>({
  scope,
  resource,
  path,
  item,
  filters = {},
  label,
  empty,
  pollMs,
  children,
}: Props<Row>) {
  const [stack, setStack] = useState(() => new CursorStack(resource));
  const [pageNumber, setPageNumber] = useState(1);
  const [problem, setProblem] = useState<unknown>(null);
  const cursor = stack.current;
  const results = useQuery({
    queryKey: queryKey(scope, resource, path, filters, cursor ?? null),
    queryFn: ({ signal }) =>
      requestData(
        path,
        z.object({ items: z.array(item), nextCursor: z.string().nullable() }),
        { scope, signal, query: { ...filters, limit: 25, cursor } },
      ),
    retry: false,
    staleTime: pollMs ?? 300000,
    refetchInterval: pollMs ?? false,
    refetchIntervalInBackground: false,
  });
  if (results.isPending)
    return (
      <div role="status" aria-label={`Loading ${label}`}>
        <Skeleton />
      </div>
    );
  if (results.error || problem)
    return (
      <RequestProblem
        error={results.error ?? problem}
        retry={() => {
          if (problem) {
            setProblem(null);
            setStack(new CursorStack(resource));
            setPageNumber(1);
          } else void results.refetch();
        }}
      />
    );
  const rows = deduplicateById([results.data.items]);
  const previous = () => {
    stack.previous();
    setPageNumber((n) => n - 1);
  };
  const next = () => {
    try {
      if (stack.next(results.data.nextCursor)) setPageNumber((n) => n + 1);
    } catch (error) {
      setProblem(error);
    }
  };
  return (
    <section aria-label={label}>
      {rows.length ? (
        children(rows)
      ) : (
        <EmptyState title={`No ${label.toLowerCase()}`} description={empty} />
      )}
      <nav
        className="flex gap-16"
        style={{
          flexWrap: "wrap",
          justifyContent: "space-between",
          paddingBlock: "1rem",
        }}
        aria-label={`${label} pages`}
      >
        <Button
          compact
          variant="secondary"
          disabled={!cursor}
          onClick={previous}
        >
          Previous
        </Button>
        <span aria-live="polite">
          Page {pageNumber} · {rows.length} on this page
        </span>
        <Button
          compact
          variant="secondary"
          disabled={!results.data.nextCursor}
          onClick={next}
        >
          Next
        </Button>
      </nav>
    </section>
  );
}

export function CursorCollection<Row extends { readonly id: string }>(
  props: Props<Row>,
) {
  const filters = Object.entries(props.filters ?? {}).sort(([left], [right]) =>
    left.localeCompare(right),
  );
  // A different grant, hospital, facility or filter owns a fresh cursor stack.
  return (
    <CursorPage
      key={JSON.stringify(
        queryKey(props.scope, props.resource, props.path, filters),
      )}
      {...props}
    />
  );
}
