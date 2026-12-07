import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction } from "./_generated/server";
import { auth } from "./auth";
import { constantTimeStringEqual } from "./validation";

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
              rawArgs.createdEntityType === "place_request"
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

export default http;
