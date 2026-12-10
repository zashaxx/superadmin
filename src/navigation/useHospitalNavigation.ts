"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect } from "react";
import { routePath } from "./routes";

/** Path routing with a compatibility adapter for existing hash bookmarks. */
export function useHospitalNavigation() {
  const pathname = usePathname();
  const router = useRouter();
  const page = pathname === "/" ? "dashboard" : (pathname ?? "/").slice(1);
  const navigate = useCallback(
    (id: string) => {
      const target = routePath(id);
      if (target !== pathname) router.push(target, { scroll: false });
    },
    [router, pathname],
  );

  return { page, navigate };
}

/** Only the persistent shell installs the bookmark bridge. */
export function useLegacyBookmarks() {
  const router = useRouter();
  useEffect(() => {
    const migrateBookmark = () => {
      const id = window.location.hash.slice(1);
      if (id && id !== "main-content") router.replace(routePath(id));
    };
    migrateBookmark();
    window.addEventListener("hashchange", migrateBookmark);
    return () => window.removeEventListener("hashchange", migrateBookmark);
  }, [router]);
}
