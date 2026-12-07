export type StoredTokenState = "present" | "absent" | "unknown";

export interface StorageLike {
  getItem(key: string): string | null;
  removeItem(key: string): void;
}

export interface ConvexAuthStorageKeys {
  jwtKey: string;
  refreshKey: string;
  verifierKey: string;
}

export interface PerformConvexSignOutOptions {
  beforeRevoke?: () => Promise<void>;
  revokeServerSession: () => Promise<{ revoked?: boolean } | null | undefined>;
  clientSignOut: () => Promise<void>;
  clearClientAuth: () => void;
  storageNamespace: string;
  storage?: StorageLike | null;
  shouldSkipLocalCleanup?: () => boolean;
  beforeRevokeTimeoutMs?: number;
  revokeTimeoutMs?: number;
  signOutTimeoutMs?: number;
  signOutAfterTimeoutMs?: number;
  retryDelayMs?: number;
}

export interface PerformConvexSignOutResult {
  revokedServer: boolean;
  localSignOutCompleted: boolean;
}

export interface PushSubscriptionLike {
  endpoint: string;
  unsubscribe: () => Promise<boolean>;
}

export interface ServiceWorkerRegistrationLike {
  pushManager?: {
    getSubscription: () => Promise<PushSubscriptionLike | null>;
  };
}

export interface DetachBrowserPushSubscriptionOptions {
  removeServerSubscription: (endpoint: string) => Promise<unknown>;
  serverTimeoutMs?: number;
  getRegistration?: () => Promise<
    ServiceWorkerRegistrationLike | null | undefined
  >;
}

export const DEFAULT_BEFORE_REVOKE_TIMEOUT_MS = 2_000;
export const DEFAULT_PUSH_REMOVE_TIMEOUT_MS = 1_500;
export const DEFAULT_REVOKE_TIMEOUT_MS = 6_000;
export const DEFAULT_SIGNOUT_TIMEOUT_MS = 4_000;
export const DEFAULT_SIGNOUT_AFTER_TIMEOUT_MS = 2_000;
export const DEFAULT_REVOKE_RETRY_DELAY_MS = 150;

const VERIFIER_STORAGE_KEY = "__convexAuthOAuthVerifier";
const JWT_STORAGE_KEY = "__convexAuthJWT";
const REFRESH_TOKEN_STORAGE_KEY = "__convexAuthRefreshToken";

/**
 * Derive the exact namespaced localStorage keys used by `@convex-dev/auth/react`.
 */
export function getConvexAuthStorageKeys(namespace: string): ConvexAuthStorageKeys {
  const escaped = namespace.replace(/[^a-zA-Z0-9]/g, "");
  return {
    jwtKey: `${JWT_STORAGE_KEY}_${escaped}`,
    refreshKey: `${REFRESH_TOKEN_STORAGE_KEY}_${escaped}`,
    verifierKey: `${VERIFIER_STORAGE_KEY}_${escaped}`
  };
}

function resolveDefaultStorage(): StorageLike | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Inspect whether Convex Auth tokens are present, definitively absent, or
 * unreadable (e.g., SSR or restricted private-mode storage).
 */
export function inspectStoredConvexAuthTokens(
  storage: StorageLike | null | undefined,
  namespace: string
): StoredTokenState {
  if (!storage || !namespace) return "unknown";
  const { jwtKey, refreshKey } = getConvexAuthStorageKeys(namespace);
  try {
    const jwt = storage.getItem(jwtKey);
    const refresh = storage.getItem(refreshKey);
    return (jwt && jwt.length > 0) || (refresh && refresh.length > 0)
      ? "present"
      : "absent";
  } catch {
    return "unknown";
  }
}

/**
 * Check whether Convex Auth still has a JWT or refresh token stored locally.
 */
export function hasStoredConvexAuthTokens(
  storage: StorageLike | null | undefined,
  namespace: string
): boolean {
  return inspectStoredConvexAuthTokens(storage, namespace) === "present";
}

/**
 * Remove all persisted Convex Auth JWT, refresh token, and OAuth verifier keys.
 */
export function clearStoredConvexAuthTokens(
  storage: StorageLike | null | undefined,
  namespace: string
): void {
  if (!storage) return;
  const { jwtKey, refreshKey, verifierKey } = getConvexAuthStorageKeys(namespace);
  for (const key of [jwtKey, refreshKey, verifierKey]) {
    try {
      storage.removeItem(key);
    } catch {
      // Ignore storage removal errors in private browsing or locked storage
    }
  }
}

async function raceWithTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number
): Promise<{ timedOut: false; value: T } | { timedOut: true }> {
  // Suppress unhandled rejections if timeout wins before the underlying call settles.
  promise.catch(() => {});
  if (timeoutMs <= 0) {
    return { timedOut: true };
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise.then((value) => ({ timedOut: false as const, value })),
      new Promise<{ timedOut: true }>((resolve) => {
        timer = setTimeout(() => resolve({ timedOut: true }), timeoutMs);
      })
    ]);
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
  }
}

