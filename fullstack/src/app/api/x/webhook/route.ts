import { getLiveAtlasSnapshot, jsonApiResponse } from "@/lib/agent-live";
import {
  createFeedbackGitHubPr,
  notifyT3FeedbackWebhook
} from "@/lib/feedback-server";
import { readRequestTextBounded } from "@/lib/ssrf";
import { processXMention } from "@/lib/twitter-bot";
import {
  computeWebhookCrcResponse,
  getXBotConfigFromEnv,
  hasXWriteCredentials,
  parseAccountActivityWebhookPayload,
  postReplyTweet,
  verifyWebhookSignature
} from "@/lib/x-api";
import {
  createConvexXBotBridge,
  hydrateXOAuth2AccessToken,
  runWithXOAuth2Retry,
  type OAuthTokenSource
} from "@/lib/x-convex-bridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const config = getXBotConfigFromEnv();
  if (!config.webhookSecret) {
    return jsonApiResponse(
      { error: "X webhook secret is not configured." },
      { status: 503, cacheControl: "no-store" }
    );
  }

  const { searchParams } = new URL(request.url);
  const crcToken = searchParams.get("crc_token")?.trim() ?? "";
  if (!crcToken || crcToken.length > 256) {
    return jsonApiResponse(
      { error: "Missing or invalid crc_token." },
      { status: 400, cacheControl: "no-store" }
    );
  }

  return jsonApiResponse(
    {
      response_token: computeWebhookCrcResponse(crcToken, config.webhookSecret)
    },
    { status: 200, cacheControl: "no-store" }
  );
}

export async function POST(request: Request) {
  const config = getXBotConfigFromEnv();
  if (!config.webhookSecret) {
    return jsonApiResponse(
      { error: "X webhook secret is not configured." },
      { status: 503, cacheControl: "no-store" }
    );
  }

  let rawBody = "";
  try {
    rawBody = await readRequestTextBounded(request, 65_536);
  } catch {
    return jsonApiResponse(
      { error: "Webhook payload exceeds 65536 byte limit." },
      { status: 413, cacheControl: "no-store" }
    );
  }

  const sigHeader = request.headers.get("x-twitter-webhooks-signature");
  if (!verifyWebhookSignature(rawBody, sigHeader, config.webhookSecret)) {
    return jsonApiResponse(
      { error: "Invalid webhook signature." },
      { status: 401, cacheControl: "no-store" }
    );
  }

  let payload: unknown;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return jsonApiResponse(
      { error: "Invalid JSON webhook payload." },
      { status: 400, cacheControl: "no-store" }
    );
  }

  const mentions = parseAccountActivityWebhookPayload(payload);
  if (mentions.length === 0) {
    return jsonApiResponse(
      { ok: true, processedCount: 0, repliedCount: 0 },
      { status: 200, cacheControl: "no-store" }
    );
  }

  const bridge = createConvexXBotBridge();
  if (!bridge) {
    return jsonApiResponse(
      { error: "Convex X bot bridge is not configured." },
      { status: 503, cacheControl: "no-store" }
    );
  }

  let tokenSource: OAuthTokenSource = "none";
  try {
    tokenSource = await hydrateXOAuth2AccessToken(config, bridge);
  } catch (err) {
    return jsonApiResponse(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to load X OAuth access token."
      },
      { status: 502, cacheControl: "no-store" }
    );
  }

  const snapshot = await getLiveAtlasSnapshot();
  const state = await bridge.getState();
  const botUserId = config.botUserId ?? state.botUserId ?? undefined;
  let repliedCount = 0;

  for (const mention of mentions.slice(0, 10)) {
    const processed = await processXMention(mention, {
      snapshot,
      persistence: bridge,
      dryRun: false,
      botHandle: config.botHandle,
      botUserId,
      ...(process.env.GITHUB_FEEDBACK_TOKEN?.trim()
        ? { createFeedbackPr: createFeedbackGitHubPr }
        : {}),
      ...(process.env.T3_FEEDBACK_WEBHOOK_URL?.trim()
        ? { notifyFeedbackWebhook: notifyT3FeedbackWebhook }
        : {})
    });

    if (!processed.shouldReply) {
      if (processed.mentionRecordId && !processed.rateLimited) {
        await bridge.completeMention({
          mentionRecordId: processed.mentionRecordId,
          status: "ignored"
        });
      }
      continue;
    }

    if (!hasXWriteCredentials(config)) {
      if (processed.mentionRecordId) {
        await bridge.completeMention({
          mentionRecordId: processed.mentionRecordId,
          status: "error",
          errorMessage: "X write credentials missing."
        });
      }
      continue;
    }

    try {
      const posted = await runWithXOAuth2Retry(
        config,
        tokenSource,
        bridge,
        () =>
          postReplyTweet(config, {
            inReplyToTweetId: mention.id,
            text: processed.replyText
          })
      );
      repliedCount += 1;
      if (processed.mentionRecordId) {
        await bridge.completeMention({
          mentionRecordId: processed.mentionRecordId,
          status: "replied",
          replyTweetId: posted.tweetId,
          replyText: posted.text,
          createdEntityType: processed.createdEntityType,
          createdEntityId: processed.createdEntityId
        });
      }
    } catch (err) {
      if (processed.mentionRecordId) {
        await bridge.completeMention({
          mentionRecordId: processed.mentionRecordId,
          status: "error",
          errorMessage:
            err instanceof Error ? err.message.slice(0, 200) : "Reply post failed"
        });
      }
    }
  }

  return jsonApiResponse(
    {
      ok: true,
      processedCount: Math.min(10, mentions.length),
      repliedCount
    },
    { status: 200, cacheControl: "no-store" }
  );
}
