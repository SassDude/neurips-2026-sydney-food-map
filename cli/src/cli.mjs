import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const CLI_VERSION = "0.1.0";
export const DEFAULT_API_URL = "https://wheresgood.food";
export const DEFAULT_TIMEOUT_MS = 10_000;

const PACKAGE_ROOT = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);

const VENUE_VALUE_FLAGS = new Map([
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
  ["--offset", "offset"]
]);

const VENUE_BOOL_FLAGS = new Map([
  ["--open-now", "openNow"],
  ["--deals", "deals"],
  ["--hot", "hot"],
  ["--bookable", "bookable"],
  ["--in-app-bookable", "inAppBookable"],
  ["--include-closed", "includeClosed"],
  ["--include-non-dining", "includeNonDining"]
]);

const SLOTS_VALUE_FLAGS = new Map([
  ["--city", "city"],
  ["--date", "date"],
  ["--time", "time"],
  ["--guests", "guests"],
  ["--limit", "limit"]
]);

const SLOTS_BOOL_FLAGS = new Map([["--tonight", "tonight"]]);

const CITY_ONLY_VALUE_FLAGS = new Map([["--city", "city"]]);

const PICK_EXTRA_VALUE_FLAGS = new Map([
  ["--group", "groupSize"],
  ["--count", "count"]
]);

const MEETUP_VALUE_FLAGS = new Map([
  ["--date", "date"],
  ["--area", "area"],
  ["--booking-mode", "bookingMode"],
  ["--limit", "limit"]
]);

const MEETUP_BOOL_FLAGS = new Map([
  ["--official", "officialOnly"],
  ["--open-seats", "hasOpenSeats"],
  ["--include-past", "includePast"]
]);

const LISTS_VALUE_FLAGS = new Map([
  ["--city", "city"],
  ["--sort", "sort"],
  ["--limit", "limit"],
  ["--offset", "offset"]
]);

const LISTS_BOOL_FLAGS = new Map([
  ["--collaborative", "collaborative"],
  ["--collab", "collaborative"]
]);

const ITINERARY_VALUE_FLAGS = new Map([
  ["--list", "list"],
  ["--venues", "venues"],
  ["--city", "city"],
  ["--days", "days"],
  ["--max-stops", "maxStops"],
  ["--start", "start"]
]);

const DROPS_VALUE_FLAGS = new Map([
  ["--city", "city"],
  ["--area", "area"],
  ["--window", "window"],
  ["--limit", "limit"]
]);

const REQUESTS_VALUE_FLAGS = new Map([
  ["--city", "city"],
  ["--status", "status"],
  ["--limit", "limit"]
]);

const TWEET_VALUE_FLAGS = new Map([
  ["--lat", "lat"],
  ["--lng", "lng"],
  ["--place", "placeName"],
  ["--city", "city"],
  ["--author", "authorHandle"],
  ["--author-location", "authorLocation"],
  ["--parent", "parentText"]
]);

/**
 * Strip ANSI/OSC escape sequences and C0/C1 control characters from remote text
 * before printing to a human terminal.
 */
export function sanitizeTerminalText(raw) {
  if (raw === null || raw === undefined) return "";
  return String(raw)
    .replace(/\u001b\][^\u0007\u001b]*(?:\u0007|\u001b\\)/g, "")
    .replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\u001b[@-Z\\-_]/g, "")
    .replace(/[\u0000-\u001f\u007f-\u009f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function validateApiBaseUrl(raw) {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    return { ok: false, error: "--api URL cannot be empty." };
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
      return {
        ok: false,
        error: "--api URL must use http:// or https://."
      };
    }
    if (parsed.username || parsed.password) {
      return {
        ok: false,
        error: "--api URL must not contain embedded credentials."
      };
    }
    const cleanPath = parsed.pathname.replace(/\/+$/, "");
    return { ok: true, url: `${parsed.origin}${cleanPath}` };
  } catch {
    return { ok: false, error: `Invalid --api URL: ${sanitizeTerminalText(raw)}` };
  }
}

