import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import {
  type MutationCtx,
  internalMutation,
  internalQuery,
  query
} from "./_generated/server";
import {
  cleanBoundedText,
  cleanFeedbackDetails,
  constantTimeStringEqual,
  sanitizeProfileSocials,
  validateFeedbackBranchName,
  validateFeedbackCategory,
  validateFeedbackKey,
  validateFeedbackPrUrl,
  validateResearchTrack,
  validateSeatsTotal,
  validateStartsAtIso
} from "./validation";

const NUMERIC_ID_RE = /^[0-9]{1,20}$/;
const X_USERNAME_RE = /^[A-Za-z0-9_]{1,15}$/;

const ALLOWED_REQUEST_CITIES = new Set([
  "sydney",
  "melbourne",
  "tokyo",
  "sf",
  "london",
  "nyc",
  "other"
]);

const AUTHOR_MENTIONS_PER_HOUR = 5;
const AUTHOR_MENTIONS_PER_DAY = 5;
const AUTHOR_WRITES_PER_HOUR = 3;
const AUTHOR_WRITES_PER_DAY = 5;
const GLOBAL_MENTIONS_PER_DAY = 500; // 100 active users * 5 requests/day
const GLOBAL_WRITES_PER_HOUR = 30;
const GLOBAL_WRITES_PER_DAY = 200;
const MAX_X_HOSTED_MEETUPS = 5;
const MAX_X_DROPS_PER_AUTHOR = 4;

function validateNumericXId(raw: string, label: string): string {
  const clean = raw.trim();
  if (!NUMERIC_ID_RE.test(clean)) {
    throw new Error(`${label} must be a numeric X ID.`);
  }
  return clean;
}

function normalizeXHandle(raw: string): string {
  const uname = raw.trim().replace(/^@+/, "");
  if (!X_USERNAME_RE.test(uname)) {
    throw new Error("Invalid X username.");
  }
  return `@${uname}`;
}

function sanitizeSourceTweetUrl(
  rawUrl: string | undefined,
  handle: string,
  tweetId: string
): string {
  const fallback = `https://x.com/${handle.replace(/^@+/, "")}/status/${tweetId}`;
  if (!rawUrl || !rawUrl.trim()) return fallback;
  try {
    const parsed = new URL(rawUrl.trim());
    const host = parsed.hostname.toLowerCase();
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      (host !== "x.com" &&
        host !== "www.x.com" &&
        host !== "twitter.com" &&
        host !== "www.twitter.com")
    ) {
      return fallback;
    }
    if (!/\/[A-Za-z0-9_]{1,15}\/status\/[0-9]{1,20}$/.test(parsed.pathname)) {
      return fallback;
    }
    return `https://x.com${parsed.pathname}`;
  } catch {
    return fallback;
  }
}

function isDisallowedHost(hostname: string): boolean {
  const host = hostname.replace(/^\[|\]$/g, "").replace(/\.+$/, "").toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa") ||
    host === "::1" ||
    host === "0.0.0.0" ||
    host.startsWith("127.") ||
    host.startsWith("10.") ||
    host.startsWith("169.254.") ||
    host.startsWith("192.168.") ||
    /^172\.(?:1[6-9]|2\d|3[01])\./.test(host) ||
    host.startsWith("fc") ||
    host.startsWith("fd") ||
    host.startsWith("fe80")
  ) {
    return true;
  }
  if (/^[0-9a-fx:.]+$/i.test(host) && !/^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)) {
    return true;
  }
  return false;
}

function sanitizeReferenceHttpsUrls(rawUrls: string[] | undefined): string[] {
  if (!Array.isArray(rawUrls)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawUrls) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 300) continue;
    try {
      const parsed = new URL(trimmed);
      if (
        parsed.protocol !== "https:" ||
        parsed.username ||
        parsed.password ||
        isDisallowedHost(parsed.hostname)
      ) {
        continue;
      }
      const clean = parsed.toString().slice(0, 300);
      if (!seen.has(clean)) {
        seen.add(clean);
        out.push(clean);
      }
      if (out.length >= 3) break;
    } catch {
      // Ignore invalid URLs
    }
  }
  return out;
}

function normalizePlaceName(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]+/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const OAUTH_PENDING_KEY = "oauth2_pending";
const OAUTH_TOKENS_KEY = "oauth2_tokens";
const OAUTH_REFRESH_LOCK_KEY = "oauth2_refresh_lock";
const OAUTH_STATE_RE = /^[0-9a-f]{32,128}$/;
const OAUTH_VERIFIER_RE = /^[A-Za-z0-9._~-]{43,128}$/;

interface StoredOAuthPending {
  state: string;
  codeVerifier: string;
  redirectUri: string;
  expectedBotHandle: string;
  scopes: string;
  expiresAt: number;
}

export interface StoredOAuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  scope: string;
  botUserId: string;
  botHandle: string;
  updatedAt: number;
}

interface StoredOAuthRefreshLock {
  holderId: string;
  expiresAt: number;
}

function parseJsonObject<T>(raw: string | undefined | null): T | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as T;
  } catch {
    return null;
  }
}

function validateOAuthRedirectUri(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid OAuth redirectUri.");
  }
  if (
    parsed.protocol !== "https:" ||
    parsed.username ||
    parsed.password ||
    isDisallowedHost(parsed.hostname) ||
    parsed.pathname !== "/api/x/oauth/callback" ||
    parsed.search ||
    parsed.hash
  ) {
    throw new Error("Disallowed OAuth redirectUri.");
  }
  return parsed.toString();
}

