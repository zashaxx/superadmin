"use client";

import { WorkspaceSummary } from "@/components/auth/WorkspaceSummary";
import { Card } from "@/components/ui";
import {
  AuthenticatorEnrollment,
  NotificationPreferencesPanel,
  NotificationsPanel,
} from "@/features/account/SecurityPanels";
import { PlatformHeading } from "./PlatformShell";
import { Panel } from "./shared";

export function Profile() {
  return (
    <div className="stack gap-16">
      <PlatformHeading
        eyebrow="SELF SERVICE"
        title="Profile & security"
        description="Your selected access, assurance, browser sessions, authenticator enrollment, notifications, and delivery preferences. Tenant branding and settings are not editable from this surface."
      />
      <Card className="stack gap-16">
        <WorkspaceSummary />
      </Card>
      <Panel title="Authenticator">
        <AuthenticatorEnrollment surface="platform" />
      </Panel>
      <Panel title="Notification preferences">
        <NotificationPreferencesPanel />
      </Panel>
      <NotificationsPanel />
    </div>
  );
}
