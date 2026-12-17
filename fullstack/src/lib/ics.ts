import { parseZonedDateTimeToMs } from "./bookings.ts";
import { CITY_CONFIGS, type CitySlug } from "./cities.ts";

export interface CalendarBusyEvent {
  id: string;
  title: string;
  startMs: number;
  endMs: number;
}

export const MAX_ICS_CHARS = 1_500_000;
export const MAX_PARSED_EVENTS = 1000;

export class IcsBudgetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IcsBudgetError";
  }
}

function isValidTimeZone(timeZone: string): boolean {
  if (!timeZone) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

function parseIcsTimestamp(
  raw: string,
  timeZone: string = CITY_CONFIGS.sydney.timezone
): number | null {
  const trimmed = raw.trim();
  const colonIdx = trimmed.indexOf(":");
  const header = colonIdx !== -1 ? trimmed.slice(0, colonIdx) : "";
  const clean = colonIdx !== -1 ? trimmed.slice(colonIdx + 1).trim() : trimmed;

  const tzMatch = header.match(/;TZID=(?:"([^"]+)"|([^;:]+))/i);
  const rawTzid = (tzMatch?.[1] ?? tzMatch?.[2] ?? "").trim();
  const effectiveTimeZone = isValidTimeZone(rawTzid)
    ? rawTzid
    : isValidTimeZone(timeZone)
      ? timeZone
      : "UTC";

  // Format: YYYYMMDDTHHMMSSZ or YYYYMMDDTHHMMSS or YYYYMMDD
  const m = clean.match(
    /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/
  );
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  const hour = m[4] ? Number(m[4]) : 0;
  const min = m[5] ? Number(m[5]) : 0;
  const sec = m[6] ? Number(m[6]) : 0;
  const isUtc = m[7] === "Z";

  if (isUtc) {
    return Date.UTC(year, month, day, hour, min, sec);
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  const localIso = `${year}-${pad(month + 1)}-${pad(day)}T${pad(hour)}:${pad(min)}:${pad(sec)}`;
  const ms = parseZonedDateTimeToMs(localIso, effectiveTimeZone);
  return Number.isFinite(ms) ? ms : Date.UTC(year, month, day, hour, min, sec);
}

function parseIcsDurationMs(raw: string): number | null {
  const m = raw
    .trim()
    .match(
      /^P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i
    );
  if (!m || (!m[1] && !m[2] && !m[3] && !m[4] && !m[5])) return null;
  const weeks = Number(m[1] || "0");
  const days = Number(m[2] || "0");
  const hours = Number(m[3] || "0");
  const minutes = Number(m[4] || "0");
  const seconds = Number(m[5] || "0");
  const totalMs =
    ((((weeks * 7 + days) * 24 + hours) * 60 + minutes) * 60 + seconds) * 1000;
  return totalMs > 0 ? totalMs : null;
}

/**
 * Pure TypeScript RFC 5545 .ics calendar parser (Google, Apple, Outlook, NeurIPS schedule).
 */
export function parseIcsText(
  icsText: string,
  city: CitySlug = "sydney"
): CalendarBusyEvent[] {
  if (icsText.length > MAX_ICS_CHARS) {
    throw new IcsBudgetError("Calendar feed exceeds maximum size limit.");
  }
  const unfolded = icsText.replace(/\r\n[ \t]/g, "").replace(/\n[ \t]/g, "");
  const lines = unfolded.split(/\r?\n/);
  const events: CalendarBusyEvent[] = [];

  let inEvent = false;
  let summary = "Busy";
  let startMs: number | null = null;
  let endMs: number | null = null;
  let durationMs: number | null = null;
  let startIsDateOnly = false;

  for (const line of lines) {
    if (/^BEGIN:VEVENT$/i.test(line)) {
      inEvent = true;
      summary = "Busy";
      startMs = null;
      endMs = null;
      durationMs = null;
      startIsDateOnly = false;
      continue;
    }
    if (/^END:VEVENT$/i.test(line)) {
      if (inEvent && startMs !== null) {
        if (events.length >= MAX_PARSED_EVENTS) {
          throw new IcsBudgetError("Calendar feed exceeds maximum event limit.");
        }
        const fallbackDurationMs = startIsDateOnly ? 86_400_000 : 60 * 60 * 1000;
        const resolvedEndMs =
          endMs !== null && endMs > startMs
            ? endMs
            : durationMs !== null && durationMs > 0
              ? startMs + durationMs
              : startMs + fallbackDurationMs;
        events.push({
          id: `ics-${startMs}-${events.length}`,
          title: summary.slice(0, 140),
          startMs,
          endMs: resolvedEndMs
        });
      }
      inEvent = false;
      continue;
    }
    if (!inEvent) continue;

    if (/^SUMMARY[:;]/i.test(line)) {
      const idx = line.indexOf(":");
      if (idx !== -1) {
        summary =
          line
            .slice(idx + 1)
            .replace(/\\([\\,;nN])/g, (_, ch: string) =>
              ch === "n" || ch === "N" ? "\n" : ch
            )
            .trim() || "Busy";
      }
    } else if (/^DTSTART[:;]/i.test(line)) {
      const colonIdx = line.indexOf(":");
      const dtHeader = colonIdx !== -1 ? line.slice(0, colonIdx) : "";
      const dtValue = colonIdx !== -1 ? line.slice(colonIdx + 1).trim() : "";
      startIsDateOnly =
        /;VALUE=DATE(?![-A-Z])/i.test(dtHeader) || /^\d{8}$/.test(dtValue);
      startMs = parseIcsTimestamp(line, CITY_CONFIGS[city].timezone);
    } else if (/^DTEND[:;]/i.test(line)) {
      endMs = parseIcsTimestamp(line, CITY_CONFIGS[city].timezone);
    } else if (/^DURATION[:;]/i.test(line)) {
      const idx = line.indexOf(":");
      if (idx !== -1) {
        durationMs = parseIcsDurationMs(line.slice(idx + 1).trim());
      }
    }
  }

  events.sort((a, b) => a.startMs - b.startMs);
  if (events.length <= 200) {
    return events;
  }
  const cutoffMs = Date.now() - 86_400_000;
  if (events[199].endMs >= cutoffMs) {
    return events.slice(0, 200);
  }
  const upcoming = events.filter((ev) => ev.endMs >= cutoffMs);
  if (upcoming.length >= 200) {
    return upcoming.slice(0, 200);
  }
  const past = events.filter((ev) => ev.endMs < cutoffMs);
  const backfill = past.slice(-(200 - upcoming.length));
  return [...backfill, ...upcoming].sort((a, b) => a.startMs - b.startMs);
}

export function checkCalendarConflict(
  busyEvents: CalendarBusyEvent[],
  slotStartMs: number,
  durationMinutes = 90
): { free: boolean; conflictTitle?: string } {
  if (busyEvents.length === 0) return { free: true };
  const slotEndMs = slotStartMs + durationMinutes * 60 * 1000;
  const hit = busyEvents.find(
    (ev) => ev.startMs < slotEndMs && ev.endMs > slotStartMs
  );
  return hit ? { free: false, conflictTitle: hit.title } : { free: true };
}

function formatUtcIcsStamp(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`;
}

function sanitizeIcsSingleLine(raw: string): string {
  return raw.replace(/[\r\n]+/g, "").trim();
}

function escapeIcsValue(raw: string): string {
  return raw
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

export interface CalendarExportMeetup {
  id: string;
  title: string;
  venueName: string;
  neighborhood: string;
  address?: string;
  startsAtIso: string;
  description: string;
  inviteUrl: string;
  durationMinutes?: number;
}

export function buildMeetupIcsFileContent(ev: CalendarExportMeetup): string {
  const parsedStart = Date.parse(ev.startsAtIso);
  const startMs = Number.isFinite(parsedStart) ? parsedStart : Date.now();
  const endMs = startMs + (ev.durationMinutes ?? 120) * 60_000;
  const location = ev.address
    ? `${ev.venueName}, ${ev.address}`
    : `${ev.venueName}, ${ev.neighborhood}`;
  const details = `${ev.description}\n\nRSVP & Table Chat: ${ev.inviteUrl}`;

  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//wheresgood.food//Group Table//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${sanitizeIcsSingleLine(ev.id)}@wheresgood.food`,
    `DTSTAMP:${formatUtcIcsStamp(Date.now())}`,
    `DTSTART:${formatUtcIcsStamp(startMs)}`,
    `DTEND:${formatUtcIcsStamp(endMs)}`,
    `SUMMARY:${escapeIcsValue(ev.title)}`,
    `LOCATION:${escapeIcsValue(location)}`,
    `DESCRIPTION:${escapeIcsValue(details)}`,
    `URL:${sanitizeIcsSingleLine(ev.inviteUrl)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT2H",
    `DESCRIPTION:${escapeIcsValue(`${ev.title} at ${ev.venueName} starts in 2 hours`)}`,
    "END:VALARM",
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    "TRIGGER:-PT30M",
    `DESCRIPTION:${escapeIcsValue(`${ev.title} at ${ev.venueName} starts in 30 minutes`)}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR"
  ].join("\r\n");
}

export function buildGoogleCalendarUrl(ev: CalendarExportMeetup): string {
  const parsedStart = Date.parse(ev.startsAtIso);
  const startMs = Number.isFinite(parsedStart) ? parsedStart : Date.now();
  const endMs = startMs + (ev.durationMinutes ?? 120) * 60_000;
  const location = ev.address
    ? `${ev.venueName}, ${ev.address}`
    : `${ev.venueName}, ${ev.neighborhood}`;
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: ev.title,
    dates: `${formatUtcIcsStamp(startMs)}/${formatUtcIcsStamp(endMs)}`,
    location,
    details: `${ev.description}\n\nRSVP & live seats on wheresgood.food: ${ev.inviteUrl}`
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function buildLumaCopyPayload(args: {
  title: string;
  venueName: string;
  neighborhood: string;
  address?: string;
  dateGroup: string;
  timeLabel: string;
  seatsTotal: number;
  description: string;
  dealNote?: string;
  inviteUrl: string;
}): string {
  const loc = args.address
    ? `${args.venueName} (${args.address})`
    : `${args.venueName}, ${args.neighborhood}`;
  const lines = [
    args.title,
    "",
    `When: ${args.dateGroup} at ${args.timeLabel}`,
    `Where: ${loc}`,
    `Seats: ${args.seatsTotal} spots`,
    "",
    args.description
  ];
  if (args.dealNote) {
    lines.push("", args.dealNote);
  }
  lines.push(
    "",
    `RSVP & live seat count on wheresgood.food: ${args.inviteUrl}`
  );
  return lines.join("\n");
}
