import { getAuthSessionId, getAuthUserId } from "@convex-dev/auth/server";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { deriveIdentityFromUserRecord } from "./validation";

export type AuthDbCtx = Pick<QueryCtx | MutationCtx, "auth" | "db">;

/**
 * Resolve the authenticated user ID only when BOTH the JWT identity and
 * backing `authSessions` document exist and are unexpired.
 * Invalidates post-signOut access JWTs immediately upon session deletion.
 */
export async function getActiveAuthUserId(
  ctx: AuthDbCtx
): Promise<Id<"users"> | null> {
  const userId = await getAuthUserId(ctx);
  if (!userId) return null;
  const sessionId = await getAuthSessionId(ctx);
  if (!sessionId) return null;
  const session = await ctx.db.get(sessionId);
  if (
    !session ||
    session.userId !== userId ||
    session.expirationTime <= Date.now()
  ) {
    return null;
  }
  return userId;
}

export async function getServerAuthorIdentity(
  ctx: Pick<QueryCtx | MutationCtx, "db">,
  userId: Id<"users">
): Promise<{ displayName: string; handle: string }> {
  const user = await ctx.db.get(userId);
  return deriveIdentityFromUserRecord(user);
}
