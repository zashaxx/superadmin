"use client";

import { type ReactNode, useEffect, useState } from "react";
import HospitalRoot from "./HospitalRoot";
import { Skeleton } from "./ui";

// The existing operational views use browser APIs. Mount their persistent
// composition on the client while migrating individual views incrementally.
export function HospitalClient({ children }: { children: ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted)
    return (
      <main className="main-content">
        <Skeleton />
      </main>
    );
  return <HospitalRoot>{children}</HospitalRoot>;
}
