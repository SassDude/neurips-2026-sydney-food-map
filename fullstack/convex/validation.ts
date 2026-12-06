export const STATIC_MEETUP_CAPACITIES: Record<string, number> = {
  "neurips-board-games-night": 120,
  "blackbird-neurips-warm-up": 120,
  "matcha-monday-neurips": 120,
  "cafe-compute-neurips": 120,
  "morning-coffee-cafe-alma": 120,
  "turing-neurips-after-hours": 120,
  "weights-and-whiskies": 120,
  "training-at-sunset-coogee": 120,
  "sglang-ai-infra-social": 120,
  "prolific-drinks-dinner-rocks": 120,
  "appen-happy-hour-harbour": 120,
  "camp-code-gen-harbour-cruise": 120,
  "prolific-waterfront-night-party": 120,
  "ml-for-systems-happy-hour": 120,
  "the-agent-gala": 120
};

export const KNOWN_STATIC_MEETUP_KEYS = new Set<string>(
  Object.keys(STATIC_MEETUP_CAPACITIES)
);

export const CLAIMABLE_VENUE_IDS = new Set<string>([
  "single-o",
  "sydney-fish-market",
  "ho-jiak-haymarket",
  "bistecca",
  "paramount-coffee-project",
  "firedoor",
  "the-gidley",
  "marrickville-pork-roll-darling-sq",
  "mr-wong",
  "restaurant-hubert",
  "edition-roasters",
  "bornga",
  "ramblin-rascal-tavern",
  "an-an-vietnamese-eatery",
  "reuben-hills",
  "rockpool-bar-grill",
  "gelato-messina",
  "guzman-y-gomez",
  "auvers-haymarket",
  "mr-lam",
  "taste-of-changbai",
  "ice-kirin-bar",
  "don-don",
  "letao",
  "yo-chi",
  "bar-morris",
  "homm-dessert-homme",
  "black-star-pastry",
  "sushi-hub",
  "bellucci-cucina",
  "common-supply",
  "kajiken",
  "thanon-khaosan",
  "tiva-sydney",
  "skittle-lane",
  "sydney-common",
  "hotel-cbd",
  "ace-hotel-sydney-good-chemistry-coffee",
  "old-town-hk-barangaroo",
  "alberto-s-lounge",
  "anita-gelato",
  "malibu-sydney",
  "pellegrino-2000",
  "spice-alley",
  "bar-totti-s-cbd",
  "bourke-street-bakery",
  "mamuki-bake-bar",
  "zushi",
  "balcon-by-tapavino",
  "fishbowl",
  "pool-club-at-ivy",
  "jibbi",
  "lune-croissanterie",
  "the-meat-wine-co",
  "bar-copains",
  "loulou-boulangerie",
  "chophouse",
  "flour-stone",
  "golden-century-crown-sydney",
  "haven",
  "theeca",
  "alfie-s",
  "mapo",
  "banksia-bakehouse",
  "bouillon-l-entrecôte",
  "armorica",
  "yulli-s",
  "fouratefive",
  "the-australian-the-rocks",
  "artificer",
  "shadow-baking",
  "porteño",
  "6head",
  "jinius",
  "iki-dining",
  "cho-cho-san",
  "the-apollo",
  "el-jannah",
  "tokyo-lamington",
  "saint-peter",
  "fiore-bread",
  "hearthe",
  "the-grounds-of-alexandria",
  "frangos",
  "algorithm",
  "the-shop-wine-bar",
  "north-bondi-rsl",
  "little-l-s",
  "cafe-crop",
  "butter-boy",
  "dolce-bakehouse-gelato",
  "gumshara-ramen",
  "emperors-garden-bakery",
  "chat-thai-haymarket",
  "nel-restaurant",
  "bottega-coco",
  "lotus-barangaroo",
  "humble-bakery",
  "brasserie-1930",
  "bills-surry-hills",
  "lode-pies-pastries",
  "fratelli-fresh-darling-harbour",
  "cafe-alma",
  "mumian-dining",
  "nok-nok-thai",
  "noodle-face",
  "bettys-burgers-darling-quarter",
  "champagne-bar-sofitel",
  "planar-darling-quarter",
  "blackbird-cafe",
  "nakano-darling",
  "tan-viet-haymarket",
  "xopp-darling-square",
  "chinta-ria-buddha-love",
  "lilong-darling-square",
  "baia-the-italian",
  "dopa-darling-square",
  "iiko-mazesoba",
  "shortstop-coffee-donuts",
  "banh-mi-district",
  "dae-jang-kum",
  "hansang-haymarket",
  "nicks-seafood",
  "pho-gia-hoi",
  "taste-of-shanghai-world-square",
  "the-plaza-hotel",
  "ni-hao-bar",
  "king-clarence",
  "lal-qila-darling-harbour",
  "mecca-bah",
  "1915-lanzhou-beef-noodles",
  "hustlers-sydney",
  "manjits-wharf",
  "fortress-sydney",
  "belles-hot-chicken-barangaroo",
  "osteria-luna",
  "jimmys-falafel",
  "keg-and-brew-hotel",
  "dean-and-nancy-on-22",
  "neptunes-grotto",
  "cafe-sydney",
  "city-extra",
  "pancakes-on-the-rocks",
  "harrys-cafe-de-wheels",
  "ooshman-waterloo"
]);

