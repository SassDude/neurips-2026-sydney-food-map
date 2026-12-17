import { menu122 } from "./menu122.ts";
import { menu144 } from "./menu144.ts";
import { menu154 } from "./menu154.ts";
import { menu181 } from "./menu181.ts";
import { menu191a } from "./menu191a.ts";
import { menu191b } from "./menu191b.ts";
import { menu191c } from "./menu191c.ts";
import { menu214 } from "./menu214.ts";
import { menu234 } from "./menu234.ts";
import { menu234b } from "./menu234b.ts";
import { menu234c } from "./menu234c.ts";
import { menu233 } from "./menu233.ts";
import { menu112_0 } from "./menu112-0.ts";
import { menu112_1 } from "./menu112-1.ts";
import { menu112_2 } from "./menu112-2.ts";
import { menu112_3 } from "./menu112-3.ts";
import { menu74_0 } from "./menu74-0.ts";
import { menu74_1 } from "./menu74-1.ts";
import { menu74_2 } from "./menu74-2.ts";
import { menu74_3 } from "./menu74-3.ts";
import { menu74_4 } from "./menu74-4.ts";
import { menu83_0 } from "./menu83-0.ts";
import { menu83_1 } from "./menu83-1.ts";
import { menu88_0 } from "./menu88-0.ts";
import { menu53_0 } from "./menu53-0.ts";
import { menu53_1 } from "./menu53-1.ts";
import { menu53_2 } from "./menu53-2.ts";
import { sydneyA52 } from "./sydney-a52.ts";
import { sydneyM52 } from "./sydney-m52.ts";
import { melbourneA52 } from "./melbourne-a52.ts";
import { melbourneM52 } from "./melbourne-m52.ts";
import { melbourneABeta } from "./melbourne-a-beta.ts";
import { sydneyMBeta } from "./sydney-m-beta.ts";
import type { Venue } from "./types";
import { melbourneMenus } from "./melbourne-menus.ts";
import { sydneyMenus } from "./sydney-menus.ts";
import { sydneyAPrices } from "./sydney-a-prices.ts";
import { sydneyMPrices } from "./sydney-m-prices.ts";
import { melbourneAPrices } from "./melbourne-a-prices.ts";
import { melbourneMPrices } from "./melbourne-m-prices.ts";
import { sydneyABeta } from "./sydney-a-beta.ts";
import { melbourneMBeta } from "./melbourne-m-beta.ts";

type VenueKey = Pick<Venue, "id" | "city">;
type SetMenu = { priceAUD: number; label: string; url: string; checked: string };

export interface MenuSnapshot {
  // Whole cakes, party packs and similar menus remain discoverable via search.
  sharingOnly?: boolean;
  label: string;
  url: string;
  checked: string;
  published?: string;
  documentDate?: string;
  dishes: readonly { name: string; priceAUD?: number }[];
  // Only regular public dining offers qualify for business cards.
  set?: { kind: "regular" | "event"; priceAUD: number; minGuests?: number; maxGuests?: number };
  eventDate?: string;
  validUntil?: string;
  archived?: boolean;
}

type MenuCatalogue = Readonly<Record<string, readonly MenuSnapshot[]>>;

