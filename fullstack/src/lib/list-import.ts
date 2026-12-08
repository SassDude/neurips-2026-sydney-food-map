export const MAX_IMPORT_ITEMS = 150;
export const MAX_GOOGLE_SYNC_FILES = 20;
export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;

export const LIST_CUISINE_OPTIONS = [
  "Coffee & Brunch",
  "Bakery & Croissants",
  "Japanese",
  "Chinese & Cantonese",
  "Korean",
  "Malaysian & SE Asian",
  "Vietnamese",
  "Steakhouse & Grill",
  "Seafood & Oysters",
  "French & Italian",
  "Gelato & Desserts",
  "Pubs & Wine Bars",
  "Burgers & Casual",
  "Modern Australian"
] as const;

export const SAMPLE_IMPORT_CSV = [
  "Name,Neighborhood,Cuisine,Address,Latitude,Longitude,Note,URL",
  'Single O,Surry Hills,Coffee & Brunch,"60-64 Reservoir St, Surry Hills NSW 2010",-33.88118,151.209681,"Banana bread espresso cold brew",https://www.google.com/maps/search/?api=1&query=-33.881180,151.209681',
  'Ragazzi Wine and Pasta,Sydney CBD,French & Italian,"2-6 Angel Pl, Sydney NSW 2000",-33.86695,151.20842,"Hand-rolled cacio e pepe & skin-contact wines",https://www.instagram.com/ragazziwineandpasta/',
  'Cairo Takeaway,Newtown,Modern Australian,"81 Enmore Rd, Newtown NSW 2042",-33.89861,151.17639,"Falafel pockets & spiced lamb plates",',
  'Bistecca,Sydney CBD,Steakhouse & Grill,"3 Dalley St, Sydney NSW 2000",-33.86415,151.2078,"Tuscan-style Florentine T-bone; book early",'
].join("\n");

export const SAMPLE_IMPORT_CSV_BY_CITY: Record<"sydney" | "melbourne", string> = {
  sydney: SAMPLE_IMPORT_CSV,
  melbourne: [
    "Name,Neighborhood,Cuisine,Address,Latitude,Longitude,Note,URL",
    'Lune Croissanterie,Fitzroy,Bakery & Croissants,"119 Rose St, Fitzroy VIC 3065",-37.79808,144.97932,"Twice-baked almond croissant & lab queue",https://www.instagram.com/lunecroissant/',
    'Soi 38,Melbourne CBD,Malaysian & SE Asian,"38 McIlwraith Pl, Melbourne VIC 3000",-37.81302,144.97223,"Boat noodles by day; wok-hei moo ping by night",',
    'Tipo 00,Melbourne CBD,French & Italian,"361 Little Bourke St, Melbourne VIC 3000",-37.81349,144.96191,"Tagliolini al nero & squid ink pasta bar",',
    'Pellegrini\'s Espresso Bar,Melbourne CBD,Coffee & Brunch,"66 Bourke St, Melbourne VIC 3000",-37.81203,144.97082,"Classic Melbourne espresso counter & watermelon granita",'
  ].join("\n")
};

export type ImportSourcePlatform =
  | "manual"
  | "csv"
  | "google_maps"
  | "tiktok"
  | "instagram"
  | "youtube";

export interface AtlasMatchableVenue {
  id: string;
  name: string;
  canonical_name?: string;
  neighborhood: string;
  tier: string;
  lat: number;
  lng: number;
  instagram_handle?: string;
}

export interface ParsedImportPlace {
  tempId: string;
  name: string;
  neighborhood?: string;
  cuisine?: string;
  address?: string;
  lat?: number;
  lng?: number;
  note?: string;
  sourceUrl?: string;
  instagramHandle?: string;
  collectionName?: string;
  authorName?: string;
  thumbnailUrl?: string;
  videoId?: string;
  reelShortcode?: string;
  rating?: number;
  visitedAtIso?: string;
  visitCount?: number;
  wouldReturn?: "yes" | "maybe" | "no";
  recordKind?: "saved" | "visited";
  sourcePlatform: ImportSourcePlatform;
}

export interface ExtractedListVideo {
  venueId?: string;
  placeName: string;
  platform: "tiktok" | "instagram" | "youtube";
  externalId: string;
  url: string;
  embedUrl: string;
  author?: string;
  caption?: string;
  thumbnailUrl?: string;
}

export interface ResolvedImportCandidate extends ParsedImportPlace {
  matchedVenueId?: string;
  matchedVenueName?: string;
  matchedNeighborhood?: string;
  matchReason?: string;
}

export interface ParsedImportBundle {
  items: ParsedImportPlace[];
  collections?: string[];
  suggestedTitle?: string;
  truncatedCount: number;
  detectedFormat: string;
  warnings: string[];
}

export type ParsedGoogleMapsUrl =
  | { kind: "short_link"; normalizedUrl: string }
  | { kind: "mymaps"; mid: string; kmlUrl: string; normalizedUrl: string }
  | { kind: "shared_list"; listId: string; normalizedUrl: string }
  | {
      kind: "place";
      placeName?: string;
      coords: { lat: number; lng: number } | null;
      normalizedUrl: string;
    }
  | {
      kind: "other_maps";
      coords: { lat: number; lng: number } | null;
      normalizedUrl: string;
    };

export type ParsedTikTokImportUrl =
  | { kind: "short_link"; normalizedUrl: string }
  | {
      kind: "collection";
      username?: string;
      collectionTitle?: string;
      collectionId?: string;
      normalizedUrl: string;
    }
  | {
      kind: "video";
      username?: string;
      videoId: string;
      oembedTargetUrl: string;
      normalizedUrl: string;
    }
  | { kind: "profile"; username: string; normalizedUrl: string };

const GOOGLE_MAPS_HOSTS = new Set([
  "google.com",
  "www.google.com",
  "maps.google.com",
  "google.com.au",
  "www.google.com.au",
  "maps.google.com.au",
  "share.google",
  "maps.app.goo.gl",
  "goo.gl"
]);

const TIKTOK_HOSTS = new Set([
  "tiktok.com",
  "www.tiktok.com",
  "m.tiktok.com",
  "vm.tiktok.com",
  "vt.tiktok.com",
  "tiktokv.com",
  "www.tiktokv.com"
]);

const INSTAGRAM_HOSTS = new Set([
  "instagram.com",
  "www.instagram.com",
  "m.instagram.com",
  "instagr.am"
]);

const STOP_WORDS = new Set(["the", "and", "of", "in", "at", "nsw", "australia"]);

function makeTempId(prefix: string, idx: number, name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 28);
  return `${prefix}-${idx + 1}-${slug || "spot"}`;
}

function cleanText(raw: unknown, maxLen: number): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw.replace(/[\r\n\t]+/g, " ").replace(/\s+/g, " ").trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, maxLen);
}

function isValidLatLng(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

function parseFiniteCoord(raw: unknown): number | undefined {
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : undefined;
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : undefined;
  }
  return undefined;
}

export function parseGoogleLatLngString(
  raw: unknown
): { lat: number; lng: number } | null {
  if (typeof raw !== "string") return null;
  const normalized = raw
    .trim()
    .replace(/^geo:/i, "")
    .replace(/[−–—]/g, "-")
    .replace(/°/g, "");
  const m = normalized.match(
    /(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)/
  );
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  return isValidLatLng(lat, lng) ? { lat, lng } : null;
}

export function inferWouldReturnFromRating(
  rating: number | undefined
): "yes" | "maybe" | "no" | undefined {
  if (typeof rating !== "number" || !Number.isFinite(rating)) return undefined;
  const rounded = Math.round(rating);
  if (rounded >= 4) return "yes";
  if (rounded === 3) return "maybe";
  if (rounded >= 1 && rounded <= 2) return "no";
  return undefined;
}

export function fixMetaMojibake(raw: string): string {
  if (!raw || !/[\u00c2-\u00f4]/.test(raw)) return raw;
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let out = "";
  let bytes: number[] = [];
  const flush = () => {
    if (bytes.length === 0) return;
    const arr = new Uint8Array(bytes);
    bytes = [];
    try {
      out += decoder.decode(arr);
    } catch {
      for (const b of arr) out += String.fromCharCode(b);
    }
  };
  for (let i = 0; i < raw.length; i += 1) {
    const code = raw.charCodeAt(i);
    if (code <= 0xff) {
      bytes.push(code);
    } else {
      flush();
      out += raw[i];
    }
  }
  flush();
  return out;
}

export function stripPersonalGoogleInfo(
  raw: string | undefined,
  maxLen = 280
): string | undefined {
  if (typeof raw !== "string") return undefined;
  const cleaned = raw
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/<[^>]*>/g, " ")
    .replace(
      /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g,
      "[redacted-email]"
    )
    .replace(
      /https?:\/\/(?:accounts\.google\.com|myaccount\.google\.com|(?:www\.)?google\.com\/maps\/contrib)\S*/gi,
      ""
    )
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return undefined;
  return cleaned.slice(0, maxLen);
}

export function sanitizeImportUrl(raw: string | undefined | null): string | undefined {
  if (!raw) return undefined;
  let candidate = raw.trim();
  if (!candidate) return undefined;
  if (
    /^http:\/\/(?:maps\.google\.com(?:\/|$)|www\.google\.com\/maps(?:\/|$)|maps\.google\.com\.au(?:\/|$)|www\.google\.com\.au\/maps(?:\/|$))/i.test(
      candidate
    )
  ) {
    candidate = `https://${candidate.slice("http://".length)}`;
  }
  try {
    const u = new URL(candidate);
    if (u.protocol !== "https:" || u.username || u.password) return undefined;
    return u.toString().slice(0, 500);
  } catch {
    return undefined;
  }
}

