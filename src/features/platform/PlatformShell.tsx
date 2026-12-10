"use client";

import {
  Activity,
  BarChart3,
  Building2,
  ClipboardCheck,
  FileSearch,
  Inbox,
  LayoutDashboard,
  LifeBuoy,
  ScrollText,
  Settings as SettingsIcon,
  ShieldCheck,
  UserRound,
  Users,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useConsoleAccess } from "@/components/auth/ConsoleAccess";
import { Button } from "@/components/ui";
import { WorkspaceDiagnostics } from "@/features/diagnostics/WorkspaceDiagnostics";
import { formatDateTime } from "@/lib/format";
import type { Permission } from "@/lib/permissions/catalog.generated";
import styles from "./PlatformShell.module.css";

const {
  shell,
  sidebar,
  brand,
  brandMark,
  nav,
  navItem,
  active: activeClass,
  context,
  contextLabel,
  flags,
  grantPicker,
  assurance,
  main,
  heading,
  eyebrow: eyebrowClass,
  description: descriptionClass,
  headingActions,
} = styles;

interface Item {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  permission?: Permission | readonly Permission[];
  platformOnly?: boolean;
}

const items: readonly Item[] = [
  { href: "/platform", label: "Overview", icon: LayoutDashboard },
  {
    href: "/platform/applications",
    label: "Onboarding",
    icon: ClipboardCheck,
    permission: "provider.review",
  },
  {
    href: "/platform/tenants",
    label: "Tenants",
    icon: Building2,
    permission: "tenant.read",
    platformOnly: true,
  },
  {
    href: "/platform/analytics",
    label: "Analytics",
    icon: BarChart3,
    permission: ["provider.review", "tenant.read"],
    platformOnly: true,
  },
  {
    href: "/platform/settings",
    label: "Platform settings",
    icon: SettingsIcon,
    platformOnly: true,
  },
  {
    href: "/platform/grants",
    label: "Authority grants",
    icon: ShieldCheck,
    permission: "access.authority.grant",
    platformOnly: true,
  },
  {
    href: "/platform/registry",
    label: "Provider registry",
    icon: FileSearch,
    permission: ["provider.read", "facility.read"],
    platformOnly: true,
  },
  {
    href: "/platform/compliance",
    label: "Compliance",
    icon: ScrollText,
    permission: [
      "document.metadata.read",
      "document.review",
      "ambulance.read",
      "driver.read",
    ],
    platformOnly: true,
  },
  {
    href: "/platform/support",
    label: "Support",
    icon: LifeBuoy,
    permission: ["support.ticket.read", "support.ticket.manage"],
    platformOnly: true,
  },
  {
    href: "/platform/people",
    label: "People",
    icon: Users,
    permission: "access.assignment.read",
    platformOnly: true,
  },
  {
    href: "/platform/audit",
    label: "Audit",
    icon: Inbox,
    permission: "audit.read",
    platformOnly: true,
  },
  {
    href: "/platform/operations",
    label: "Operations",
    icon: Activity,
    permission: ["booking.read", "trip.read", "safety.incident.read"],
    platformOnly: true,
  },
  { href: "/platform/profile", label: "Profile & security", icon: UserRound },
];

export function PlatformShell({ children }: { children: ReactNode }) {
  const access = useConsoleAccess();
  const pathname = (usePathname().replace(/\/$/, "") || "/platform").replace(
    /^\/platform$/,
    "/platform",
  );
  const province = access.grant?.level === "PROVINCE";
  const visible = items.filter((item) => {
    if (province && item.platformOnly) return false;
    if (!item.permission) return true;
    const required = Array.isArray(item.permission)
      ? item.permission
      : [item.permission];
    return required.some((code) => access.permissionCodes.includes(code));
  });
  const grants = access.grants;
  const activeGrant = access.grant;
  return (
    <div className={shell}>
      <a className="skip-link" href="#platform-main">
        Skip to main content
      </a>
      <aside className={sidebar}>
        <div className={brand}>
          <span className={brandMark}>R</span>
          <div>
            <strong>RESQ Nepal</strong>
            <span>Platform console</span>
          </div>
        </div>
        <nav aria-label="Platform console">
          <ul className={nav}>
            {visible.map((item) => {
              const active =
                item.href === "/platform"
                  ? pathname === "/platform"
                  : pathname === item.href ||
                    pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className={`${navItem} ${active ? activeClass : ""}`}
                    aria-current={active ? "page" : undefined}
                  >
                    <item.icon size={18} aria-hidden />
                    {item.label}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
        <div className={context}>
          <p className={contextLabel}>Selected authority</p>
          {activeGrant ? (
            <>
              <strong>
                {activeGrant.level === "PLATFORM"
                  ? "Platform"
                  : "Province · review only"}
              </strong>
              <p>{activeGrant.purpose}</p>
              <p>Expires {formatDateTime(activeGrant.expiresAt)}</p>
              <ul className={flags}>
                <li>PII {activeGrant.allowsPii ? "allowed" : "masked"}</li>
                <li>
                  Document content{" "}
                  {activeGrant.allowsDocumentContent ? "allowed" : "masked"}
                </li>
                <li>
                  Export {activeGrant.allowsExport ? "allowed" : "blocked"}
                </li>
                <li>
                  Intervention{" "}
                  {activeGrant.allowsIntervention ? "allowed" : "blocked"}
                </li>
              </ul>
              {grants.length > 1 && (
                <label className={grantPicker}>
                  <span>Switch grant</span>
                  <select
                    value={activeGrant.grantId}
                    onChange={(event) => access.selectGrant(event.target.value)}
                  >
                    {grants.map((grant) => (
                      <option key={grant.grantId} value={grant.grantId}>
                        {grant.level === "PLATFORM" ? "Platform" : "Province"} ·{" "}
                        {grant.purpose}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </>
          ) : (
            <p>No authority grant selected.</p>
          )}
          <p className={assurance}>
            Assurance: <strong>{access.assurance}</strong>
          </p>
          <Button
            variant="secondary"
            compact
            onClick={() => void access.signOut()}
          >
            Sign out
          </Button>
        </div>
      </aside>
      <main className={main} id="platform-main" tabIndex={-1}>
        {children}
        {process.env.NODE_ENV === "development" && <WorkspaceDiagnostics />}
      </main>
    </div>
  );
}

export function PlatformHeading({
  title,
  description,
  eyebrow,
  actions,
}: {
  title: string;
  description?: string;
  eyebrow?: string;
  actions?: ReactNode;
}) {
  return (
    <header className={heading}>
      <div>
        {eyebrow && <p className={eyebrowClass}>{eyebrow}</p>}
        <h1>{title}</h1>
        {description && <p className={descriptionClass}>{description}</p>}
      </div>
      {actions && <div className={headingActions}>{actions}</div>}
    </header>
  );
}