function getHelpText(command) {
  if (command === "open" || command === "search") {
    return [
      `Usage: wheresgood ${command} [query...] [options]`,
      "",
      "Options:",
      "  --city <city>          sydney (default) | melbourne",
      "  --cuisine <name>       Cuisine or alias (ramen, coffee, bars, steakhouse)",
      "  --area <suburb>        Neighborhood/suburb (haymarket, cbd, surry-hills, fitzroy)",
      "  --near <origin>        Landmark slug (icc, barangaroo, cbd, flinders-lane, fitzroy), venue ID, or 'lat,lng'",
      "  --lat <n> --lng <n>    Custom coordinates within Greater Sydney or Greater Melbourne",
      "  --max-walk <min>       Max walk minutes from origin",
      "  --max-km <km>          Max distance in km from origin",
      "  --dietary <tags>       Comma-separated (vegetarian,gluten_free,halal_friendly,groups_6_plus,walk_in)",
      "  --price <tiers>        Comma-separated exact tiers ($,$$,$$$,$$$$)",
      "  --max-price <tier>     Max price tier ($, $$, $$$, $$$$)",
      "  --open-now             Only spots currently open in Sydney",
      "  --deals                Only spots with First Table 50% or EatClub deals",
      "  --hot                  Only spots trending in the last 30 days",
      "  --bookable             Only spots accepting advance reservations",
      "  --in-app-bookable      Only spots with embedded SevenRooms/NowBookIt/OpenTable",
      "  --creator <handle>     Filter by social curator handle",
      "  --min-score <0-100>    Minimum RestaurantBench score",
      "  --min-rating <0-5>     Minimum Google rating",
      "  --min-citations <n>    Minimum community citations",
      "  --tier <tier>          Must Visit | Need to Try | Strong Pick | Local Gem",
      "  --grade <S|A|B|C>      RestaurantBench letter grade",
      "  --mood <mood>          open_close | coffee | lunch | dinner | deal | bars",
      "  --sort <key>           bench (default) | distance | rating | citations",
      "  --limit <1-50>         Results limit (default 15)",
      "  --offset <n>           Pagination offset",
      "  --json / --text        Output format (non-TTY defaults to compact JSON)"
    ].join("\n");
  }

  if (command === "pick") {
    return [
      "Usage: wheresgood pick [query...] [options]",
      "",
      "Options:",
      "  --mood <mood>          open_close | coffee | lunch | dinner | deal | bars",
      "  --group <1-30>         Party size (boosts group-friendly spots at 6+)",
      "  --count <1-5>          Number of recommendations (default 3)",
      "  Plus all search filters (--near, --area, --cuisine, --dietary, --open-now, --deals, --bookable, --max-walk, etc.)"
    ].join("\n");
  }

  if (command === "slots") {
    return [
      "Usage: wheresgood slots [<venue-id-or-name>] [options]",
      "",
      "Options:",
      "  --tonight              Sweep all SevenRooms venues in a city for tonight's tables",
      "  --city <city>          sydney | melbourne (default sydney in sweep mode)",
      "  --date <YYYY-MM-DD>    Target date (defaults to tonight in sweep mode)",
      "  --time <HH:MM>         Target 24h dining time (default 19:00)",
      "  --guests <1-12>        Party size (default 2)",
      "  --limit <1-50>         Max venues returned in sweep mode (default 20)",
      "",
      "Examples:",
      "  wheresgood slots bistecca --date 2026-12-08 --guests 4",
      "  wheresgood slots --tonight --city melbourne"
    ].join("\n");
  }

  if (command === "meetups") {
    return [
      "Usage: wheresgood meetups [query...] [options]",
      "",
      "Options:",
      "  --date <when>          today | tomorrow | YYYY-MM-DD | date label",
      "  --area <suburb>        Neighborhood or venue name filter",
      "  --official             Only official NeurIPS side events",
      "  --open-seats           Only meetups with seats remaining",
      "  --booking-mode <mode>  standard | host_first_table | host_eatclub | official_side_event",
      "  --include-past         Include past schedule items",
      "  --limit <1-50>         Max results (default 20)"
    ].join("\n");
  }

  if (command === "venue") {
    return [
      "Usage: wheresgood venue <id-or-name> [--city sydney|melbourne] [--json|--text]",
      "",
      "Examples:",
      "  wheresgood venue bistecca",
      '  wheresgood venue "Single O"',
      "  wheresgood venue lune-fitzroy --city melbourne"
    ].join("\n");
  }

  if (command === "lists") {
    return [
      "Usage: wheresgood lists [query...] [options]",
      "",
      "Options:",
      "  --city <city>          sydney | melbourne | all (default all)",
      "  --collaborative        Only collaborative group lists",
      "  --sort <key>           upvotes (default) | most_exported | newest",
      "  --limit <1-50>         Results limit (default 20)",
      "  --offset <n>           Pagination offset"
    ].join("\n");
  }

  if (command === "list") {
    return [
      "Usage: wheresgood list <id-or-title> [--json|--text]",
      "",
      "Examples:",
      "  wheresgood list seed-icc-walk",
      "  wheresgood list seed-melb-laneways"
    ].join("\n");
  }

  if (command === "itinerary") {
    return [
      "Usage: wheresgood itinerary [--list <id> | --venues <id1,id2,...>] [options]",
      "",
      "Options:",
      "  --list <id>            Public list ID to turn into a precinct route",
      "  --venues <ids>         Comma-separated venue IDs (max 25)",
      "  --city <city>          sydney | melbourne hub override",
      "  --days <1-7>           Number of days (default 3)",
      "  --max-stops <2-8>      Max stops per day (default 5)",
      "  --start <YYYY-MM-DD>   Start date in Australia/Sydney/Melbourne time"
    ].join("\n");
  }

  if (command === "drops") {
    return [
      "Usage: wheresgood drops [options]",
      "",
      "Options:",
      "  --city <city>          sydney | melbourne | all (default all)",
      "  --area <suburb>        Neighborhood/area substring",
      "  --window <label>       Time window substring",
      "  --limit <1-50>         Max results (default 20)"
    ].join("\n");
  }

  if (command === "requests") {
    return [
      "Usage: wheresgood requests [options]",
      "",
      "Options:",
      "  --city <city>          sydney | melbourne | tokyo | sf | london | nyc | all",
      "  --status <status>      pending | approved | all (default all)",
      "  --limit <1-50>         Max results (default 20)"
    ].join("\n");
  }

  if (command === "tweet") {
    return [
      "Usage: wheresgood tweet <mention-text...> [options]",
      "",
      "Dry-run simulate how @wheresgoodfood responds on X (Twitter).",
      "",
      "Options:",
      "  --lat <n> --lng <n>    Simulated tweet GPS coordinates",
      "  --place <name>         Simulated X place name",
      "  --city <city>          sydney | melbourne",
      "  --author <handle>      Simulated author @handle",
      "  --author-location <s>  Simulated author profile location",
      "  --parent <text>        Simulated parent tweet text (for reply threads)"
    ].join("\n");
  }

  return [
    `wheresgood v${CLI_VERSION} — Sydney & Melbourne dining, bars, lists & NeurIPS 2026 meetups`,
    "",
    "Usage: wheresgood <command> [options]",
    "",
    "Commands:",
    "  open [query...]        Spots open right now in Sydney/Melbourne (pass --city melbourne, auto-sorts with --near)",
    "  search [query...]      Filter 360+ Sydney & Melbourne spots by cuisine, area, dietary, deals, walk time",
    "  pick [query...]        Smart 1-5 picks for a mood, group size, city, and origin",
    "  venue <id>             Full hours, busy peak, pros, watch-outs, reviews, and links",
    "  slots [<id>]           Live SevenRooms slots for one spot, or --tonight city sweep",
    "  lists [query...]       Browse curated & community dining lists (Sydney + Melbourne)",
    "  list <id>              Inspect spots & day-by-day preview of a public list",
    "  itinerary              Build a precinct-clustered day-by-day food walk",
    "  meetups [query...]     NeurIPS 2026 food meetups and official side events",
    "  drops [options]        Browse live Timeleft-style Table Drops",
    "  requests [options]     Browse community place-addition requests from X",
    "  tweet <text...>        Dry-run preview of @wheresgoodfood X bot reply",
    "  meta [--city <city>]   Live open-now counts and valid facets/landmarks",
    "  skill                  Print the bundled SKILL.md guide for AI agents",
    "",
    "Global Options:",
    "  --api <url>            Override API base URL (env: WHERESGOOD_API_URL)",
    "  --timeout <ms>         HTTP timeout in ms (1000-30000, default 10000)",
    "  --json                 Force compact JSON output",
    "  --text, --pretty       Force human-readable text output",
    "  -h, --help             Show help (pass after a command for command flags)",
    "  -v, --version          Print CLI version",
    "",
    "Note: When stdout is non-TTY (pipes & AI agents), JSON output is used automatically."
  ].join("\n");
}

