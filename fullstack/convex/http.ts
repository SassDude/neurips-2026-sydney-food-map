import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import { auth } from "./auth";
import {
  constantTimeStringEqual,
  escapeHtmlBasic,
  sanitizeUnsubscribeToken
} from "./validation";

const http = httpRouter();

auth.addHttpRoutes(http);

const MAX_INTERNAL_BODY_BYTES = 32 * 1024;

function jsonHttpResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store"
    }
  });
}

http.route({
  path: "/internal/review-discovery",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const token = process.env.REVIEW_DISCOVERY_TOKEN ?? "";
    if (token.length < 32 || !constantTimeStringEqual(
      request.headers.get("authorization") ?? "", "Bearer " + token
    )) return jsonHttpResponse({ error: "Unauthorized" }, 401);
    const body = await request.arrayBuffer();
    if (body.byteLength > 768 * 1024) return jsonHttpResponse({ error: "Batch too large" }, 413);
    const args = JSON.parse(new TextDecoder().decode(body));
    if (args.backlog === true) {
      const result = await ctx.runQuery(internal.reviewLab.backlog, {
        cursor: args.cursor ?? null, approved: args.approved === true
      });
      return jsonHttpResponse(result, 200);
    }
    return jsonHttpResponse(await ctx.runMutation(internal.reviewLab.importDiscovery, args), 200);
  })
});

