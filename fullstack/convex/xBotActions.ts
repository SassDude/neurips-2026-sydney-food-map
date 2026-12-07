"use node";

import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

function validatePublicHttpsOrigin(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("169.254.") ||
      host.startsWith("192.168.") ||
      /^172\.(?:1[6-9]|2\d|3[01])\./.test(host) ||
      host === "::1"
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export const pollXMentionsFromCron = internalAction({
  args: {},
  handler: async (ctx) => {
    if (process.env.X_BOT_ENABLED !== "true") {
      return { skipped: true, reason: "X_BOT_ENABLED is not true" };
    }

    const siteOrigin = validatePublicHttpsOrigin(process.env.SITE_URL);
    const cronSecret = process.env.X_BOT_CRON_SECRET?.trim() ?? "";
    if (!siteOrigin || cronSecret.length < 16) {
      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "x-mentions-bot-poll",
        status: "skipped",
        refreshedCount: 0,
        closedDetected: [],
        message: "Skipped: SITE_URL or X_BOT_CRON_SECRET missing/invalid."
      });
      return { skipped: true, reason: "missing SITE_URL or X_BOT_CRON_SECRET" };
    }

    try {
      const resp = await fetch(`${siteOrigin}/api/x/mentions/poll`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cronSecret}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ maxMentions: 10 }),
        redirect: "error",
        signal: AbortSignal.timeout(25_000)
      });
      const text = await resp.text();
      let processed = 0;
      try {
        const parsed = JSON.parse(text) as {
          repliedCount?: number;
          processedCount?: number;
        };
        processed = Number(parsed.repliedCount ?? parsed.processedCount ?? 0);
      } catch {
        processed = 0;
      }

      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "x-mentions-bot-poll",
        status: resp.ok ? "ok" : "error",
        refreshedCount: Number.isFinite(processed) ? processed : 0,
        closedDetected: [],
        message: resp.ok
          ? `X poll completed (HTTP ${resp.status}).`
          : `X poll failed with HTTP ${resp.status}.`
      });

      return { skipped: false, ok: resp.ok, status: resp.status };
    } catch (err) {
      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "x-mentions-bot-poll",
        status: "error",
        refreshedCount: 0,
        closedDetected: [],
        message:
          err instanceof Error ? err.message.slice(0, 180) : "X poll error"
      });
      return { skipped: false, ok: false };
    }
  }
});
