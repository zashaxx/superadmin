import { z } from "zod";
import type { RequestScope } from "./query";
import { createIdempotencyKey } from "./request-plan";

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
function ordered(value: Json): Json {
  if (Array.isArray(value)) return value.map(ordered);
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, item]) => [key, ordered(item)]),
  );
}

/** Keep one key for the lifetime of a non-credential form submission, including deliberate retries. */
export class Submission {
  private current: { fingerprint: string; key: string } | undefined;

  key(input: {
    scope: RequestScope;
    method: string;
    path: string;
    version?: number;
    body?: unknown;
  }): string {
    const fingerprint = JSON.stringify(
      ordered(
        z.json().parse({
          scope: input.scope,
          method: input.method,
          path: input.path,
          version: input.version ?? null,
          body: input.body ?? null,
        }),
      ),
    );
    if (this.current?.fingerprint !== fingerprint)
      this.current = { fingerprint, key: createIdempotencyKey() };
    return this.current.key;
  }

  complete(key: string): void {
    if (this.current?.key === key) this.current = undefined;
  }
}