function validateCleanSecretToken(raw: string, label: string): string {
  if (typeof raw !== "string") {
    throw new Error(`${label} is required.`);
  }
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 4096 || /[\r\n\x00-\x1F\x7F]/.test(trimmed)) {
    throw new Error(`${label} is invalid.`);
  }
  return trimmed;
}

async function upsertBotStateKey(
  ctx: MutationCtx,
  key: string,
  value: string,
  now: number
): Promise<void> {
  const existing = await ctx.db
    .query("xBotState")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (existing) {
    await ctx.db.patch(existing._id, { value, updatedAt: now });
  } else {
    await ctx.db.insert("xBotState", { key, value, updatedAt: now });
  }
}

async function deleteBotStateKey(ctx: MutationCtx, key: string): Promise<void> {
  const existing = await ctx.db
    .query("xBotState")
    .withIndex("by_key", (q) => q.eq("key", key))
    .unique();
  if (existing) {
    await ctx.db.delete(existing._id);
  }
}

export const getBotState = internalQuery({
  args: {},
  handler: async (ctx) => {
    const [sinceRow, userRow, oauthRow] = await Promise.all([
      ctx.db
        .query("xBotState")
        .withIndex("by_key", (q) => q.eq("key", "mentions_since_id"))
        .unique(),
      ctx.db
        .query("xBotState")
        .withIndex("by_key", (q) => q.eq("key", "bot_user_id"))
        .unique(),
      ctx.db
        .query("xBotState")
        .withIndex("by_key", (q) => q.eq("key", OAUTH_TOKENS_KEY))
        .unique()
    ]);

    const oauthParsed = parseJsonObject<Partial<StoredOAuthTokens>>(oauthRow?.value);
    const oauthConnected = Boolean(
      oauthParsed &&
        typeof oauthParsed.accessToken === "string" &&
        oauthParsed.accessToken.length > 0
    );
    const oauthHasRefreshToken = Boolean(
      oauthParsed &&
        typeof oauthParsed.refreshToken === "string" &&
        oauthParsed.refreshToken.length > 0
    );
    const oauthExpiresAt =
      oauthConnected &&
      typeof oauthParsed?.expiresAt === "number" &&
      Number.isFinite(oauthParsed.expiresAt)
        ? oauthParsed.expiresAt
        : null;
    const oauthBotHandle =
      oauthConnected && typeof oauthParsed?.botHandle === "string"
        ? oauthParsed.botHandle
        : null;

    return {
      sinceId: sinceRow?.value ?? null,
      botUserId: userRow?.value ?? null,
      oauthConnected,
      oauthHasRefreshToken,
      oauthExpiresAt,
      oauthBotHandle
    };
  }
});

export const setBotState = internalMutation({
  args: {
    sinceId: v.optional(v.string()),
    botUserId: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    if (args.sinceId !== undefined) {
      const nextSince = validateNumericXId(args.sinceId, "sinceId");
      const existing = await ctx.db
        .query("xBotState")
        .withIndex("by_key", (q) => q.eq("key", "mentions_since_id"))
        .unique();
      if (existing) {
        const curBig = NUMERIC_ID_RE.test(existing.value)
          ? BigInt(existing.value)
          : BigInt(0);
        const nextBig = BigInt(nextSince);
        if (nextBig > curBig) {
          await ctx.db.patch(existing._id, { value: nextSince, updatedAt: now });
        }
      } else {
        await ctx.db.insert("xBotState", {
          key: "mentions_since_id",
          value: nextSince,
          updatedAt: now
        });
      }
    }

    if (args.botUserId !== undefined) {
      const cleanBotId = validateNumericXId(args.botUserId, "botUserId");
      await upsertBotStateKey(ctx, "bot_user_id", cleanBotId, now);
    }

    return { ok: true };
  }
});

export const setOAuthPending = internalMutation({
  args: {
    state: v.string(),
    codeVerifier: v.string(),
    redirectUri: v.string(),
    expectedBotHandle: v.string(),
    scopes: v.string(),
    expiresAt: v.number()
  },
  handler: async (ctx, args): Promise<{ ok: true }> => {
    const now = Date.now();
    const state = args.state.trim();
    if (!OAUTH_STATE_RE.test(state)) {
      throw new Error("Invalid OAuth state format.");
    }
    const codeVerifier = args.codeVerifier.trim();
    if (!OAUTH_VERIFIER_RE.test(codeVerifier)) {
      throw new Error("Invalid PKCE code_verifier format.");
    }
    const redirectUri = validateOAuthRedirectUri(args.redirectUri);
    const cleanHandle = args.expectedBotHandle.trim().replace(/^@+/, "");
    if (!X_USERNAME_RE.test(cleanHandle)) {
      throw new Error("Invalid expected X bot handle.");
    }
    const scopes = cleanBoundedText(args.scopes, 300, "OAuth scopes", 1);
    if (!Number.isFinite(args.expiresAt) || args.expiresAt <= now || args.expiresAt > now + 15 * 60_000) {
      throw new Error("Invalid OAuth pending expiry.");
    }

    const payload: StoredOAuthPending = {
      state,
      codeVerifier,
      redirectUri,
      expectedBotHandle: cleanHandle,
      scopes,
      expiresAt: Math.floor(args.expiresAt)
    };
    await upsertBotStateKey(ctx, OAUTH_PENDING_KEY, JSON.stringify(payload), now);
    return { ok: true as const };
  }
});