function isFlagToken(tok) {
  return tok.startsWith("-") && !/^-\d+(?:\.\d+)?$/.test(tok);
}

function parseTokens(argv, valueFlagMap, boolFlagMap) {
  const globalOpts = {
    api: undefined,
    timeout: undefined,
    format: undefined,
    help: false,
    version: false
  };
  const cmdFlags = {};
  const positionals = [];

  for (let i = 0; i < argv.length; i += 1) {
    const raw = argv[i];
    if (raw === "--") {
      for (let j = i + 1; j < argv.length; j += 1) {
        positionals.push(argv[j]);
      }
      break;
    }

    if (!isFlagToken(raw)) {
      positionals.push(raw);
      continue;
    }

    const eqIdx = raw.indexOf("=");
    const flagName = eqIdx >= 0 ? raw.slice(0, eqIdx) : raw;
    const inlineVal = eqIdx >= 0 ? raw.slice(eqIdx + 1) : undefined;

    if (flagName === "-h" || flagName === "--help") {
      if (inlineVal !== undefined) {
        return { ok: false, error: `${flagName} does not take a value.` };
      }
      globalOpts.help = true;
      continue;
    }
    if (flagName === "-v" || flagName === "--version") {
      if (inlineVal !== undefined) {
        return { ok: false, error: `${flagName} does not take a value.` };
      }
      globalOpts.version = true;
      continue;
    }
    if (flagName === "--json") {
      if (inlineVal !== undefined) {
        return { ok: false, error: "--json does not take a value." };
      }
      globalOpts.format = "json";
      continue;
    }
    if (flagName === "--text" || flagName === "--pretty") {
      if (inlineVal !== undefined) {
        return { ok: false, error: `${flagName} does not take a value.` };
      }
      globalOpts.format = "text";
      continue;
    }

    if (flagName === "--api" || flagName === "--timeout") {
      let val = inlineVal;
      if (val === undefined) {
        if (i + 1 >= argv.length || isFlagToken(argv[i + 1])) {
          return { ok: false, error: `Missing value for ${flagName}.` };
        }
        val = argv[++i];
      }
      if (flagName === "--api") globalOpts.api = val;
      else globalOpts.timeout = val;
      continue;
    }

    if (boolFlagMap.has(flagName)) {
      if (inlineVal !== undefined) {
        const lower = inlineVal.trim().toLowerCase();
        if (lower === "true" || lower === "1" || lower === "yes") {
          cmdFlags[boolFlagMap.get(flagName)] = "true";
        } else if (lower === "false" || lower === "0" || lower === "no") {
          cmdFlags[boolFlagMap.get(flagName)] = "false";
        } else {
          return {
            ok: false,
            error: `Invalid boolean value for ${flagName}: ${sanitizeTerminalText(inlineVal)}`
          };
        }
      } else {
        cmdFlags[boolFlagMap.get(flagName)] = "true";
      }
      continue;
    }

    if (valueFlagMap.has(flagName)) {
      let val = inlineVal;
      if (val === undefined) {
        if (i + 1 >= argv.length || isFlagToken(argv[i + 1])) {
          return { ok: false, error: `Missing value for ${flagName}.` };
        }
        val = argv[++i];
      }
      cmdFlags[valueFlagMap.get(flagName)] = val;
      continue;
    }

    return {
      ok: false,
      error: `Unknown flag: ${sanitizeTerminalText(flagName)}`
    };
  }

  return { ok: true, globalOpts, cmdFlags, positionals };
}

function formatVenuesText(data) {
  const { meta, venues } = data;
  const timeStr = sanitizeTerminalText(meta.localTime || meta.sydneyTime);
  const header = `${timeStr} · ${meta.returned}/${meta.total} spots · origin: ${sanitizeTerminalText(meta.origin?.label || (meta.city === "melbourne" ? "Melbourne CBD" : "ICC Sydney"))}`;
  if (!venues || venues.length === 0) {
    return `${header}\nNo matching spots found.`;
  }
  const lines = [header, ""];
  for (const v of venues) {
    const ratingStr = v.googleRating ? ` | ★${v.googleRating}` : "";
    const priceStr = v.price ? ` | ${sanitizeTerminalText(v.price)}` : "";
    const dealStr = v.deal?.badge
      ? ` | DEAL: ${sanitizeTerminalText(v.deal.badge)}`
      : "";
    lines.push(
      `• ${sanitizeTerminalText(v.name)} (${sanitizeTerminalText(v.id)}) — ${sanitizeTerminalText(v.cuisine)} · ${sanitizeTerminalText(v.neighborhood)}`
    );
    lines.push(
      `  Bench ${v.benchScore} (${sanitizeTerminalText(v.benchGrade)})${ratingStr}${priceStr} | ${v.walkMin}m walk (${v.distanceKm}km) | ${sanitizeTerminalText(v.openLabel)}${dealStr}`
    );
    if (v.tips) {
      lines.push(`  Tip: ${sanitizeTerminalText(v.tips)}`);
    }
    lines.push(
      `  Link: ${sanitizeTerminalText(v.url)}${v.bookingUrl ? ` | Book: ${sanitizeTerminalText(v.bookingUrl)}` : ""}`
    );
  }
  return lines.join("\n");
}

