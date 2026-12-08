"use node";

import crypto from "node:crypto";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import {
  buildOAuth1AuthorizationHeader,
  getConferenceOption
} from "./groupTweetFormat";
import {
  escapeHtmlBasic,
  isValidResendApiKey,
  resolveResendFromAddress,
  validateEmail
} from "./validation";

const X_CREATE_TWEET_URL = "https://api.x.com/2/tweets";
const RESEND_API_URL = "https://api.resend.com/emails";
const HTTP_TIMEOUT_MS = 10_000;
const SAFE_TWEET_ID_RE = /^\d{1,25}$/;
const SAFE_X_INTENT_PREFIX = "https://x.com/intent/post?";

function readCleanEnv(name: string): string | undefined {
  const val = process.env[name];
  if (typeof val !== "string") return undefined;
  if (/[\r\n]/.test(val)) return undefined;
  const trimmed = val.trim();
  return trimmed || undefined;
}

function cleanErrorSummary(raw: string): string {
  return raw
    .replace(/[\x00-\x1F\x7F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

type PostTweetResult =
  | { configured: false }
  | { configured: true; ok: true; tweetId: string; tweetUrl: string }
  | { configured: true; ok: false; status: number; error: string };

function hasOAuth1Env(): boolean {
  return Boolean(
    (readCleanEnv("X_BOT_API_KEY") || readCleanEnv("X_API_KEY")) &&
      (readCleanEnv("X_BOT_API_SECRET") || readCleanEnv("X_API_SECRET")) &&
      (readCleanEnv("X_BOT_ACCESS_TOKEN") || readCleanEnv("X_ACCESS_TOKEN")) &&
      (readCleanEnv("X_BOT_ACCESS_TOKEN_SECRET") ||
        readCleanEnv("X_ACCESS_TOKEN_SECRET"))
  );
}

async function postTweetViaXApi(
  tweetText: string,
  overrideOAuth2Token?: string
): Promise<PostTweetResult> {
  const apiKey = readCleanEnv("X_BOT_API_KEY") || readCleanEnv("X_API_KEY");
  const apiSecret =
    readCleanEnv("X_BOT_API_SECRET") || readCleanEnv("X_API_SECRET");
  const accessToken =
    readCleanEnv("X_BOT_ACCESS_TOKEN") || readCleanEnv("X_ACCESS_TOKEN");
  const accessTokenSecret =
    readCleanEnv("X_BOT_ACCESS_TOKEN_SECRET") ||
    readCleanEnv("X_ACCESS_TOKEN_SECRET");
  const cleanOverride =
    typeof overrideOAuth2Token === "string" && !/[\r\n]/.test(overrideOAuth2Token)
      ? overrideOAuth2Token.trim() || undefined
      : undefined;
  const oauth2Token =
    cleanOverride ||
    readCleanEnv("X_OAUTH2_ACCESS_TOKEN") ||
    readCleanEnv("X_USER_ACCESS_TOKEN");

  const hasOAuth1 = Boolean(
    apiKey && apiSecret && accessToken && accessTokenSecret
  );
  if (!hasOAuth1 && !oauth2Token) {
    return { configured: false };
  }

  const authHeader = hasOAuth1
    ? buildOAuth1AuthorizationHeader({
        method: "POST",
        url: X_CREATE_TWEET_URL,
        apiKey: apiKey!,
        apiSecret: apiSecret!,
        accessToken: accessToken!,
        accessTokenSecret: accessTokenSecret!,
        nonce: crypto.randomBytes(16).toString("hex"),
        timestampSec: String(Math.floor(Date.now() / 1000)),
        signHmacSha1Base64: (signingKey, baseString) =>
          crypto.createHmac("sha1", signingKey).update(baseString).digest("base64")
      })
    : `Bearer ${oauth2Token!}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
  try {
    const resp = await fetch(X_CREATE_TWEET_URL, {
      method: "POST",
      headers: {
        Authorization: authHeader,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({ text: tweetText }),
      redirect: "error",
      signal: controller.signal
    });

    const rawBody = await resp.text();
    let parsed: {
      data?: { id?: unknown };
      title?: unknown;
      detail?: unknown;
      errors?: Array<{ message?: unknown }>;
    } | null = null;
    try {
      parsed = JSON.parse(rawBody);
    } catch {
      parsed = null;
    }

    const tweetId =
      typeof parsed?.data?.id === "string" ? parsed.data.id.trim() : "";
    if (resp.ok && SAFE_TWEET_ID_RE.test(tweetId)) {
      return {
        configured: true,
        ok: true,
        tweetId,
        tweetUrl: `https://x.com/wheresgoodfood/status/${tweetId}`
      };
    }

    const apiDetail =
      (typeof parsed?.detail === "string" && parsed.detail) ||
      (typeof parsed?.title === "string" && parsed.title) ||
      (Array.isArray(parsed?.errors) &&
      typeof parsed.errors[0]?.message === "string"
        ? parsed.errors[0].message
        : "") ||
      resp.statusText ||
      "Request failed";

    return {
      configured: true,
      ok: false,
      status: resp.status,
      error: cleanErrorSummary(`HTTP ${resp.status}: ${apiDetail}`)
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Network error";
    return {
      configured: true,
      ok: false,
      status: 0,
      error: cleanErrorSummary(`Network error: ${msg}`)
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function sendFallbackDraftEmail(args: {
  sourceType: "table_drop" | "meetup";
  requesterXHandle: string;
  conference: string;
  tweetText: string;
  intentUrl: string;
  fallbackReason: string;
}): Promise<boolean> {
  if (!isValidResendApiKey(process.env.RESEND_API_KEY)) {
    return false;
  }

  let notifyEmail: string;
  try {
    notifyEmail = validateEmail(process.env.GROUP_TWEET_NOTIFY_EMAIL);
  } catch {
    return false;
  }

  if (!args.intentUrl.startsWith(SAFE_X_INTENT_PREFIX)) {
    return false;
  }

  const conf = getConferenceOption(args.conference);
  const sourceLabel =
    args.sourceType === "meetup" ? "Hosted Group Table" : "Table Drop";
  const subject = `[wheresgood.food X Draft] ${args.requesterXHandle} · ${conf.shortName} group`;

  const safeHandle = escapeHtmlBasic(args.requesterXHandle);
  const safeConf = escapeHtmlBasic(conf.label);
  const safeSource = escapeHtmlBasic(sourceLabel);
  const safeReason = escapeHtmlBasic(args.fallbackReason);
  const safeTweetText = escapeHtmlBasic(args.tweetText);
  const safeIntentUrl = escapeHtmlBasic(args.intentUrl);

  const html = `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#EFF3F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#141B17;">
  <div style="max-width:540px;margin:0 auto;background:#FFFFFF;border:1px solid #D1DDD5;border-radius:16px;padding:26px;">
    <div style="font-size:15px;font-weight:700;letter-spacing:-0.01em;margin-bottom:10px;">
      wheresgood<span style="color:#C8286B;">.food</span>
      <span style="margin-left:8px;font-size:11px;font-weight:700;color:#C8286B;text-transform:uppercase;">@wheresgoodfood X Draft</span>
    </div>
    <h1 style="margin:0 0 8px;font-size:19px;line-height:1.3;color:#141B17;">Group request ready to post on X</h1>
    <p style="margin:0 0 16px;font-size:13px;line-height:1.5;color:#4E5E55;">${safeHandle} is looking for a group on wheresgood.food. Tap below to post from @wheresgoodfood in 1 click.</p>
    <table style="width:100%;border-collapse:collapse;background:#F6F9F7;border:1px solid #D1DDD5;border-radius:12px;padding:12px;">
      <tbody>
        <tr><td style="padding:5px 0;font-size:12px;font-weight:700;color:#4E5E55;width:104px;">Requester</td><td style="padding:5px 0;font-size:13px;color:#141B17;">${safeHandle}</td></tr>
        <tr><td style="padding:5px 0;font-size:12px;font-weight:700;color:#4E5E55;">Conference</td><td style="padding:5px 0;font-size:13px;color:#141B17;">${safeConf}</td></tr>
        <tr><td style="padding:5px 0;font-size:12px;font-weight:700;color:#4E5E55;">Source</td><td style="padding:5px 0;font-size:13px;color:#141B17;">${safeSource}</td></tr>
        <tr><td style="padding:5px 0;font-size:12px;font-weight:700;color:#4E5E55;">Fallback</td><td style="padding:5px 0;font-size:13px;color:#141B17;">${safeReason}</td></tr>
      </tbody>
    </table>
    <pre style="margin:16px 0 0;white-space:pre-wrap;word-break:break-word;background:#F6F9F7;border:1px solid #D1DDD5;border-radius:12px;padding:14px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12.5px;line-height:1.45;color:#141B17;">${safeTweetText}</pre>
    <div style="margin-top:18px;">
      <a href="${safeIntentUrl}" style="display:inline-block;background:#141B17;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:700;padding:11px 18px;border-radius:10px;">Post on X as @wheresgoodfood →</a>
    </div>
  </div>
</body>
</html>`;

  const text = [
    `@wheresgoodfood X Draft — ${sourceLabel}`,
    `Requester: ${args.requesterXHandle}`,
    `Conference: ${conf.label}`,
    `Reason: ${args.fallbackReason}`,
    "",
    args.tweetText,
    "",
    `1-click Post on X: ${args.intentUrl}`
  ].join("\n");

  const apiKey = process.env.RESEND_API_KEY!.trim();
  const from = resolveResendFromAddress(process.env.RESEND_EMAIL_DOMAIN);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), HTTP_TIMEOUT_MS);
  try {
    const resp = await fetch(RESEND_API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from,
        to: [notifyEmail],
        subject,
        html,
        text
      }),
      redirect: "error",
      signal: controller.signal
    });
    return resp.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export const processGroupTweet = internalAction({
  args: { outboxId: v.id("groupTweetOutbox") },
  handler: async (ctx, args) => {
    const claim = await ctx.runMutation(internal.groupTweets.claimOutboxItem, {
      outboxId: args.outboxId
    });
    if (!claim.claimed) {
      return { status: "skipped" };
    }

    const rawCap = Number(process.env.X_DAILY_POST_CAP || 15);
    const dailyCap = Number.isFinite(rawCap)
      ? Math.max(1, Math.min(50, Math.floor(rawCap)))
      : 15;

    let globalCapHit = false;
    let fallbackReason = "";

    try {
      if (claim.globalPostedLast24h < dailyCap) {
        let res: PostTweetResult;
        if (hasOAuth1Env()) {
          res = await postTweetViaXApi(claim.item.tweetText);
        } else {
          const tokenRes = await ctx.runAction(
            internal.xBotActions.getValidXUserAccessToken,
            {}
          );
          res = await postTweetViaXApi(
            claim.item.tweetText,
            tokenRes.configured ? tokenRes.accessToken : undefined
          );
          if (
            res.configured &&
            !res.ok &&
            res.status === 401 &&
            tokenRes.source === "oauth2_store"
          ) {
            const refreshed = await ctx.runAction(
              internal.xBotActions.getValidXUserAccessToken,
              { forceRefresh: true }
            );
            if (refreshed.configured && refreshed.accessToken) {
              res = await postTweetViaXApi(
                claim.item.tweetText,
                refreshed.accessToken
              );
            }
          }
        }
        if (res.configured && res.ok) {
          await ctx.runMutation(internal.groupTweets.markOutboxResult, {
            outboxId: args.outboxId,
            status: "posted",
            tweetId: res.tweetId,
            tweetUrl: res.tweetUrl
          });
          return { status: "posted", tweetUrl: res.tweetUrl };
        }
        fallbackReason = res.configured
          ? `X API auto-post failed (${res.error})`
          : "X API write keys not yet configured in Convex";
      } else {
        globalCapHit = true;
        fallbackReason = `Daily auto-post cap (${dailyCap}/24h) reached`;
      }

      const fallbackEmailSent = await sendFallbackDraftEmail({
        sourceType: claim.item.sourceType,
        requesterXHandle: claim.item.requesterXHandle,
        conference: claim.item.conference,
        tweetText: claim.item.tweetText,
        intentUrl: claim.item.intentUrl,
        fallbackReason
      });

      const finalStatus = globalCapHit ? "rate_limited" : "emailed_fallback";
      await ctx.runMutation(internal.groupTweets.markOutboxResult, {
        outboxId: args.outboxId,
        status: finalStatus,
        fallbackEmailSent,
        errorMessage: fallbackReason
      });
      return { status: finalStatus, fallbackEmailSent };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Unexpected error";
      await ctx.runMutation(internal.groupTweets.markOutboxResult, {
        outboxId: args.outboxId,
        status: "failed",
        errorMessage: cleanErrorSummary(msg)
      });
      return { status: "failed" };
    }
  }
});
