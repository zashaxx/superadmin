import type { ReactNode } from "react";
import { WorkspaceGuard } from "@/components/auth/WorkspaceGuard";
import { PlatformShell } from "@/features/platform/PlatformShell";

export default function AuthenticatedPlatformLayout({
  children,
}: {
  children: ReactNode;
}) {
  return (
    <WorkspaceGuard entry={{ surface: "platform" }}>
      <PlatformShell>{children}</PlatformShell>
    </WorkspaceGuard>
  );
}
