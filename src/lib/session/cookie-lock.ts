import { ApiError } from "../api/http";

const lockName = "resq-console-cookie-v1";
const unavailable = () =>
  new ApiError(
    0,
    "CLIENT.COOKIE_LOCK_UNAVAILABLE",
    "Unable to coordinate the browser session. Try again.",
    true,
  );

export function cookieLockOrigin(page: URL): string {
  const suffix = page.hostname.split(".").slice(1).join(".");
  // The route-smoke *.localhost hosts are separate sites in Chromium. Their Strict
  // cookie cannot cross between them. The cookie test deployment uses *.resq.localhost.
  if (!suffix || suffix === "localhost" || /^127\./.test(page.hostname))
    return page.origin;
  const coordinator = new URL(page.origin);
  coordinator.hostname = `admin.${suffix}`;
  // The standalone platform runs on 5175 while hospital workspaces run on 5174.
  if (suffix.endsWith(".localhost")) coordinator.port = "5175";
  return coordinator.origin;
}

/** The static sibling frame carries only lock handshakes and invalidation signals. */
export function coordinationFrame(origin: string): HTMLIFrameElement {
  const frame = document.createElement("iframe");
  frame.hidden = true;
  frame.title = "Session coordination";
  frame.referrerPolicy = "no-referrer";
  frame.src = new URL("/session-coordination.html", origin).href;
  return frame;
}

export async function withCookieLock<T>(work: () => Promise<T>): Promise<T> {
  if (typeof window === "undefined" || !window.navigator.locks)
    throw unavailable();
  const origin = cookieLockOrigin(new URL(window.location.origin));
  if (origin === window.location.origin)
    return window.navigator.locks.request(lockName, work);

  // Web Locks and BroadcastChannel are origin-scoped. A tiny same-site iframe
  // holds the lock in the platform origin; all credential I/O stays in this tab.
  const frame = coordinationFrame(origin);
  const { port1, port2 } = new MessageChannel();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await new Promise<void>((resolve, reject) => {
      // A blocked/unavailable frame fails closed. Never time out a *held* lock.
      timer = setTimeout(() => reject(unavailable()), 15_000);
      port1.onmessage = ({ data }: MessageEvent<unknown>) =>
        data === "acquired" ? resolve() : reject(unavailable());
      frame.onload = () => {
        frame.onload = null;
        if (!frame.contentWindow) {
          reject(unavailable());
          return;
        }
        try {
          frame.contentWindow.postMessage(lockName, origin, [port2]);
        } catch {
          reject(unavailable());
        }
      };
      frame.onerror = () => reject(unavailable());
      document.body.append(frame);
    });
    clearTimeout(timer);
    return await work();
  } finally {
    clearTimeout(timer);
    port1.postMessage("release");
    port1.close();
    port2.close();
    frame.remove();
  }
}
