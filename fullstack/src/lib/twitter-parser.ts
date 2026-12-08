import { CUISINE_ALIASES, normalizeDietaryTag, VALID_PRICE_TIERS } from "./agent-query";
import type { CitySlug } from "./cities";
import type { XMentionInput, XMentionParentTweet } from "./x-api";

export type ParsedMentionIntent =
  | { type: "help"; isWriteAction: false; commandMode: "cli" | "nl" }
  | { type: "meta"; isWriteAction: false; commandMode: "cli" | "nl" }
  | {
      type: "open" | "search";
      isWriteAction: false;
      commandMode: "cli";
      flags: Record<string, string>;
      queryText?: string;
      city?: CitySlug;
    }
  | {
      type: "pick";
      isWriteAction: false;
      commandMode: "cli";
      flags: Record<string, string>;
      queryText?: string;
      city?: CitySlug;
    }
  | {
      type: "venue";
      isWriteAction: false;
      commandMode: "cli";
      target: string;
      city?: CitySlug;
    }
  | {
      type: "slots";
      isWriteAction: false;
      commandMode: "cli" | "nl";
      venueTarget?: string;
      flags: Record<string, string>;
      city?: CitySlug;
    }
  | {
      type: "lists";
      isWriteAction: false;
      commandMode: "cli" | "nl";
      flags: Record<string, string>;
      queryText?: string;
      city?: CitySlug;
    }
  | {
      type: "list";
      isWriteAction: false;
      commandMode: "cli";
      target: string;
    }
  | {
      type: "itinerary";
      isWriteAction: false;
      commandMode: "cli";
      flags: Record<string, string>;
      list?: string;
      venues?: string[];
      city?: CitySlug;
    }
  | {
      type: "meetups";
      isWriteAction: false;
      commandMode: "cli" | "nl";
      flags: Record<string, string>;
      queryText?: string;
      city?: CitySlug;
    }
  | {
      type: "drops";
      isWriteAction: false;
      commandMode: "cli" | "nl";
      flags: Record<string, string>;
      city?: CitySlug;
    }
  | {
      type: "requests";
      isWriteAction: false;
      commandMode: "cli" | "nl";
      flags: Record<string, string>;
      city?: string;
    }
  | {
      type: "group_join";
      isWriteAction: false;
      commandMode: "cli" | "nl";
      target?: string;
      city?: CitySlug;
    }
  | {
      type: "group_create";
      isWriteAction: true;
      commandMode: "cli" | "nl";
      title?: string;
      venueQuery?: string;
      area?: string;
      city?: CitySlug;
      timeText?: string;
      seats?: number;
      bookingMode?: "standard" | "host_first_table" | "host_eatclub";
      note?: string;
    }
  | {
      type: "create_drop";
      isWriteAction: true;
      commandMode: "cli" | "nl";
      area?: string;
      city?: CitySlug;
      cuisines: string[];
      windowText?: string;
      groupSize?: number;
      budgetTier?: "$" | "$$" | "$$$";
      dietary?: string;
      firstTableOptIn?: boolean;
      vibeNote?: string;
      researchTrack?: string;
      lookingFor?: string;
    }
  | {
      type: "add_place";
      isWriteAction: true;
      commandMode: "cli" | "nl";
      name?: string;
      hasExplicitName?: boolean;
      area?: string;
      city?: string;
      cuisine?: string;
      address?: string;
      price?: string;
      note?: string;
      referenceUrls: string[];
      referencedReplyMode: boolean;
    }
  | {
      type: "app_feedback";
      isWriteAction: true;
      commandMode: "cli" | "nl";
      category: "bug" | "feature" | "ux" | "wrong_info";
      title: string;
      details: string;
      city?: CitySlug;
      referenceUrls: string[];
    }
  | {
      type: "recommend";
      isWriteAction: false;
      commandMode: "nl";
      rawCleanText: string;
      q?: string;
      cuisine?: string;
      mood?: "open_close" | "coffee" | "lunch" | "dinner" | "deal" | "bars";
      dietary?: string[];
      price?: Array<"$" | "$$" | "$$$" | "$$$$">;
      maxPrice?: "$" | "$$" | "$$$" | "$$$$";
      deals?: boolean;
      bookable?: boolean;
      inAppBookable?: boolean;
      hot?: boolean;
      openNow?: boolean;
      groupSize?: number;
      maxWalkMin?: number;
      city?: CitySlug;
      sort?: "bench" | "distance" | "rating" | "citations";
    }
  | {
      type: "cli_error";
      isWriteAction: false;
      commandMode: "cli";
      error: string;
      command?: string;
    }
  | {
      type: "ignore";
      isWriteAction: false;
      commandMode: "nl";
      reason: "passive_mention" | "inherited_thread_mention";
    };

const CLI_VERBS = new Set([
  "open",
  "search",
  "pick",
  "venue",
  "slots",
  "lists",
  "list",
  "itinerary",
  "meetups",
  "meetup",
  "group",
  "table",
  "host",
  "drop",
  "drops",
  "table-drop",
  "tabledrop",
  "add",
  "request",
  "requests",
  "suggest",
  "feedback",
  "bug",
  "feature",
  "idea",
  "meta",
  "help"
]);

const BOOL_CLI_FLAGS = new Set([
  "--open-now",
  "--deals",
  "--hot",
  "--bookable",
  "--in-app-bookable",
  "--include-closed",
  "--include-non-dining",
  "--tonight",
  "--official",
  "--open-seats",
  "--include-past",
  "--collaborative",
  "--collab",
  "--first-table",
  "--firsttable",
  "--help",
  "-h"
]);

const VALUE_CLI_FLAGS = new Set([
  "--city",
  "--cuisine",
  "--cuisines",
  "--area",
  "--near",
  "--lat",
  "--lng",
  "--max-walk",
  "--max-km",
  "--dietary",
  "--price",
  "--max-price",
  "--creator",
  "--min-score",
  "--min-rating",
  "--min-citations",
  "--tier",
  "--grade",
  "--mood",
  "--sort",
  "--limit",
  "--offset",
  "--group",
  "--count",
  "--date",
  "--time",
  "--guests",
  "--booking-mode",
  "--mode",
  "--list",
  "--venues",
  "--days",
  "--max-stops",
  "--start",
  "--venue",
  "--title",
  "--seats",
  "--note",
  "--window",
  "--budget",
  "--vibe",
  "--track",
  "--looking-for",
  "--address",
  "--url",
  "--status",
  "--name",
  "--category"
]);

function decodeTweetEntities(raw: string): string {
  return raw
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function stripBotMentionText(
  rawText: string,
  botHandle = "wheresgoodfood"
): string {
  let clean = decodeTweetEntities(String(rawText ?? ""));
  const cleanHandle = botHandle.trim().replace(/^@+/, "") || "wheresgoodfood";

  // Remove X t.co shortlinks from command parsing
  clean = clean.replace(/https?:\/\/t\.co\/[A-Za-z0-9]+/gi, " ");

  // Remove leading @mentions (reply-chain auto-prefixes)
  clean = clean.replace(/^(?:\s*@[A-Za-z0-9_]{1,15}\b)+/i, " ");

  // Remove any remaining @botHandle mentions
  const botRe = new RegExp(`@${escapeRegExp(cleanHandle)}\\b`, "gi");
  clean = clean.replace(botRe, " ");

  clean = clean.replace(/\s+/g, " ").trim();

  // Optional `npx wheresgood` / `wheresgood` / `wg` / `/` prefix
  clean = clean
    .replace(/^(?:npx\s+)?(?:wheresgood(?:\.food)?|wg)\b\s*/i, "")
    .replace(/^\/(?=[a-z])/i, "")
    .trim();

  return clean;
}

export function tokenizeCliArgs(input: string): string[] {
  const tokens: string[] = [];
  let current = "";
  let inQuote: string | null = null;
  let hasToken = false;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    if (inQuote) {
      const closingMatch =
        (inQuote === '"' && (ch === '"' || ch === "”")) ||
        (inQuote === "'" && (ch === "'" || ch === "’")) ||
        (inQuote === "“" && (ch === "”" || ch === '"')) ||
        (inQuote === "‘" && (ch === "’" || ch === "'"));
      if (ch === "\\" && i + 1 < input.length) {
        current += input[i + 1];
        i += 1;
        continue;
      }
      if (closingMatch) {
        inQuote = null;
        continue;
      }
      current += ch;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === "“" || ch === "‘") {
      inQuote = ch;
      hasToken = true;
      continue;
    }

    if (/\s/.test(ch)) {
      if (hasToken || current.length > 0) {
        tokens.push(current);
        current = "";
        hasToken = false;
      }
      continue;
    }

    current += ch;
    hasToken = true;
  }

  if (hasToken || current.length > 0) {
    tokens.push(current);
  }
  return tokens;
}

