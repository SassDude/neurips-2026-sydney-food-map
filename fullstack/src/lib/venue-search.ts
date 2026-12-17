import type { Venue } from "./types";
import { dishBudget, matchedDish } from "./venue-menus";

type SearchVenue = Pick<Venue, "id" | "city" | "name" | "cuisine" | "neighborhood" |
  "tips" | "pros" | "handles" | "creators" | "editorial_refs"> & { address?: string };

export function searchDish(venue: Pick<SearchVenue, "city" | "id" | "neighborhood">, query: string, now = new Date()) {
  const text = query.trim().toLowerCase().replace(/\s+/g, " ");
  const direct = matchedDish(venue, text, now);
  if (direct) return direct;
  const area = venue.neighborhood.trim().toLowerCase();
  if (!area) return;
  const budget = dishBudget.exec(text)?.[0] ?? "";
  const withoutBudget = text.replace(dishBudget, "");
  if (withoutBudget.endsWith(" " + area)) {
    const dish = withoutBudget.slice(0, -area.length - 1).replace(/\s+in$/, "");
    return matchedDish(venue, dish + budget, now);
  }
  if (withoutBudget.startsWith(area + " ")) {
    return matchedDish(venue, withoutBudget.slice(area.length + 1) + budget, now);
  }
}

export function venueSearchScore(venue: SearchVenue, query: string, now = new Date()) {
  const q = query.trim().toLowerCase().replace(/\s+/g, " ");
  if (!q) return 0;
  const name = venue.name.toLowerCase();
  if (dishBudget.test(q)) return searchDish(venue, q, now) ? 4 : 0;
  if (name === q) return 5;
  if (name.startsWith(q)) return 4;
  const dish = searchDish(venue, q, now);
  if (dish?.whole) {
    if (dish.freshness !== "Recently checked" || dish.event) return 3.5;
    return dish.priceAUD === undefined ? 3.75 : 4;
  }
  if (name.includes(q)) return 3;
  if (venue.cuisine.toLowerCase().includes(q) || venue.neighborhood.toLowerCase().includes(q)) return 2;
  if (dish) return 1.5;

  const text = [
    name, venue.cuisine, venue.neighborhood, venue.address, venue.tips, ...venue.pros,
    ...venue.handles.map(h => h.handle),
    ...venue.creators.map(c => c.handle),
    ...(venue.editorial_refs ?? []).map(r => `${r.outlet} ${r.badge} ${r.title} ${r.quote ?? ""}`),
  ].join(" ").toLowerCase();
  return q.split(/\s+/).every(word => text.includes(word)) ? 1 : 0;
}
