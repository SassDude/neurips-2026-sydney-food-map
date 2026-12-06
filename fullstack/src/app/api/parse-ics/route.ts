import { NextResponse } from "next/server";
import { z } from "zod";
import { MAX_ICS_CHARS, parseIcsText } from "@/lib/ics";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readRequestTextBounded, safeFetchPublicText } from "@/lib/ssrf";

export const runtime = "nodejs";

const BodySchema = z.object({
  url: z.string().trim().max(2048).optional(),
  text: z.string().max(MAX_ICS_CHARS).optional()
});

const GENERIC_ERROR = "Unable to fetch or parse calendar .ics feed.";

export async function POST(request: Request) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimitDistributed(`parse-ics:${clientIp}`, 20, 60_000);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many calendar import requests. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  try {
    const rawBody = await readRequestTextBounded(request, MAX_ICS_CHARS + 4096);
    const parsedJson = JSON.parse(rawBody);
    const parsed = BodySchema.safeParse(parsedJson);
    if (!parsed.success) {
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 400 });
    }

    let raw = parsed.data.text || "";
    if (!raw && parsed.data.url) {
      const resp = await safeFetchPublicText(parsed.data.url, {
        timeoutMs: 8000,
        maxBytes: MAX_ICS_CHARS,
        maxRedirects: 3,
        userAgent: "WheresGoodCalendarSync/1.0"
      });
      if (resp.status < 200 || resp.status >= 300) {
        return NextResponse.json({ error: GENERIC_ERROR }, { status: 400 });
      }
      raw = resp.text;
    }

    if (!raw.includes("BEGIN:VCALENDAR") && !raw.includes("BEGIN:VEVENT")) {
      return NextResponse.json({ error: GENERIC_ERROR }, { status: 400 });
    }

    const events = parseIcsText(raw);
    return NextResponse.json({ events });
  } catch {
    return NextResponse.json({ error: GENERIC_ERROR }, { status: 400 });
  }
}
