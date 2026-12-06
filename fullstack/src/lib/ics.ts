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

function parseIcsTimestamp(raw: string): number | null {
  const clean = raw.trim().replace(/^.*:/, "");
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
  // Treat floating local NeurIPS calendar times as Sydney AEDT (+11:00)
  return Date.UTC(year, month, day, hour - 11, min, sec);
}

/**
 * Pure TypeScript RFC 5545 .ics calendar parser (Google, Apple, Outlook, NeurIPS schedule).
 */
export function parseIcsText(icsText: string): CalendarBusyEvent[] {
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

  for (const line of lines) {
    if (line === "BEGIN:VEVENT") {
      inEvent = true;
      summary = "Busy";
      startMs = null;
      endMs = null;
      continue;
    }
    if (line === "END:VEVENT") {
      if (inEvent && startMs !== null) {
        if (events.length >= MAX_PARSED_EVENTS) {
          throw new IcsBudgetError("Calendar feed exceeds maximum event limit.");
        }
        events.push({
          id: `ics-${startMs}-${events.length}`,
          title: summary.slice(0, 140),
          startMs,
          endMs: endMs !== null && endMs > startMs ? endMs : startMs + 60 * 60 * 1000
        });
      }
      inEvent = false;
      continue;
    }
    if (!inEvent) continue;

    if (line.startsWith("SUMMARY")) {
      const idx = line.indexOf(":");
      if (idx !== -1) summary = line.slice(idx + 1).replace(/\\,/g, ",").trim() || "Busy";
    } else if (line.startsWith("DTSTART")) {
      startMs = parseIcsTimestamp(line);
    } else if (line.startsWith("DTEND")) {
      endMs = parseIcsTimestamp(line);
    }
  }

  return events.sort((a, b) => a.startMs - b.startMs).slice(0, 200);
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
