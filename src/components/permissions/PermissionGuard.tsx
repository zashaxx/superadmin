"use client";

import { Shield } from "lucide-react";
import type { ReactNode } from "react";
import {
  type Capability,
  type CapabilitySource,
  permits,
} from "@/lib/permissions/capability";
import { EmptyState } from "../ui";

interface GuardProps {
  access: CapabilitySource;
  rule: Capability;
  children: ReactNode;
}

export function Can({ access, rule, children }: GuardProps) {
  return permits(access, rule) ? children : null;
}

export function RequirePermission({ access, rule, children }: GuardProps) {
  return permits(access, rule) ? (
    children
  ) : (
    <EmptyState
      icon={Shield}
      title="No access to this section"
      description="Your selected access context does not authorize this screen. Contact the administrator who issued your access if this is unexpected."
    />
  );
}
