import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { getLiveAtlasSnapshot, jsonApiResponse } from "@/lib/agent-live";
import {
  createFeedbackGitHubPr,
  notifyT3FeedbackWebhook
} from "@/lib/feedback-server";
import { readRequestTextBounded } from "@/lib/ssrf";
import { processXMention } from "@/lib/twitter-bot";
import {
  fetchMentions,
  getXBotConfigFromEnv,
  hasXReadCredentials,
  hasXWriteCredentials,
  postReplyTweet,
  resolveBotUserId
} from "@/lib/x-api";
import {
  createConvexXBotBridge,
  hydrateXOAuth2AccessToken,
  runWithXOAuth2Retry,
  type OAuthTokenSource
} from "@/lib/x-convex-bridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const PollRequestSchema = z.object({
  dryRun: z.boolean().optional(),
  maxMentions: z.number().int().min(1).max(25).default(10),
  sinceId: z
    .string()
    .trim()
    .regex(/^[0-9]{1,20}$/, "sinceId must be a numeric tweet ID")
    .optional()
});

function verifyBearerSecret(authHeader: string | null, expected: string): boolean {
  if (!authHeader) return false;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const provided = match?.[1]?.trim() ?? "";
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export async function POST(request: Request) {
  const cronSecret = process.env.X_BOT_CRON_SECRET?.trim() ?? "";
  if (cronSecret.length < 16) {
    return jsonApiResponse(
      { error: "X bot polling endpoint is not configured." },
      { status: 503, cacheControl: "no-store" }
    );
  }

  if (!verifyBearerSecret(request.headers.get("authorization"), cronSecret)) {
    return jsonApiResponse(
      { error: "Unauthorized" },
      { status: 401, cacheControl: "no-store" }
    );
  }

  let rawBody = "";
  try {
    rawBody = await readRequestTextBounded(request, 8192);
  } catch {
    return jsonApiResponse(
      { error: "Request body exceeds 8192 byte limit." },
      { status: 413, cacheControl: "no-store" }
    );
  }

  let parsedBody: Record<string, unknown> = {};
  if (rawBody.trim()) {
    try {
      const json = JSON.parse(rawBody) as unknown;
      if (!json || typeof json !== "object" || Array.isArray(json)) {
        return jsonApiResponse(
          { error: "Request body must be a JSON object." },
          { status: 400, cacheControl: "no-store" }
        );
      }
      parsedBody = json as Record<string, unknown>;
    } catch {
      return jsonApiResponse(
        { error: "Invalid JSON body." },
        { status: 400, cacheControl: "no-store" }
      );
    }
  }

  const parsedInput = PollRequestSchema.safeParse(parsedBody);
  if (!parsedInput.success) {
    return jsonApiResponse(
      {
        error: "Invalid poll parameters.",
        details: parsedInput.error.issues.map((i) => i.message)
      },
      { status: 400, cacheControl: "no-store" }
    );
  }

  const { dryRun = false, maxMentions, sinceId: overrideSinceId } = parsedInput.data;
  const config = getXBotConfigFromEnv();
  const bridge = createConvexXBotBridge();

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
      { status: 500, cacheControl: "no-store" }
    );
  }

  if (!hasXReadCredentials(config)) {
    return jsonApiResponse(
      {
        ok: true,
        skipped: true,
        reason: "X API read credentials are not configured."
      },
      { status: 200, cacheControl: "no-store" }
    );
  }

  if (!dryRun && !bridge) {
    return jsonApiResponse(
      {
        error:
          "Convex X bot bridge is not configured (CONVEX_SITE_URL / X_BOT_INTERNAL_SECRET)."
      },
      { status: 503, cacheControl: "no-store" }
    );
  }

  try {
    const state = bridge
      ? await bridge.getState()
      : { sinceId: null, botUserId: null };
    const botUserId =
      config.botUserId ??
      state.botUserId ??
      (await runWithXOAuth2Retry(config, tokenSource, bridge, () =>
        resolveBotUserId(config)
      ));

    if (bridge && !state.botUserId && botUserId) {
      await bridge.setState({ botUserId });
    }

    const activeSinceId = overrideSinceId ?? state.sinceId;
    const mentions = await runWithXOAuth2Retry(
      config,
      tokenSource,
      bridge,
      () =>
        fetchMentions(config, {
          userId: botUserId,
          sinceId: activeSinceId,
          maxResults: Math.max(5, Math.min(25, maxMentions))
        })
    );

    const batch = mentions.slice(0, maxMentions);
    const snapshot = await getLiveAtlasSnapshot();

    const results: Array<{
      tweetId: string;
      intent: string;
      status: string;
      replyTweetId?: string;
    }> = [];
    let repliedCount = 0;
    let highestProcessedId: string | null = null;
    let canAdvanceCursor = true;

    for (const mention of batch) {
      const processed = await processXMention(mention, {
        snapshot,
        persistence: bridge ?? undefined,
        dryRun,
        botHandle: config.botHandle,
        botUserId,
        ...(!dryRun && process.env.GITHUB_FEEDBACK_TOKEN?.trim()
          ? { createFeedbackPr: createFeedbackGitHubPr }
          : {}),
        ...(!dryRun && process.env.T3_FEEDBACK_WEBHOOK_URL?.trim()
          ? { notifyFeedbackWebhook: notifyT3FeedbackWebhook }
          : {})
      });

      if (!processed.shouldReply) {
        if (
          processed.mentionRecordId &&
          !dryRun &&
          bridge &&
          !processed.rateLimited
        ) {
          await bridge.completeMention({
            mentionRecordId: processed.mentionRecordId,
            status: "ignored"
          });
        }
        results.push({
          tweetId: mention.id,
          intent: processed.intent,
          status: processed.ignoredReason || "ignored"
        });
        if (canAdvanceCursor) {
          highestProcessedId = mention.id;
        }
        continue;
      }

      if (dryRun) {
        results.push({
          tweetId: mention.id,
          intent: processed.intent,
          status: "dry_run"
        });
        continue;
      }

      if (!hasXWriteCredentials(config)) {
        canAdvanceCursor = false;
        if (processed.mentionRecordId && bridge) {
          await bridge.completeMention({
            mentionRecordId: processed.mentionRecordId,
            status: "error",
            errorMessage: "X write credentials missing."
          });
        }
        results.push({
          tweetId: mention.id,
          intent: processed.intent,
          status: "error_no_write_creds"
        });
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
        if (processed.mentionRecordId && bridge) {
          await bridge.completeMention({
            mentionRecordId: processed.mentionRecordId,
            status: "replied",
            replyTweetId: posted.tweetId,
            replyText: posted.text,
            createdEntityType: processed.createdEntityType,
            createdEntityId: processed.createdEntityId
          });
        }
        results.push({
          tweetId: mention.id,
          intent: processed.intent,
          status: "replied",
          replyTweetId: posted.tweetId
        });
        if (canAdvanceCursor) {
          highestProcessedId = mention.id;
        }
      } catch (err) {
        canAdvanceCursor = false;
        if (processed.mentionRecordId && bridge) {
          await bridge.completeMention({
            mentionRecordId: processed.mentionRecordId,
            status: "error",
            errorMessage:
              err instanceof Error ? err.message.slice(0, 200) : "Reply post failed"
          });
        }
        results.push({
          tweetId: mention.id,
          intent: processed.intent,
          status: "reply_error"
        });
      }
    }

    if (!dryRun && bridge && highestProcessedId) {
      await bridge.setState({ sinceId: highestProcessedId });
    }

    return jsonApiResponse(
      {
        ok: true,
        dryRun,
        fetchedCount: mentions.length,
        processedCount: batch.length,
        repliedCount,
        ...(highestProcessedId ? { nextSinceId: highestProcessedId } : {}),
        results
      },
      { status: 200, cacheControl: "no-store" }
    );
  } catch (err) {
    return jsonApiResponse(
      {
        error: err instanceof Error ? err.message : "X mention poll failed."
      },
      { status: 500, cacheControl: "no-store" }
    );
  }
}
