import { getLiveAtlasSnapshot, jsonApiResponse, optionsApiResponse } from "@/lib/agent-live";
import { parseItinerarySearchParams, planItineraryForAgent } from "@/lib/agent-query";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return optionsApiResponse();
}

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rl = checkRateLimit(`api-v1-itinerary:${clientIp}`, 120, 60_000);
  if (!rl.allowed) {
    return jsonApiResponse(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = parseItinerarySearchParams(searchParams);
  if (!parsed.success) {
    return jsonApiResponse(
      {
        error: "Invalid itinerary parameters.",
        details: parsed.error.issues.map((i) => i.message)
      },
      { status: 400 }
    );
  }

  const snapshot = await getLiveAtlasSnapshot();
  const plan = planItineraryForAgent(
    snapshot.publicLists,
    [...snapshot.venues, ...snapshot.melbourneVenues],
    parsed.data
  );
  if (!plan.ok) {
    return jsonApiResponse({ error: plan.error }, { status: plan.status });
  }

  return jsonApiResponse({
    meta: {
      ...plan.data.meta,
      lastSyncedLabel: snapshot.lastSyncedLabel,
      liveOverlay: snapshot.liveOverlay
    },
    days: plan.data.days,
    markdown: plan.data.markdown
  });
}
