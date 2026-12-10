import { z } from "zod";
import {
  type SessionSnapshot,
  sessionTokensSchema,
} from "../api/auth-contracts";
import { ApiError, sendData } from "../api/http";
import { withCookieLock } from "./cookie-lock";
import { listenForSessionSignals } from "./session-signals";

export type { SessionSnapshot } from "../api/auth-contracts";
export type SignedOutReason = "session-lost" | "logout" | "remote";
type Listener = () => void;
type StepUp = () => Promise<boolean>;
type Rotation = {
  context: AbortSignal;
  exchange: Promise<SessionSnapshot>;
  outcome: Promise<SessionSnapshot>;
};
const stale = () =>
  new ApiError(
    0,
    "CLIENT.CONTEXT_CHANGED",
    "The active session or workspace has changed.",
    false,
  );
const signIn = () =>
  new ApiError(
    401,
    "AUTH.AUTHENTICATION_REQUIRED",
    "Sign in to continue.",
    false,
  );
function sameSession(a: SessionSnapshot, b: SessionSnapshot): boolean {
  return a.sessionId === b.sessionId && a.userId === b.userId;
}

export class BrowserSession {
  private snapshot: SessionSnapshot | null = null;
  private context = new AbortController();
  private rotation: Rotation | null = null;
  private signOut: { context: AbortSignal; operation: Promise<void> } | null =
    null;
  private refreshBlocked = false;
  private readonly listeners = new Set<Listener>();
  private readonly invalidations = new Set<Listener>();
  private readonly signedOut = new Set<(reason: SignedOutReason) => void>();
  private stepUp: StepUp | undefined;
  private prompt: Promise<boolean> | undefined;
  private publish: ReturnType<typeof listenForSessionSignals> | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private refreshAt = 0;
  private validatedAt = 0;

  readonly getSnapshot = (): SessionSnapshot | null => this.snapshot;
  get contextSignal(): AbortSignal {
    return this.context.signal;
  }

  readonly subscribe = (listener: Listener) => {
    this.start();
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };
  onInvalidation(handler: Listener) {
    this.start();
    this.invalidations.add(handler);
    return () => {
      this.invalidations.delete(handler);
    };
  }
  /** Subscribers are notified only after an established session ends. A fresh boot rejects refresh() directly. */
  onSignedOut(handler: (reason: SignedOutReason) => void) {
    this.start();
    this.signedOut.add(handler);
    return () => {
      this.signedOut.delete(handler);
    };
  }
  onStepUp(handler: StepUp) {
    this.start();
    this.stepUp = handler;
    return () => {
      if (this.stepUp === handler) this.stepUp = undefined;
    };
  }

  accept(tokens: SessionSnapshot): void {
    this.start();
    const parsed = sessionTokensSchema.safeParse(tokens);
    if (
      !parsed.success ||
      Date.parse(parsed.data.accessTokenExpiresAt) <= Date.now()
    )
      throw new ApiError(
        0,
        "CLIENT.INVALID_SESSION",
        "The server returned unusable session credentials.",
        false,
      );
    const previous = this.snapshot;
    this.snapshot = Object.freeze(parsed.data);
    this.refreshBlocked = false;
    if (!previous || !sameSession(previous, this.snapshot))
      this.changeContext(previous !== null);
    this.validatedAt = Date.now();
    const expiry = Date.parse(this.snapshot.accessTokenExpiresAt);
    this.refreshAt =
      expiry -
      Math.min(
        (expiry - this.validatedAt) / 2,
        30_000 + Math.random() * 30_000,
      );
    this.schedule();
    for (const listener of this.listeners) listener();
  }

  async refresh(): Promise<SessionSnapshot> {
    this.start();
    if (this.refreshBlocked) throw signIn();
    const context = this.context.signal;
    const previous = this.snapshot;
    if (this.rotation?.context === context) return this.rotation.outcome;
    const exchange = withCookieLock(async () => {
      context.throwIfAborted();
      if (this.snapshot && this.snapshot !== previous) return this.snapshot;
      return sendData("/auth/tokens/refresh", sessionTokensSchema, {
        method: "POST",
      });
    });
    const outcome = this.finishRefresh(exchange, context, previous);
    const rotation = { context, exchange, outcome };
    this.rotation = rotation;
    try {
      return await outcome;
    } finally {
      if (this.rotation === rotation) this.rotation = null;
    }
  }

