"use client";

import { useSyncExternalStore } from "react";
import { browserSession } from "@/lib/session/browser-session";

export function SessionDiagnostics() {
  const session = useSyncExternalStore(
    browserSession.subscribe,
    browserSession.getSnapshot,
    () => null,
  );
  return (
    <>
      <dt>Tab session</dt>
      <dd>
        {session
          ? `Authenticated (${session.assurance})`
          : "No access token in this tab"}
      </dd>
      {session && (
        <>
          <dt>Access expires</dt>
          <dd>
            <time dateTime={session.accessTokenExpiresAt}>
              {session.accessTokenExpiresAt}
            </time>
          </dd>
        </>
      )}
    </>
  );
}
