import {
  normalizeBookingDateTime,
  resolveVenueBooking,
  selectNearestBookingSlots,
  type SevenRoomsShiftLike
} from "./bookings";
import type { CitySlug } from "./cities";
import { readStreamTextBounded } from "./ssrf";
import type { BookingMode, BookingTimeSlot, Venue } from "./types";

const VENUE_CACHE_TTL_MS = 5 * 60_000;
const FAILURE_TTL_MS = 60_000;
const BATCH_CACHE_TTL_MS = 10 * 60_000;
const MAX_VENUE_CACHE_ENTRIES = 300;
const MAX_BATCH_CACHE_ENTRIES = 24;
// High-inventory venues (e.g., Hanoi Hannah ~449 KB, Fratelli Fresh ~330 KB) exceed 192 KiB.
export const MAX_BOOKING_SLOTS_RESPONSE_BYTES = 786_432;
export const SEVENROOMS_SLUG_RE = /^[a-z0-9_-]{2,64}$/i;

export interface VenueBookingSlotsResult {
  venueId: string;
  venueName: string;
  city: CitySlug;
  bookingMode: BookingMode;
  bookingProvider: string | null;
  bookingUrl: string | null;
  inAppBookable: boolean;
  available: boolean;
  liveSlotsSupported: boolean;
  provider: "SevenRooms" | null;
  date: string;
  time: string;
  guests: number;
  slots: BookingTimeSlot[];
  fetchedAt: string;
  cached: boolean;
}

export interface CityTonightAvailabilityItem {
  id: string;
  name: string;
  cuisine: string;
  neighborhood: string;
  price?: string;
  bookingProvider: string | null;
  bookingUrl: string | null;
  url: string;
  slots: BookingTimeSlot[];
}

export interface CityTonightAvailabilityResult {
  city: CitySlug;
  date: string;
  time: string;
  guests: number;
  availableVenueIds: string[];
  slotsByVenueId: Record<string, BookingTimeSlot[]>;
  venues: CityTonightAvailabilityItem[];
  checkedCount: number;
  availableCount: number;
  fetchedAt: string;
  cached: boolean;
}

interface CachedVenueSlotsEntry {
  available: boolean;
  provider: "SevenRooms" | null;
  slots: BookingTimeSlot[];
  fetchedAt: string;
  expiresAt: number;
}

interface CachedCityTonightEntry {
  data: Omit<CityTonightAvailabilityResult, "cached">;
  expiresAt: number;
}

const venueSlotsCache = new Map<string, CachedVenueSlotsEntry>();
const inflightVenueLookups = new Map<string, Promise<CachedVenueSlotsEntry>>();
const cityTonightCache = new Map<string, CachedCityTonightEntry>();
const inflightCityLookups = new Map<
  string,
  Promise<Omit<CityTonightAvailabilityResult, "cached">>
>();

export function clearBookingAvailabilityCaches(): void {
  venueSlotsCache.clear();
  inflightVenueLookups.clear();
  cityTonightCache.clear();
  inflightCityLookups.clear();
}

function pruneMapOldest<K, V>(map: Map<K, V>, maxEntries: number): void {
  while (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey === undefined) break;
    map.delete(oldestKey);
  }
}

