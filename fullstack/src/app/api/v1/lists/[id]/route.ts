import { getLiveAtlasSnapshot, jsonApiResponse, optionsApiResponse } from "@/lib/agent-live";
import { getPublicListDetail } from "@/lib/agent-query";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return optionsApiResponse();
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const clientIp = getClientIp(request);
  const rl = checkRateLimit(`api-v1-list-detail:${clientIp}`, 120, 60_000);
  if (!rl.allowed) {
    return jsonApiResponse(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { id } = await context.params;
  const cleanId = (id || "").trim();
  if (!cleanId || cleanId.length > 120) {
    return jsonApiResponse(
      { error: "List id must be between 1 and 120 characters." },
      { status: 400 }
    );
  }

  const snapshot = await getLiveAtlasSnapshot();
  const detail = getPublicListDetail(
    snapshot.publicLists,
    [...snapshot.venues, ...snapshot.melbourneVenues],
    cleanId
  );
  if (!detail.found) {
    return jsonApiResponse(
      {
        error: "Public list not found",
        suggestions: detail.suggestions
      },
      { status: 404 }
    );
  }

  return jsonApiResponse({
    meta: {
      ...detail.meta,
      lastSyncedLabel: snapshot.lastSyncedLabel,
      liveOverlay: snapshot.liveOverlay
    },
    list: detail.list
  });
}