// Keep superseded editions here with archived: true. Order regular sets by
// preference, with the standard dinner option ahead of premium upgrades.
const inlineMenus: MenuCatalogue = {
  "sydney:restaurant-hubert": [
    {
      label: "À la carte \u00b7 10% gratuity for 6+, Sundays +10%, public holidays +15%",
      url: "https://swillhouse.com/wp-content/uploads/menus/A3-Hubert_26.9.30.pdf",
      documentDate: "2026-09-30", // PDF filename, not publication metadata
      checked: "2026-12-13",
      dishes: [
        { name: "Duck parfait", priceAUD: 29.5 },
        { name: "Escargots XO", priceAUD: 41 },
        { name: "Gruyère soufflé", priceAUD: 37 },
        { name: "Prime beef tartare", priceAUD: 37 },
        { name: "Kimchi gratin", priceAUD: 19.5 },
        { name: "Crêpes Suzette", priceAUD: 29.5 }
      ]
    },
    {
      label: "Petit Banquet",
      url: "https://swillhouse.com/wp-content/uploads/menus/A5-Hubert-Banquets_3.11.26-both.pdf",
      documentDate: "2026-11-03",
      checked: "2026-12-13",
      set: { kind: "regular", priceAUD: 135 },
      dishes: [{ name: "Duck parfait" }, { name: "Chicken fricassée" }, { name: "Crêpes Suzette" }]
    },
    {
      label: "À la carte",
      url: "https://swillhouse.com/wp-content/uploads/menus/A3-Hubert_26.9.30.pdf",
      documentDate: "2026-09-30", // PDF filename, not publication metadata
      archived: true, checked: "2026-12-12",
      dishes: [
        { name: "Duck parfait", priceAUD: 29.5 },
        { name: "Escargots XO", priceAUD: 41 },
        { name: "Gruyère soufflé", priceAUD: 37 },
        { name: "Prime beef tartare", priceAUD: 37 },
        { name: "Kimchi gratin", priceAUD: 19.5 },
        { name: "Crêpes Suzette", priceAUD: 29.5 }
      ]
    },
    {
      label: "Petit Banquet",
      url: "https://swillhouse.com/wp-content/uploads/menus/A5-Hubert-Banquets_3.11.26-both.pdf",
      documentDate: "2026-11-03",
      archived: true, checked: "2026-12-12",
      set: { kind: "regular", priceAUD: 135 },
      dishes: [{ name: "Duck parfait" }, { name: "Chicken fricassée" }, { name: "Crêpes Suzette" }]
    }
  ],
  "melbourne:flower-drum": [
    {
      label: "À la carte · sample",
      url: "https://flowerdrum.melbourne/a-la-carte/",
      checked: "2026-12-12",
      dishes: [
        { name: "Smashed cucumber in black vinegar", priceAUD: 18 },
        { name: "Char siu pork", priceAUD: 28 },
        { name: "Cantonese roast duck (half)", priceAUD: 60 }
      ]
    },
    {
      label: "Summer Tasting Banquet · 5 courses (sample)",
      url: "https://flowerdrum.melbourne/dinner-banquets/",
      checked: "2026-12-12",
      set: { kind: "regular", priceAUD: 175 },
      dishes: [{ name: "Tiger abalone with crystal noodles" }, { name: "Blue cod" }, { name: "Peking duck" }]
    }
  ],
  "melbourne:cumulus-inc": [
    {
      label: "À la carte",
      url: "https://www.cumulusinc.com.au/menu",
      checked: "2026-12-12",
      dishes: [
        { name: "Grilled king prawn", priceAUD: 13 },
        { name: "Tuna tartare", priceAUD: 32 },
        { name: "Ricotta gnudi", priceAUD: 36 },
        { name: "O’Connor porterhouse", priceAUD: 55 },
        { name: "Slow roasted lamb shoulder (1.2 kg)", priceAUD: 95 }
      ]
    },
    {
      label: "New Year’s Eve",
      url: "https://www.cumulusinc.com.au/happenings/cumulus-newyearseve-2026",
      published: "2026-12-10",
      eventDate: "2026-12-31",
      checked: "2026-12-12",
      set: { kind: "event", priceAUD: 150 },
      dishes: [{ name: "Scallop crudo" }, { name: "Potato gratin" }, { name: "Cherry and almond tart" }]
    },
    {
      label: "New Year’s Eve",
      url: "https://www.cumulusinc.com.au/happenings/newyearseve",
      eventDate: "2025-12-31",
      checked: "2026-12-12",
      archived: true,
      dishes: [{ name: "Spanner crab toast" }, { name: "Wagyu bresaola" }, { name: "Roast John Dory" }]
    }
  ]
};

