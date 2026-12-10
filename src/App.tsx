import {
  ArrowRight,
  Bell,
  Building2,
  Check,
  CheckCircle2,
  ChevronDown,
  Menu,
  Moon,
  Radio,
  Search,
  Shield,
  ShieldAlert,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";
import {
  Component,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";
import { AccountScreen } from "./components/AccountScreen";
import { HospitalAccessPicker } from "./components/auth/HospitalAccessPicker";
import {
  Button,
  Card,
  EmptyState,
  Field,
  Input,
  Modal,
  Skeleton,
} from "./components/ui";
import { NotificationsPanel } from "./features/account/SecurityPanels";
import { formatDateTime, humanize, relativeTime } from "./lib/format";
import { searchCommands } from "./navigation/commandSearch";
import {
  allItems,
  groups,
  permits,
  roleNames,
  routePath,
} from "./navigation/routes";
import {
  useHospitalNavigation,
  useLegacyBookmarks,
} from "./navigation/useHospitalNavigation";
import { useNavigationDrawer } from "./navigation/useNavigationDrawer";
import { useAdmin } from "./state/AdminContext";
import type { Role } from "./types";

function Brand() {
  return (
    <div className="brand">
      <svg
        className="brand-mark"
        viewBox="0 0 96 96"
        role="img"
        aria-label="RESQ Nepal"
      >
        <title>RESQ Nepal</title>
        <path
          d="M48 6c-17 0-30 13-30 29 0 22 30 55 30 55s30-33 30-55C78 19 65 6 48 6z"
          fill="var(--primary)"
        />
        <circle cx="48" cy="35" r="20" fill="var(--white)" />
        <path d="M43 24h10v8h8v10h-8v8H43v-8h-8V32h8z" fill="var(--primary)" />
      </svg>
      <div>
        <div className="brand-name">
          RESQ <span>Nepal</span>
        </div>
        <div className="brand-subtitle">Hospital command center</div>
      </div>
    </div>
  );
}
class ErrorBoundary extends Component<
  { children: ReactNode },
  { failed: boolean }
> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? (
      <div className="error-boundary">
        <EmptyState
          icon={ShieldAlert}
          title="This screen could not be displayed"
          description="Reload the dashboard to restore your operational view."
          action={
            <Button onClick={() => window.location.reload()}>
              Reload dashboard
            </Button>
          }
        />
      </div>
    ) : (
      this.props.children
    );
  }
}