function formatPickText(data) {
  const { meta, picks } = data;
  const parts = [
    sanitizeTerminalText(meta.localTime || meta.sydneyTime),
    `origin: ${sanitizeTerminalText(meta.origin?.label || (meta.city === "melbourne" ? "Melbourne CBD" : "ICC Sydney"))}`
  ];
  if (meta.mood) parts.push(`mood: ${sanitizeTerminalText(meta.mood)}`);
  if (meta.groupSize) parts.push(`group: ${meta.groupSize}`);
  parts.push(`pool: ${meta.candidatePool}`);
  const header = parts.join(" · ");

  if (!picks || picks.length === 0) {
    return `${header}\nNo matching picks found.`;
  }
  const lines = [header, ""];
  picks.forEach((p, idx) => {
    lines.push(
      `${idx + 1}. ${sanitizeTerminalText(p.name)} (${sanitizeTerminalText(p.id)}) — ${sanitizeTerminalText(p.cuisine)} · ${sanitizeTerminalText(p.neighborhood)}`
    );
    lines.push(
      `   Why: ${(p.reasons || []).map(sanitizeTerminalText).join(" · ")}`
    );
    if (p.tips) lines.push(`   Tip: ${sanitizeTerminalText(p.tips)}`);
    lines.push(
      `   Link: ${sanitizeTerminalText(p.url)}${p.bookingUrl ? ` | Book: ${sanitizeTerminalText(p.bookingUrl)}` : ""}`
    );
  });
  return lines.join("\n");
}

function formatVenueDetailText(data) {
  const v = data.venue;
  const originLabel = sanitizeTerminalText(
    v.originLabel || (v.city === "melbourne" ? "Melbourne CBD" : "ICC Sydney")
  );
  const lines = [
    `${sanitizeTerminalText(v.name)} (${sanitizeTerminalText(v.id)}) — ${sanitizeTerminalText(v.cuisine)} · ${sanitizeTerminalText(v.neighborhood)}`,
    `Address: ${sanitizeTerminalText(v.address)} | ${v.walkMin}m walk (${v.distanceKm}km from ${originLabel})`,
    `Status: ${sanitizeTerminalText(v.openLabel)} (${sanitizeTerminalText(v.hoursSummary)})`,
    `Bench: ${v.benchScore}/100 (${sanitizeTerminalText(v.benchGrade)} · ${sanitizeTerminalText(v.benchTier)}) | Citations: ${v.citations}${v.googleRating ? ` | Google: ★${v.googleRating} (${v.googleReviews ?? 0})` : ""}${v.price ? ` | ${sanitizeTerminalText(v.price)}` : ""}`
  ];
  if (v.deal?.badge) {
    lines.push(
      `Deal: ${sanitizeTerminalText(v.deal.badge)}${v.deal.url ? ` (${sanitizeTerminalText(v.deal.url)})` : ""}`
    );
  }
  if (v.quietWindow || v.busyPeak) {
    lines.push(
      `Timing: Quiet ${sanitizeTerminalText(v.quietWindow || "—")} | Peak ${sanitizeTerminalText(v.busyPeak || "—")}`
    );
  }
  if (v.pros?.length) {
    lines.push(`Pros: ${v.pros.map(sanitizeTerminalText).join("; ")}`);
  }
  if (v.watchOut) {
    lines.push(`Watch out: ${sanitizeTerminalText(v.watchOut)}`);
  }
  if (v.tips) {
    lines.push(`Tips: ${sanitizeTerminalText(v.tips)}`);
  }
  if (v.featuredReviews?.length) {
    lines.push("Reviews:");
    for (const r of v.featuredReviews.slice(0, 3)) {
      lines.push(
        `  - ${sanitizeTerminalText(r.author)} (${sanitizeTerminalText(r.source)}): ${sanitizeTerminalText(r.snippet)}`
      );
    }
  }
  lines.push(`Page: ${sanitizeTerminalText(v.url)}`);
  if (v.bookingUrl) lines.push(`Book: ${sanitizeTerminalText(v.bookingUrl)}`);
  if (v.googleMapsUrl) {
    lines.push(`Maps: ${sanitizeTerminalText(v.googleMapsUrl)}`);
  }
  return lines.join("\n");
}

function formatMeetupsText(data) {
  const { meta, meetups } = data;
  const header = `${sanitizeTerminalText(meta.sydneyTime)} (${sanitizeTerminalText(meta.sydneyDate)}) · ${meta.returned}/${meta.totalMatched} meetups`;
  if (!meetups || meetups.length === 0) {
    return meta.hint
      ? `${header}\nNo upcoming meetups matched. ${sanitizeTerminalText(meta.hint)}`
      : `${header}\nNo matching meetups found.`;
  }
  const lines = [header, ""];
  for (const m of meetups) {
    lines.push(
      `• ${sanitizeTerminalText(m.title)} — ${sanitizeTerminalText(m.dateGroup)} · ${sanitizeTerminalText(m.timeLabel)}`
    );
    lines.push(
      `  Venue: ${sanitizeTerminalText(m.venueName)} (${sanitizeTerminalText(m.neighborhood)}) | Host: ${sanitizeTerminalText(m.hostName)} | Seats left: ${m.seatsRemaining}/${m.seatsTotal}`
    );
    if (m.dealNote) {
      lines.push(`  Deal: ${sanitizeTerminalText(m.dealNote)}`);
    }
    lines.push(
      `  Link: ${sanitizeTerminalText(m.externalUrl || m.url)}`
    );
  }
  return lines.join("\n");
}