export function extractCoordsFromGoogleMapsUrl(
  rawUrl: string | undefined | null
): { lat: number; lng: number } | null {
  if (!rawUrl) return null;
  let text = rawUrl.trim();
  try {
    text = decodeURIComponent(text);
  } catch {
    // Keep original if malformed percent encoding
  }

  // Exact pin coordinates (!3dLAT!4dLNG) take priority over camera viewport (/@LAT,LNG)
  const exactMatches = Array.from(
    text.matchAll(/!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/g)
  );
  if (exactMatches.length > 0) {
    const last = exactMatches[exactMatches.length - 1];
    const lat = Number(last[1]);
    const lng = Number(last[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  const atMatch = text.match(/@(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  const paramMatch = text.match(
    /[?&](?:q|query|ll|center|daddr|sll)=(-?\d{1,3}(?:\.\d+)?)[,\s]+(-?\d{1,3}(?:\.\d+)?)/i
  );
  if (paramMatch) {
    const lat = Number(paramMatch[1]);
    const lng = Number(paramMatch[2]);
    if (isValidLatLng(lat, lng)) return { lat, lng };
  }

  return null;
}

export function parseGoogleMapsUrl(raw: string): ParsedGoogleMapsUrl | null {
  let candidate = raw.trim();
  if (!candidate) return null;
  if (/^http:\/\//i.test(candidate)) {
    candidate = `https://${candidate.slice("http://".length)}`;
  }
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!GOOGLE_MAPS_HOSTS.has(host)) return null;

  if (host === "share.google") {
    if (!/^\/[A-Za-z0-9_-]{3,40}\/?$/.test(parsed.pathname)) return null;
    return { kind: "short_link", normalizedUrl: parsed.toString() };
  }

  if (host === "maps.app.goo.gl") {
    if (!/^\/[A-Za-z0-9_-]{3,40}\/?$/.test(parsed.pathname)) return null;
    return { kind: "short_link", normalizedUrl: parsed.toString() };
  }

  if (host === "goo.gl") {
    if (!parsed.pathname.startsWith("/maps/")) return null;
    return { kind: "short_link", normalizedUrl: parsed.toString() };
  }

  const isMapsPath =
    (host.startsWith("maps.") &&
      (parsed.pathname === "/" ||
        parsed.pathname === "/maps" ||
        parsed.pathname.startsWith("/maps/"))) ||
    parsed.pathname === "/maps" ||
    parsed.pathname.startsWith("/maps/");
  if (!isMapsPath) return null;

  const mid = parsed.searchParams.get("mid");
  if (
    (parsed.pathname.startsWith("/maps/d/") || mid) &&
    mid &&
    /^[A-Za-z0-9_-]{10,120}$/.test(mid)
  ) {
    return {
      kind: "mymaps",
      mid,
      kmlUrl: `https://www.google.com/maps/d/kml?mid=${encodeURIComponent(mid)}&forcekml=1`,
      normalizedUrl: parsed.toString()
    };
  }

  const listMatch = parsed.pathname.match(/\/maps\/placelists\/list\/([A-Za-z0-9_-]{6,120})/);
  if (listMatch) {
    return {
      kind: "shared_list",
      listId: listMatch[1],
      normalizedUrl: parsed.toString()
    };
  }

  const coords = extractCoordsFromGoogleMapsUrl(parsed.toString());
  const placeMatch = parsed.pathname.match(/\/maps\/place\/([^/]+)/);
  if (placeMatch) {
    let placeName = placeMatch[1].replace(/\+/g, " ");
    try {
      placeName = decodeURIComponent(placeName);
    } catch {
      // Keep raw
    }
    const cleaned = cleanText(placeName, 100);
    return {
      kind: "place",
      placeName: cleaned && !/^-?\d+\.\d+[, ]\s*-?\d+\.\d+$/.test(cleaned) ? cleaned : undefined,
      coords,
      normalizedUrl: parsed.toString()
    };
  }

  const q = parsed.searchParams.get("q") || parsed.searchParams.get("query");
  if (q) {
    const cleaned = cleanText(q.replace(/\+/g, " "), 100);
    return {
      kind: "place",
      placeName: cleaned && !/^-?\d+\.\d+[, ]\s*-?\d+\.\d+$/.test(cleaned) ? cleaned : undefined,
      coords,
      normalizedUrl: parsed.toString()
    };
  }

  return {
    kind: "other_maps",
    coords,
    normalizedUrl: parsed.toString()
  };
}

export function parseTikTokImportUrl(raw: string): ParsedTikTokImportUrl | null {
  const candidate = raw.trim();
  if (!candidate) return null;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    parsed.username ||
    parsed.password
  ) {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!TIKTOK_HOSTS.has(host)) return null;

  const pathname = parsed.pathname;

  if (host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    const m = pathname.match(/^\/([A-Za-z0-9_-]{5,30})\/?$/);
    if (!m) return null;
    return {
      kind: "short_link",
      normalizedUrl: `https://${host}/${m[1]}/`
    };
  }

  const shortTMatch = pathname.match(/^\/t\/([A-Za-z0-9_-]{5,30})\/?$/);
  if (shortTMatch) {
    return {
      kind: "short_link",
      normalizedUrl: `https://www.tiktok.com/t/${shortTMatch[1]}/`
    };
  }

  const colMatch = pathname.match(
    /^\/(?:@([A-Za-z0-9._]{1,30})\/)?(?:collection|playlist)\/([^/?#]+)\/?$/
  );
  if (colMatch) {
    const username = colMatch[1];
    let rawSlug = colMatch[2];
    try {
      rawSlug = decodeURIComponent(rawSlug);
    } catch {
      // ignore
    }
    const idSplit = rawSlug.match(/^(.*?)-(\d{10,25})$/);
    const collectionTitle = idSplit
      ? cleanText(idSplit[1].replace(/[-_]+/g, " "), 80)
      : cleanText(rawSlug.replace(/[-_]+/g, " "), 80);
    const collectionId = idSplit ? idSplit[2] : /^\d{10,25}$/.test(rawSlug) ? rawSlug : undefined;
    return {
      kind: "collection",
      username,
      collectionTitle,
      collectionId,
      normalizedUrl: `https://www.tiktok.com${pathname}`
    };
  }

  const vidMatch = pathname.match(
    /^\/(?:@([A-Za-z0-9._]{1,30})\/)?(?:share\/)?video\/(\d{10,24})\/?$/
  );
  if (vidMatch) {
    const username = vidMatch[1];
    const videoId = vidMatch[2];
    const userSeg = username ? `@${username}` : "@tiktok";
    const canonical = `https://www.tiktok.com/${userSeg}/video/${videoId}`;
    return {
      kind: "video",
      username,
      videoId,
      oembedTargetUrl: canonical,
      normalizedUrl: canonical
    };
  }

  const profMatch = pathname.match(/^\/@([A-Za-z0-9._]{1,30})\/?$/);
  if (profMatch) {
    return {
      kind: "profile",
      username: profMatch[1],
      normalizedUrl: `https://www.tiktok.com/@${profMatch[1]}`
    };
  }

  return null;
}

export interface ParsedYouTubeImportUrl {
  videoId: string;
  isShort: boolean;
  oembedTargetUrl: string;
  normalizedUrl: string;
  embedUrl: string;
  thumbnailUrl: string;
}

export function parseYouTubeImportUrl(raw: string): ParsedYouTubeImportUrl | null {
  const candidate = raw.trim();
  if (!candidate) return null;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return null;
  }
  if (
    (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
    parsed.username ||
    parsed.password
  ) {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (!YOUTUBE_VIDEO_HOSTS.has(host)) return null;

  let videoId: string | undefined;
  let isShort = false;
  if (host === "youtu.be") {
    const m = parsed.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/);
    videoId = m?.[1];
  } else {
    const shortsMatch = parsed.pathname.match(/^\/shorts\/([A-Za-z0-9_-]{11})\/?$/);
    if (shortsMatch) {
      videoId = shortsMatch[1];
      isShort = true;
    } else if (parsed.pathname === "/watch" || parsed.pathname === "/watch/") {
      const vParam = parsed.searchParams.get("v");
      if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) {
        videoId = vParam;
      }
    } else {
      const embedMatch = parsed.pathname.match(/^\/embed\/([A-Za-z0-9_-]{11})\/?$/);
      videoId = embedMatch?.[1];
    }
  }
  if (!videoId) return null;

  const canonicalUrl = isShort
    ? `https://www.youtube.com/shorts/${videoId}`
    : `https://www.youtube.com/watch?v=${videoId}`;
  return {
    videoId,
    isShort,
    oembedTargetUrl: canonicalUrl,
    normalizedUrl: canonicalUrl,
    embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
    thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
  };
}

function detectDelimiter(headerLine: string): string {
  let commas = 0;
  let tabs = 0;
  let semis = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i += 1) {
    const ch = headerLine[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (!inQuotes) {
      if (ch === ",") commas += 1;
      else if (ch === "\t") tabs += 1;
      else if (ch === ";") semis += 1;
    }
  }
  if (tabs > 0 && tabs >= commas) return "\t";
  if (semis > 0 && commas === 0) return ";";
  return ",";
}

export function parseCsvRows(rawText: string): string[][] {
  const clean = rawText.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!clean.trim()) return [];

  const firstNl = clean.indexOf("\n");
  const firstLine = firstNl === -1 ? clean : clean.slice(0, firstNl);
  const delimiter = detectDelimiter(firstLine);

  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field);
      field = "";
    } else if (ch === "\n") {
      row.push(field);
      if (row.some((c) => c.trim() !== "")) {
        rows.push(row);
      }
      row = [];
      field = "";
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((c) => c.trim() !== "")) {
    rows.push(row);
  }
  return rows;
}

type CsvColumnRole =
  | "name"
  | "neighborhood"
  | "cuisine"
  | "address"
  | "lat"
  | "lng"
  | "note"
  | "comment"
  | "tags"
  | "url"
  | "instagram";

const CSV_HEADER_ALIASES: Record<string, CsvColumnRole> = {
  name: "name",
  title: "name",
  place: "name",
  "place name": "name",
  venue: "name",
  "venue name": "name",
  restaurant: "name",
  "restaurant name": "name",
  spot: "name",
  "spot name": "name",
  location: "name",
  neighborhood: "neighborhood",
  neighbourhood: "neighborhood",
  suburb: "neighborhood",
  area: "neighborhood",
  district: "neighborhood",
  precinct: "neighborhood",
  city: "neighborhood",
  cuisine: "cuisine",
  category: "cuisine",
  type: "cuisine",
  kind: "cuisine",
  "food type": "cuisine",
  tags: "tags",
  tag: "tags",
  address: "address",
  street: "address",
  "street address": "address",
  "full address": "address",
  "formatted address": "address",
  lat: "lat",
  latitude: "lat",
  lng: "lng",
  lon: "lng",
  long: "lng",
  longitude: "lng",
  note: "note",
  notes: "note",
  tip: "note",
  tips: "note",
  "must order tips": "note",
  description: "note",
  desc: "note",
  review: "note",
  summary: "note",
  comment: "comment",
  comments: "comment",
  url: "url",
  link: "url",
  "google maps link": "url",
  "google maps url": "url",
  "maps url": "url",
  "map link": "url",
  website: "url",
  source: "url",
  "source url": "url",
  instagram: "instagram",
  "instagram handle": "instagram",
  ig: "instagram",
  handle: "instagram"
};

function normalizeHeaderCell(cell: string): string {
  return cell
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function finalizeBundle(
  candidates: ParsedImportPlace[],
  detectedFormat: string,
  opts?: {
    collections?: string[];
    suggestedTitle?: string;
    warnings?: string[];
    maxItems?: number;
  }
): ParsedImportBundle {
  const limit = Math.max(1, opts?.maxItems ?? MAX_IMPORT_ITEMS);
  const seen = new Set<string>();
  const deduped: ParsedImportPlace[] = [];
  for (const item of candidates) {
    const coordKey =
      typeof item.lat === "number" && typeof item.lng === "number"
        ? `${item.lat.toFixed(4)},${item.lng.toFixed(4)}`
        : "";
    const key = `${item.name.toLowerCase()}::${(item.sourceUrl || coordKey).toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(item);
  }
  const truncatedCount = Math.max(0, deduped.length - limit);
  const items = deduped.slice(0, limit);
  const warnings = [...(opts?.warnings ?? [])];
  if (truncatedCount > 0) {
    warnings.push(
      `Imported the first ${limit} places (${truncatedCount} extra rows skipped due to per-list limit).`
    );
  }
  return {
    items,
    ...(opts?.collections && opts.collections.length > 0
      ? { collections: opts.collections }
      : {}),
    ...(opts?.suggestedTitle ? { suggestedTitle: opts.suggestedTitle } : {}),
    truncatedCount,
    detectedFormat,
    warnings
  };
}

function parseLineAsLoosePlace(
  line: string,
  idx: number,
  defaultPlatform: ImportSourcePlatform = "csv"
): ParsedImportPlace | null {
  const trimmed = line.trim();
  if (!trimmed) return null;

  const urlMatch = trimmed.match(/https?:\/\/[^\s|]+/i);
  if (urlMatch) {
    const rawUrl = urlMatch[0].replace(/,+$/, "");
    const safeUrl = sanitizeImportUrl(rawUrl);
    const remainder = trimmed
      .replace(rawUrl, "")
      .replace(/^[\s,\-:|–—]+|[\s,\-:|–—]+$/g, "")
      .trim();

    if (safeUrl) {
      const mapsInfo = parseGoogleMapsUrl(safeUrl);
      if (mapsInfo) {
        const name =
          cleanText(remainder, 100) ||
          (mapsInfo.kind === "place" ? mapsInfo.placeName : undefined) ||
          "Google Maps Pin";
        const coords =
          mapsInfo.kind === "place" || mapsInfo.kind === "other_maps"
            ? mapsInfo.coords
            : null;
        return {
          tempId: makeTempId("gmap", idx, name),
          name,
          ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
          sourceUrl: safeUrl,
          sourcePlatform: "google_maps"
        };
      }
      const ttInfo = parseTikTokImportUrl(safeUrl);
      if (ttInfo) {
        const name =
          cleanText(remainder, 100) ||
          (ttInfo.kind === "video"
            ? `${ttInfo.username ? `@${ttInfo.username} ` : ""}TikTok #${ttInfo.videoId.slice(-6)}`
            : ttInfo.kind === "collection"
              ? ttInfo.collectionTitle || "TikTok Collection"
              : "TikTok Place");
        return {
          tempId: makeTempId("tt", idx, name),
          name,
          sourceUrl: ttInfo.normalizedUrl,
          sourcePlatform: "tiktok"
        };
      }
    }

    const name = cleanText(remainder, 100) || "Imported Spot";
    return {
      tempId: makeTempId("csv", idx, name),
      name,
      ...(safeUrl ? { sourceUrl: safeUrl } : {}),
      sourcePlatform: defaultPlatform
    };
  }

  const name = cleanText(trimmed, 100);
  if (!name) return null;
  return {
    tempId: makeTempId("csv", idx, name),
    name,
    sourcePlatform: defaultPlatform
  };
}