  private async finishRefresh(
    exchange: Promise<SessionSnapshot>,
    context: AbortSignal,
    previous: SessionSnapshot | null,
  ): Promise<SessionSnapshot> {
    try {
      const next = await exchange;
      context.throwIfAborted();
      if (this.snapshot && this.snapshot !== previous) return this.snapshot;
      if (previous && !sameSession(previous, next))
        throw new ApiError(
          401,
          "AUTH.SESSION_CHANGED",
          "The active account has changed. Sign in again.",
          false,
        );
      this.accept(next);
      if (!this.snapshot || !sameSession(this.snapshot, next)) throw stale();
      return this.snapshot;
    } catch (error: unknown) {
      context.throwIfAborted();
      if (this.snapshot && this.snapshot !== previous) return this.snapshot;
      // A rejected fresh-page probe is a normal signed-out visit. In particular,
      // do not broadcast sign-out from an anonymous login page.
      if (previous)
        this.clear(
          "session-lost",
          !(error instanceof ApiError && error.code === "AUTH.SESSION_CHANGED"),
        );
      throw error;
    }
  }

  async logout(): Promise<void> {
    this.start();
    if (this.signOut && !this.signOut.context.aborted)
      return this.signOut.operation;
    const previous = this.snapshot;
    const pending =
      this.rotation?.context === this.context.signal
        ? this.rotation.exchange
        : undefined;
    this.clear("logout");
    const context = this.context.signal;
    const revoke = async () => {
      // Let the browser finish applying an in-flight Set-Cookie before clearing it.
      const rotated = await pending?.catch(() => null);
      if (
        context.aborted ||
        (rotated && previous && !sameSession(previous, rotated))
      )
        return;
      const token = rotated ?? previous;
      if (!token) return;
      await withCookieLock(async () => {
        if (context.aborted) return;
        await sendData("/auth/sessions/current", z.undefined(), {
          method: "DELETE",
          headers: { Authorization: `Bearer ${token.accessToken}` },
        });
      });
    };
    const operation = revoke();
    this.signOut = { context, operation };
    try {
      await operation;
    } finally {
      if (this.signOut?.operation === operation) this.signOut = null;
    }
  }

  loseSession(): void {
    if (this.snapshot) this.clear("session-lost");
  }

  invalidateContext(): void {
    this.start();
    this.changeContext();
    this.publish?.("invalidate");
    this.schedule();
  }

  async requestStepUp(): Promise<boolean> {
    if (this.prompt) return this.prompt;
    if (!this.snapshot || !this.stepUp) return false;
    const context = this.context.signal;
    const previous = this.snapshot.accessToken;
    const handler = this.stepUp;
    const prompt = Promise.resolve()
      .then(() => {
        context.throwIfAborted();
        return handler();
      })
      .then((accepted) => {
        context.throwIfAborted();
        return (
          accepted &&
          this.snapshot?.assurance === "AAL2" &&
          this.snapshot.accessToken !== previous
        );
      });
    this.prompt = prompt;
    try {
      return await prompt;
    } finally {
      if (this.prompt === prompt) this.prompt = undefined;
    }
  }

  private changeContext(notify = true): void {
    const previous = this.context;
    this.context = new AbortController();
    previous.abort(stale());
    this.prompt = undefined;
    if (notify) for (const handler of this.invalidations) handler();
  }
  private clear(
    reason: SignedOutReason,
    broadcast = reason !== "remote",
  ): void {
    const hadSession = Boolean(this.snapshot);
    this.snapshot = null;
    this.refreshBlocked = true;
    clearTimeout(this.timer);
    this.changeContext();
    if (broadcast) this.publish?.("signout");
    if (hadSession) {
      for (const handler of this.listeners) handler();
      for (const handler of this.signedOut) handler(reason);
    }
  }
  private schedule(): void {
    clearTimeout(this.timer);
    if (this.snapshot && window.document.visibilityState !== "hidden") {
      this.timer = setTimeout(
        () => this.revalidate(true),
        Math.min(2_147_483_647, Math.max(0, this.refreshAt - Date.now())),
      );
    }
  }
  private revalidate(force = false): void {
    if (!this.snapshot || window.document.visibilityState === "hidden") return;
    if (
      force ||
      Date.now() >= this.refreshAt ||
      Date.now() - this.validatedAt >= 60_000
    ) {
      void this.refresh().catch(() => {
        /* An established session failure already notified its subscribers. */
      });
    } else this.schedule();
  }
  private start(): void {
    if (typeof window === "undefined")
      throw new ApiError(
        0,
        "CLIENT.BROWSER_REQUIRED",
        "This session is only available in the browser.",
        false,
      );
    if (this.publish) return;
    this.publish = listenForSessionSignals(
      (type) => {
        if (type === "signout") this.clear("remote");
        else {
          this.changeContext();
          this.revalidate();
        }
      },
      () => this.revalidate(true),
    );
    window.addEventListener("focus", () => this.revalidate());
    window.addEventListener("pageshow", (event: PageTransitionEvent) => {
      if (event.persisted) this.revalidate(true);
    });
    window.document.addEventListener("visibilitychange", () => {
      if (window.document.visibilityState === "hidden")
        clearTimeout(this.timer);
      else this.revalidate();
    });
  }
}

// Construction and getSnapshot() are side-effect free during Next's server render.
export const browserSession = new BrowserSession();