function isFlagToken(tok: string): boolean {
  return tok.startsWith("-") && !/^-\d+(?:\.\d+)?$/.test(tok);
}

function parseCliTokens(tokens: string[]): {
  ok: true;
  flags: Record<string, string>;
  positionals: string[];
  help: boolean;
} | {
  ok: false;
  error: string;
} {
  const flags: Record<string, string> = {};
  const positionals: string[] = [];
  let help = false;

  for (let i = 0; i < tokens.length; i += 1) {
    const raw = tokens[i];
    if (raw === "--") {
      positionals.push(...tokens.slice(i + 1));
      break;
    }
    if (!isFlagToken(raw)) {
      positionals.push(raw);
      continue;
    }

    const eqIdx = raw.indexOf("=");
    const flagName = (eqIdx >= 0 ? raw.slice(0, eqIdx) : raw).toLowerCase();
    const inlineVal = eqIdx >= 0 ? raw.slice(eqIdx + 1) : undefined;

    if (flagName === "--help" || flagName === "-h") {
      help = true;
      continue;
    }
    if (flagName === "--json" || flagName === "--text" || flagName === "--pretty") {
      continue;
    }

    if (BOOL_CLI_FLAGS.has(flagName)) {
      flags[flagName] = inlineVal ? inlineVal.toLowerCase() : "true";
      continue;
    }

    if (VALUE_CLI_FLAGS.has(flagName)) {
      let val = inlineVal;
      if (val === undefined) {
        if (i + 1 >= tokens.length || isFlagToken(tokens[i + 1])) {
          return { ok: false, error: `Missing value for ${flagName}.` };
        }
        val = tokens[++i];
      }
      flags[flagName] = val;
      continue;
    }

    return { ok: false, error: `Unknown flag ${flagName}.` };
  }

  return { ok: true, flags, positionals, help };
}

function parseCityFlag(raw?: string): CitySlug | undefined {
  if (!raw) return undefined;
  const low = raw.trim().toLowerCase();
  if (low === "melbourne" || low === "melb") return "melbourne";
  if (low === "sydney" || low === "syd") return "sydney";
  return undefined;
}

function normalizePriceTier(raw?: string): "$" | "$$" | "$$$" | undefined {
  if (!raw) return undefined;
  const clean = raw.trim();
  if (clean === "$" || clean === "$$" || clean === "$$$") return clean;
  if (clean === "$$$$") return "$$$";
  return undefined;
}

function normalizeGroupMode(
  raw?: string
): "standard" | "host_first_table" | "host_eatclub" {
  const low = (raw ?? "").trim().toLowerCase();
  if (low.includes("first") || low.includes("50")) return "host_first_table";
  if (low.includes("eatclub") || low.includes("eat_club")) return "host_eatclub";
  return "standard";
}

function mapVenueCliFlags(flags: Record<string, string>): Record<string, string> {
  const mapped: Record<string, string> = {};
  const mapPairs: Array<[string, string]> = [
    ["--city", "city"],
    ["--cuisine", "cuisine"],
    ["--area", "area"],
    ["--near", "near"],
    ["--lat", "lat"],
    ["--lng", "lng"],
    ["--max-walk", "maxWalkMin"],
    ["--max-km", "maxDistanceKm"],
    ["--dietary", "dietary"],
    ["--price", "price"],
    ["--max-price", "maxPrice"],
    ["--creator", "creator"],
    ["--min-score", "minScore"],
    ["--min-rating", "minRating"],
    ["--min-citations", "minCitations"],
    ["--tier", "tier"],
    ["--grade", "grade"],
    ["--mood", "mood"],
    ["--sort", "sort"],
    ["--limit", "limit"],
    ["--offset", "offset"],
    ["--group", "groupSize"],
    ["--count", "count"],
    ["--open-now", "openNow"],
    ["--deals", "deals"],
    ["--hot", "hot"],
    ["--bookable", "bookable"],
    ["--in-app-bookable", "inAppBookable"],
    ["--include-closed", "includeClosed"],
    ["--include-non-dining", "includeNonDining"]
  ];
  for (const [flag, key] of mapPairs) {
    if (flags[flag] !== undefined) mapped[key] = flags[flag];
  }
  return mapped;
}

function collectReferenceUrls(mention: XMentionInput): string[] {
  const rawList: string[] = [
    ...(mention.urls ?? []),
    ...(mention.parentTweet?.urls ?? []),
    ...(mention.quotedTweet?.urls ?? [])
  ];
  const nonX: string[] = [];
  const xFallbacks: string[] = [];
  const seen = new Set<string>();
  for (const raw of rawList) {
    try {
      const parsed = new URL(raw);
      if (parsed.protocol !== "https:") continue;
      const host = parsed.hostname.toLowerCase();
      if (host === "t.co") continue;
      const str = parsed.toString();
      if (seen.has(str)) continue;
      seen.add(str);
      if (
        host === "x.com" ||
        host === "www.x.com" ||
        host === "twitter.com" ||
        host === "www.twitter.com"
      ) {
        xFallbacks.push(str);
      } else {
        nonX.push(str);
      }
    } catch {
      // ignore
    }
  }
  return (nonX.length > 0 ? nonX : xFallbacks).slice(0, 3);
}

