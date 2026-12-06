/**
 * Seeds oEmbed-verified YouTube review/Shorts videos for Top 35 + iconic Sydney venues
 * into both fullstack/data/enriched_media_and_events.json and data/enriched_media_and_events.json.
 * Optional: pass --tiktok <file.json> to verify and merge user-provided TikTok video URLs.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FULLSTACK_DIR = path.resolve(__dirname, "..");
const ROOT_DIR = path.resolve(FULLSTACK_DIR, "..");

const MASTER_PATH = path.join(FULLSTACK_DIR, "data", "venues_master.json");
const ENRICHED_FS_PATH = path.join(
  FULLSTACK_DIR,
  "data",
  "enriched_media_and_events.json"
);
const ENRICHED_ROOT_PATH = path.join(
  ROOT_DIR,
  "data",
  "enriched_media_and_events.json"
);

const PRIORITY_ICONIC_SEARCH_IDS = [
  "auvers-haymarket",
  "black-star-pastry",
  "pellegrino-2000",
  "lune-croissanterie",
  "el-jannah",
  "saint-peter",
  "gumshara-ramen",
  "fratelli-fresh-darling-harbour"
];

const EXTRA_ICONIC_IDS = [
  ...PRIORITY_ICONIC_SEARCH_IDS,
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
];

const VERIFIED_OEMBED_CANDIDATES = {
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
};

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "bar",
  "grill",
  "sydney",
  "haymarket",
  "surry",
  "hills",
  "darling",
  "square",
  "cbd",
  "restaurant",
  "eatery",
  "cafe",
  "coffee",
  "bakery",
  "hotel",
  "roasters",
  "house",
  "shop",
  "kitchen",
  "dining"
]);

function normalizeText(raw) {
  return String(raw || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stripParenthetical(name) {
  return String(name || "")
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function titleMatchesVenue(videoTitle, venueName, neighborhood) {
  const normTitle = normalizeText(videoTitle);
  const baseName = stripParenthetical(venueName);
  const normBase = normalizeText(baseName);
  if (!normTitle || !normBase) return false;

  const baseTokens = normBase.split(" ").filter((t) => t.length >= 2);
  const distinctive = baseTokens.filter(
    (t) => t.length >= 3 && !STOP_WORDS.has(t)
  );
  const hoodTokens = normalizeText(neighborhood)
    .split(" ")
    .filter((t) => t.length >= 4 && !STOP_WORDS.has(t));

  const hasContextWord =
    normTitle.includes("sydney") ||
    normTitle.includes("australia") ||
    normTitle.includes("coffee") ||
    normTitle.includes("cafe") ||
    normTitle.includes("bakery") ||
    normTitle.includes("food") ||
    normTitle.includes("eat") ||
    normTitle.includes("restaurant") ||
    normTitle.includes("pastry") ||
    normTitle.includes("gelato") ||
    normTitle.includes("ramen") ||
    normTitle.includes("banh mi") ||
    normTitle.includes("pho") ||
    hoodTokens.some((h) => normTitle.includes(h));

  // If venue is a single short/ambiguous word (e.g. "Haven", "Algorithm", "Jibbi"), require Sydney/food context too
  if (distinctive.length <= 1 && normBase.length <= 10) {
    const word = distinctive[0] || normBase;
    const wordRe = new RegExp(`(?:^|\\s)${word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:$|\\s)`);
    return wordRe.test(normTitle) && hasContextWord;
  }

  if (normTitle.includes(normBase)) {
    return hasContextWord || normBase.length >= 10;
  }

  if (distinctive.length >= 2) {
    return (
      distinctive.every((t) => normTitle.includes(t)) &&
      (hasContextWord || distinctive.length >= 2)
    );
  }

  return false;
}

const SHORTS_PRIORITY_IDS = [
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
];

async function verifyYouTubeIdsViaOembed(ids, venue, { isShort = false } = {}) {
  const verified = [];
  const seenTitles = new Set();

  for (const vid of ids) {
    if (!/^[A-Za-z0-9_-]{11}$/.test(vid)) continue;
    try {
      const targetUrl = isShort
        ? `https://www.youtube.com/shorts/${vid}`
        : `https://www.youtube.com/watch?v=${vid}`;
      const oResp = await fetch(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (!oResp.ok) continue;
      const meta = await oResp.json();
      const title = String(meta.title || "").trim();
      if (!titleMatchesVenue(title, venue.name, venue.neighborhood)) continue;

      const normTitle = normalizeText(title);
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
      signal: AbortSignal.timeout(8000)
    }
  );
  if (!searchResp.ok) {
    return { html: "", transportError: searchResp.status >= 429 };
  }
  return { html: await searchResp.text(), transportError: false };
}

async function fetchVerifiedYouTubeForVenue(venue) {
  const baseName = stripParenthetical(venue.name);
  const firstNeighborhood = String(venue.neighborhood || "Sydney")
    .split("/")[0]
    .trim();
  const query = `${baseName} ${firstNeighborhood} Sydney food review`;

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
  const stdVideos = await verifyYouTubeIdsViaOembed(standardIds.slice(0, 6), venue);
  if (stdVideos.length >= 2) {
    return { videos: stdVideos, transportError: false };
  }
  const shortVideos = await verifyYouTubeIdsViaOembed(shortIds.slice(0, 4), venue, {
    isShort: true
  });
  return {
    videos: [...shortVideos, ...stdVideos].slice(0, 2),
    transportError: false
  };
}

async function fetchVerifiedYouTubeShortsForVenue(venue) {
  const baseName = stripParenthetical(venue.name);
  const firstNeighborhood = String(venue.neighborhood || "Sydney")
    .split("/")[0]
    .trim();
  const query = `${baseName} ${firstNeighborhood} Sydney shorts`;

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
  const videos = await verifyYouTubeIdsViaOembed(shortIds.slice(0, 6), venue, {
    isShort: true
  });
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
    const u = new URL(item.url);
    const m = u.pathname.match(/\/video\/(\d{10,24})/);
    if (!m) continue;
    const vid = m[1];
    try {
      const oResp = await fetch(
        `https://www.tiktok.com/oembed?url=${encodeURIComponent(item.url)}`,
        { signal: AbortSignal.timeout(6000) }
      );
      if (!oResp.ok) continue;
      const meta = await oResp.json();
      if (!enriched.venues[item.venueId]) enriched.venues[item.venueId] = {};
      const list = enriched.venues[item.venueId].tiktok_videos || [];
      if (list.some((x) => x.videoId === vid)) continue;
      list.push({
        videoId: vid,
        url: item.url,
        embedUrl: `https://www.tiktok.com/embed/v2/${vid}`,
        author: String(meta.author_name || "TikTok Creator").slice(0, 80),
        caption: String(meta.title || "").slice(0, 240),
        ...(typeof meta.thumbnail_url === "string" &&
        meta.thumbnail_url.startsWith("https://")
          ? { thumbnailUrl: meta.thumbnail_url }
          : {})
      });
      enriched.venues[item.venueId].tiktok_videos = list;
      added += 1;
    } catch {
      // ignore invalid or unreachable TikTok URL
    }
  }
  console.log(`[seed-top-videos] Verified & added ${added} TikTok videos.`);
}

async function main() {
  const master = JSON.parse(fs.readFileSync(MASTER_PATH, "utf8"));
  const enriched = JSON.parse(fs.readFileSync(ENRICHED_FS_PATH, "utf8"));
  if (!enriched.venues || typeof enriched.venues !== "object") {
    enriched.venues = {};
  }

  const ttIdx = process.argv.indexOf("--tiktok");
  if (ttIdx !== -1 && process.argv[ttIdx + 1]) {
    await ingestTikTokFile(process.argv[ttIdx + 1], enriched);
  }

  const dining = master.venues.filter(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  );
  const diningById = new Map(dining.map((v) => [v.id, v]));

  let seededVenues = 0;
  let totalVideosAdded = 0;

  // Normalize any existing YouTube Shorts metadata in place
  for (const entry of Object.values(enriched.venues)) {
    if (!Array.isArray(entry?.youtube_videos)) continue;
    entry.youtube_videos = entry.youtube_videos.map((v) => {
      if (!v?.videoId) return v;
      const isShort = Boolean(
        v.isShort ||
          (typeof v.url === "string" && v.url.includes("/shorts/")) ||
          /#shorts?\b/i.test(String(v.title || ""))
      );
      if (!isShort) return v;
      return {
        ...v,
        url: `https://www.youtube.com/shorts/${v.videoId}`,
        isShort: true
      };
    });
  }

  // Pass 1: Verify curated/discovered YouTube IDs via official YouTube oEmbed
  for (const [venueId, candidateIds] of Object.entries(VERIFIED_OEMBED_CANDIDATES)) {
    const venue = diningById.get(venueId);
    if (!venue) continue;
    const entry = enriched.venues[venue.id] || {};
    const existingYt = Array.isArray(entry.youtube_videos)
      ? entry.youtube_videos
      : [];
    if (existingYt.length > 0) continue;

    const videos = await verifyYouTubeIdsViaOembed(candidateIds, venue);
    if (videos.length > 0) {
      enriched.venues[venue.id] = {
        ...entry,
        youtube_videos: videos
      };
      seededVenues += 1;
      totalVideosAdded += videos.length;
      console.log(
        `[oembed+] ${venue.id} (${venue.name}): +${videos.length} verified -> ${videos
          .map((x) => `${x.videoId} (${x.title.slice(0, 48)})`)
          .join(" | ")}`
      );
    }
  }

  // Pass 2: Prioritize iconic missing venues (max 10 live searches, circuit breaker at 3 consecutive errors)
  const targetMap = new Map();
  for (const extraId of EXTRA_ICONIC_IDS) {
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
    const { videos, transportError } = await fetchVerifiedYouTubeForVenue(v);
    if (transportError) {
      consecutiveErrors += 1;
      if (consecutiveErrors >= 3) {
        console.warn(
          "[seed-top-videos] Circuit breaker tripped after 3 consecutive search transport errors; keeping all verified results."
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
        `[search+] ${v.id} (${v.name}): +${videos.length} verified -> ${videos
          .map((x) => `${x.videoId} (${x.title.slice(0, 48)})`)
          .join(" | ")}`
      );
    } else {
      console.log(`[-] ${v.id} (${v.name}): no strict oEmbed match found`);
    }
    await new Promise((r) => setTimeout(r, 350));
  }

  // Pass 3: Grab verified YouTube Shorts for iconic + remaining Atlas venues missing Shorts
  const batchIdx = process.argv.indexOf("--batch-size");
  const parsedBatch =
    batchIdx !== -1 && process.argv[batchIdx + 1]
      ? Number.parseInt(process.argv[batchIdx + 1], 10)
      : 10;
  const shortsBatchSize = Number.isFinite(parsedBatch)
    ? Math.min(25, Math.max(1, parsedBatch))
    : 10;

  const shortsOrderedIds = [];
  const seenShortCandidateIds = new Set();
  for (const id of [...SHORTS_PRIORITY_IDS, ...dining.map((d) => d.id)]) {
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
    .slice(0, shortsBatchSize);

  let consecutiveShortsErrors = 0;
  let seededShortsVenues = 0;
  for (const v of shortsTargets) {
    const { videos, transportError } = await fetchVerifiedYouTubeShortsForVenue(v);
    if (transportError) {
      consecutiveShortsErrors += 1;
      if (consecutiveShortsErrors >= 3) {
        console.warn(
          "[seed-top-videos] Shorts circuit breaker tripped after 3 consecutive search errors; keeping all verified results."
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
        const normTitle = normalizeText(item.title);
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
        `[shorts+] ${v.id} (${v.name}): +${videos.length} Short(s) -> ${videos
          .map((x) => `${x.videoId} (${x.title.slice(0, 48)})`)
          .join(" | ")}`
      );
    } else {
      console.log(`[-shorts] ${v.id} (${v.name}): no strict Shorts oEmbed match found`);
    }
    await new Promise((r) => setTimeout(r, 350));
  }

  const outJson = `${JSON.stringify(enriched, null, 2)}\n`;
  fs.writeFileSync(ENRICHED_FS_PATH, outJson, "utf8");
  fs.writeFileSync(ENRICHED_ROOT_PATH, outJson, "utf8");

  const withYtCount = Object.values(enriched.venues).filter(
    (v) => Array.isArray(v?.youtube_videos) && v.youtube_videos.length > 0
  ).length;
  const withShortsCount = Object.values(enriched.venues).filter(
    (v) =>
      Array.isArray(v?.youtube_videos) &&
      v.youtube_videos.some((x) => x.isShort === true)
  ).length;
  console.log(
    `\nDone. Newly seeded ${seededVenues} venues (+${seededShortsVenues} Shorts-seeded, +${totalVideosAdded} videos). Total venues with YouTube videos: ${withYtCount} (${withShortsCount} with YouTube Shorts).`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