export function resolveTonightTarget(
  city: CitySlug,
  now: Date = new Date()
): { date: string; time: string; srDate: string; dateTime: string } {
  const timeZone =
    city === "melbourne" ? "Australia/Melbourne" : "Australia/Sydney";
  let date = "2026-12-08";
  let hour = 18;
  let minute = 0;

  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23"
    }).formatToParts(now);
    const get = (t: string) =>
      parts.find((p) => p.type === t)?.value || "";
    const y = get("year");
    const m = get("month");
    const d = get("day");
    const hNum = Number(get("hour"));
    const mNum = Number(get("minute"));
    if (/^\d{4}$/.test(y) && /^\d{2}$/.test(m) && /^\d{2}$/.test(d)) {
      date = `${y}-${m}-${d}`;
    }
    if (Number.isFinite(hNum) && Number.isFinite(mNum)) {
      hour = hNum;
      minute = mNum;
    }
  } catch {
    // Fallback to default conference window
  }

  let targetMinutes = 19 * 60;
  const currentMinutes = hour * 60 + minute;
  if (currentMinutes >= 18 * 60 && currentMinutes <= 20 * 60 + 45) {
    targetMinutes = Math.min(
      21 * 60,
      Math.ceil((currentMinutes + 15) / 30) * 30
    );
  } else if (currentMinutes > 20 * 60 + 45) {
    targetMinutes = 21 * 60;
  }

  const th = String(Math.floor(targetMinutes / 60)).padStart(2, "0");
  const tm = String(targetMinutes % 60).padStart(2, "0");
  const time = `${th}:${tm}`;
  const [, mm, dd] = date.split("-");
  const yyyy = date.slice(0, 4);
  return {
    date,
    time,
    srDate: `${mm}-${dd}-${yyyy}`,
    dateTime: `${date}T${time}`
  };
}

async function fetchSevenRoomsAvailabilityRaw(
  slug: string,
  date: string,
  srDate: string,
  time: string,
  guests: number,
  timeoutMs: number,
  fetchImpl: typeof fetch
): Promise<CachedVenueSlotsEntry> {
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
    const resp = await fetchImpl(endpoint.toString(), {
      method: "GET",
      headers: {
        Accept: "application/json",
        "User-Agent": "wheresgood-food-atlas/1.0 (+https://wheresgood.food)"
      },
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs)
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
    const text = await readStreamTextBounded(
      resp,
      MAX_BOOKING_SLOTS_RESPONSE_BYTES
    );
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
      expiresAt: Date.now() + VENUE_CACHE_TTL_MS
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

export async function fetchVenueBookingSlots(
  venue: Venue,
  opts?: {
    date?: string;
    time?: string;
    dateTime?: string;
    guests?: number;
    now?: Date;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    bypassCache?: boolean;
  }
): Promise<VenueBookingSlotsResult> {
  const city: CitySlug = venue.city === "melbourne" ? "melbourne" : "sydney";
  const now = opts?.now ?? new Date();
  const parsedGuests = Number(opts?.guests ?? 2);
  const guests = Number.isFinite(parsedGuests)
    ? Math.max(1, Math.min(12, Math.round(parsedGuests)))
    : 2;

  const rawDate = (opts?.date || "").trim();
  const rawTime = (opts?.time || "").trim();
  const fallbackTarget = resolveTonightTarget(city, now);
  const dtCandidate =
    opts?.dateTime?.trim() ||
    (/^\d{4}-\d{2}-\d{2}$/.test(rawDate)
      ? `${rawDate}T${/^\d{2}:\d{2}$/.test(rawTime) ? rawTime : "19:00"}`
      : /^\d{2}:\d{2}$/.test(rawTime)
        ? `${fallbackTarget.date}T${rawTime}`
        : "2026-12-08T19:00");
  const { date, time, srDate } = normalizeBookingDateTime(dtCandidate);

  const resolvedBooking = resolveVenueBooking(venue, {
    dateTimeLocal: `${date}T${time}`,
    guests
  });
  const slug =
    venue.booking_embed_type === "sevenrooms" && venue.booking_embed_id
      ? venue.booking_embed_id.trim()
      : "";
  const supportsSevenRooms =
    venue.business_status !== "CLOSED_PERMANENTLY" &&
    resolvedBooking.mode === "embedded" &&
    resolvedBooking.embedType === "sevenrooms" &&
    SEVENROOMS_SLUG_RE.test(slug);

  if (!supportsSevenRooms) {
    return {
      venueId: venue.id,
      venueName: venue.name,
      city,
      bookingMode: resolvedBooking.mode,
      bookingProvider: resolvedBooking.provider,
      bookingUrl: resolvedBooking.externalUrl,
      inAppBookable: resolvedBooking.mode === "embedded",
      available: false,
      liveSlotsSupported: false,
      provider: null,
      date,
      time,
      guests,
      slots: [],
      fetchedAt: now.toISOString(),
      cached: false
    };
  }

  const cacheKey = `${slug}|${date}|${time}|${guests}`;
  if (!opts?.bypassCache) {
    const cached = venueSlotsCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        venueId: venue.id,
        venueName: venue.name,
        city,
        bookingMode: resolvedBooking.mode,
        bookingProvider: resolvedBooking.provider,
        bookingUrl: resolvedBooking.externalUrl,
        inAppBookable: true,
        available: cached.available,
        liveSlotsSupported: true,
        provider: cached.provider,
        date,
        time,
        guests,
        slots: cached.slots,
        fetchedAt: cached.fetchedAt,
        cached: true
      };
    }
  }

  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const timeoutMs = opts?.timeoutMs ?? 6000;

  let entry: CachedVenueSlotsEntry;
  if (opts?.bypassCache) {
    entry = await fetchSevenRoomsAvailabilityRaw(
      slug,
      date,
      srDate,
      time,
      guests,
      timeoutMs,
      fetchImpl
    );
  } else {
    let lookup = inflightVenueLookups.get(cacheKey);
    if (!lookup) {
      lookup = fetchSevenRoomsAvailabilityRaw(
        slug,
        date,
        srDate,
        time,
        guests,
        timeoutMs,
        fetchImpl
      ).finally(() => inflightVenueLookups.delete(cacheKey));
      inflightVenueLookups.set(cacheKey, lookup);
    }
    entry = await lookup;
    pruneMapOldest(venueSlotsCache, MAX_VENUE_CACHE_ENTRIES);
    venueSlotsCache.set(cacheKey, entry);
  }

  return {
    venueId: venue.id,
    venueName: venue.name,
    city,
    bookingMode: resolvedBooking.mode,
    bookingProvider: resolvedBooking.provider,
    bookingUrl: resolvedBooking.externalUrl,
    inAppBookable: true,
    available: entry.available,
    liveSlotsSupported: true,
    provider: entry.provider,
    date,
    time,
    guests,
    slots: entry.slots,
    fetchedAt: entry.fetchedAt,
    cached: false
  };
}

