import { menuFreshness, validMenuDay, type MenuSnapshot } from "./venue-menus.ts";
import { menuIdentity } from "./menu-identity.ts";

type Entry = readonly [string, readonly MenuSnapshot[]];

const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Australia/Sydney" });

export function modifiedSinceReview(modified: number, checked: string) {
  return Number.isFinite(modified) && validMenuDay(checked) && localDay.format(modified) > checked;
}

// A changed representation warrants a review, even when Last-Modified is absent.
// A changed tag alone cannot establish a new price or a publication date.
export function sourceChanged(previous: unknown, current: string | null) {
  return typeof previous === "string" && previous.trim() !== "" &&
    !!current?.trim() && previous.trim() !== current.trim();
}

// A source URL alone cannot distinguish branches, menu services or party limits.
export function reviewedPrices(entries: readonly Entry[]) {
  return entries.flatMap(([venue, menus]) => menus.flatMap(menu => {
    if (menu.archived || menu.eventDate || menu.set?.kind === "event") return [];
    const { label, url, checked } = menu;
    const rows = menu.dishes.map(dish => ({ item: dish.name, price: dish.priceAUD }));
    if (menu.set) rows.push({
      item: `Set per person (${menu.set.minGuests ?? "?"}–${menu.set.maxGuests ?? "?"} guests)`,
      price: menu.set.priceAUD
    });
    return rows.flatMap(({ item, price }) => price == null ? [] :
      [{ venue, label, url, item, checked, validUntil: menu.validUntil,
        offer: menu.set?.kind, minGuests: menu.set?.minGuests, maxGuests: menu.set?.maxGuests,
        cents: Math.round(price * 100) }]);
  }));
}

type Price = ReturnType<typeof reviewedPrices>[number];

function unique(rows: Price[]) {
  const prices = new Map<string, Price | null>();
  for (const row of rows) {
    const key = JSON.stringify([row.venue, menuIdentity(row.label), row.url, menuIdentity(row.item), row.validUntil,
      row.offer, row.minGuests, row.maxGuests]);
    prices.set(key, prices.has(key) ? null : row);
  }
  return prices;
}

// A changed URL, serving size or restriction also breaks comparability.
// Never infer that an item was discontinued just because its key disappeared.
export function missingPriceComparisons(before: Price[], after: Price[], asOf = localDay.format(new Date())) {
  const current = unique(after);
  const missing = [];
  for (const [key, prior] of unique(before)) {
    if (!prior || current.get(key)) continue;
    if (prior.validUntil && validMenuDay(prior.validUntil) && prior.validUntil < asOf) continue;
    missing.push({ venue: prior.venue, item: prior.item, previousSource: prior.url,
      previousCheck: prior.checked, reason: current.has(key)
        ? "Multiple current prices match this previous item"
        : "No equivalent current item. Check source, availability and conditions" });
  }
  return missing;
}

export function priceChanges(before: Price[], after: Price[]) {
  const previous = unique(before);
  const changes = [];
  for (const [key, current] of unique(after)) {
    const prior = previous.get(key);
    if (!current || !prior || prior.cents === current.cents) continue;
    changes.push({ ...current, previousCents: prior.cents, previousCheck: prior.checked,
      needsDateReview: current.checked <= prior.checked });
  }
  return changes;
}

type Change = ReturnType<typeof priceChanges>[number];
type Missing = ReturnType<typeof missingPriceComparisons>[number];
type Signal = {
  venue: string;
  url: string;
  kind: "overdue" | "due" | "ending" | "modified" | "failed";
  reason: string;
  daysLeft?: number;
};

const day = 86_400_000;
function shiftDay(date: string, days: number) {
  return new Date(Date.parse(date) + days * day).toISOString().slice(0, 10);
}

