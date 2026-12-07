import { z } from "zod";
import {
  getLiveAtlasSnapshot,
  jsonApiResponse,
  optionsApiResponse
} from "@/lib/agent-live";
import { getVenueDetail, SITE_BASE_URL } from "@/lib/agent-query";
import {
  fetchCityTonightAvailability,
  fetchVenueBookingSlots
} from "@/lib/booking-availability";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const BookingSlotsQuerySchema = z.object({
  venueId: z.string().trim().min(1).max(120).optional(),
  tonight: z.boolean().optional(),
  city: z.enum(["sydney", "melbourne"]).default("sydney"),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "date must use YYYY-MM-DD format")
    .optional(),
  time: z
    .string()
    .trim()
    .regex(/^\d{2}:\d{2}$/, "time must use HH:MM 24h format")
    .optional(),
  guests: z.number().int().min(1).max(12).default(2),
  limit: z.number().int().min(1).max(50).default(20)
});

function parseBoolParam(raw: string | null): unknown {
  if (raw === null) return undefined;
  const clean = raw.trim().toLowerCase();
  if (!clean) return undefined;
  if (clean === "true" || clean === "1" || clean === "yes") return true;
  if (clean === "false" || clean === "0" || clean === "no") return false;
  return raw;
}

export async function OPTIONS() {
  return optionsApiResponse();
}

export async function GET(request: Request) {
  const clientIp = getClientIp(request);
  const rl = await checkRateLimitDistributed(
    `api-v1-booking-slots:${clientIp}`,
    30,
    60_000
  );
  if (!rl.allowed) {
    return jsonApiResponse(
      { error: "Rate limit exceeded. Try again shortly." },
      { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
    );
  }

  const { searchParams } = new URL(request.url);
  const raw: Record<string, unknown> = {};
  const venueIdParam = searchParams.get("venueId") || searchParams.get("id");
  if (venueIdParam && venueIdParam.trim()) {
    raw.venueId = venueIdParam.trim();
  }
  const tonightParsed = parseBoolParam(searchParams.get("tonight"));
  if (tonightParsed !== undefined) raw.tonight = tonightParsed;

  const cityParam = searchParams.get("city");
  if (cityParam && cityParam.trim()) {
    raw.city = cityParam.trim().toLowerCase();
  }
  const dateParam = searchParams.get("date");
  if (dateParam && dateParam.trim()) raw.date = dateParam.trim();
  const timeParam = searchParams.get("time");
  if (timeParam && timeParam.trim()) raw.time = timeParam.trim();

  const guestsRaw = searchParams.get("guests");
  if (guestsRaw && guestsRaw.trim()) raw.guests = Number(guestsRaw);
  const limitRaw = searchParams.get("limit");
  if (limitRaw && limitRaw.trim()) raw.limit = Number(limitRaw);

  const parsed = BookingSlotsQuerySchema.safeParse(raw);
  if (!parsed.success) {
    return jsonApiResponse(
      {
        error: "Invalid booking-slots query parameters.",
        details: parsed.error.issues.map((i) => i.message)
      },
      { status: 400 }
    );
  }

  const params = parsed.data;
  const snapshot = await getLiveAtlasSnapshot();
  const allDining = [
    ...snapshot.venues,
    ...(snapshot.melbourneVenues ?? [])
  ].filter((v) => v.tier !== "hq" && v.tier !== "precinct");

  if (params.venueId) {
    const detail = getVenueDetail(allDining, params.venueId);
    if (!detail.found) {
      return jsonApiResponse(
        {
          error: "Venue not found",
          suggestions: detail.suggestions
        },
        { status: 404 }
      );
    }
    const matchedVenue = allDining.find((v) => v.id === detail.venue.id);
    if (!matchedVenue) {
      return jsonApiResponse({ error: "Venue not found" }, { status: 404 });
    }

    const booking = await fetchVenueBookingSlots(matchedVenue, {
      date: params.date,
      time: params.time,
      guests: params.guests
    });

    return jsonApiResponse({
      meta: {
        lastSyncedLabel: snapshot.lastSyncedLabel,
        liveOverlay: snapshot.liveOverlay
      },
      venue: {
        id: matchedVenue.id,
        name: matchedVenue.name,
        city: matchedVenue.city === "melbourne" ? "melbourne" : "sydney",
        cuisine: matchedVenue.cuisine,
        neighborhood: matchedVenue.neighborhood,
        url: `${SITE_BASE_URL}/?venue=${encodeURIComponent(matchedVenue.id)}`
      },
      booking
    });
  }

  const cityVenues =
    params.city === "melbourne"
      ? (snapshot.melbourneVenues ?? [])
      : snapshot.venues;
  const batch = await fetchCityTonightAvailability(cityVenues, params.city, {
    date: params.date,
    time: params.time,
    guests: params.guests
  });
  const sliced = batch.venues.slice(0, params.limit);

  return jsonApiResponse({
    meta: {
      city: batch.city,
      date: batch.date,
      time: batch.time,
      guests: batch.guests,
      checkedCount: batch.checkedCount,
      availableCount: batch.availableCount,
      returned: sliced.length,
      fetchedAt: batch.fetchedAt,
      cached: batch.cached,
      lastSyncedLabel: snapshot.lastSyncedLabel,
      liveOverlay: snapshot.liveOverlay
    },
    venues: sliced
  });
}
