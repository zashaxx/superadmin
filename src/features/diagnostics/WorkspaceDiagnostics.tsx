"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { browserSession } from "@/lib/session/browser-session";

/** Development-only selected-context diagnostics; never render credentials. */
export function WorkspaceDiagnostics() {
  const access = useConsoleAccess();
  const [host, setHost] = useState("");
  useEffect(() => setHost(window.location.host), []);
  const session = useSyncExternalStore(
    browserSession.subscribe,
    browserSession.getSnapshot,
    () => null,
  );
  return (
    <details className="stack gap-8">
      <summary>Workspace diagnostics</summary>
      <dl className="details-grid">
        <div>
          <dt>Host</dt>
          <dd>{host || "Resolving host"}</dd>
        </div>
        <div>
          <dt>Surface</dt>
          <dd>platform</dd>
        </div>
        <div>
          <dt>API origin</dt>
          <dd>{process.env.NEXT_PUBLIC_API_BASE_URL}</dd>
        </div>
        <div>
          <dt>Access expiry</dt>
          <dd>{session?.accessTokenExpiresAt ?? "Signed out"}</dd>
        </div>
        <div>
          <dt>Selected grant</dt>
          <dd>
            {access.grant?.level ?? "None"} · {access.grant?.purpose}
          </dd>
        </div>
        <div>
          <dt>Grant expiry</dt>
          <dd>{access.grant?.expiresAt ?? "None"}</dd>
        </div>
        <div>
          <dt>Tenant</dt>
          <dd>Not applicable: authority workspace</dd>
        </div>
      </dl>
    </details>
  );
}
