import { getLiveAtlasSnapshot, jsonApiResponse, optionsApiResponse } from "@/lib/agent-live";
import { parseMeetupSearchParams, queryMeetups } from "@/lib/agent-query";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return optionsApiResponse();
}

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rl = checkRateLimit(`api-v1-meetups:${clientIp}`, 120, 60_000);
  if (!rl.allowed) {
    return jsonApiResponse(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = parseMeetupSearchParams(searchParams);
  if (!parsed.success) {
    return jsonApiResponse(
      {
        error: "Invalid meetup query parameters.",
        details: parsed.error.issues.map((i) => i.message)
      },
      { status: 400 }
    );
  }

  const snapshot = await getLiveAtlasSnapshot();
  const result = queryMeetups(snapshot.meetups, parsed.data);
  if (!result.ok) {
    return jsonApiResponse({ error: result.error }, { status: 400 });
  }

  return jsonApiResponse({
    meta: {
      ...result.data.meta,
      lastSyncedLabel: snapshot.lastSyncedLabel,
      liveOverlay: snapshot.liveOverlay
    },
    meetups: result.data.meetups
  });
}
