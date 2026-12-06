import { NextResponse } from "next/server";
import { parseIcsText } from "@/lib/ics";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { url?: string; text?: string };
    let raw = body.text || "";

    if (!raw && body.url) {
      const parsedUrl = new URL(body.url);
      if (!["http:", "https:"].includes(parsedUrl.protocol)) {
        return NextResponse.json(
          { error: "Calendar URL must start with http:// or https://." },
          { status: 400 }
        );
      }
      const resp = await fetch(parsedUrl.toString(), {
        headers: { "User-Agent": "WheresGoodCalendarSync/1.0" },
        signal: AbortSignal.timeout(8000)
      });
      if (!resp.ok) {
        return NextResponse.json(
          { error: `Calendar feed returned HTTP ${resp.status}.` },
          { status: 400 }
        );
      }
      raw = await resp.text();
    }

    if (!raw.includes("BEGIN:VCALENDAR") && !raw.includes("BEGIN:VEVENT")) {
      return NextResponse.json(
        { error: "Not a valid .ics calendar feed." },
        { status: 400 }
      );
    }

    const events = parseIcsText(raw);
    return NextResponse.json({ events });
  } catch {
    return NextResponse.json(
      { error: "Unable to fetch or parse calendar .ics feed." },
      { status: 400 }
    );
  }
}
