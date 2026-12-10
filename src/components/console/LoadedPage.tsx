"use client";

import type { ReactNode } from "react";
import { useState } from "react";
import { Button } from "../ui";

/** Bound legacy snapshot collections without implying a new server paging/filter API. */
export function LoadedPage<T>({
  rows,
  children,
  filterKey = "",
  label,
}: {
  rows: readonly T[];
  children: (visible: readonly T[]) => ReactNode;
  filterKey?: string;
  label: string;
}) {
  const [selection, setSelection] = useState({ filterKey, page: 0 });
  const pages = Math.max(1, Math.ceil(rows.length / 50));
  const page =
    selection.filterKey === filterKey ? Math.min(selection.page, pages - 1) : 0;
  return (
    <>
      {children(rows.slice(page * 50, (page + 1) * 50))}
      {pages > 1 && (
        <nav className="form-actions" aria-label={`${label} loaded pages`}>
          <Button
            variant="secondary"
            disabled={page === 0}
            onClick={() => setSelection({ filterKey, page: page - 1 })}
          >
            Previous {label}
          </Button>
          <p role="status" className="caption muted">
            Page {page + 1} of {pages} in the loaded records. Filters apply to
            this loaded collection.
          </p>
          <Button
            variant="secondary"
            disabled={page + 1 >= pages}
            onClick={() => setSelection({ filterKey, page: page + 1 })}
          >
            Next {label}
          </Button>
        </nav>
      )}
    </>
  );
}