export const ALLOWED_EXPANSION_CITIES = [
  "melbourne",
  "tokyo",
  "sf",
  "london",
  "nyc"
] as const;

const APPROVED_SNAPSHOT_EXACT_HOSTS = new Set([
  "places.googleapis.com",
  "upload.wikimedia.org",
  "i.ytimg.com",
  "images.unsplash.com",
  "pbs.twimg.com"
]);

const APPROVED_SNAPSHOT_SUFFIXES = [
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".tiktokcdn-eu.com"
];

const MEDIA_THUMB_SUFFIXES = [
  ".tiktokcdn.com",
  ".tiktokcdn-us.com",
  ".tiktokcdn-eu.com",
  ".muscdn.com",
  ".ibytedtos.com",
  ".byteoversea.com"
];

const MIN_MEETUP_MS = Date.UTC(2026, 0, 1, 0, 0, 0);
const MAX_MEETUP_MS = Date.UTC(2027, 11, 31, 23, 59, 59);

export function cleanBoundedText(
  raw: string | undefined | null,
  maxLen: number,
  fieldLabel: string,
  minLen = 1
): string {
  const cleaned = String(raw ?? "").replace(/[\r\n\t]+/g, " ").trim();
  if (cleaned.length < minLen) {
    throw new Error(`${fieldLabel} must be at least ${minLen} character(s).`);
  }
  return cleaned.slice(0, maxLen);
}

export function validateEmail(raw: unknown): string {
  if (typeof raw !== "string") {
    throw new Error("A valid email address is required.");
  }
  const email = raw.trim().toLowerCase();
  if (email.length < 3 || email.length > 254) {
    throw new Error("Please enter a valid email address.");
  }
  const parts = email.split("@");
  if (parts.length !== 2) {
    throw new Error("Please enter a valid email address.");
  }
  const [local, domain] = parts;
  if (
    !local ||
    local.length > 64 ||
    local.startsWith(".") ||
    local.endsWith(".") ||
    local.includes("..") ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/i.test(local)
  ) {
    throw new Error("Please enter a valid email address.");
  }
  if (!domain || domain.length < 4 || domain.length > 253) {
    throw new Error("Please enter a valid email address.");
  }
  const labels = domain.split(".");
  if (labels.length < 2) {
    throw new Error("Please enter a valid email address.");
  }
  const labelRe = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i;
  for (const label of labels) {
    if (!label || label.length > 63 || !labelRe.test(label)) {
      throw new Error("Please enter a valid email address.");
    }
  }
  const tld = labels[labels.length - 1];
  if (!/^(?:[a-z]{2,63}|xn--[a-z0-9-]{2,59})$/i.test(tld)) {
    throw new Error("Please enter a valid email address.");
  }
  return email;
}

export function deriveIdentityFromUserRecord(
  user: { name?: unknown; email?: unknown } | null
): { displayName: string; handle: string } {
  const email = typeof user?.email === "string" ? user.email.trim() : "";
  const rawName =
    typeof user?.name === "string" && user.name.trim()
      ? user.name.trim()
      : email.split("@")[0] || "Member";
  const displayName = rawName.replace(/[\r\n\t]+/g, " ").trim().slice(0, 48) || "Member";
  const slug = displayName.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 24) || "member";
  return {
    displayName,
    handle: `@${slug}`
  };
}