// City-specific sources must keep their branch prefix. Shared sources may span both cities.
const catalogues: readonly (readonly ["sydney" | "melbourne" | "shared", MenuCatalogue])[] = [
  ["sydney", menu112_0],
  ["sydney", menu112_1],
  ["melbourne", menu112_2],
  ["melbourne", menu112_3],
  ["sydney", menu74_0],
  ["sydney", menu74_1],
  ["melbourne", menu74_2],
  ["melbourne", menu74_3],
  ["sydney", menu74_4],
  ["sydney", menu83_0],
  ["melbourne", menu83_1],
  ["sydney", menu88_0],
  ["sydney", menu53_0],
  ["sydney", menu53_1],
  ["melbourne", menu53_2],
  ["sydney", sydneyA52],
  ["sydney", sydneyM52],
  ["melbourne", melbourneA52],
  ["melbourne", melbourneM52],
  ["sydney", sydneyMBeta],
  ["melbourne", melbourneABeta],
  ["sydney", sydneyABeta],
  ["melbourne", melbourneMBeta],
  ["sydney", sydneyAPrices],
  ["sydney", sydneyMPrices],
  ["melbourne", melbourneAPrices],
  ["melbourne", melbourneMPrices],
  ["melbourne", melbourneMenus],
  ["sydney", sydneyMenus],
  ["shared", inlineMenus],
  ["shared", menu122],
  ["sydney", menu144],
  ["shared", menu154],
  ["sydney", menu181],
];

const menus = new Map<string, readonly MenuSnapshot[]>();
for (const [city, catalogue] of catalogues) {
  for (const [key, editions] of Object.entries(catalogue)) {
    if (city !== "shared" && !key.startsWith(city + ":")) {
      throw new Error(`Unexpected venue in ${city} menu catalogue: ${key}`);
    }
    if (menus.has(key)) throw new Error(`Duplicate menu venue: ${key}`);
    menus.set(key, editions);
  }
}

// Supplement existing editions only. Keep the original order for card samples
// and retain distinct service conditions, source links and observation dates.
for (const additions of [menu191a, menu191b, menu191c, menu214, menu233, menu234, menu234b, menu234c]) {
  for (const [key, editions] of Object.entries(additions)) {
    const current = menus.get(key);
    if (!current) throw new Error("Unknown branch in supplemental menu: " + key);
    menus.set(key, [...current, ...editions]);
  }
}

export function getVenueMenus(venue: VenueKey): readonly MenuSnapshot[] {
  return menus.get(`${venue.city}:${venue.id}`) ?? [];
}

export function menuEntries() {
  return Array.from(menus.entries());
}

// Both cities use the same calendar day. Compare ISO dates across DST changes.
const localDay = new Intl.DateTimeFormat("sv-SE", { timeZone: "Australia/Sydney" });

export function validMenuDay(value: string) {
  return /^\d{4}-\d{2}-\d{2}$/.test(value) && Number.isFinite(Date.parse(value))
    && new Date(value).toISOString().startsWith(value);
}

export function menuFreshness(menu: MenuSnapshot, now = new Date()) {
  const today = localDay.format(now);
  if (menu.archived || [menu.validUntil, menu.eventDate].some(date =>
    date !== undefined && validMenuDay(date) && date < today)) return "Past menu";
  // Date.parse normalises impossible dates such as 30 February. Don't count them as verified.
  if (!validMenuDay(menu.checked) || [menu.validUntil, menu.eventDate, menu.published, menu.documentDate]
    .some(date => date !== undefined && !validMenuDay(date)) ||
    (menu.published && menu.published > menu.checked) ||
    (menu.documentDate && menu.documentDate > today)) return "Check for updates";
  const age = Date.parse(today) - Date.parse(menu.checked);
  return age < 0 || age >= 90 * 86400000
    ? "Check for updates"
    : "Recently checked";
}

// Project coverage using only currently checked prices, without assuming future updates.
export function priceCoverage(entries: readonly (readonly [string, readonly MenuSnapshot[]])[], now = new Date()) {
  const nextWeek = new Date(localDay.format(now) + "T12:00:00+10:00");
  nextWeek.setUTCDate(nextWeek.getUTCDate() + 7);
  const expiringVenueIds: string[] = [];
  let freshVenues = 0;
  for (const [id, editions] of entries) {
    const eligible = editions.filter(menu => !menu.eventDate && menu.set?.kind !== "event" &&
      menuFreshness(menu, now) === "Recently checked" &&
      (menu.set?.kind === "regular" || menu.dishes.some(dish => dish.priceAUD !== undefined)));
    if (!eligible.length) continue;
    freshVenues++;
    if (!eligible.some(menu => menuFreshness(menu, nextWeek) === "Recently checked")) expiringVenueIds.push(id);
  }
  return { freshVenues, expiringVenueIds, projectedVenuesInSevenDays: freshVenues - expiringVenueIds.length };
}

