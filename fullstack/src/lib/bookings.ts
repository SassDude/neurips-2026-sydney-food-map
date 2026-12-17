import { CITY_CONFIGS, type CitySlug } from "./cities.ts";
import type {
  BookingEmbedType,
  BookingMode,
  BookingTimeSlot,
  Venue
} from "./types";

export interface ResolvedVenueBooking {
  mode: BookingMode;
  provider: string | null;
  externalUrl: string | null;
  embedType: BookingEmbedType | null;
  embedUrl: string | null;
  embedId: string | null;
  note: string | null;
  isClosed: boolean;
}

const DEFAULT_BOOKING_ISO = "2026-12-08T19:00";

export function advanceYmdOneDay(ymd: string): string {
  const m = String(ymd || "")
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (!m) return ymd;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const next = new Date(Date.UTC(year, month - 1, day + 1));
  if (Number.isNaN(next.getTime())) return ymd;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

export function parseZonedDateTimeToMs(
  dateTimeLocal: string,
  timeZone: string
): number {
  const m = String(dateTimeLocal || "")
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return Number.NaN;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  const hour = Number(m[4]);
  const minute = Number(m[5]);
  const second = Number(m[6] || "0");
  const probe = new Date(Date.UTC(year, month - 1, day, hour, minute, second));
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59 ||
    second < 0 ||
    second > 59
  ) {
    return Number.NaN;
  }
  const utcGuess = probe.getTime();

  try {
    const dtf = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    });
    const readZonedUtcMs = (ms: number): number => {
      const parts = dtf.formatToParts(new Date(ms));
      const get = (type: string) =>
        Number(parts.find((p) => p.type === type)?.value || "0");
      const rawHour = get("hour");
      return Date.UTC(
        get("year"),
        get("month") - 1,
        get("day"),
        rawHour === 24 ? 0 : rawHour,
        get("minute"),
        get("second")
      );
    };
    const offset1 = readZonedUtcMs(utcGuess) - utcGuess;
    const cand = utcGuess - offset1;
    const offset2 = readZonedUtcMs(cand) - cand;
    const resolved = utcGuess - offset2;
    return Number.isFinite(resolved) ? resolved : utcGuess;
  } catch {
    return utcGuess;
  }
}

export function getUpcomingCityBookingIso(
  now = new Date(),
  city?: CitySlug
): string {
  const timeZone = CITY_CONFIGS[city || "sydney"]?.timezone || "Australia/Sydney";
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      hourCycle: "h23"
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || "";
    const y = get("year");
    const m = get("month");
    const d = get("day");
    const rawHr = Number(get("hour") || "12");
    const hr = rawHr === 24 ? 0 : rawHr;
    if (y && m && d) {
      const todayYmd = `${y}-${m}-${d}`;
      if (hr >= 20) {
        return `${advanceYmdOneDay(todayYmd)}T19:00`;
      }
      return `${todayYmd}T19:00`;
    }
  } catch {
    // Fallback below
  }
  return DEFAULT_BOOKING_ISO;
}

function isSafeHttpUrlLocal(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1500) return false;
  for (let i = 0; i < trimmed.length; i += 1) {
    const code = trimmed.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return false;
  }
  try {
    const u = new URL(trimmed);
    return (
      (u.protocol === "https:" || u.protocol === "http:") &&
      !u.username &&
      !u.password
    );
  } catch {
    return false;
  }
}

function isGoogleMapsUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  try {
    const u = new URL(raw.trim());
    const h = u.hostname.toLowerCase();
    return (
      (h === "google.com" || h === "www.google.com") &&
      u.pathname.startsWith("/maps")
    );
  } catch {
    return false;
  }
}

export function isSafeBookingEmbedUrl(raw: string | undefined | null): boolean {
  if (!raw || typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 1500) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password || u.port || u.hash) {
      return false;
    }
    const host = u.hostname.toLowerCase();
    if (host === "www.sevenrooms.com") {
      return /^\/explore\/[a-z0-9_-]{2,64}\/reservations\/create\/search$/i.test(
        u.pathname
      );
    }
    if (host === "bookings.nowbookit.com") {
      if (u.pathname !== "/") return false;
      const acct = u.searchParams.get("accountid") || "";
      const vid = u.searchParams.get("venueid") || "";
      return (
        /^[0-9a-f-]{20,64}$/i.test(acct) && /^\d{1,12}$/.test(vid)
      );
    }
    if (host === "www.opentable.com.au") {
      if (u.pathname !== "/widget/reservation/canvas") return false;
      const rid = u.searchParams.get("rid") || "";
      return /^\d{1,12}$/.test(rid);
    }
    return false;
  } catch {
    return false;
  }
}

