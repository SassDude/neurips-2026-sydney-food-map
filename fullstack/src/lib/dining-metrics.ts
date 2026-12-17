import { getVenueMenus, menuFreshness } from "./venue-menus";
import type { Venue } from "./types";

const key = "wg-dining-metrics-v1";
function sendAggregate(signal: object) {
  if (process.env.NEXT_PUBLIC_DINING_ANALYTICS !== "1" || navigator.doNotTrack === "1" || navigator.webdriver) return;
  void fetch("/api/dining-metrics", { method: "POST", keepalive: true, credentials: "omit",
    headers: { "Content-Type": "application/json" }, body: JSON.stringify(signal) }).catch(() => {});
}
type Metrics = {
  decisions: number[];
  decisionDays?: number[];
  recommendations: number;
  priced: number;
  events: Record<string, { total: number; referred: number[] }>;
};

export function readMetrics(): Metrics {
  const blank: Metrics = { decisions: [], recommendations: 0, priced: 0, events: {} };
  try {
    const stats = JSON.parse(localStorage.getItem(key) || "null");
    return Array.isArray(stats?.decisions) && stats?.events ? stats : blank;
  } catch { return blank; }
}

function save(stats: Metrics) {
  try { localStorage.setItem(key, JSON.stringify(stats)); } catch {}
}

export function resetMetrics() {
  try { localStorage.removeItem(key); } catch {}
}

export function countResults(venues: Venue[]) {
  const stats = readMetrics();
  stats.recommendations += venues.length;
  const priced = venues.filter(venue => getVenueMenus(venue).some(menu =>
    !menu.eventDate && menuFreshness(menu) === "Recently checked" &&
    (menu.set?.kind === "regular" || menu.dishes.some(dish => dish.priceAUD !== undefined))
  )).length;
  stats.priced += priced;
  sendAggregate({ kind: "results", shown: venues.length, priced });
  save(stats);
}

// Calendar days on this device, independent of daylight saving changes.
function localDay() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
}

function recentDays(stats: Metrics, today: number) {
  const days = Array.isArray(stats.decisionDays) ? stats.decisionDays : [];
  return new Set(days.filter(day => Number.isInteger(day) && day > today - 7 && day <= today));
}

export function countDecision(seconds: number) {
  if (!Number.isFinite(seconds) || seconds < 0) return;
  if (seconds <= 7200) sendAggregate({ kind: "decision", seconds: Math.round(seconds) });
  const stats = readMetrics();
  stats.decisions = [...stats.decisions, Math.round(seconds)].slice(-100);
  const today = localDay();
  stats.decisionDays = [...recentDays(stats, today).add(today)];
  save(stats);
}

function validSeats(seats: number[], total: number) {
  return new Set(seats.filter(index => Number.isSafeInteger(index) && index >= 0 && index < total));
}

export function countLiveVotes(id: string, total: number, seats: number[] = []) {
  if (!/^[a-f0-9]{32}$/.test(id) || !Number.isSafeInteger(total) || total <= 0) return;
  const stats = readMetrics();
  const previous = stats.events[id];
  if (previous && previous.total >= total && !seats.length) return;
  stats.events[id] = {
    total: Math.max(previous?.total ?? 0, total),
    referred: [...new Set([...(previous?.referred ?? []), ...validSeats(seats, total)])]
  };
  save(stats);
}

export function summarise(stats: Metrics) {
  // Count each dinner once regardless of party size or repeated link opens.
  let dinners = 0, reached = 0, votes = 0, referred = 0;
  for (const event of Object.values(stats.events)) {
    if (!Number.isSafeInteger(event?.total) || event.total <= 0 || !Array.isArray(event.referred)) continue;
    const seats = validSeats(event.referred, event.total).size;
    dinners++;
    if (seats) reached++;
    votes += event.total;
    referred += seats;
  }
  const decisions = stats.decisions;
  const today = localDay();
  const days = recentDays(stats, today);
  // Only active days with an observable following day in the same window.
  const eligible = [...days].filter(day => day < today);
  const returns = eligible.filter(day => days.has(day + 1)).length;
  const percent = (count: number, total: number) => total ? Math.round(100 * count / total) + "% (" + count + "/" + total + ")" : "No data yet";
  const repeat = eligible.length ? ` · Active again the next day on ${percent(returns, eligible.length)} of occasions` : "";
  return {
    activeDays: days.size ? `${days.size} of 7 days${repeat}` : "No recent action days recorded",
    decision: decisions.length ? Math.round(decisions.reduce((sum, value) => sum + value, 0) / decisions.length) + " s" : "No data yet",
    coverage: percent(stats.priced, stats.recommendations),
    handoff: dinners ? `${percent(referred, votes)} · A link opened for ${percent(reached, dinners)} of dinners with votes` : "No data yet"
  };
}