export const consumeOAuthPending = internalMutation({
  args: {
    state: v.string()
  },
  handler: async (
    ctx,
    args
  ): Promise<
    | {
        ok: true;
        codeVerifier: string;
        redirectUri: string;
        expectedBotHandle: string;
        scopes: string;
      }
    | {
        ok: false;
        reason: "no_pending_flow" | "expired" | "state_mismatch";
      }
  > => {
    const existing = await ctx.db
      .query("xBotState")
      .withIndex("by_key", (q) => q.eq("key", OAUTH_PENDING_KEY))
      .unique();
    if (!existing) {
      return { ok: false as const, reason: "no_pending_flow" as const };
    }

    const parsed = parseJsonObject<Partial<StoredOAuthPending>>(existing.value);
    if (
      !parsed ||
      typeof parsed.state !== "string" ||
      typeof parsed.codeVerifier !== "string" ||
      typeof parsed.redirectUri !== "string" ||
      typeof parsed.expectedBotHandle !== "string" ||
      typeof parsed.scopes !== "string" ||
      typeof parsed.expiresAt !== "number" ||
      !Number.isFinite(parsed.expiresAt) ||
      Date.now() > parsed.expiresAt
    ) {
      await ctx.db.delete(existing._id);
      return { ok: false as const, reason: "expired" as const };
    }

    const incomingState = args.state.trim();
    if (!constantTimeStringEqual(parsed.state, incomingState)) {
      return { ok: false as const, reason: "state_mismatch" as const };
    }

    await ctx.db.delete(existing._id);
    return {
      ok: true as const,
      codeVerifier: parsed.codeVerifier,
      redirectUri: parsed.redirectUri,
      expectedBotHandle: parsed.expectedBotHandle,
      scopes: parsed.scopes
    };
  }
});

export const getOAuthTokensInternal = internalQuery({
  args: {},
  handler: async (ctx): Promise<StoredOAuthTokens | null> => {
    const row = await ctx.db
      .query("xBotState")
      .withIndex("by_key", (q) => q.eq("key", OAUTH_TOKENS_KEY))
      .unique();
    const parsed = parseJsonObject<Partial<StoredOAuthTokens>>(row?.value);
    if (
      !parsed ||
      typeof parsed.accessToken !== "string" ||
      !parsed.accessToken ||
      typeof parsed.refreshToken !== "string" ||
      !parsed.refreshToken ||
      typeof parsed.expiresAt !== "number" ||
      !Number.isFinite(parsed.expiresAt) ||
      typeof parsed.botUserId !== "string" ||
      typeof parsed.botHandle !== "string"
    ) {
      return null;
    }
    return {
      accessToken: parsed.accessToken,
      refreshToken: parsed.refreshToken,
      expiresAt: parsed.expiresAt,
      scope: typeof parsed.scope === "string" ? parsed.scope : "",
      botUserId: parsed.botUserId,
      botHandle: parsed.botHandle,
      updatedAt:
        typeof parsed.updatedAt === "number" && Number.isFinite(parsed.updatedAt)
          ? parsed.updatedAt
          : row?.updatedAt ?? 0
    };
  }
});

export const saveOAuthTokens = internalMutation({
  args: {
    accessToken: v.string(),
    refreshToken: v.string(),
    expiresAt: v.number(),
    scope: v.string(),
    botUserId: v.string(),
    botHandle: v.string(),
    lockHolderId: v.optional(v.string())
  },
  handler: async (
    ctx,
    args
  ): Promise<{ ok: true; updatedAt: number }> => {
    const now = Date.now();
    const accessToken = validateCleanSecretToken(args.accessToken, "accessToken");
    const refreshToken = validateCleanSecretToken(args.refreshToken, "refreshToken");
    if (!Number.isFinite(args.expiresAt) || args.expiresAt <= 0) {
      throw new Error("Invalid OAuth token expiresAt.");
    }
    const botUserId = validateNumericXId(args.botUserId, "botUserId");
    const botHandle = normalizeXHandle(args.botHandle);
    const rawScope =
      args.scope.trim() || "tweet.read tweet.write users.read offline.access";
    const scope = cleanBoundedText(rawScope, 400, "OAuth scope", 1);

    const payload: StoredOAuthTokens = {
      accessToken,
      refreshToken,
      expiresAt: Math.floor(args.expiresAt),
      scope,
      botUserId,
      botHandle,
      updatedAt: now
    };
    await upsertBotStateKey(ctx, OAUTH_TOKENS_KEY, JSON.stringify(payload), now);
    await upsertBotStateKey(ctx, "bot_user_id", botUserId, now);

    if (args.lockHolderId === undefined) {
      await deleteBotStateKey(ctx, OAUTH_REFRESH_LOCK_KEY);
    } else {
      const lockRow = await ctx.db
        .query("xBotState")
        .withIndex("by_key", (q) => q.eq("key", OAUTH_REFRESH_LOCK_KEY))
        .unique();
      if (lockRow) {
        const parsedLock = parseJsonObject<Partial<StoredOAuthRefreshLock>>(lockRow.value);
        if (!parsedLock || parsedLock.holderId === args.lockHolderId.trim()) {
          await ctx.db.delete(lockRow._id);
        }
      }
    }

    return { ok: true as const, updatedAt: now };
  }
});