export function parseCsvImport(
  rawText: string,
  opts?: { maxItems?: number }
): ParsedImportBundle {
  const rows = parseCsvRows(rawText);
  if (rows.length === 0) {
    return {
      items: [],
      truncatedCount: 0,
      detectedFormat: "csv",
      warnings: ["No rows found in CSV or text input."]
    };
  }

  const headerRow = rows[0];
  const roleToIdx = new Map<CsvColumnRole, number>();
  let matchedHeaders = 0;

  headerRow.forEach((cell, idx) => {
    const role = CSV_HEADER_ALIASES[normalizeHeaderCell(cell)];
    if (role) {
      matchedHeaders += 1;
      if (!roleToIdx.has(role)) {
        roleToIdx.set(role, idx);
      }
    }
  });

  const firstRowHasUrl = headerRow.some((c) => /^https?:\/\//i.test(c.trim()));
  const hasHeader = matchedHeaders >= 1 && !firstRowHasUrl && rows.length >= 2;

  if (!hasHeader) {
    const items: ParsedImportPlace[] = [];
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      if (r.length === 1) {
        const parsed = parseLineAsLoosePlace(r[0], i, "csv");
        if (parsed) items.push(parsed);
        continue;
      }
      const col0 = cleanText(r[0], 100);
      if (!col0) continue;
      if (/^https?:\/\//i.test(col0)) {
        const joined =
          r.length >= 2 && /^-?\d+(?:\.\d+)?(?:\b|[,z\s-])/.test(r[1].trim())
            ? r.join(",")
            : r.join(" - ");
        const parsed = parseLineAsLoosePlace(joined, i, "csv");
        if (parsed) items.push(parsed);
        continue;
      }
      let neighborhood: string | undefined;
      let note: string | undefined;
      let sourceUrl: string | undefined;
      for (let c = 1; c < r.length; c += 1) {
        const val = r[c]?.trim();
        if (!val) continue;
        if (!sourceUrl && /^https?:\/\//i.test(val)) {
          sourceUrl = sanitizeImportUrl(val);
        } else if (!neighborhood && val.length <= 48) {
          neighborhood = cleanText(val, 60);
        } else if (!note) {
          note = cleanText(val, 280);
        }
      }
      const coords = extractCoordsFromGoogleMapsUrl(sourceUrl);
      items.push({
        tempId: makeTempId("csv", i, col0),
        name: col0,
        ...(neighborhood ? { neighborhood } : {}),
        ...(note ? { note } : {}),
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
        ...(sourceUrl ? { sourceUrl } : {}),
        sourcePlatform: sourceUrl && parseGoogleMapsUrl(sourceUrl) ? "google_maps" : "csv"
      });
    }
    return finalizeBundle(items, "text_lines", { maxItems: opts?.maxItems });
  }

  const normalizedHeaders = new Set(headerRow.map(normalizeHeaderCell));
  const isTakeoutCsv =
    normalizedHeaders.has("title") &&
    normalizedHeaders.has("url") &&
    (normalizedHeaders.has("note") || normalizedHeaders.has("comment"));

  const getCell = (r: string[], role: CsvColumnRole): string | undefined => {
    const idx = roleToIdx.get(role);
    if (idx === undefined || idx >= r.length) return undefined;
    const v = r[idx]?.trim();
    return v ? v : undefined;
  };

  const items: ParsedImportPlace[] = [];
  for (let i = 1; i < rows.length; i += 1) {
    const r = rows[i];
    const name = cleanText(getCell(r, "name"), 100);
    if (!name) continue;

    const rawUrl = getCell(r, "url");
    const sourceUrl = sanitizeImportUrl(rawUrl);
    const rawNote = cleanText(getCell(r, "note"), 280);
    const rawComment = cleanText(getCell(r, "comment"), 200);
    const combinedNote =
      rawNote && rawComment && rawNote !== rawComment
        ? `${rawNote} · ${rawComment}`.slice(0, 280)
        : rawNote || rawComment;

    const tags = cleanText(getCell(r, "tags"), 50);
    const cuisine = cleanText(getCell(r, "cuisine"), 50) || tags;
    const neighborhood = cleanText(getCell(r, "neighborhood"), 60);
    const address = cleanText(getCell(r, "address"), 160);
    const igRaw = cleanText(getCell(r, "instagram"), 40);
    const instagramHandle = igRaw ? igRaw.replace(/^@+/, "") : undefined;

    let lat = parseFiniteCoord(getCell(r, "lat"));
    let lng = parseFiniteCoord(getCell(r, "lng"));
    if (lat === undefined || lng === undefined || !isValidLatLng(lat, lng)) {
      const urlCoords = extractCoordsFromGoogleMapsUrl(sourceUrl);
      if (urlCoords) {
        lat = urlCoords.lat;
        lng = urlCoords.lng;
      } else {
        lat = undefined;
        lng = undefined;
      }
    }

    const platform: ImportSourcePlatform = isTakeoutCsv
      ? "google_maps"
      : sourceUrl && parseGoogleMapsUrl(sourceUrl)
        ? "google_maps"
        : "csv";

    items.push({
      tempId: makeTempId(platform === "google_maps" ? "gmap" : "csv", i, name),
      name,
      ...(neighborhood ? { neighborhood } : {}),
      ...(cuisine ? { cuisine } : {}),
      ...(address ? { address } : {}),
      ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
      ...(combinedNote ? { note: combinedNote } : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
      ...(instagramHandle ? { instagramHandle } : {}),
      sourcePlatform: platform
    });
  }

  return finalizeBundle(
    items,
    isTakeoutCsv ? "google_takeout_csv" : "csv",
    { maxItems: opts?.maxItems }
  );
}

function decodeXmlEntities(raw: string): string {
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, " ");
}

