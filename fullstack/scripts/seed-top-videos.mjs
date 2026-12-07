/**
 * Seeds & audits oEmbed-verified YouTube review/Shorts videos for Sydney & Melbourne venues
 * into both fullstack/data/<enriched>.json and data/<enriched>.json.
 * Flags:
 *   --city sydney|melbourne|all   (default: sydney)
 *   --audit-only                  Prune off-topic videos offline & sync root/fullstack JSON parity
 *   --batch-size <N>              Max venues to fetch Shorts for per city (1..25, default: 10)
 *   --tiktok <file.json>          Verify and merge user-provided TikTok video URLs (Sydney)
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  isRelevantVenueVideoTitle,
  normalizeMediaMatchText,
  stripParentheticalVenueName
} from "../src/lib/media-relevance.ts";
import { readStreamTextBounded } from "../src/lib/ssrf.ts";
import {
  buildTikTokEmbedUrl,
  parseSupportedSocialPost,
  sanitizeTikTokThumbnailUrl
} from "../src/lib/url-safety.ts";

const MAX_OEMBED_BYTES = 128_000;
const MAX_SEARCH_HTML_BYTES = 3_000_000;

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FULLSTACK_DIR = path.resolve(__dirname, "..");
const ROOT_DIR = path.resolve(FULLSTACK_DIR, "..");

const CITY_SEED_CONFIGS = {
  sydney: {
    cityName: "Sydney",
    masterPath: path.join(FULLSTACK_DIR, "data", "venues_master.json"),
    enrichedFsPath: path.join(
      FULLSTACK_DIR,
      "data",
      "enriched_media_and_events.json"
    ),
    enrichedRootPath: path.join(ROOT_DIR, "data", "enriched_media_and_events.json"),
    priorityIconicIds: [
      "auvers-haymarket",
      "black-star-pastry",
      "pellegrino-2000",
      "lune-croissanterie",
      "el-jannah",
      "saint-peter",
      "gumshara-ramen",
      "fratelli-fresh-darling-harbour",
      "edition-roasters",
      "marrickville-pork-roll-darling-sq",
      "ho-jiak-haymarket",
      "bornga",
      "bistecca",
      "the-gidley",
      "restaurant-hubert",
      "mr-wong",
      "ramblin-rascal-tavern",
      "chat-thai-haymarket",
      "bar-totti-s-cbd",
      "bills-surry-hills"
    ],
    shortsPriorityIds: [
      "bistecca",
      "the-gidley",
      "restaurant-hubert",
      "mr-wong",
      "ho-jiak-haymarket",
      "edition-roasters",
      "marrickville-pork-roll-darling-sq",
      "bornga",
      "single-o",
      "sydney-fish-market",
      "firedoor",
      "gelato-messina",
      "black-star-pastry",
      "gumshara-ramen",
      "bar-totti-s-cbd",
      "lune-croissanterie"
    ],
    verifiedOembedCandidates: {
      "skittle-lane": ["dfwBpBqMKBw", "BzM76dEC4WY"],
      "bourke-street-bakery": ["Vb6cA0EZc5U"],
      jibbi: ["4TEMy-wLAdg", "WEHBtGwPzIs"],
      "diggy-doos": ["vOg3YCL4LZM"],
      artificer: ["iAypa55lvFE"],
      "pho-gia-hoi": ["wyMJKS4qFHc"],
      "yo-chi": ["fhqSptU9FW4"],
      "homm-dessert-homme": ["e_Zxi3wIHLs"],
      "leible-coffee": ["iWWJ55wAjEo"],
      "bar-totti-s-cbd": ["wvEW09H8eVQ"],
      "beta-coffee": ["y95FGkeK11I", "boagBdFx7ZU"]
    }
  },
  melbourne: {
    cityName: "Melbourne",
    masterPath: path.join(FULLSTACK_DIR, "data", "melbourne_venues_master.json"),
    enrichedFsPath: path.join(
      FULLSTACK_DIR,
      "data",
      "melbourne_enriched_media.json"
    ),
    enrichedRootPath: path.join(ROOT_DIR, "data", "melbourne_enriched_media.json"),
    priorityIconicIds: [
      "lune-fitzroy",
      "patricia-coffee",
      "bakemono-bakers",
      "soi-38",
      "embla-melbourne",
      "pidapipo-degraves",
      "proud-mary",
      "dua-bakehouse",
      "marion-wine-bar",
      "bar-liberty",
      "caretakers-cottage",
      "hectors-deli",
      "moon-cruller",
      "shandong-mama",
      "mr-ramen-san",
      "cutler-and-co"
    ],
    shortsPriorityIds: [
      "lune-fitzroy",
      "patricia-coffee",
      "bakemono-bakers",
      "soi-38",
      "embla-melbourne",
      "pidapipo-degraves",
      "proud-mary",
      "dua-bakehouse",
      "marion-wine-bar",
      "bar-liberty",
      "caretakers-cottage",
      "hectors-deli",
      "moon-cruller",
      "shandong-mama",
      "mr-ramen-san",
      "cutler-and-co"
    ],
    verifiedOembedCandidates: {}
  }
};

function parseArgs(argv) {
  const getFlag = (name) => {
    const idx = argv.indexOf(name);
    return idx !== -1 && argv[idx + 1] ? argv[idx + 1] : undefined;
  };
  const rawCity = (getFlag("--city") || "sydney").toLowerCase();
  const cities =
    rawCity === "all"
      ? ["sydney", "melbourne"]
      : rawCity === "melbourne" || rawCity === "melb"
        ? ["melbourne"]
        : ["sydney"];
  const rawBatch = getFlag("--batch-size");
  const parsedBatch = rawBatch ? Number.parseInt(rawBatch, 10) : 10;
  return {
    cities,
    auditOnly: argv.includes("--audit-only"),
    tiktokFile: getFlag("--tiktok"),
    shortsBatchSize: Number.isFinite(parsedBatch)
      ? Math.min(25, Math.max(1, parsedBatch))
      : 10
  };
}

async function verifyYouTubeIdsViaOembed(
  ids,
  venue,
  cityName,
  { isShort = false } = {}
) {
  const verified = [];
  const seenTitles = new Set();
  const venueLabel = venue.canonical_name || venue.name;

  for (const vid of ids) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) continue;
    try {
      const targetUrl = isShort
        ? `https://www.youtube.com/shorts/${vid}`
        : `https://www.youtube.com/watch?v=${vid}`;
      const oResp = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`,
        { redirect: "error", signal: AbortSignal.timeout(5000) }
      );
      if (!oResp.ok) continue;
      const oText = await readStreamTextBounded(oResp, MAX_OEMBED_BYTES);
      const meta = JSON.parse(oText);
      const title = String(meta.title || "").trim();
      if (!isRelevantVenueVideoTitle(title, venueLabel, venue.neighborhood, cityName)) {
        continue;
      }

      const normTitle = normalizeMediaMatchText(title);
      if (!normTitle || seenTitles.has(normTitle)) continue;
      seenTitles.add(normTitle);

      const finalIsShort =
        isShort ||
        (Number(meta.height) > 0 &&
          Number(meta.width) > 0 &&
          Number(meta.height) > Number(meta.width)) ||
        /#shorts?\b/i.test(title);

      verified.push({
        videoId: vid,
        title: title.replace(/\u2014/g, " - ").replace(/\u2013/g, "-").slice(0, 140),
        author: String(meta.author_name || "YouTube Creator").slice(0, 80),
        url: finalIsShort
          ? `https://www.youtube.com/shorts/${vid}`
          : `https://www.youtube.com/watch?v=${vid}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${vid}`,
        thumbnailUrl: `https://i.ytimg.com/vi/${vid}/hqdefault.jpg`,
        ...(finalIsShort ? { isShort: true } : {})
      });
      if (verified.length >= 2) break;
    } catch {
      continue;
    }
  }

  return verified;
}

function extractYouTubeCandidatesFromHtml(html) {
  const shortIds = [];
  const shortSet = new Set();
  for (const re of [
    /\/shorts\/([A-Za-z0-9_-]{11})/g,
    /"reelWatchEndpoint":\{"videoId":"([A-Za-z0-9_-]{11})"/g
  ]) {
    let m;
    while ((m = re.exec(html)) !== null) {
      if (!shortSet.has(m[1])) {
        shortSet.add(m[1]);
        shortIds.push(m[1]);
      }
      if (shortIds.length >= 8) break;
    }
  }

  const standardIds = [];
  const re = /"videoId":"([A-Za-z0-9_-]{11})"/g;
  let m;
  while ((m = re.exec(html)) !== null) {
    if (!shortSet.has(m[1]) && !standardIds.includes(m[1])) {
      standardIds.push(m[1]);
      if (standardIds.length >= 6) break;
    }
  }
  return { shortIds, standardIds };
}

async function fetchYouTubeSearchHtml(query) {
  const searchResp = await fetch(
    `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
    {
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept-Language": "en-AU,en;q=0.9"
      },
      redirect: "error",
      signal: AbortSignal.timeout(8000)
    }
  );
  if (!searchResp.ok) {
    return { html: "", transportError: searchResp.status >= 429 };
  }
  return {
    html: await readStreamTextBounded(searchResp, MAX_SEARCH_HTML_BYTES),
    transportError: false
  };
}

async function fetchVerifiedYouTubeForVenue(venue, cityName) {
  const baseName = stripParentheticalVenueName(venue.name);
  const firstNeighborhood = String(venue.neighborhood || cityName)
    .split("/")[0]
    .trim();
  const query = `${baseName} ${firstNeighborhood} ${cityName} food review`;

  let html = "";
  try {
    const res = await fetchYouTubeSearchHtml(query);
    if (res.transportError) return { videos: [], transportError: true };
    html = res.html;
  } catch (err) {
    console.warn(`[!] ${venue.id} search error: ${err?.message || String(err)}`);
    return { videos: [], transportError: true };
  }

  const { standardIds, shortIds } = extractYouTubeCandidatesFromHtml(html);
  const stdVideos = await verifyYouTubeIdsViaOembed(
    standardIds.slice(0, 6),
    venue,
    cityName
  );
  if (stdVideos.length >= 2) {
    return { videos: stdVideos, transportError: false };
  }
  const shortVideos = await verifyYouTubeIdsViaOembed(
    shortIds.slice(0, 4),
    venue,
    cityName,
    { isShort: true }
  );
  return {
    videos: [...shortVideos, ...stdVideos].slice(0, 2),
    transportError: false
  };
}

async function fetchVerifiedYouTubeShortsForVenue(venue, cityName) {
  const baseName = stripParentheticalVenueName(venue.name);
  const firstNeighborhood = String(venue.neighborhood || cityName)
    .split("/")[0]
    .trim();
  const query = `${baseName} ${firstNeighborhood} ${cityName} shorts`;

  let html = "";
  try {
    const res = await fetchYouTubeSearchHtml(query);
    if (res.transportError) return { videos: [], transportError: true };
    html = res.html;
  } catch (err) {
    console.warn(`[!] ${venue.id} shorts search error: ${err?.message || String(err)}`);
    return { videos: [], transportError: true };
  }

  const { shortIds } = extractYouTubeCandidatesFromHtml(html);
  const videos = await verifyYouTubeIdsViaOembed(
    shortIds.slice(0, 6),
    venue,
    cityName,
    { isShort: true }
  );
  return { videos, transportError: false };
}

async function ingestTikTokFile(filePath, enriched) {
  const raw = JSON.parse(fs.readFileSync(filePath, "utf8"));
  const pairs = Array.isArray(raw)
    ? raw
    : Object.entries(raw).flatMap(([venueId, urls]) =>
        (Array.isArray(urls) ? urls : [urls]).map((url) => ({ venueId, url }))
      );
  let added = 0;
  for (const item of pairs) {
    if (!item?.venueId || !item?.url) continue;
    const post = parseSupportedSocialPost(item.url);
    if (!post || post.platform !== "tiktok" || post.isShortLink || !post.videoId) {
      continue;
    }
    const vid = post.videoId;
    try {
      const oResp = await fetch(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(post.oembedTargetUrl)}`,
        { redirect: "error", signal: AbortSignal.timeout(6000) }
      );
      if (!oResp.ok) continue;
      const oText = await readStreamTextBounded(oResp, MAX_OEMBED_BYTES);
      const meta = JSON.parse(oText);
      if (!enriched.venues[item.venueId]) enriched.venues[item.venueId] = {};
      const list = enriched.venues[item.venueId].tiktok_videos || [];
      if (list.some((x) => x.videoId === vid)) continue;
      const thumb = sanitizeTikTokThumbnailUrl(meta.thumbnail_url);
      list.push({
        videoId: vid,
        url: post.sourceUrl || post.oembedTargetUrl,
        embedUrl: buildTikTokEmbedUrl(vid),
        author: String(meta.author_name || "TikTok Creator").slice(0, 80),
        caption: String(meta.title || "").slice(0, 240),
        ...(thumb ? { thumbnailUrl: thumb } : {})
      });
      enriched.venues[item.venueId].tiktok_videos = list;
      added += 1;
    } catch {
      // ignore invalid or unreachable TikTok URL
    }
  }
  console.log(`[seed-top-videos] Verified & added ${added} TikTok videos.`);
}

async function runCitySeed(cityKey, options) {
  const cfg = CITY_SEED_CONFIGS[cityKey];
  const master = JSON.parse(fs.readFileSync(cfg.masterPath, "utf8"));
  const rawFs = fs.readFileSync(cfg.enrichedFsPath, "utf8");
  const rawRoot = fs.existsSync(cfg.enrichedRootPath)
    ? fs.readFileSync(cfg.enrichedRootPath, "utf8")
    : "";
  const enriched = JSON.parse(rawFs);
  if (!enriched.venues || typeof enriched.venues !== "object") {
    enriched.venues = {};
  }

  if (cityKey === "sydney" && options.tiktokFile && !options.auditOnly) {
    await ingestTikTokFile(options.tiktokFile, enriched);
  }

  const dining = master.venues.filter(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  );
  const diningById = new Map(dining.map((v) => [v.id, v]));

  let prunedCount = 0;
  let normalizedCount = 0;

  // Normalize Shorts URLs & prune any off-topic YouTube entries via shared media-relevance filter
  for (const [venueId, entry] of Object.entries(enriched.venues)) {
    if (!Array.isArray(entry?.youtube_videos)) continue;
    const venue = diningById.get(venueId);
    const filtered = [];
    for (const v of entry.youtube_videos) {
      if (!v?.videoId) continue;
      if (
        venue &&
        !isRelevantVenueVideoTitle(
          String(v.title || ""),
          venue.canonical_name || venue.name,
          venue.neighborhood,
          cfg.cityName
        )
      ) {
        prunedCount += 1;
        console.log(
          `[audit-prune:${cityKey}] ${venueId}: removed off-topic video ${v.videoId} ("${String(v.title || "").slice(0, 64)}")`
        );
        continue;
      }
      const isShort = Boolean(
        v.isShort ||
          (typeof v.url === "string" && v.url.includes("/shorts/")) ||
          /#shorts?\b/i.test(String(v.title || ""))
      );
      if (isShort && (v.url !== `https://www.youtube.com/shorts/${v.videoId}` || v.isShort !== true)) {
        normalizedCount += 1;
        filtered.push({
          ...v,
          url: `https://www.youtube.com/shorts/${v.videoId}`,
          isShort: true
        });
      } else {
        filtered.push(v);
      }
    }
    entry.youtube_videos = filtered;
  }

  let seededVenues = 0;
  let totalVideosAdded = 0;
  let seededShortsVenues = 0;

  if (!options.auditOnly) {
    // Pass 1: Verify curated/discovered YouTube IDs via official YouTube oEmbed
    for (const [venueId, candidateIds] of Object.entries(
      cfg.verifiedOembedCandidates
    )) {
      const venue = diningById.get(venueId);
      if (!venue) continue;
      const entry = enriched.venues[venue.id] || {};
      const existingYt = Array.isArray(entry.youtube_videos)
        ? entry.youtube_videos
        : [];
      if (existingYt.length > 0) continue;

      const videos = await verifyYouTubeIdsViaOembed(
        candidateIds,
        venue,
        cfg.cityName
      );
      if (videos.length > 0) {
        enriched.venues[venue.id] = {
          ...entry,
          youtube_videos: videos
        };
        seededVenues += 1;
        totalVideosAdded += videos.length;
        console.log(
          `[oembed+:${cityKey}] ${venue.id} (${venue.name}): +${videos.length} verified -> ${videos
            .map((x) => `${x.videoId} (${x.title.slice(0, 48)})`)
            .join(" | ")}`
        );
      }
    }

    // Pass 2: Prioritize iconic missing venues (max 10 live searches, circuit breaker at 3 consecutive errors)
    const targetMap = new Map();
    for (const extraId of cfg.priorityIconicIds) {
      const found = diningById.get(extraId);
      if (found) targetMap.set(found.id, found);
    }
    for (const v of dining.slice(0, 50)) {
      targetMap.set(v.id, v);
    }

    const searchTargets = Array.from(targetMap.values())
      .filter((v) => {
        const existingYt = enriched.venues[v.id]?.youtube_videos;
        return !Array.isArray(existingYt) || existingYt.length === 0;
      })
      .slice(0, 10);

    let consecutiveErrors = 0;
    for (const v of searchTargets) {
      const { videos, transportError } = await fetchVerifiedYouTubeForVenue(
        v,
        cfg.cityName
      );
      if (transportError) {
        consecutiveErrors += 1;
        if (consecutiveErrors >= 3) {
          console.warn(
            `[seed-top-videos:${cityKey}] Circuit breaker tripped after 3 consecutive search transport errors; keeping all verified results.`
          );
          break;
        }
      } else {
        consecutiveErrors = 0;
      }

      if (videos.length > 0) {
        const entry = enriched.venues[v.id] || {};
        enriched.venues[v.id] = {
          ...entry,
          youtube_videos: videos
        };
        seededVenues += 1;
        totalVideosAdded += videos.length;
        console.log(
          `[search+:${cityKey}] ${v.id} (${v.name}): +${videos.length} verified -> ${videos
            .map((x) => `${x.videoId} (${x.title.slice(0, 48)})`)
            .join(" | ")}`
        );
      } else {
        console.log(`[-:${cityKey}] ${v.id} (${v.name}): no strict oEmbed match found`);
      }
      await new Promise((r) => setTimeout(r, 350));
    }

    // Pass 3: Grab verified YouTube Shorts for iconic + remaining Atlas venues missing Shorts
    const shortsOrderedIds = [];
    const seenShortCandidateIds = new Set();
    for (const id of [...cfg.shortsPriorityIds, ...dining.map((d) => d.id)]) {
      if (!seenShortCandidateIds.has(id)) {
        seenShortCandidateIds.add(id);
        shortsOrderedIds.push(id);
      }
    }

    const shortsTargets = shortsOrderedIds
      .map((id) => diningById.get(id))
      .filter((v) => {
        if (!v) return false;
        const existingYt = enriched.venues[v.id]?.youtube_videos;
        return !Array.isArray(existingYt) || !existingYt.some((x) => x.isShort);
      })
      .slice(0, options.shortsBatchSize);

    let consecutiveShortsErrors = 0;
    for (const v of shortsTargets) {
      const { videos, transportError } = await fetchVerifiedYouTubeShortsForVenue(
        v,
        cfg.cityName
      );
      if (transportError) {
        consecutiveShortsErrors += 1;
        if (consecutiveShortsErrors >= 3) {
          console.warn(
            `[seed-top-videos:${cityKey}] Shorts circuit breaker tripped after 3 consecutive search errors; keeping all verified results.`
          );
          break;
        }
      } else {
        consecutiveShortsErrors = 0;
      }

      if (videos.length > 0) {
        const entry = enriched.venues[v.id] || {};
        const existing = Array.isArray(entry.youtube_videos)
          ? entry.youtube_videos
          : [];
        const seenIds = new Set();
        const seenTitles = new Set();
        const merged = [];
        for (const item of [...videos, ...existing]) {
          const normTitle = normalizeMediaMatchText(item.title);
          if (seenIds.has(item.videoId) || (normTitle && seenTitles.has(normTitle))) {
            continue;
          }
          seenIds.add(item.videoId);
          if (normTitle) seenTitles.add(normTitle);
          merged.push(item);
          if (merged.length >= 3) break;
        }
        enriched.venues[v.id] = {
          ...entry,
          youtube_videos: merged
        };
        seededShortsVenues += 1;
        totalVideosAdded += videos.length;
        console.log(
          `[shorts+:${cityKey}] ${v.id} (${v.name}): +${videos.length} Short(s) -> ${videos
            .map((x) => `${x.videoId} (${x.title.slice(0, 48)})`)
            .join(" | ")}`
        );
      } else {
        console.log(
          `[-shorts:${cityKey}] ${v.id} (${v.name}): no strict Shorts oEmbed match found`
        );
      }
      await new Promise((r) => setTimeout(r, 350));
    }
  }

  const outJson = `${JSON.stringify(enriched, null, 2)}\n`;
  const dirty =
    prunedCount > 0 ||
    normalizedCount > 0 ||
    totalVideosAdded > 0 ||
    rawFs !== rawRoot;
  if (dirty) {
    fs.writeFileSync(cfg.enrichedFsPath, outJson, "utf8");
    fs.writeFileSync(cfg.enrichedRootPath, outJson, "utf8");
  }

  const withYtCount = Object.values(enriched.venues).filter(
    (v) => Array.isArray(v?.youtube_videos) && v.youtube_videos.length > 0
  ).length;
  const withShortsCount = Object.values(enriched.venues).filter(
    (v) =>
      Array.isArray(v?.youtube_videos) &&
      v.youtube_videos.some((x) => x.isShort === true)
  ).length;
  console.log(
    `[${cityKey}] Audit pruned ${prunedCount}, normalized ${normalizedCount}, seeded ${seededVenues} (+${seededShortsVenues} Shorts-seeded, +${totalVideosAdded} videos). Total YouTube venues: ${withYtCount} (${withShortsCount} with Shorts). Parity synced: ${dirty ? "updated" : "clean"}.`
  );
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  for (const cityKey of options.cities) {
    await runCitySeed(cityKey, options);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