export const acquireOAuthRefreshLock = internalMutation({
  args: {
    holderId: v.string(),
    ttlMs: v.number()
  },
  handler: async (ctx, args): Promise<{ acquired: boolean }> => {
    const now = Date.now();
    const holderId = cleanBoundedText(args.holderId, 128, "Lock holderId", 4);
    const rawTtl = Number.isFinite(args.ttlMs) ? Math.floor(args.ttlMs) : 30_000;
    const ttl = Math.min(60_000, Math.max(5_000, rawTtl));

    const existing = await ctx.db
      .query("xBotState")
      .withIndex("by_key", (q) => q.eq("key", OAUTH_REFRESH_LOCK_KEY))
      .unique();
    if (existing) {
      const parsed = parseJsonObject<Partial<StoredOAuthRefreshLock>>(existing.value);
      if (
        parsed &&
        typeof parsed.expiresAt === "number" &&
        Number.isFinite(parsed.expiresAt) &&
        parsed.expiresAt > now &&
        typeof parsed.holderId === "string" &&
        parsed.holderId !== holderId
      ) {
        return { acquired: false };
      }
    }

    const nextLock: StoredOAuthRefreshLock = {
      holderId,
      expiresAt: now + ttl
    };
    await upsertBotStateKey(ctx, OAUTH_REFRESH_LOCK_KEY, JSON.stringify(nextLock), now);
    return { acquired: true };
  }
});

export const releaseOAuthRefreshLock = internalMutation({
  args: {
    holderId: v.string()
  },
  handler: async (ctx, args): Promise<{ ok: true }> => {
    const holderId = args.holderId.trim();
    if (!holderId) return { ok: true as const };
    const existing = await ctx.db
      .query("xBotState")
      .withIndex("by_key", (q) => q.eq("key", OAUTH_REFRESH_LOCK_KEY))
      .unique();
    if (existing) {
      const parsed = parseJsonObject<Partial<StoredOAuthRefreshLock>>(existing.value);
      if (parsed?.holderId === holderId) {
        await ctx.db.delete(existing._id);
      }
    }
    return { ok: true as const };
  }
});

export const claimMention = internalMutation({
  args: {
    tweetId: v.string(),
    authorId: v.string(),
    authorHandle: v.string(),
    conversationId: v.optional(v.string()),
    text: v.string(),
    intent: v.string(),
    isWriteAction: v.boolean()
  },
  handler: async (
    ctx,
    args
  ): Promise<
    | { claimed: true; mentionRecordId: Id<"xBotMentions"> }
    | {
        claimed: false;
        reason: "duplicate" | "rate_limited";
        retryAfterSec?: number;
      }
  > => {
    const tweetId = validateNumericXId(args.tweetId, "tweetId");
    const authorId = validateNumericXId(args.authorId, "authorId");
    const authorHandle = normalizeXHandle(args.authorHandle);
    const conversationId = args.conversationId
      ? validateNumericXId(args.conversationId, "conversationId")
      : undefined;
    const text = cleanBoundedText(args.text, 600, "Mention text", 1);
    const intent = cleanBoundedText(args.intent, 40, "Intent", 1);

    const existing = await ctx.db
      .query("xBotMentions")
      .withIndex("by_tweetId", (q) => q.eq("tweetId", tweetId))
      .first();
    if (existing) {
      return { claimed: false, reason: "duplicate" };
    }

    const now = Date.now();
    const hourAgo = now - 3_600_000;
    const dayAgo = now - 86_400_000;

    const recentByAuthor = await ctx.db
      .query("xBotMentions")
      .withIndex("by_author_created", (q) =>
        q.eq("authorId", authorId).gt("createdAt", dayAgo)
      )
      .take(60);

    const authorAcceptedLastDay = recentByAuthor.filter(
      (r) => r.status !== "rate_limited"
    );
    const authorAcceptedLastHour = authorAcceptedLastDay.filter(
      (r) => r.createdAt > hourAgo
    );
    const authorWritesLastHour = authorAcceptedLastHour.filter(
      (r) => r.isWriteAction
    );
    const authorWritesLastDay = authorAcceptedLastDay.filter(
      (r) => r.isWriteAction
    );

    let rateLimitExceeded = false;
    let retryAfterSec = 300;

    if (authorAcceptedLastDay.length >= AUTHOR_MENTIONS_PER_DAY) {
      rateLimitExceeded = true;
      retryAfterSec = 3600;
    } else if (authorAcceptedLastHour.length >= AUTHOR_MENTIONS_PER_HOUR) {
      rateLimitExceeded = true;
      retryAfterSec = 300;
    } else {
      const globalMentionsDay = await ctx.db
        .query("xBotMentions")
        .withIndex("by_createdAt", (q) => q.gt("createdAt", dayAgo))
        .take(GLOBAL_MENTIONS_PER_DAY + 100);
      const acceptedGlobalDay = globalMentionsDay.filter(
        (r) => r.status !== "rate_limited"
      );
      if (acceptedGlobalDay.length >= GLOBAL_MENTIONS_PER_DAY) {
        rateLimitExceeded = true;
        retryAfterSec = 1800;
      }
    }

    if (!rateLimitExceeded && args.isWriteAction) {
      if (authorWritesLastDay.length >= AUTHOR_WRITES_PER_DAY) {
        rateLimitExceeded = true;
        retryAfterSec = 3600;
      } else if (authorWritesLastHour.length >= AUTHOR_WRITES_PER_HOUR) {
        rateLimitExceeded = true;
        retryAfterSec = 900;
      } else {
        const globalWritesHour = await ctx.db
          .query("xBotMentions")
          .withIndex("by_write_created", (q) =>
            q.eq("isWriteAction", true).gt("createdAt", hourAgo)
          )
          .take(GLOBAL_WRITES_PER_HOUR + 1);
        if (globalWritesHour.length >= GLOBAL_WRITES_PER_HOUR) {
          rateLimitExceeded = true;
          retryAfterSec = 600;
        } else {
          const globalWritesDay = await ctx.db
            .query("xBotMentions")
            .withIndex("by_write_created", (q) =>
              q.eq("isWriteAction", true).gt("createdAt", dayAgo)
            )
            .take(GLOBAL_WRITES_PER_DAY + 1);
          if (globalWritesDay.length >= GLOBAL_WRITES_PER_DAY) {
            rateLimitExceeded = true;
            retryAfterSec = 1800;
          }
        }
      }
    }

    if (rateLimitExceeded) {
      await ctx.db.insert("xBotMentions", {
        tweetId,
        authorId,
        authorHandle,
        conversationId,
        text,
        intent,
        isWriteAction: false,
        status: "rate_limited",
        errorMessage: "Sliding-window mention or write quota exceeded.",
        createdAt: now,
        updatedAt: now
      });
      return { claimed: false, reason: "rate_limited", retryAfterSec };
    }

    const mentionRecordId = await ctx.db.insert("xBotMentions", {
      tweetId,
      authorId,
      authorHandle,
      conversationId,
      text,
      intent,
      isWriteAction: args.isWriteAction,
      status: "processing",
      createdAt: now,
      updatedAt: now
    });

    return { claimed: true, mentionRecordId };
  }
});

