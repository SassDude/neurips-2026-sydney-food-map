import type { CitySlug } from "./cities.ts";
import type { MeetupItem, Venue } from "./types.ts";
import type { CityAtlasBundle } from "./venues-data.ts";

export type ViralSheetPresetId =
  | "most-cited"
  | "coffee"
  | "deals"
  | "late-night"
  | "events"
  | "custom";

export type ViralSheetMotif =
  | "dining"
  | "coffee"
  | "deals"
  | "late-night"
  | "events";

export interface ViralSheetBadge {
  text: string;
  bg: string;
  fg: string;
  border?: string;
}

export interface ViralSheetRow {
  id: string;
  title: string;
  subtitle: string;
  rightStat: string;
  badge: ViralSheetBadge;
  kind: "venue" | "event";
  venueId?: string;
  eventId?: string;
  externalUrl?: string;
}

export interface ViralSheetGroup {
  id: string;
  eyebrow: string;
  label: string;
  rows: ViralSheetRow[];
}

export interface ViralSheetSpec {
  id: ViralSheetPresetId;
  city: CitySlug;
  titlePrefix: string;
  titleAccent: string;
  titleSuffix: string;
  titleLine2: string;
  motif: ViralSheetMotif;
  groups: ViralSheetGroup[];
  footerCta: string;
  totalMatchingCount: number;
  rowCount: number;
  lastSyncedLabel: string;
  threadCount: number;
  slug: string;
}

export interface CustomSheetFilters {
  category?: string;
  neighborhood?: string;
  maxWalkMin?: number | null;
  dealsOnly?: boolean;
  lateOnly?: boolean;
  venueIds?: string[];
  titlePrefix?: string;
  titleAccent?: string;
  titleSuffix?: string;
  titleLine2?: string;
  motif?: ViralSheetMotif;
}

export interface ViralSheetPresetMeta {
  id: Exclude<ViralSheetPresetId, "custom">;
  shortLabel: string;
  hookLabel: string;
  description: string;
  slug: string;
  sydneyOnly?: boolean;
}

export const VIRAL_SHEET_PRESETS: ViralSheetPresetMeta[] = [
  {
    id: "most-cited",
    shortLabel: "Most-Cited",
    hookLabel: "Every Most-Cited Spot",
    description:
      "Top community-cited spots across 56 AI threads grouped from morning coffee to late dessert.",
    slug: "01-every-most-cited-spot"
  },
  {
    id: "coffee",
    shortLabel: "Coffee Runs",
    hookLabel: "Every Coffee Run",
    description:
      "Top specialty coffee roasters and espresso dens ranked by citations and walk time.",
    slug: "02-every-coffee-run"
  },
  {
    id: "deals",
    shortLabel: "50% Off Tables",
    hookLabel: "Every 50% Off Table",
    description:
      "Verified First Table 50% off and EatClub off-peak dining deals near the venue hub.",
    slug: "03-every-50-off-table"
  },
  {
    id: "late-night",
    shortLabel: "Late-Night",
    hookLabel: "Every Late-Night Spot",
    description:
      "Post-party bars, late dumplings, roti, steak, and dessert open until midnight–2am.",
    slug: "04-every-late-night-spot"
  },
  {
    id: "events",
    shortLabel: "Food & Coffee Events",
    hookLabel: "Every Food & Coffee Event",
    description:
      "Mon Dec 7 – Fri Dec 11 NeurIPS Sydney coffee popups, dinners, and waterfront mixers.",
    slug: "05-every-food-coffee-event",
    sydneyOnly: true
  }
];

interface BadgePalette {
  bg: string;
  fg: string;
  border?: string;
}

const BADGE_PALETTES: BadgePalette[] = [
  { bg: "#141B17", fg: "#FFFFFF" },
  { bg: "#FFFFFF", fg: "#141B17", border: "#DDE2E7" },
  { bg: "#C8286B", fg: "#FFFFFF" },
  { bg: "#3B2418", fg: "#FFF8F1" },
  { bg: "#157347", fg: "#FFFFFF" },
  { bg: "#1E293B", fg: "#F8FAFC" },
  { bg: "#B45309", fg: "#FFFBEB" },
  { bg: "#F4F6F8", fg: "#141B17", border: "#DFE4EA" }
];

