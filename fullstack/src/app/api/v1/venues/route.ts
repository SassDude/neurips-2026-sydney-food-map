import { getLiveAtlasSnapshot, jsonApiResponse, optionsApiResponse } from "@/lib/agent-live";
import { inferCityFromOriginInput, parseVenueSearchParams, queryVenues } from "@/lib/agent-query";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return optionsApiResponse();
}

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rl = checkRateLimit(`api-v1-venues:${clientIp}`, 120, 60_000);
  if (!rl.allowed) {
    return jsonApiResponse(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const parsed = parseVenueSearchParams(searchParams);
  if (!parsed.success) {
    return jsonApiResponse(
      {
        error: "Invalid query parameters.",
        details: parsed.error.issues.map((i) => i.message)
      },
      { status: 400 }
    );
  }

  const snapshot = await getLiveAtlasSnapshot();
  const targetCity =
    parsed.data.city ?? inferCityFromOriginInput(parsed.data) ?? "sydney";
  const cityVenues =
    targetCity === "melbourne"
      ? (snapshot.melbourneVenues ?? [])
      : snapshot.venues;
  const result = queryVenues(cityVenues, { ...parsed.data, city: targetCity });
  if (!result.ok) {
    return jsonApiResponse({ error: result.error }, { status: 400 });
  }

  return jsonApiResponse({
    meta: {
      ...result.data.meta,
      lastSyncedLabel: snapshot.lastSyncedLabel,
      liveOverlay: snapshot.liveOverlay
    },
    venues: result.data.venues
  });
}