function stripHtmlTags(raw: string): string {
  return decodeXmlEntities(raw)
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(?:p|div|li|tr)>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractXmlTag(block: string, tagName: string): string | undefined {
  const re = new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)<\\/${tagName}>`, "i");
  const m = block.match(re);
  if (!m) return undefined;
  const cleaned = stripHtmlTags(m[1]);
  return cleaned || undefined;
}

export function parseKmlImport(
  rawText: string,
  opts?: { maxItems?: number }
): ParsedImportBundle {
  const warnings: string[] = [];
  let suggestedTitle: string | undefined;

  const firstFolderOrPlacemark = rawText.search(/<(?:Folder|Placemark)\b/i);
  const headerSlice =
    firstFolderOrPlacemark > 0 ? rawText.slice(0, firstFolderOrPlacemark) : rawText.slice(0, 1200);
  const docName = extractXmlTag(headerSlice, "name");
  if (docName) {
    suggestedTitle = cleanText(docName, 80);
  }

  const placemarkRe = /<Placemark\b[^>]*>([\s\S]*?)<\/Placemark>/gi;
  const items: ParsedImportPlace[] = [];
  let idx = 0;

  for (const m of rawText.matchAll(placemarkRe)) {
    const body = m[1];
    const name = cleanText(extractXmlTag(body, "name"), 100);
    if (!name) continue;

    let note = cleanText(extractXmlTag(body, "description"), 280);
    let address = cleanText(extractXmlTag(body, "address"), 160);
    let neighborhood: string | undefined;
    let cuisine: string | undefined;
    let sourceUrl: string | undefined;

    const dataRe =
      /<(?:Data|SimpleData)\b[^>]*\bname=["']([^"']+)["'][^>]*>([\s\S]*?)<\/(?:Data|SimpleData)>/gi;
    for (const dm of body.matchAll(dataRe)) {
      const key = normalizeHeaderCell(dm[1]);
      const valTag = extractXmlTag(dm[2], "value") || stripHtmlTags(dm[2]);
      if (!valTag) continue;
      if ((key === "neighborhood" || key === "suburb" || key === "area") && !neighborhood) {
        neighborhood = cleanText(valTag, 60);
      } else if ((key === "cuisine" || key === "category") && !cuisine) {
        cuisine = cleanText(valTag, 50);
      } else if (key === "address" && !address) {
        address = cleanText(valTag, 160);
      } else if ((key === "url" || key === "google maps link" || key === "link") && !sourceUrl) {
        sourceUrl = sanitizeImportUrl(valTag);
      } else if (
        (key === "tips" || key === "must order tips" || key === "note" || key === "description") &&
        !note
      ) {
        note = cleanText(valTag, 280);
      }
    }

    let lat: number | undefined;
    let lng: number | undefined;
    const coordStr = extractXmlTag(body, "coordinates");
    if (coordStr) {
      const firstCoord = coordStr.split(/\s+/)[0];
      const parts = firstCoord.split(",");
      if (parts.length >= 2) {
        const parsedLng = Number(parts[0]);
        const parsedLat = Number(parts[1]);
        if (isValidLatLng(parsedLat, parsedLng)) {
          lat = parsedLat;
          lng = parsedLng;
        }
      }
    }

    items.push({
      tempId: makeTempId("kml", idx, name),
      name,
      ...(neighborhood ? { neighborhood } : {}),
      ...(cuisine ? { cuisine } : {}),
      ...(address ? { address } : {}),
      ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
      ...(note ? { note } : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
      sourcePlatform: "google_maps"
    });
    idx += 1;
  }

  if (items.length === 0) {
    warnings.push("No <Placemark> entries were found in that KML file.");
  }
  return finalizeBundle(items, "kml", {
    suggestedTitle,
    warnings,
    maxItems: opts?.maxItems
  });
}

function parseInstagramExportLink(rawHref: string): {
  sourceUrl?: string;
  handle?: string;
  shortcode?: string;
} {
  const safeUrl = sanitizeImportUrl(rawHref);
  if (!safeUrl) return {};
  try {
    const u = new URL(safeUrl);
    if (!INSTAGRAM_HOSTS.has(u.hostname.toLowerCase())) return {};
    const reelMatch = u.pathname.match(
      /^\/(?:([A-Za-z0-9._]{1,30})\/)?(?:reel|p|tv)\/([A-Za-z0-9_-]{5,25})\/?/
    );
    if (reelMatch) {
      return {
        sourceUrl: `https://www.instagram.com/reel/${reelMatch[2]}/`,
        handle: reelMatch[1],
        shortcode: reelMatch[2]
      };
    }
    const profileMatch = u.pathname.match(/^\/([A-Za-z0-9._]{1,30})\/?$/);
    if (
      profileMatch &&
      !["explore", "reels", "accounts", "stories", "direct", "p"].includes(
        profileMatch[1].toLowerCase()
      )
    ) {
      return {
        sourceUrl: `https://www.instagram.com/${profileMatch[1]}/`,
        handle: profileMatch[1]
      };
    }
    return { sourceUrl: safeUrl };
  } catch {
    return {};
  }
}

function extractIgStringMapHref(stringMap: Record<string, unknown>): {
  href?: string;
  nameVal?: string;
  noteVal?: string;
} {
  let href: string | undefined;
  let nameVal: string | undefined;
  let noteVal: string | undefined;
  for (const [k, v] of Object.entries(stringMap)) {
    if (!v || typeof v !== "object") continue;
    const entry = v as Record<string, unknown>;
    if (!href && typeof entry.href === "string") {
      href = entry.href;
    }
    if (!nameVal && k.toLowerCase() === "name" && typeof entry.value === "string") {
      nameVal = entry.value;
    }
    if (
      !noteVal &&
      (k.toLowerCase().includes("comment") || k.toLowerCase().includes("note")) &&
      typeof entry.value === "string"
    ) {
      noteVal = entry.value;
    }
  }
  return { href, nameVal, noteVal };
}

function parseInstagramRecord(
  entry: unknown,
  idx: number,
  collectionName?: string
): ParsedImportPlace | null {
  if (!entry || typeof entry !== "object") return null;
  const obj = entry as Record<string, unknown>;
  const rawTitle = cleanText(obj.title, 100);
  const stringMap =
    obj.string_map_data && typeof obj.string_map_data === "object"
      ? (obj.string_map_data as Record<string, unknown>)
      : null;

  let href = typeof obj.href === "string" ? obj.href : typeof obj.url === "string" ? obj.url : undefined;
  let mapName: string | undefined;
  let mapNote: string | undefined;
  if (stringMap) {
    const extracted = extractIgStringMapHref(stringMap);
    href = href || extracted.href;
    mapName = cleanText(extracted.nameVal, 100);
    mapNote = cleanText(extracted.noteVal, 240);
  }

  const parsedLink = href ? parseInstagramExportLink(href) : {};
  const handle = parsedLink.handle || (rawTitle && /^[A-Za-z0-9._]{2,30}$/.test(rawTitle) ? rawTitle : undefined);
  const name =
    rawTitle ||
    mapName ||
    (handle ? `@${handle}` : undefined) ||
    (parsedLink.shortcode ? `Instagram Post ${parsedLink.shortcode}` : undefined);

  if (!name) return null;

  return {
    tempId: makeTempId("ig", idx, name),
    name,
    ...(handle ? { instagramHandle: handle } : {}),
    ...(parsedLink.sourceUrl ? { sourceUrl: parsedLink.sourceUrl } : {}),
    ...(mapNote ? { note: mapNote } : {}),
    ...(collectionName ? { collectionName } : {}),
    sourcePlatform: "instagram"
  };
}

