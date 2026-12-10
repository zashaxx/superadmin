import { headers } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { resolveHospitalEntry } from "@/lib/host/tenant-entry";
import { AuthFrame, Support } from "./AuthFrame";
import { LoginForm } from "./LoginForm";
import { DiscardInvitation, Onboarding } from "./Onboarding";
import { RetryEntry } from "./RetryEntry";
import { WorkspaceGuard } from "./WorkspaceGuard";

async function localTemplatePreview() {
  if (
    process.env.NODE_ENV !== "development" ||
    process.env.NEXT_PUBLIC_DEMO_MODE !== "true"
  )
    return false;
  const incoming = await headers();
  return (
    /^city-care\.(?:resq\.)?localhost(:\d+)?$/i.test(
      incoming.get("host") ?? "",
    ) &&
    incoming.get("x-resq-tenant-slug") === "city-care" &&
    incoming.get("x-resq-surface") === "hospital"
  );
}

export async function HospitalEntry({
  view,
  children,
}: {
  view: "login" | "onboarding" | "workspace";
  children?: ReactNode;
}) {
  if (await localTemplatePreview()) {
    if (view === "workspace") return children;
    if (view === "onboarding")
      return (
        <AuthFrame
          title="Staff setup unavailable in the local demo"
          description="Use the live hospital workspace address supplied with your invitation."
        >
          <DiscardInvitation />
          <Support />
        </AuthFrame>
      );
    return (
      <AuthFrame
        title="Hospital staff access"
        eyebrow="Local demo workspace"
        description="This preview uses sample records."
      >
        <Link className="button button-primary" href="/">
          Open demo workspace
        </Link>
      </AuthFrame>
    );
  }
  const entry = await resolveHospitalEntry();
  if (entry.kind === "missing") notFound();
  if (entry.kind !== "active") {
    const suspended = entry.kind === "suspended";
    const branding = suspended ? entry.branding : undefined;
    return (
      <AuthFrame
        title={
          suspended
            ? "Hospital workspace suspended"
            : "Hospital workspace unavailable"
        }
        branding={branding}
        description={
          suspended
            ? "Access to this hospital is paused. Contact your administrator for assistance."
            : "We cannot verify this hospital right now. Try again later."
        }
      >
        {view === "onboarding" && <DiscardInvitation />}
        {entry.requestId && <p>Request ID: {entry.requestId}</p>}
        {!suspended && <RetryEntry />}
        <Support branding={branding} />
      </AuthFrame>
    );
  }
  const hospital = {
    surface: "hospital",
    slug: entry.slug,
    branding: entry.branding,
  } as const;
  if (view === "login") return <LoginForm entry={hospital} />;
  if (view === "onboarding") return <Onboarding branding={entry.branding} />;
  return <WorkspaceGuard entry={hospital}>{children}</WorkspaceGuard>;
}