function formatMetaText(data) {
  const lines = [
    `${sanitizeTerminalText(data.name)} · ${sanitizeTerminalText(data.localTime || data.sydneyTime)} (${sanitizeTerminalText(data.localDay || data.sydneyDay)}) · Synced: ${sanitizeTerminalText(data.lastSyncedLabel)}`,
    `Counts: ${data.counts?.totalDiningVenues ?? 0} dining venues (${data.counts?.openNowCount ?? 0} open now, ${data.counts?.dealsCount ?? 0} with deals) · ${data.counts?.meetupsCount ?? 0} meetups${data.counts?.publicListsCount !== undefined ? ` · ${data.counts.publicListsCount} public lists` : ""}`,
    `Cuisines: ${(data.facets?.cuisines || []).map(sanitizeTerminalText).join(", ")}`,
    `Dietary tags: ${(data.facets?.dietaryTags || []).map(sanitizeTerminalText).join(", ")}`,
    `Moods: ${(data.facets?.moods || []).map(sanitizeTerminalText).join(", ")}`,
    `Landmarks: ${(data.facets?.landmarks || []).map((l) => sanitizeTerminalText(l.key)).join(", ")}`,
    `Endpoints: API ${sanitizeTerminalText(data.endpoints?.apiBase)} | MCP ${sanitizeTerminalText(data.endpoints?.mcpEndpoint)}`
  ];
  return lines.join("\n");
}

function formatListsText(data) {
  const { meta, lists } = data;
  const header = `${sanitizeTerminalText(meta.sydneyTime)} · ${meta.returned}/${meta.total} public lists · city: ${sanitizeTerminalText(meta.city || "all")}`;
  if (!lists || lists.length === 0) {
    return `${header}\nNo matching public lists found.`;
  }
  const lines = [header, ""];
  for (const l of lists) {
    const collabTag = l.collaborative ? " | COLLAB" : "";
    lines.push(
      `• ${sanitizeTerminalText(l.title)} (${sanitizeTerminalText(l.id)}) — ${sanitizeTerminalText(l.city)} · ${l.spotCount} spots · ▲${l.upvotes} · ↗${l.exportCount}${collabTag}`
    );
    if (l.description) {
      lines.push(`  ${sanitizeTerminalText(l.description)}`);
    }
    lines.push(`  By ${sanitizeTerminalText(l.authorHandle)} | ${sanitizeTerminalText(l.url)}`);
  }
  return lines.join("\n");
}

function formatListDetailText(data) {
  const l = data.list;
  const lines = [
    `${sanitizeTerminalText(l.title)} (${sanitizeTerminalText(l.id)}) — ${sanitizeTerminalText(l.city)} · ${l.spotCount} spots · ▲${l.upvotes} · ↗${l.exportCount}`,
    `Author: ${sanitizeTerminalText(l.authorName)} (${sanitizeTerminalText(l.authorHandle)})${l.collaborative ? ` | Collaborative (${l.collaboratorCount} co-editors)` : ""}`
  ];
  if (l.description) lines.push(`Summary: ${sanitizeTerminalText(l.description)}`);
  if (l.venues?.length) {
    lines.push("Venues:");
    for (const v of l.venues) {
      lines.push(
        `  - ${sanitizeTerminalText(v.name)} (${sanitizeTerminalText(v.id)}) — ${sanitizeTerminalText(v.cuisine)} · ${sanitizeTerminalText(v.neighborhood)} | ${sanitizeTerminalText(v.openLabel)}`
      );
    }
  }
  if (l.customPlaces?.length) {
    lines.push("Custom places:");
    for (const cp of l.customPlaces) {
      lines.push(
        `  - ${sanitizeTerminalText(cp.name)}${cp.neighborhood ? ` (${sanitizeTerminalText(cp.neighborhood)})` : ""}`
      );
    }
  }
  if (l.itineraryPreview?.length) {
    lines.push("Day-by-day preview:");
    for (const day of l.itineraryPreview) {
      lines.push(
        `  - ${sanitizeTerminalText(day.title)}: ${(day.stopNames || []).map(sanitizeTerminalText).join(" -> ")} (~${day.estimatedWalkKm} km)`
      );
    }
  }
  lines.push(`Link: ${sanitizeTerminalText(l.url)}`);
  return lines.join("\n");
}

function formatItineraryText(data) {
  const { meta, days } = data;
  const header = `${sanitizeTerminalText(meta.title)} — ${sanitizeTerminalText(meta.cityName)} (${meta.daysCount} day${meta.daysCount === 1 ? "" : "s"}, ${meta.totalSpots} spots)`;
  if (!days || days.length === 0) {
    return `${header}\nNo itinerary stops available.`;
  }
  const lines = [header, ""];
  for (const day of days) {
    lines.push(
      `## ${sanitizeTerminalText(day.title)}${day.dateLabel ? ` (${sanitizeTerminalText(day.dateLabel)})` : ""} · ~${Number(day.estimatedWalkKm).toFixed(1)} km`
    );
    for (const stop of day.stops || []) {
      const p = stop.place || {};
      lines.push(
        `  • [${sanitizeTerminalText(stop.dayPartLabel || stop.dayPart)}] ${sanitizeTerminalText(p.name)} — ${sanitizeTerminalText(p.category)} (${sanitizeTerminalText(p.neighborhood)})`
      );
    }
    if (day.googleMapsRouteUrl) {
      lines.push(`  Route: ${sanitizeTerminalText(day.googleMapsRouteUrl)}`);
    }
  }
  return lines.join("\n");
}

