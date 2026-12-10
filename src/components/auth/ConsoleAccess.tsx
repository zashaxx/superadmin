"use client";

import { createContext, useContext } from "react";
import type { Assignment, Grant, WorkspaceScope } from "./access-policy";

export interface ContextSelectionControls {
  selectAssignment: (id: string) => void;
  selectFacility: (id: string) => void;
  selectGrant: (id: string) => void;
}

export interface ConsoleAccess extends ContextSelectionControls {
  readonly scope: WorkspaceScope;
  readonly userId: string;
  readonly assurance: "AAL1" | "AAL2";
  readonly assuranceExpiresAt: string | null;
  readonly permissionCodes: readonly string[];
  readonly tenantSlug?: string;
  readonly assignment?: Assignment;
  readonly grant?: Grant;
  readonly assignments: readonly Assignment[];
  readonly grants: readonly Grant[];
  /** Initial TENANT context may choose a server-returned facility once. */
  readonly autoSelectFacility?: boolean;
  readonly signOut: () => Promise<void>;
}

export const ConsoleAccessContext = createContext<ConsoleAccess | null>(null);

export function useConsoleAccess(): ConsoleAccess {
  const access = useContext(ConsoleAccessContext);
  if (!access)
    throw new Error("A selected, authenticated workspace is required.");
  return access;
}