export const completeMention = internalMutation({
  args: {
    mentionRecordId: v.id("xBotMentions"),
    status: v.union(
      v.literal("replied"),
      v.literal("ignored"),
      v.literal("rate_limited"),
      v.literal("error"),
      v.literal("dry_run")
    ),
    replyTweetId: v.optional(v.string()),
    replyText: v.optional(v.string()),
    createdEntityType: v.optional(
      v.union(
        v.literal("meetup"),
        v.literal("table_drop"),
        v.literal("place_request"),
        v.literal("app_feedback")
      )
    ),
    createdEntityId: v.optional(v.string()),
    errorMessage: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.mentionRecordId);
    if (!existing) {
      return { updated: false };
    }
    const replyTweetId = args.replyTweetId
      ? validateNumericXId(args.replyTweetId, "replyTweetId")
      : undefined;
    const replyText = args.replyText
      ? cleanBoundedText(args.replyText, 400, "replyText", 0)
      : undefined;
    const errorMessage = args.errorMessage
      ? cleanBoundedText(args.errorMessage, 240, "errorMessage", 0)
      : undefined;

    await ctx.db.patch(args.mentionRecordId, {
      status: args.status,
      ...(replyTweetId ? { replyTweetId } : {}),
      ...(replyText !== undefined ? { replyText } : {}),
      ...(args.createdEntityType
        ? { createdEntityType: args.createdEntityType }
        : {}),
      ...(args.createdEntityId ? { createdEntityId: args.createdEntityId } : {}),
      ...(errorMessage !== undefined ? { errorMessage } : {}),
      updatedAt: Date.now()
    });
    return { updated: true };
  }
});

export const createMeetupFromX = internalMutation({
  args: {
    xAuthorId: v.string(),
    xHandle: v.string(),
    sourceTweetId: v.string(),
    sourceTweetUrl: v.optional(v.string()),
    title: v.string(),
    venueId: v.optional(v.string()),
    venueName: v.string(),
    neighborhood: v.string(),
    startsAtIso: v.string(),
    dateGroup: v.string(),
    timeLabel: v.string(),
    seatsTotal: v.number(),
    bookingMode: v.union(
      v.literal("standard"),
      v.literal("host_first_table"),
      v.literal("host_eatclub")
    ),
    dealNote: v.optional(v.string()),
    description: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const xAuthorId = validateNumericXId(args.xAuthorId, "xAuthorId");
    const xHandle = normalizeXHandle(args.xHandle);
    const sourceTweetId = validateNumericXId(args.sourceTweetId, "sourceTweetId");
    const sourceTweetUrl = sanitizeSourceTweetUrl(
      args.sourceTweetUrl,
      xHandle,
      sourceTweetId
    );

    const existingByTweet = await ctx.db
      .query("meetups")
      .withIndex("by_sourceTweetId", (q) => q.eq("sourceTweetId", sourceTweetId))
      .first();
    if (existingByTweet) {
      return {
        meetupId: String(existingByTweet._id),
        alreadyExisted: true,
        url: `https://wheresgood.food/?tab=meetups&table=${encodeURIComponent(String(existingByTweet._id))}`
      };
    }

    const activeByAuthor = await ctx.db
      .query("meetups")
      .withIndex("by_xAuthorId", (q) => q.eq("xAuthorId", xAuthorId))
      .take(15);
    const activeCount = activeByAuthor.filter(
      (m) => m.status !== "cancelled"
    ).length;
    if (activeCount >= MAX_X_HOSTED_MEETUPS) {
      throw new Error(
        `Limit reached (${MAX_X_HOSTED_MEETUPS} active X-hosted group tables per account).`
      );
    }

    const startsAtIso = validateStartsAtIso(args.startsAtIso);
    const seatsTotal = validateSeatsTotal(args.seatsTotal);
    const title = cleanBoundedText(args.title, 100, "Title");
    const venueName = cleanBoundedText(args.venueName, 120, "Venue name");
    const neighborhood = cleanBoundedText(args.neighborhood, 80, "Neighborhood");
    const dateGroup = cleanBoundedText(args.dateGroup, 40, "Date group");
    const timeLabel = cleanBoundedText(args.timeLabel, 40, "Time label");
    const description = args.description
      ? cleanBoundedText(args.description, 400, "Description", 0)
      : `Hosted by ${xHandle} via @wheresgoodfood on X.`;
    const dealNote = args.dealNote
      ? cleanBoundedText(args.dealNote, 120, "Deal note", 0)
      : args.bookingMode === "host_first_table"
        ? "Host First Table (50% off food for up to 4 guests)."
        : args.bookingMode === "host_eatclub"
          ? "Host EatClub off-peak deal table."
          : undefined;
    const venueId = args.venueId
      ? cleanBoundedText(args.venueId, 80, "venueId", 1)
      : undefined;

    const sourceLabel =
      args.bookingMode === "host_first_table"
        ? "Host First Table · 50% Off (X)"
        : args.bookingMode === "host_eatclub"
          ? "Host EatClub Table (X)"
          : "Community Table (via X)";

    const now = Date.now();
    const meetupId = await ctx.db.insert("meetups", {
      hostName: `${xHandle} (via X)`,
      venueId,
      venueName,
      neighborhood,
      title,
      description,
      startsAtIso,
      dateGroup,
      timeLabel,
      seatsTotal,
      bookingMode: args.bookingMode,
      dealNote,
      externalUrl: sourceTweetUrl,
      sourceLabel,
      isOfficialSideEvent: false,
      xAuthorId,
      sourceTweetId,
      status: "active",
      createdAt: now
    });

    await ctx.db.insert("meetupCounts", {
      meetupKey: String(meetupId),
      goingCount: 1,
      interestedCount: 0,
      backfillState: "ready",
      backfillCursor: null,
      goingDelta: 0,
      interestedDelta: 0,
      updatedAt: now
    });

    return {
      meetupId: String(meetupId),
      alreadyExisted: false,
      url: `https://wheresgood.food/?tab=meetups&table=${encodeURIComponent(String(meetupId))}`
    };
  }
});