// UTC midnight falls on the same calendar date in Sydney, including across DST.
export function reviewDates(venue: string, menu: MenuSnapshot, today: string) {
  const state = menuFreshness(menu, new Date(today));
  if (state === "Past menu") return;
  const url = new URL(menu.url).href;
  const signals: Signal[] = [];
  const daysUntil = (date: string) => (Date.parse(date) - Date.parse(today)) / day;
  const end = [menu.validUntil, menu.eventDate]
    .filter((date): date is string => !!date && validMenuDay(date)).sort()[0];
  const lastDay = end && daysUntil(end) <= 14 ? end : undefined;
  if (lastDay) signals.push({ venue, url, kind: "ending", daysLeft: daysUntil(lastDay),
    reason: `${menu.label} ends ${lastDay}` });

  const age = validMenuDay(menu.checked) ? -daysUntil(menu.checked) : NaN;
  const stale = state === "Check for updates";
  const deadline = age >= 0 ? shiftDay(menu.checked, 90) : undefined;
  // An edition that expires before its next review only needs an expiry check.
  if (stale || (deadline && daysUntil(deadline) <= 14 && (!end || deadline <= end))) {
    const dated = deadline && (!stale || deadline <= today) ? deadline : undefined;
    signals.push({ venue, url, kind: stale ? "overdue" : "due",
      daysLeft: dated ? daysUntil(dated) : 0,
      reason: `${menu.label} (${menu.checked}): ${dated ? "Review due " + dated : "Verify invalid or future menu dates"}` });
  }
  return { signals, lastDay };
}

// Confidence describes the evidence for review, never approval to change a menu.
const rules = {
  failed: [0, "low", "Open the source manually and verify branch access"],
  undated: [0, "high", "Verify changed prices and the check date"],
  overdue: [0, "high", "Recheck the menu and correct review dates"],
  ending: [7, "high", "Confirm expiry and look for a replacement edition"],
  missing: [7, "low", "Match the previous item and serving conditions manually"],
  modified: [7, "low", "Compare the source with the reviewed edition"],
  changed: [14, "high", "Confirm the recorded price changes"],
  due: [14, "high", "Schedule a menu recheck"],
} as const;
type Kind = keyof typeof rules;

export function menuReviewQueue(
  signals: readonly Signal[],
  links: ReadonlyMap<string, number | "unreachable">,
  changes: readonly Change[] = [],
  missing: readonly Missing[] = [],
  asOf?: string,
) {
  const groups = new Map<string, {
    venue: string;
    source: string;
    kinds: Map<Kind, number>;
    reasons: Set<string>;
    prices: Map<string, Change>;
    days: number;
  }>();
  function add(venue: string, url: string, kind: Kind, reason: string, daysLeft = 14) {
    const source = new URL(url).href;
    const key = JSON.stringify([venue, source]);
    let group = groups.get(key);
    if (!group) {
      group = { venue, source, kinds: new Map(), reasons: new Set(), prices: new Map(), days: 14 };
      groups.set(key, group);
    }
    group.kinds.set(kind, Math.min(group.kinds.get(kind) ?? rules[kind][0], daysLeft));
    group.days = Math.min(group.days, daysLeft, rules[kind][0]);
    group.reasons.add(reason);
    return group;
  }
  for (const signal of signals) add(signal.venue, signal.url, signal.kind, signal.reason, signal.daysLeft);
  for (const row of missing) add(row.venue, row.previousSource, "missing", `${row.item}: ${row.reason}`);
  for (const change of changes) {
    const group = add(change.venue, change.url, change.needsDateReview ? "undated" : "changed",
      change.needsDateReview ? "Price changed without a newer check date" : "Matching offer has a different recorded price");
    group.prices.set(JSON.stringify(change), change);
  }

  // Rule order resolves ties independently of link worker completion order.
  const order = Object.keys(rules) as Kind[];
  const compare = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
  return [...groups.values()].map(({ venue, source, kinds, reasons, prices, days }) => {
    const matches = order.filter(kind => kinds.has(kind)).map(kind => rules[kind]);
    const [, , action] = rules[order.find(kind => kinds.get(kind) === days)!];
    const remaining = Math.max(0, days);
    return {
      venue, source, priority: days <= 0 ? 1 : days <= 7 ? 2 : 3, action,
      dueOn: asOf ? shiftDay(asOf, days) : undefined,
      overdueDays: Math.max(0, -days),
      dueInDays: remaining,
      dueWindow: remaining === 0 ? "today" : `within ${days} ${days === 1 ? "day" : "days"}`,
      confidence: matches.some(([, confidence]) => confidence === "low") ? "low" : "high",
      confidenceReasons: [...reasons].sort(),
      linkStatus: links.get(source) ?? "unchecked",
      priceChanges: [...prices.keys()].sort().map(key => prices.get(key)!),
    };
  }).sort((a, b) => b.overdueDays - a.overdueDays || a.dueInDays - b.dueInDays ||
    compare(a.venue, b.venue) || compare(a.source, b.source));
}