export default function App({ children }: { children: ReactNode }) {
  const admin = useAdmin();
  const {
    mode,
    session,
    facilities,
    offers,
    incidents,
    bookings,
    ambulances,
    drivers,
    now,
    can,
    connection,
    error,
    loading,
    updatedAt,
    governed,
    signOut,
    setRole,
    setSession,
    setMode,
    toasts,
    dismissToast,
    pendingStepUp,
    completeStepUp,
    cancelStepUp,
    stepUpError,
    stepUpLoading,
  } = admin;
  const { page, navigate } = useHospitalNavigation();
  useLegacyBookmarks();
  const [drawer, setDrawer] = useState(false);
  useNavigationDrawer(drawer);
  const [theme, setTheme] = useState<"light" | "dark">(() =>
    localStorage.getItem("resq-admin-theme") === "dark" ? "dark" : "light",
  );
  const [dialog, setDialog] = useState<
    "command" | "profile" | "notifications" | "signout" | "connection" | null
  >(null);
  const [search, setSearch] = useState("");
  const [commandIndex, setCommandIndex] = useState(0);
  const [code, setCode] = useState("");
  const [signedOut, setSignedOut] = useState(false);
  const [notificationsRead, setNotificationsRead] = useState(false);
  const [tokenInput, setTokenInput] = useState("");
  const [tenantInput, setTenantInput] = useState("");
  const [facilityInput, setFacilityInput] = useState("");
  const facility = facilities.find((f) => f.id === session.facilityId);
  const navTo = useCallback(
    (next: string) => {
      navigate(next);
      setDrawer(false);
      setDialog(null);
      window.scrollTo({ top: 0, behavior: "instant" });
    },
    [navigate],
  );
  useEffect(() => {
    document.title = `${allItems.find((i) => i.id === page)?.label ?? "Dashboard"} · RESQ Nepal`;
  }, [page]);
  useEffect(() => {
    document.documentElement.style.colorScheme = theme;
    document.documentElement.setAttribute("data-theme", theme);
    localStorage.setItem("resq-admin-theme", theme);
  }, [theme]);
  const openCommand = useCallback(() => {
    setSearch("");
    setCommandIndex(0);
    setDialog("command");
  }, []);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        openCommand();
      }
      if (e.key === "Escape") setDrawer(false);
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [openCommand]);
  const pendingCount = offers.filter(
    (o) => o.status === "PENDING" && new Date(o.expiresAt).getTime() > now,
  ).length;
  const openIncidents = incidents.filter((i) => i.status !== "RESOLVED");
  const commandResults = useMemo(
    () => searchCommands(search, { can, bookings, ambulances, drivers }),
    [search, can, bookings, ambulances, drivers],
  );
  const navItem = allItems.find((i) => i.id === page);
  const hasAccess = permits(navItem?.permission, can);
  function connectLive(e: React.FormEvent) {
    e.preventDefault();
    const token = tokenInput.trim();
    const tenantId = tenantInput.trim();
    const facilityId = facilityInput.trim();
    if (!token || !tenantId || !facilityId) return;
    if (mode !== "live") setMode("live");
    setSession({
      token,
      tenantId,
      facilityId,
      aal2: false,
    });
    setDialog(null);
  }
  function renderPage() {
    if (!hasAccess)
      return (
        <Card>
          <EmptyState
            icon={Shield}
            title="No access to this section"
            description="Your staff profile does not include this permission. Ask your hospital administrator to review your access assignment."
            action={
              <Button onClick={() => navTo("dashboard")}>
                Back to overview
              </Button>
            }
          />
        </Card>
      );
    if (["map", "profile", "settings"].includes(page))
      return (
        <AccountScreen
          page={page}
          theme={theme}
          setTheme={setTheme}
          setDialog={setDialog}
          setTenantInput={setTenantInput}
          setFacilityInput={setFacilityInput}
          openCommand={openCommand}
        />
      );
    return children;
  }
  if (signedOut)
    return (
      <div className="app-shell">
        <div style={{ maxWidth: 560, margin: "0 auto", padding: 48 }}>
          <Brand />
          <Card>
            <EmptyState
              icon={ShieldCheck}
              title="You have signed out"
              description="Your staff token has been cleared from this browser session."
              action={
                <Button
                  onClick={() => {
                    setSignedOut(false);
                    navTo("settings");
                  }}
                >
                  Open hospital workspace
                </Button>
              }
            />
          </Card>
        </div>
      </div>
    );
  return (
    <div className="app-shell">
      <a
        className="skip-link"
        href={`${routePath(page)}#main-content`}
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main-content")?.focus();
        }}
      >
        Skip to main content
      </a>
      {drawer && (
        <button
          type="button"
          className="mobile-overlay"
          tabIndex={-1}
          aria-label="Close navigation"
          onClick={() => setDrawer(false)}
        />
      )}
      <aside
        id="hospital-navigation"
        className={`sidebar ${drawer ? "sidebar-open" : ""}`}
        aria-label="Hospital navigation"
      >
        <Brand />
        <button
          type="button"
          className="icon-button mobile-sidebar-close"
          aria-label="Close navigation"
          onClick={() => setDrawer(false)}
        >
          <X size={20} />
        </button>
        <div className="workspace-label">
          <Building2 size={16} />
          HOSPITAL ADMINISTRATION
        </div>
        {governed && (
          <div className="hospital-access-picker">
            <HospitalAccessPicker />
          </div>
        )}
        <nav className="sidebar-nav">
          {groups.map((g) => {
            const items = g.items.filter((i) => permits(i.permission, can));
            if (!items.length) return null;
            return (
              <div className="nav-group" key={g.label}>
                <div className="nav-group-label">{g.label}</div>
                {items.map((i) => (
                  <button
                    type="button"
                    key={i.id}
                    className={`nav-item ${page === i.id ? "active" : ""}`}
                    aria-current={page === i.id ? "page" : undefined}
                    onClick={() =>
                      i.id === "signout" ? setDialog("signout") : navTo(i.id)
                    }
                  >
                    <i.icon size={20} strokeWidth={page === i.id ? 2.3 : 1.8} />
                    {i.label}
                    {i.id === "offers" && pendingCount > 0 ? (
                      <span className="nav-badge">{pendingCount}</span>
                    ) : i.id === "incidents" && openIncidents.length > 0 ? (
                      <span className="nav-badge">{openIncidents.length}</span>
                    ) : null}
                  </button>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="sidebar-footer">
          <div className="network-health">
            <span
              className={`live-dot ${connection === "STALE" ? "stale-dot" : connection === "UNAVAILABLE" ? "unavailable-dot" : ""}`}
            />
            {mode === "demo"
              ? "Demo hospital connected"
              : connection === "LIVE"
                ? "Operations connected"
                : humanize(connection)}
          </div>
          <div className="sidebar-tagline">
            Every Second Matters.
            <br />
            Every Life Counts.
          </div>
        </div>
      </aside>
      <header className="topbar" inert={drawer}>
        <button
          type="button"
          className="icon-button mobile-menu-button"
          aria-label="Open navigation"
          aria-expanded={drawer}
          aria-controls="hospital-navigation"
          onClick={() => setDrawer(true)}
        >
          <Menu size={20} />
        </button>
        {/* biome-ignore lint/a11y/useSemanticElements: This identity group contains no form controls. */}
        <div
          className="facility-control"
          role="group"
          aria-label="Current hospital"
        >
          <span className="facility-icon">
            <Building2 size={20} />
          </span>
          <div>
            <div className="facility-name">
              {facility?.name ?? "Hospital not connected"}
            </div>
            <div className="facility-location">
              {facility?.location ?? "Hospital operations"}
            </div>
          </div>
        </div>
        {mode === "demo" && <span className="demo-badge">DEMO</span>}
        <span className="topbar-spacer" />
        <button
          type="button"
          className="search-trigger"
          onClick={openCommand}
          aria-label="Open global search, Control or Command K"
        >
          <Search size={16} />
          <span className="search-text">Search anything…</span>
          <kbd className="keyboard-hint">⌘ K</kbd>
        </button>
        <span
          className="live-label"
          title={
            updatedAt
              ? `Last updated ${formatDateTime(updatedAt)}`
              : "No updates"
          }
        >
          <span
            className={`live-dot ${connection === "STALE" ? "stale-dot" : connection === "UNAVAILABLE" ? "unavailable-dot" : ""}`}
          />
          {connection}
        </span>
        <span className="topbar-divider" />
        <button
          type="button"
          className="icon-button"
          aria-label={
            governed
              ? "Notifications"
              : `Notifications, ${notificationsRead ? 0 : openIncidents.length} unread`
          }
          onClick={() => setDialog("notifications")}
        >
          <Bell size={20} />
          {!governed && !notificationsRead && openIncidents.length > 0 && (
            <span className="notification-dot">{openIncidents.length}</span>
          )}
        </button>
        <button
          type="button"
          className="profile-trigger"
          aria-label="Open staff profile menu"
          onClick={() => setDialog("profile")}
        >
          <span className="avatar">{mode === "demo" ? "AS" : "ST"}</span>
          <ChevronDown size={16} />
        </button>
      </header>
      <main
        className="main-content"
        id="main-content"
        tabIndex={-1}
        inert={drawer}
      >
        {session.role === "observer" && (
          <div className="callout">
            <ShieldCheck size={20} />
            <div>
              <strong>Read-only monitoring.</strong> Your session can view
              operations; actions are disabled.
            </div>
          </div>
        )}
        {error && (
          <div
            className="callout callout-warning connection-warning"
            role="alert"
          >
            <ShieldAlert size={20} />
            <div style={{ flex: 1 }}>
              <strong>Operations need attention</strong>
              <p>{error}</p>
            </div>
            <Button
              compact
              variant="secondary"
              onClick={() => navTo("settings")}
            >
              Connection settings
            </Button>
          </div>
        )}
        <ErrorBoundary key={page}>
          <Suspense fallback={<Skeleton />}>
            {loading ? <Skeleton /> : renderPage()}
          </Suspense>
        </ErrorBoundary>
      </main>
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`toast toast-${t.tone}`}
            role={t.tone === "danger" ? "alert" : "status"}
          >
            {t.tone === "success" ? (
              <CheckCircle2 size={20} />
            ) : t.tone === "danger" || t.tone === "warning" ? (
              <ShieldAlert size={20} />
            ) : (
              <Radio size={20} />
            )}
            <span>{t.message}</span>
            <button
              type="button"
              className="icon-button"
              aria-label="Dismiss notification"
              onClick={() => dismissToast(t.id)}
            >
              <X size={16} />
            </button>
          </div>
        ))}
      </div>
      {dialog === "command" && (
        <Modal title="Go anywhere" onClose={() => setDialog(null)}>
          <div className="command-search">
            <Search size={20} />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setCommandIndex(0);
              }}
              aria-label="Search pages and operations"
              placeholder="Search pages, bookings, crew…"
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setCommandIndex((v) =>
                    Math.max(0, Math.min(commandResults.length - 1, v + 1)),
                  );
                }
                if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setCommandIndex((v) => Math.max(0, v - 1));
                }
                if (e.key === "Enter" && commandResults[commandIndex])
                  navTo(commandResults[commandIndex].id);
              }}
            />
          </div>
          <div className="command-list">
            {commandResults.map((i, index) => (
              <button
                type="button"
                key={i.key}
                className={`command-item ${index === commandIndex ? "selected" : ""}`}
                onClick={() => navTo(i.id)}
              >
                <i.icon size={20} />
                <span>{i.label}</span>
                <span className="caption muted">{i.detail}</span>
                <ArrowRight size={16} />
              </button>
            ))}
            {!commandResults.length && (
              <p className="caption muted">
                No matching pages or loaded records.
              </p>
            )}
          </div>
          <p className="caption muted" style={{ marginTop: 16 }}>
            ↑ ↓ to navigate · Enter to open · Esc to close
          </p>
        </Modal>
      )}
      {dialog === "profile" && (
        <Modal title="Staff profile & access" onClose={() => setDialog(null)}>
          <div className="account-header">
            <span className="avatar">{mode === "demo" ? "AS" : "ST"}</span>
            <div>
              <h2>{mode === "demo" ? "Anita Shrestha" : "Staff session"}</h2>
              <p className="caption muted">{roleNames[session.role]}</p>
            </div>
          </div>
          {mode === "demo" ? (
            <>
              <p className="caption muted" style={{ marginBottom: 16 }}>
                DEMO: preview the dashboard with a different staff profile.
                Administrator preview includes every domain.
              </p>
              <div className="profile-menu">
                {(Object.entries(roleNames) as [Role, string][]).map(
                  ([role, name]) => (
                    <button
                      type="button"
                      key={role}
                      className={`profile-option ${session.role === role ? "selected" : ""}`}
                      onClick={() => {
                        setRole(role);
                        setDialog(null);
                        navTo("dashboard");
                      }}
                    >
                      <ShieldCheck size={20} />
                      <span>{name}</span>
                      {role === session.role && <Check size={16} />}
                    </button>
                  ),
                )}
              </div>
            </>
          ) : (
            <div className="callout">
              <ShieldCheck size={20} />
              <p>
                Live permissions are assigned by your hospital administrator and
                enforced by the backend.
              </p>
            </div>
          )}
          <div className="form-actions">
            <Button
              compact
              variant="secondary"
              onClick={() =>
                setTheme((t) => (t === "light" ? "dark" : "light"))
              }
            >
              {theme === "light" ? <Moon size={16} /> : <Sun size={16} />}Use{" "}
              {theme === "light" ? "dark" : "light"} mode
            </Button>
            <Button compact onClick={() => navTo("profile")}>
              View profile
            </Button>
          </div>
        </Modal>
      )}
      {dialog === "notifications" && (
        <Modal title="Operations notifications" onClose={() => setDialog(null)}>
          {governed ? (
            <NotificationsPanel />
          ) : openIncidents.length ? (
            openIncidents.map((i) => (
              <button
                type="button"
                className="notification-row"
                style={{
                  width: "100%",
                  textAlign: "left",
                  background: "transparent",
                }}
                key={i.id}
                onClick={() => navTo("incidents")}
              >
                <ShieldAlert
                  size={20}
                  color={
                    i.severity === "CRITICAL"
                      ? "var(--errorText)"
                      : "var(--warningText)"
                  }
                />
                <div>
                  <strong>
                    {humanize(i.incidentType)} · {humanize(i.severity)}
                  </strong>
                  <p className="caption muted">
                    {i.tripId ?? i.bookingId} · {relativeTime(i.createdAt, now)}
                  </p>
                </div>
                <ArrowRight size={16} />
              </button>
            ))
          ) : (
            <EmptyState
              icon={Bell}
              title="You're up to date"
              description="New operational alerts will appear here."
            />
          )}
          <div className="form-actions">
            <Button
              compact
              variant="secondary"
              onClick={() => {
                setNotificationsRead(true);
                setDialog(null);
              }}
            >
              Mark all as read
            </Button>
          </div>
        </Modal>
      )}
      {dialog === "signout" && (
        <Modal
          title="Sign out of this workspace?"
          onClose={() => setDialog(null)}
        >
          <p className="muted">
            {governed
              ? "This ends your shared browser session on this hospital console."
              : "This clears your staff token and ends your local dashboard session."}
          </p>
          <div className="form-actions">
            <Button variant="secondary" onClick={() => setDialog(null)}>
              Stay signed in
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                if (governed) {
                  setDialog(null);
                  void signOut();
                  return;
                }
                setSession({ token: "", aal2: false });
                setTokenInput("");
                setSignedOut(true);
                setDialog(null);
              }}
            >
              Sign out
            </Button>
          </div>
        </Modal>
      )}
      {dialog === "connection" && (
        <Modal
          title="Connect authorized live access"
          onClose={() => setDialog(null)}
        >
          <form className="stack" onSubmit={connectLive}>
            <div className="callout">
              <ShieldCheck size={20} />
              <p>
                Connect this hospital using its backend-issued staff access
                token, tenant ID, and hospital ID. All operations stay scoped to
                this hospital. Tokens stay in memory for this browser session.
              </p>
            </div>
            <Field label="Staff access token">
              <Input
                className="input"
                type="password"
                value={tokenInput}
                onChange={(e) => setTokenInput(e.target.value)}
                autoComplete="off"
                required
                pattern=".*\S.*"
                placeholder="Bearer token (without Bearer prefix)"
              />
            </Field>
            <Field
              label="Tenant ID"
              hint="The backend tenant ID assigned to this hospital."
            >
              <Input
                className="input"
                value={tenantInput}
                onChange={(e) => setTenantInput(e.target.value)}
                required
                pattern=".*\S.*"
                placeholder="Hospital tenant UUID"
              />
            </Field>
            <Field
              label="Hospital ID"
              hint="Required to keep every request scoped to this hospital."
            >
              <Input
                className="input"
                value={facilityInput}
                onChange={(e) => setFacilityInput(e.target.value)}
                required
                pattern=".*\S.*"
                placeholder="Hospital facility UUID"
              />
            </Field>
            <p className="caption muted">
              API base:{" "}
              {process.env.NEXT_PUBLIC_API_BASE_URL ||
                "API connection is not configured"}
            </p>
            <div className="form-actions">
              <Button variant="secondary" onClick={() => setDialog(null)}>
                Cancel
              </Button>
              <Button type="submit">Connect live workspace</Button>
            </div>
          </form>
        </Modal>
      )}
      {pendingStepUp && (
        <Modal title="Verify protected action" onClose={cancelStepUp}>
          <form
            className="stack"
            onSubmit={(e) => {
              e.preventDefault();
              void completeStepUp(code).then((ok) => {
                if (ok) setCode("");
              });
            }}
          >
            <div className="callout">
              <ShieldCheck size={20} />
              <p>{pendingStepUp.description}</p>
            </div>
            <Field
              label="Authenticator code"
              {...(stepUpError !== null && { error: stepUpError })}
              hint={
                mode === "demo"
                  ? "DEMO verification code: 123456"
                  : "Enter the six-digit code from your authenticator app."
              }
            >
              <Input
                className="input"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]{6}"
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                required
              />
            </Field>
            <div className="form-actions">
              <Button variant="secondary" onClick={cancelStepUp}>
                Cancel action
              </Button>
              <Button type="submit" disabled={stepUpLoading}>
                {stepUpLoading ? "Verifying…" : "Verify & continue"}
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
