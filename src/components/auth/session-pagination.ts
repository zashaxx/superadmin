import { z } from "zod";
import type { components } from "../../lib/api/generated";

const ownedSession = z.object({
  id: z.uuid(),
  current: z.boolean(),
  idleExpiresAt: z.iso.datetime({ offset: true }),
  absoluteExpiresAt: z.iso.datetime({ offset: true }),
}) satisfies z.ZodType<
  Pick<
    components["schemas"]["OwnedSession"],
    "id" | "current" | "idleExpiresAt" | "absoluteExpiresAt"
  >
>;

export const ownedSessionPage = z.object({
  items: z.array(ownedSession).max(100),
  nextCursor: z.string().nullable(),
});

/** Retain opaque navigation history, never every page of session records. */
export function nextSessionCursors(
  cursors: readonly string[],
  next: string,
): readonly string[] {
  if (cursors.includes(next))
    throw new Error(
      "The server repeated a session cursor. Reload the session list.",
    );
  if (cursors.length >= 100)
    throw new Error(
      "The session page limit was reached. Reload the session list.",
    );
  return [...cursors, next];
}