export function normalizeBookingDateTime(dateTimeLocal?: string): {
  date: string;
  time: string;
  srDate: string;
  iso: string;
} {
  const m = String(dateTimeLocal || "")
    .trim()
    .match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (m) {
    const year = Number(m[1]);
    const month = Number(m[2]);
    const day = Number(m[3]);
    const hour = Number(m[4]);
    const minute = Number(m[5]);
    const probe = new Date(Date.UTC(year, month - 1, day, hour, minute));
    if (
      probe.getUTCFullYear() === year &&
      probe.getUTCMonth() === month - 1 &&
      probe.getUTCDate() === day &&
      hour >= 0 &&
      hour <= 23 &&
      minute >= 0 &&
      minute <= 59
    ) {
      const date = `${m[1]}-${m[2]}-${m[3]}`;
      const time = `${m[4]}:${m[5]}`;
      return {
        date,
        time,
        srDate: `${m[2]}-${m[3]}-${m[1]}`,
        iso: `${date}T${time}`
      };
    }
  }
  return {
    date: "2026-12-08",
    time: "19:00",
    srDate: "12-08-2026",
    iso: DEFAULT_BOOKING_ISO
  };
}

export function resolveVenueBooking(
  venue: Pick<
    Venue,
    | "business_status"
    | "booking_mode"
    | "booking_provider"
    | "booking_url"
    | "booking_embed_type"
    | "booking_embed_id"
    | "booking_embed_url"
    | "booking_note"
    | "opentable_rid"
  >,
  opts?: { dateTimeLocal?: string; guests?: number }
): ResolvedVenueBooking {
  if (venue.business_status === "CLOSED_PERMANENTLY") {
    return {
      mode: "walk_in",
      provider: null,
      externalUrl: null,
      embedType: null,
      embedUrl: null,
      embedId: null,
      note: venue.booking_note || "Permanently closed.",
      isClosed: true
    };
  }

  const { date, time, srDate } = normalizeBookingDateTime(opts?.dateTimeLocal);
  const guests = Math.max(1, Math.min(20, Math.round(opts?.guests ?? 2)));
  const embedType = venue.booking_embed_type || null;
  const hasSafeDirectUrl =
    isSafeHttpUrlLocal(venue.booking_url) && !isGoogleMapsUrl(venue.booking_url);

  const rawMode: BookingMode =
    venue.booking_mode ||
    (embedType ? "embedded" : hasSafeDirectUrl ? "external" : "walk_in");

  if (rawMode === "walk_in") {
    return {
      mode: "walk_in",
      provider: null,
      externalUrl: null,
      embedType: null,
      embedUrl: null,
      embedId: null,
      note: venue.booking_note || null,
      isClosed: false
    };
  }

  if (rawMode === "embedded" && embedType === "sevenrooms" && venue.booking_embed_id) {
    const slug = venue.booking_embed_id.trim();
    if (/^[a-z0-9_-]{2,64}$/i.test(slug)) {
      const u = new URL(
        `https://www.sevenrooms.com/explore/${encodeURIComponent(slug)}/reservations/create/search`
      );
      u.searchParams.set("date", srDate);
      u.searchParams.set("start_time", time);
      u.searchParams.set("party_size", String(guests));
      const candidate = u.toString();
      const safeEmbed = isSafeBookingEmbedUrl(candidate) ? candidate : null;
      return {
        mode: safeEmbed ? "embedded" : "external",
        provider: venue.booking_provider || "SevenRooms",
        externalUrl: candidate,
        embedType: "sevenrooms",
        embedUrl: safeEmbed,
        embedId: slug,
        note: venue.booking_note || null,
        isClosed: false
      };
    }
  }

  if (
    rawMode === "embedded" &&
    embedType === "nowbookit" &&
    venue.booking_embed_url &&
    isSafeHttpUrlLocal(venue.booking_embed_url)
  ) {
    try {
      const u = new URL(venue.booking_embed_url);
      u.searchParams.set("date", date);
      u.searchParams.set("time", time);
      u.searchParams.set("pax", String(guests));
      const candidate = u.toString();
      const safeEmbed = isSafeBookingEmbedUrl(candidate) ? candidate : null;
      return {
        mode: safeEmbed ? "embedded" : "external",
        provider: venue.booking_provider || "NowBookIt",
        externalUrl:
          (hasSafeDirectUrl && venue.booking_url) || venue.booking_embed_url,
        embedType: "nowbookit",
        embedUrl: safeEmbed,
        embedId: u.searchParams.get("venueid") || null,
        note: venue.booking_note || null,
        isClosed: false
      };
    } catch {
      // fall through
    }
  }

  if (
    rawMode === "embedded" &&
    embedType === "opentable" &&
    (venue.booking_embed_id || venue.opentable_rid)
  ) {
    const rid = String(venue.booking_embed_id || venue.opentable_rid || "").replace(
      /[^0-9]/g,
      ""
    );
    if (/^\d{1,12}$/.test(rid)) {
      const eu = new URL("https://www.opentable.com.au/widget/reservation/canvas");
      eu.searchParams.set("rid", rid);
      eu.searchParams.set("type", "standard");
      eu.searchParams.set("theme", "standard");
      eu.searchParams.set("lang", "en-AU");
      eu.searchParams.set("datetime", `${date}T${time}`);
      eu.searchParams.set("covers", String(guests));
      eu.searchParams.set("iframe", "true");
      const candidate = eu.toString();
      const safeEmbed = isSafeBookingEmbedUrl(candidate) ? candidate : null;
      const extUrl = `https://www.opentable.com.au/restref/client/?rid=${encodeURIComponent(rid)}&lang=en-AU&covers=${guests}&dateTime=${encodeURIComponent(`${date}T${time}:00`)}`;
      return {
        mode: safeEmbed ? "embedded" : "external",
        provider: venue.booking_provider || "OpenTable",
        externalUrl: extUrl,
        embedType: "opentable",
        embedUrl: safeEmbed,
        embedId: rid,
        note: venue.booking_note || null,
        isClosed: false
      };
    }
  }

  if (hasSafeDirectUrl && venue.booking_url) {
    return {
      mode: "external",
      provider: venue.booking_provider || "Venue Website",
      externalUrl: venue.booking_url.trim(),
      embedType: null,
      embedUrl: null,
      embedId: null,
      note: venue.booking_note || null,
      isClosed: false
    };
  }

  return {
    mode: "walk_in",
    provider: null,
    externalUrl: null,
    embedType: null,
    embedUrl: null,
    embedId: null,
    note: venue.booking_note || null,
    isClosed: false
  };
}