export function isValidSnapshotImageUrl(raw: string | undefined | null): boolean {
  if (!raw) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith("data:")) {
    return (
      trimmed.length <= 350_000 &&
      /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(trimmed)
    );
  }
  if (trimmed.length > 500) return false;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password) return false;
    const host = u.hostname.toLowerCase();
    if (APPROVED_SNAPSHOT_EXACT_HOSTS.has(host)) return true;
    return APPROVED_SNAPSHOT_SUFFIXES.some((sfx) => host.endsWith(sfx));
  } catch {
    return false;
  }
}

export function validateSnapshotImageUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!isValidSnapshotImageUrl(trimmed)) {
    throw new Error(
      "Snapshot imageUrl must be a bounded HTTPS approved CDN URL or JPEG/PNG/WEBP data URL."
    );
  }
  return trimmed;
}

export function validateVenueMediaThumbnail(
  raw: string | undefined | null
): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return undefined;
  try {
    const u = new URL(trimmed);
    if (u.protocol !== "https:" || u.username || u.password) return undefined;
    const host = u.hostname.toLowerCase();
    if (host === "i.ytimg.com" || host === "upload.wikimedia.org") return trimmed;
    if (MEDIA_THUMB_SUFFIXES.some((sfx) => host.endsWith(sfx))) return trimmed;
  } catch {
    return undefined;
  }
  return undefined;
}

export function buildCanonicalVenueMedia(
  mediaType: "tiktok_video" | "instagram_reel" | "youtube_video",
  rawExternalId: string,
  rawThumbnailUrl?: string
): {
  externalId: string;
  url: string;
  embedUrl: string;
  thumbnailUrl?: string;
} {
  const externalId = rawExternalId.trim();
  if (mediaType === "tiktok_video") {
    if (!/^\d{10,24}$/.test(externalId)) {
      throw new Error("Invalid TikTok video ID.");
    }
    return {
      externalId,
      url: `https://www.tiktok.com/@tiktok/video/${externalId}`,
      embedUrl: `https://www.tiktok.com/embed/v2/${externalId}`,
      thumbnailUrl: validateVenueMediaThumbnail(rawThumbnailUrl)
    };
  }
  if (mediaType === "instagram_reel") {
    if (!/^[A-Za-z0-9_-]{5,20}$/.test(externalId)) {
      throw new Error("Invalid Instagram reel shortcode.");
    }
    return {
      externalId,
      url: `https://www.instagram.com/reel/${externalId}/`,
      embedUrl: `https://www.instagram.com/reel/${externalId}/embed/`,
      thumbnailUrl: undefined
    };
  }
  if (!/^[A-Za-z0-9_-]{11}$/.test(externalId)) {
    throw new Error("Invalid YouTube video ID.");
  }
  return {
    externalId,
    url: `https://www.youtube.com/watch?v=${externalId}`,
    embedUrl: `https://www.youtube-nocookie.com/embed/${externalId}`,
    thumbnailUrl:
      validateVenueMediaThumbnail(rawThumbnailUrl) ||
      `https://i.ytimg.com/vi/${externalId}/hqdefault.jpg`
  };
}

export function validateStartsAtIso(raw: string): string {
  const trimmed = raw.trim();
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?(?:Z|[+-]\d{2}:\d{2})?$/.test(trimmed)) {
    throw new Error("Meetup startsAtIso must be a valid ISO-8601 timestamp.");
  }
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms) || ms < MIN_MEETUP_MS || ms > MAX_MEETUP_MS) {
    throw new Error("Meetup date must fall within the active 2026-2027 window.");
  }
  return new Date(ms).toISOString();
}

export function validateSeatsTotal(n: number): number {
  if (!Number.isInteger(n) || n < 2 || n > 30) {
    throw new Error("Meetup seatsTotal must be an integer between 2 and 30.");
  }
  return n;
}

export function validateVenueIds(
  ids: string[],
  maxCount = 100,
  allowEmpty = false
): string[] {
  const seen = new Set<string>();
  const clean: string[] = [];
  for (const id of ids) {
    const t = id.trim().slice(0, 80);
    if (!t || seen.has(t)) continue;
    seen.add(t);
    clean.push(t);
    if (clean.length >= maxCount) break;
  }
  if (!allowEmpty && clean.length === 0) {
    throw new Error("Please select at least one venue.");
  }
  return clean;
}

