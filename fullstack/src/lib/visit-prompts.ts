import type {
  SavedBookingItem,
  TriedEntry,
  Venue,
  VenueIntentItem,
  VenueIntentType
} from "./types";

export const GPS_DWELL_MIN_MS = 90_000;
export const GPS_DEPARTURE_METERS = 180;
export const GPS_STALE_RETURN_MS = 15 * 60 * 1000;
export const INTENT_FOLLOWUP_MIN_MS = 45 * 60 * 1000;
export const INTENT_FOLLOWUP_MAX_MS = 48 * 60 * 60 * 1000;
export const CHECKIN_FOLLOWUP_MIN_MS = 15 * 60 * 1000;
export const BOOKING_MEAL_DURATION_MS = 90 * 60 * 1000;
export const SNOOZE_DURATION_MS = 60 * 60 * 1000;

export type VisitPromptTrigger =
  | "gps_departed"
  | "post_checkin"
  | "post_intent"
  | "post_booking"
  | "manual_test";

export interface ActiveDwellSession {
  venueId: string;
  arrivedAt: number;
  lastSeenAt: number;
  minDistanceMeters: number;
}

export interface PendingReviewPrompt {
  venueId: string;
  trigger: VisitPromptTrigger;
  intentType?: VenueIntentType;
  bookingDateTimeLocal?: string;
  detectedAt: number;
  dwellDurationMs?: number;
  notifiedAt?: number;
  snoozedUntil?: number;
  dismissedAt?: number;
}

export interface VisitPromptStore {
  activeDwell: ActiveDwellSession | null;
  prompts: PendingReviewPrompt[];
}

export const EMPTY_VISIT_PROMPT_STORE: VisitPromptStore = {
  activeDwell: null,
  prompts: []
};

const FOLLOWUP_INTENT_TYPES = new Set<VenueIntentType>([
  "booking",
  "directions",
  "deal"
]);

function haversineMetersLocal(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isVenueReviewed(entry?: TriedEntry): boolean {
  if (!entry) return false;
  return Boolean(
    (entry.note && entry.note.trim().length > 0) ||
      entry.photoUrl ||
      entry.wouldReturn
  );
}

export function parseBookingDateTimeLocalMs(
  dateTimeLocal: string,
  city: string = "sydney"
): number | null {
  const cleaned = String(dateTimeLocal || "").trim();
  const match = cleaned.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const utcGuess = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  const probe = new Date(utcGuess);
  if (
    probe.getUTCFullYear() !== year ||
    probe.getUTCMonth() !== month - 1 ||
    probe.getUTCDate() !== day ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const timeZone =
    city === "melbourne" ? "Australia/Melbourne" : "Australia/Sydney";
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23"
    }).formatToParts(new Date(utcGuess));
    const getNum = (t: string) =>
      Number(parts.find((p) => p.type === t)?.value ?? NaN);
    const tzWallUtc = Date.UTC(
      getNum("year"),
      getNum("month") - 1,
      getNum("day"),
      getNum("hour"),
      getNum("minute"),
      getNum("second")
    );
    if (Number.isFinite(tzWallUtc)) {
      const offsetMs = tzWallUtc - utcGuess;
      return utcGuess - offsetMs;
    }
  } catch {
    // Fallback to AEDT (+11:00)
  }
  return utcGuess - 11 * 3_600_000;
}

