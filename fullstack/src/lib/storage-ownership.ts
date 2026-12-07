export type StorageOwnerDecision = "restore" | "defer" | "purge";

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const ACCOUNT_SCOPED_STORAGE_KEYS = [
  "wg_saved",
  "wg_tried",
  "wg_intents",
  "wg_visit_prompts",
  "wg_review_alerts",
  "wg_disliked",
  "wg_taste_prefs",
  "wg_wait_reports",
  "wg_lists",
  "wg_votes",
  "wg_list_exports",
  "wg_export_history",
  "wg_calendar",
  "wg_bookings",
  "wg_refs",
  "wg_rsvps",
  "wg_matches_v1",
  "wg_match_states_v1",
  "wg_profile_socials",
  "wg_user",
  "wg_verifications_v1",
  "wg_ux_pulse_v1",
  "wg_exit_pulse_seen_v1",
  "wg_imported_media",
  "wg_venue_media_v1",
  "wg_offer_sub_v1",
  "wg_local_claims_v1",
  "wg_local_offers_v1",
  "wg_offer_notified_v1",
  "wg_offer_loyalty_v1",
  "wg_storage_owner"
] as const;

/**
 * Remove all account-scoped localStorage keys for sign-out or cross-account transitions.
 */
export function purgeAccountScopedStorage(
  storage: StorageLike,
  keys: readonly string[] = ACCOUNT_SCOPED_STORAGE_KEYS
): void {
  for (const k of keys) {
    try {
      storage.removeItem(k);
    } catch {
      // Ignore storage cleanup errors
    }
  }
}

export interface StorageOwnershipTransitionPlan {
  action: "defer" | "restore" | "noop";
  clearExisting: boolean;
  stampOwner: string | null;
  nextPrevUserId: string | null;
  nextHydratedOwner: string | null;
}

/**
 * Determine whether client-side account storage may be restored, deferred while
 * Convex auth resolves, or purged because the active session (or offline mode)
 * does not match the recorded storage owner.
 */
export function evaluateStorageOwnership(params: {
  owner: string | null;
  isLive: boolean;
  authResolved: boolean;
  userId: string | null;
}): StorageOwnerDecision {
  const { owner, isLive, authResolved, userId } = params;
  if (isLive && !authResolved) {
    return "defer";
  }
  if (!isLive || userId === null) {
    return owner === null || owner === "local" ? "restore" : "purge";
  }
  return owner === userId ? "restore" : "purge";
}

/**
 * Plan the ownership lifecycle transition for SydneyTableApp's auth/storage effect.
 * Checks unresolved live auth BEFORE user-switch cleanup so transient unresolved
 * auth states for a previously resolved user never erase that user's local data.
 */
export function planStorageOwnershipTransition(params: {
  owner: string | null;
  hasAnyStoredKey: boolean;
  isLive: boolean;
  authResolved: boolean;
  curUserId: string | null;
  prevResolvedUserId: string | null;
  hydratedOwner: string | null;
}): StorageOwnershipTransitionPlan {
  const {
    owner,
    hasAnyStoredKey,
    isLive,
    authResolved,
    curUserId,
    prevResolvedUserId,
    hydratedOwner
  } = params;

  if (isLive && !authResolved) {
    return {
      action: "defer",
      clearExisting: false,
      stampOwner: null,
      nextPrevUserId: prevResolvedUserId,
      nextHydratedOwner: hydratedOwner
    };
  }

  const userSwitched =
    prevResolvedUserId !== null && prevResolvedUserId !== curUserId;
  const decision = evaluateStorageOwnership({
    owner: userSwitched ? null : owner,
    isLive,
    authResolved,
    userId: curUserId
  });
  const targetOwner = curUserId ?? "local";

  if (userSwitched || decision === "purge") {
    return {
      action: "noop",
      clearExisting: userSwitched || hasAnyStoredKey || hydratedOwner !== null,
      stampOwner: curUserId,
      nextPrevUserId: curUserId,
      nextHydratedOwner: targetOwner
    };
  }

  return {
    action: hydratedOwner !== targetOwner ? "restore" : "noop",
    clearExisting: false,
    stampOwner: curUserId,
    nextPrevUserId: curUserId,
    nextHydratedOwner: targetOwner
  };
}

/**
 * Write an account-scoped localStorage item without clobbering another owner's
 * storage marker during unresolved auth or inheriting cross-owner state.
 */
export function writeAccountScopedStorage(params: {
  storage: StorageLike;
  keys: readonly string[];
  key: string;
  value: unknown;
  isLive: boolean;
  authResolved: boolean;
  userId: string | null;
}): { written: boolean; purged: boolean } {
  const { storage, keys, key, value, isLive, authResolved, userId } = params;
  if (isLive && !authResolved) {
    return { written: false, purged: false };
  }
  const targetOwner = userId ?? "local";
  const existingOwner = storage.getItem("wg_storage_owner");
  let purged = false;
  const shouldPurge =
    (existingOwner !== null && existingOwner !== targetOwner) ||
    (userId !== null && existingOwner === null);
  if (shouldPurge) {
    purgeAccountScopedStorage(storage, keys);
    purged = true;
  }
  storage.setItem(key, JSON.stringify(value));
  storage.setItem("wg_storage_owner", targetOwner);
  return { written: true, purged };
}
