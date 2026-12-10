import type { z } from "zod";

export function readUrlFilters<T extends Readonly<Record<string, string>>>(
  search: Pick<URLSearchParams, "entries">,
  schema: z.ZodType<T>,
): T {
  return schema.parse(Object.fromEntries(search.entries()));
}

export function writeUrlFilters(
  search: string,
  filters: Readonly<Record<string, string>>,
): string {
  const next = new URLSearchParams(search);
  for (const [key, value] of Object.entries(filters)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  return next.toString();
}

/** Keep one server page mounted; records on earlier pages remain reachable. */
export function cursorPage<T extends { readonly id: string }>(
  pages: readonly { readonly items: readonly T[] }[],
  selectedPage: number,
) {
  const pageIndex = Math.max(0, Math.min(selectedPage, pages.length - 1));
  const seen = new Set<string>();
  const rows: T[] = [];
  pages.forEach((page, index) => {
    for (const row of page.items) {
      if (seen.has(row.id)) continue;
      seen.add(row.id);
      if (index === pageIndex) rows.push(row);
    }
  });
  return { pageIndex, rows, loadedCount: seen.size };
}
