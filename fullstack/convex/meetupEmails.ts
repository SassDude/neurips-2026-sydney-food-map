"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import {
  escapeHtmlBasic,
  isValidResendApiKey,
  resolveResendFromAddress
} from "./validation";

const RESEND_TIMEOUT_MS = 10_000;

async function sendResendEmail(args: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<boolean> {
  if (!isValidResendApiKey(process.env.RESEND_API_KEY)) {
    return false;
  }
  const apiKey = process.env.RESEND_API_KEY!.trim();
  const from = resolveResendFromAddress(process.env.RESEND_EMAIL_DOMAIN);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from,
        to: [args.to],
        subject: args.subject,
        html: args.html,
        text: args.text
      }),
      signal: controller.signal
    });
    return resp.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

function buildTableInviteUrl(meetupId: string, venueId?: string): string {
  const qs = new URLSearchParams({ tab: "meetups", table: meetupId });
  if (venueId) qs.set("venue", venueId);
  return `https://wheresgood.food/?${qs.toString()}`;
}

function buildBrandedEmailHtml(args: {
  badge: string;
  heading: string;
  intro: string;
  details: Array<[string, string]>;
  note?: string;
  ctaLabel?: string;
  ctaUrl?: string;
}): string {
  const safeBadge = escapeHtmlBasic(args.badge);
  const safeHeading = escapeHtmlBasic(args.heading);
  const safeIntro = escapeHtmlBasic(args.intro);
  const rowsHtml = args.details
    .map(
      ([k, val]) =>
        `<tr><td style="padding:5px 0;font-size:12px;font-weight:700;color:#4E5E55;width:96px;vertical-align:top;">${escapeHtmlBasic(k)}</td><td style="padding:5px 0;font-size:13px;color:#141B17;">${escapeHtmlBasic(val)}</td></tr>`
    )
    .join("");
  const noteHtml = args.note
    ? `<div style="margin-top:14px;background:#F6F9F7;border:1px solid #D1DDD5;border-radius:10px;padding:12px 14px;font-size:13px;color:#141B17;"><strong>Host arrival note:</strong> ${escapeHtmlBasic(args.note)}</div>`
    : "";
  const ctaHtml =
    args.ctaLabel && args.ctaUrl
      ? `<div style="margin-top:18px;"><a href="${escapeHtmlBasic(args.ctaUrl)}" style="display:inline-block;background:#141B17;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:700;padding:10px 18px;border-radius:10px;">${escapeHtmlBasic(args.ctaLabel)}</a></div>`
      : "";

  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#EFF3F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#141B17;">
  <div style="max-width:500px;margin:0 auto;background:#FFFFFF;border:1px solid #D1DDD5;border-radius:16px;padding:26px;">
    <div style="font-size:15px;font-weight:700;letter-spacing:-0.01em;margin-bottom:10px;">
      wheresgood<span style="color:#C8286B;">.food</span>
      <span style="margin-left:8px;font-size:11px;font-weight:700;color:#C8286B;text-transform:uppercase;">${safeBadge}</span>
    </div>
    <h1 style="margin:0 0 8px;font-size:20px;line-height:1.25;color:#141B17;">${safeHeading}</h1>
    <p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#4E5E55;">${safeIntro}</p>
    <table style="width:100%;border-collapse:collapse;background:#F6F9F7;border:1px solid #D1DDD5;border-radius:12px;padding:12px;">
      <tbody>${rowsHtml}</tbody>
    </table>
    ${noteHtml}
    ${ctaHtml}
    <p style="margin:18px 0 0;font-size:11px;line-height:1.5;color:#6A7B71;">
      If your plans change, update your RSVP on wheresgood.food so another diner can take your seat.
    </p>
  </div>
</body>
</html>`;
}

export const sendRsvpConfirmationEmail = internalAction({
  args: {
    meetupId: v.id("meetups"),
    userId: v.id("users")
  },
  handler: async (ctx, args) => {
    const data = await ctx.runQuery(internal.meetups.getRsvpEmailContext, {
      meetupId: args.meetupId,
      userId: args.userId
    });
    if (!data || !data.recipientEmail) return { sent: false };

    const inviteUrl = buildTableInviteUrl(String(args.meetupId), data.venueId);
    const html = buildBrandedEmailHtml({
      badge: "Table Confirmed",
      heading: `You're in: ${data.title}`,
      intro: `Your seat is confirmed at ${data.venueName} (${data.neighborhood}).`,
      details: [
        ["When", `${data.dateGroup} at ${data.timeLabel}`],
        ["Venue", `${data.venueName} (${data.neighborhood})`],
        ["Host", data.hostName],
        ["Type", data.sourceLabel]
      ],
      note: data.guestNote,
      ctaLabel: "Open Table & Chat",
      ctaUrl: inviteUrl
    });
    const text = `You're confirmed for ${data.title} at ${data.venueName} (${data.neighborhood}) on ${data.dateGroup} at ${data.timeLabel}. Hosted by ${data.hostName}.${data.guestNote ? `\n\nHost arrival note: ${data.guestNote}` : ""}\n\nOpen table: ${inviteUrl}`;

    const ok = await sendResendEmail({
      to: data.recipientEmail,
      subject: `Confirmed: ${data.title} (${data.dateGroup} ${data.timeLabel})`,
      html,
      text
    });
    return { sent: ok };
  }
});