export const createTableDropFromX = internalMutation({
  args: {
    xAuthorId: v.string(),
    xHandle: v.string(),
    sourceTweetId: v.string(),
    area: v.string(),
    lookingFor: v.string(),
    preferredCuisines: v.array(v.string()),
    timeWindow: v.string(),
    groupSize: v.number(),
    budgetTier: v.union(v.literal("$"), v.literal("$$"), v.literal("$$$")),
    dietary: v.string(),
    firstTableOptIn: v.boolean(),
    vibeNote: v.string(),
    researchTrack: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const xAuthorId = validateNumericXId(args.xAuthorId, "xAuthorId");
    const xHandle = normalizeXHandle(args.xHandle);
    const sourceTweetId = validateNumericXId(args.sourceTweetId, "sourceTweetId");

    if (
      !Number.isInteger(args.groupSize) ||
      args.groupSize < 2 ||
      args.groupSize > 12
    ) {
      throw new Error("Group size must be an integer between 2 and 12.");
    }

    const preferredCuisines = args.preferredCuisines
      .slice(0, 8)
      .map((c) => cleanBoundedText(c, 40, "cuisine", 1));
    if (preferredCuisines.length === 0) {
      throw new Error("Select at least one cuisine preference.");
    }

    const timeWindow = cleanBoundedText(args.timeWindow, 80, "timeWindow");
    const area = cleanBoundedText(args.area, 80, "area");
    const lookingFor = cleanBoundedText(args.lookingFor, 100, "lookingFor");
    const dietary = cleanBoundedText(args.dietary, 80, "dietary");
    const vibeNote = args.vibeNote
      ? cleanBoundedText(args.vibeNote, 240, "vibeNote", 0)
      : "Created via @wheresgoodfood on X.";
    const researchTrack = validateResearchTrack(args.researchTrack);
    const socials = sanitizeProfileSocials({
      xHandle,
      researchTrack
    });

    const payload = {
      displayName: xHandle,
      handle: xHandle,
      area,
      lookingFor,
      preferredCuisines,
      timeWindow,
      groupSize: args.groupSize,
      budgetTier: args.budgetTier,
      dietary,
      firstTableOptIn: Boolean(args.firstTableOptIn),
      vibeNote,
      researchTrack,
      socials,
      xAuthorId,
      sourceTweetId,
      createdAt: Date.now()
    };

    const existingSameWindow = await ctx.db
      .query("tableDrops")
      .withIndex("by_xAuthor_window", (q) =>
        q.eq("xAuthorId", xAuthorId).eq("timeWindow", timeWindow)
      )
      .first();

    if (existingSameWindow) {
      await ctx.db.patch(existingSameWindow._id, payload);
      return {
        dropId: String(existingSameWindow._id),
        updated: true,
        url: "https://wheresgood.food/?tab=match"
      };
    }

    const activeMine = await ctx.db
      .query("tableDrops")
      .withIndex("by_xAuthorId", (q) => q.eq("xAuthorId", xAuthorId))
      .take(MAX_X_DROPS_PER_AUTHOR + 1);
    if (activeMine.length >= MAX_X_DROPS_PER_AUTHOR) {
      throw new Error(
        `Limit reached (${MAX_X_DROPS_PER_AUTHOR} active X Table Drops per account).`
      );
    }

    const dropId = await ctx.db.insert("tableDrops", payload);
    return {
      dropId: String(dropId),
      updated: false,
      url: "https://wheresgood.food/?tab=match"
    };
  }
});