export function parseJsonImport(
  rawText: string,
  opts?: { maxItems?: number }
): ParsedImportBundle {
  let data: unknown;
  try {
    data = JSON.parse(rawText);
  } catch {
    return {
      items: [],
      truncatedCount: 0,
      detectedFormat: "invalid_json",
      warnings: ["Invalid JSON file or snippet."]
    };
  }

  if (data && typeof data === "object" && !Array.isArray(data)) {
    const obj = data as Record<string, unknown>;

    // 1. GeoJSON FeatureCollection / Google Takeout Saved Places.json & Reviews.json
    if (obj.type === "FeatureCollection" && Array.isArray(obj.features)) {
      const items: ParsedImportPlace[] = [];
      let isTakeout = false;
      let isReviews = false;
      obj.features.forEach((feat, idx) => {
        if (!feat || typeof feat !== "object") return;
        const f = feat as Record<string, unknown>;
        const props = (f.properties && typeof f.properties === "object"
          ? f.properties
          : {}) as Record<string, unknown>;
        const loc = (props.location && typeof props.location === "object"
          ? props.location
          : props.Location && typeof props.Location === "object"
            ? props.Location
            : {}) as Record<string, unknown>;

        if (props["Google Maps URL"] || props.google_maps_url || props.Location) {
          isTakeout = true;
        }
        if (
          props["Five-star rating"] !== undefined ||
          props.five_star_rating_published !== undefined ||
          props["Review text"] !== undefined ||
          props.review_text !== undefined
        ) {
          isReviews = true;
          isTakeout = true;
        }

        const rawUrl =
          (typeof props["Google Maps URL"] === "string" && props["Google Maps URL"]) ||
          (typeof props.google_maps_url === "string" && props.google_maps_url) ||
          (typeof props.url === "string" && props.url) ||
          (typeof props.URL === "string" && props.URL) ||
          undefined;
        const sourceUrl = sanitizeImportUrl(rawUrl);

        const name =
          cleanText(props.Title, 100) ||
          cleanText(props.title, 100) ||
          cleanText(props.name, 100) ||
          cleanText(props.Name, 100) ||
          cleanText(loc["Business Name"], 100) ||
          cleanText(loc.name, 100);
        if (!name) return;

        const address =
          cleanText(props.address, 160) ||
          cleanText(props.Address, 160) ||
          cleanText(loc.Address, 160) ||
          cleanText(loc.address, 160);
        const neighborhood =
          cleanText(props.neighborhood, 60) ||
          cleanText(props.suburb, 60) ||
          cleanText(props.area, 60);
        const cuisine =
          cleanText(props.cuisine, 50) ||
          cleanText(props.category, 50);
        const rawNote =
          (typeof props["Review text"] === "string" && props["Review text"]) ||
          (typeof props.review_text === "string" && props.review_text) ||
          (typeof props.note === "string" && props.note) ||
          (typeof props.Note === "string" && props.Note) ||
          (typeof props.Comment === "string" && props.Comment) ||
          (typeof props.comment === "string" && props.comment) ||
          (typeof props.tips === "string" && props.tips) ||
          (typeof props.description === "string" && props.description) ||
          undefined;
        const note = stripPersonalGoogleInfo(rawNote, 280);

        const rawRating =
          props["Five-star rating"] ??
          props.five_star_rating_published ??
          props.rating;
        const parsedRatingNum =
          typeof rawRating === "number"
            ? rawRating
            : typeof rawRating === "string" && rawRating.trim()
              ? Number(rawRating.trim())
              : NaN;
        const rating =
          Number.isFinite(parsedRatingNum) &&
          parsedRatingNum >= 1 &&
          parsedRatingNum <= 5
            ? Math.round(parsedRatingNum)
            : undefined;
        const wouldReturn = inferWouldReturnFromRating(rating);
        const visitedAtIso =
          cleanText(props.Published, 40) ||
          cleanText(props.published, 40) ||
          cleanText(props.Updated, 40) ||
          cleanText(props.date, 40);

        let lat: number | undefined;
        let lng: number | undefined;
        const geom = f.geometry as { type?: string; coordinates?: unknown } | undefined;
        if (geom?.type === "Point" && Array.isArray(geom.coordinates) && geom.coordinates.length >= 2) {
          const gLng = parseFiniteCoord(geom.coordinates[0]);
          const gLat = parseFiniteCoord(geom.coordinates[1]);
          if (gLat !== undefined && gLng !== undefined && isValidLatLng(gLat, gLng)) {
            lat = gLat;
            lng = gLng;
          }
        }
        if (lat === undefined || lng === undefined) {
          const geoObj =
            (loc["Geo Coordinates"] as Record<string, unknown> | undefined) ??
            (loc.geo_coordinates as Record<string, unknown> | undefined);
          const lLat = parseFiniteCoord(
            geoObj?.Latitude ?? geoObj?.latitude ?? props.lat ?? props.latitude
          );
          const lLng = parseFiniteCoord(
            geoObj?.Longitude ?? geoObj?.longitude ?? props.lng ?? props.longitude
          );
          if (lLat !== undefined && lLng !== undefined && isValidLatLng(lLat, lLng)) {
            lat = lLat;
            lng = lLng;
          }
        }
        if (lat === undefined || lng === undefined) {
          const urlCoords = extractCoordsFromGoogleMapsUrl(sourceUrl);
          if (urlCoords) {
            lat = urlCoords.lat;
            lng = urlCoords.lng;
          }
        }

        const platform: ImportSourcePlatform =
          isTakeout || (sourceUrl && parseGoogleMapsUrl(sourceUrl)) ? "google_maps" : "csv";

        items.push({
          tempId: makeTempId(platform === "google_maps" ? "gmap" : "geo", idx, name),
          name,
          ...(neighborhood ? { neighborhood } : {}),
          ...(cuisine ? { cuisine } : {}),
          ...(address ? { address } : {}),
          ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
          ...(note ? { note } : {}),
          ...(rating !== undefined ? { rating } : {}),
          ...(wouldReturn ? { wouldReturn } : {}),
          ...(visitedAtIso ? { visitedAtIso } : {}),
          ...(isReviews ? { visitCount: 1, recordKind: "visited" as const } : { recordKind: "saved" as const }),
          ...(sourceUrl ? { sourceUrl } : {}),
          sourcePlatform: platform
        });
      });
      return finalizeBundle(
        items,
        isReviews
          ? "google_takeout_reviews_json"
          : isTakeout
            ? "google_takeout_json"
            : "geojson",
        { maxItems: opts?.maxItems }
      );
    }

    // 2. Instagram saved_collections.json
    if (Array.isArray(obj.saved_saved_collections)) {
      const items: ParsedImportPlace[] = [];
      const collectionSet = new Set<string>();
      let currentCollection: string | undefined;

      obj.saved_saved_collections.forEach((rawEntry, idx) => {
        if (!rawEntry || typeof rawEntry !== "object") return;
        const entry = rawEntry as Record<string, unknown>;
        const nested = Array.isArray(entry.items)
          ? entry.items
          : Array.isArray(entry.media)
            ? entry.media
            : null;
        if (nested) {
          const colTitle = cleanText(entry.title, 80) || cleanText(entry.name, 80);
          if (colTitle) collectionSet.add(colTitle);
          nested.forEach((child, cIdx) => {
            const parsed = parseInstagramRecord(child, idx * 100 + cIdx, colTitle);
            if (parsed) items.push(parsed);
          });
          return;
        }

        const stringMap =
          entry.string_map_data && typeof entry.string_map_data === "object"
            ? (entry.string_map_data as Record<string, unknown>)
            : null;
        const extracted = stringMap ? extractIgStringMapHref(stringMap) : {};
        const hasHref = Boolean(extracted.href || typeof entry.href === "string");
        const headerName =
          cleanText(extracted.nameVal, 80) ||
          (!hasHref ? cleanText(entry.title, 80) : undefined);

        if (!hasHref && headerName) {
          currentCollection = headerName;
          collectionSet.add(headerName);
          return;
        }

        if (currentCollection) collectionSet.add(currentCollection);
        const parsed = parseInstagramRecord(entry, idx, currentCollection);
        if (parsed) items.push(parsed);
      });

      const collections = Array.from(collectionSet);
      return finalizeBundle(items, "instagram_saved_collections", {
        collections,
        suggestedTitle: collections.length === 1 ? collections[0] : undefined
      });
    }

    // 3. Instagram saved_posts.json
    if (Array.isArray(obj.saved_saved_media)) {
      const items: ParsedImportPlace[] = [];
      obj.saved_saved_media.forEach((entry, idx) => {
        const parsed = parseInstagramRecord(entry, idx);
        if (parsed) items.push(parsed);
      });
      return finalizeBundle(items, "instagram_saved_posts");
    }

    // 4. TikTok user_data_tiktok.json
    const activity =
      (obj.Activity && typeof obj.Activity === "object"
        ? obj.Activity
        : obj["Likes and Favorites"] && typeof obj["Likes and Favorites"] === "object"
          ? obj["Likes and Favorites"]
          : obj) as Record<string, unknown>;

    const favVideosContainer = activity["Favorite Videos"] as Record<string, unknown> | undefined;
    const favColContainer = activity["Favorite Collection"] as Record<string, unknown> | undefined;
    const favVideoList = Array.isArray(favVideosContainer?.FavoriteVideoList)
      ? favVideosContainer.FavoriteVideoList
      : Array.isArray(obj.FavoriteVideoList)
        ? obj.FavoriteVideoList
        : null;
    const favCollectionList = Array.isArray(favColContainer?.FavoriteCollectionList)
      ? favColContainer.FavoriteCollectionList
      : Array.isArray(obj.FavoriteCollectionList)
        ? obj.FavoriteCollectionList
        : null;

    if (favVideoList || favCollectionList) {
      const items: ParsedImportPlace[] = [];
      const collections = new Set<string>();
      const allEntries = [
        ...(favCollectionList ?? []),
        ...(favVideoList ?? [])
      ];
      allEntries.forEach((rawRow, idx) => {
        if (!rawRow || typeof rawRow !== "object") return;
        const r = rawRow as Record<string, unknown>;
        const rawUrl =
          (typeof r.Link === "string" && r.Link) ||
          (typeof r.link === "string" && r.link) ||
          (typeof r.url === "string" && r.url) ||
          "";
        const tt = parseTikTokImportUrl(rawUrl);
        const safeUrl = tt?.normalizedUrl || sanitizeImportUrl(rawUrl);
        if (!safeUrl) return;
        const colName =
          cleanText(r.CollectionName, 80) ||
          cleanText(r.collectionName, 80) ||
          cleanText(r.Collection, 80);
        if (colName) collections.add(colName);
        const dateLabel = cleanText(r.Date, 40) || cleanText(r.date, 40);
        const titleHint = cleanText(r.Title, 100) || cleanText(r.title, 100);
        const videoSuffix = tt?.kind === "video" ? tt.videoId.slice(-6) : String(idx + 1);
        const name = titleHint || `TikTok Saved #${videoSuffix}`;
        items.push({
          tempId: makeTempId("tt", idx, name),
          name,
          ...(dateLabel ? { note: `Saved on TikTok (${dateLabel})` } : {}),
          ...(colName ? { collectionName: colName } : {}),
          sourceUrl: safeUrl,
          sourcePlatform: "tiktok"
        });
      });
      const colList = Array.from(collections);
      return finalizeBundle(items, "tiktok_export_json", {
        collections: colList,
        suggestedTitle: colList.length === 1 ? colList[0] : undefined,
        maxItems: opts?.maxItems
      });
    }

    // 4b. Google Takeout Semantic Location History (`timelineObjects[].placeVisit`)
    if (Array.isArray(obj.timelineObjects)) {
      const aggregated = new Map<string, ParsedImportPlace>();
      obj.timelineObjects.forEach((entry, idx) => {
        if (!entry || typeof entry !== "object") return;
        const pv = (entry as Record<string, unknown>).placeVisit;
        if (!pv || typeof pv !== "object") return;
        const pvObj = pv as Record<string, unknown>;
        const loc = (pvObj.location && typeof pvObj.location === "object"
          ? pvObj.location
          : {}) as Record<string, unknown>;
        const latE7 = parseFiniteCoord(loc.latitudeE7);
        const lngE7 = parseFiniteCoord(loc.longitudeE7);
        const lat = latE7 !== undefined ? latE7 / 1e7 : parseFiniteCoord(loc.lat ?? loc.latitude);
        const lng = lngE7 !== undefined ? lngE7 / 1e7 : parseFiniteCoord(loc.lng ?? loc.longitude);
        if (lat === undefined || lng === undefined || !isValidLatLng(lat, lng)) {
          return;
        }

        const name = cleanText(loc.name, 100) || "Google Timeline Visit";
        const address = stripPersonalGoogleInfo(
          typeof loc.address === "string" ? loc.address : undefined,
          160
        );
        const dur = (pvObj.duration && typeof pvObj.duration === "object"
          ? pvObj.duration
          : {}) as Record<string, unknown>;
        const visitedAtIso = cleanText(
          dur.startTimestamp ?? dur.startTimestampMs ?? pvObj.timestamp,
          40
        );
        const bucketKey =
          name !== "Google Timeline Visit"
            ? normalizePlaceText(name) || `${lat.toFixed(3)},${lng.toFixed(3)}`
            : `${lat.toFixed(3)},${lng.toFixed(3)}`;
        const existing = aggregated.get(bucketKey);
        if (existing) {
          existing.visitCount = (existing.visitCount ?? 1) + 1;
          if (visitedAtIso && (!existing.visitedAtIso || visitedAtIso > existing.visitedAtIso)) {
            existing.visitedAtIso = visitedAtIso;
          }
          return;
        }
        aggregated.set(bucketKey, {
          tempId: makeTempId("gtl", idx, name),
          name,
          ...(address ? { address } : {}),
          lat,
          lng,
          ...(visitedAtIso ? { visitedAtIso } : {}),
          visitCount: 1,
          recordKind: "visited",
          sourcePlatform: "google_maps"
        });
      });
      return finalizeBundle(
        Array.from(aggregated.values()),
        "google_timeline_json",
        { maxItems: opts?.maxItems }
      );
    }

    // 4c. Android / iOS On-Device Google Timeline (`semanticSegments[].visit`)
    if (Array.isArray(obj.semanticSegments)) {
      const aggregated = new Map<string, ParsedImportPlace>();
      obj.semanticSegments.forEach((seg, idx) => {
        if (!seg || typeof seg !== "object") return;
        const sObj = seg as Record<string, unknown>;
        const visit = (sObj.visit && typeof sObj.visit === "object"
          ? sObj.visit
          : null) as Record<string, unknown> | null;
        if (!visit) return;
        const topCandidate = (visit.topCandidate &&
        typeof visit.topCandidate === "object"
          ? visit.topCandidate
          : {}) as Record<string, unknown>;
        const placeLocation = topCandidate.placeLocation;
        const latLngRaw =
          typeof placeLocation === "string"
            ? placeLocation
            : placeLocation && typeof placeLocation === "object"
              ? (placeLocation as Record<string, unknown>).latLng
              : undefined;
        const coords = parseGoogleLatLngString(latLngRaw);
        if (!coords) return;

        const name =
          cleanText(topCandidate.placeName ?? visit.placeName, 100) ||
          "Google Timeline Visit";
        const visitedAtIso = cleanText(sObj.startTime ?? sObj.endTime, 40);
        const bucketKey =
          name !== "Google Timeline Visit"
            ? normalizePlaceText(name) ||
              `${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}`
            : `${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}`;
        const existing = aggregated.get(bucketKey);
        if (existing) {
          existing.visitCount = (existing.visitCount ?? 1) + 1;
          if (visitedAtIso && (!existing.visitedAtIso || visitedAtIso > existing.visitedAtIso)) {
            existing.visitedAtIso = visitedAtIso;
          }
          return;
        }
        aggregated.set(bucketKey, {
          tempId: makeTempId("gtls", idx, name),
          name,
          lat: coords.lat,
          lng: coords.lng,
          ...(visitedAtIso ? { visitedAtIso } : {}),
          visitCount: 1,
          recordKind: "visited",
          sourcePlatform: "google_maps"
        });
      });
      return finalizeBundle(
        Array.from(aggregated.values()),
        "google_timeline_json",
        { maxItems: opts?.maxItems }
      );
    }
  }

  // 5. Meta 2026 Instagram top-level list export (`label_values` schema)
  if (
    Array.isArray(data) &&
    data.some(
      (entry) =>
        entry &&
        typeof entry === "object" &&
        Array.isArray((entry as Record<string, unknown>).label_values)
    )
  ) {
    const igItems: ParsedImportPlace[] = [];
    const collectionSet = new Set<string>();

    const extractLabelMap = (fields: unknown[]): {
      url?: string;
      caption?: string;
      title?: string;
      name?: string;
      nestedDicts: unknown[];
    } => {
      let url: string | undefined;
      let caption: string | undefined;
      let title: string | undefined;
      let name: string | undefined;
      const nestedDicts: unknown[] = [];
      for (const f of fields) {
        if (!f || typeof f !== "object") continue;
        const field = f as Record<string, unknown>;
        const lbl = field.label;
        const rawVal =
          typeof field.href === "string"
            ? field.href
            : typeof field.value === "string"
              ? field.value
              : undefined;
        if (lbl === "URL" && rawVal && !url) url = rawVal.trim();
        else if (lbl === "Caption" && rawVal && !caption) caption = fixMetaMojibake(rawVal);
        else if (lbl === "Title" && rawVal && !title) title = fixMetaMojibake(rawVal);
        else if (lbl === "Name" && rawVal && !name) name = fixMetaMojibake(rawVal).trim();
        if (Array.isArray(field.dict)) nestedDicts.push(field.dict);
      }
      return { url, caption, title, name, nestedDicts };
    };

    const pushIgEntry = (
      idx: number,
      url: string | undefined,
      title: string | undefined,
      caption: string | undefined,
      collectionName: string | undefined
    ) => {
      if (!url) return;
      const parsedLink = parseInstagramExportLink(url);
      if (!parsedLink.sourceUrl) return;
      const cleanCap = cleanText(caption, 240);
      const cleanTitle = cleanText(title, 100);
      const mentionMatch = `${cleanTitle || ""} ${cleanCap || ""}`.match(
        /@([A-Za-z0-9._]{2,30})/
      );
      const handle = parsedLink.handle || mentionMatch?.[1];
      const firstLine = cleanCap
        ?.split(/[\r\n]+/)[0]
        ?.replace(/^[-•📍🍽️☕🌮🥐🍕🍔🍜✨⭐\s]+/u, "")
        .slice(0, 90)
        .trim();
      const name =
        cleanTitle ||
        (firstLine && firstLine.length >= 2 ? firstLine : undefined) ||
        (handle ? `@${handle}` : undefined) ||
        (parsedLink.shortcode ? `Instagram Post ${parsedLink.shortcode}` : "Instagram Save");
      igItems.push({
        tempId: makeTempId("ig26", idx, name),
        name,
        ...(handle ? { instagramHandle: handle } : {}),
        sourceUrl: parsedLink.sourceUrl,
        ...(cleanCap ? { note: cleanCap } : {}),
        ...(collectionName ? { collectionName } : {}),
        sourcePlatform: "instagram"
      });
    };

    data.forEach((entry, idx) => {
      if (!entry || typeof entry !== "object") return;
      const lvs = (entry as Record<string, unknown>).label_values;
      if (!Array.isArray(lvs)) return;
      const top = extractLabelMap(lvs);
      if (top.url) {
        pushIgEntry(idx, top.url, top.title, top.caption, top.name);
        return;
      }
      if (top.nestedDicts.length > 0) {
        const colName = top.name ? cleanText(top.name, 80) : undefined;
        if (colName) collectionSet.add(colName);
        let subIdx = 0;
        for (const dictContainer of top.nestedDicts) {
          if (!Array.isArray(dictContainer)) continue;
          for (const nestedEntry of dictContainer) {
            if (!nestedEntry || typeof nestedEntry !== "object") continue;
            const sub = (nestedEntry as Record<string, unknown>).dict;
            if (!Array.isArray(sub)) continue;
            const inner = extractLabelMap(sub);
            pushIgEntry(
              idx * 1000 + subIdx,
              inner.url,
              inner.title,
              inner.caption,
              colName
            );
            subIdx += 1;
          }
        }
      }
    });

    const collections = Array.from(collectionSet);
    return finalizeBundle(igItems, "instagram_export_json", {
      collections,
      suggestedTitle: collections.length === 1 ? collections[0] : undefined,
      maxItems: opts?.maxItems
    });
  }

  // 6. Generic JSON array or { places/venues/items: [...] }
  const rawArr = Array.isArray(data)
    ? data
    : data && typeof data === "object"
      ? ((data as Record<string, unknown>).places as unknown[] | undefined) ||
        ((data as Record<string, unknown>).venues as unknown[] | undefined) ||
        ((data as Record<string, unknown>).items as unknown[] | undefined)
      : undefined;

  if (Array.isArray(rawArr)) {
    const items: ParsedImportPlace[] = [];
    rawArr.forEach((raw, idx) => {
      if (typeof raw === "string") {
        const parsed = parseLineAsLoosePlace(raw, idx, "csv");
        if (parsed) items.push(parsed);
        return;
      }
      if (!raw || typeof raw !== "object") return;
      const o = raw as Record<string, unknown>;
      const name = cleanText(o.name ?? o.title ?? o.place ?? o.venue, 100);
      if (!name) return;
      const sourceUrl = sanitizeImportUrl(
        typeof (o.sourceUrl ?? o.url ?? o.googleMapsUrl ?? o.link) === "string"
          ? String(o.sourceUrl ?? o.url ?? o.googleMapsUrl ?? o.link)
          : undefined
      );
      let lat = parseFiniteCoord(o.lat ?? o.latitude);
      let lng = parseFiniteCoord(o.lng ?? o.lon ?? o.longitude);
      if (lat === undefined || lng === undefined || !isValidLatLng(lat, lng)) {
        const urlCoords = extractCoordsFromGoogleMapsUrl(sourceUrl);
        if (urlCoords) {
          lat = urlCoords.lat;
          lng = urlCoords.lng;
        } else {
          lat = undefined;
          lng = undefined;
        }
      }
      const ig = cleanText(o.instagramHandle ?? o.instagram ?? o.handle, 40)?.replace(/^@+/, "");
      items.push({
        tempId: makeTempId("json", idx, name),
        name,
        ...(cleanText(o.neighborhood ?? o.suburb ?? o.area, 60)
          ? { neighborhood: cleanText(o.neighborhood ?? o.suburb ?? o.area, 60) }
          : {}),
        ...(cleanText(o.cuisine ?? o.category, 50)
          ? { cuisine: cleanText(o.cuisine ?? o.category, 50) }
          : {}),
        ...(cleanText(o.address, 160) ? { address: cleanText(o.address, 160) } : {}),
        ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
        ...(cleanText(o.note ?? o.tips ?? o.description, 280)
          ? { note: cleanText(o.note ?? o.tips ?? o.description, 280) }
          : {}),
        ...(ig ? { instagramHandle: ig } : {}),
        ...(sourceUrl ? { sourceUrl } : {}),
        sourcePlatform: "csv"
      });
    });
    return finalizeBundle(items, "json");
  }

  return {
    items: [],
    truncatedCount: 0,
    detectedFormat: "json",
    warnings: ["Unrecognized JSON structure. Try GeoJSON, Google Takeout, Instagram, TikTok, or a JSON array of places."]
  };
}

