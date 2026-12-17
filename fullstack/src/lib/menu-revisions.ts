import { menuFreshness, validMenuDay as validDay, type MenuSnapshot } from "./venue-menus";
import { menuIdentity as identity } from "./menu-identity";

const day = 86_400_000;

export function sourceReview(menu: MenuSnapshot, now = new Date()) {
  const freshness = menuFreshness(menu, now);
  if (freshness === "Past menu") return freshness;
  if (!validDay(menu.checked) || freshness === "Check for updates") return "Check source now";
  const soon = menuFreshness(menu, new Date(now.getTime() + 14 * day));
  if (soon === "Past menu") return "Ends within 14 days";
  const due = new Date(Date.parse(menu.checked) + 90 * day).toISOString().slice(0, 10);
  if ((menu.validUntil && menu.validUntil < due) || (menu.eventDate && menu.eventDate < due)) {
    return freshness;
  }
  return soon === "Check for updates" ? `Review soon · due ${due}` : `Recently checked · review due ${due}`;
}

function sameOffer(a: MenuSnapshot, b: MenuSnapshot) {
  return a.url === b.url && identity(a.label) === identity(b.label)
    && a.eventDate === b.eventDate && a.validUntil === b.validUntil
    && a.set?.kind === b.set?.kind && a.set?.minGuests === b.set?.minGuests
    && a.set?.maxGuests === b.set?.maxGuests;
}

function uniquePrices(menu: MenuSnapshot) {
  const prices = new Map<string, number | undefined>();
  for (const dish of menu.dishes) {
    const key = identity(dish.name);
    prices.set(key, prices.has(key) ? undefined : dish.priceAUD);
  }
  return prices;
}

// Call with one venue's official highlights only. Check dates identify
// observations, not publication dates or the day a price changed.
export function compareRevision(menu: MenuSnapshot, editions: readonly MenuSnapshot[]) {
  if (!validDay(menu.checked) || (menu.set?.kind === "event" && !menu.eventDate)) return;
  const matches = editions.filter(other => sameOffer(menu, other) && validDay(other.checked));
  if (matches.filter(other => other.checked === menu.checked).length !== 1) return;
  const earlier = matches.filter(other => other.checked < menu.checked)
    .sort((a, b) => b.checked.localeCompare(a.checked));
  const previous = earlier[0];
  if (!previous || previous.checked === earlier[1]?.checked) return;

  const rows: { name: string; before: number; after: number; delta: number }[] = [];
  function add(name: string, before?: number, after?: number) {
    if (before == null || after == null || !Number.isFinite(before) || !Number.isFinite(after)) return;
    rows.push({ name, before, after, delta: (Math.round(after * 100) - Math.round(before * 100)) / 100 });
  }
  if (menu.set) add("Set per person", previous.set?.priceAUD, menu.set.priceAUD);
  const oldPrices = uniquePrices(previous);
  const prices = uniquePrices(menu);
  for (const { name } of menu.dishes) {
    const key = identity(name);
    if (key) add(name, oldPrices.get(key), prices.get(key));
  }
  return { previous, rows };
}
