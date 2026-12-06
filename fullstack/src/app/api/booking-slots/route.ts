import { NextResponse } from "next/server";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readStreamTextBounded } from "@/lib/ssrf";
import { loadMultiCityAtlasData } from "@/lib/venues-data";
import {
  normalizeBookingDateTime,
  selectNearestBookingSlots,
  type SevenRoomsShiftLike
} from "@/lib/bookings";
import type { BookingTimeSlot } from "@/lib/types";

export const runtime = "nodejs";

const CACHE_TTL_MS = 5 * 60_000;
const FAILURE_TTL_MS = 60_000;
const MAX_CACHE_ENTRIES = 200;
const MAX_RESPONSE_BYTES = 196_608;
const SEVENROOMS_SLUG_RE = /^[a-z0-9_-]{2,64}$/i;

interface CachedSlotsEntry {
  available: boolean;
  provider: "SevenRooms" | null;
  slots: BookingTimeSlot[];
  fetchedAt: string;
  expiresAt: number;
}

const slotsCache = new Map<string, CachedSlotsEntry>();
const inflightLookups = new Map<string, Promise<CachedSlotsEntry>>();

function pruneCacheIfFull() {
  while (slotsCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = slotsCache.keys().next().value;
    if (!oldestKey) break;
    slotsCache.delete(oldestKey);
  }
}

async function fetchSevenRoomsAvailability(
  slug: string,
  date: string,
  srDate: string,
  time: string,
  guests: number
): Promise<CachedSlotsEntry> {
  const endpoint = new URL(
    "https://www.sevenrooms.com/api-yoa/availability/widget/range"
  );
  endpoint.searchParams.set("venue", slug);
  endpoint.searchParams.set("time_slot", time);
  endpoint.searchParams.set("party_size", String(guests));
  endpoint.searchParams.set("halo_size_interval", "16");
  endpoint.searchParams.set("start_date", srDate);
  endpoint.searchParams.set("num_days", "1");
  endpoint.searchParams.set("channel", "SEVENROOMS_WIDGET");

  try {
    const resp = await fetch(endpoint.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "wheresgood-food-atlas/1.0 (+https://wheresgood.food)"
      },
      redirect: "error",
      signal: AbortSignal.timeout(6000)
    });
    if (!resp.ok) {
      return {
        available: false,
        provider: "SevenRooms",
        slots: [],
        fetchedAt: new Date().toISOString(),
        expiresAt: Date.now() + FAILURE_TTL_MS
      };
    }
    const text = await readStreamTextBounded(resp, MAX_RESPONSE_BYTES);
    const parsed = JSON.parse(text) as {
      data?: {
        availability?: Record<string, SevenRoomsShiftLike[]>;
      };
    };
    const shifts = parsed?.data?.availability?.[date];
    const slots = selectNearestBookingSlots(shifts, time, 8);
    return {
      available: true,
      provider: "SevenRooms",
      slots,
      fetchedAt: new Date().toISOString(),
      expiresAt: Date.now() + CACHE_TTL_MS
    };
  } catch {
    return {
      available: false,
      provider: "SevenRooms",
      slots: [],
      fetchedAt: new Date().toISOString(),
      expiresAt: Date.now() + FAILURE_TTL_MS
    };
  }
}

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
    if (
      !venue ||
      venue.business_status === "CLOSED_PERMANENTLY" ||
      venue.booking_mode !== "embedded" ||
      venue.booking_embed_type !== "sevenrooms" ||
      !venue.booking_embed_id ||
      !SEVENROOMS_SLUG_RE.test(venue.booking_embed_id.trim())
    ) {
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

    const slug = venue.booking_embed_id.trim();
    const rawDate = (url.searchParams.get("date") || "").trim();
    const rawTime = (url.searchParams.get("time") || "19:00").trim();
    const dtCandidate =
      /^\d{4}-\d{2}-\d{2}$/.test(rawDate) && /^\d{2}:\d{2}$/.test(rawTime)
        ? `${rawDate}T${rawTime}`
        : url.searchParams.get("dateTime") || "2026-12-08T19:00";
    const { date, time, srDate } = normalizeBookingDateTime(dtCandidate);

    const parsedGuests = Number(url.searchParams.get("guests") || 2);
    const guests = Number.isFinite(parsedGuests)
      ? Math.max(1, Math.min(12, Math.round(parsedGuests)))
      : 2;

    const cacheKey = `${slug}|${date}|${time}|${guests}`;
    const cached = slotsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json(
        {
          venueId: venue.id,
          available: cached.available,
          provider: cached.provider,
          date,
          time,
          guests,
          slots: cached.slots,
          fetchedAt: cached.fetchedAt,
          cached: true
        },
        {
          headers: {
            "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600"
          }
        }
      );
    }

    let lookup = inflightLookups.get(cacheKey);
    if (!lookup) {
      lookup = fetchSevenRoomsAvailability(slug, date, srDate, time, guests).finally(
        () => inflightLookups.delete(cacheKey)
      );
      inflightLookups.set(cacheKey, lookup);
    }

    const result = await lookup;
    pruneCacheIfFull();
    slotsCache.set(cacheKey, result);

    return NextResponse.json(
      {
        venueId: venue.id,
        available: result.available,
        provider: result.provider,
        date,
        time,
        guests,
        slots: result.slots,
        fetchedAt: result.fetchedAt,
        cached: false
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