function formatBookingSlotsText(data) {
  if (data?.booking) {
    const v = data.venue || {};
    const b = data.booking;
    const lines = [
      `${sanitizeTerminalText(v.name || b.venueName)} (${sanitizeTerminalText(v.id || b.venueId)}) — ${sanitizeTerminalText(b.date)} · ${sanitizeTerminalText(b.time)} · ${b.guests}p`,
      `Booking: ${sanitizeTerminalText(b.bookingMode)}${b.bookingProvider ? ` via ${sanitizeTerminalText(b.bookingProvider)}` : ""}`
    ];
    if (Array.isArray(b.slots) && b.slots.length > 0) {
      lines.push(
        `Available slots: ${b.slots.map((s) => sanitizeTerminalText(s.label)).join(", ")}`
      );
    } else if (b.liveSlotsSupported === false) {
      lines.push("Live slot feed: unavailable (book directly via link below)");
    } else {
      lines.push("Available slots: none found near that time.");
    }
    if (b.bookingUrl) lines.push(`Book: ${sanitizeTerminalText(b.bookingUrl)}`);
    if (v.url) lines.push(`Link: ${sanitizeTerminalText(v.url)}`);
    return lines.join("\n");
  }

  const meta = data?.meta || {};
  const venues = data?.venues || [];
  const header = `${sanitizeTerminalText(meta.city || "sydney").toUpperCase()} Tables · ${sanitizeTerminalText(meta.date)} ${sanitizeTerminalText(meta.time)} · ${meta.guests ?? 2}p · ${meta.availableCount ?? venues.length}/${meta.checkedCount ?? venues.length} with openings`;
  if (venues.length === 0) {
    return `${header}\nNo open tables found for that window.`;
  }
  const lines = [header, ""];
  for (const v of venues) {
    const slotLabels = (v.slots || [])
      .slice(0, 5)
      .map((s) => sanitizeTerminalText(s.label))
      .join(", ");
    lines.push(
      `• ${sanitizeTerminalText(v.name)} (${sanitizeTerminalText(v.id)}) — ${sanitizeTerminalText(v.cuisine)} · ${sanitizeTerminalText(v.neighborhood)}`
    );
    lines.push(`  Slots: ${slotLabels}`);
    lines.push(
      `  Link: ${sanitizeTerminalText(v.url)}${v.bookingUrl ? ` | Book: ${sanitizeTerminalText(v.bookingUrl)}` : ""}`
    );
  }
  return lines.join("\n");
}

function formatDropsText(data) {
  const meta = data?.meta || {};
  const drops = data?.drops || [];
  const header = `${sanitizeTerminalText(meta.sydneyTime)} · ${meta.returned ?? drops.length}/${meta.total ?? drops.length} table drops · city: ${sanitizeTerminalText(meta.city || "all")}`;
  if (drops.length === 0) {
    return `${header}\nNo active table drops found.`;
  }
  const lines = [header, ""];
  for (const d of drops) {
    lines.push(
      `• ${sanitizeTerminalText(d.area)} — ${sanitizeTerminalText(d.timeWindow)} (${d.groupSize}p, ${sanitizeTerminalText(d.budgetTier)})`
    );
    lines.push(
      `  Cuisines: ${(d.preferredCuisines || []).map(sanitizeTerminalText).join(", ")} | By: ${sanitizeTerminalText(d.handle)}`
    );
    if (d.url) lines.push(`  Link: ${sanitizeTerminalText(d.url)}`);
  }
  return lines.join("\n");
}

function formatRequestsText(data) {
  const meta = data?.meta || {};
  const requests = data?.requests || [];
  const header = `${sanitizeTerminalText(meta.sydneyTime)} · ${meta.returned ?? requests.length}/${meta.total ?? requests.length} place requests · city: ${sanitizeTerminalText(meta.city || "all")}`;
  if (requests.length === 0) {
    return `${header}\nNo place requests found.`;
  }
  const lines = [header, ""];
  for (const r of requests) {
    lines.push(
      `• ${sanitizeTerminalText(r.name)} (${sanitizeTerminalText(r.city)}${r.neighborhood ? ` · ${sanitizeTerminalText(r.neighborhood)}` : ""}) — ${r.requestCount}x · ${sanitizeTerminalText(r.status)}`
    );
    if (r.cuisine || r.price) {
      lines.push(
        `  ${[r.cuisine, r.price].filter(Boolean).map(sanitizeTerminalText).join(" · ")}`
      );
    }
  }
  return lines.join("\n");
}

function formatTweetSimulateText(data) {
  const loc = data?.location?.origin?.label
    ? `${sanitizeTerminalText(data.location.origin.label)} (${sanitizeTerminalText(data.location.city)})`
    : "ICC Sydney (sydney)";
  return [
    `Intent: ${sanitizeTerminalText(data?.intent)} · Location: ${loc} · Length: ${data?.replyWeightedLength ?? 0}/280`,
    "",
    sanitizeTerminalText(data?.replyText)
  ].join("\n");
}

function findCommandToken(argv) {
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok === "--") return "";
    if (tok === "--api" || tok === "--timeout") {
      i += 1;
      continue;
    }
    if (!isFlagToken(tok)) return tok;
  }
  return "";
}

