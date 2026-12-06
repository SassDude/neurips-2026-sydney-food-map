/**
 * Shared food/venue relevance filter used by live video discovery (/api/venue-media)
 * and offline YouTube Shorts seeding (scripts/seed-top-videos.mjs).
 * Pure utility module with zero `@/` aliases so Node `--experimental-strip-types` can import it directly.
 */

export const OFF_TOPIC_VIDEO_PATTERNS: readonly RegExp[] = [
  /\b(official\s+(music\s+)?video|music\s+video|lyric\s+video|lyrics?|official\s+audio|full\s+album|acoustic\s+version|cover\s+song|live\s+in\s+concert|concert\s+film)\b/i,
  /\b(trailer|teaser\s+trailer|official\s+trailer|full\s+movie|episode\s+\d+|ep\.?\s*\d+|season\s+\d+|recap|ending\s+explained)\b/i,
  /\b(gameplay|walkthrough|playthrough|let'?s\s+play|speedrun|minecraft|fortnite|valorant|roblox|genshin|gta\s*v?|pokemon|call\s+of\s+duty|league\s+of\s+legends)\b/i,
  /\b(podcast|full\s+interview|real\s+estate|property\s+tour|house\s+tour|apartment\s+tour|auction\s+result|for\s+sale|workout\s+routine|skincare\s+routine|makeup\s+tutorial|unboxing|homewares|furniture)\b/i,
  /\b(highlights?\s+vs|match\s+highlights|full\s+match|goals\s+and\s+highlights|cricket|nfl|nba|nrl|afl|ufc|boxing)\b/i
];

export const FOOD_CONTEXT_RE =
  /\b(food|foodie|eat|eats|eating|review|taste\s+test|tasting|restaurant|restaurants|cafe|coffee|espresso|latte|matcha|bakery|croissant|croissants|pastry|pastries|bread|bagel|gelato|ice\s+cream|dessert|desserts|bingsu|brunch|lunch|dinner|supper|breakfast|steak|steakhouse|ramen|noodle|noodles|pho|banh\s+mi|laksa|dumpling|dumplings|dim\s+sum|yum\s+cha|sushi|omakase|izakaya|kbbq|korean\s+bbq|bbq|pasta|pizza|burger|burgers|seafood|oyster|oysters|bar|cocktail|cocktails|wine|pub|speakeasy|bistro|osteria|trattoria|hawker|street\s+food|mukbang|malaysian|thai|japanese|korean|vietnamese|italian|french|greek|chinese|cantonese|indian|mexican|hotcakes|pancakes|tiramisu|sydney|melbourne|australia|haymarket|chinatown|surry\s+hills|darlinghurst|newtown|barangaroo|marrickville|fitzroy|collingwood|carlton|richmond|south\s+yarra|footscray)\b/i;

const GENERIC_VENUE_STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "bar",
  "grill",
  "sydney",
  "melbourne",
  "melb",
  "australia",
  "haymarket",
  "surry",
  "hills",
  "darling",
  "square",
  "cbd",
  "fitzroy",
  "collingwood",
  "carlton",
  "richmond",
  "cremorne",
  "box",
  "hill",
  "maribyrnong",
  "springvale",
  "restaurant",
  "eatery",
  "cafe",
  "coffee",
  "espresso",
  "roasters",
  "roastery",
  "brewers",
  "bakery",
  "bakers",
  "bakehouse",
  "croissanterie",
  "patisserie",
  "gelateria",
  "pizzeria",
  "osteria",
  "trattoria",
  "izakaya",
  "ramen",
  "dessert",
  "desserts",
  "deli",
  "takeaway",
  "seafood",
  "house",
  "shop",
  "kitchen",
  "dining",
  "hotel",
  "tavern",
  "wine",
  "bistro",
  "place",
  "street"
]);

export function normalizeMediaMatchText(raw: string): string {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]s\b/g, "")
    .replace(/['’`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function stripParentheticalVenueName(name: string): string {
  return String(name || "")
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Determine whether a YouTube video/Short title is a genuine food/venue review
 * for the given venue and not an accidental song, gaming, movie, or wrong-city hit.
 */
export function isRelevantVenueVideoTitle(
  videoTitle: string,
  venueName: string,
  neighborhood = "",
  cityName = "Sydney"
): boolean {
  const rawTitle = String(videoTitle || "").trim();
  if (!rawTitle || rawTitle.length < 3) return false;

  for (const pattern of OFF_TOPIC_VIDEO_PATTERNS) {
    if (pattern.test(rawTitle)) return false;
  }

  const normTitle = normalizeMediaMatchText(rawTitle);
  const baseName = stripParentheticalVenueName(venueName);
  const normBase = normalizeMediaMatchText(baseName);
  if (!normTitle || !normBase) return false;

  const normCity = normalizeMediaMatchText(cityName);
  const mentionsSydney = /\bsydney\b/.test(normTitle);
  const mentionsMelbourne = /\bmelbourne\b/.test(normTitle);
  if (normCity === "melbourne" && mentionsSydney && !mentionsMelbourne) {
    return false;
  }
  if (normCity === "sydney" && mentionsMelbourne && !mentionsSydney) {
    return false;
  }

  const baseTokens = normBase.split(" ").filter((t) => t.length >= 2);
  const distinctive = baseTokens.filter(
    (t) => t.length >= 3 && !GENERIC_VENUE_STOP_WORDS.has(t)
  );
  const hoodTokens = normalizeMediaMatchText(neighborhood)
    .split(" ")
    .filter((t) => t.length >= 4 && !GENERIC_VENUE_STOP_WORDS.has(t));

  const hasContext =
    FOOD_CONTEXT_RE.test(normTitle) ||
    (normCity.length >= 3 && normTitle.includes(normCity)) ||
    hoodTokens.some((h) => normTitle.includes(h));

  // Direct phrase or spacing-insensitive compound match (e.g. "Ho Jiak" <-> "Hojiak")
  const compactBase = normBase.replace(/\s+/g, "");
  const compactTitle = normTitle.replace(/\s+/g, "");
  const hasFullPhrase =
    normTitle.includes(normBase) ||
    (compactBase.length >= 6 && compactTitle.includes(compactBase));

  if (hasFullPhrase) {
    if (normBase.length >= 10 && !GENERIC_VENUE_STOP_WORDS.has(normBase)) {
      return true;
    }
    if (hasContext) return true;
  }

  // Single short/ambiguous venue brand word (e.g. "Patricia", "Bakemono", "The Gidley", "Mr Wong")
  if (distinctive.length === 1) {
    const token = distinctive[0];
    const tokenRe = new RegExp(`(?:^|\\s)${escapeRegex(token)}(?:$|\\s)`);
    const compactDistinctive =
      baseTokens.length >= 2 &&
      baseTokens.join("").length >= 6 &&
      compactTitle.includes(baseTokens.join(""));
    return (tokenRe.test(normTitle) || compactDistinctive) && hasContext;
  }

  if (distinctive.length >= 2) {
    const allTokensMatch = distinctive.every((t) => normTitle.includes(t));
    if (allTokensMatch) return true;
    // Allow minor spelling variations / first+last brand match when strong food+city context is present
    const matchedCount = distinctive.filter((t) => normTitle.includes(t)).length;
    if (matchedCount >= Math.max(2, distinctive.length - 1) && hasContext) {
      return true;
    }
  }

  return false;
}