export function parseInstagramHtmlImport(rawHtml: string): ParsedImportBundle {
  const items: ParsedImportPlace[] = [];
  const anchorRe = /<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let idx = 0;

  for (const m of rawHtml.matchAll(anchorRe)) {
    const parsedLink = parseInstagramExportLink(decodeXmlEntities(m[1]));
    if (!parsedLink.sourceUrl) continue;
    const label = cleanText(stripHtmlTags(m[2]), 100);
    const labelHandle =
      label && /^@?[A-Za-z0-9._]{2,30}$/.test(label)
        ? label.replace(/^@+/, "")
        : undefined;
    const handle = parsedLink.handle || labelHandle;
    const name =
      (label && !/^https?:\/\//i.test(label) ? label : undefined) ||
      (handle ? `@${handle}` : undefined) ||
      (parsedLink.shortcode ? `Instagram Post ${parsedLink.shortcode}` : "Instagram Save");

    items.push({
      tempId: makeTempId("igh", idx, name),
      name,
      ...(handle ? { instagramHandle: handle } : {}),
      sourceUrl: parsedLink.sourceUrl,
      sourcePlatform: "instagram"
    });
    idx += 1;
  }

  return finalizeBundle(items, "instagram_html", {
    warnings:
      items.length === 0
        ? ["No Instagram post or profile links were found in that HTML export."]
        : []
  });
}

export function parseTikTokBatchText(rawText: string): {
  entries: Array<{ url: string; hint?: string }>;
  warnings: string[];
} {
  const lines = rawText.replace(/\r\n?/g, "\n").split("\n");
  const entries: Array<{ url: string; hint?: string }> = [];
  const seen = new Set<string>();
  const warnings: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    // Support TikTok Favorite Videos.txt blocks ("Date: ..." / "Link: https://...")
    if (/^date\s*:/i.test(trimmed)) continue;
    const strippedLine = trimmed.replace(/^link\s*:\s*/i, "");

    const urlMatch = strippedLine.match(/https?:\/\/[^\s,|]+/i);
    if (!urlMatch) continue;
    const tt = parseTikTokImportUrl(urlMatch[0]);
    if (!tt) {
      warnings.push(`Skipped non-TikTok URL: ${urlMatch[0].slice(0, 60)}`);
      continue;
    }
    if (seen.has(tt.normalizedUrl)) continue;
    seen.add(tt.normalizedUrl);

    const hint = cleanText(
      strippedLine
        .replace(urlMatch[0], "")
        .replace(/^[\s\-:|–—]+|[\s\-:|–—]+$/g, ""),
      120
    );
    entries.push({ url: tt.normalizedUrl, ...(hint ? { hint } : {}) });
    if (entries.length >= 150) break;
  }

  return { entries, warnings };
}