export const createPlaceRequestFromX = internalMutation({
  args: {
    city: v.string(),
    name: v.string(),
    neighborhood: v.optional(v.string()),
    cuisine: v.optional(v.string()),
    address: v.optional(v.string()),
    lat: v.optional(v.number()),
    lng: v.optional(v.number()),
    price: v.optional(v.string()),
    note: v.optional(v.string()),
    referenceUrls: v.optional(v.array(v.string())),
    sourceChannel: v.optional(
      v.union(v.literal("x"), v.literal("cli"), v.literal("web"))
    ),
    sourceTweetId: v.optional(v.string()),
    sourceTweetUrl: v.optional(v.string()),
    xAuthorId: v.optional(v.string()),
    xHandle: v.optional(v.string()),
    matchedExistingVenueId: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const city = cleanBoundedText(args.city || "sydney", 24, "city").toLowerCase();
    if (!ALLOWED_REQUEST_CITIES.has(city)) {
      throw new Error("Unsupported place request city.");
    }

    const name = cleanBoundedText(args.name, 90, "Place name", 2);
    const normalizedName = normalizePlaceName(name);
    if (normalizedName.length < 2) {
      throw new Error("Place name must contain alphanumeric characters.");
    }

    const xHandle = args.xHandle ? normalizeXHandle(args.xHandle) : "@member";
    const xAuthorId = args.xAuthorId
      ? validateNumericXId(args.xAuthorId, "xAuthorId")
      : undefined;
    const sourceTweetId = args.sourceTweetId
      ? validateNumericXId(args.sourceTweetId, "sourceTweetId")
      : undefined;
    const sourceTweetUrl =
      sourceTweetId !== undefined
        ? sanitizeSourceTweetUrl(args.sourceTweetUrl, xHandle, sourceTweetId)
        : undefined;

    if (sourceTweetId) {
      const existingByTweet = await ctx.db
        .query("placeRequests")
        .withIndex("by_sourceTweetId", (q) => q.eq("sourceTweetId", sourceTweetId))
        .first();
      if (existingByTweet) {
        return {
          requestId: String(existingByTweet._id),
          alreadyRequested: true,
          requestCount: existingByTweet.requestCount,
          status: existingByTweet.status
        };
      }
    }

    const now = Date.now();
    const candidates = await ctx.db
      .query("placeRequests")
      .withIndex("by_city_normalizedName", (q) =>
        q.eq("city", city).eq("normalizedName", normalizedName)
      )
      .take(10);
    const activeMatch = candidates.find(
      (r) => r.status === "pending" || r.status === "approved"
    );

    const referenceUrls = sanitizeReferenceHttpsUrls(args.referenceUrls);

    if (activeMatch) {
      const nextHandles = [...activeMatch.requesterHandles];
      if (
        !nextHandles.some((h) => h.toLowerCase() === xHandle.toLowerCase()) &&
        nextHandles.length < 20
      ) {
        nextHandles.push(xHandle);
      }
      const nextUrls = [...activeMatch.referenceUrls];
      for (const u of referenceUrls) {
        if (!nextUrls.includes(u) && nextUrls.length < 3) {
          nextUrls.push(u);
        }
      }
      const nextCount = activeMatch.requestCount + 1;
      await ctx.db.patch(activeMatch._id, {
        requesterHandles: nextHandles,
        referenceUrls: nextUrls,
        requestCount: nextCount,
        updatedAt: now
      });
      return {
        requestId: String(activeMatch._id),
        alreadyRequested: true,
        requestCount: nextCount,
        status: activeMatch.status
      };
    }

    const neighborhood = args.neighborhood
      ? cleanBoundedText(args.neighborhood, 60, "neighborhood", 1)
      : undefined;
    const cuisine = args.cuisine
      ? cleanBoundedText(args.cuisine, 50, "cuisine", 1)
      : undefined;
    const address = args.address
      ? cleanBoundedText(args.address, 140, "address", 1)
      : undefined;
    const note = args.note
      ? cleanBoundedText(args.note, 240, "note", 1)
      : undefined;
    const price =
      args.price && ["$", "$$", "$$$", "$$$$"].includes(args.price.trim())
        ? args.price.trim()
        : undefined;
    const lat =
      typeof args.lat === "number" &&
      Number.isFinite(args.lat) &&
      args.lat >= -90 &&
      args.lat <= 90
        ? args.lat
        : undefined;
    const lng =
      typeof args.lng === "number" &&
      Number.isFinite(args.lng) &&
      args.lng >= -180 &&
      args.lng <= 180
        ? args.lng
        : undefined;

    const requestId = await ctx.db.insert("placeRequests", {
      city,
      name,
      normalizedName,
      neighborhood,
      cuisine,
      address,
      lat,
      lng,
      price,
      note,
      referenceUrls,
      sourceChannel: args.sourceChannel ?? "x",
      sourceTweetId,
      sourceTweetUrl,
      xAuthorId,
      xHandle,
      requesterHandles: [xHandle],
      requestCount: 1,
      matchedExistingVenueId: args.matchedExistingVenueId
        ? cleanBoundedText(args.matchedExistingVenueId, 80, "matchedExistingVenueId", 1)
        : undefined,
      status: "pending",
      createdAt: now,
      updatedAt: now
    });

    return {
      requestId: String(requestId),
      alreadyRequested: false,
      requestCount: 1,
      status: "pending" as const
    };
  }
});

