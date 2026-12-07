import { getLiveAtlasSnapshot, jsonApiResponse, optionsApiResponse } from "@/lib/agent-live";
import { getAtlasMeta } from "@/lib/agent-query";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function OPTIONS() {
  return optionsApiResponse();
}

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rl = checkRateLimit(`api-v1-meta:${clientIp}`, 120, 60_000);
  if (!rl.allowed) {
    return jsonApiResponse(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const snapshot = await getLiveAtlasSnapshot();
  const meta = getAtlasMeta(
    snapshot.venues,
    snapshot.meetups,
    snapshot.lastSyncedLabel,
    snapshot.liveOverlay,
    new Date(),
    { publicListsCount: snapshot.publicLists.length }
  );

  return jsonApiResponse(meta);
}