http.route({
  path: "/internal/x-bot",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const secret = process.env.X_BOT_INTERNAL_SECRET?.trim() ?? "";
    if (secret.length < 16) {
      return jsonHttpResponse(
        { error: "X bot internal bridge is not configured." },
        503
      );
    }

    const authHeader = request.headers.get("authorization") ?? "";
    const bearerMatch = authHeader.match(/^Bearer\s+(.+)$/i);
    const providedToken = bearerMatch?.[1]?.trim() ?? "";
    if (!providedToken || !constantTimeStringEqual(providedToken, secret)) {
      return jsonHttpResponse({ error: "Unauthorized" }, 401);
    }

    const contentLengthHeader = request.headers.get("content-length");
    if (contentLengthHeader) {
      const len = Number(contentLengthHeader);
      if (Number.isFinite(len) && len > MAX_INTERNAL_BODY_BYTES) {
        return jsonHttpResponse({ error: "Payload too large" }, 413);
      }
    }

    const rawText = await request.text();
    if (new TextEncoder().encode(rawText).byteLength > MAX_INTERNAL_BODY_BYTES) {
      return jsonHttpResponse({ error: "Payload too large" }, 413);
    }

    let body: { op?: unknown; args?: unknown };
    try {
      body = JSON.parse(rawText) as { op?: unknown; args?: unknown };
    } catch {
      return jsonHttpResponse({ error: "Invalid JSON body" }, 400);
    }

    if (!body || typeof body !== "object" || typeof body.op !== "string") {
      return jsonHttpResponse({ error: "Missing op" }, 400);
    }

    const rawArgs =
      body.args && typeof body.args === "object" && !Array.isArray(body.args)
        ? (body.args as Record<string, unknown>)
        : {};

    try {
      switch (body.op) {
        case "getState": {
          const data = await ctx.runQuery(internal.xBot.getBotState, {});
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "setState": {
          const data = await ctx.runMutation(internal.xBot.setBotState, {
            sinceId:
              typeof rawArgs.sinceId === "string" ? rawArgs.sinceId : undefined,
            botUserId:
              typeof rawArgs.botUserId === "string"
                ? rawArgs.botUserId
                : undefined
          });
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "claimMention": {
          const data = await ctx.runMutation(internal.xBot.claimMention, {
            tweetId: String(rawArgs.tweetId ?? ""),
            authorId: String(rawArgs.authorId ?? ""),
            authorHandle: String(rawArgs.authorHandle ?? ""),
            conversationId:
              typeof rawArgs.conversationId === "string"
                ? rawArgs.conversationId
                : undefined,
            text: String(rawArgs.text ?? ""),
            intent: String(rawArgs.intent ?? ""),
            isWriteAction: Boolean(rawArgs.isWriteAction)
          });
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "completeMention": {
          const data = await ctx.runMutation(internal.xBot.completeMention, {
            mentionRecordId: String(
              rawArgs.mentionRecordId ?? ""
            ) as Id<"xBotMentions">,
            status: rawArgs.status as
              | "replied"
              | "ignored"
              | "rate_limited"
              | "error"
              | "dry_run",
            replyTweetId:
              typeof rawArgs.replyTweetId === "string"
                ? rawArgs.replyTweetId
                : undefined,
            replyText:
              typeof rawArgs.replyText === "string"
                ? rawArgs.replyText
                : undefined,
            createdEntityType:
              rawArgs.createdEntityType === "meetup" ||
              rawArgs.createdEntityType === "table_drop" ||
              rawArgs.createdEntityType === "place_request" ||
              rawArgs.createdEntityType === "app_feedback"
                ? rawArgs.createdEntityType
                : undefined,
            createdEntityId:
              typeof rawArgs.createdEntityId === "string"
                ? rawArgs.createdEntityId
                : undefined,
            errorMessage:
              typeof rawArgs.errorMessage === "string"
                ? rawArgs.errorMessage
                : undefined
          });
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "createMeetup": {
          const data = await ctx.runMutation(internal.xBot.createMeetupFromX, {
            xAuthorId: String(rawArgs.xAuthorId ?? ""),
            xHandle: String(rawArgs.xHandle ?? ""),
            sourceTweetId: String(rawArgs.sourceTweetId ?? ""),
            sourceTweetUrl:
              typeof rawArgs.sourceTweetUrl === "string"
                ? rawArgs.sourceTweetUrl
                : undefined,
            title: String(rawArgs.title ?? ""),
            venueId:
              typeof rawArgs.venueId === "string" ? rawArgs.venueId : undefined,
            venueName: String(rawArgs.venueName ?? ""),
            neighborhood: String(rawArgs.neighborhood ?? ""),
            startsAtIso: String(rawArgs.startsAtIso ?? ""),
            dateGroup: String(rawArgs.dateGroup ?? ""),
            timeLabel: String(rawArgs.timeLabel ?? ""),
            seatsTotal: Number(rawArgs.seatsTotal ?? 4),
            bookingMode:
              rawArgs.bookingMode === "host_first_table" ||
              rawArgs.bookingMode === "host_eatclub"
                ? rawArgs.bookingMode
                : "standard",
            dealNote:
              typeof rawArgs.dealNote === "string"
                ? rawArgs.dealNote
                : undefined,
            description:
              typeof rawArgs.description === "string"
                ? rawArgs.description
                : undefined
          });
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "createTableDrop": {
          const data = await ctx.runMutation(
            internal.xBot.createTableDropFromX,
            {
              xAuthorId: String(rawArgs.xAuthorId ?? ""),
              xHandle: String(rawArgs.xHandle ?? ""),
              sourceTweetId: String(rawArgs.sourceTweetId ?? ""),
              area: String(rawArgs.area ?? ""),
              lookingFor: String(rawArgs.lookingFor ?? ""),
              preferredCuisines: Array.isArray(rawArgs.preferredCuisines)
                ? rawArgs.preferredCuisines.map((c) => String(c))
                : [],
              timeWindow: String(rawArgs.timeWindow ?? ""),
              groupSize: Number(rawArgs.groupSize ?? 4),
              budgetTier:
                rawArgs.budgetTier === "$" || rawArgs.budgetTier === "$$$"
                  ? rawArgs.budgetTier
                  : "$$",
              dietary: String(rawArgs.dietary ?? "None"),
              firstTableOptIn: Boolean(rawArgs.firstTableOptIn),
              vibeNote: String(rawArgs.vibeNote ?? ""),
              researchTrack:
                typeof rawArgs.researchTrack === "string"
                  ? rawArgs.researchTrack
                  : undefined
            }
          );
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "createPlaceRequest": {
          const data = await ctx.runMutation(
            internal.xBot.createPlaceRequestFromX,
            {
              city: String(rawArgs.city ?? "sydney"),
              name: String(rawArgs.name ?? ""),
              neighborhood:
                typeof rawArgs.neighborhood === "string"
                  ? rawArgs.neighborhood
                  : undefined,
              cuisine:
                typeof rawArgs.cuisine === "string"
                  ? rawArgs.cuisine
                  : undefined,
              address:
                typeof rawArgs.address === "string"
                  ? rawArgs.address
                  : undefined,
              lat:
                typeof rawArgs.lat === "number" ? rawArgs.lat : undefined,
              lng:
                typeof rawArgs.lng === "number" ? rawArgs.lng : undefined,
              price:
                typeof rawArgs.price === "string" ? rawArgs.price : undefined,
              note:
                typeof rawArgs.note === "string" ? rawArgs.note : undefined,
              referenceUrls: Array.isArray(rawArgs.referenceUrls)
                ? rawArgs.referenceUrls.map((u) => String(u))
                : undefined,
              sourceChannel:
                rawArgs.sourceChannel === "cli" ||
                rawArgs.sourceChannel === "web"
                  ? rawArgs.sourceChannel
                  : "x",
              sourceTweetId:
                typeof rawArgs.sourceTweetId === "string"
                  ? rawArgs.sourceTweetId
                  : undefined,
              sourceTweetUrl:
                typeof rawArgs.sourceTweetUrl === "string"
                  ? rawArgs.sourceTweetUrl
                  : undefined,
              xAuthorId:
                typeof rawArgs.xAuthorId === "string"
                  ? rawArgs.xAuthorId
                  : undefined,
              xHandle:
                typeof rawArgs.xHandle === "string"
                  ? rawArgs.xHandle
                  : undefined,
              matchedExistingVenueId:
                typeof rawArgs.matchedExistingVenueId === "string"
                  ? rawArgs.matchedExistingVenueId
                  : undefined
            }
          );
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "createAppFeedback": {
          const rawCategory = String(rawArgs.category ?? "feature");
          const category =
            rawCategory === "bug" ||
            rawCategory === "wrong_info" ||
            rawCategory === "ux"
              ? rawCategory
              : "feature";
          const data = await ctx.runMutation(
            internal.xBot.createAppFeedbackFromX,
            {
              feedbackKey: String(rawArgs.feedbackKey ?? ""),
              category,
              title: String(rawArgs.title ?? ""),
              details: String(rawArgs.details ?? ""),
              city: rawArgs.city === "melbourne" ? "melbourne" : "sydney",
              xAuthorId: String(rawArgs.xAuthorId ?? ""),
              xHandle: String(rawArgs.xHandle ?? ""),
              sourceTweetId: String(rawArgs.sourceTweetId ?? ""),
              sourceTweetUrl:
                typeof rawArgs.sourceTweetUrl === "string"
                  ? rawArgs.sourceTweetUrl
                  : undefined
            }
          );
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "attachAppFeedbackPr": {
          const data = await ctx.runMutation(
            internal.xBot.attachAppFeedbackPrFromX,
            {
              feedbackKey: String(rawArgs.feedbackKey ?? ""),
              prNumber: Number(rawArgs.prNumber ?? 0),
              prUrl: String(rawArgs.prUrl ?? ""),
              branchName: String(rawArgs.branchName ?? "")
            }
          );
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "startOAuth": {
          const data = await ctx.runAction(
            internal.xBotActions.startOAuth2Flow,
            {
              redirectUri: String(rawArgs.redirectUri ?? ""),
              expectedBotHandle:
                typeof rawArgs.expectedBotHandle === "string"
                  ? rawArgs.expectedBotHandle
                  : undefined,
              includeMediaWrite:
                typeof rawArgs.includeMediaWrite === "boolean"
                  ? rawArgs.includeMediaWrite
                  : undefined
            }
          );
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "completeOAuth": {
          const data = await ctx.runAction(
            internal.xBotActions.completeOAuth2Callback,
            {
              state: String(rawArgs.state ?? ""),
              code: String(rawArgs.code ?? "")
            }
          );
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        case "getAccessToken": {
          const data = await ctx.runAction(
            internal.xBotActions.getValidXUserAccessToken,
            {
              forceRefresh: Boolean(rawArgs.forceRefresh)
            }
          );
          return jsonHttpResponse({ ok: true, data }, 200);
        }
        default:
          return jsonHttpResponse({ error: "Unsupported op" }, 400);
      }
    } catch (err) {
      return jsonHttpResponse(
        {
          ok: false,
          error: err instanceof Error ? err.message : "Operation failed"
        },
        400
      );
    }
  })
});

const UNSUBSCRIBE_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy":
    "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'"
};

function renderUnsubscribeHtml(args: {
  title: string;
  body: string;
  formToken?: string;
}): string {
  const safeTitle = escapeHtmlBasic(args.title);
  const safeBody = escapeHtmlBasic(args.body);
  const formHtml = args.formToken
    ? `<form method="POST" action="/offers/unsubscribe" style="margin:18px 0 0;">
        <input type="hidden" name="token" value="${escapeHtmlBasic(args.formToken)}" />
        <button type="submit" style="background:#141B17;color:#FFFFFF;border:0;border-radius:10px;padding:10px 18px;font-size:13px;font-weight:700;cursor:pointer;">Confirm Unsubscribe</button>
      </form>`
    : `<div style="margin-top:18px;"><a href="https://wheresgood.food/?tab=deals" style="display:inline-block;background:#141B17;color:#FFFFFF;text-decoration:none;border-radius:10px;padding:10px 18px;font-size:13px;font-weight:700;">Back to wheresgood.food</a></div>`;

  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8" /><meta name="viewport" content="width=device-width,initial-scale=1" /><title>${safeTitle} | wheresgood.food</title></head>
<body style="margin:0;padding:24px;background:#EFF3F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#141B17;">
  <div style="max-width:460px;margin:48px auto;background:#FFFFFF;border:1px solid #D1DDD5;border-radius:16px;padding:26px;">
    <div style="font-size:15px;font-weight:700;margin-bottom:10px;">wheresgood<span style="color:#C8286B;">.food</span></div>
    <h1 style="margin:0 0 8px;font-size:20px;color:#141B17;">${safeTitle}</h1>
    <p style="margin:0;font-size:13px;line-height:1.5;color:#4E5E55;">${safeBody}</p>
    ${formHtml}
  </div>
</body>
</html>`;
}

http.route({
  path: "/offers/unsubscribe",
  method: "GET",
  handler: httpAction(async (_ctx, request) => {
    const url = new URL(request.url);
    const token = sanitizeUnsubscribeToken(url.searchParams.get("token"));
    if (!token) {
      return new Response(
        renderUnsubscribeHtml({
          title: "Invalid or expired link",
          body: "This offer alert unsubscribe link is missing or invalid. You can also manage alerts anytime in the Deals tab on wheresgood.food."
        }),
        { status: 400, headers: UNSUBSCRIBE_HEADERS }
      );
    }
    return new Response(
      renderUnsubscribeHtml({
        title: "Pause Shop Offer Alerts",
        body: "Tap the button below to stop receiving nearby and shop offer email & push alerts from wheresgood.food.",
        formToken: token
      }),
      { status: 200, headers: UNSUBSCRIBE_HEADERS }
    );
  })
});

http.route({
  path: "/offers/unsubscribe",
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    let rawToken = url.searchParams.get("token");
    if (!rawToken) {
      try {
        const bodyText = await request.text();
        if (bodyText.length <= 1024) {
          const form = new URLSearchParams(bodyText);
          rawToken = form.get("token");
        }
      } catch {
        rawToken = null;
      }
    }
    const token = sanitizeUnsubscribeToken(rawToken);
    if (!token) {
      return new Response(
        renderUnsubscribeHtml({
          title: "Invalid or expired link",
          body: "We could not verify that unsubscribe token. Please manage your alert preferences directly in the Deals tab."
        }),
        { status: 400, headers: UNSUBSCRIBE_HEADERS }
      );
    }
    const res = await ctx.runMutation(internal.offers.unsubscribeByToken, {
      token
    });
    return new Response(
      renderUnsubscribeHtml({
        title: res.unsubscribed ? "Offer alerts paused" : "Subscription not found",
        body: res.unsubscribed
          ? "You have been unsubscribed from nearby & shop offer alerts. You can re-enable them anytime in wheresgood.food."
          : "This alert preference was already removed or the token is no longer valid."
      }),
      { status: 200, headers: UNSUBSCRIBE_HEADERS }
    );
  })
});

export default http;