export async function runCli(argv = [], io = {}) {
  const fetchImpl = io.fetchImpl ?? globalThis.fetch;
  const stdout = io.stdout ?? process.stdout;
  const stderr = io.stderr ?? process.stderr;
  const isTTY = io.isTTY ?? Boolean(stdout.isTTY);
  const env = io.env ?? process.env;

  const writeOut = (msg) => stdout.write(`${msg}\n`);
  const writeErr = (msg) => stderr.write(`${msg}\n`);

  if (argv.length === 0) {
    writeOut(getHelpText());
    return 0;
  }

  // Peek first subcommand token while skipping global flag values like `--api <url>`
  const command = findCommandToken(argv);

  let valueFlags = new Map();
  let boolFlags = new Map();
  if (command === "search" || command === "open") {
    valueFlags = VENUE_VALUE_FLAGS;
    boolFlags = VENUE_BOOL_FLAGS;
  } else if (command === "pick") {
    valueFlags = new Map([...VENUE_VALUE_FLAGS, ...PICK_EXTRA_VALUE_FLAGS]);
    boolFlags = VENUE_BOOL_FLAGS;
  } else if (command === "meetups") {
    valueFlags = MEETUP_VALUE_FLAGS;
    boolFlags = MEETUP_BOOL_FLAGS;
  } else if (command === "lists") {
    valueFlags = LISTS_VALUE_FLAGS;
    boolFlags = LISTS_BOOL_FLAGS;
  } else if (command === "itinerary") {
    valueFlags = ITINERARY_VALUE_FLAGS;
  } else if (command === "slots") {
    valueFlags = SLOTS_VALUE_FLAGS;
    boolFlags = SLOTS_BOOL_FLAGS;
  } else if (command === "drops") {
    valueFlags = DROPS_VALUE_FLAGS;
  } else if (command === "requests") {
    valueFlags = REQUESTS_VALUE_FLAGS;
  } else if (command === "tweet") {
    valueFlags = TWEET_VALUE_FLAGS;
  } else if (command === "venue" || command === "meta") {
    valueFlags = CITY_ONLY_VALUE_FLAGS;
  }

  const parsed = parseTokens(argv, valueFlags, boolFlags);
  if (!parsed.ok) {
    writeErr(`Error: ${parsed.error}`);
    return 2;
  }

  const { globalOpts, cmdFlags, positionals } = parsed;
  const useJson = globalOpts.format
    ? globalOpts.format === "json"
    : !isTTY;

  if (globalOpts.version) {
    if (useJson) writeOut(JSON.stringify({ name: "wheresgood", version: CLI_VERSION }));
    else writeOut(`wheresgood v${CLI_VERSION}`);
    return 0;
  }

  if (globalOpts.help || positionals.length === 0) {
    writeOut(getHelpText(command));
    return 0;
  }

  const [cmd, ...restArgs] = positionals;

  if (cmd === "skill") {
    if (restArgs.length > 0) {
      writeErr("Usage: wheresgood skill");
      return 2;
    }
    const skillPath = path.join(PACKAGE_ROOT, "SKILL.md");
    try {
      const content = fs.readFileSync(skillPath, "utf8");
      stdout.write(content.endsWith("\n") ? content : `${content}\n`);
      return 0;
    } catch (err) {
      writeErr(
        `Unable to read bundled SKILL.md: ${sanitizeTerminalText(err instanceof Error ? err.message : String(err))}`
      );
      return 4;
    }
  }

  const rawApi = globalOpts.api ?? env.WHERESGOOD_API_URL ?? DEFAULT_API_URL;
  const apiCheck = validateApiBaseUrl(rawApi);
  if (!apiCheck.ok) {
    writeErr(`Error: ${apiCheck.error}`);
    return 2;
  }
  const apiBase = apiCheck.url;

  let timeoutMs = DEFAULT_TIMEOUT_MS;
  if (globalOpts.timeout !== undefined) {
    const t = Number(globalOpts.timeout);
    if (!Number.isFinite(t) || !Number.isInteger(t) || t < 1000 || t > 30_000) {
      writeErr("Error: --timeout must be an integer between 1000 and 30000 ms.");
      return 2;
    }
    timeoutMs = t;
  }

  let endpointPath = "";
  let requestMethod = "GET";
  let requestBody;
  const query = new URLSearchParams();

  if (cmd === "search" || cmd === "open") {
    endpointPath = "/api/v1/venues";
    for (const [k, v] of Object.entries(cmdFlags)) {
      query.set(k, v);
    }
    if (cmd === "open") {
      query.set("openNow", "true");
      if (
        !query.has("sort") &&
        (query.has("near") || query.has("lat") || query.has("lng"))
      ) {
        query.set("sort", "distance");
      }
    }
    if (restArgs.length > 0) {
      query.set("q", restArgs.join(" "));
    }
  } else if (cmd === "pick") {
    endpointPath = "/api/v1/pick";
    for (const [k, v] of Object.entries(cmdFlags)) {
      query.set(k, v);
    }
    if (restArgs.length > 0) {
      query.set("q", restArgs.join(" "));
    }
  } else if (cmd === "venue") {
    if (restArgs.length === 0) {
      writeErr("Usage: wheresgood venue <id-or-name>");
      return 2;
    }
    const idOrName = restArgs.join(" ").trim();
    if (!idOrName) {
      writeErr("Usage: wheresgood venue <id-or-name>");
      return 2;
    }
    endpointPath = `/api/v1/venues/${encodeURIComponent(idOrName)}`;
    for (const [k, v] of Object.entries(cmdFlags)) {
      query.set(k, v);
    }
  } else if (cmd === "meetups") {
    endpointPath = "/api/v1/meetups";
    for (const [k, v] of Object.entries(cmdFlags)) {
      query.set(k, v);
    }
    if (restArgs.length > 0) {
      query.set("q", restArgs.join(" "));
    }
  } else if (cmd === "lists") {
    endpointPath = "/api/v1/lists";
    for (const [k, v] of Object.entries(cmdFlags)) {
      query.set(k, v);
    }
    if (restArgs.length > 0) {
      query.set("q", restArgs.join(" "));
    }
  } else if (cmd === "list") {
    if (restArgs.length === 0) {
      writeErr("Usage: wheresgood list <id-or-title>");
      return 2;
    }
    const listId = restArgs.join(" ").trim();
    if (!listId) {
      writeErr("Usage: wheresgood list <id-or-title>");
      return 2;
    }
    endpointPath = `/api/v1/lists/${encodeURIComponent(listId)}`;
  } else if (cmd === "itinerary") {
    endpointPath = "/api/v1/itinerary";
    for (const [k, v] of Object.entries(cmdFlags)) {
      query.set(k, v);
    }
    if (!query.has("list") && !query.has("venues") && restArgs.length > 0) {
      if (restArgs.length === 1 && !restArgs[0].includes(",")) {
        query.set("list", restArgs[0]);
      } else {
        query.set("venues", restArgs.join(","));
      }
    }
  } else if (cmd === "meta") {
    if (restArgs.length > 0) {
      writeErr("Usage: wheresgood meta [--city sydney|melbourne]");
      return 2;
    }
    endpointPath = "/api/v1/meta";
    for (const [k, v] of Object.entries(cmdFlags)) {
      query.set(k, v);
    }
  } else if (cmd === "slots") {
    endpointPath = "/api/v1/booking-slots";
    for (const [k, v] of Object.entries(cmdFlags)) {
      query.set(k, v);
    }
    if (restArgs.length > 0 && cmdFlags.tonight !== "true") {
      const venueTarget = restArgs.join(" ").trim();
      if (venueTarget) query.set("venueId", venueTarget);
    } else if (!query.has("tonight") && !query.has("venueId")) {
      query.set("tonight", "true");
    }
  } else if (cmd === "drops") {
    endpointPath = "/api/v1/table-drops";
    for (const [k, v] of Object.entries(cmdFlags)) {
      query.set(k, v);
    }
  } else if (cmd === "requests") {
    endpointPath = "/api/v1/place-requests";
    for (const [k, v] of Object.entries(cmdFlags)) {
      query.set(k, v);
    }
  } else if (cmd === "tweet") {
    if (restArgs.length === 0) {
      writeErr('Usage: wheresgood tweet "<mention text>" [options]');
      return 2;
    }
    if ((cmdFlags.lat !== undefined) !== (cmdFlags.lng !== undefined)) {
      writeErr("Error: --lat and --lng must be provided together.");
      return 2;
    }
    const payload = {
      text: restArgs.join(" ")
    };
    if (cmdFlags.lat !== undefined && cmdFlags.lng !== undefined) {
      const lat = Number(cmdFlags.lat);
      const lng = Number(cmdFlags.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        writeErr("Error: --lat and --lng must be valid numbers.");
        return 2;
      }
      payload.lat = lat;
      payload.lng = lng;
    }
    for (const k of [
      "placeName",
      "city",
      "authorHandle",
      "authorLocation",
      "parentText"
    ]) {
      if (cmdFlags[k] !== undefined) payload[k] = cmdFlags[k];
    }
    endpointPath = "/api/x/simulate";
    requestMethod = "POST";
    requestBody = JSON.stringify(payload);
  } else {
    writeErr(
      `Unknown command "${sanitizeTerminalText(cmd)}". Run "wheresgood --help" for usage.`
    );
    return 2;
  }

  const qs = query.toString();
  const targetUrl = `${apiBase}${endpointPath}${qs ? `?${qs}` : ""}`;

  let resp;
  try {
    const headers = {
      Accept: "application/json",
      "User-Agent": `wheresgood-cli/${CLI_VERSION}`
    };
    if (requestMethod === "POST") {
      headers["Content-Type"] = "application/json";
    }
    resp = await fetchImpl(targetUrl, {
      method: requestMethod,
      headers,
      ...(requestBody !== undefined ? { body: requestBody } : {}),
      signal: AbortSignal.timeout(timeoutMs)
    });
  } catch (err) {
    const msg =
      err instanceof Error && err.name === "TimeoutError"
        ? `Request timed out after ${timeoutMs}ms (${targetUrl})`
        : `Network error contacting ${apiBase}: ${err instanceof Error ? err.message : String(err)}`;
    if (useJson) {
      writeErr(JSON.stringify({ error: sanitizeTerminalText(msg) }));
    } else {
      writeErr(`Error: ${sanitizeTerminalText(msg)}`);
    }
    return 4;
  }

  let body;
  try {
    body = await resp.json();
  } catch {
    const msg = `Invalid JSON response from ${apiBase} (HTTP ${resp.status}).`;
    if (useJson) {
      writeErr(JSON.stringify({ error: msg, status: resp.status }));
    } else {
      writeErr(`Error: ${msg}`);
    }
    return 4;
  }

  if (resp.status === 404) {
    if (useJson) {
      writeErr(JSON.stringify(body));
    } else {
      const errMsg = sanitizeTerminalText(body?.error || "Not found");
      writeErr(`Not found: ${errMsg}`);
      if (Array.isArray(body?.suggestions) && body.suggestions.length > 0) {
        writeErr("Did you mean:");
        for (const s of body.suggestions) {
          writeErr(
            `  - ${sanitizeTerminalText(s.id)}: ${sanitizeTerminalText(s.name)} (${sanitizeTerminalText(s.cuisine)} · ${sanitizeTerminalText(s.neighborhood)})`
          );
        }
      }
    }
    return 3;
  }

  if (!resp.ok) {
    if (useJson) {
      writeErr(JSON.stringify({ status: resp.status, ...body }));
    } else {
      const detail = Array.isArray(body?.details)
        ? ` (${body.details.map(sanitizeTerminalText).join("; ")})`
        : "";
      writeErr(
        `API error (${resp.status}): ${sanitizeTerminalText(body?.error || resp.statusText)}${detail}`
      );
    }
    return 4;
  }

  if (useJson) {
    writeOut(JSON.stringify(body));
    return 0;
  }

  if (cmd === "search" || cmd === "open") {
    writeOut(formatVenuesText(body));
  } else if (cmd === "pick") {
    writeOut(formatPickText(body));
  } else if (cmd === "venue") {
    writeOut(formatVenueDetailText(body));
  } else if (cmd === "meetups") {
    writeOut(formatMeetupsText(body));
  } else if (cmd === "lists") {
    writeOut(formatListsText(body));
  } else if (cmd === "list") {
    writeOut(formatListDetailText(body));
  } else if (cmd === "itinerary") {
    writeOut(formatItineraryText(body));
  } else if (cmd === "meta") {
    writeOut(formatMetaText(body));
  } else if (cmd === "slots") {
    writeOut(formatBookingSlotsText(body));
  } else if (cmd === "drops") {
    writeOut(formatDropsText(body));
  } else if (cmd === "requests") {
    writeOut(formatRequestsText(body));
  } else if (cmd === "tweet") {
    writeOut(formatTweetSimulateText(body));
  } else {
    writeOut(JSON.stringify(body));
  }
  return 0;
}
