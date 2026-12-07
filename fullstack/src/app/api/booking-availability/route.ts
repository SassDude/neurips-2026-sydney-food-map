import { NextResponse } from "next/server";
import { fetchCityTonightAvailability } from "@/lib/booking-availability";
import { parseCitySlug } from "@/lib/cities";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { loadMultiCityAtlasData } from "@/lib/venues-data";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rl = await checkRateLimitDistributed(
      `booking-availability:${clientIp}`,
      30,
      60_000
    );
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded. Please retry shortly." },
        {
          status: 429,
          headers: { "Retry-After": String(rl.retryAfterSec) }
        }
      );
    }

    const url = new URL(request.url);
    const cityParam = url.searchParams.get("city");
    const city = cityParam ? parseCitySlug(cityParam) : "sydney";
    if (!city) {
      return NextResponse.json(
        { error: "Invalid city parameter. Use sydney or melbourne." },
        { status: 400 }
      );
    }

    const rawDate = (url.searchParams.get("date") || "").trim();
    const rawTime = (url.searchParams.get("time") || "").trim();
    const guests = Number(url.searchParams.get("guests") || 2);

    const { allVenues } = loadMultiCityAtlasData();
    const result = await fetchCityTonightAvailability(allVenues, city, {
      date: /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : undefined,
      time: /^\d{2}:\d{2}$/.test(rawTime) ? rawTime : undefined,
      guests
    });

    return NextResponse.json(
      {
        city: result.city,
        date: result.date,
        time: result.time,
        guests: result.guests,
        availableVenueIds: result.availableVenueIds,
        slotsByVenueId: result.slotsByVenueId,
        checkedCount: result.checkedCount,
        availableCount: result.availableCount,
        fetchedAt: result.fetchedAt,
        cached: result.cached
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=600, stale-while-revalidate=600"
        }
      }
    );
  } catch {
    return NextResponse.json(
      {
        availableVenueIds: [],
        slotsByVenueId: {},
        error: "Unable to load tonight availability."
      },
      { status: 500 }
    );
  }
}
