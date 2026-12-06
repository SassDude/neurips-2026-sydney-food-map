import { getAuthSessionId, getAuthUserId } from "@convex-dev/auth/server";
import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
  type MutationCtx,
  type QueryCtx
} from "./_generated/server";
import { deriveIdentityFromUserRecord, validateEmail } from "./validation";

export type AuthDbCtx = Pick<QueryCtx | MutationCtx, "auth" | "db">;

const AUTH_EMAIL_WINDOW_MS = 15 * 60_000;
const AUTH_EMAIL_COOLDOWN_MS = 30_000;
const AUTH_EMAIL_PER_RECIPIENT_MAX = 5;
const AUTH_EMAIL_VERIFY_GLOBAL_MAX = 120;
const AUTH_EMAIL_RESET_GLOBAL_MAX = 60;
const AUTH_EMAIL_STALE_MS = 60 * 60_000;

function mergeActiveTimestamps(
  rows: Array<{ _id: Id<"authEmailRateLimits">; timestamps: number[] }>,
  cutoff: number
): number[] {
  const merged: number[] = [];
  for (const row of rows) {
    for (const ts of row.timestamps) {
      if (ts > cutoff) {
        merged.push(ts);
      }
    }
  }
  merged.sort((a, b) => a - b);
  return merged;
}

async function upsertBucketRows(
  ctx: MutationCtx,
  bucketKey: string,
  rows: Array<{ _id: Id<"authEmailRateLimits">; timestamps: number[] }>,
  timestamps: number[],
  now: number
) {
  if (rows.length > 0) {
    await ctx.db.patch(rows[0]._id, {
      timestamps,
      updatedAt: now
    });
    for (const duplicate of rows.slice(1)) {
      await ctx.db.delete(duplicate._id);
    }
  } else {
    await ctx.db.insert("authEmailRateLimits", {
      bucketKey,
      timestamps,
      updatedAt: now
    });
  }
}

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

/**
 * Enforce per-recipient cooldown + 15-minute sliding window and separate
 * global purpose caps before sending transactional auth OTP emails via Resend.
 */
export const consumeAuthEmailRateLimit = internalMutation({
  args: {
    email: v.string(),
    purpose: v.union(v.literal("verify"), v.literal("reset")),
    scope: v.optional(
      v.union(v.literal("recipient"), v.literal("global"), v.literal("both"))
    )
  },
  handler: async (
    ctx,
    args
  ): Promise<{ allowed: boolean; retryAfterSec: number }> => {
    const scope = args.scope ?? "both";
    const checkRecipient = scope === "recipient" || scope === "both";
    const checkGlobal = scope === "global" || scope === "both";
    const email = validateEmail(args.email);
    const now = Date.now();
    const cutoff = now - AUTH_EMAIL_WINDOW_MS;
    const emailBucketKey = `email:${args.purpose}:${email}`;
    const globalBucketKey = `global:${args.purpose}`;
    const globalMax =
      args.purpose === "reset"
        ? AUTH_EMAIL_RESET_GLOBAL_MAX
        : AUTH_EMAIL_VERIFY_GLOBAL_MAX;

    const [emailRows, globalRows] = await Promise.all([
      checkRecipient
        ? ctx.db
            .query("authEmailRateLimits")
            .withIndex("by_bucketKey", (q) => q.eq("bucketKey", emailBucketKey))
            .take(10)
        : Promise.resolve([]),
      checkGlobal
        ? ctx.db
            .query("authEmailRateLimits")
            .withIndex("by_bucketKey", (q) => q.eq("bucketKey", globalBucketKey))
            .take(10)
        : Promise.resolve([])
    ]);

    const emailTs = checkRecipient ? mergeActiveTimestamps(emailRows, cutoff) : [];
    const globalTs = checkGlobal ? mergeActiveTimestamps(globalRows, cutoff) : [];

    if (checkRecipient && emailTs.length > 0) {
      const latest = emailTs[emailTs.length - 1];
      if (now - latest < AUTH_EMAIL_COOLDOWN_MS) {
        return {
          allowed: false,
          retryAfterSec: Math.max(
            1,
            Math.ceil((latest + AUTH_EMAIL_COOLDOWN_MS - now) / 1000)
          )
        };
      }
    }

    if (checkRecipient && emailTs.length >= AUTH_EMAIL_PER_RECIPIENT_MAX) {
      return {
        allowed: false,
        retryAfterSec: Math.max(
          1,
          Math.ceil((emailTs[0] + AUTH_EMAIL_WINDOW_MS - now) / 1000)
        )
      };
    }

    if (checkGlobal && globalTs.length >= globalMax) {
      console.warn("[auth-email-rl] global cap reached:", globalBucketKey);
      return {
        allowed: false,
        retryAfterSec: Math.max(
          1,
          Math.ceil((globalTs[0] + AUTH_EMAIL_WINDOW_MS - now) / 1000)
        )
      };
    }

    const writes: Promise<void>[] = [];
    if (checkRecipient) {
      writes.push(
        upsertBucketRows(ctx, emailBucketKey, emailRows, [...emailTs, now], now)
      );
    }
    if (checkGlobal) {
      writes.push(
        upsertBucketRows(ctx, globalBucketKey, globalRows, [...globalTs, now], now)
      );
    }
    await Promise.all(writes);

    if (checkRecipient) {
      const staleRows = await ctx.db
        .query("authEmailRateLimits")
        .withIndex("by_updatedAt", (q) => q.lt("updatedAt", now - AUTH_EMAIL_STALE_MS))
        .take(5);
      for (const row of staleRows) {
        if (
          row.bucketKey !== "global:verify" &&
          row.bucketKey !== "global:reset" &&
          row.bucketKey !== emailBucketKey
        ) {
          await ctx.db.delete(row._id);
        }
      }
    }

    return { allowed: true, retryAfterSec: 0 };
  }
});

/**
 * Inspect whether a password provider account exists and has verified its email.
 */
export const inspectPasswordAccount = internalQuery({
  args: { email: v.string() },
  handler: async (
    ctx,
    args
  ): Promise<{ accountExists: boolean; emailVerified: boolean }> => {
    const email = validateEmail(args.email);
    const account = await ctx.db
      .query("authAccounts")
      .withIndex("providerAndAccountId", (q) =>
        q.eq("provider", "password").eq("providerAccountId", email)
      )
      .unique();
    return {
      accountExists: account !== null,
      emailVerified: Boolean(account?.emailVerified)
    };
  }
});