export function snapTimeToHalfHour(time24: string): string {
  const m = String(time24 || "")
    .trim()
    .match(/^(\d{2}):(\d{2})$/);
  if (!m) return "19:00";
  const hh = Math.min(23, Math.max(0, Number(m[1])));
  const mm = Number(m[2]) >= 30 ? "30" : "00";
  return `${String(hh).padStart(2, "0")}:${mm}`;
}

export async function fetchCityTonightAvailability(
  venues: Venue[],
  city: CitySlug,
  opts?: {
    date?: string;
    time?: string;
    guests?: number;
    now?: Date;
    concurrency?: number;
    timeoutMs?: number;
    batchTimeoutMs?: number;
    fetchImpl?: typeof fetch;
    bypassCache?: boolean;
  }
): Promise<CityTonightAvailabilityResult> {
  const now = opts?.now ?? new Date();
  const tonight = resolveTonightTarget(city, now);
  const rawDate = (opts?.date || "").trim();
  const rawTime = (opts?.time || "").trim();
  const dtCandidate = `${/^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : tonight.date}T${/^\d{2}:\d{2}$/.test(rawTime) ? rawTime : tonight.time}`;
  const { date, time: normalizedTime } = normalizeBookingDateTime(dtCandidate);
  const time = snapTimeToHalfHour(normalizedTime);

  const parsedGuests = Number(opts?.guests ?? 2);
  const guests = Number.isFinite(parsedGuests)
    ? Math.max(1, Math.min(12, Math.round(parsedGuests)))
    : 2;

  const cacheKey = `${city}|${date}|${time}|${guests}`;
  if (!opts?.bypassCache) {
    const cached = cityTonightCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return { ...cached.data, cached: true };
    }
  }

  const runBatch = async (): Promise<
    Omit<CityTonightAvailabilityResult, "cached">
  > => {
    const candidates = venues.filter(
      (v) =>
        (v.city === "melbourne" ? "melbourne" : "sydney") === city &&
        v.tier !== "hq" &&
        v.tier !== "precinct" &&
        v.business_status !== "CLOSED_PERMANENTLY" &&
        v.booking_mode === "embedded" &&
        v.booking_embed_type === "sevenrooms" &&
        v.booking_embed_id &&
        SEVENROOMS_SLUG_RE.test(v.booking_embed_id.trim())
    );

    const concurrency = Math.max(1, Math.min(10, opts?.concurrency ?? 6));
    const baseTimeoutMs = opts?.timeoutMs ?? 4500;
    const batchDeadlineMs =
      Date.now() + Math.max(1000, opts?.batchTimeoutMs ?? 12_000);
    const perVenue: Array<{ venue: Venue; res: VenueBookingSlotsResult }> = [];
    let cursor = 0;

    async function worker() {
      while (cursor < candidates.length) {
        const remainingMs = batchDeadlineMs - Date.now();
        if (remainingMs <= 400) break;
        const idx = cursor++;
        const venue = candidates[idx];
        const res = await fetchVenueBookingSlots(venue, {
          date,
          time,
          guests,
          now,
          timeoutMs: Math.min(baseTimeoutMs, remainingMs),
          fetchImpl: opts?.fetchImpl,
          bypassCache: opts?.bypassCache
        });
        perVenue.push({ venue, res });
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(concurrency, candidates.length) }, () =>
        worker()
      )
    );

    const slotsByVenueId: Record<string, BookingTimeSlot[]> = {};
    const availableItems: Array<{
      rank: number;
      item: CityTonightAvailabilityItem;
    }> = [];

    for (const { venue, res } of perVenue) {
      if (!res.available || res.slots.length === 0) continue;
      slotsByVenueId[venue.id] = res.slots;
      availableItems.push({
        rank: venue.rank || 999,
        item: {
          id: venue.id,
          name: venue.name,
          cuisine: venue.cuisine,
          neighborhood: venue.neighborhood,
          ...(venue.price ? { price: venue.price } : {}),
          bookingProvider: res.bookingProvider,
          bookingUrl: res.bookingUrl,
          url: `https://wheresgood.food/?venue=${encodeURIComponent(venue.id)}`,
          slots: res.slots
        }
      });
    }

    availableItems.sort(
      (a, b) => a.rank - b.rank || a.item.name.localeCompare(b.item.name)
    );
    const items = availableItems.map((entry) => entry.item);

    return {
      city,
      date,
      time,
      guests,
      availableVenueIds: items.map((i) => i.id),
      slotsByVenueId,
      venues: items,
      checkedCount: candidates.length,
      availableCount: items.length,
      fetchedAt: new Date().toISOString()
    };
  };

  if (opts?.bypassCache) {
    const fresh = await runBatch();
    return { ...fresh, cached: false };
  }

  let inflight = inflightCityLookups.get(cacheKey);
  if (!inflight) {
    inflight = runBatch().finally(() => inflightCityLookups.delete(cacheKey));
    inflightCityLookups.set(cacheKey, inflight);
  }
  const fresh = await inflight;
  pruneMapOldest(cityTonightCache, MAX_BATCH_CACHE_ENTRIES);
  cityTonightCache.set(cacheKey, {
    data: fresh,
    expiresAt: Date.now() + BATCH_CACHE_TTL_MS
  });
  return { ...fresh, cached: false };
}
