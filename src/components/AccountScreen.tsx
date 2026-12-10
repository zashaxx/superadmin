import { ArrowRight, Command, Moon, Sun } from "lucide-react";
import {
  AuthenticatorEnrollment,
  NotificationPreferencesPanel,
  NotificationsPanel,
} from "../features/account/SecurityPanels";
import { roleNames } from "../navigation/routes";
import { useAdmin } from "../state/AdminContext";
import { WorkspaceSummary } from "./auth/WorkspaceSummary";
import LiveTrackingScreen from "./LiveTrackingScreen";
import { Button, Card, Chip, PageHeading } from "./ui";

type AccountDialog =
  | "command"
  | "profile"
  | "notifications"
  | "signout"
  | "connection"
  | null;
export function AccountScreen({
  page,
  theme,
  setTheme,
  setDialog,
  setTenantInput,
  setFacilityInput,
  openCommand,
}: {
  page: string;
  theme: "light" | "dark";
  setTheme: React.Dispatch<React.SetStateAction<"light" | "dark">>;
  setDialog: React.Dispatch<React.SetStateAction<AccountDialog>>;
  setTenantInput: (value: string) => void;
  setFacilityInput: (value: string) => void;
  openCommand: () => void;
}) {
  const admin = useAdmin();
  const { mode, session, facilities, resetDemo, setMode, governed } = admin;
  const facility = facilities.find((item) => item.id === session.facilityId);
  switch (page) {
    case "map":
      return <LiveTrackingScreen />;
    case "profile":
      if (governed)
        return (
          <div className="stack gap-16">
            <PageHeading
              eyebrow="ACCOUNT"
              title="Profile & security"
              description="Review your hospital access, browser sessions, and authenticator."
            />
            <Card className="stack gap-16">
              <WorkspaceSummary />
            </Card>
            <Card className="stack gap-12">
              <h2 className="panel-title">Authenticator</h2>
              <AuthenticatorEnrollment surface="hospital" />
            </Card>
            <NotificationsPanel />
          </div>
        );
      return (
        <>
          <PageHeading
            eyebrow="ACCOUNT"
            title="Your profile"
            description="Your hospital staff profile and access."
          />
          <Card className="settings-section">
            <div className="account-header">
              <span className="avatar">{mode === "demo" ? "AS" : "ST"}</span>
              <div>
                <h2>
                  {mode === "demo"
                    ? "Anita Shrestha"
                    : "Authorized staff session"}
                </h2>
                <p className="muted">{roleNames[session.role]}</p>
              </div>
              {mode === "demo" && <span className="demo-badge">DEMO</span>}
            </div>
            <div className="detail-grid">
              <div className="detail-field">
                <span>Hospital</span>
                <strong>{facility?.name ?? "Hospital not connected"}</strong>
              </div>
              <div className="detail-field">
                <span>Session assurance</span>
                <strong>
                  {session.aal2
                    ? "AAL2 · Verified"
                    : "AAL1 · Step-up required for protected actions"}
                </strong>
              </div>
              <div className="detail-field">
                <span>Permissions</span>
                <strong>{admin.permissions.length} granted permissions</strong>
              </div>
            </div>
            <Button
              variant="secondary"
              style={{ marginTop: 24 }}
              onClick={() => setDialog("profile")}
            >
              Review staff profile <ArrowRight size={16} />
            </Button>
          </Card>
        </>
      );
    case "settings":
      return (
        <>
          <PageHeading
            eyebrow="ACCOUNT"
            title="Workspace settings"
            description={
              governed
                ? "Manage your appearance and notification preferences."
                : "Manage appearance and the connection for your hospital."
            }
          />
          <Card className="settings-section">
            <h2>Appearance & accessibility</h2>
            <div className="settings-row">
              <div>
                <strong>Color mode</strong>
                <p className="caption muted">
                  The same RESQ palette, day or night.
                </p>
              </div>
              <div className="flex gap-8">
                <Button
                  compact
                  variant={theme === "light" ? "primary" : "secondary"}
                  onClick={() => setTheme("light")}
                >
                  <Sun size={16} />
                  Light
                </Button>
                <Button
                  compact
                  variant={theme === "dark" ? "primary" : "secondary"}
                  onClick={() => setTheme("dark")}
                >
                  <Moon size={16} />
                  Dark
                </Button>
              </div>
            </div>
            <div className="settings-row">
              <div>
                <strong>Time zone</strong>
                <p className="caption muted">
                  Asia/Kathmandu · Nepal Standard Time (UTC +05:45)
                </p>
              </div>
              <Chip tone="neutral">NPT</Chip>
            </div>
            <div className="settings-row">
              <div>
                <strong>Quick navigation</strong>
                <p className="caption muted">
                  Search pages, booking references, ambulances, and drivers.
                </p>
              </div>
              <Button compact variant="secondary" onClick={openCommand}>
                <Command size={16} />
                Open command palette
              </Button>
            </div>
          </Card>
          <Card className="settings-section">
            <h2>Hospital connection</h2>
            <div className="settings-row">
              <div>
                <strong>
                  {mode === "demo"
                    ? "Sample environment"
                    : "Live API connection"}
                </strong>
                <p className="caption muted">
                  {mode === "demo"
                    ? "All records and actions are explicitly simulated."
                    : "Operations are limited to this hospital by your server-issued access assignment."}
                </p>
              </div>
              {!governed && (
                <Button
                  compact
                  onClick={() => {
                    setTenantInput(mode === "live" ? session.tenantId : "");
                    setFacilityInput(mode === "live" ? session.facilityId : "");
                    setDialog("connection");
                  }}
                >
                  Configure live access
                </Button>
              )}
            </div>
            <div className="settings-row">
              <div>
                <strong>Current hospital</strong>
                <p className="caption muted">
                  {facility?.name ?? "Hospital not connected"}
                </p>
              </div>
            </div>
            {governed ? (
              <p className="caption muted">
                Hospital access is bound to the assignment selected at sign-in.
                Branding and hospital settings are managed by the platform team.
              </p>
            ) : mode === "demo" ? (
              <div className="settings-row">
                <div>
                  <strong>Reset sample operations</strong>
                  <p className="caption muted">
                    Restore sample offers, trips, and fleet states.
                  </p>
                </div>
                <Button compact variant="secondary" onClick={resetDemo}>
                  Reset demo
                </Button>
              </div>
            ) : (
              <div className="settings-row">
                <div>
                  <strong>Preview sample operations</strong>
                  <p className="caption muted">
                    Open sample operations for a single hospital.
                  </p>
                </div>
                <Button
                  compact
                  variant="secondary"
                  onClick={() => setMode("demo")}
                >
                  Open demo
                </Button>
              </div>
            )}
          </Card>
          {governed && (
            <Card className="stack gap-12">
              <h2 className="panel-title">Notification preferences</h2>
              <NotificationPreferencesPanel />
            </Card>
          )}
        </>
      );
    default:
      return null;
  }
}
