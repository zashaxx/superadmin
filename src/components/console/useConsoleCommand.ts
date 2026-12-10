"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import type { z } from "zod";
import {
  invalidationKeys,
  type RequestOptions,
  type RequestScope,
  requestData,
} from "@/lib/api/console-client";
import { Submission } from "@/lib/api/submission";

type Command = Pick<RequestOptions, "body" | "version"> & {
  path: string;
  method: "POST" | "PATCH" | "PUT" | "DELETE";
};

/** For non-secret commands only. One-time credentials and content grants belong in one-shot action handlers. */
export function useConsoleCommand<T>(
  scope: RequestScope,
  response: z.ZodType<T>,
  resource: Parameters<typeof invalidationKeys>[1],
) {
  const cache = useQueryClient();
  const [submission] = useState(() => new Submission());
  return useMutation({
    retry: false,
    gcTime: 0,
    mutationFn: async (command: Command) => {
      const key = submission.key({ ...command, scope });
      const value = await requestData(command.path, response, {
        ...command,
        scope,
        idempotencyKey: key,
      });
      submission.complete(key);
      return value;
    },
    onSuccess: async () => {
      await Promise.all(
        invalidationKeys(scope, resource).map((key) =>
          cache.invalidateQueries({ queryKey: key }),
        ),
      );
    },
  });
}