export const moderatePlaceRequest = internalMutation({
  args: {
    requestId: v.id("placeRequests"),
    status: v.union(
      v.literal("pending"),
      v.literal("approved"),
      v.literal("rejected"),
      v.literal("duplicate")
    ),
    matchedExistingVenueId: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db.get(args.requestId);
    if (!existing) {
      throw new Error("Place request not found.");
    }
    await ctx.db.patch(args.requestId, {
      status: args.status,
      ...(args.matchedExistingVenueId
        ? {
            matchedExistingVenueId: cleanBoundedText(
              args.matchedExistingVenueId,
              80,
              "matchedExistingVenueId",
              1
            )
          }
        : {}),
      updatedAt: Date.now()
    });
    return { updated: true, status: args.status };
  }
});

export const createAppFeedbackFromX = internalMutation({
  args: {
    feedbackKey: v.string(),
    category: v.union(
      v.literal("bug"),
      v.literal("feature"),
      v.literal("wrong_info"),
      v.literal("ux")
    ),
    title: v.string(),
    details: v.string(),
    city: v.union(v.literal("sydney"), v.literal("melbourne")),
    xAuthorId: v.string(),
    xHandle: v.string(),
    sourceTweetId: v.string(),
    sourceTweetUrl: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const feedbackKey = validateFeedbackKey(args.feedbackKey);
    const category = validateFeedbackCategory(args.category);
    const xAuthorId = validateNumericXId(args.xAuthorId, "xAuthorId");
    const xHandle = normalizeXHandle(args.xHandle);
    const sourceTweetId = validateNumericXId(args.sourceTweetId, "sourceTweetId");
    const sourceTweetUrl = sanitizeSourceTweetUrl(
      args.sourceTweetUrl,
      xHandle,
      sourceTweetId
    );
    const title = cleanBoundedText(args.title, 120, "Feedback title", 4);
    const details = cleanFeedbackDetails(args.details, 2000, 10);

    const existingByTweet = await ctx.db
      .query("userFeedback")
      .withIndex("by_sourceTweetId", (q) => q.eq("sourceTweetId", sourceTweetId))
      .first();
    if (existingByTweet) {
      return {
        feedbackKey: existingByTweet.feedbackKey,
        status: existingByTweet.status,
        alreadyRecorded: true,
        ...(existingByTweet.prNumber ? { prNumber: existingByTweet.prNumber } : {}),
        ...(existingByTweet.prUrl ? { prUrl: existingByTweet.prUrl } : {})
      };
    }

    const existingByKey = await ctx.db
      .query("userFeedback")
      .withIndex("by_feedbackKey", (q) => q.eq("feedbackKey", feedbackKey))
      .unique();
    if (existingByKey) {
      return {
        feedbackKey: existingByKey.feedbackKey,
        status: existingByKey.status,
        alreadyRecorded: true,
        ...(existingByKey.prNumber ? { prNumber: existingByKey.prNumber } : {}),
        ...(existingByKey.prUrl ? { prUrl: existingByKey.prUrl } : {})
      };
    }

    const now = Date.now();
    const hourAgo = now - 3_600_000;
    const recent = await ctx.db
      .query("userFeedback")
      .withIndex("by_createdAt", (q) => q.gt("createdAt", hourAgo))
      .take(26);
    if (recent.length >= 25) {
      throw new Error("Feedback queue is busy right now. Please try again shortly.");
    }

    await ctx.db.insert("userFeedback", {
      feedbackKey,
      category,
      title,
      details,
      city: args.city,
      activeTab: "x-mention",
      pagePath: "/x-mention",
      authorHandle: xHandle,
      sourceTweetId,
      sourceTweetUrl,
      status: "queued",
      createdAt: now
    });

    void xAuthorId;
    return {
      feedbackKey,
      status: "queued" as const,
      alreadyRecorded: false
    };
  }
});

export const attachAppFeedbackPrFromX = internalMutation({
  args: {
    feedbackKey: v.string(),
    prNumber: v.number(),
    prUrl: v.string(),
    branchName: v.string()
  },
  handler: async (ctx, args) => {
    const feedbackKey = validateFeedbackKey(args.feedbackKey);
    if (!Number.isSafeInteger(args.prNumber) || args.prNumber <= 0) {
      throw new Error("Invalid pull request number.");
    }
    const prUrl = validateFeedbackPrUrl(args.prUrl);
    const branchName = validateFeedbackBranchName(args.branchName);

    const row = await ctx.db
      .query("userFeedback")
      .withIndex("by_feedbackKey", (q) => q.eq("feedbackKey", feedbackKey))
      .unique();
    if (!row) {
      throw new Error("Feedback entry not found.");
    }

    await ctx.db.patch(row._id, {
      status: "pr_opened",
      prNumber: args.prNumber,
      prUrl,
      branchName
    });
    return {
      updated: true,
      feedbackKey,
      status: "pr_opened" as const,
      prNumber: args.prNumber,
      prUrl
    };
  }
});

export const listPlaceRequestsPublic = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("placeRequests")
      .withIndex("by_createdAt")
      .order("desc")
      .take(100);
    return rows
      .filter((r) => r.status === "pending" || r.status === "approved")
      .slice(0, 50)
      .map((r) => ({
        id: String(r._id),
        city: r.city,
        name: r.name,
        neighborhood: r.neighborhood,
        cuisine: r.cuisine,
        price: r.price,
        requestCount: r.requestCount,
        status: r.status as "pending" | "approved",
        createdAt: r.createdAt
      }));
  }
});
