import {
  internalMutation,
  internalQuery,
  mutation,
  query
} from "./_generated/server";
import { v } from "convex/values";
import { getActiveAuthUserId } from "./authHelpers";
import { cleanBoundedText } from "./validation";

const ALLOWED_PUSH_EXACT_HOSTS = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "web.push.apple.com",
  "updates.push.services.mozilla.com"
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
  ".push.apple.com",
  ".push.services.mozilla.com",
  ".notify.windows.com",
  ".push.samsungosp.com"
];

function validatePushEndpoint(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) {
    throw new Error("Invalid push subscription endpoint.");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid push subscription endpoint URL.");
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    throw new Error("Push subscription must use HTTPS.");
  }
  const host = parsed.hostname.toLowerCase();
  const allowed =
    ALLOWED_PUSH_EXACT_HOSTS.has(host) ||
    ALLOWED_PUSH_HOST_SUFFIXES.some((sfx) => host.endsWith(sfx));
  if (!allowed) {
    throw new Error("Unsupported browser push service endpoint.");
  }
  return parsed.toString();
}

function validateBase64UrlKey(raw: string, label: string): string {
  const trimmed = raw.trim();
  if (!/^[A-Za-z0-9_-]{16,180}={0,2}$/.test(trimmed)) {
    throw new Error(`Invalid push ${label} key.`);
  }
  return trimmed;
}

export const vapidPublicKey = query({
  args: {},
  handler: async () => {
    const publicKey = process.env.VAPID_PUBLIC_KEY?.trim() || null;
    const configured = Boolean(
      publicKey && process.env.VAPID_PRIVATE_KEY?.trim()
    );
    return {
      configured,
      publicKey: configured ? publicKey : null
    };
  }
});

export const myPushStatus = query({
  args: {},
  handler: async (ctx) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return { enabled: false, deviceCount: 0 };
    const rows = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(10);
    return {
      enabled: rows.length > 0,
      deviceCount: rows.length
    };
  }
});

export const saveSubscription = mutation({
  args: {
    endpoint: v.string(),
    p256dh: v.string(),
    auth: v.string(),
    userAgent: v.optional(v.string())
  },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) {
      throw new Error("Sign in to enable lock-screen table alerts.");
    }
    const endpoint = validatePushEndpoint(args.endpoint);
    const p256dh = validateBase64UrlKey(args.p256dh, "p256dh");
    const auth = validateBase64UrlKey(args.auth, "auth");
    const userAgent = args.userAgent
      ? cleanBoundedText(args.userAgent, 160, "userAgent", 0)
      : undefined;
    const now = Date.now();

    const existing = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_endpoint", (q) => q.eq("endpoint", endpoint))
      .first();

    if (existing) {
      await ctx.db.patch(existing._id, {
        userId,
        p256dh,
        auth,
        userAgent,
        createdAt: now
      });
      return { saved: true };
    }

    const mine = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(10);

    // Keep at most 5 devices per user; evict oldest when full
    if (mine.length >= 5) {
      const oldest = [...mine].sort((a, b) => a.createdAt - b.createdAt)[0];
      if (oldest) {
        await ctx.db.delete(oldest._id);
      }
    }

    await ctx.db.insert("pushSubscriptions", {
      userId,
      endpoint,
      p256dh,
      auth,
      userAgent,
      createdAt: now
    });
    return { saved: true };
  }
});

export const removeSubscription = mutation({
  args: { endpoint: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const userId = await getActiveAuthUserId(ctx);
    if (!userId) return { removed: 0 };

    if (args.endpoint) {
      const existing = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_endpoint", (q) => q.eq("endpoint", args.endpoint!.trim()))
        .first();
      if (existing && existing.userId === userId) {
        await ctx.db.delete(existing._id);
        return { removed: 1 };
      }
      return { removed: 0 };
    }

    const mine = await ctx.db
      .query("pushSubscriptions")
      .withIndex("by_userId", (q) => q.eq("userId", userId))
      .take(10);
    for (const row of mine) {
      await ctx.db.delete(row._id);
    }
    return { removed: mine.length };
  }
});

export const getSubscriptionsForUsers = internalQuery({
  args: { userIds: v.array(v.id("users")) },
  handler: async (ctx, args) => {
    const out = [];
    const seen = new Set<string>();
    for (const uid of args.userIds.slice(0, 30)) {
      const key = String(uid);
      if (seen.has(key)) continue;
      seen.add(key);
      const rows = await ctx.db
        .query("pushSubscriptions")
        .withIndex("by_userId", (q) => q.eq("userId", uid))
        .take(5);
      for (const r of rows) {
        out.push({
          _id: r._id,
          endpoint: r.endpoint,
          p256dh: r.p256dh,
          auth: r.auth
        });
      }
    }
    return out;
  }
});

export const deleteExpiredSubscription = internalMutation({
  args: { subscriptionId: v.id("pushSubscriptions") },
  handler: async (ctx, args) => {
    const doc = await ctx.db.get(args.subscriptionId);
    if (doc) {
      await ctx.db.delete(args.subscriptionId);
    }
  }
});
