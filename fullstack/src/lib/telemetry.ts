export const INTERACTION_EVENT_TYPES = [
  "referral_first_table",
  "referral_eatclub",
  "booking_click",
  "share_near_me",
  "venue_open",
  "integration_click",
  "session_start",
  "tab_switch",
  "filter_use",
  "directions_click",
  "save_toggle",
  "roulette_spin",
  "auth_open",
  "list_export",
  "watch_play",
  "feedback_open",
  "feedback_submit",
  "city_switch",
  "inapp_open_external"
] as const;

export type InteractionEventType = (typeof INTERACTION_EVENT_TYPES)[number];

export const RETURN_GAP_BUCKETS = [
  "first",
  "<1h",
  "1-6h",
  "6-24h",
  "1-3d",
  "3d+"
] as const;

export type ReturnGapBucket = (typeof RETURN_GAP_BUCKETS)[number];

export const EXIT_OUTCOMES = [
  "happy_outbound",
  "engaged_saved",
  "auth_abandoned",
  "zero_results_exit",
  "browsed_no_action",
  "quick_exit",
  "instant_bounce"
] as const;

export type ExitOutcome = (typeof EXIT_OUTCOMES)[number];

const COHORT_STORAGE_KEY = "wg_visit_cohort_v1";
const SAME_VISIT_WINDOW_MS = 20 * 60_000;

export function getSydneyDateKey(nowMs = Date.now()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Australia/Sydney",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(new Date(nowMs));
    const y = parts.find((p) => p.type === "year")?.value ?? "2026";
    const m = parts.find((p) => p.type === "month")?.value ?? "12";
    const d = parts.find((p) => p.type === "day")?.value ?? "07";
    return `${y}-${m}-${d}`;
  } catch {
    return new Date(nowMs).toISOString().slice(0, 10);
  }
}

