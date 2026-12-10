import type { z } from "zod";
import { browserSession } from "../session/browser-session";
import { withCookieLock } from "../session/cookie-lock";
import { ApiError, isApiError, sendData } from "./http";
import { prepareRequest, type RequestOptions } from "./request-plan";

export { ApiError, isApiError } from "./http";
export {
  CursorStack,
  deduplicateById,
  invalidationKeys,
  type MutationResource,
  queryKey,
  type RequestScope,
} from "./query";
export {
  createIdempotencyKey,
  quoteVersion,
  type RequestOptions,
} from "./request-plan";

const terminalCodes = new Set([
  "AUTH.SESSION_REVOKED",
  "AUTH.SESSION_EXPIRED",
  "AUTH.ACCOUNT_INACTIVE",
  "AUTH.REFRESH_TOKEN_INVALID",
  "AUTH.REFRESH_TOKEN_EXPIRED",
  "AUTH.REFRESH_TOKEN_REUSED",
  "AUTH.SESSION_CHANGED",
]);
// These are access-guard refusals before the controller runs. A generic AUTH.*
// error can instead be the outcome of an attempt (for example, a bad code).
const refreshableCodes = new Set([
  "AUTH.ACCESS_TOKEN_EXPIRED",
  "AUTH.ACCESS_TOKEN_STALE",
  "AUTH.ACCESS_TOKEN_INVALID",
  "AUTH.AUTHENTICATION_REQUIRED",
]);
export function isTerminalSessionError(value: unknown): boolean {
  return (
    isApiError(value) && value.status === 401 && terminalCodes.has(value.code)
  );
}

// A caller may stop waiting for a shared refresh, dialog or Set-Cookie response.
// Cancelling the underlying operation would affect other waiters or release the lock early.
function waitFor<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort();
    else signal.addEventListener("abort", abort, { once: true });
    work
      .then(resolve, reject)
      .finally(() => signal.removeEventListener("abort", abort));
  });
}

export async function requestData<T>(
  path: string,
  schema: z.ZodType<T>,
  options: RequestOptions,
): Promise<T> {
  const plan = prepareRequest(path, options);
  const caller = options.signal;
  caller?.throwIfAborted();
  if (plan.sessionOperation) {
    const result = await waitFor<unknown>(
      plan.sessionOperation === "refresh"
        ? browserSession.refresh()
        : browserSession.logout(),
      caller,
    );
    const data = await schema.safeParseAsync(result);
    caller?.throwIfAborted();
    if (!data.success)
      throw new ApiError(
        0,
        "CLIENT.INVALID_RESPONSE",
        "Unexpected session response.",
        false,
      );
    return data.data;
  }
  if (
    typeof window === "undefined" &&
    (plan.method !== "GET" || plan.authenticated)
  )
    throw new ApiError(
      0,
      "CLIENT.BROWSER_REQUIRED",
      "This request requires a browser session.",
      false,
    );
  const context = browserSession.contextSignal;
  const signal = caller ? AbortSignal.any([caller, context]) : context;
  let token = plan.authenticated ? browserSession.getSnapshot() : null;
  if (plan.authenticated && !token)
    throw new ApiError(
      401,
      "AUTH.AUTHENTICATION_REQUIRED",
      "Sign in to continue.",
      false,
    );
  let refreshed = false;
  let steppedUp = false;
  if (token && Date.parse(token.accessTokenExpiresAt) <= Date.now()) {
    token = await waitFor(browserSession.refresh(), caller);
    refreshed = true;
    signal.throwIfAborted();
  }
  const send = () => {
    signal.throwIfAborted();
    const headers = new Headers(plan.headers);
    if (token) headers.set("Authorization", `Bearer ${token.accessToken}`);
    return sendData(
      plan.path,
      schema,
      {
        method: plan.method,
        headers,
        credentials:
          !plan.authenticated && plan.method === "GET" ? "omit" : "include",
        ...(!plan.writesCookie && { signal }),
        ...(plan.body !== undefined && { body: plan.body }),
      },
      plan.query,
    );
  };
  // Only an explicit auth rejection can resume the saved request. Transport errors,
  // preconditions, rate limits and ambiguous write outcomes go back to the caller.
  for (;;) {
    try {
      const result = await (plan.writesCookie
        ? waitFor(withCookieLock(send), signal)
        : send());
      signal.throwIfAborted();
      return result;
    } catch (error: unknown) {
      signal.throwIfAborted();
      if (!token || !isApiError(error)) throw error;
      if (isTerminalSessionError(error)) {
        browserSession.loseSession();
        throw error;
      }
      const current = browserSession.getSnapshot();
      if (plan.credentialAttempt) throw error;
      if (error.status === 401 && refreshableCodes.has(error.code)) {
        if (refreshed) {
          if (current === token) browserSession.loseSession();
          throw error;
        }
        refreshed = true;
        token =
          current && current !== token
            ? current
            : await waitFor(browserSession.refresh(), caller);
      } else if (
        !steppedUp &&
        error.status === 403 &&
        error.code === "ACCESS.STEP_UP_REQUIRED"
      ) {
        steppedUp = true;
        if (
          !(current !== token && current?.assurance === "AAL2") &&
          !(await waitFor(browserSession.requestStepUp(), signal))
        )
          throw error;
        token = browserSession.getSnapshot();
      } else throw error;
      signal.throwIfAborted();
      if (!token) throw error;
    }
  }
}