export function format24hToLabel(time24: string): string {
  const m = time24.match(/^(\d{2}):(\d{2})$/);
  if (!m) return time24;
  const h24 = Number(m[1]);
  const min = m[2];
  const period = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${min} ${period}`;
}

export function parseSevenRoomsTimeTo24h(
  rawTime: string
): { time24: string; label: string; minutes: number } | null {
  const s = String(rawTime || "").trim();
  if (!s) return null;
  const ampm = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?\s*([AP]M)$/i);
  if (ampm) {
    let h = Number(ampm[1]);
    const min = Number(ampm[2]);
    const mer = ampm[3].toUpperCase();
    if (h < 1 || h > 12 || min < 0 || min > 59) return null;
    if (mer === "PM" && h !== 12) h += 12;
    if (mer === "AM" && h === 12) h = 0;
    const time24 = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
    return {
      time24,
      label: format24hToLabel(time24),
      minutes: h * 60 + min
    };
  }
  const h24m = s.match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (h24m) {
    const h = Number(h24m[1]);
    const min = Number(h24m[2]);
    if (h < 0 || h > 23 || min < 0 || min > 59) return null;
    const time24 = `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
    return {
      time24,
      label: format24hToLabel(time24),
      minutes: h * 60 + min
    };
  }
  return null;
}

export interface SevenRoomsShiftLike {
  title?: string;
  shift_category?: string;
  times?: Array<{
    time?: string;
    type?: string;
    access_persistent_id?: string | null;
  }>;
}