function extractCuisinesFromText(text: string): string[] {
  const found: string[] = [];
  const seen = new Set<string>();
  const sortedAliases = Object.entries(CUISINE_ALIASES).sort(
    (a, b) => b[0].length - a[0].length
  );
  for (const [alias, canonical] of sortedAliases) {
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(alias)}(?![a-z0-9])`, "i");
    if (re.test(text) && !seen.has(canonical)) {
      seen.add(canonical);
      found.push(canonical);
    }
  }
  return found;
}

function extractDietaryFromText(text: string): string[] {
  const tags: string[] = [];
  const checks: Array<[RegExp, string]> = [
    [/\b(vegetarian|veggie|veg|vegan)\b/i, "vegetarian"],
    [/\b(gluten[- ]free|gf|celiac|coeliac)\b/i, "gluten_free"],
    [/\b(halal(?:[- ]friendly)?)\b/i, "halal_friendly"],
    [/\b(groups?(?:\s*6\+)?|big group|large group)\b/i, "groups_6_plus"],
    [/\b(walk[- ]?in|no[- ]?booking)\b/i, "walk_in"]
  ];
  for (const [re, canonical] of checks) {
    if (re.test(text) && !tags.includes(canonical)) {
      tags.push(normalizeDietaryTag(canonical));
    }
  }
  return tags;
}

function extractPriceFromText(text: string): {
  price?: Array<"$" | "$$" | "$$$" | "$$$$">;
  maxPrice?: "$" | "$$" | "$$$" | "$$$$";
} {
  const dollarMatch = text.match(/(?:^|\s)(\${1,4})(?:\s|$|,|\.)/);
  if (dollarMatch) {
    const tier = dollarMatch[1] as "$" | "$$" | "$$$" | "$$$$";
    if ((VALID_PRICE_TIERS as readonly string[]).includes(tier)) {
      return { price: [tier] };
    }
  }
  if (/\b(cheap|budget|affordable|under \$25|under \$20)\b/i.test(text)) {
    return { maxPrice: "$$" };
  }
  if (/\b(upscale|splurge|fine dining|fancy)\b/i.test(text)) {
    return { price: ["$$$", "$$$$"] };
  }
  return {};
}

function extractTimePhraseFromText(text: string): string | undefined {
  const isoMatch = text.match(/\b(\d{4}-\d{2}-\d{2}(?:[ T]\d{1,2}:\d{2})?)\b/);
  if (isoMatch) return isoMatch[1];

  const dayTimeMatch = text.match(
    /\b(tonight|today|tomorrow|mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?)(?:\s+(?:at\s+)?(\d{1,2}(?::\d{2})?\s*(?:am|pm)?))?/i
  );
  if (dayTimeMatch) {
    return dayTimeMatch[2]
      ? `${dayTimeMatch[1]} ${dayTimeMatch[2]}`
      : dayTimeMatch[1];
  }

  const timeOnly = text.match(/\b(?:at\s+)?(\d{1,2}(?::\d{2})?\s*(?:am|pm))\b/i);
  if (timeOnly) return timeOnly[1];
  return undefined;
}

function extractAreaPhraseFromNl(text: string): {
  area?: string;
  city?: string;
} {
  const m = text.match(
    /\b(?:in|at|near|around)\s+([A-Za-z0-9'’.\-\s]{2,40}?)(?=\s+(?:for|tonight|today|tomorrow|this|with|on|at|by|under|\$|\d{1,2}(?::\d{2})?\s*(?:am|pm))\b|[,.;!?]|$)/i
  );
  const raw = m?.[1]?.trim();
  if (!raw) return {};
  const low = raw.toLowerCase();
  if (
    /\b(melbourne|melb|fitzroy|collingwood|carlton|richmond|south yarra|prahran|footscray|st kilda|flinders)\b/i.test(
      low
    )
  ) {
    return { area: raw, city: "melbourne" };
  }
  if (/\btokyo\b/i.test(low)) return { area: raw, city: "tokyo" };
  if (/\b(san francisco|sf)\b/i.test(low)) return { area: raw, city: "sf" };
  if (/\blondon\b/i.test(low)) return { area: raw, city: "london" };
  if (/\b(new york|nyc)\b/i.test(low)) return { area: raw, city: "nyc" };
  return { area: raw };
}

function extractPlaceCandidateFromTweet(rawText: string): {
  name?: string;
  area?: string;
  city?: string;
  cuisine?: string;
} {
  let clean = rawText
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(/@[A-Za-z0-9_]{1,15}/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Strip common opener verbs and parent-tweet commentary prefixes
  clean = clean
    .replace(
      /^(?:please\s+|pls\s+|can you\s+|could you\s+)?(?:add|request|suggest|nominate|submit|put|list)\s+(?:this\s+(?:place|spot|restaurant|cafe|bar)\s*)?/i,
      ""
    )
    .replace(
      /^(?:just\s+)?(?:check out|tried|visited|loved|went to|found|go to|obsessed with)\s+/i,
      ""
    )
    .replace(/\b(?:to|on)\s+(?:the\s+)?(?:map|atlas|list|wheresgood(?:\.food)?)\b/gi, " ")
    .trim();

  const areaInfo = extractAreaPhraseFromNl(clean);
  const cuisines = extractCuisinesFromText(clean);

  // Extract place name before "in <area>", "for <cuisine>", "because", "-"
  let namePart: string | undefined = clean
    .split(/\s+(?:in|at|near|around|for|because|with|—|-)\s+/i)[0]
    ?.replace(/^["'“‘]+|["'”’.,!?]+$/g, "")
    .trim();

  if (
    !namePart ||
    /^(?:this|this place|this spot|it|here|that place)$/i.test(namePart)
  ) {
    namePart = undefined;
  }

  return {
    ...(namePart && namePart.length >= 2 && namePart.length <= 90
      ? { name: namePart }
      : {}),
    ...(areaInfo.area ? { area: areaInfo.area } : {}),
    ...(areaInfo.city ? { city: areaInfo.city } : {}),
    ...(cuisines[0] ? { cuisine: cuisines[0] } : {})
  };
}

const APP_FEEDBACK_EXPLICIT_RE =
  /\b(?:feature\s+request|app\s+feedback|bug\s+report|found\s+a\s+bug|change\s+request|roadmap\s+idea|open\s+a\s+pr|make\s+a\s+pr|submit\s+a\s+pr)\b/i;

const WRONG_INFO_RE =
  /\b(?:wrong\s+(?:hours|address|price|info|link|location)|hours\s+are\s+wrong|permanently\s+closed|outdated\s+(?:hours|info|link))\b/i;

const BUG_SIGNAL_RE =
  /\b(?:bug|glitch|broken|not\s+working|doesn'?t\s+work|does\s+not\s+work|won'?t\s+(?:open|load|scroll|click)|overlapping|cut\s+off|stuck)\b/i;

const UX_SIGNAL_RE =
  /\b(?:ux|ui|design|layout|spacing|font|contrast|hard\s+to\s+find|confusing|scroll(?:ing)?|polish|mobile\s+view)\b/i;

const APP_TARGET_RE =
  /\b(?:app|site|website|webapp|ui|ux|interface|button|buttons|modal|drawer|sheet|filter(?!\s+coffee)|filters|toggle|tab|tabs|sidebar|header|footer|search\s+bar|dark\s+mode|light\s+mode|theme|sort|sorting|export|import|calendar|login|sign\s*in|signup|scroll|scrolling|loading|layout|font|map\s+(?:pins?|markers?|zoom|view|filters?|style|clustering)|carousel|spin\s+wheel|notifications?|push\s+alerts?|bookmarks?|profile|share\s+link|mobile\s+view|ios|safari|android|feature|page|homepage|apple\s+maps|google\s+maps\s+export|saved\s+spots?)\b/i;

const APP_CHANGE_VERB_RE =
  /\b(?:add|change|update|fix|improve|redesign|remove|tweak|build|support|enable|allow|export|make\s+(?:it|the)|would\s+love|wish\s+(?:you|it|there)|should\s+(?:have|add|show|let)|needs?\s+(?:a|an|to)|want\s+(?:to\s+be\s+able|you\s+to|done|changes?|a|an)|could\s+you|can\s+(?:you|we))\b/i;

function normalizeAppFeedbackCategory(
  raw: string | undefined
): "bug" | "feature" | "ux" | "wrong_info" | undefined {
  const s = (raw ?? "").trim().toLowerCase();
  if (s === "bug" || s === "feature" || s === "ux" || s === "wrong_info") {
    return s;
  }
  return undefined;
}

function inferAppFeedbackCategory(
  text: string
): "bug" | "feature" | "ux" | "wrong_info" {
  if (WRONG_INFO_RE.test(text)) return "wrong_info";
  if (BUG_SIGNAL_RE.test(text) || /\bfix\b/i.test(text)) return "bug";
  if (UX_SIGNAL_RE.test(text)) return "ux";
  return "feature";
}

function buildAppFeedbackTitle(rawText: string): string {
  const stripped = rawText
    .replace(/https?:\/\/\S+/gi, " ")
    .replace(
      /^(?:feature\s+request|bug\s+report|app\s+feedback|change\s+request|bug|feature|ux|idea)\s*[:\-–]\s*/i,
      ""
    )
    .replace(
      /^(?:please\s+|pls\s+|can\s+(?:you|we)\s+|could\s+(?:you|we)\s+|would\s+love\s+(?:to\s+see|to\s+have)?\s*)/i,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
  const firstSentence = stripped.split(/(?<=[.!?])\s+|\n/)[0]?.trim() || stripped;
  const trimmed = firstSentence.replace(/[.!?]+$/, "").trim();
  const base = trimmed.length >= 4 ? trimmed : rawText.trim();
  const cap = base.slice(0, 110).trim();
  if (cap.length < 4) return "App change request from X";
  return cap.charAt(0).toUpperCase() + cap.slice(1);
}

function buildAppFeedbackDetails(
  cleanText: string,
  mention: XMentionInput,
  extraNote?: string
): string {
  const parts = [cleanText.trim(), extraNote?.trim()];
  const parentText =
    mention.parentTweet?.text?.trim() || mention.quotedTweet?.text?.trim();
  if (parentText) {
    parts.push(`Context: ${parentText}`);
  }
  const combined = parts.filter(Boolean).join("\n\n").trim();
  if (combined.length >= 10) return combined.slice(0, 1800);
  return `${combined || "App change request"} (submitted via @wheresgoodfood on X)`.slice(
    0,
    1800
  );
}

function isAppFeedbackNaturalLanguage(cleanText: string): boolean {
  if (
    APP_FEEDBACK_EXPLICIT_RE.test(cleanText) ||
    WRONG_INFO_RE.test(cleanText) ||
    BUG_SIGNAL_RE.test(cleanText)
  ) {
    return true;
  }
  return APP_TARGET_RE.test(cleanText) && APP_CHANGE_VERB_RE.test(cleanText);
}

const PASSIVE_QUESTION_FOOD_RE =
  /\b(?:food|dining|eat|eating|recommend(?:ation)?s?|recs?|where|ramen|coffee|espresso|cafe|dinner|lunch|breakfast|brunch|drinks|bars?|spot|spots|place|places|open|book|table|hungry)\b/i;

export function stripQuotedCommandExamples(text: string): string {
  return String(text ?? "")
    .replace(
      /(?:\b(?:reply|comment|tweet|say|type|try|send|post|use|write|ask|drop|like|or|example|e\.g\.?)\s+)["“'‘][^"”'’]{1,60}["”'’]/gi,
      " "
    )
    .replace(/\s+/g, " ")
    .trim();
}

function isNonBotReferencedTweet(
  ref: XMentionParentTweet | undefined,
  botHandle: string,
  botUserId?: string
): ref is XMentionParentTweet {
  if (!ref) return false;
  const cleanBotHandle = botHandle.trim().replace(/^@+/, "").toLowerCase();
  const refHandle = (ref.authorHandle ?? "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
  if (refHandle && cleanBotHandle && refHandle === cleanBotHandle) {
    return false;
  }
  if (botUserId && ref.authorId && ref.authorId.trim() === botUserId.trim()) {
    return false;
  }
  return true;
}

export function isPassiveBotMention(
  rawText: string,
  botHandle = "wheresgoodfood",
  _hasExternalParentOrQuote = false
): boolean {
  const cleanHandle = botHandle.trim().replace(/^@+/, "") || "wheresgoodfood";
  const escapedHandle = escapeRegExp(cleanHandle);
  const normalized = decodeTweetEntities(String(rawText ?? ""))
    .replace(/https?:\/\/t\.co\/[A-Za-z0-9]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!normalized) return false;
  if (!new RegExp(`@${escapedHandle}\\b`, "i").test(normalized)) {
    return false;
  }

  const leadingDirectRe = new RegExp(
    `^(?:(?:hey|hi|yo|pls|please)\\s+)?(?:@[A-Za-z0-9_]{1,15}\\s+)*@${escapedHandle}\\b`,
    "i"
  );
  if (leadingDirectRe.test(normalized)) {
    return false;
  }

  const nonExampleText = stripQuotedCommandExamples(normalized);

  const passiveVerbBeforeRe = new RegExp(
    `\\b(?:follow|following|go\\s+follow|check\\s+out|checkout|shoutout(?:\\s+to)?|shout\\s+out(?:\\s+to)?|h\\/t|hat\\s+tip|via|powered\\s+by|built(?:\\s+by)?|made(?:\\s+by)?|created(?:\\s+by)?|launched|launching|introducing|announcing|bookmark|subscribe(?:\\s+to)?|love|loving|using|(?:you\\s+can(?:\\s+now)?(?:\\s+just)?|can\\s+now(?:\\s+just)?|now\\s+just|just|try|go)\\s+(?:tag|mention|ask|ping|follow|use))\\s+@${escapedHandle}\\b`,
    "i"
  );
  const passiveInstructionRe = new RegExp(
    `\\b(?:follow|tag|mention|ask|ping)\\s+@${escapedHandle}\\s+(?:for|to|on|if|when|with|in|about)\\b`,
    "i"
  );
  const passivePredicateAfterRe = new RegExp(
    `@${escapedHandle}\\s+(?:is\\s+(?:live|awesome|great|amazing|cool|so\\s+good|the\\s+best|super\\s+helpful)|for\\s+(?:drops|recs|food\\s+recs|live))\\b`,
    "i"
  );
  const thirdPersonDemoRe =
    /(?:\b(?:it|this\s+bot|the\s+bot)\s+(?:replies|responds|finds|gives|recommends|picks|queues)\b|\btry\s+it\s+(?:below|here|out)\b)/i;

  const looksPassive =
    passiveVerbBeforeRe.test(normalized) ||
    passiveVerbBeforeRe.test(nonExampleText) ||
    passiveInstructionRe.test(normalized) ||
    passiveInstructionRe.test(nonExampleText) ||
    passivePredicateAfterRe.test(normalized) ||
    passivePredicateAfterRe.test(nonExampleText) ||
    thirdPersonDemoRe.test(nonExampleText);
  if (!looksPassive) {
    return false;
  }

  if (/\?/.test(nonExampleText) && PASSIVE_QUESTION_FOOD_RE.test(nonExampleText)) {
    return false;
  }

  return true;
}

function hasExplicitBotInvocationInBody(rawBody: string): boolean {
  const cleaned = decodeTweetEntities(String(rawBody ?? ""))
    .replace(/https?:\/\/t\.co\/[A-Za-z0-9]+/gi, " ")
    .replace(/^(?:\s*@[A-Za-z0-9_]{1,15}\b)+/i, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return false;

  if (/^(?:npx\s+)?wheresgood(?:\.food)?\b/i.test(cleaned)) {
    return true;
  }

  const slashVerbMatch = cleaned.match(/^\/([a-z-]+)\b/i);
  if (slashVerbMatch && CLI_VERBS.has(slashVerbMatch[1].toLowerCase())) {
    return true;
  }

  const withoutQuotes = stripQuotedCommandExamples(cleaned);
  if (
    /^(?:please\s+|pls\s+|can you\s+|could you\s+)?(?:add|include|put|nominate|submit|request|suggest)\s+(?:this|that|it|them|place|spot|restaurant|cafe|bar|venue)\b/i.test(
      withoutQuotes
    ) ||
    /\b(?:add|put)\s+.{2,60}\s+(?:to|on)\s+(?:the\s+)?(?:map|atlas|list|wheresgood(?:\.food)?)\b/i.test(
      withoutQuotes
    )
  ) {
    return true;
  }

  const bodyTokens = tokenizeCliArgs(cleaned);
  if (
    bodyTokens.length >= 2 &&
    CLI_VERBS.has(bodyTokens[0].toLowerCase()) &&
    bodyTokens.some((tok) => isFlagToken(tok))
  ) {
    return true;
  }

  return false;
}

export function isInheritedThreadBotMention(
  mention: XMentionInput,
  botHandle = "wheresgoodfood",
  botUserId?: string
): boolean {
  const cleanHandle = botHandle.trim().replace(/^@+/, "") || "wheresgoodfood";
  const escapedHandle = escapeRegExp(cleanHandle);
  const cleanBotId = botUserId?.trim();
  const inReplyToId = mention.inReplyToUserId?.trim();

  const isReplyToBot =
    Boolean(cleanBotId && inReplyToId && inReplyToId === cleanBotId) ||
    (Boolean(mention.parentTweet) &&
      !isNonBotReferencedTweet(mention.parentTweet, cleanHandle, cleanBotId));
  if (isReplyToBot) {
    return false;
  }

  const isReplyToOtherUser =
    (Boolean(mention.parentTweet) &&
      isNonBotReferencedTweet(mention.parentTweet, cleanHandle, cleanBotId)) ||
    Boolean(inReplyToId && (!cleanBotId || inReplyToId !== cleanBotId));
  if (!isReplyToOtherUser) {
    return false;
  }

  const rawSourceText = String(mention.text ?? "");
  const rawText = decodeTweetEntities(rawSourceText);
  const botMentionRe = new RegExp(`@${escapedHandle}\\b`, "i");
  const botMentionGlobalRe = new RegExp(`@${escapedHandle}\\b`, "gi");

  const dtr = mention.displayTextRange;
  if (
    Array.isArray(dtr) &&
    dtr.length === 2 &&
    Number.isInteger(dtr[0]) &&
    Number.isInteger(dtr[1]) &&
    dtr[0] >= 0 &&
    dtr[0] <= dtr[1] &&
    dtr[1] <= rawSourceText.length
  ) {
    const visibleText = decodeTweetEntities(rawSourceText.slice(dtr[0], dtr[1]));
    if (botMentionRe.test(visibleText)) {
      return false;
    }
    return !hasExplicitBotInvocationInBody(visibleText);
  }

  const leadingMatch = rawText.match(/^((?:\s*@[A-Za-z0-9_]{1,15}\b)+)/i);
  const leadingPrefix = leadingMatch?.[1] ?? "";
  const bodyAfterPrefix = rawText.slice(leadingPrefix.length);

  if (botMentionRe.test(bodyAfterPrefix)) {
    return false;
  }

  const prefixMatches = leadingPrefix.match(botMentionGlobalRe) ?? [];
  if (prefixMatches.length !== 1) {
    return false;
  }

  const parentMentionsBot = Boolean(
    mention.parentTweet &&
      botMentionRe.test(decodeTweetEntities(mention.parentTweet.text))
  );
  if (!parentMentionsBot) {
    return false;
  }

  return !hasExplicitBotInvocationInBody(bodyAfterPrefix);
}

export function parseTwitterMention(
  mention: XMentionInput,
  opts?: { botHandle?: string; botUserId?: string }
): ParsedMentionIntent {
  const botHandle = opts?.botHandle ?? "wheresgoodfood";
  const externalRef = isNonBotReferencedTweet(
    mention.parentTweet,
    botHandle,
    opts?.botUserId
  )
    ? mention.parentTweet
    : isNonBotReferencedTweet(mention.quotedTweet, botHandle, opts?.botUserId)
      ? mention.quotedTweet
      : undefined;

  if (isInheritedThreadBotMention(mention, botHandle, opts?.botUserId)) {
    return {
      type: "ignore",
      isWriteAction: false,
      commandMode: "nl",
      reason: "inherited_thread_mention"
    };
  }

  if (isPassiveBotMention(mention.text, botHandle, Boolean(externalRef))) {
    return {
      type: "ignore",
      isWriteAction: false,
      commandMode: "nl",
      reason: "passive_mention"
    };
  }

  const cleanText = stripBotMentionText(mention.text, botHandle);
  if (!cleanText || /^(?:help|commands|usage|\?)$/i.test(cleanText)) {
    return { type: "help", isWriteAction: false, commandMode: "cli" };
  }

  const tokens = tokenizeCliArgs(cleanText);
  if (tokens.length === 0) {
    return { type: "help", isWriteAction: false, commandMode: "cli" };
  }

  const firstLower = tokens[0].toLowerCase();
  const hasCliFlag = tokens.some((t) => isFlagToken(t));
  const subVerb = tokens[1]?.toLowerCase() ?? "";

  const isStrictCliVerb =
    hasCliFlag ||
    firstLower === "venue" ||
    firstLower === "list" ||
    firstLower === "itinerary" ||
    firstLower === "meta" ||
    firstLower === "help" ||
    firstLower === "requests" ||
    firstLower === "drops" ||
    firstLower === "lists" ||
    (firstLower === "meetups" && tokens.length <= 2) ||
    (firstLower === "slots" && tokens.length <= 3) ||
    ((firstLower === "group" || firstLower === "table") &&
      ["create", "new", "host", "start", "join", "list"].includes(subVerb)) ||
    firstLower === "table-drop" ||
    firstLower === "tabledrop" ||
    firstLower === "feedback" ||
    firstLower === "bug" ||
    firstLower === "feature" ||
    firstLower === "idea" ||
    (firstLower === "search" && tokens.length <= 3) ||
    (firstLower === "add" &&
      tokens.length >= 2 &&
      !/^(this|please|pls|can|could)$/i.test(tokens[1]) &&
      !/\b(?:in|at|for|near|because|to)\b/i.test(cleanText));

  if (CLI_VERBS.has(firstLower) && isStrictCliVerb) {
    const parsed = parseCliTokens(tokens.slice(1));
    if (!parsed.ok) {
      return {
        type: "cli_error",
        isWriteAction: false,
        commandMode: "cli",
        error: parsed.error,
        command: firstLower
      };
    }
    if (parsed.help) {
      return { type: "help", isWriteAction: false, commandMode: "cli" };
    }

    const { flags, positionals } = parsed;
    const city = parseCityFlag(flags["--city"]);

    if (firstLower === "help") {
      return { type: "help", isWriteAction: false, commandMode: "cli" };
    }
    if (firstLower === "meta") {
      return { type: "meta", isWriteAction: false, commandMode: "cli" };
    }
    if (firstLower === "open" || firstLower === "search") {
      const mapped = mapVenueCliFlags(flags);
      if (firstLower === "open") {
        mapped.openNow = "true";
        if (!mapped.sort && (mapped.near || mapped.lat || mapped.lng)) {
          mapped.sort = "distance";
        }
      }
      return {
        type: firstLower,
        isWriteAction: false,
        commandMode: "cli",
        flags: mapped,
        ...(positionals.length > 0 ? { queryText: positionals.join(" ") } : {}),
        ...(city ? { city } : {})
      };
    }
    if (firstLower === "pick") {
      return {
        type: "pick",
        isWriteAction: false,
        commandMode: "cli",
        flags: mapVenueCliFlags(flags),
        ...(positionals.length > 0 ? { queryText: positionals.join(" ") } : {}),
        ...(city ? { city } : {})
      };
    }
    if (firstLower === "venue") {
      if (positionals.length === 0) {
        return {
          type: "cli_error",
          isWriteAction: false,
          commandMode: "cli",
          error: "Usage: venue <id-or-name>",
          command: "venue"
        };
      }
      return {
        type: "venue",
        isWriteAction: false,
        commandMode: "cli",
        target: positionals.join(" "),
        ...(city ? { city } : {})
      };
    }
    if (firstLower === "slots") {
      const mapped: Record<string, string> = {};
      if (flags["--city"]) mapped.city = flags["--city"];
      if (flags["--date"]) mapped.date = flags["--date"];
      if (flags["--time"]) mapped.time = flags["--time"];
      if (flags["--guests"]) mapped.guests = flags["--guests"];
      if (flags["--limit"]) mapped.limit = flags["--limit"];
      if (flags["--tonight"]) mapped.tonight = flags["--tonight"];
      const target =
        flags["--venue"] ||
        (positionals.length > 0 && mapped.tonight !== "true"
          ? positionals.join(" ")
          : undefined);
      return {
        type: "slots",
        isWriteAction: false,
        commandMode: "cli",
        ...(target ? { venueTarget: target } : {}),
        flags: mapped,
        ...(city ? { city } : {})
      };
    }
    if (firstLower === "lists") {
      const mapped: Record<string, string> = {};
      if (flags["--city"]) mapped.city = flags["--city"];
      if (flags["--sort"]) mapped.sort = flags["--sort"];
      if (flags["--limit"]) mapped.limit = flags["--limit"];
      if (flags["--offset"]) mapped.offset = flags["--offset"];
      if (flags["--collaborative"] || flags["--collab"]) {
        mapped.collaborative = flags["--collaborative"] ?? flags["--collab"];
      }
      return {
        type: "lists",
        isWriteAction: false,
        commandMode: "cli",
        flags: mapped,
        ...(positionals.length > 0 ? { queryText: positionals.join(" ") } : {}),
        ...(city ? { city } : {})
      };
    }
    if (firstLower === "list") {
      if (positionals.length === 0) {
        return {
          type: "cli_error",
          isWriteAction: false,
          commandMode: "cli",
          error: "Usage: list <id-or-title>",
          command: "list"
        };
      }
      return {
        type: "list",
        isWriteAction: false,
        commandMode: "cli",
        target: positionals.join(" ")
      };
    }
    if (firstLower === "itinerary") {
      const mapped: Record<string, string> = {};
      if (flags["--days"]) mapped.days = flags["--days"];
      if (flags["--max-stops"]) mapped.maxStops = flags["--max-stops"];
      if (flags["--start"]) mapped.start = flags["--start"];
      const listVal =
        flags["--list"] ??
        (positionals.length === 1 && !positionals[0].includes(",")
          ? positionals[0]
          : undefined);
      const venuesRaw =
        flags["--venues"] ??
        (!listVal && positionals.length > 0 ? positionals.join(",") : undefined);
      const venuesList = venuesRaw
        ? venuesRaw
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : undefined;
      return {
        type: "itinerary",
        isWriteAction: false,
        commandMode: "cli",
        flags: mapped,
        ...(listVal ? { list: listVal } : {}),
        ...(venuesList && venuesList.length > 0 ? { venues: venuesList } : {}),
        ...(city ? { city } : {})
      };
    }
    if (firstLower === "meetups" || firstLower === "meetup") {
      const mapped: Record<string, string> = {};
      if (flags["--date"]) mapped.date = flags["--date"];
      if (flags["--area"]) mapped.area = flags["--area"];
      if (flags["--booking-mode"]) mapped.bookingMode = flags["--booking-mode"];
      if (flags["--limit"]) mapped.limit = flags["--limit"];
      if (flags["--official"]) mapped.officialOnly = flags["--official"];
      if (flags["--open-seats"]) mapped.hasOpenSeats = flags["--open-seats"];
      if (flags["--include-past"]) mapped.includePast = flags["--include-past"];
      return {
        type: "meetups",
        isWriteAction: false,
        commandMode: "cli",
        flags: mapped,
        ...(positionals.length > 0 ? { queryText: positionals.join(" ") } : {}),
        ...(city ? { city } : {})
      };
    }
    if (firstLower === "drops") {
      const mapped: Record<string, string> = {};
      if (flags["--area"]) mapped.area = flags["--area"];
      if (flags["--window"]) mapped.window = flags["--window"];
      if (flags["--limit"]) mapped.limit = flags["--limit"];
      if (flags["--city"]) mapped.city = flags["--city"];
      return {
        type: "drops",
        isWriteAction: false,
        commandMode: "cli",
        flags: mapped,
        ...(city ? { city } : {})
      };
    }
    if (firstLower === "requests") {
      const mapped: Record<string, string> = {};
      if (flags["--city"]) mapped.city = flags["--city"];
      if (flags["--status"]) mapped.status = flags["--status"];
      if (flags["--limit"]) mapped.limit = flags["--limit"];
      return {
        type: "requests",
        isWriteAction: false,
        commandMode: "cli",
        flags: mapped,
        ...(flags["--city"] ? { city: flags["--city"].toLowerCase() } : {})
      };
    }
    if (firstLower === "group" || firstLower === "table" || firstLower === "host") {
      const action =
        firstLower === "host"
          ? "create"
          : (positionals[0] || "list").toLowerCase();
      if (action === "list") {
        return {
          type: "meetups",
          isWriteAction: false,
          commandMode: "cli",
          flags: {},
          ...(city ? { city } : {})
        };
      }
      if (action === "join") {
        const rest = firstLower === "host" ? positionals : positionals.slice(1);
        return {
          type: "group_join",
          isWriteAction: false,
          commandMode: "cli",
          target: flags["--venue"] || rest.join(" ") || undefined,
          ...(city ? { city } : {})
        };
      }
      const rest =
        firstLower === "host"
          ? positionals
          : ["create", "new", "host", "start"].includes(action)
            ? positionals.slice(1)
            : positionals;
      const seatsRaw = flags["--seats"] ?? flags["--group"];
      const seatsNum = seatsRaw ? Number(seatsRaw) : undefined;
      return {
        type: "group_create",
        isWriteAction: true,
        commandMode: "cli",
        title: flags["--title"] || (rest.length > 0 ? rest.join(" ") : undefined),
        venueQuery: flags["--venue"],
        area: flags["--area"] || flags["--near"],
        ...(city ? { city } : {}),
        timeText:
          flags["--time"] ||
          (flags["--date"] ? `${flags["--date"]} ${flags["--time"] || ""}`.trim() : undefined),
        ...(seatsNum !== undefined && Number.isFinite(seatsNum)
          ? { seats: Math.round(seatsNum) }
          : {}),
        bookingMode: normalizeGroupMode(
          flags["--mode"] || flags["--booking-mode"]
        ),
        note: flags["--note"]
      };
    }
    if (
      firstLower === "drop" ||
      firstLower === "table-drop" ||
      firstLower === "tabledrop"
    ) {
      const rawCuisines =
        flags["--cuisine"] || flags["--cuisines"] || positionals.join(",");
      const cuisines = Array.from(
        new Set(
          (rawCuisines
            ? rawCuisines
                .split(",")
                .map((s) => s.trim())
                .filter(Boolean)
            : []
          ).map((c) => CUISINE_ALIASES[c.toLowerCase()] ?? c)
        )
      );
      const groupRaw = flags["--group"] ?? flags["--seats"];
      const groupNum = groupRaw ? Number(groupRaw) : undefined;
      return {
        type: "create_drop",
        isWriteAction: true,
        commandMode: "cli",
        area: flags["--area"] || flags["--near"],
        ...(city ? { city } : {}),
        cuisines,
        windowText: flags["--window"] || flags["--time"] || flags["--date"],
        ...(groupNum !== undefined && Number.isFinite(groupNum)
          ? { groupSize: Math.round(groupNum) }
          : {}),
        budgetTier: normalizePriceTier(flags["--budget"] || flags["--price"]),
        dietary: flags["--dietary"],
        firstTableOptIn: Boolean(flags["--first-table"] || flags["--firsttable"]),
        vibeNote: flags["--vibe"] || flags["--note"],
        researchTrack: flags["--track"],
        lookingFor: flags["--looking-for"]
      };
    }
    if (
      firstLower === "add" ||
      firstLower === "request" ||
      firstLower === "suggest"
    ) {
      const urls = collectReferenceUrls(mention);
      const nonUrlPositionals: string[] = [];
      for (const tok of positionals) {
        if (/^https?:\/\//i.test(tok)) {
          if (/^https:\/\//i.test(tok) && !/^https:\/\/t\.co\//i.test(tok)) {
            urls.unshift(tok);
          }
        } else {
          nonUrlPositionals.push(tok);
        }
      }
      const nameArg =
        flags["--name"] || nonUrlPositionals.join(" ").trim() || undefined;
      if (flags["--url"] && /^https:\/\//i.test(flags["--url"])) {
        urls.unshift(flags["--url"]);
      }
      return {
        type: "add_place",
        isWriteAction: true,
        commandMode: "cli",
        ...(nameArg ? { name: nameArg } : {}),
        hasExplicitName: Boolean(nameArg),
        area: flags["--area"] || flags["--near"],
        city: flags["--city"]?.toLowerCase(),
        cuisine: flags["--cuisine"],
        address: flags["--address"],
        price: flags["--price"],
        note: flags["--note"],
        referenceUrls: Array.from(new Set(urls)).slice(0, 3),
        referencedReplyMode: !nameArg && Boolean(externalRef)
      };
    }
    if (
      firstLower === "feedback" ||
      firstLower === "bug" ||
      firstLower === "feature" ||
      firstLower === "idea"
    ) {
      const explicitTitle = flags["--title"]?.trim();
      const explicitNote = flags["--note"]?.trim();
      const bodyText = positionals.join(" ").trim();
      const parentText =
        mention.parentTweet?.text?.trim() || mention.quotedTweet?.text?.trim();
      if (!explicitTitle && !bodyText && !explicitNote && !parentText) {
        return {
          type: "cli_error",
          isWriteAction: false,
          commandMode: "cli",
          error:
            'Usage: feedback [--category bug|feature|ux|wrong_info] "Short summary of change"',
          command: firstLower
        };
      }
      const urls = collectReferenceUrls(mention);
      if (flags["--url"] && /^https:\/\//i.test(flags["--url"])) {
        urls.unshift(flags["--url"]);
      }
      const fallbackText =
        bodyText || explicitTitle || explicitNote || parentText || "";
      const explicitCategory = normalizeAppFeedbackCategory(
        flags["--category"]
      );
      const defaultCategory =
        firstLower === "bug"
          ? "bug"
          : firstLower === "feature" || firstLower === "idea"
            ? "feature"
            : inferAppFeedbackCategory(fallbackText);
      const category = explicitCategory ?? defaultCategory;
      const title =
        explicitTitle && explicitTitle.length >= 4
          ? explicitTitle.slice(0, 120)
          : buildAppFeedbackTitle(fallbackText);
      const details = buildAppFeedbackDetails(
        bodyText || explicitTitle || fallbackText,
        mention,
        explicitNote
      );
      return {
        type: "app_feedback",
        isWriteAction: true,
        commandMode: "cli",
        category,
        title,
        details,
        ...(city ? { city } : {}),
        referenceUrls: Array.from(new Set(urls)).slice(0, 3)
      };
    }
  }

  // --- Natural-language mode ---
  const low = cleanText.toLowerCase();

  // 0.5 App feature, bug, UX, or wrong-info feedback -> sanitized PR for team review
  if (isAppFeedbackNaturalLanguage(cleanText)) {
    const areaInfo = extractAreaPhraseFromNl(cleanText);
    const cityFromNl = parseCityFlag(
      areaInfo.city ?? (/\bmelbourne\b/i.test(low) ? "melbourne" : undefined)
    );
    return {
      type: "app_feedback",
      isWriteAction: true,
      commandMode: "nl",
      category: inferAppFeedbackCategory(cleanText),
      title: buildAppFeedbackTitle(cleanText),
      details: buildAppFeedbackDetails(cleanText, mention),
      ...(cityFromNl ? { city: cityFromNl } : {}),
      referenceUrls: collectReferenceUrls(mention)
    };
  }

  // 1. Place addition requests ("add Pina in Potts Point", "suggest ...", "add this place")
  const cleanForNlAdd = stripQuotedCommandExamples(cleanText).toLowerCase();
  const isAddReply =
    Boolean(externalRef) &&
    /\b(?:add|include|put|missing|list)\s+(?:this|that|it|them|place|spot|restaurant|cafe|bar|venue)\b/i.test(
      cleanForNlAdd
    );
  const isAddNl =
    isAddReply ||
    /^(?:please\s+|pls\s+|can you\s+|could you\s+)?(?:add|request|suggest|nominate|submit)\b/i.test(
      cleanForNlAdd
    ) ||
    /\b(?:add|put)\s+.{2,60}\s+(?:to|on)\s+(?:the\s+)?(?:map|atlas|list|wheresgood)\b/i.test(
      cleanForNlAdd
    ) ||
    /\brequest\s+(?:a\s+)?(?:new\s+)?(?:place|spot|restaurant|cafe|bar)\b/i.test(
      cleanForNlAdd
    );

  if (isAddNl) {
    const extracted = extractPlaceCandidateFromTweet(cleanText);
    const parentExtracted =
      !extracted.name && externalRef
        ? extractPlaceCandidateFromTweet(externalRef.text)
        : {};
    const priceInfo = extractPriceFromText(cleanText);
    return {
      type: "add_place",
      isWriteAction: true,
      commandMode: "nl",
      ...(extracted.name || parentExtracted.name
        ? { name: extracted.name ?? parentExtracted.name }
        : {}),
      hasExplicitName: Boolean(extracted.name),
      ...(extracted.area || parentExtracted.area
        ? { area: extracted.area ?? parentExtracted.area }
        : {}),
      ...(extracted.city || parentExtracted.city
        ? { city: extracted.city ?? parentExtracted.city }
        : {}),
      ...(extracted.cuisine || parentExtracted.cuisine
        ? { cuisine: extracted.cuisine ?? parentExtracted.cuisine }
        : {}),
      ...(priceInfo.price?.[0] ? { price: priceInfo.price[0] } : {}),
      referenceUrls: collectReferenceUrls(mention),
      referencedReplyMode: isAddReply
    };
  }

  // 2. Table Drop creation ("set up a table drop", "drop me in", "match me for dinner")
  if (
    /\b(?:set\s*up|create|start|join|make|do)\s+(?:a\s+)?(?:table[- ]?drop|dinner\s+drop|lunch\s+drop|coffee\s+drop)\b/i.test(
      low
    ) ||
    /\b(?:table[- ]?drop|drop me in)\b/i.test(low) ||
    /\bmatch me (?:for|with)\b/i.test(low)
  ) {
    const cuisines = extractCuisinesFromText(cleanText);
    const dietary = extractDietaryFromText(cleanText);
    const areaInfo = extractAreaPhraseFromNl(cleanText);
    const priceInfo = extractPriceFromText(cleanText);
    const sizeMatch = cleanText.match(
      /\b(?:for|group(?:\s+of)?|party(?:\s+of)?)\s+(\d{1,2})\b/i
    );
    const groupSize = sizeMatch ? Number(sizeMatch[1]) : undefined;
    return {
      type: "create_drop",
      isWriteAction: true,
      commandMode: "nl",
      ...(areaInfo.area ? { area: areaInfo.area } : {}),
      ...(parseCityFlag(areaInfo.city) ? { city: parseCityFlag(areaInfo.city) } : {}),
      cuisines,
      windowText: extractTimePhraseFromText(cleanText),
      ...(groupSize && groupSize >= 2 && groupSize <= 12 ? { groupSize } : {}),
      budgetTier: normalizePriceTier(priceInfo.price?.[0] || priceInfo.maxPrice),
      ...(dietary.length > 0 ? { dietary: dietary.join(", ") } : {}),
      firstTableOptIn: /\b(first table|50%)\b/i.test(low),
      vibeNote: cleanText.slice(0, 200)
    };
  }

  // 3. Listing active drops
  if (/\b(?:active|open|list|show|what)\s+(?:table\s+)?drops?\b/i.test(low)) {
    return {
      type: "drops",
      isWriteAction: false,
      commandMode: "nl",
      flags: {}
    };
  }

  // 4. Group table / meetup creation ("set up a group dinner at Bistecca tonight 7pm for 6")
  if (
    /\b(?:set\s*up|create|host|start|organize|organise|spin\s*up)\s+(?:a\s+)?(?:group(?:\s+(?:dinner|lunch|coffee|drinks|table|meetup))?|table|meetup)\b/i.test(
      low
    )
  ) {
    const venueMatch = cleanText.match(
      /\b(?:at|@)\s+([A-Za-z0-9'’&.\-\s]{2,45}?)(?=\s+(?:tonight|today|tomorrow|mon|tue|wed|thu|fri|sat|sun|for|in|near|around|on|with|using)\b|\s+\d{1,2}(?::\d{2})?\s*(?:am|pm)\b|[,.;!?]|$)/i
    );
    const sizeMatch = cleanText.match(
      /\b(?:for|seats?(?:\s+for)?|group(?:\s+of)?)\s+(\d{1,2})\b/i
    );
    const seats = sizeMatch ? Number(sizeMatch[1]) : undefined;
    const areaSource = venueMatch
      ? cleanText.replace(venueMatch[0], " ")
      : cleanText;
    const areaInfo = extractAreaPhraseFromNl(areaSource);
    return {
      type: "group_create",
      isWriteAction: true,
      commandMode: "nl",
      ...(venueMatch?.[1] ? { venueQuery: venueMatch[1].trim() } : {}),
      ...(areaInfo.area ? { area: areaInfo.area } : {}),
      ...(parseCityFlag(areaInfo.city) ? { city: parseCityFlag(areaInfo.city) } : {}),
      timeText: extractTimePhraseFromText(cleanText),
      ...(seats && seats >= 2 && seats <= 30 ? { seats } : {}),
      bookingMode: /\b(first table|50%)\b/i.test(low)
        ? "host_first_table"
        : /\beatclub\b/i.test(low)
          ? "host_eatclub"
          : "standard"
    };
  }

  // 5. Group join intent
  if (/\bjoin\s+(?:the\s+|a\s+)?(?:group|table|meetup)\b/i.test(low)) {
    const m = cleanText.match(/\b(?:at|for)\s+([A-Za-z0-9'’&.\-\s]{2,45})$/i);
    return {
      type: "group_join",
      isWriteAction: false,
      commandMode: "nl",
      ...(m?.[1] ? { target: m[1].trim() } : {})
    };
  }

  // 6. Live slots query ("open tables tonight", "tables at bistecca")
  if (
    /\b(?:live\s+slots|booking\s+slots|open\s+tables|tables\s+tonight|reservations?\s+tonight|any\s+tables)\b/i.test(
      low
    )
  ) {
    const venueM = cleanText.match(
      /\b(?:at|for)\s+([A-Za-z0-9'’&.\-\s]{3,40}?)(?=\s+(?:tonight|today|tomorrow|for\s+\d)|\s*$)/i
    );
    const guestsM = cleanText.match(/\bfor\s+(\d{1,2})\b/i);
    const areaInfo = extractAreaPhraseFromNl(cleanText);
    const melbCity =
      parseCityFlag(areaInfo.city) ??
      (/\bmelbourne\b/i.test(low) ? "melbourne" : undefined);
    const venueCandidate = venueM?.[1]?.trim();
    const isGenericTonight =
      !venueCandidate || /^(?:tonight|today|dinner|lunch|2|4)$/i.test(venueCandidate);
    return {
      type: "slots",
      isWriteAction: false,
      commandMode: "nl",
      ...(!isGenericTonight ? { venueTarget: venueCandidate } : {}),
      flags: {
        ...(isGenericTonight ? { tonight: "true" } : {}),
        ...(melbCity ? { city: melbCity } : {}),
        ...(guestsM ? { guests: guestsM[1] } : {})
      },
      ...(melbCity ? { city: melbCity } : {})
    };
  }

  // 7. Meetups query
  if (/\b(meetups?|side events?|group tables?)\b/i.test(low)) {
    const date = /\btoday\b|\btonight\b/i.test(low)
      ? "today"
      : /\btomorrow\b/i.test(low)
        ? "tomorrow"
        : undefined;
    return {
      type: "meetups",
      isWriteAction: false,
      commandMode: "nl",
      flags: {
        ...(date ? { date } : {}),
        ...( /\bopen seats?\b|\bspots?\b/i.test(low) ? { hasOpenSeats: "true" } : {}),
        ...( /\bofficial\b/i.test(low) ? { officialOnly: "true" } : {})
      }
    };
  }

  // 8. Public lists query
  if (/\b(curated lists?|food lists?|public lists?|top lists?)\b/i.test(low)) {
    return {
      type: "lists",
      isWriteAction: false,
      commandMode: "nl",
      flags: {
        ...(/\bmelbourne\b/i.test(low) ? { city: "melbourne" } : {})
      }
    };
  }

  // 9. Default: Location-aware recommendation
  const cuisines = extractCuisinesFromText(cleanText);
  const dietary = extractDietaryFromText(cleanText);
  const priceInfo = extractPriceFromText(cleanText);
  const deals = /\b(deals?|discount|first table|50%|eatclub)\b/i.test(low);
  const bookable = /\b(bookable|reservation|reserve|book a table)\b/i.test(low);
  const openNow =
    /\b(open now|right now|open late|still open|currently open)\b/i.test(low) ||
    /^open\b/i.test(low);
  const walkMatch = cleanText.match(/\bwithin\s+(\d{1,2})\s*(?:m|min|mins|minutes?)\b/i);
  const groupMatch = cleanText.match(/\b(?:group(?:\s+of)?|for)\s+(\d{1,2})\b/i);
  const quotedTerm = cleanText.match(/["“]([^"”]{2,40})["”]/);

  let mood: "open_close" | "coffee" | "lunch" | "dinner" | "deal" | "bars" | undefined;
  if (deals && !cuisines[0]) mood = "deal";
  else if (/\b(bar|bars|pub|pubs|drinks|cocktails|wine bar)\b/i.test(low)) mood = "bars";
  else if (/\b(coffee|espresso|cafe|cafes|latte|matcha)\b/i.test(low) && !cuisines[0]) {
    mood = "coffee";
  } else if (/\bdinner\b/i.test(low)) mood = "dinner";
  else if (/\blunch\b/i.test(low)) mood = "lunch";

  return {
    type: "recommend",
    isWriteAction: false,
    commandMode: "nl",
    rawCleanText: cleanText,
    ...(quotedTerm?.[1] ? { q: quotedTerm[1].trim() } : {}),
    ...(cuisines[0] ? { cuisine: cuisines[0] } : {}),
    ...(mood ? { mood } : {}),
    ...(dietary.length > 0 ? { dietary } : {}),
    ...(priceInfo.price ? { price: priceInfo.price } : {}),
    ...(priceInfo.maxPrice ? { maxPrice: priceInfo.maxPrice } : {}),
    ...(deals ? { deals: true } : {}),
    ...(bookable ? { bookable: true } : {}),
    ...(openNow ? { openNow: true } : {}),
    ...(walkMatch ? { maxWalkMin: Number(walkMatch[1]) } : {}),
    ...(groupMatch ? { groupSize: Number(groupMatch[1]) } : {})
  };
}