/** Validate and normalize a Google OIDC profile while preserving email_verified. */
export function mapGoogleOAuthProfile(profile: {
  sub?: unknown;
  id?: unknown;
  name?: unknown;
  email?: unknown;
  email_verified?: unknown;
  picture?: unknown;
}): {
  id: string;
  name: string;
  email?: string;
  image?: string;
  emailVerified: boolean;
} {
  const rawId =
    typeof profile.sub === "string" && profile.sub.trim()
      ? profile.sub.trim()
      : typeof profile.id === "string" && profile.id.trim()
        ? profile.id.trim()
        : "";
  if (!rawId) {
    throw new Error("Google profile is missing a valid account subject.");
  }
  const emailVerified = profile.email_verified === true;
  const email =
    typeof profile.email === "string" && profile.email.trim()
      ? validateEmail(profile.email)
      : undefined;
  const rawName =
    typeof profile.name === "string" && profile.name.trim()
      ? profile.name
      : "Member";
  const name = cleanBoundedText(rawName, 80, "Display name", 1);
  let image: string | undefined;
  if (typeof profile.picture === "string" && profile.picture.trim()) {
    try {
      const parsed = new URL(profile.picture.trim());
      if (parsed.protocol === "https:" && !parsed.username && !parsed.password) {
        image = parsed.toString().slice(0, 500);
      }
    } catch {
      image = undefined;
    }
  }
  return {
    id: rawId,
    name,
    ...(email ? { email } : {}),
    ...(image ? { image } : {}),
    emailVerified
  };
}

const COMMUNITY_COORDINATE_BOUNDS: Record<
  string,
  { minLat: number; maxLat: number; minLng: number; maxLng: number }
> = {
  sydney: { minLat: -34.25, maxLat: -33.5, minLng: 150.7, maxLng: 151.45 },
  melbourne: { minLat: -38.1, maxLat: -37.55, minLng: 144.65, maxLng: 145.35 },
  tokyo: { minLat: 35.45, maxLat: 35.9, minLng: 139.45, maxLng: 140.0 },
  sf: { minLat: 37.6, maxLat: 37.9, minLng: -122.55, maxLng: -122.3 },
  london: { minLat: 51.3, maxLat: 51.7, minLng: -0.4, maxLng: 0.25 },
  nyc: { minLat: 40.5, maxLat: 40.95, minLng: -74.15, maxLng: -73.7 }
};

/** Validate finite coordinates within the declared community city bounding box. */
export function isValidCommunityCoords(
  city: string,
  lat: number,
  lng: number
): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  const bounds = COMMUNITY_COORDINATE_BOUNDS[city.trim().toLowerCase()];
  if (!bounds) return false;
  return (
    lat >= bounds.minLat &&
    lat <= bounds.maxLat &&
    lng >= bounds.minLng &&
    lng <= bounds.maxLng
  );
}

const COMMUNITY_SOURCE_ALLOWLIST = new Set([
  "instagram.com",
  "tiktok.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "youtu.be",
  "reddit.com",
  "google.com",
  "maps.app.goo.gl",
  "goo.gl",
  "yelp.com",
  "broadsheet.com.au",
  "timeout.com",
  "concreteplayground.com",
  "goodfood.com.au"
]);

const LIST_PLACE_SOURCE_ALLOWLIST = new Set([
  ...COMMUNITY_SOURCE_ALLOWLIST,
  "google.com.au",
  "maps.apple.com",
  "instagr.am",
  "tripadvisor.com",
  "tripadvisor.com.au",
  "foursquare.com",
  "opentable.com",
  "sevenrooms.com",
  "resy.com",
  "tiktokv.com"
]);

const ALLOWED_LIST_PLACE_PLATFORMS = new Set([
  "manual",
  "csv",
  "google_maps",
  "tiktok",
  "instagram",
  "youtube"
] as const);

