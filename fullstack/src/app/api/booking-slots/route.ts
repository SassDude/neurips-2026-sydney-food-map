import { NextResponse } from "next/server";
import { fetchVenueBookingSlots } from "@/lib/booking-availability";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { loadMultiCityAtlasData } from "@/lib/venues-data";

export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rl = await checkRateLimitDistributed(
      `booking-slots:${clientIp}`,
      60,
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
    const venueId = (url.searchParams.get("venueId") || "").trim();
    if (!venueId || venueId.length > 96) {
      return NextResponse.json(
        { available: false, slots: [], reason: "missing_venue" },
        { status: 400 }
      );
    }

    const { allVenues } = loadMultiCityAtlasData();
    const venue = allVenues.find(
      (v) => v.id === venueId && v.tier !== "hq" && v.tier !== "precinct"
    );
    if (!venue || !venue.booking_embed_id || venue.booking_embed_type !== "sevenrooms") {
      return NextResponse.json(
        {
          venueId,
          available: false,
          provider: null,
          slots: [],
          source: "unsupported"
        },
        {
          headers: {
            "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600"
          }
        }
      );
    }

    const res = await fetchVenueBookingSlots(venue, {
      date: url.searchParams.get("date") || undefined,
      time: url.searchParams.get("time") || "19:00",
      dateTime: url.searchParams.get("dateTime") || undefined,
      guests: Number(url.searchParams.get("guests") || 2)
    });

    if (!res.liveSlotsSupported) {
      return NextResponse.json(
        {
          venueId: venue.id,
          available: false,
          provider: null,
          slots: [],
          source: "unsupported"
        },
        {
          headers: {
            "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600"
          }
        }
      );
    }

    return NextResponse.json(
      {
        venueId: res.venueId,
        available: res.available,
        provider: res.provider,
        date: res.date,
        time: res.time,
        guests: res.guests,
        slots: res.slots,
        fetchedAt: res.fetchedAt,
        cached: res.cached
      },
      {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600"
        }
      }
    );
  } catch {
    return NextResponse.json(
      { available: false, slots: [], error: "Unable to check availability." },
      { status: 500 }
    );
  }
}