export const sendTableCancelledEmails = internalAction({
  args: {
    meetupId: v.string(),
    title: v.string(),
    venueName: v.string(),
    neighborhood: v.string(),
    dateGroup: v.string(),
    timeLabel: v.string(),
    hostName: v.string(),
    recipientEmails: v.array(v.string())
  },
  handler: async (_ctx, args) => {
    let sent = 0;
    const html = buildBrandedEmailHtml({
      badge: "Table Cancelled",
      heading: `Cancelled: ${args.title}`,
      intro: `${args.hostName} had to cancel this group table so you don't make the trip.`,
      details: [
        ["Original Time", `${args.dateGroup} at ${args.timeLabel}`],
        ["Venue", `${args.venueName} (${args.neighborhood})`],
        ["Host", args.hostName]
      ],
      ctaLabel: "Find Another Open Table",
      ctaUrl: "https://wheresgood.food/?tab=meetups"
    });
    const text = `${args.hostName} cancelled "${args.title}" at ${args.venueName} (${args.dateGroup} at ${args.timeLabel}). Browse other open tables at https://wheresgood.food/?tab=meetups`;

    for (const email of args.recipientEmails.slice(0, 25)) {
      const ok = await sendResendEmail({
        to: email,
        subject: `Cancelled: ${args.title} at ${args.venueName}`,
        html,
        text
      });
      if (ok) sent += 1;
    }
    return { sent };
  }
});

export const sendUpcomingTableReminders = internalAction({
  args: {},
  handler: async (ctx) => {
    const dueTables = await ctx.runQuery(
      internal.meetups.listMeetupsDueForReminder,
      {}
    );
    let tablesNotified = 0;
    let emailsSent = 0;

    for (const table of dueTables) {
      // Mark first so a retry never double-emails guests
      const claimed = await ctx.runMutation(
        internal.meetups.markMeetupReminderSent,
        { meetupId: table.meetupId }
      );
      if (!claimed.marked) continue;

      const inviteUrl = buildTableInviteUrl(
        String(table.meetupId),
        table.venueId
      );
      const html = buildBrandedEmailHtml({
        badge: "Starting Soon",
        heading: `Reminder: ${table.title}`,
        intro: `Your group table starts soon at ${table.venueName} (${table.neighborhood}).`,
        details: [
          ["When", `${table.dateGroup} at ${table.timeLabel}`],
          ["Venue", `${table.venueName} (${table.neighborhood})`],
          ["Host", table.hostName],
          ["Type", table.sourceLabel]
        ],
        note: table.guestNote,
        ctaLabel: "Open Table, Map & Chat",
        ctaUrl: inviteUrl
      });
      const text = `Reminder: ${table.title} at ${table.venueName} (${table.neighborhood}) on ${table.dateGroup} at ${table.timeLabel}. Hosted by ${table.hostName}.${table.guestNote ? `\n\nHost arrival note: ${table.guestNote}` : ""}\n\nOpen table: ${inviteUrl}`;

      for (const email of table.recipientEmails.slice(0, 25)) {
        const ok = await sendResendEmail({
          to: email,
          subject: `Starting soon: ${table.title} at ${table.venueName}`,
          html,
          text
        });
        if (ok) emailsSent += 1;
      }
      tablesNotified += 1;
    }

    return { tablesNotified, emailsSent };
  }
});

export const sendWaitlistSeatOpenedEmails = internalAction({
  args: {
    meetupId: v.id("meetups"),
    excludeUserId: v.optional(v.id("users"))
  },
  handler: async (ctx, args) => {
    const data = await ctx.runQuery(internal.meetups.getWaitlistEmailContext, {
      meetupId: args.meetupId,
      excludeUserId: args.excludeUserId
    });
    if (!data || data.recipientEmails.length === 0) {
      return { sent: 0 };
    }

    const inviteUrl = buildTableInviteUrl(String(args.meetupId), data.venueId);
    const seatWord = data.seatsRemaining === 1 ? "seat" : "seats";
    const html = buildBrandedEmailHtml({
      badge: "Seat Opened",
      heading: `A seat just opened: ${data.title}`,
      intro: `Good news — ${data.seatsRemaining} ${seatWord} just opened up at ${data.venueName} (${data.neighborhood}). Claim it before someone else does.`,
      details: [
        ["When", `${data.dateGroup} at ${data.timeLabel}`],
        ["Venue", `${data.venueName} (${data.neighborhood})`],
        ["Host", data.hostName],
        ["Type", data.sourceLabel]
      ],
      ctaLabel: "Claim Open Seat",
      ctaUrl: inviteUrl
    });
    const text = `A seat just opened for ${data.title} at ${data.venueName} (${data.neighborhood}) on ${data.dateGroup} at ${data.timeLabel}. Hosted by ${data.hostName}.\n\nClaim the open seat: ${inviteUrl}`;

    let sent = 0;
    for (const email of data.recipientEmails.slice(0, 20)) {
      const ok = await sendResendEmail({
        to: email,
        subject: `Seat opened: ${data.title} (${data.dateGroup} ${data.timeLabel})`,
        html,
        text
      });
      if (ok) sent += 1;
    }
    return { sent };
  }
});
