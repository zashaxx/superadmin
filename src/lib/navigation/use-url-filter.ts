"use client";

import { z } from "zod";
import { useUrlFilters } from "./use-url-filters";

/** Persist only non-secret list controls, never command forms or credentials. */
export function useUrlFilter(name: string, fallback = "") {
  const schema = z.object({
    [name]: z.string().max(200).catch(fallback).default(fallback),
  });
  const [filters, setFilters] = useUrlFilters(schema);
  return [
    filters[name] ?? fallback,
    (value: string) => setFilters({ [name]: value }),
  ] as const;
}
