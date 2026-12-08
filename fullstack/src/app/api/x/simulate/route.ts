import { z } from "zod";
import {
  getLiveAtlasSnapshot,
  jsonApiResponse,
  optionsApiResponse
} from "@/lib/agent-live";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readRequestTextBounded } from "@/lib/ssrf";
import { processXMention } from "@/lib/twitter-bot";
import {
  measureWeightedTweetLength,
  type XMentionGeo,
  type XMentionInput
} from "@/lib/x-api";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SimulateRequestSchema = z
  .object({
    text: z.string().trim().min(1).max(500),
    authorHandle: z.string().trim().max(30).optional(),
    authorLocation: z.string().trim().max(120).optional(),
    lat: z.number().finite().min(-90).max(90).optional(),
    lng: z.number().finite().min(-180).max(180).optional(),
    placeName: z.string().trim().max(100).optional(),
    city: z.enum(["sydney", "melbourne"]).optional(),
    parentText: z.string().trim().max(500).optional(),
    parentUrls: z.array(z.string().trim().max(300)).max(3).optional()
  })
  .refine((d) => (d.lat === undefined) === (d.lng === undefined), {
    message: "Both lat and lng must be provided together."
  });

export async function OPTIONS() {
  return optionsApiResponse();
}

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimitDistributed(
    `api-x-simulate:${clientIp}`,
    30,
    60_000
  );
  if (!rl.allowed) {
    return jsonApiResponse(
      { error: "Rate limit exceeded. Try again shortly." },
      {
        status: 429,
        cacheControl: "no-store",
        headers: { "Retry-After": String(rl.retryAfterSec) }
      }
    );
  }

  const contentType = (request.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    return jsonApiResponse(
      { error: "Content-Type must be application/json." },
      { status: 415, cacheControl: "no-store" }
    );
  }

  let rawBody: string;
  try {
    rawBody = await readRequestTextBounded(request, 8192);
  } catch {
    return jsonApiResponse(
      { error: "Request body exceeds 8192 byte limit." },
      { status: 413, cacheControl: "no-store" }
    );
  }

  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return jsonApiResponse(
      { error: "Invalid JSON body." },
      { status: 400, cacheControl: "no-store" }
    );
  }

  const parsed = SimulateRequestSchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiResponse(
      {
        error: "Invalid simulate payload.",
        details: parsed.error.issues.map((i) => i.message)
      },
      { status: 400, cacheControl: "no-store" }
    );
  }

  const input = parsed.data;
  const rawHandle = (input.authorHandle || "preview")
    .trim()
    .replace(/^@+/, "")
    .replace(/[^A-Za-z0-9_]/g, "");
  const cleanHandle = rawHandle ? `@${rawHandle.slice(0, 15)}` : "@preview";

  const geo: XMentionGeo | undefined =
    input.lat !== undefined && input.lng !== undefined
      ? {
          coordinates: [input.lng, input.lat],
          ...(input.placeName ? { placeName: input.placeName } : {})
        }
      : input.placeName
        ? { placeName: input.placeName, placeFullName: input.placeName }
        : input.city === "melbourne"
          ? {
              placeName: "Melbourne",
              placeFullName: "Melbourne, Victoria",
              countryCode: "AU"
            }
          : undefined;

  const safeParentUrls = (input.parentUrls ?? []).filter((u) => {
    try {
      const p = new URL(u);
      return p.protocol === "https:" && !p.username && !p.password;
    } catch {
      return false;
    }
  });

  const mention: XMentionInput = {
    id: "999999999999999999",
    authorId: "111111111111111111",
    authorHandle: cleanHandle,
    ...(input.authorLocation ? { authorLocation: input.authorLocation } : {}),
    text: input.text,
    urls: [],
    ...(geo ? { geo } : {}),
    ...(input.parentText
      ? {
          parentTweet: {
            id: "888888888888888888",
            text: input.parentText,
            urls: safeParentUrls
          }
        }
      : {})
  };

  const snapshot = await getLiveAtlasSnapshot();
  const result = await processXMention(mention, {
    snapshot,
    dryRun: true
  });

  return jsonApiResponse(
    {
      ok: true,
      dryRun: true,
      intent: result.intent,
      shouldReply: result.shouldReply,
      ...(result.ignoredReason ? { ignoredReason: result.ignoredReason } : {}),
      location: result.location,
      replyText: result.replyText,
      replyWeightedLength: measureWeightedTweetLength(result.replyText),
      ...(result.previewAction ? { previewAction: result.previewAction } : {})
    },
    { status: 200, cacheControl: "no-store" }
  );
}
