"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { Button, EmptyState } from "../components/ui";
import { isApiError } from "../lib/api/console-client";

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const pathname = usePathname();
  const requestId =
    isApiError(error) && /^[A-Za-z0-9_-]{1,128}$/.test(error.requestId ?? "")
      ? error.requestId
      : undefined;
  useEffect(() => {
    // Applications may observe this hook without receiving bodies, messages,
    // URL queries, resource identifiers, credentials or patient information.
    window.dispatchEvent(
      new CustomEvent("resq:console-error", {
        detail: {
          surface: pathname.startsWith("/platform") ? "platform" : "hospital",
          route: pathname
            .split("/")
            .filter(Boolean)
            .slice(0, pathname.startsWith("/platform") ? 2 : 1)
            .join("/"),
          requestId,
        },
      }),
    );
  }, [pathname, requestId]);
  return (
    <EmptyState
      title="This screen could not be displayed"
      description="Try opening this screen again."
      action={
        <div className="stack gap-8">
          {requestId && <p>Request ID: {requestId}</p>}
          <Button onClick={reset}>Try again</Button>
        </div>
      }
    />
  );
}
