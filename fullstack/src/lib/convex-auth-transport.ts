import type { TokenStorage } from "@convex-dev/auth/react";
import { ConvexHttpClient } from "convex/browser";
import { getFunctionName } from "convex/server";
import { getConvexAuthStorageKeys } from "./convex-signout.ts";

export const AUTH_SIGNIN_HTTP_TIMEOUT_MS = 15_000;
export const AUTH_SIGNOUT_HTTP_TIMEOUT_MS = 5_000;

/**
 * Wrap `fetch` with a hard AbortController timeout so stalled mobile or
 * embedded WebView requests reject promptly with `"Request timed out"`.
 */
export function createTimedFetch(
  baseFetch: typeof fetch,
  timeoutMs = AUTH_SIGNIN_HTTP_TIMEOUT_MS
): typeof fetch {
  return async (input: RequestInfo | URL, init?: RequestInit) => {
    const controller = new AbortController();
    let timedOut = false;
    const upstreamSignal = init?.signal;

    const onUpstreamAbort = () => {
      controller.abort(upstreamSignal?.reason);
    };

    if (upstreamSignal) {
      if (upstreamSignal.aborted) {
        controller.abort(upstreamSignal.reason);
      } else {
        upstreamSignal.addEventListener("abort", onUpstreamAbort, {
          once: true
        });
      }
    }

    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new Error("Request timed out"));
    }, Math.max(1, timeoutMs));

    try {
      return await baseFetch(input, {
        ...init,
        signal: controller.signal
      });
    } catch (err) {
      if (timedOut) {
        throw new Error("Request timed out");
      }
      throw err;
    } finally {
      clearTimeout(timer);
      if (upstreamSignal) {
        upstreamSignal.removeEventListener("abort", onUpstreamAbort);
      }
    }
  };
}

/**
 * Check whether a Convex action reference targets `"auth:signIn"`.
 */
export function isAuthSignInAction(action: unknown): boolean {
  if (action === "auth:signIn") {
    return true;
  }
  try {
    return getFunctionName(action as never) === "auth:signIn";
  } catch {
    return false;
  }
}

/**
 * Check whether a Convex action reference targets `"auth:signOut"`.
 */
export function isAuthSignOutAction(action: unknown): boolean {
  if (action === "auth:signOut") {
    return true;
  }
  try {
    return getFunctionName(action as never) === "auth:signOut";
  } catch {
    return false;
  }
}

/**
 * Determine whether an `auth:signIn` invocation should bypass the Convex
 * WebSocket queue and execute directly over bounded HTTP `POST /api/action`.
 */
export function shouldUseHttpAuthSignIn(args: unknown): boolean {
  if (!args || typeof args !== "object" || Array.isArray(args)) {
    return false;
  }
  const record = args as Record<string, unknown>;
  if (record.provider === "password" || record.provider === "google") {
    return true;
  }
  if (record.provider === undefined) {
    const params =
      record.params &&
      typeof record.params === "object" &&
      !Array.isArray(record.params)
        ? (record.params as Record<string, unknown>)
        : null;
    if (params && params.code !== undefined) {
      return true;
    }
    if (typeof record.refreshToken === "string") {
      return true;
    }
  }
  return false;
}

function readStoredJwt(
  namespace: string,
  storageCandidate?: Pick<TokenStorage, "getItem"> | null
): string | null {
  if (!namespace) return null;
  const { jwtKey } = getConvexAuthStorageKeys(namespace);
  const sources: Array<Pick<TokenStorage, "getItem"> | null | undefined> = [
    storageCandidate
  ];
  if (typeof window !== "undefined") {
    try {
      sources.push(window.localStorage ?? null);
    } catch {
      // Ignore storage access errors in restricted WebViews
    }
  }
  for (const src of sources) {
    if (!src) continue;
    try {
      const value = src.getItem(jwtKey);
      if (typeof value === "string" && value.length > 0) {
        return value;
      }
    } catch {
      // Ignore storage errors
    }
  }
  return null;
}

/**
 * Patch a ConvexReactClient instance so `auth:signIn` and `auth:signOut`
 * actions bypass any paused, reconnecting, or half-open WebSocket and run
 * directly via bounded HTTP.
 */
export function attachResilientAuthSignInAction<
  T extends {
    url: string;
    logger?: unknown;
    action: (...args: any[]) => Promise<any>;
  }
>(
  client: T,
  options?: {
    timeoutMs?: number;
    signOutTimeoutMs?: number;
    storage?: TokenStorage;
    fetchImpl?: typeof fetch;
    httpAction?: (action: unknown, args: unknown) => Promise<unknown>;
  }
): T {
  const originalAction = client.action.bind(client);
  client.action = (async (action: unknown, ...args: unknown[]) => {
    const firstArg = args[0];
    const isHttpSignIn =
      isAuthSignInAction(action) && shouldUseHttpAuthSignIn(firstArg);
    const isHttpSignOut = isAuthSignOutAction(action);

    if (isHttpSignIn || isHttpSignOut) {
      if (options?.httpAction) {
        return await options.httpAction(action, firstArg);
      }
      const baseFetch =
        options?.fetchImpl ??
        (typeof globalThis.fetch === "function"
          ? globalThis.fetch.bind(globalThis)
          : undefined);
      if (!baseFetch) {
        return await originalAction(action, ...args);
      }
      const timeoutMs = isHttpSignOut
        ? (options?.signOutTimeoutMs ?? AUTH_SIGNOUT_HTTP_TIMEOUT_MS)
        : (options?.timeoutMs ?? AUTH_SIGNIN_HTTP_TIMEOUT_MS);
      const httpClient = new ConvexHttpClient(client.url, {
        logger: client.logger as never,
        skipConvexDeploymentUrlCheck: true,
        fetch: createTimedFetch(baseFetch, timeoutMs)
      });
      if (isHttpSignOut) {
        const jwt = readStoredJwt(client.url, options?.storage);
        if (jwt) {
          httpClient.setAuth(jwt);
        }
      }
      return await httpClient.action(action as never, firstArg as never);
    }
    return await originalAction(action, ...args);
  }) as T["action"];
  return client;
}

/**
 * Probe browser `localStorage` usability; return `undefined` when native
 * storage works (preserving cross-tab sync) or an in-memory `TokenStorage`
 * fallback when storage is blocked in a restricted WebView.
 */
export function resolveResilientAuthStorage(
  storageCandidate?: Pick<Storage, "getItem" | "setItem" | "removeItem"> | null
): TokenStorage | undefined {
  let targetStorage:
    | Pick<Storage, "getItem" | "setItem" | "removeItem">
    | null
    | undefined = storageCandidate;
  if (targetStorage === undefined) {
    if (typeof window === "undefined") {
      return undefined;
    }
    try {
      targetStorage = window.localStorage ?? null;
    } catch {
      targetStorage = null;
    }
  }
  if (targetStorage) {
    const probeKey = "__wg_auth_storage_probe__";
    try {
      targetStorage.setItem(probeKey, "1");
      targetStorage.removeItem(probeKey);
      return undefined;
    } catch {
      // Restricted WebView/private-mode storage: fall back to in-memory TokenStorage.
    }
  }
  const memory = new Map<string, string>();
  return {
    getItem: (key: string) => memory.get(key) ?? null,
    setItem: (key: string, value: string) => {
      memory.set(key, value);
    },
    removeItem: (key: string) => {
      memory.delete(key);
    }
  };
}
