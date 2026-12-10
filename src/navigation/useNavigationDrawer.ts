import { useEffect } from "react";

/** Keep an overlay navigation drawer usable with the keyboard. */
export function useNavigationDrawer(open: boolean) {
  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    const sidebar = document.getElementById("hospital-navigation");
    document.body.style.overflow = "hidden";
    sidebar?.querySelector<HTMLElement>(".mobile-sidebar-close")?.focus();

    const handleTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || document.querySelector('[role="dialog"]'))
        return;
      const controls = Array.from(
        sidebar?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), a[href], [tabindex="0"]',
        ) ?? [],
      );
      const first = controls[0];
      const last = controls.at(-1);
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", handleTab);
    return () => {
      document.removeEventListener("keydown", handleTab);
      document.body.style.overflow = previousOverflow;
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, [open]);
}
