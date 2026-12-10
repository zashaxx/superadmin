import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "Platform console · RESQ Nepal",
  description: "RESQ Nepal platform administration.",
};

export default function PlatformLayout({ children }: { children: ReactNode }) {
  return children;
}