function sleep(ms: number): Promise<void> {
  if (ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Best-effort detach of the active browser Web Push subscription on sign-out.
 * Uses `navigator.serviceWorker.getRegistration()` (never `.ready`, which can
 * hang when no worker is registered) and unsubscribes locally even if the
 * server removal times out or fails.
 */
export async function detachBrowserPushSubscription(
  options: DetachBrowserPushSubscriptionOptions
): Promise<void> {
  const serverTimeoutMs =
    options.serverTimeoutMs ?? DEFAULT_PUSH_REMOVE_TIMEOUT_MS;
  let registration: ServiceWorkerRegistrationLike | null | undefined;
  try {
    if (options.getRegistration) {
      registration = await options.getRegistration();
    } else if (
      typeof navigator !== "undefined" &&
      "serviceWorker" in navigator &&
      typeof navigator.serviceWorker?.getRegistration === "function"
    ) {
      registration = await navigator.serviceWorker.getRegistration();
    }
  } catch {
    return;
  }

  let subscription: PushSubscriptionLike | null | undefined;
  try {
    subscription = await registration?.pushManager?.getSubscription();
  } catch {
    return;
  }
  if (!subscription) {
    return;
  }

  const endpoint =
    typeof subscription.endpoint === "string" ? subscription.endpoint : "";
  if (endpoint) {
    try {
      const removePromise = Promise.resolve().then(() =>
        options.removeServerSubscription(endpoint)
      );
      await raceWithTimeout(removePromise, serverTimeoutMs);
    } catch {
      // Best-effort server cleanup; always continue to local unsubscribe
    }
  }

  try {
    await subscription.unsubscribe();
  } catch {
    // Best-effort browser push unsubscribe
  }
}

/**
 * Execute bounded, retry-capable Convex session revocation followed by local
 * Convex Auth client cleanup (with guaranteed token removal if sign-out stalls).
 */
export async function performConvexSignOut(
  options: PerformConvexSignOutOptions
): Promise<PerformConvexSignOutResult> {
  const storage =
    options.storage !== undefined ? options.storage : resolveDefaultStorage();
  const beforeRevokeTimeoutMs =
    options.beforeRevokeTimeoutMs ?? DEFAULT_BEFORE_REVOKE_TIMEOUT_MS;
  const revokeTimeoutMs = options.revokeTimeoutMs ?? DEFAULT_REVOKE_TIMEOUT_MS;
  const signOutTimeoutMs =
    options.signOutTimeoutMs ?? DEFAULT_SIGNOUT_TIMEOUT_MS;
  const signOutAfterTimeoutMs =
    options.signOutAfterTimeoutMs ?? DEFAULT_SIGNOUT_AFTER_TIMEOUT_MS;
  const retryDelayMs = options.retryDelayMs ?? DEFAULT_REVOKE_RETRY_DELAY_MS;

  if (options.beforeRevoke) {
    try {
      const beforePromise = Promise.resolve().then(() =>
        options.beforeRevoke!()
      );
      await raceWithTimeout(beforePromise, beforeRevokeTimeoutMs);
    } catch {
      // Best-effort pre-revoke hook must never block session revocation
    }
  }

  const attemptRevoke = async (): Promise<
    | { status: "ok"; revoked: boolean }
    | { status: "timeout" }
    | { status: "error" }
  > => {
    const revokePromise = Promise.resolve().then(() =>
      options.revokeServerSession()
    );
    try {
      const raced = await raceWithTimeout(revokePromise, revokeTimeoutMs);
      if (raced.timedOut) {
        return { status: "timeout" };
      }
      const resRevoked = Boolean(raced.value?.revoked);
      const tokenState = inspectStoredConvexAuthTokens(
        storage,
        options.storageNamespace
      );
      const revoked = resRevoked || tokenState === "absent";
      return { status: "ok", revoked };
    } catch {
      return { status: "error" };
    }
  };

  let revokedServer = false;
  let revokeTimedOut = false;

  const firstAttempt = await attemptRevoke();
  if (firstAttempt.status === "ok") {
    revokedServer = firstAttempt.revoked;
  } else if (firstAttempt.status === "timeout") {
    revokeTimedOut = true;
    revokedServer = false;
  } else {
    await sleep(retryDelayMs);
    const retryAttempt = await attemptRevoke();
    if (retryAttempt.status === "ok") {
      revokedServer = retryAttempt.revoked;
    } else if (retryAttempt.status === "timeout") {
      revokeTimedOut = true;
      revokedServer = false;
    } else {
      revokedServer = false;
    }
  }

  const signOutWaitMs = revokeTimedOut ? signOutAfterTimeoutMs : signOutTimeoutMs;
  let localSignOutCompleted = false;

  if (options.shouldSkipLocalCleanup?.()) {
    return {
      revokedServer,
      localSignOutCompleted: false
    };
  }

  try {
    const signOutPromise = Promise.resolve().then(() => options.clientSignOut());
    const raced = await raceWithTimeout(signOutPromise, signOutWaitMs);
    if (!raced.timedOut) {
      localSignOutCompleted = true;
      if (!options.shouldSkipLocalCleanup?.()) {
        clearStoredConvexAuthTokens(storage, options.storageNamespace);
      }
    }
  } catch {
    localSignOutCompleted = false;
  }

  if (!localSignOutCompleted && !options.shouldSkipLocalCleanup?.()) {
    clearStoredConvexAuthTokens(storage, options.storageNamespace);
    try {
      options.clearClientAuth();
    } catch {
      // Ignore client auth reset errors
    }
  }

  return {
    revokedServer,
    localSignOutCompleted
  };
}
