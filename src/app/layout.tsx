import type { Metadata } from "next";
import { connection } from "next/server";
import type { ReactNode } from "react";
import "@fontsource/noto-sans/latin-400.css";
import "@fontsource/noto-sans/latin-700.css";
import "@fontsource/noto-sans-devanagari/devanagari-400.css";
import "@fontsource/noto-sans-devanagari/devanagari-700.css";
import "leaflet/dist/leaflet.css";
import "../styles.css";

export const metadata: Metadata = {
  title: "Platform console · RESQ Nepal",
  description: "RESQ Nepal platform administration.",
  icons: { icon: "/favicon.svg" },
};

export default async function RootLayout({
  children,
}: {
  children: ReactNode;
}) {
  // Render per request so the security policy nonce reaches framework scripts.
  await connection();
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
