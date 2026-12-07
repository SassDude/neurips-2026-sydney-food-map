import {
  internalMutation,
  internalQuery,
  query,
  type MutationCtx
} from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import { getActiveAuthUserId } from "./authHelpers";
import {
  buildXIntentPostUrl,
  computeGroupTweetDedupeKey,
  formatGroupRequestTweet,
  normalizeGroupXHandle,
  validateConferenceId,
  type GroupTweetInput
} from "./groupTweetFormat";

const USER_TWEET_WINDOW_MS = 24 * 60 * 60 * 1000;
const USER_TWEET_COOLDOWN_MS = 10 * 60 * 1000;
const USER_MAX_TWEETS_PER_24H = 2;
const GLOBAL_TWEET_WINDOW_MS = 24 * 60 * 60 * 1000;

function sanitizeErrorMessage(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  const cleaned = raw.replace(/[\x00-\x1F\x7F]+/g, " ").replace(/\s+/g, " ").trim();
  return cleaned ? cleaned.slice(0, 200) : undefined;
}

export async function enqueueGroupTweetForUser(
  ctx: MutationCtx,
  args: {
    userId: Id<"users">;
    sourceId: string;
    tweetOptIn?: boolean;
    input: GroupTweetInput;
  }
): Promise<{
  queued: boolean;
  outboxId?: Id<"groupTweetOutbox">;
  reason?: string;
}> {
  if (args.tweetOptIn !== true) {
    return { queued: false, reason: "opt_out" };
  }

  const requesterXHandle = normalizeGroupXHandle(args.input.requesterXHandle);
  if (!requesterXHandle) {
    return { queued: false, reason: "missing_handle" };
  }

  const conference = validateConferenceId(args.input.conference, args.input.city);
  const tweetText = formatGroupRequestTweet({
    ...args.input,
    requesterXHandle,
    conference
  });
  const intentUrl = buildXIntentPostUrl(tweetText);
  const dedupeKey = computeGroupTweetDedupeKey({
    userId: String(args.userId),
    sourceType: args.input.sourceType,
    requesterXHandle,
    conference,
    fingerprint: tweetText
  });

  const duplicates = await ctx.db
    .query("groupTweetOutbox")
    .withIndex("by_dedupeKey", (q) => q.eq("dedupeKey", dedupeKey))
    .take(5);
  if (duplicates.some((row) => row.status !== "failed")) {
    return { queued: false, reason: "duplicate" };
  }

  const now = Date.now();
  const recentRows = await ctx.db
    .query("groupTweetOutbox")
    .withIndex("by_user_created", (q) =>
      q.eq("userId", args.userId).gt("createdAt", now - USER_TWEET_WINDOW_MS)
    )
    .take(10);
  const activeRecent = recentRows.filter((row) => row.status !== "failed");
  if (activeRecent.length >= USER_MAX_TWEETS_PER_24H) {
    return { queued: false, reason: "user_rate_limit" };
  }
  const latestCreatedAt = activeRecent.reduce(
    (maxTs, row) => Math.max(maxTs, row.createdAt),
    0
  );
  if (latestCreatedAt > 0 && now - latestCreatedAt < USER_TWEET_COOLDOWN_MS) {
    return { queued: false, reason: "user_rate_limit" };
  }

  const outboxId = await ctx.db.insert("groupTweetOutbox", {
    sourceType: args.input.sourceType,
    sourceId: args.sourceId,
    userId: args.userId,
    requesterXHandle,
    conference,
    tweetText,
    intentUrl,
    dedupeKey,
    status: "pending",
    createdAt: now
  });

  await ctx.scheduler.runAfter(0, internal.groupTweetActions.processGroupTweet, {
    outboxId
  });

  return { queued: true, outboxId };
}

export const claimOutboxItem = internalMutation({
  args: { outboxId: v.id("groupTweetOutbox") },
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.outboxId);
    if (!doc || doc.status !== "pending") {
      return { claimed: false as const };
    }

    await ctx.db.patch(doc._id, { status: "processing" });

    const cutoff = Date.now() - GLOBAL_TWEET_WINDOW_MS;
    const recentPosted = await ctx.db
      .query("groupTweetOutbox")
      .withIndex("by_status_created", (q) =>
        q.eq("status", "posted").gt("createdAt", cutoff)
      )
      .take(60);

    return {
      claimed: true as const,
      globalPostedLast24h: recentPosted.length,
      item: {
        _id: doc._id,
        sourceType: doc.sourceType,
        sourceId: doc.sourceId,
        requesterXHandle: doc.requesterXHandle,
        conference: doc.conference,
        tweetText: doc.tweetText,
        intentUrl: doc.intentUrl
      }
    };
  }
});

export const markOutboxResult = internalMutation({
  args: {
    outboxId: v.id("groupTweetOutbox"),
    status: v.union(
      v.literal("posted"),
      v.literal("emailed_fallback"),
      v.literal("rate_limited"),
      v.literal("failed")
    ),
    tweetId: v.optional(v.string()),
    tweetUrl: v.optional(v.string()),
    fallbackEmailSent: v.optional(v.boolean()),
    errorMessage: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.outboxId);
    if (!doc) return { updated: false };

    await ctx.db.patch(args.outboxId, {
      status: args.status,
      tweetId: args.tweetId,
      tweetUrl: args.tweetUrl,
      fallbackEmailSent: args.fallbackEmailSent,
      errorMessage: sanitizeErrorMessage(args.errorMessage),
      processedAt: Date.now()
    });
    return { updated: true };
  }
});

export const listPendingFallbackQueue = internalQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("groupTweetOutbox")
      .withIndex("by_createdAt")
      .order("desc")
      .take(150);

    return rows
      .filter(
        (row) =>
          row.status === "emailed_fallback" ||
          row.status === "rate_limited" ||
          row.status === "failed"
      )
      .slice(0, 50)
      .map((row) => ({
        _id: row._id,
        sourceType: row.sourceType,
        sourceId: row.sourceId,
        requesterXHandle: row.requesterXHandle,
        conference: row.conference,
        tweetText: row.tweetText,
        intentUrl: row.intentUrl,
        status: row.status,
        fallbackEmailSent: row.fallbackEmailSent,
        errorMessage: row.errorMessage,
        createdAt: row.createdAt
      }));
  }
});

export const myRecentGroupTweets = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return [];

    const rows = await ctx.db
      .query("groupTweetOutbox")
      .withIndex("by_user_created", (q) => q.eq("userId", userId))
      .order("desc")
      .take(10);

    return rows.map((row) => ({
      id: String(row._id),
      sourceType: row.sourceType,
      sourceId: row.sourceId,
      requesterXHandle: row.requesterXHandle,
      conference: row.conference,
      status: row.status,
      tweetUrl: row.tweetUrl,
      createdAt: row.createdAt
    }));
  }
});
