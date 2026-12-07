"use node";

import * as webpush from "web-push";
import { internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";

async function deliverPushToUsers(
  ctx: ActionCtx,
  args: {
    userIds: Id<"users">[];
    title: string;
    body: string;
    url: string;
    tag: string;
  }
): Promise<{ sent: number; expired: number }> {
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
    url:
      args.url.startsWith("/") && !args.url.startsWith("//")
        ? args.url
        : "/?tab=meetups",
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

export const sendPushToUsers = internalAction({
  args: {
    userIds: v.array(v.id("users")),
    title: v.string(),
    body: v.string(),
    url: v.string(),
    tag: v.string()
  },
  returns: v.object({ sent: v.number(), expired: v.number() }),
  handler: async (
    ctx,
    args
  ): Promise<{ sent: number; expired: number }> => {
    return await deliverPushToUsers(ctx, args);
  }
});

export const sendUpcomingBookingReminders = internalAction({
  args: {},
  returns: v.object({ checked: v.number(), remindersSent: v.number() }),
  handler: async (
    ctx
  ): Promise<{ checked: number; remindersSent: number }> => {
    const due = await ctx.runQuery(
      internal.saved.listDueBookingReminders,
      {}
    );
    let remindersSent = 0;

    for (const item of due) {
      const claimed = await ctx.runMutation(
        internal.saved.markBookingReminderSent,
        { bookingDocId: item.bookingDocId, window: item.window }
      );
      if (!claimed.marked) continue;

      const timePart = item.dateTimeLocal.split("T")[1] || "";
      const title =
        item.window === "30m"
          ? `Starting in ~30m: ${item.venueName}`
          : `Dinner in ~2 hours: ${item.venueName}`;
      const body = `${item.guests}p reservation at ${item.venueName} (${item.neighborhood})${timePart ? ` · ${timePart}` : ""}.`;
      const basePath = item.city === "melbourne" ? "/melbourne" : "/";
      const url = `${basePath}?venue=${encodeURIComponent(item.venueId)}`;

      await deliverPushToUsers(ctx, {
        userIds: [item.userId],
        title,
        body,
        url,
        tag: `booking-${item.window}-${item.bookingKey}`
      });
      remindersSent += 1;
    }

    return { checked: due.length, remindersSent };
  }
});
