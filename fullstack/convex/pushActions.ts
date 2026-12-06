"use node";

import * as webpush from "web-push";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

export const sendPushToUsers = internalAction({
  args: {
    userIds: v.array(v.id("users")),
    title: v.string(),
    body: v.string(),
    url: v.string(),
    tag: v.string()
  },
  handler: async (ctx, args) => {
    const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
    const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
    const subject =
      process.env.VAPID_SUBJECT?.trim() || "mailto:hello@wheresgood.food";

    if (!publicKey || !privateKey || args.userIds.length === 0) {
      return { sent: 0, expired: 0 };
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);

    const subs = await ctx.runQuery(internal.push.getSubscriptionsForUsers, {
      userIds: args.userIds
    });
    if (subs.length === 0) {
      return { sent: 0, expired: 0 };
    }

    const payload = JSON.stringify({
      title: args.title.slice(0, 100),
      body: args.body.slice(0, 240),
      url: args.url.startsWith("/") ? args.url : "/?tab=meetups",
      tag: args.tag.slice(0, 64)
    });

    let sent = 0;
    let expired = 0;

    for (const sub of subs) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth
            }
          },
          payload,
          { TTL: 3600 }
        );
        sent += 1;
      } catch (err: unknown) {
        const statusCode =
          typeof err === "object" &&
          err !== null &&
          "statusCode" in err &&
          typeof (err as { statusCode?: unknown }).statusCode === "number"
            ? (err as { statusCode: number }).statusCode
            : 0;
        if (statusCode === 404 || statusCode === 410) {
          await ctx.runMutation(internal.push.deleteExpiredSubscription, {
            subscriptionId: sub._id
          });
          expired += 1;
        }
      }
    }

    return { sent, expired };
  }
});