export function selectNearestBookingSlots(
  shifts: SevenRoomsShiftLike[] | undefined,
  targetTime24 = "19:00",
  maxCount = 8
): BookingTimeSlot[] {
  if (!Array.isArray(shifts) || shifts.length === 0) return [];
  const targetParsed = parseSevenRoomsTimeTo24h(targetTime24);
  const targetMin = targetParsed ? targetParsed.minutes : 19 * 60;
  const dedup = new Map<
    string,
    { slot: BookingTimeSlot; minutes: number; dist: number }
  >();

  for (const sh of shifts) {
    const shiftTitle =
      typeof sh?.title === "string" && sh.title.trim()
        ? sh.title.trim().slice(0, 60)
        : undefined;
    for (const t of sh?.times || []) {
      if (t?.type !== "book" && !t?.access_persistent_id) continue;
      if (!t?.time) continue;
      const parsed = parseSevenRoomsTimeTo24h(t.time);
      if (!parsed) continue;
      const dist = Math.abs(parsed.minutes - targetMin);
      const existing = dedup.get(parsed.time24);
      if (!existing || (!existing.slot.shift && shiftTitle)) {
        dedup.set(parsed.time24, {
          slot: {
            time24: parsed.time24,
            label: parsed.label,
            ...(shiftTitle ? { shift: shiftTitle } : {})
          },
          minutes: parsed.minutes,
          dist
        });
      }
    }
  }

  return Array.from(dedup.values())
    .sort((a, b) => a.dist - b.dist || a.minutes - b.minutes)
    .slice(0, Math.max(1, maxCount))
    .sort((a, b) => a.minutes - b.minutes)
    .map((entry) => entry.slot);
}

function escapeIcsText(raw: string): string {
  return String(raw || "")
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

function formatUtcIcsStamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

export function buildBookingIcsContent(
  venue: Pick<
    Venue,
    "id" | "name" | "address" | "neighborhood" | "tips" | "booking_url"
  > & { city?: CitySlug },
  dateTimeLocal?: string,
  guests = 2
): string {
  const { date, time } = normalizeBookingDateTime(dateTimeLocal);
  const pax = Math.max(1, Math.min(20, Math.round(guests)));
  const timeZone =
    CITY_CONFIGS[venue.city || "sydney"]?.timezone || "Australia/Sydney";
  const parsedStartMs = parseZonedDateTimeToMs(`${date}T${time}`, timeZone);
  const startMs = Number.isFinite(parsedStartMs)
    ? parsedStartMs
    : parseZonedDateTimeToMs(DEFAULT_BOOKING_ISO, timeZone) ||
      Date.parse("2026-12-08T19:00:00+11:00");
  const endMs = startMs + 90 * 60_000;
  const loc = venue.address
    ? `${venue.name}, ${venue.address}`
    : `${venue.name}, ${venue.neighborhood}`;

  const cleanBookingUrl = venue.booking_url?.trim();

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//wheresgood.food//Booking//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${venue.id}-${date}-${time.replace(":", "")}-${pax}@wheresgood.food`,
    `DTSTAMP:${formatUtcIcsStamp(Date.now())}`,
    `DTSTART:${formatUtcIcsStamp(startMs)}`,
    `DTEND:${formatUtcIcsStamp(endMs)}`,
    `SUMMARY:${escapeIcsText(`Table at ${venue.name} (${pax}p)`)}`,
    `LOCATION:${escapeIcsText(loc)}`,
    `DESCRIPTION:${escapeIcsText(`Reserved via wheresgood.food${venue.tips ? ` · ${venue.tips}` : ""}`)}`,
    ...(cleanBookingUrl && isSafeHttpUrlLocal(cleanBookingUrl)
      ? [`URL:${cleanBookingUrl}`]
      : []),
    "END:VEVENT",
    "END:VCALENDAR"
  ].join("\r\n");
}

export function downloadBookingIcs(
  venue: Pick<
    Venue,
    "id" | "name" | "address" | "neighborhood" | "tips" | "booking_url"
  > & { city?: CitySlug },
  dateTimeLocal?: string,
  guests = 2
): void {
  if (typeof window === "undefined") return;
  const content = buildBookingIcsContent(venue, dateTimeLocal, guests);
  const blob = new Blob([content], { type: "text/calendar;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${venue.id || "reservation"}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