export function parseYouTubeBatchText(rawText: string): {
  entries: Array<{ url: string; hint?: string }>;
  warnings: string[];
} {
  const lines = rawText.replace(/\r\n?/g, "\n").split("\n");
  const entries: Array<{ url: string; hint?: string }> = [];
  const seen = new Set<string>();
  const warnings: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const strippedLine = trimmed.replace(/^link\s*:\s*/i, "");
    const urlMatch = strippedLine.match(/https?:\/\/[^\s,|]+/i);
    if (!urlMatch) continue;

    const yt = parseYouTubeImportUrl(urlMatch[0]);
    if (!yt) {
      warnings.push(`Skipped non-YouTube URL: ${urlMatch[0].slice(0, 60)}`);
      continue;
    }
    if (seen.has(yt.normalizedUrl)) continue;
    seen.add(yt.normalizedUrl);

    const hint = cleanText(
      strippedLine
        .replace(urlMatch[0], "")
        .replace(/^[\s\-:|–—]+|[\s\-:|–—]+$/g, ""),
      120
    );
    entries.push({ url: yt.normalizedUrl, ...(hint ? { hint } : {}) });
    if (entries.length >= 150) break;
  }

  return { entries, warnings };
}

export function parseInstagramBatchText(rawText: string): ParsedImportBundle {
  const lines = rawText.replace(/\r\n?/g, "\n").split("\n");
  const items: ParsedImportPlace[] = [];

  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const urlMatch = trimmed.match(/https?:\/\/[^\s,|]+/i);
    if (urlMatch) {
      const parsedLink = parseInstagramExportLink(urlMatch[0]);
      if (!parsedLink.sourceUrl) return;
      const hint = cleanText(
        trimmed
          .replace(urlMatch[0], "")
          .replace(/^[\s\-:|–—]+|[\s\-:|–—]+$/g, ""),
        100
      );
      const name =
        hint ||
        (parsedLink.handle ? `@${parsedLink.handle}` : undefined) ||
        (parsedLink.shortcode ? `Instagram Reel ${parsedLink.shortcode}` : "Instagram Save");
      items.push({
        tempId: makeTempId("ig", idx, name),
        name,
        ...(parsedLink.handle ? { instagramHandle: parsedLink.handle } : {}),
        sourceUrl: parsedLink.sourceUrl,
        sourcePlatform: "instagram"
      });
      return;
    }

    const handleMatch = trimmed.match(/^@([A-Za-z0-9._]{2,30})(?:[\s\-:|–—]+(.+))?$/);
    if (handleMatch) {
      const handle = handleMatch[1];
      const hint = cleanText(handleMatch[2], 100);
      const name = hint || `@${handle}`;
      items.push({
        tempId: makeTempId("ig", idx, name),
        name,
        instagramHandle: handle,
        sourceUrl: `https://www.instagram.com/${handle}/`,
        sourcePlatform: "instagram"
      });
      return;
    }

    const plainName = cleanText(trimmed, 100);
    if (plainName) {
      items.push({
        tempId: makeTempId("ig", idx, plainName),
        name: plainName,
        sourcePlatform: "instagram"
      });
    }
  });

  return finalizeBundle(items, "instagram_text");
}

export function parseImportedFileContent(
  filename: string,
  rawText: string,
  opts?: { maxItems?: number }
): ParsedImportBundle {
  const lower = filename.toLowerCase();
  const trimmed = rawText.trim();

  if (lower.endsWith(".kml") || /<kml\b|<Placemark\b/i.test(trimmed.slice(0, 2000))) {
    return parseKmlImport(rawText, opts);
  }
  if (
    lower.endsWith(".json") ||
    lower.endsWith(".geojson") ||
    trimmed.startsWith("{") ||
    trimmed.startsWith("[")
  ) {
    return parseJsonImport(rawText, opts);
  }
  if (lower.endsWith(".html") || lower.endsWith(".htm") || /<html\b|<a\b[^>]*instagram\.com/i.test(trimmed.slice(0, 2000))) {
    return parseInstagramHtmlImport(rawText);
  }
  if (lower.endsWith(".txt")) {
    const ttBatch = parseTikTokBatchText(rawText);
    if (ttBatch.entries.length > 0) {
      const items: ParsedImportPlace[] = ttBatch.entries.map((entry, idx) => {
        const tt = parseTikTokImportUrl(entry.url);
        const name =
          entry.hint ||
          (tt?.kind === "video"
            ? `${tt.username ? `@${tt.username} ` : ""}TikTok #${tt.videoId.slice(-6)}`
            : "TikTok Saved Video");
        return {
          tempId: makeTempId("tt", idx, name),
          name,
          sourceUrl: entry.url,
          sourcePlatform: "tiktok"
        };
      });
      return finalizeBundle(items, "tiktok_export_txt", {
        warnings: ttBatch.warnings,
        maxItems: opts?.maxItems
      });
    }
    if (/instagram\.com|instagr\.am/i.test(rawText)) {
      return parseInstagramBatchText(rawText);
    }
  }

  return parseCsvImport(rawText, opts);
}

export function normalizePlaceText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function meaningfulTokens(norm: string): string[] {
  return norm
    .split(" ")
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function haversineDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function matchPlaceToAtlas(
  place: Pick<ParsedImportPlace, "name" | "lat" | "lng" | "instagramHandle" | "sourceUrl">,
  venues: AtlasMatchableVenue[],
  opts?: { coordinateMatchRadiusKm?: number }
): { venue: AtlasMatchableVenue; reason: string } | null {
  const dining = venues.filter((v) => v.tier !== "hq" && v.tier !== "precinct");
  const pNorm = normalizePlaceText(place.name);
  const pHandle = place.instagramHandle?.trim().replace(/^@+/, "").toLowerCase();

  // 1. Exact normalized name match
  if (pNorm) {
    for (const v of dining) {
      if (
        normalizePlaceText(v.name) === pNorm ||
        (v.canonical_name && normalizePlaceText(v.canonical_name) === pNorm)
      ) {
        return { venue: v, reason: "Exact name match" };
      }
    }
  }

  // 2. Exact Instagram handle match
  if (pHandle) {
    for (const v of dining) {
      const vHandle = v.instagram_handle?.trim().replace(/^@+/, "").toLowerCase();
      if (vHandle && vHandle === pHandle) {
        return { venue: v, reason: "Instagram handle match" };
      }
    }
  }

  const pTokens = meaningfulTokens(pNorm);

  // 3. Coordinate proximity match
  if (
    typeof place.lat === "number" &&
    typeof place.lng === "number" &&
    isValidLatLng(place.lat, place.lng)
  ) {
    const unnamedRadius = opts?.coordinateMatchRadiusKm ?? 0.025;
    const namedRadius = Math.max(0.045, unnamedRadius);
    let bestGps: { venue: AtlasMatchableVenue; dist: number; tokenHit: boolean } | null = null;
    for (const v of dining) {
      const dist = haversineDistanceKm(place.lat, place.lng, v.lat, v.lng);
      if (dist > namedRadius) continue;
      const vTokens = new Set(meaningfulTokens(normalizePlaceText(v.name)));
      const tokenHit = pTokens.some((t) => t.length >= 3 && vTokens.has(t));
      if (dist <= unnamedRadius || tokenHit) {
        if (!bestGps || dist < bestGps.dist) {
          bestGps = { venue: v, dist, tokenHit };
        }
      }
    }
    if (bestGps) {
      return {
        venue: bestGps.venue,
        reason: bestGps.tokenHit ? "GPS + name match" : "Exact GPS match"
      };
    }
  }

  // 4. Fuzzy containment / Jaccard token overlap (guarded against short generic false positives)
  if (pNorm.length < 4 || pTokens.length === 0) return null;

  let bestFuzzy: { venue: AtlasMatchableVenue; score: number } | null = null;
  const pSet = new Set(pTokens);

  for (const v of dining) {
    const vNorm = normalizePlaceText(v.name);
    const vTokens = meaningfulTokens(vNorm);
    if (vTokens.length === 0) continue;
    const vSet = new Set(vTokens);

    let overlap = 0;
    for (const t of pSet) {
      if (vSet.has(t)) overlap += 1;
    }
    if (overlap === 0) continue;

    const union = pSet.size + vSet.size - overlap;
    const jaccard = union > 0 ? overlap / union : 0;

    // Containment where all tokens of the shorter name appear in the longer name
    const shorterTokens = pTokens.length <= vTokens.length ? pTokens : vTokens;
    const longerSet = pTokens.length <= vTokens.length ? vSet : pSet;
    const allShorterContained = shorterTokens.every((t) => longerSet.has(t));
    const shorterNorm = pNorm.length <= vNorm.length ? pNorm : vNorm;
    const longerNorm = pNorm.length <= vNorm.length ? vNorm : pNorm;

    const strongContainment =
      shorterNorm.length >= 5 &&
      allShorterContained &&
      longerNorm.includes(shorterNorm) &&
      (shorterTokens.length >= 2 || shorterNorm.length >= 6);

    if (strongContainment) {
      const score = 0.8 + 0.2 * jaccard;
      if (!bestFuzzy || score > bestFuzzy.score) {
        bestFuzzy = { venue: v, score };
      }
      continue;
    }

    const hasLongToken = pTokens.some((t) => t.length >= 4 && vSet.has(t));
    if (jaccard >= 0.72 && (overlap >= 2 || hasLongToken)) {
      if (!bestFuzzy || jaccard > bestFuzzy.score) {
        bestFuzzy = { venue: v, score: jaccard };
      }
    }
  }

  return bestFuzzy ? { venue: bestFuzzy.venue, reason: "Fuzzy name match" } : null;
}

export function extractAtlasMentionsFromText(
  text: string,
  venues: AtlasMatchableVenue[]
): AtlasMatchableVenue[] {
  const normText = normalizePlaceText(text);
  if (!normText && !text.includes("@")) return [];

  const mentionedHandles = new Set(
    Array.from(text.matchAll(/@([A-Za-z0-9._]{2,30})/g)).map((m) =>
      m[1].toLowerCase()
    )
  );

  const hits: AtlasMatchableVenue[] = [];
  const seenIds = new Set<string>();

  for (const v of venues) {
    if (v.tier === "hq" || v.tier === "precinct" || seenIds.has(v.id)) continue;
    const vHandle = v.instagram_handle?.trim().replace(/^@+/, "").toLowerCase();
    if (vHandle && mentionedHandles.has(vHandle)) {
      seenIds.add(v.id);
      hits.push(v);
      continue;
    }

    const vNorm = normalizePlaceText(v.name);
    if (vNorm.length >= 5) {
      const wordRe = new RegExp(`(?:^|\\s)${escapeRegExp(vNorm)}(?:$|\\s)`);
      if (wordRe.test(normText)) {
        seenIds.add(v.id);
        hits.push(v);
      }
    }
  }

  return hits;
}

export function resolvePlacesAgainstAtlas(
  places: ParsedImportPlace[],
  venues: AtlasMatchableVenue[]
): ResolvedImportCandidate[] {
  return places.map((place) => {
    const match = matchPlaceToAtlas(place, venues);
    if (!match) return { ...place };
    return {
      ...place,
      matchedVenueId: match.venue.id,
      matchedVenueName: match.venue.name,
      matchedNeighborhood: match.venue.neighborhood,
      matchReason: match.reason,
      lat: place.lat ?? match.venue.lat,
      lng: place.lng ?? match.venue.lng,
      neighborhood: place.neighborhood || match.venue.neighborhood
    };
  });
}

export interface GoogleSavedSyncMatch {
  venueId: string;
  venueName: string;
  neighborhood: string;
  collections: string[];
  note?: string;
  matchReason: string;
}

export interface GoogleVisitedSyncMatch {
  venueId: string;
  venueName: string;
  neighborhood: string;
  rating?: number;
  wouldReturn?: "yes" | "maybe" | "no";
  visitCount: number;
  visitedAtIso?: string;
  note?: string;
  matchReason: string;
  sourceFormat: string;
}

export interface MultiFileGoogleSyncBundle {
  savedMatches: GoogleSavedSyncMatch[];
  visitedMatches: GoogleVisitedSyncMatch[];
  totalParsedItems: number;
  unmatchedCount: number;
  detectedFormats: string[];
  warnings: string[];
}

function inferGoogleCollectionFromFilename(rawName: string): string | undefined {
  const base = rawName
    .split(/[\\/]/)
    .pop()
    ?.replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!base) return undefined;
  if (
    /^(?:saved places|saved|timeline|semantic location history|location history|reviews|takeout|my places)$/i.test(
      base
    )
  ) {
    return undefined;
  }
  return base.slice(0, 60);
}