export function reconcileVisitPrompts(
  store: VisitPromptStore,
  input: {
    venues: Venue[];
    triedMap: Record<string, TriedEntry>;
    intents: VenueIntentItem[];
    bookings?: Array<Pick<SavedBookingItem, "venueId" | "dateTimeLocal" | "city">>;
    radarCoords?: { lat: number; lng: number; accuracy: number | null } | null;
    radarMatch?: {
      venue: Venue;
      distanceMeters: number;
      withinGeofence: boolean;
    } | null;
    nowMs?: number;
  }
): VisitPromptStore {
  const nowMs = input.nowMs ?? Date.now();
  const venueById = new Map<string, Venue>();
  for (const v of input.venues) {
    if (v?.id) venueById.set(v.id, v);
  }

  // 1. Prune prompts for venues the user has now reviewed
  let prompts: PendingReviewPrompt[] = (store?.prompts ?? []).filter(
    (p) => !isVenueReviewed(input.triedMap[p.venueId])
  );

  const byVenue = new Map<string, PendingReviewPrompt>();
  for (const p of prompts) {
    byVenue.set(p.venueId, p);
  }

  const maybeEnqueue = (next: PendingReviewPrompt) => {
    if (isVenueReviewed(input.triedMap[next.venueId])) return;
    if (byVenue.has(next.venueId)) return;
    byVenue.set(next.venueId, next);
  };

  // 2. GPS dwell -> departure detection
  let activeDwell: ActiveDwellSession | null = store?.activeDwell
    ? { ...store.activeDwell }
    : null;

  if (activeDwell && isVenueReviewed(input.triedMap[activeDwell.venueId])) {
    activeDwell = null;
  }

  const matchedWithin =
    input.radarMatch && input.radarMatch.withinGeofence
      ? input.radarMatch
      : null;

  if (activeDwell) {
    const dwellVenue = venueById.get(activeDwell.venueId);
    const dwellSpan = activeDwell.lastSeenAt - activeDwell.arrivedAt;
    const switchedToAnotherVenue =
      Boolean(matchedWithin) &&
      matchedWithin!.venue.id !== activeDwell.venueId;

    let departedByDistance = false;
    if (
      dwellVenue &&
      input.radarCoords &&
      Number.isFinite(input.radarCoords.lat) &&
      Number.isFinite(input.radarCoords.lng)
    ) {
      const dist = haversineMetersLocal(
        input.radarCoords.lat,
        input.radarCoords.lng,
        dwellVenue.lat,
        dwellVenue.lng
      );
      departedByDistance = dist > GPS_DEPARTURE_METERS;
    }

    const departedByStale = nowMs - activeDwell.lastSeenAt >= GPS_STALE_RETURN_MS;

    if (departedByDistance || departedByStale || switchedToAnotherVenue) {
      if (dwellSpan >= GPS_DWELL_MIN_MS) {
        maybeEnqueue({
          venueId: activeDwell.venueId,
          trigger: "gps_departed",
          detectedAt: nowMs,
          dwellDurationMs: dwellSpan
        });
      }
      activeDwell = null;
    }
  }

  if (
    matchedWithin &&
    !isVenueReviewed(input.triedMap[matchedWithin.venue.id])
  ) {
    if (activeDwell && activeDwell.venueId === matchedWithin.venue.id) {
      activeDwell = {
        ...activeDwell,
        lastSeenAt: nowMs,
        minDistanceMeters: Math.min(
          activeDwell.minDistanceMeters,
          matchedWithin.distanceMeters
        )
      };
    } else if (!activeDwell) {
      activeDwell = {
        venueId: matchedWithin.venue.id,
        arrivedAt: nowMs,
        lastSeenAt: nowMs,
        minDistanceMeters: matchedWithin.distanceMeters
      };
    }
  }

  // 3. Post-check-in unreviewed follow-up (>= 15 min after bare quick check-in)
  for (const entry of Object.values(input.triedMap)) {
    if (!entry?.venueId || isVenueReviewed(entry)) continue;
    const elapsed = nowMs - (entry.triedAt || nowMs);
    if (elapsed >= CHECKIN_FOLLOWUP_MIN_MS && elapsed <= INTENT_FOLLOWUP_MAX_MS) {
      maybeEnqueue({
        venueId: entry.venueId,
        trigger: "post_checkin",
        detectedAt: nowMs
      });
    }
  }

  // 4. Post-intent follow-up (45m .. 48h after booking/directions/deal)
  for (const intent of input.intents ?? []) {
    if (!intent?.venueId || !FOLLOWUP_INTENT_TYPES.has(intent.intentType)) {
      continue;
    }
    if (input.triedMap[intent.venueId]) continue;
    const elapsed = nowMs - (intent.createdAt || nowMs);
    if (elapsed >= INTENT_FOLLOWUP_MIN_MS && elapsed <= INTENT_FOLLOWUP_MAX_MS) {
      maybeEnqueue({
        venueId: intent.venueId,
        trigger: "post_intent",
        intentType: intent.intentType,
        detectedAt: nowMs
      });
    }
  }

  // 5. Post-booking follow-up (after 90m reservation window ends, up to 48h later)
  for (const booking of input.bookings ?? []) {
    if (!booking?.venueId || !booking?.dateTimeLocal) continue;
    if (isVenueReviewed(input.triedMap[booking.venueId])) continue;
    const startMs = parseBookingDateTimeLocalMs(
      booking.dateTimeLocal,
      booking.city
    );
    if (startMs === null) continue;
    const elapsedSinceMealEnd = nowMs - (startMs + BOOKING_MEAL_DURATION_MS);
    if (
      elapsedSinceMealEnd >= 0 &&
      elapsedSinceMealEnd <= INTENT_FOLLOWUP_MAX_MS
    ) {
      maybeEnqueue({
        venueId: booking.venueId,
        trigger: "post_booking",
        bookingDateTimeLocal: booking.dateTimeLocal,
        detectedAt: nowMs
      });
    }
  }

  prompts = Array.from(byVenue.values())
    .sort((a, b) => b.detectedAt - a.detectedAt)
    .slice(0, 30);

  return {
    activeDwell,
    prompts
  };
}

export function getDueReviewPrompts(
  store: VisitPromptStore,
  nowMs = Date.now()
): PendingReviewPrompt[] {
  return (store?.prompts ?? [])
    .filter(
      (p) =>
        !p.dismissedAt && (!p.snoozedUntil || p.snoozedUntil <= nowMs)
    )
    .sort((a, b) => b.detectedAt - a.detectedAt);
}

export function dismissPrompt(
  store: VisitPromptStore,
  venueId: string,
  nowMs = Date.now()
): VisitPromptStore {
  return {
    ...store,
    activeDwell:
      store.activeDwell?.venueId === venueId ? null : store.activeDwell,
    prompts: store.prompts.map((p) =>
      p.venueId === venueId ? { ...p, dismissedAt: nowMs } : p
    )
  };
}

export function snoozePrompt(
  store: VisitPromptStore,
  venueId: string,
  nowMs = Date.now(),
  durationMs = SNOOZE_DURATION_MS
): VisitPromptStore {
  return {
    ...store,
    prompts: store.prompts.map((p) =>
      p.venueId === venueId
        ? { ...p, snoozedUntil: nowMs + durationMs }
        : p
    )
  };
}

export function markPromptNotified(
  store: VisitPromptStore,
  venueId: string,
  nowMs = Date.now()
): VisitPromptStore {
  return {
    ...store,
    prompts: store.prompts.map((p) =>
      p.venueId === venueId ? { ...p, notifiedAt: nowMs } : p
    )
  };
}

export function enqueueTestPrompt(
  store: VisitPromptStore,
  venueId: string,
  nowMs = Date.now()
): VisitPromptStore {
  const filtered = (store?.prompts ?? []).filter((p) => p.venueId !== venueId);
  return {
    ...store,
    prompts: [
      {
        venueId,
        trigger: "manual_test" as const,
        detectedAt: nowMs
      },
      ...filtered
    ].slice(0, 30)
  };
}
