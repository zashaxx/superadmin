"use client";

import { useSearchParams } from "next/navigation";
import type { SetStateAction } from "react";
import type { z } from "zod";
import { readUrlFilters, writeUrlFilters } from "./list-state";

/** Next integrates the native history API with useSearchParams, without a reload. */
export function useUrlFilters<T extends Readonly<Record<string, string>>>(
  schema: z.ZodType<T>,
) {
  const search = useSearchParams();
  const filters = readUrlFilters(search, schema);
  const setFilters = (update: SetStateAction<T>) => {
    const current = readUrlFilters(
      new URLSearchParams(window.location.search),
      schema,
    );
    const next = typeof update === "function" ? update(current) : update;
    const query = writeUrlFilters(window.location.search, schema.parse(next));
    window.history.replaceState(
      null,
      "",
      `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`,
    );
  };
  return [filters, setFilters] as const;
}