export function parseMultiFileGoogleImport(
  files: Array<{ name: string; text: string }>,
  venues: AtlasMatchableVenue[]
): MultiFileGoogleSyncBundle {
  const warnings: string[] = [];
  const formatSet = new Set<string>();
  const savedById = new Map<string, GoogleSavedSyncMatch>();
  const visitedById = new Map<string, GoogleVisitedSyncMatch>();
  let totalParsedItems = 0;
  let unmatchedCount = 0;

  if (files.length > MAX_GOOGLE_SYNC_FILES) {
    warnings.push(
      `Processed the first ${MAX_GOOGLE_SYNC_FILES} files (${files.length - MAX_GOOGLE_SYNC_FILES} extra files skipped).`
    );
  }

  for (const file of files.slice(0, MAX_GOOGLE_SYNC_FILES)) {
    const bundle = parseImportedFileContent(file.name, file.text, {
      maxItems: 2500
    });
    if (bundle.detectedFormat) formatSet.add(bundle.detectedFormat);
    for (const w of bundle.warnings) {
      if (!warnings.includes(w)) warnings.push(w);
    }

    const fileCollection =
      bundle.suggestedTitle || inferGoogleCollectionFromFilename(file.name);
    const isTimelineFormat = bundle.detectedFormat === "google_timeline_json";
    const isReviewsFormat =
      bundle.detectedFormat === "google_takeout_reviews_json";

    for (const item of bundle.items) {
      totalParsedItems += 1;
      const match = matchPlaceToAtlas(
        item,
        venues,
        isTimelineFormat ? { coordinateMatchRadiusKm: 0.075 } : undefined
      );
      if (!match) {
        unmatchedCount += 1;
        continue;
      }

      const isVisited =
        item.recordKind === "visited" || isTimelineFormat || isReviewsFormat;

      if (isVisited) {
        const existing = visitedById.get(match.venue.id);
        const addCount = Math.max(1, item.visitCount ?? 1);
        const nextRating =
          item.rating !== undefined &&
          (existing?.rating === undefined || item.rating > existing.rating)
            ? item.rating
            : existing?.rating;
        const nextWouldReturn =
          existing?.wouldReturn ??
          item.wouldReturn ??
          inferWouldReturnFromRating(nextRating);
        const nextVisitedAt =
          item.visitedAtIso &&
          (!existing?.visitedAtIso || item.visitedAtIso > existing.visitedAtIso)
            ? item.visitedAtIso
            : existing?.visitedAtIso;
        visitedById.set(match.venue.id, {
          venueId: match.venue.id,
          venueName: match.venue.name,
          neighborhood: match.venue.neighborhood,
          ...(nextRating !== undefined ? { rating: nextRating } : {}),
          ...(nextWouldReturn ? { wouldReturn: nextWouldReturn } : {}),
          visitCount: (existing?.visitCount ?? 0) + addCount,
          ...(nextVisitedAt ? { visitedAtIso: nextVisitedAt } : {}),
          note: existing?.note || item.note,
          matchReason: existing?.matchReason || match.reason,
          sourceFormat: bundle.detectedFormat
        });
      } else {
        const existing = savedById.get(match.venue.id);
        const cols = new Set(existing?.collections ?? []);
        if (item.collectionName) cols.add(item.collectionName);
        if (fileCollection) cols.add(fileCollection);
        savedById.set(match.venue.id, {
          venueId: match.venue.id,
          venueName: match.venue.name,
          neighborhood: match.venue.neighborhood,
          collections: Array.from(cols),
          note: existing?.note || item.note,
          matchReason: existing?.matchReason || match.reason
        });
      }
    }
  }

  return {
    savedMatches: Array.from(savedById.values()),
    visitedMatches: Array.from(visitedById.values()),
    totalParsedItems,
    unmatchedCount,
    detectedFormats: Array.from(formatSet),
    warnings
  };
}

const YOUTUBE_VIDEO_HOSTS = new Set([
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
  "www.youtube-nocookie.com"
]);

export function extractListVideoFromUrl(
  rawUrl: string | undefined | null,
  meta: {
    placeName: string;
    venueId?: string;
    author?: string;
    caption?: string;
    thumbnailUrl?: string;
  }
): ExtractedListVideo | null {
  if (!rawUrl) return null;
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    return null;
  }

  const placeName = cleanText(meta.placeName, 100) || "Sydney Spot";
  const venueId = meta.venueId ? cleanText(meta.venueId, 80) : undefined;
  const author = meta.author ? cleanText(meta.author, 80) : undefined;
  const caption = meta.caption ? cleanText(meta.caption, 240) : undefined;
  const thumbSafe = sanitizeImportUrl(meta.thumbnailUrl);

  const host = parsed.hostname.toLowerCase();

  if (TIKTOK_HOSTS.has(host)) {
    const tt = parseTikTokImportUrl(parsed.toString());
    if (tt?.kind === "video" && /^\d{10,24}$/.test(tt.videoId)) {
      return {
        ...(venueId ? { venueId } : {}),
        placeName,
        platform: "tiktok",
        externalId: tt.videoId,
        url: tt.normalizedUrl,
        embedUrl: `https://www.tiktok.com/player/v1/${tt.videoId}?description=1&music_info=1`,
        ...(author ? { author } : {}),
        ...(caption ? { caption } : {}),
        ...(thumbSafe ? { thumbnailUrl: thumbSafe } : {})
      };
    }
    return null;
  }

  if (INSTAGRAM_HOSTS.has(host)) {
    const m = parsed.pathname.match(
      /^\/(?:[A-Za-z0-9._]{1,30}\/)?(?:reel|p|tv)\/([A-Za-z0-9_-]{5,20})\/?$/
    );
    if (m) {
      const shortcode = m[1];
      return {
        ...(venueId ? { venueId } : {}),
        placeName,
        platform: "instagram",
        externalId: shortcode,
        url: `https://www.instagram.com/reel/${shortcode}/`,
        embedUrl: `https://www.instagram.com/reel/${shortcode}/embed/`,
        ...(author ? { author } : {}),
        ...(caption ? { caption } : {})
      };
    }
    return null;
  }

  if (YOUTUBE_VIDEO_HOSTS.has(host)) {
    let videoId: string | undefined;
    let isShort = false;
    if (host === "youtu.be") {
      const m = parsed.pathname.match(/^\/([A-Za-z0-9_-]{11})\/?$/);
      videoId = m?.[1];
    } else {
      const vParam = parsed.searchParams.get("v");
      if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) {
        videoId = vParam;
      } else {
        const shortsMatch = parsed.pathname.match(
          /^\/shorts\/([A-Za-z0-9_-]{11})\/?$/
        );
        if (shortsMatch) {
          videoId = shortsMatch[1];
          isShort = true;
        } else {
          const pathMatch = parsed.pathname.match(
            /^\/embed\/([A-Za-z0-9_-]{11})\/?$/
          );
          videoId = pathMatch?.[1];
        }
      }
    }
    if (videoId) {
      return {
        ...(venueId ? { venueId } : {}),
        placeName,
        platform: "youtube",
        externalId: videoId,
        url: isShort
          ? `https://www.youtube.com/shorts/${videoId}`
          : `https://www.youtube.com/watch?v=${videoId}`,
        embedUrl: `https://www.youtube-nocookie.com/embed/${videoId}`,
        ...(author ? { author } : {}),
        ...(caption ? { caption } : {}),
        thumbnailUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`
      };
    }
  }

  return null;
}