function diffDaysYmd(firstDay: string, today: string): number {
  const a = Date.parse(`${firstDay}T00:00:00Z`);
  const b = Date.parse(`${today}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  const days = Math.round((b - a) / 86_400_000);
  return Math.max(0, Math.min(365, days));
}

export function classifyReturnGapBucket(
  prevVisitMs: number | null | undefined,
  nowMs: number
): ReturnGapBucket {
  if (
    typeof prevVisitMs !== "number" ||
    !Number.isFinite(prevVisitMs) ||
    prevVisitMs <= 0
  ) {
    return "first";
  }
  const deltaMs = Math.max(0, nowMs - prevVisitMs);
  if (deltaMs < 3_600_000) return "<1h";
  if (deltaMs < 6 * 3_600_000) return "1-6h";
  if (deltaMs < 24 * 3_600_000) return "6-24h";
  if (deltaMs < 3 * 24 * 3_600_000) return "1-3d";
  return "3d+";
}

export function classifyExitOutcome(stats: {
  hasOutbound: boolean;
  hasEngagedSave: boolean;
  authOpened: boolean;
  authCompleted: boolean;
  zeroResultHits: number;
  venuesOpenedCount: number;
  actionsCount: number;
  dwellSec: number;
  maxScrollPct: number;
}): ExitOutcome {
  if (stats.hasOutbound) return "happy_outbound";
  if (stats.hasEngagedSave) return "engaged_saved";
  if (stats.authOpened && !stats.authCompleted) return "auth_abandoned";
  if (stats.zeroResultHits > 0 && stats.venuesOpenedCount === 0) {
    return "zero_results_exit";
  }
  if (stats.dwellSec < 10 && stats.actionsCount === 0 && stats.maxScrollPct === 0) {
    return "instant_bounce";
  }
  if (stats.dwellSec < 30 && stats.venuesOpenedCount === 0) {
    return "quick_exit";
  }
  return "browsed_no_action";
}

export function normalizeReferrerHost(rawReferrer: string): string {
  const trimmed = typeof rawReferrer === "string" ? rawReferrer.trim() : "";
  if (!trimmed) return "direct";
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, "");
    if (
      !host ||
      host === "wheresgood.food" ||
      host === "wheresgood.bar" ||
      host === "localhost" ||
      host === "127.0.0.1"
    ) {
      return "direct";
    }
    return host.slice(0, 64);
  } catch {
    return "direct";
  }
}

export interface VisitHistorySnapshot {
  cohortDay: string;
  visitDay: string;
  daysSinceFirst: number;
  visitNumber: number;
  returnGapBucket: ReturnGapBucket;
}

export function readOrAdvanceVisitHistory(
  nowMs = Date.now(),
  storage?: Pick<Storage, "getItem" | "setItem">
): VisitHistorySnapshot {
  const today = getSydneyDateKey(nowMs);
  const store =
    storage ?? (typeof window !== "undefined" ? window.localStorage : undefined);
  if (!store) {
    return {
      cohortDay: today,
      visitDay: today,
      daysSinceFirst: 0,
      visitNumber: 1,
      returnGapBucket: "first"
    };
  }
  try {
    const raw = store.getItem(COHORT_STORAGE_KEY);
    let firstDay = today;
    let lastVisitMs: number | null = null;
    let visitCount = 0;
    let lastPingDay: string | undefined;

    if (raw) {
      const parsed = JSON.parse(raw) as {
        firstDay?: unknown;
        lastVisitMs?: unknown;
        visitCount?: unknown;
        lastPingDay?: unknown;
      };
      if (
        typeof parsed?.firstDay === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(parsed.firstDay)
      ) {
        firstDay = parsed.firstDay;
      }
      if (
        typeof parsed?.lastVisitMs === "number" &&
        Number.isFinite(parsed.lastVisitMs) &&
        parsed.lastVisitMs > 0
      ) {
        lastVisitMs = parsed.lastVisitMs;
      }
      if (
        typeof parsed?.visitCount === "number" &&
        Number.isInteger(parsed.visitCount) &&
        parsed.visitCount >= 1
      ) {
        visitCount = parsed.visitCount;
      }
      if (
        typeof parsed?.lastPingDay === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastPingDay)
      ) {
        lastPingDay = parsed.lastPingDay;
      }
    }

    const isSameWindow =
      lastVisitMs !== null &&
      nowMs - lastVisitMs >= 0 &&
      nowMs - lastVisitMs < SAME_VISIT_WINDOW_MS &&
      visitCount >= 1;

    const nextVisitNumber = isSameWindow ? visitCount : Math.min(999, visitCount + 1);
    const returnGapBucket =
      nextVisitNumber === 1
        ? "first"
        : classifyReturnGapBucket(lastVisitMs, nowMs);

    const nextRecord: Record<string, unknown> = {
      firstDay,
      lastVisitDay: today,
      lastVisitMs: nowMs,
      visitCount: nextVisitNumber
    };
    if (lastPingDay !== undefined) {
      nextRecord.lastPingDay = lastPingDay;
    }

    store.setItem(COHORT_STORAGE_KEY, JSON.stringify(nextRecord));

    return {
      cohortDay: firstDay,
      visitDay: today,
      daysSinceFirst: diffDaysYmd(firstDay, today),
      visitNumber: nextVisitNumber,
      returnGapBucket
    };
  } catch {
    return {
      cohortDay: today,
      visitDay: today,
      daysSinceFirst: 0,
      visitNumber: 1,
      returnGapBucket: "first"
    };
  }
}

export function consumeDailyCohortPing(
  browserKind: string,
  viewport: "mobile" | "desktop",
  nowMs = Date.now()
): string | null {
  if (typeof window === "undefined") return null;
  const today = getSydneyDateKey(nowMs);
  try {
    const raw = window.localStorage.getItem(COHORT_STORAGE_KEY);
    let firstDay = today;
    let lastPingDay = "";
    let existingRest: Record<string, unknown> = {};
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      existingRest = parsed && typeof parsed === "object" ? parsed : {};
      if (
        typeof parsed?.firstDay === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(parsed.firstDay)
      ) {
        firstDay = parsed.firstDay;
      }
      if (
        typeof parsed?.lastPingDay === "string" &&
        /^\d{4}-\d{2}-\d{2}$/.test(parsed.lastPingDay)
      ) {
        lastPingDay = parsed.lastPingDay;
      }
    }
    if (lastPingDay === today) {
      return null;
    }
    window.localStorage.setItem(
      COHORT_STORAGE_KEY,
      JSON.stringify({ ...existingRest, firstDay, lastPingDay: today })
    );
    const dayOffset = diffDaysYmd(firstDay, today);
    const safeBrowser =
      browserKind.replace(/[^a-z0-9_-]/gi, "").slice(0, 20) || "none";
    return `cohort:${firstDay}|day:${dayOffset}|browser:${safeBrowser}|vp:${viewport}`;
  } catch {
    return null;
  }
}
