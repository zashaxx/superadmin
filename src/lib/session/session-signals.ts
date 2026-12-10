import { z } from "zod";
import { cookieLockOrigin, coordinationFrame } from "./cookie-lock";

const topic = "resq-console-session-v1";
const signalSchema = z.strictObject({
  id: z.uuid(),
  type: z.enum(["signout", "invalidate"]),
});
type Signal = z.infer<typeof signalSchema>;

function connectPlatformSignals(receive: (data: unknown) => void) {
  const origin = cookieLockOrigin(new URL(window.location.origin));
  if (origin === window.location.origin) return;
  const frame = coordinationFrame(origin);
  const { port1, port2 } = new MessageChannel();
  const close = () => {
    port1.close();
    port2.close();
    frame.remove();
  };
  port1.onmessage = ({ data }: MessageEvent<unknown>) => receive(data);
  frame.onerror = close;
  frame.onload = () => {
    frame.onload = null;
    if (!frame.contentWindow) {
      close();
      return;
    }
    try {
      frame.contentWindow.postMessage(topic, origin, [port2]);
    } catch {
      close();
    }
  };
  document.body.append(frame);
  window.addEventListener("pagehide", (event: PageTransitionEvent) => {
    if (!event.persisted) close();
  });
  return port1;
}

export function listenForSessionSignals(
  receive: (type: Signal["type"]) => void,
  revalidate: () => void,
) {
  let channel: BroadcastChannel | undefined;
  try {
    channel = new window.BroadcastChannel(topic);
  } catch {
    /* Storage events remain available in restricted browsers. */
  }
  const seen = new Set<string>();
  const onMessage = (input: unknown) => {
    const parsed = signalSchema.safeParse(input);
    if (!parsed.success || seen.has(parsed.data.id)) return;
    seen.add(parsed.data.id);
    if (seen.size > 32) {
      const first = seen.values().next();
      if (!first.done) seen.delete(first.value);
    }
    receive(parsed.data.type);
  };
  channel?.addEventListener("message", (event: MessageEvent<unknown>) =>
    onMessage(event.data),
  );
  // Native storage and BroadcastChannel cannot cross console origins. The
  // persistent port joins the *platform's* same-origin notification channel.
  const peer = connectPlatformSignals(onMessage);
  window.addEventListener("storage", (event: StorageEvent) => {
    if (event.key === null) {
      revalidate();
      return;
    }
    if (event.key !== topic || !event.newValue) return;
    try {
      const input: unknown = JSON.parse(event.newValue);
      onMessage(input);
    } catch {
      /* Ignore unrelated/malformed storage. */
    }
  });
  return (type: Signal["type"]) => {
    const message: Signal = { type, id: crypto.randomUUID() };
    try {
      peer?.postMessage(message);
    } catch {
      /* Same-origin signals still work if the broker closed. */
    }
    try {
      channel?.postMessage(message);
    } catch {
      /* The page may be closing. */
    }
    // A nonce makes two identical notifications generate distinct storage events.
    try {
      window.localStorage.setItem(topic, JSON.stringify(message));
    } catch {
      /* Storage may be disabled. */
    }
  };
}
