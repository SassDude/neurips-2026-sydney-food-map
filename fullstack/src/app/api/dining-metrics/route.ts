import { analyticsTable, betaSignal, recordSignal } from "@/lib/beta-analytics";
import { diningPool } from "@/lib/dinner-service";
import { isAllowedAppOrigin } from "@/lib/feedback-server";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readRequestTextBounded } from "@/lib/ssrf";

let ready: Promise<unknown> | undefined;

export async function POST(request: Request) {
  const url = process.env.DINNER_DATABASE_URL;
  if (!url || process.env.NEXT_PUBLIC_DINING_ANALYTICS !== "1") return new Response(null, { status: 503 });
  if (!isAllowedAppOrigin(request)) return new Response(null, { status: 403 });
  let input: unknown;
  try { input = JSON.parse(await readRequestTextBounded(request, 512)); }
  catch { return new Response(null, { status: 400 }); }
  const parsed = betaSignal.safeParse(input);
  if (!parsed.success) return new Response(null, { status: 400 });
  try {
    const limit = await checkRateLimitDistributed("dining:" + getClientIp(request), 120, 60000);
    if (!limit.allowed) return new Response(null, { status: 429 });
    const pool = diningPool(url);
    ready ??= pool.query(analyticsTable).catch(error => { ready = undefined; throw error; });
    await ready;
    await recordSignal(pool, parsed.data);
    return new Response(null, { status: 204 });
  } catch { return new Response(null, { status: 503 }); }
}