const CURATED_MONOGRAM_OVERRIDES: Record<string, { text: string; paletteIdx: number }> = {
  "single-o": { text: "SO", paletteIdx: 0 },
  "reuben-hills": { text: "RH", paletteIdx: 3 },
  "edition-roasters": { text: "ER", paletteIdx: 1 },
  "sydney-fish-market": { text: "FM", paletteIdx: 5 },
  "ho-jiak-haymarket": { text: "HJ", paletteIdx: 2 },
  "marrickville-pork-roll-darling-sq": { text: "PR", paletteIdx: 4 },
  "restaurant-hubert": { text: "H.", paletteIdx: 0 },
  "mr-wong": { text: "MW", paletteIdx: 2 },
  "the-gidley": { text: "TG", paletteIdx: 5 },
  "yo-chi": { text: "YC", paletteIdx: 2 },
  "gelato-messina": { text: "GM", paletteIdx: 1 },
  "leible-coffee": { text: "LC", paletteIdx: 3 },
  "skittle-lane": { text: "SL", paletteIdx: 0 },
  "paramount-coffee-project": { text: "PC", paletteIdx: 6 },
  jibbi: { text: "JB", paletteIdx: 1 },
  artificer: { text: "AR", paletteIdx: 0 },
  "ace-hotel-sydney-good-chemistry-coffee": { text: "GC", paletteIdx: 5 },
  "beta-coffee": { text: "BC", paletteIdx: 1 },
  "diggy-doos": { text: "DD", paletteIdx: 3 },
  "nakano-darling": { text: "ND", paletteIdx: 2 },
  "cantina-ok": { text: "OK", paletteIdx: 4 },
  "the-duke-of-clarence": { text: "DC", paletteIdx: 5 },
  "ramblin-rascal-tavern": { text: "RR", paletteIdx: 0 },
  bistecca: { text: "BS", paletteIdx: 3 },
  "mamak-haymarket": { text: "MK", paletteIdx: 6 },
  "chat-thai-haymarket": { text: "CT", paletteIdx: 4 },
  "auvers-haymarket": { text: "AU", paletteIdx: 4 },
  "bar-morris": { text: "BM", paletteIdx: 0 },
  "tiva-sydney": { text: "TV", paletteIdx: 2 },
  "sydney-common": { text: "SC", paletteIdx: 5 },
  "old-town-hk-barangaroo": { text: "OT", paletteIdx: 6 },
  "nel-restaurant": { text: "NL", paletteIdx: 1 },
  "bottega-coco": { text: "BC", paletteIdx: 3 },
  "balcon-by-tapavino": { text: "BT", paletteIdx: 0 },
  "lotus-barangaroo": { text: "LB", paletteIdx: 4 },
  "brasserie-1930": { text: "30", paletteIdx: 5 },
  "matcha-monday-neurips": { text: "PM", paletteIdx: 4 },
  "cafe-compute-neurips": { text: "OC", paletteIdx: 0 },
  "morning-coffee-cafe-alma": { text: "RT", paletteIdx: 3 },
  "turing-neurips-after-hours": { text: "TU", paletteIdx: 5 },
  "weights-and-whiskies": { text: "NV", paletteIdx: 4 },
  "training-at-sunset-coogee": { text: "BC", paletteIdx: 6 },
  "prolific-drinks-dinner-rocks": { text: "PR", paletteIdx: 1 },
  "appen-happy-hour-harbour": { text: "AP", paletteIdx: 2 },
  "camp-code-gen-harbour-cruise": { text: "RV", paletteIdx: 5 },
  "prolific-waterfront-night-party": { text: "PR", paletteIdx: 0 },
  "ml-for-systems-happy-hour": { text: "ML", paletteIdx: 4 },
  "the-agent-gala": { text: "AG", paletteIdx: 0 }
};

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function sanitizeSheetText(raw: string | null | undefined, maxLen = 40): string {
  if (!raw) return "";
  return raw
    .replace(/[\r\n\t<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function buildRowBadge(
  id: string,
  label: string,
  indexSeed = 0
): ViralSheetBadge {
  const override = CURATED_MONOGRAM_OVERRIDES[id];
  if (override) {
    const pal = BADGE_PALETTES[override.paletteIdx % BADGE_PALETTES.length];
    return {
      text: override.text,
      bg: pal.bg,
      fg: pal.fg,
      border: pal.border
    };
  }
  const cleanWords = label
    .replace(/['’]/g, "")
    .replace(/[^a-zA-Z0-9\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter((w) => w.length > 0 && !["the", "and", "of", "at", "by"].includes(w.toLowerCase()));

  let mono = "WF";
  if (cleanWords.length >= 2) {
    mono = `${cleanWords[0][0]}${cleanWords[1][0]}`.toUpperCase();
  } else if (cleanWords.length === 1) {
    mono = cleanWords[0].slice(0, 2).toUpperCase();
  }
  const pal =
    BADGE_PALETTES[(hashString(id) + indexSeed) % BADGE_PALETTES.length];
  return {
    text: mono,
    bg: pal.bg,
    fg: pal.fg,
    border: pal.border
  };
}

function compactNeighborhood(raw: string): string {
  if (!raw) return "Sydney";
  const first = raw.split("/")[0].trim();
  if (first.toLowerCase() === "sydney cbd") return "CBD";
  if (first.toLowerCase() === "multiple locations") return "Chinatown";
  if (first.length > 18) return first.slice(0, 18).trim();
  return first;
}

function shortVenueTitle(name: string): string {
  return name
    .replace(/\s*\(Darling Sq\)/i, "")
    .replace(/\s*\(Good Chemistry Coffee\)/i, " · Good Chemistry")
    .replace(/\s*\(Homme\)/i, "")
    .replace(/\s*\(Capella\)/i, "")
    .replace(/\s*\(CBD\)/i, "")
    .replace(/\s+Restaurant$/i, "")
    .trim();
}

function findVenue(venues: Venue[], idOrName: string): Venue | undefined {
  const low = idOrName.toLowerCase();
  return (
    venues.find((v) => v.id === idOrName) ||
    venues.find((v) => v.name.toLowerCase() === low) ||
    venues.find((v) => v.name.toLowerCase().includes(low))
  );
}

function isDiningVenue(v: Venue): boolean {
  return (
    v.tier !== "hq" &&
    v.tier !== "precinct" &&
    v.business_status !== "CLOSED_PERMANENTLY"
  );
}

function getLatestCloseHour(v: Venue): number {
  let maxH = 0;
  if (v.hours_schedule) {
    for (const ranges of Object.values(v.hours_schedule)) {
      for (const pair of ranges) {
        if (Array.isArray(pair) && pair.length >= 2 && pair[1] > maxH) {
          maxH = pair[1];
        }
      }
    }
  }
  return maxH;
}

function formatCloseHourCompact(maxH: number): string {
  if (maxH >= 26) return "til 2am";
  if (maxH >= 25) return "til 1am";
  if (maxH >= 24) return "til 12am";
  if (maxH >= 23.5) return "til 11:30";
  if (maxH >= 23) return "til 11pm";
  if (maxH >= 22.5) return "til 10:30";
  if (maxH >= 22) return "til 10pm";
  return "Late night";
}

function buildVenueRow(
  v: Venue,
  subtitle: string,
  rightStat: string,
  idx: number,
  displayName?: string
): ViralSheetRow {
  const title = displayName || shortVenueTitle(v.name);
  return {
    id: v.id,
    title,
    subtitle,
    rightStat,
    badge: buildRowBadge(v.id, title, idx),
    kind: "venue",
    venueId: v.id
  };
}

function formatDealRightStat(v: Venue): string {
  const walk = `${v.walk_min}m`;
  const deal = v.deal;
  if (!deal) return walk;
  const hasFirstTable =
    deal.platforms.includes("first_table") ||
    Boolean(deal.platform_urls?.first_table);
  if (hasFirstTable && deal.platforms.includes("eatclub")) {
    return `50% + EC · ${walk}`;
  }
  if (hasFirstTable || /50%/i.test(deal.badge)) {
    return `50% off · ${walk}`;
  }
  if (/40%/i.test(deal.badge)) {
    return `Up to 40% · ${walk}`;
  }
  return `EatClub · ${walk}`;
}

function buildSydneyMostCitedSheet(bundle: CityAtlasBundle): ViralSheetSpec {
  const dining = bundle.venues.filter(isDiningVenue);
  const specRows: Array<{
    id: string;
    eyebrow: string;
    label: string;
    items: Array<{ id: string; sub: string; stat?: string }>;
  }> = [
    {
      id: "morning-coffee",
      eyebrow: "MORNING",
      label: "COFFEE",
      items: [
        { id: "single-o", sub: "Surry Hills · Cult signature roast" },
        { id: "reuben-hills", sub: "Surry Hills · Micro-lot filter & brunch" },
        { id: "edition-roasters", sub: "Darling Sq · Closest Nordic espresso" }
      ]
    },
    {
      id: "near-icc-lunch",
      eyebrow: "NEAR ICC",
      label: "LUNCH",
      items: [
        { id: "sydney-fish-market", sub: "Pyrmont · Fresh sashimi & oysters" },
        { id: "ho-jiak-haymarket", sub: "Haymarket · Penang laksa & roti" },
        {
          id: "marrickville-pork-roll-darling-sq",
          sub: "Darling Sq · $11 crispy banh mi"
        }
      ]
    },
    {
      id: "lab-dinner",
      eyebrow: "LAB",
      label: "DINNER",
      items: [
        { id: "restaurant-hubert", sub: "CBD · Basement French + live jazz" },
        { id: "mr-wong", sub: "CBD · Cantonese + late dim sum" },
        { id: "the-gidley", sub: "CBD · Spinalis steak & burger" }
      ]
    },
    {
      id: "after-hours",
      eyebrow: "AFTER",
      label: "HOURS",
      items: [
        { id: "yo-chi", sub: "Chinatown · Cult self-serve froyo" },
        { id: "gelato-messina", sub: "Circular Quay · 40 small-batch tubs" }
      ]
    }
  ];

  const groups: ViralSheetGroup[] = [];
  let rowIndex = 0;
  for (const grp of specRows) {
    const rows: ViralSheetRow[] = [];
    for (const item of grp.items) {
      const v = findVenue(dining, item.id);
      if (!v) continue;
      const stat = item.stat || `${v.citations}× cited · ${v.walk_min}m`;
      rows.push(buildVenueRow(v, item.sub, stat, rowIndex++));
    }
    if (rows.length > 0) {
      groups.push({
        id: grp.id,
        eyebrow: grp.eyebrow,
        label: grp.label,
        rows
      });
    }
  }

  return {
    id: "most-cited",
    city: "sydney",
    titlePrefix: "Every ",
    titleAccent: "Most-Cited",
    titleSuffix: " Spot",
    titleLine2: "at NeurIPS Sydney",
    motif: "dining",
    groups,
    footerCta: `All ${dining.length} spots + live tables →`,
    totalMatchingCount: dining.length,
    rowCount: groups.reduce((acc, g) => acc + g.rows.length, 0),
    lastSyncedLabel: bundle.lastSyncedLabel,
    threadCount: bundle.threadCount,
    slug: "01-every-most-cited-spot"
  };
}

function safeCuisine(v: Venue): string {
  return (v.cuisine || v.category || "Dining").trim();
}

function safeCategory(v: Venue): string {
  return (v.category || "Dining").trim();
}

function buildSydneyCoffeeSheet(bundle: CityAtlasBundle): ViralSheetSpec {
  const dining = bundle.venues.filter(isDiningVenue);
  const coffeeTotal = dining.filter(
    (v) =>
      safeCategory(v) === "Coffee & Cafes" ||
      safeCuisine(v).toLowerCase().includes("coffee")
  ).length;

  const specRows = [
    {
      id: "walk-5-14",
      eyebrow: "WALK",
      label: "5–14 MIN",
      items: [
        { id: "edition-roasters", sub: "Darling Sq · Nordic pour + matcha", title: "Edition Roasters" },
        { id: "leible-coffee", sub: "CBD · Cream latte & single origin", title: "Leible Coffee" },
        { id: "skittle-lane", sub: "CBD · King St espresso bar", title: "Skittle Lane" }
      ]
    },
    {
      id: "cult-surry",
      eyebrow: "CULT",
      label: "SURRY HILLS",
      items: [
        { id: "single-o", sub: "Surry Hills · Parachute filter taps", title: "Single O" },
        {
          id: "paramount-coffee-project",
          sub: "Surry Hills · Rotating guest roasters",
          title: "Paramount Coffee Project"
        },
        { id: "reuben-hills", sub: "Surry Hills · Micro-lot roastery", title: "Reuben Hills" },
        { id: "jibbi", sub: "Surry Hills · Precision pour-over bar", title: "Jibbi" },
        { id: "artificer", sub: "Surry Hills · Pure espresso lab", title: "Artificer" }
      ]
    },
    {
      id: "cbd-nearby",
      eyebrow: "CBD &",
      label: "NEARBY",
      items: [
        {
          id: "ace-hotel-sydney-good-chemistry-coffee",
          sub: "Surry Hills · Lobby pour & pastries",
          title: "Ace Hotel · Good Chemistry"
        },
        { id: "beta-coffee", sub: "Surry Hills · Japanese pour-over", title: "Beta Coffee" },
        { id: "diggy-doos", sub: "CBD · Tiny laneway espresso", title: "Diggy Doo's Coffee" }
      ]
    }
  ];

  const groups: ViralSheetGroup[] = [];
  let rowIndex = 0;
  for (const grp of specRows) {
    const rows: ViralSheetRow[] = [];
    for (const item of grp.items) {
      const v = findVenue(dining, item.id);
      if (!v) continue;
      const stat = `${v.walk_min}m · ${v.citations}× cited`;
      rows.push(buildVenueRow(v, item.sub, stat, rowIndex++, item.title));
    }
    if (rows.length > 0) {
      groups.push({ id: grp.id, eyebrow: grp.eyebrow, label: grp.label, rows });
    }
  }

  return {
    id: "coffee",
    city: "sydney",
    titlePrefix: "Every ",
    titleAccent: "Coffee",
    titleSuffix: " Run",
    titleLine2: "at NeurIPS Sydney",
    motif: "coffee",
    groups,
    footerCta: `All ${coffeeTotal} cafes + open now →`,
    totalMatchingCount: coffeeTotal,
    rowCount: groups.reduce((acc, g) => acc + g.rows.length, 0),
    lastSyncedLabel: bundle.lastSyncedLabel,
    threadCount: bundle.threadCount,
    slug: "02-every-coffee-run"
  };
}

function buildDealsSheet(bundle: CityAtlasBundle): ViralSheetSpec {
  const dining = bundle.venues.filter(isDiningVenue);
  const allDeals = dining
    .filter((v) => Boolean(v.deal))
    .sort((a, b) => a.walk_min - b.walk_min || b.citations - a.citations);

  const selected = allDeals.slice(0, 11);
  const nearBucket = selected.filter((v) => v.walk_min <= 13);
  const midBucket = selected.filter((v) => v.walk_min > 13 && v.walk_min <= 18);
  const farBucket = selected.filter((v) => v.walk_min > 18);

  const rawBuckets = [
    {
      id: "walk-close",
      eyebrow: "WALK",
      label:
        nearBucket.length > 0
          ? `${nearBucket[0].walk_min}–${nearBucket[nearBucket.length - 1].walk_min} MIN`
          : "NEARBY",
      items: nearBucket
    },
    {
      id: "walk-mid",
      eyebrow: "WALK",
      label:
        midBucket.length > 0
          ? `${midBucket[0].walk_min}–${midBucket[midBucket.length - 1].walk_min} MIN`
          : "MIDTOWN",
      items: midBucket
    },
    {
      id: "walk-far",
      eyebrow: "WORTH",
      label: "THE WALK",
      items: farBucket
    }
  ].filter((b) => b.items.length > 0);

  // If a city only fell into 1–2 buckets, chunk evenly into up to 3 readable groups
  const finalBuckets =
    rawBuckets.length >= 2
      ? rawBuckets
      : [
          {
            id: "deals-top",
            eyebrow: "FIRST TABLE",
            label: "50% OFF",
            items: selected.filter((v) =>
              v.deal?.platforms.includes("first_table")
            )
          },
          {
            id: "deals-eatclub",
            eyebrow: "EATCLUB",
            label: "OFF-PEAK",
            items: selected.filter(
              (v) => !v.deal?.platforms.includes("first_table")
            )
          }
        ].filter((b) => b.items.length > 0);

  let rowIndex = 0;
  const groups: ViralSheetGroup[] = finalBuckets.map((b) => ({
    id: b.id,
    eyebrow: b.eyebrow,
    label: b.label,
    rows: b.items.map((v) =>
      buildVenueRow(
        v,
        `${compactNeighborhood(v.neighborhood)} · ${safeCuisine(v)}`,
        formatDealRightStat(v),
        rowIndex++
      )
    )
  }));

  const isMelbourne = bundle.city === "melbourne";
  return {
    id: "deals",
    city: bundle.city,
    titlePrefix: "Every ",
    titleAccent: "50% Off",
    titleSuffix: " Table",
    titleLine2: isMelbourne ? "in Melbourne CBD" : "Near ICC Sydney",
    motif: "deals",
    groups,
    footerCta: `All ${allDeals.length} live deal links →`,
    totalMatchingCount: allDeals.length,
    rowCount: groups.reduce((acc, g) => acc + g.rows.length, 0),
    lastSyncedLabel: bundle.lastSyncedLabel,
    threadCount: bundle.threadCount,
    slug: "03-every-50-off-table"
  };
}

function buildSydneyLateNightSheet(bundle: CityAtlasBundle): ViralSheetSpec {
  const dining = bundle.venues.filter(isDiningVenue);
  const lateTotal = dining.filter(
    (v) => getLatestCloseHour(v) >= 22.5 || v.category === "Pubs & Wine Bars"
  ).length;

  const specRows = [
    {
      id: "open-2am",
      eyebrow: "OPEN TIL",
      label: "2 AM",
      items: [
        {
          id: "nakano-darling",
          sub: "Darling Sq · Izakaya gyoza + highballs",
          stat: "6m · til 2am"
        },
        {
          id: "cantina-ok",
          sub: "CBD · Micro mezcal laneway bar",
          stat: "9m · til 2am"
        },
        {
          id: "the-duke-of-clarence",
          sub: "CBD · Candlelit tavern supper",
          stat: "10m · til 2am"
        },
        {
          id: "ramblin-rascal-tavern",
          sub: "CBD · Basement dive + Mary's burgers",
          stat: "14m · til 2am"
        },
        {
          id: "bistecca",
          sub: "CBD · Bistecca + late Negronis",
          stat: "22m · til 2am"
        }
      ]
    },
    {
      id: "open-midnight",
      eyebrow: "OPEN TIL",
      label: "MIDNIGHT",
      items: [
        {
          id: "mamak-haymarket",
          sub: "Haymarket · Hot roti + teh tarik",
          stat: "6m · til 12am"
        },
        {
          id: "chat-thai-haymarket",
          sub: "Thai Town · Late-night wok noodles",
          stat: "12m · til 2am Fri"
        },
        {
          id: "the-gidley",
          sub: "CBD · Basement steak + late burger",
          stat: "18m · til 12am"
        },
        {
          id: "restaurant-hubert",
          sub: "CBD · French supper + live jazz",
          stat: "22m · til 12am"
        }
      ]
    },
    {
      id: "late-feed",
      eyebrow: "LATE",
      label: "FEED",
      items: [
        {
          id: "ho-jiak-haymarket",
          sub: "Haymarket · Late Penang feast",
          stat: "12m · til 11:30"
        },
        {
          id: "gelato-messina",
          sub: "Circular Quay · Post-dinner scoops",
          stat: "24m · til 11:30"
        }
      ]
    }
  ];

  const groups: ViralSheetGroup[] = [];
  let rowIndex = 0;
  for (const grp of specRows) {
    const rows: ViralSheetRow[] = [];
    for (const item of grp.items) {
      const v = findVenue(dining, item.id);
      if (!v) continue;
      rows.push(buildVenueRow(v, item.sub, item.stat, rowIndex++));
    }
    if (rows.length > 0) {
      groups.push({ id: grp.id, eyebrow: grp.eyebrow, label: grp.label, rows });
    }
  }

  return {
    id: "late-night",
    city: "sydney",
    titlePrefix: "Every ",
    titleAccent: "Late-Night",
    titleSuffix: " Spot",
    titleLine2: "After NeurIPS Parties",
    motif: "late-night",
    groups,
    footerCta: "Live open-now radar →",
    totalMatchingCount: lateTotal,
    rowCount: groups.reduce((acc, g) => acc + g.rows.length, 0),
    lastSyncedLabel: bundle.lastSyncedLabel,
    threadCount: bundle.threadCount,
    slug: "04-every-late-night-spot"
  };
}

function compactEventTime(raw: string): string {
  return raw
    .replace(/\s*AEDT/gi, "")
    .replace(/:00\s*(AM|PM)/gi, (_, ap: string) => ap.toLowerCase())
    .replace(/\s*(AM|PM)/gi, (_, ap: string) => ap.toLowerCase())
    .replace(/\s*-\s*/g, " – ")
    .replace(/^(\d+(?::\d+)?)(am|pm)\s*–\s*(\d+(?::\d+)?)\2$/i, "$1 – $3$2")
    .trim();
}

const CURATED_EVENT_COPY: Record<
  string,
  { title: string; subtitle: string; time?: string }
> = {
  "matcha-monday-neurips": {
    title: "Parami × Sydney Tech",
    subtitle: "Matcha Monday · Hyde Park South",
    time: "8am"
  },
  "cafe-compute-neurips": {
    title: "OpenAI × Cerebras",
    subtitle: "Cafe Compute · Sydney CBD",
    time: "7 – 10pm"
  },
  "morning-coffee-cafe-alma": {
    title: "Rampersand × Tidal",
    subtitle: "Morning Coffee · Cafe Alma",
    time: "8 – 11am"
  },
  "turing-neurips-after-hours": {
    title: "Turing",
    subtitle: "After Hours · Darling Harbour",
    time: "6 – 9pm"
  },
  "weights-and-whiskies": {
    title: "Gimlet Labs × NVIDIA",
    subtitle: "Weights & Whiskies · BBQ & Blues",
    time: "6pm – 12am"
  },
  "training-at-sunset-coogee": {
    title: "Baseten × Conviction",
    subtitle: "Training at Sunset · Coogee Rooftop",
    time: "6:30 – 9:30pm"
  },
  "prolific-drinks-dinner-rocks": {
    title: "Prolific",
    subtitle: "Drinks + Dinner · The Rocks",
    time: "9 – 11pm"
  },
  "appen-happy-hour-harbour": {
    title: "Appen",
    subtitle: "Happy Hour · Darling Harbour",
    time: "6 – 9pm"
  },
  "camp-code-gen-harbour-cruise": {
    title: "Revelo",
    subtitle: "Camp Code-Gen · Harbour Cruise",
    time: "6:30 – 9pm"
  },
  "prolific-waterfront-night-party": {
    title: "Prolific × AI Circle",
    subtitle: "Waterfront Night Party · Sydney",
    time: "7 – 11pm"
  },
  "ml-for-systems-happy-hour": {
    title: "Modal × ML for Systems",
    subtitle: "Systems Happy Hour · Sydney CBD",
    time: "6pm"
  },
  "the-agent-gala": {
    title: "Lyra × Nebius × OpenAI",
    subtitle: "The Agent Gala · Sydney CBD",
    time: "7:30pm"
  }
};

function buildEventRow(ev: MeetupItem, idx: number): ViralSheetRow {
  const copy = CURATED_EVENT_COPY[ev.id];
  const title = copy?.title || ev.hostName;
  const subtitle =
    copy?.subtitle || `${ev.title} · ${compactNeighborhood(ev.neighborhood)}`;
  const rightStat = copy?.time || compactEventTime(ev.timeLabel);
  return {
    id: ev.id,
    title,
    subtitle,
    rightStat,
    badge: buildRowBadge(ev.id, title, idx),
    kind: "event",
    eventId: ev.id,
    externalUrl: ev.externalUrl || ev.lumaUrl
  };
}

function buildSydneyEventsSheet(bundle: CityAtlasBundle): ViralSheetSpec {
  const events = bundle.realEvents || [];
  const dayPlan: Array<{
    id: string;
    eyebrow: string;
    label: string;
    dateMatch: string;
    ids: string[];
  }> = [
    {
      id: "mon-dec-7",
      eyebrow: "MON",
      label: "DEC 7",
      dateMatch: "Mon Dec 7",
      ids: ["matcha-monday-neurips", "cafe-compute-neurips"]
    },
    {
      id: "tue-dec-8",
      eyebrow: "TUE",
      label: "DEC 8",
      dateMatch: "Tue Dec 8",
      ids: [
        "morning-coffee-cafe-alma",
        "turing-neurips-after-hours",
        "weights-and-whiskies",
        "training-at-sunset-coogee",
        "prolific-drinks-dinner-rocks"
      ]
    },
    {
      id: "wed-dec-9",
      eyebrow: "WED",
      label: "DEC 9",
      dateMatch: "Wed Dec 9",
      ids: ["appen-happy-hour-harbour", "camp-code-gen-harbour-cruise"]
    },
    {
      id: "thu-dec-10",
      eyebrow: "THU",
      label: "DEC 10",
      dateMatch: "Thu Dec 10",
      ids: ["prolific-waterfront-night-party"]
    },
    {
      id: "fri-dec-11",
      eyebrow: "FRI",
      label: "DEC 11",
      dateMatch: "Fri Dec 11",
      ids: ["ml-for-systems-happy-hour", "the-agent-gala"]
    }
  ];

  const groups: ViralSheetGroup[] = [];
  let rowIndex = 0;
  for (const day of dayPlan) {
    const matched: MeetupItem[] = [];
    for (const eid of day.ids) {
      const ev = events.find((e) => e.id === eid);
      if (ev) matched.push(ev);
    }
    if (matched.length === 0) {
      matched.push(
        ...events.filter((e) => e.dateGroup.includes(day.dateMatch))
      );
    }
    if (matched.length > 0) {
      groups.push({
        id: day.id,
        eyebrow: day.eyebrow,
        label: day.label,
        rows: matched.map((ev) => buildEventRow(ev, rowIndex++))
      });
    }
  }

  return {
    id: "events",
    city: "sydney",
    titlePrefix: "Every ",
    titleAccent: "Food & Coffee",
    titleSuffix: " Event",
    titleLine2: "at NeurIPS Sydney",
    motif: "events",
    groups,
    footerCta: "All RSVP links + nearby food →",
    totalMatchingCount: events.length,
    rowCount: groups.reduce((acc, g) => acc + g.rows.length, 0),
    lastSyncedLabel: bundle.lastSyncedLabel,
    threadCount: bundle.threadCount,
    slug: "05-every-food-coffee-event"
  };
}

function groupVenuesDynamically(
  venues: Venue[],
  mode: "category" | "walk",
  statFormatter: (v: Venue) => string
): ViralSheetGroup[] {
  const capped = venues.slice(0, 11);
  if (capped.length === 0) return [];

  if (mode === "category") {
    const buckets: Array<{
      id: string;
      eyebrow: string;
      label: string;
      match: (v: Venue) => boolean;
    }> = [
      {
        id: "cat-coffee",
        eyebrow: "MORNING",
        label: "COFFEE",
        match: (v) =>
          v.category === "Coffee & Cafes" ||
          v.category === "Brunch & Bakeries"
      },
      {
        id: "cat-casual",
        eyebrow: "QUICK",
        label: "LUNCH",
        match: (v) =>
          v.category === "Asian & Chinatown" ||
          v.category === "Casual & Seafood"
      },
      {
        id: "cat-dinner",
        eyebrow: "EVENING",
        label: "DINNER",
        match: (v) =>
          v.category === "Steak & Bistro" ||
          v.category === "Pubs & Wine Bars"
      },
      {
        id: "cat-sweet",
        eyebrow: "AFTER",
        label: "HOURS",
        match: (v) => v.category === "Desserts & Pastries"
      }
    ];

    const used = new Set<string>();
    const groups: ViralSheetGroup[] = [];
    let idx = 0;

    for (const b of buckets) {
      const items = capped
        .filter((v) => !used.has(v.id) && b.match(v))
        .slice(0, 4);
      items.forEach((v) => used.add(v.id));
      if (items.length > 0) {
        groups.push({
          id: b.id,
          eyebrow: b.eyebrow,
          label: b.label,
          rows: items.map((v) =>
            buildVenueRow(
              v,
              `${compactNeighborhood(v.neighborhood)} · ${safeCuisine(v)}`,
              statFormatter(v),
              idx++
            )
          )
        });
      }
    }

    const leftover = capped.filter((v) => !used.has(v.id));
    if (leftover.length > 0) {
      groups.push({
        id: "cat-more",
        eyebrow: "MORE",
        label: "PICKS",
        rows: leftover.map((v) =>
          buildVenueRow(
            v,
            `${compactNeighborhood(v.neighborhood)} · ${safeCuisine(v)}`,
            statFormatter(v),
            idx++
          )
        )
      });
    }
    return groups;
  }

  // Group into 2–3 crisp walk-time or balanced brackets
  const sorted = [...capped].sort(
    (a, b) => a.walk_min - b.walk_min || b.citations - a.citations
  );
  const chunkSize = sorted.length <= 4 ? sorted.length : Math.ceil(sorted.length / 3);
  const chunks: Venue[][] = [];
  for (let i = 0; i < sorted.length; i += chunkSize) {
    chunks.push(sorted.slice(i, i + chunkSize));
  }
  let idx = 0;
  return chunks.map((chunk, cIdx) => {
    const minW = chunk[0]?.walk_min ?? 0;
    const maxW = chunk[chunk.length - 1]?.walk_min ?? minW;
    const rangeLabel = minW === maxW ? `${minW} MIN` : `${minW}–${maxW} MIN`;
    return {
      id: `walk-group-${cIdx}`,
      eyebrow: cIdx === 0 ? "CLOSEST" : cIdx === chunks.length - 1 ? "WORTH" : "WALK",
      label: cIdx === chunks.length - 1 && chunks.length > 1 && maxW > 18 ? "THE WALK" : rangeLabel,
      rows: chunk.map((v) =>
        buildVenueRow(
          v,
          `${compactNeighborhood(v.neighborhood)} · ${safeCuisine(v)}`,
          statFormatter(v),
          idx++
        )
      )
    };
  });
}

function buildMelbournePresetSheet(
  presetId: Exclude<ViralSheetPresetId, "custom">,
  bundle: CityAtlasBundle
): ViralSheetSpec {
  const dining = bundle.venues.filter(isDiningVenue);

  if (presetId === "deals") {
    return buildDealsSheet(bundle);
  }

  if (presetId === "coffee") {
    const coffee = dining
      .filter(
        (v) =>
          safeCategory(v) === "Coffee & Cafes" ||
          safeCategory(v) === "Brunch & Bakeries" ||
          safeCuisine(v).toLowerCase().includes("coffee")
      )
      .sort((a, b) => b.citations - a.citations || a.walk_min - b.walk_min);
    const groups = groupVenuesDynamically(
      coffee,
      "walk",
      (v) => `${v.walk_min}m · ${v.citations}× cited`
    );
    return {
      id: "coffee",
      city: "melbourne",
      titlePrefix: "Every ",
      titleAccent: "Coffee",
      titleSuffix: " Run",
      titleLine2: "in Melbourne CBD",
      motif: "coffee",
      groups,
      footerCta: `All ${coffee.length} cafes + open now →`,
      totalMatchingCount: coffee.length,
      rowCount: groups.reduce((acc, g) => acc + g.rows.length, 0),
      lastSyncedLabel: bundle.lastSyncedLabel,
      threadCount: bundle.threadCount,
      slug: "melbourne-every-coffee-run"
    };
  }

  if (presetId === "late-night") {
    const late = dining
      .filter(
        (v) =>
          getLatestCloseHour(v) >= 22 ||
          v.category === "Pubs & Wine Bars" ||
          v.category === "Steak & Bistro" ||
          v.category === "Desserts & Pastries"
      )
      .sort(
        (a, b) =>
          getLatestCloseHour(b) - getLatestCloseHour(a) ||
          b.citations - a.citations ||
          a.walk_min - b.walk_min
      );
    const groups = groupVenuesDynamically(late, "walk", (v) => {
      const h = getLatestCloseHour(v);
      return h >= 22 ? `${v.walk_min}m · ${formatCloseHourCompact(h)}` : `${v.walk_min}m · ${v.citations}× cited`;
    });
    return {
      id: "late-night",
      city: "melbourne",
      titlePrefix: "Every ",
      titleAccent: "Late-Night",
      titleSuffix: " Spot",
      titleLine2: "in Melbourne",
      motif: "late-night",
      groups,
      footerCta: "Live open-now radar →",
      totalMatchingCount: late.length,
      rowCount: groups.reduce((acc, g) => acc + g.rows.length, 0),
      lastSyncedLabel: bundle.lastSyncedLabel,
      threadCount: bundle.threadCount,
      slug: "melbourne-every-late-night-spot"
    };
  }

  const topCited = [...dining].sort(
    (a, b) => b.citations - a.citations || a.walk_min - b.walk_min
  );
  const groups = groupVenuesDynamically(
    topCited,
    "category",
    (v) => `${v.citations}× cited · ${v.walk_min}m`
  );
  return {
    id: "most-cited",
    city: "melbourne",
    titlePrefix: "Every ",
    titleAccent: "Most-Cited",
    titleSuffix: " Spot",
    titleLine2: "in Melbourne",
    motif: "dining",
    groups,
    footerCta: `All ${dining.length} spots + live tables →`,
    totalMatchingCount: dining.length,
    rowCount: groups.reduce((acc, g) => acc + g.rows.length, 0),
    lastSyncedLabel: bundle.lastSyncedLabel,
    threadCount: bundle.threadCount,
    slug: "melbourne-every-most-cited-spot"
  };
}

export function buildCustomViralSheet(
  bundle: CityAtlasBundle,
  filters: CustomSheetFilters = {}
): ViralSheetSpec {
  const dining = bundle.venues.filter(isDiningVenue);
  const catFilter = sanitizeSheetText(filters.category, 40).toLowerCase();
  const areaFilter = sanitizeSheetText(filters.neighborhood, 40).toLowerCase();
  const maxWalk =
    typeof filters.maxWalkMin === "number" &&
    Number.isFinite(filters.maxWalkMin) &&
    filters.maxWalkMin > 0
      ? Math.min(90, Math.max(2, Math.round(filters.maxWalkMin)))
      : null;

  let filtered = dining.filter((v) => {
    if (catFilter && catFilter !== "all") {
      const catLow = safeCategory(v).toLowerCase();
      const cuiLow = safeCuisine(v).toLowerCase();
      if (catLow !== catFilter && cuiLow !== catFilter && !catLow.includes(catFilter)) {
        return false;
      }
    }
    if (areaFilter && areaFilter !== "all") {
      if (!(v.neighborhood || "").toLowerCase().includes(areaFilter)) return false;
    }
    if (maxWalk !== null && v.walk_min > maxWalk) return false;
    if (filters.dealsOnly && !v.deal) return false;
    if (
      filters.lateOnly &&
      getLatestCloseHour(v) < 22 &&
      v.category !== "Pubs & Wine Bars"
    ) {
      return false;
    }
    return true;
  });

  filtered.sort((a, b) => b.citations - a.citations || a.walk_min - b.walk_min);

  const explicitIds = Array.isArray(filters.venueIds)
    ? filters.venueIds.map((id) => sanitizeSheetText(id, 64)).filter(Boolean)
    : [];

  let chosen = filtered;
  if (explicitIds.length > 0) {
    const byId = new Map(dining.map((v) => [v.id, v]));
    const picked = explicitIds
      .map((id) => byId.get(id))
      .filter((v): v is Venue => Boolean(v));
    if (picked.length > 0) chosen = picked;
  }

  const capped = chosen.slice(0, 12);
  const motif: ViralSheetMotif = filters.motif
    ? filters.motif
    : filters.dealsOnly
      ? "deals"
      : filters.lateOnly
        ? "late-night"
        : catFilter.includes("coffee")
          ? "coffee"
          : "dining";

  const groups = groupVenuesDynamically(
    capped,
    catFilter && catFilter !== "all" ? "walk" : "category",
    (v) =>
      filters.dealsOnly && v.deal
        ? formatDealRightStat(v)
        : filters.lateOnly && getLatestCloseHour(v) >= 22
          ? `${v.walk_min}m · ${formatCloseHourCompact(getLatestCloseHour(v))}`
          : `${v.citations}× cited · ${v.walk_min}m`
  );

  const cityLabel = bundle.city === "melbourne" ? "Melbourne" : "NeurIPS Sydney";
  const catAccent = (() => {
    if (!catFilter || catFilter === "all") return "Curated";
    if (catFilter.includes("coffee")) return "Coffee";
    if (catFilter.includes("asian")) return "Chinatown";
    if (catFilter.includes("steak")) return "Steak & Bistro";
    if (catFilter.includes("pub") || catFilter.includes("bar")) return "Bar";
    if (catFilter.includes("brunch") || catFilter.includes("baker")) return "Brunch";
    if (catFilter.includes("dessert")) return "Dessert";
    if (catFilter.includes("casual") || catFilter.includes("seafood")) return "Casual";
    return sanitizeSheetText(filters.category, 20);
  })();
  const defaultAccent = filters.dealsOnly
    ? "50% Off"
    : filters.lateOnly
      ? "Late-Night"
      : catAccent;

  const titlePrefix = sanitizeSheetText(filters.titlePrefix, 24) || "Every ";
  const titleAccent = sanitizeSheetText(filters.titleAccent, 24) || defaultAccent;
  const titleSuffix = sanitizeSheetText(filters.titleSuffix, 24) || " Spot";
  const titleLine2 =
    sanitizeSheetText(filters.titleLine2, 34) ||
    (areaFilter && areaFilter !== "all"
      ? `in ${sanitizeSheetText(filters.neighborhood, 24)}`
      : `at ${cityLabel}`);

  return {
    id: "custom",
    city: bundle.city,
    titlePrefix: titlePrefix.endsWith(" ") ? titlePrefix : `${titlePrefix} `,
    titleAccent,
    titleSuffix: titleSuffix.startsWith(" ") ? titleSuffix : ` ${titleSuffix}`,
    titleLine2,
    motif,
    groups,
    footerCta: `All ${filtered.length} matching spots →`,
    totalMatchingCount: filtered.length,
    rowCount: groups.reduce((acc, g) => acc + g.rows.length, 0),
    lastSyncedLabel: bundle.lastSyncedLabel,
    threadCount: bundle.threadCount,
    slug: `custom-${bundle.city}-sheet`
  };
}

export function buildViralSheet(
  presetId: ViralSheetPresetId,
  bundle: CityAtlasBundle,
  customFilters?: CustomSheetFilters
): ViralSheetSpec {
  if (presetId === "custom") {
    return buildCustomViralSheet(bundle, customFilters);
  }
  if (bundle.city === "melbourne") {
    if (presetId === "events") {
      return buildMelbournePresetSheet("most-cited", bundle);
    }
    return buildMelbournePresetSheet(presetId, bundle);
  }
  switch (presetId) {
    case "coffee":
      return buildSydneyCoffeeSheet(bundle);
    case "deals":
      return buildDealsSheet(bundle);
    case "late-night":
      return buildSydneyLateNightSheet(bundle);
    case "events":
      return buildSydneyEventsSheet(bundle);
    case "most-cited":
    default:
      return buildSydneyMostCitedSheet(bundle);
  }
}

export function parseViralPresetParam(
  raw: string | null | undefined
): ViralSheetPresetId {
  const clean = (raw || "").trim().toLowerCase();
  if (
    clean === "most-cited" ||
    clean === "coffee" ||
    clean === "deals" ||
    clean === "late-night" ||
    clean === "events" ||
    clean === "custom"
  ) {
    return clean;
  }
  return "most-cited";
}

export function sanitizeSheetQueryParams(
  params: URLSearchParams | Record<string, string | string[] | undefined>
): {
  preset: ViralSheetPresetId;
  customFilters: CustomSheetFilters;
} {
  const get = (key: string): string | undefined => {
    if (params instanceof URLSearchParams) {
      return params.get(key) ?? undefined;
    }
    const val = params[key];
    return Array.isArray(val) ? val[0] : val;
  };

  const preset = parseViralPresetParam(get("preset"));
  const maxWalkRaw = Number(get("maxWalk"));
  const rawIds = get("ids");
  const motifRaw = get("motif");
  const validMotif: ViralSheetMotif | undefined =
    motifRaw === "dining" ||
    motifRaw === "coffee" ||
    motifRaw === "deals" ||
    motifRaw === "late-night" ||
    motifRaw === "events"
      ? motifRaw
      : undefined;

  return {
    preset,
    customFilters: {
      category: sanitizeSheetText(get("category"), 40) || undefined,
      neighborhood: sanitizeSheetText(get("area"), 40) || undefined,
      maxWalkMin:
        Number.isFinite(maxWalkRaw) && maxWalkRaw > 0
          ? Math.min(90, Math.max(2, Math.round(maxWalkRaw)))
          : null,
      dealsOnly: get("deals") === "1" || get("deals") === "true",
      lateOnly: get("late") === "1" || get("late") === "true",
      venueIds: rawIds
        ? rawIds
            .split(",")
            .map((s) => sanitizeSheetText(s, 64))
            .filter(Boolean)
            .slice(0, 12)
        : undefined,
      titlePrefix: sanitizeSheetText(get("titlePrefix"), 24) || undefined,
      titleAccent: sanitizeSheetText(get("titleAccent"), 24) || undefined,
      titleSuffix: sanitizeSheetText(get("titleSuffix"), 24) || undefined,
      titleLine2: sanitizeSheetText(get("titleLine2"), 34) || undefined,
      motif: validMotif
    }
  };
}

export interface ViralTweetCopy {
  mainPost: string;
  selfReply: string;
  altHook: string;
}

export function buildViralTweetCopy(
  spec: ViralSheetSpec,
  shareUrl: string
): ViralTweetCopy {
  const cleanUrl = shareUrl.trim() || "https://wheresgood.food/sheets";
  switch (spec.id) {
    case "coffee":
      return {
        mainPost: `Here's every serious coffee run at NeurIPS Sydney so far (ranked across ${spec.threadCount} threads + walk mins from ICC):\n\nDrop what we missed in replies 👇`,
        selfReply: `Full live open-now map + walking directions for all ${spec.totalMatchingCount} cafes:\n${cleanUrl}`,
        altHook: `Hot take: if you're drinking conference-hall coffee at NeurIPS when Edition Roasters is a 5-min walk from ICC, you're doing Sydney wrong.`
      };
    case "deals":
      return {
        mainPost: `Here's every 50% off & off-peak dining table near ICC Sydney for NeurIPS so far:\n\n(No conference budget needed — First Table & EatClub verified)`,
        selfReply: `Direct booking links + live walk times from ICC Sydney:\n${cleanUrl}`,
        altHook: `Bookmark this before paying full price in Darling Harbour during NeurIPS — 11 verified 50%-off & EatClub spots walking distance from ICC:`
      };
    case "late-night":
      return {
        mainPost: `Here's every late-night spot open after the NeurIPS Sydney parties so far (til 12am–2am):\n\nWhat's your post-poster go-to?`,
        selfReply: `Live "open right now" filter + exact kitchen closing hours:\n${cleanUrl}`,
        altHook: `Most of Sydney closes early, so we mapped every spot still serving gyoza, roti, steak & froyo til midnight–2am near ICC:`
      };
    case "events":
      return {
        mainPost: `Here's every food, coffee & happy-hour side event at NeurIPS Sydney this week (Mon–Fri) so far:\n\nWhich ones are missing?`,
        selfReply: `All RSVP links + the best late-night spots right next to each venue:\n${cleanUrl}`,
        altHook: `Mon matcha → Tue rooftop sunset + whiskey → Wed harbour cruise → Fri Agent Gala.\n\nEvery NeurIPS Sydney food & drink event on one sheet:`
      };
    case "most-cited":
    default:
      return {
        mainPost: `We parsed ${spec.threadCount} NeurIPS Sydney food threads so you don't end up at a Darling Harbour tourist trap.\n\nHere's every most-cited spot so far:`,
        selfReply: `Interactive map, live open-now hours & 1-click Google My Maps KML export:\n${cleanUrl}`,
        altHook: `Every most-cited coffee, lunch, lab dinner & late-night spot at NeurIPS Sydney — pulled from ${spec.threadCount} local & AI researcher threads:`
      };
  }
}