export function getSetMenu(venue: VenueKey, guests?: number): SetMenu | undefined {
  for (const menu of getVenueMenus(venue)) {
    const { set, label, url, checked } = menu;
    if (set?.kind !== "regular" || menu.eventDate || menuFreshness(menu) !== "Recently checked") continue;
    if (guests && (guests < (set.minGuests ?? 1) || guests > (set.maxGuests ?? Infinity))) continue;
    return { priceAUD: set.priceAUD, label, url, checked };
  }
}

function normalize(value: string) {
  return value.replaceAll("&", " and ").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

// Prefer everyday portions. Never infer an individual price from a shared item.
export function sampleDish(venue: VenueKey, now = new Date()) {
  for (const menu of getVenueMenus(venue)) {
    if (menu.sharingOnly || menu.eventDate || menu.set || menuFreshness(menu, now) !== "Recently checked") continue;
    for (const dish of menu.dishes) {
      if (/\b(?:to share|serves\s+\d+|for two|family pack|party pack|\d+[- ]pack)\b/i.test(dish.name)) continue;
      if (dish.priceAUD !== undefined && dish.priceAUD > 0) {
        return { name: dish.name, priceAUD: dish.priceAUD, label: menu.label, checked: menu.checked, url: menu.url };
      }
    }
  }
}

const searchableDish = new WeakMap<MenuSnapshot["dishes"][number], string>();

export function matchedDish(venue: VenueKey, query: string, now = new Date()) {
  const entries = getVenueMenus(venue);
  if (!entries.length || !query.trim()) return;
  return bestDish(entries, query, now);
}

export const dishBudget = /\s+(under|up to)\s*\$(\d+(?:\.\d{1,2})?)(?=\s|$)/i;

export function bestDish(entries: readonly MenuSnapshot[], query: string, now: Date) {
  const budget = dishBudget.exec(query);
  const limit = budget ? Number(budget[2]) : Infinity;
  const exclusive = budget?.[1].toLowerCase() === "under";
  const term = normalize(budget ? query.replace(dishBudget, "") : query);
  if (!term) return;
  const words = term.split(" ");
  const today = localDay.format(now);
  let best;
  let bestRank = -1;
  for (const menu of entries) {
    const freshness = menuFreshness(menu, now);
    if (freshness === "Past menu") continue;
    const recent = freshness === "Recently checked";
    const event = !!menu.eventDate || menu.set?.kind === "event";
    if (budget && (!recent || event || menu.set || menu.sharingOnly)) continue;
    for (const item of menu.dishes) {
      const price = item.priceAUD;
      const priced = price !== undefined && Number.isFinite(price) && price > 0;
      if (budget && (!priced || price > limit || (exclusive && price === limit))) continue;
      let name = searchableDish.get(item);
      if (name === undefined) {
        name = normalize(item.name);
        searchableDish.set(item, name);
      }
      if (!words.every(word => name.includes(word))) continue;
      const tokens = name.split(" ");
      const whole = words.every(word => tokens.includes(word));
      if (budget && !whole) continue;
      const prefix = whole || words.every(word => tokens.some(token => token.startsWith(word)));
      // Match quality first, then prefer current everyday prices from the same edition.
      const rank = (whole ? 32 : prefix ? 16 : 0) + (recent ? 8 : 0) +
        (event ? 0 : 4) + (priced ? 2 : 0) + (name === term ? 1 : 0);
      const verified = validMenuDay(menu.checked) && menu.checked <= today;
      if (rank < bestRank || (rank === bestRank && best &&
        (!verified || (best.verified && menu.checked <= best.checked)))) continue;
      bestRank = rank;
      best = { name: item.name, priceAUD: priced ? price : undefined, label: menu.label,
        url: menu.url, checked: menu.checked, verified, freshness, eventDate: menu.eventDate,
        event, setMenu: !!menu.set, sharingOnly: menu.sharingOnly, whole };
    }
  }
  return best;
}

export function menuMatches(venue: VenueKey, query: string) {
  return !!matchedDish(venue, query);
}
