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

interface ResendAttachment {
  filename: string;
  content: string;
  content_type?: string;
}

async function sendResendEmail(args: {
  to: string;
  subject: string;
  html: string;
  text: string;
  attachments?: ResendAttachment[];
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
        text: args.text,
        ...(args.attachments && args.attachments.length > 0
          ? { attachments: args.attachments }
          : {})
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

function formatUtcIcsStamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function escapeIcsText(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function buildRsvpIcsAttachment(args: {
  meetupId: string;
  title: string;
  venueName: string;
  neighborhood: string;
  startsAtIso: string;
  hostName: string;
  guestNote?: string;
  inviteUrl: string;
}): ResendAttachment {
  const parsed = Date.parse(args.startsAtIso);
  const startMs = Number.isFinite(parsed) ? parsed : Date.now();
  const endMs = startMs + 120 * 60_000;
  const details = [
    `Hosted by ${args.hostName} on wheresgood.food`,
    args.guestNote ? `Arrival note: ${args.guestNote}` : "",
    `Table & chat: ${args.inviteUrl}`
  ]
    .filter(Boolean)
    .join("\n");

  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//wheresgood.food//Group Table//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${args.meetupId}@wheresgood.food`,
    `DTSTAMP:${formatUtcIcsStamp(Date.now())}`,
    `DTSTART:${formatUtcIcsStamp(startMs)}`,
    `DTEND:${formatUtcIcsStamp(endMs)}`,
    `SUMMARY:${escapeIcsText(args.title)}`,
    `LOCATION:${escapeIcsText(`${args.venueName}, ${args.neighborhood}`)}`,
    `DESCRIPTION:${escapeIcsText(details)}`,
    `URL:${args.inviteUrl}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT2H",
    `DESCRIPTION:${escapeIcsText(`${args.title} at ${args.venueName} starts in 2 hours`)}`,
    "END:VALARM",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT30M",
    `DESCRIPTION:${escapeIcsText(`${args.title} at ${args.venueName} starts in 30 minutes`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ].join("\r\n");

  const safeSlug =
    args.venueName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 40) || "table";

  return {
    filename: `wheresgood-${safeSlug}.ics`,
    content: Buffer.from(ics, "utf8").toString("base64"),
    content_type: "text/calendar; charset=utf-8; method=PUBLISH"
  };
}

function buildTableInvitePath(meetupId: string, venueId?: string): string {
  const qs = new URLSearchParams({ tab: "meetups", table: meetupId });
  if (venueId) qs.set("venue", venueId);
  return `/?${qs.toString()}`;
}

function buildTableInviteUrl(meetupId: string, venueId?: string): string {
  return `https://wheresgood.food${buildTableInvitePath(meetupId, venueId)}`;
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
      Calendar invite (.ics) attached with built-in 2-hour and 30-minute phone reminders. If your plans change, update your RSVP on wheresgood.food so another diner can take your seat.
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
    const icsAttachment = buildRsvpIcsAttachment({
      meetupId: String(args.meetupId),
      title: data.title,
      venueName: data.venueName,
      neighborhood: data.neighborhood,
      startsAtIso: data.startsAtIso,
      hostName: data.hostName,
      guestNote: data.guestNote,
      inviteUrl
    });

    const html = buildBrandedEmailHtml({
      badge: "Table Confirmed",
      heading: `You're in: ${data.title}`,
      intro: `Your seat is confirmed at ${data.venueName} (${data.neighborhood}). Tap the attached calendar invite to get automatic 2h and 30m phone alerts.`,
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
    const text = `You're confirmed for ${data.title} at ${data.venueName} (${data.neighborhood}) on ${data.dateGroup} at ${data.timeLabel}. Hosted by ${data.hostName}.${data.guestNote ? `\n\nHost arrival note: ${data.guestNote}` : ""}\n\nA calendar invite (.ics) with 2h and 30m reminders is attached.\nOpen table: ${inviteUrl}`;

    const ok = await sendResendEmail({
      to: data.recipientEmail,
      subject: `Confirmed: ${data.title} (${data.dateGroup} ${data.timeLabel})`,
      html,
      text,
      attachments: [icsAttachment]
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
    recipientEmails: v.array(v.string()),
    recipientUserIds: v.optional(v.array(v.id("users")))
  },
  handler: async (ctx, args) => {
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

    if (args.recipientUserIds && args.recipientUserIds.length > 0) {
      await ctx.runAction(internal.pushActions.sendPushToUsers, {
        userIds: args.recipientUserIds,
        title: `Cancelled: ${args.title}`,
        body: `${args.hostName} cancelled the table at ${args.venueName} (${args.dateGroup} ${args.timeLabel}).`,
        url: "/?tab=meetups",
        tag: `cancel-${args.meetupId}`
      });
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
      const claimed = await ctx.runMutation(
        internal.meetups.markMeetupReminderSent,
        { meetupId: table.meetupId }
      );
      if (!claimed.marked) continue;

      const invitePath = buildTableInvitePath(
        String(table.meetupId),
        table.venueId
      );
      const inviteUrl = `https://wheresgood.food${invitePath}`;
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

      if (table.recipientUserIds.length > 0) {
        await ctx.runAction(internal.pushActions.sendPushToUsers, {
          userIds: table.recipientUserIds,
          title: `Starting soon: ${table.venueName}`,
          body: `${table.title} at ${table.timeLabel}${table.guestNote ? ` · ${table.guestNote}` : ""}`,
          url: invitePath,
          tag: `reminder-${String(table.meetupId)}`
        });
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
  handler: async (
    ctx,
    args
  ): Promise<{ sent: number; pushSent: number }> => {
    const data = await ctx.runQuery(internal.meetups.getWaitlistEmailContext, {
      meetupId: args.meetupId,
      excludeUserId: args.excludeUserId
    });
    if (
      !data ||
      (data.recipientEmails.length === 0 && data.recipientUserIds.length === 0)
    ) {
      return { sent: 0, pushSent: 0 };
    }

    const shortPath = `/t/${encodeURIComponent(String(args.meetupId))}`;
    const inviteUrl = `https://wheresgood.food${shortPath}`;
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

    let pushSent = 0;
    if (data.recipientUserIds.length > 0) {
      const pushRes = await ctx.runAction(
        internal.pushActions.sendPushToUsers,
        {
          userIds: data.recipientUserIds.slice(0, 20),
          title: `Seat opened: ${data.venueName}`,
          body: `A spot just opened at ${data.title} (${data.dateGroup} ${data.timeLabel}) — tap to claim it.`,
          url: shortPath,
          tag: `waitlist-${String(args.meetupId)}`
        }
      );
      pushSent = pushRes.sent;
    }

    return { sent, pushSent };
  }
});
