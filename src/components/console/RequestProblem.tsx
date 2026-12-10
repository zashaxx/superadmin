"use client";

import { useEffect, useState } from "react";
import { isApiError } from "@/lib/api/console-client";
import { Button } from "../ui";

/** For recoverable reads/commands. Callers retain form input and reload versions before resubmission. */
export function RequestProblem({
  error,
  retry,
}: {
  error: unknown;
  retry?: () => void;
}) {
  const problem = isApiError(error) ? error : null;
  const [remaining, setRemaining] = useState(problem?.retryAfterSeconds ?? 0);
  useEffect(() => {
    const seconds = problem?.retryAfterSeconds ?? 0;
    setRemaining(seconds);
    if (!seconds) return;
    const end = Date.now() + seconds * 1000;
    const timer = setInterval(() => {
      const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
      setRemaining(left);
      if (!left) clearInterval(timer);
    }, 1000);
    return () => clearInterval(timer);
  }, [problem]);
  const stale =
    problem?.code === "REQUEST.STALE_VERSION" ||
    problem?.status === 412 ||
    problem?.status === 428;
  let title = "Request could not be completed";
  if (stale) title = "This record has changed";
  else if (problem?.status === 403) title = "Access denied";
  else if (problem?.status === 404) title = "Record not found";
  else if (problem?.status === 429) title = "Please wait before trying again";
  return (
    <section
      role="alert"
      className="panel stack gap-8"
      style={{ padding: "1rem" }}
    >
      <h3 className="panel-title">{title}</h3>
      <p>
        {stale
          ? "Reload the current version, compare your changes and submit again."
          : (problem?.message ??
            "The service could not confirm this request. Check the connection and retry.")}
      </p>
      {problem?.requestId && (
        <p className="caption muted">
          Request ID: <code>{problem.requestId}</code>
        </p>
      )}
      {retry && (
        <Button variant="secondary" disabled={remaining > 0} onClick={retry}>
          {remaining > 0
            ? `Try again in ${remaining}s`
            : stale
              ? "Reload current version"
              : "Try again"}
        </Button>
      )}
    </section>
  );
}
