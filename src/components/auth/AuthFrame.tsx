import Image from "next/image";
import type { CSSProperties, ReactNode } from "react";
import { readableText, type TenantBranding } from "@/lib/host/public-branding";
import * as styles from "./auth-styles";

export function Support({
  branding,
}: {
  branding?: TenantBranding | undefined;
}) {
  const support = process.env.NEXT_PUBLIC_SUPPORT_URL;
  return (
    <aside className={styles.support} aria-label="Support">
      <strong>Need help?</strong>{" "}
      {branding?.supportEmail || branding?.supportPhone ? (
        <>
          Contact hospital support:{" "}
          {branding.supportEmail && (
            <a href={`mailto:${branding.supportEmail}`}>
              {branding.supportEmail}
            </a>
          )}
          {branding.supportEmail && branding.supportPhone && " or "}
          {branding.supportPhone && (
            <a href={`tel:${branding.supportPhone}`}>{branding.supportPhone}</a>
          )}
          .
        </>
      ) : support ? (
        <a href={support} rel="noreferrer">
          Contact console support
        </a>
      ) : (
        "Contact the administrator who manages your workspace."
      )}
    </aside>
  );
}

export function AuthFrame({
  title,
  description,
  branding,
  eyebrow,
  children,
}: {
  title: string;
  description?: string;
  branding?: TenantBranding | undefined;
  eyebrow?: string;
  children?: ReactNode;
}) {
  const colors: CSSProperties & Record<`--${string}`, string> = {};
  if (branding?.primaryColor && /^#[0-9a-f]{6}$/i.test(branding.primaryColor)) {
    colors["--hospital-primary"] = branding.primaryColor;
    colors["--actionBg"] = branding.primaryColor;
    colors["--actionBgPressed"] = branding.primaryColor;
    colors["--onAction"] = readableText(branding.primaryColor);
  }
  if (branding?.accentColor && /^#[0-9a-f]{6}$/i.test(branding.accentColor))
    colors["--hospital-accent"] = branding.accentColor;
  return (
    <main className={styles.entry} style={colors}>
      <header className={styles.brand}>
        <Image
          src={branding?.logoUrl || "/favicon.svg"}
          alt=""
          width={36}
          height={36}
          unoptimized
          referrerPolicy="no-referrer"
        />
        <strong>{branding?.displayName || "RESQ Nepal"}</strong>
      </header>
      <section className={styles.panel} aria-labelledby="workspace-title">
        {eyebrow && <p className={styles.eyebrow}>{eyebrow}</p>}
        <h1 id="workspace-title">{title}</h1>
        {description && <p>{description}</p>}
        {children}
      </section>
    </main>
  );
}