/** Sanitize imported/custom list place URLs with Google Takeout HTTP->HTTPS upgrade. */
export function sanitizeListPlaceSourceUrl(
  raw: string | undefined | null
): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  let candidate = raw.trim();
  if (/^http:\/\/(?:maps\.google\.com(?:\/|$)|www\.google\.com\/maps(?:\/|$))/i.test(candidate)) {
    candidate = `https://${candidate.slice("http://".length)}`;
  }
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
      return undefined;
    }
    const host = parsed.hostname.toLowerCase();
    for (const domain of LIST_PLACE_SOURCE_ALLOWLIST) {
      if (host === domain || host.endsWith(`.${domain}`)) {
        return parsed.toString().slice(0, 350);
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export interface ValidatedCustomPlace {
  id: string;
  name: string;
  neighborhood?: string;
  cuisine?: string;
  address?: string;
  lat?: number;
  lng?: number;
  note?: string;
  sourceUrl?: string;
  sourcePlatform:
    | "manual"
    | "csv"
    | "google_maps"
    | "tiktok"
    | "instagram"
    | "youtube";
}

/** Validate, bound, sanitize, and deduplicate custom/imported places on user lists. */
export function validateCustomPlaces(
  places: unknown,
  maxCount = 150
): ValidatedCustomPlace[] {
  if (places === undefined || places === null) return [];
  if (!Array.isArray(places)) {
    throw new Error("Custom places must be provided as an array.");
  }

  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const clean: ValidatedCustomPlace[] = [];

  for (let i = 0; i < places.length; i += 1) {
    if (clean.length >= maxCount) break;
    const raw = places[i];
    if (!raw || typeof raw !== "object") continue;
    const obj = raw as Record<string, unknown>;

    const name = cleanBoundedText(
      typeof obj.name === "string" ? obj.name : "",
      100,
      "Place name",
      1
    );
    const nameKey = name.toLowerCase();

    const rawId =
      typeof obj.id === "string" && obj.id.trim()
        ? cleanBoundedText(obj.id, 80, "Place id", 1)
        : `custom-${clean.length + 1}-${nameKey.replace(/[^a-z0-9]/g, "").slice(0, 24) || "spot"}`;

    if (seenIds.has(rawId) || seenNames.has(nameKey)) continue;
    seenIds.add(rawId);
    seenNames.add(nameKey);

    const neighborhood =
      typeof obj.neighborhood === "string" && obj.neighborhood.trim()
        ? cleanBoundedText(obj.neighborhood, 60, "Neighborhood", 1)
        : undefined;
    const cuisine =
      typeof obj.cuisine === "string" && obj.cuisine.trim()
        ? cleanBoundedText(obj.cuisine, 50, "Cuisine", 1)
        : undefined;
    const address =
      typeof obj.address === "string" && obj.address.trim()
        ? cleanBoundedText(obj.address, 160, "Address", 1)
        : undefined;
    const note =
      typeof obj.note === "string" && obj.note.trim()
        ? cleanBoundedText(obj.note, 280, "Note", 1)
        : undefined;

    const rawLat = obj.lat;
    const rawLng = obj.lng;
    const validCoords =
      typeof rawLat === "number" &&
      typeof rawLng === "number" &&
      Number.isFinite(rawLat) &&
      Number.isFinite(rawLng) &&
      rawLat >= -90 &&
      rawLat <= 90 &&
      rawLng >= -180 &&
      rawLng <= 180 &&
      !(rawLat === 0 && rawLng === 0);

    const sourceUrl =
      typeof obj.sourceUrl === "string"
        ? sanitizeListPlaceSourceUrl(obj.sourceUrl)
        : undefined;

    const rawPlatform =
      typeof obj.sourcePlatform === "string" ? obj.sourcePlatform.trim() : "";
    const sourcePlatform = ALLOWED_LIST_PLACE_PLATFORMS.has(
      rawPlatform as ValidatedCustomPlace["sourcePlatform"]
    )
      ? (rawPlatform as ValidatedCustomPlace["sourcePlatform"])
      : "manual";

    clean.push({
      id: rawId,
      name,
      ...(neighborhood ? { neighborhood } : {}),
      ...(cuisine ? { cuisine } : {}),
      ...(address ? { address } : {}),
      ...(validCoords ? { lat: rawLat, lng: rawLng } : {}),
      ...(note ? { note } : {}),
      ...(sourceUrl ? { sourceUrl } : {}),
      sourcePlatform
    });
  }

  return clean;
}

/** Restrict community venue links to HTTPS, credential-free, allowlisted hosts. */
export function sanitizeCommunitySourceUrl(
  raw: string | undefined | null
): string | undefined {
  if (!raw || !raw.trim()) return undefined;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
      return undefined;
    }
    const host = parsed.hostname.toLowerCase();
    for (const domain of COMMUNITY_SOURCE_ALLOWLIST) {
      if (host === domain || host.endsWith(`.${domain}`)) {
        return parsed.toString().slice(0, 300);
      }
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** Normalize and validate Instagram handles (alphanumeric, underscores, interior dots). */
export function cleanInstagramHandle(
  raw: string | undefined | null
): string | undefined {
  if (!raw) return undefined;
  const stripped = raw.trim().replace(/^@+/, "");
  if (!stripped) return undefined;
  if (
    stripped.length > 30 ||
    stripped.includes("..") ||
    !/^[A-Za-z0-9_](?:[A-Za-z0-9._]{0,28}[A-Za-z0-9_])?$/.test(stripped)
  ) {
    throw new Error("Instagram handle contains invalid characters.");
  }
  return stripped;
}

export const KNOWN_SEED_LISTS: Record<
  string,
  { title: string; spotCount: number }
> = {
  "seed-icc-walk": {
    title: "Skip Darling Harbour Tourist Traps (<15m walk from ICC)",
    spotCount: 5
  },
  "seed-steak-jazz": {
    title: "Sydney Basement Steakhouses & Late-Night Jazz",
    spotCount: 5
  }
};

export const KNOWN_SEED_LIST_KEYS = new Set<string>(
  Object.keys(KNOWN_SEED_LISTS)
);

export const ALLOWED_LIST_EXPORT_FORMATS = new Set([
  "kml",
  "csv",
  "google_maps_route",
  "google_maps_links"
] as const);

export type ListExportFormatValue =
  | "kml"
  | "csv"
  | "google_maps_route"
  | "google_maps_links";

export function validateListExportFormat(raw: string): ListExportFormatValue {
  const cleaned = raw.trim();
  if (!ALLOWED_LIST_EXPORT_FORMATS.has(cleaned as ListExportFormatValue)) {
    throw new Error("Unsupported list export format.");
  }
  return cleaned as ListExportFormatValue;
}

export function sanitizeClientExportKey(
  raw: string | undefined | null
): string {
  if (!raw) return "global";
  const cleaned = raw.trim();
  if (!/^[A-Za-z0-9_-]{8,48}$/.test(cleaned)) {
    return "global";
  }
  return cleaned;
}

export interface ValidatedListAttachedVideo {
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

/** Validate, canonicalize, bound, and deduplicate social/video clips attached to user lists. */
export function validateListAttachedVideos(
  rawVideos: unknown,
  maxCount = 60
): ValidatedListAttachedVideo[] {
  if (rawVideos === undefined || rawVideos === null) return [];
  if (!Array.isArray(rawVideos)) {
    throw new Error("Attached videos must be provided as an array.");
  }

  const seen = new Set<string>();
  const clean: ValidatedListAttachedVideo[] = [];

  for (const item of rawVideos) {
    if (clean.length >= maxCount) break;
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;

    const rawPlatform =
      typeof obj.platform === "string" ? obj.platform.trim() : "";
    if (
      rawPlatform !== "tiktok" &&
      rawPlatform !== "instagram" &&
      rawPlatform !== "youtube"
    ) {
      throw new Error("Unsupported attached video platform.");
    }

    const mediaType =
      rawPlatform === "tiktok"
        ? "tiktok_video"
        : rawPlatform === "instagram"
          ? "instagram_reel"
          : "youtube_video";

    const rawExternalId =
      typeof obj.externalId === "string" ? obj.externalId : "";
    const rawThumb =
      typeof obj.thumbnailUrl === "string" ? obj.thumbnailUrl : undefined;
    const canonical = buildCanonicalVenueMedia(
      mediaType,
      rawExternalId,
      rawThumb
    );

    const dedupeKey = `${rawPlatform}:${canonical.externalId}`;
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);

    const placeName = cleanBoundedText(
      typeof obj.placeName === "string" ? obj.placeName : "",
      100,
      "Place name",
      1
    );
    const venueId =
      typeof obj.venueId === "string" && obj.venueId.trim()
        ? cleanBoundedText(obj.venueId, 80, "venueId", 1)
        : undefined;
    const author =
      typeof obj.author === "string" && obj.author.trim()
        ? cleanBoundedText(obj.author, 80, "Author", 1)
        : undefined;
    const caption =
      typeof obj.caption === "string" && obj.caption.trim()
        ? cleanBoundedText(obj.caption, 240, "Caption", 1)
        : undefined;

    const canonicalUrl =
      rawPlatform === "youtube" &&
      typeof obj.url === "string" &&
      obj.url.includes("/shorts/")
        ? `https://www.youtube.com/shorts/${canonical.externalId}`
        : canonical.url;

    clean.push({
      ...(venueId ? { venueId } : {}),
      placeName,
      platform: rawPlatform,
      externalId: canonical.externalId,
      url: canonicalUrl,
      embedUrl: canonical.embedUrl,
      ...(author ? { author } : {}),
      ...(caption ? { caption } : {}),
      ...(canonical.thumbnailUrl ? { thumbnailUrl: canonical.thumbnailUrl } : {})
    });
  }

  return clean;
}
