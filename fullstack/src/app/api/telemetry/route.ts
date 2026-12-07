import { ConvexHttpClient } from "convex/browser";
import { NextResponse } from "next/server";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import { isAllowedAppOrigin } from "@/lib/feedback-server";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readRequestTextBounded } from "@/lib/ssrf";
import { EXIT_OUTCOMES, RETURN_GAP_BUCKETS } from "@/lib/telemetry";
import { normalizeConvexUrl } from "@/lib/url-safety";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 4_096;
const IP_LIMIT_MAX = 30;
const IP_LIMIT_WINDOW_MS = 10 * 60_000;
const GLOBAL_LIMIT_MAX = 600;
const GLOBAL_LIMIT_WINDOW_MS = 10 * 60_000;

const TelemetryBodySchema = z.object({
  visitId: z.string().trim().regex(/^[A-Za-z0-9_-]{8,48}$/),
  cohortDay: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  visitDay: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/),
  daysSinceFirst: z.number().int().min(0).max(365),
  visitNumber: z.number().int().min(1).max(999),
  returnGapBucket: z.enum(RETURN_GAP_BUCKETS),
  city: z.enum(["sydney", "melbourne"]),
  entryReferrer: z.string().trim().min(1).max(64),
  inAppBrowser: z.string().trim().min(1).max(32),
  viewport: z.enum(["mobile", "desktop"]),
  dwellSec: z.number().int().min(0).max(7200),
  maxScrollPct: z.number().int().min(0).max(100),
  firstActionSec: z.number().int().min(0).max(7200).optional(),
  actionsCount: z.number().int().min(0).max(500),
  tabsVisited: z.array(z.string().trim().min(1).max(24)).max(8),
  venuesOpenedCount: z.number().int().min(0).max(200),
  zeroResultHits: z.number().int().min(0).max(100),
  authOpened: z.boolean(),
  authCompleted: z.boolean(),
  exitOutcome: z.enum(EXIT_OUTCOMES),
  lastAction: z.string().trim().min(1).max(80)
});

export async function POST(request: Request) {
  if (!isAllowedAppOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: "Forbidden origin." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  let rawText: string;
  try {
    rawText = await readRequestTextBounded(request, MAX_BODY_BYTES);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Telemetry payload too large." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsedResult = TelemetryBodySchema.safeParse(jsonBody);
  if (!parsedResult.success) {
    return NextResponse.json(
      { ok: false, error: "Invalid telemetry payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const clientIp = getClientIp(request);
  const ipLimit = await checkRateLimitDistributed(
    `telemetry:ip:${clientIp}`,
    IP_LIMIT_MAX,
    IP_LIMIT_WINDOW_MS
  );
  if (!ipLimit.allowed) {
    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" }
    });
  }

  const globalLimit = await checkRateLimitDistributed(
    "telemetry:global",
    GLOBAL_LIMIT_MAX,
    GLOBAL_LIMIT_WINDOW_MS
  );
  if (!globalLimit.allowed) {
    return new NextResponse(null, {
      status: 204,
      headers: { "Cache-Control": "no-store" }
    });
  }

  const convexUrl = normalizeConvexUrl(
    process.env.NEXT_PUBLIC_CONVEX_URL,
    process.env.NODE_ENV !== "production"
  );
  if (convexUrl) {
    try {
      const client = new ConvexHttpClient(convexUrl);
      await client.mutation(api.venues.upsertSessionSummary, parsedResult.data);
    } catch {
      // Non-fatal: beacon drop-off must never surface errors to client
    }
  }

  return new NextResponse(null, {
    status: 204,
    headers: { "Cache-Control": "no-store" }
  });
}
