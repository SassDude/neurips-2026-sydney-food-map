import {
  isWithinMelbourneBounds,
  isWithinSydneyBounds,
  MELBOURNE_LANDMARKS,
  SYDNEY_LANDMARKS
} from "./agent-query";
import {
  extractCoordsFromGoogleMapsUrl,
  fixMetaMojibake,
  parseGoogleMapsUrl
} from "./list-import";
import { safeFetchPublicText } from "./ssrf";
import { isAllowedGoogleMapsRedirectHost } from "./url-safety";

export interface ResolvedGooglePlaceLink {
  name?: string;
  address?: string;
  neighborhood?: string;
  city?: "sydney" | "melbourne";
  lat?: number;
  lng?: number;
  resolvedUrl: string;
  sourceKind: "maps_place" | "maps_short_link" | "share_google" | "query_param";
}

export type GooglePlaceTextFetcher = (
  url: string
) => Promise<{ status: number; text: string; finalUrl: string }>;

const BROWSER_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36";

const GENERIC_GOOGLE_TITLE_RE =
  /^(?:google(?:\s+maps|\s+search)?|before you continue.*|sign in.*|redirecting.*)$/i;

const ADDRESS_HINT_RE =
  /\b(?:st|street|rd|road|ave|avenue|ln|lane|pl|place|dr|drive|pde|parade|blvd|boulevard|way|hwy|nsw|vic|australia|sydney|melbourne|haymarket|surry hills|potts point|newtown|darlinghurst|pyrmont|ultimo|fitzroy|collingwood|carlton|richmond|2\d{3}|3\d{3})\b/i;

const SUBURB_LOOKUPS: Array<{
  phrase: string;
  label: string;
  city: "sydney" | "melbourne";
}> = [
  ...Object.entries(SYDNEY_LANDMARKS)
    .filter(
      ([slug]) =>
        ![
          "icc",
          "icc-sydney",
          "syd",
          "sydney",
          "cbd",
          "chinatown"
        ].includes(slug)
    )
    .map(([slug, origin]) => ({
      phrase: slug.replace(/-/g, " "),
      label: origin.label,
      city: "sydney" as const
    })),
  ...Object.entries(MELBOURNE_LANDMARKS)
    .filter(
      ([slug]) =>
        ![
          "melbourne",
          "melb",
          "melbourne-cbd",
          "cbd",
          "chinatown",
          "chinatown-melbourne"
        ].includes(slug)
    )
    .map(([slug, origin]) => ({
      phrase: slug.replace(/-/g, " "),
      label: origin.label,
      city: "melbourne" as const
    }))
].sort((a, b) => b.phrase.length - a.phrase.length);

function decodeBasicHtmlEntities(raw: string): string {
  const decoded = raw
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&apos;|&#x0*27;/gi, "'")
    .replace(/&middot;|&#0*183;|&#x0*b7;/gi, "·");
  return fixMetaMojibake(decoded).replace(/\s+/g, " ").trim();
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanPlaceTitleCandidate(raw: string | undefined): {
  name?: string;
  address?: string;
} {
  if (!raw) return {};
  const cleaned = decodeBasicHtmlEntities(raw)
    .replace(/\s*[-·•|]\s*Google\s+(?:Maps|Search)$/i, "")
    .trim();
  if (
    !cleaned ||
    cleaned.length < 2 ||
    GENERIC_GOOGLE_TITLE_RE.test(cleaned) ||
    /^-?\d+(?:\.\d+)?[,\s]+-?\d+(?:\.\d+)?$/.test(cleaned) ||
    /^https?:\/\//i.test(cleaned)
  ) {
    return {};
  }

  const dotIdx = cleaned.indexOf(" · ");
  if (dotIdx > 0) {
    const left = cleaned.slice(0, dotIdx).trim();
    const right = cleaned.slice(dotIdx + 3).trim();
    if (
      left.length >= 2 &&
      right.length >= 4 &&
      (ADDRESS_HINT_RE.test(right) || right.includes(",") || /^\d+\s+[A-Za-z]/.test(right))
    ) {
      return {
        name: left.slice(0, 90),
        address: right.slice(0, 140)
      };
    }
  }

  return { name: cleaned.slice(0, 90) };
}

function extractMetaContent(html: string, attrName: string, attrVal: string): string | undefined {
  const valRe = escapeRegExp(attrVal);
  const nameRe = escapeRegExp(attrName);
  const m1 = html.match(
    new RegExp(
      `<meta\\b[^>]*\\b${nameRe}=["']${valRe}["'][^>]*\\bcontent=["']([^"']+)["']`,
      "i"
    )
  );
  if (m1?.[1]) return m1[1];
  const m2 = html.match(
    new RegExp(
      `<meta\\b[^>]*\\bcontent=["']([^"']+)["'][^>]*\\b${nameRe}=["']${valRe}["']`,
      "i"
    )
  );
  return m2?.[1];
}

function extractCanonicalHref(html: string): string | undefined {
  const m1 = html.match(
    /<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["']([^"']+)["']/i
  );
  if (m1?.[1]) return decodeBasicHtmlEntities(m1[1]);
  const m2 = html.match(
    /<link\b[^>]*\bhref=["']([^"']+)["'][^>]*\brel=["']canonical["']/i
  );
  return m2?.[1] ? decodeBasicHtmlEntities(m2[1]) : undefined;
}

function inferCityFromCoordsOrAddress(
  lat: number | undefined,
  lng: number | undefined,
  address: string | undefined
): "sydney" | "melbourne" | undefined {
  if (lat !== undefined && lng !== undefined) {
    if (isWithinSydneyBounds(lat, lng)) return "sydney";
    if (isWithinMelbourneBounds(lat, lng)) return "melbourne";
  }
  if (address) {
    if (
      /\b(?:nsw|sydney|haymarket|surry hills|potts point|darlinghurst|pyrmont|ultimo|newtown|marrickville|chippendale|redfern|glebe|circular quay|barangaroo|parramatta)\b/i.test(
        address
      )
    ) {
      return "sydney";
    }
    if (
      /\b(?:vic|victoria|melbourne|fitzroy|collingwood|carlton|richmond|south yarra|prahran|footscray|brunswick|st kilda)\b/i.test(
        address
      )
    ) {
      return "melbourne";
    }
  }
  return undefined;
}

function inferNeighborhoodFromAddress(
  address: string | undefined,
  preferredCity?: "sydney" | "melbourne"
): string | undefined {
  if (!address) return undefined;
  const clean = address.toLowerCase().replace(/['’`]/g, " ");
  for (const item of SUBURB_LOOKUPS) {
    if (preferredCity && item.city !== preferredCity) continue;
    const re = new RegExp(`(?<![a-z0-9])${escapeRegExp(item.phrase)}(?![a-z0-9])`, "i");
    if (re.test(clean)) return item.label;
  }
  return undefined;
}

export function isSupportedGooglePlaceLink(rawUrl: string): boolean {
  if (!rawUrl || !rawUrl.trim()) return false;
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl.trim());
  } catch {
    return false;
  }
  if (
    (parsedUrl.protocol !== "https:" && parsedUrl.protocol !== "http:") ||
    parsedUrl.username ||
    parsedUrl.password
  ) {
    return false;
  }
  if (!isAllowedGoogleMapsRedirectHost(parsedUrl.hostname)) {
    return false;
  }
  return parseGoogleMapsUrl(rawUrl) !== null;
}

export function extractPlaceFromGoogleHtml(
  html: string,
  finalUrl: string
): Partial<ResolvedGooglePlaceLink> {
  const finalParsed = parseGoogleMapsUrl(finalUrl);
  let coords =
    (finalParsed && "coords" in finalParsed ? finalParsed.coords : null) ??
    extractCoordsFromGoogleMapsUrl(finalUrl);

  const canonicalHref = extractCanonicalHref(html);
  const canonicalParsed = canonicalHref ? parseGoogleMapsUrl(canonicalHref) : null;
  if (!coords && canonicalHref) {
    coords =
      (canonicalParsed && "coords" in canonicalParsed
        ? canonicalParsed.coords
        : null) ?? extractCoordsFromGoogleMapsUrl(canonicalHref);
  }

  let embeddedPlaceUrl: string | undefined;
  let embeddedPlaceParsed: ReturnType<typeof parseGoogleMapsUrl> = null;
  const unescapedHtml = html.replace(/\\\//g, "/");
  const embeddedMatch = unescapedHtml.match(
    /https:\/\/(?:www\.)?google\.com(?:\.au)?\/maps\/place\/[^\s"'<>\\]+/i
  );
  if (embeddedMatch?.[0]) {
    embeddedPlaceUrl = decodeBasicHtmlEntities(embeddedMatch[0]);
    embeddedPlaceParsed = parseGoogleMapsUrl(embeddedPlaceUrl);
    if (!coords) {
      coords =
        (embeddedPlaceParsed && "coords" in embeddedPlaceParsed
          ? embeddedPlaceParsed.coords
          : null) ?? extractCoordsFromGoogleMapsUrl(embeddedPlaceUrl);
    }
  }

  if (!coords) {
    const htmlPinMatch = html.match(
      /!3d(-?\d{1,3}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/
    );
    if (htmlPinMatch) {
      const lat = Number(htmlPinMatch[1]);
      const lng = Number(htmlPinMatch[2]);
      if (
        Number.isFinite(lat) &&
        Number.isFinite(lng) &&
        lat >= -90 &&
        lat <= 90 &&
        lng >= -180 &&
        lng <= 180 &&
        !(lat === 0 && lng === 0)
      ) {
        coords = { lat, lng };
      }
    }
  }

  const ogTitleRaw = extractMetaContent(html, "property", "og:title");
  const ogParsed = cleanPlaceTitleCandidate(ogTitleRaw);

  const titleMatch = html.match(/<title[^>]*>([^<]+)<\/title>/i);
  const titleParsed = cleanPlaceTitleCandidate(titleMatch?.[1]);

  let searchQueryName: string | undefined;
  const searchHrefMatches = Array.from(
    html.matchAll(
      /href=["']((?:https:\/\/(?:www\.)?google\.com(?:\.au)?)?\/search\?[^"']+)["']/gi
    )
  );
  for (const m of searchHrefMatches) {
    try {
      const decodedHref = decodeBasicHtmlEntities(m[1]);
      const u = new URL(decodedHref, "https://www.google.com");
      const q = u.searchParams.get("q");
      const cleanedQ = cleanPlaceTitleCandidate(q ?? undefined);
      if (cleanedQ.name) {
        searchQueryName = cleanedQ.name;
        break;
      }
    } catch {
      // Ignore invalid search links
    }
  }

  const urlPlaceName =
    (finalParsed && "placeName" in finalParsed ? finalParsed.placeName : undefined) ??
    (canonicalParsed && "placeName" in canonicalParsed
      ? canonicalParsed.placeName
      : undefined) ??
    (embeddedPlaceParsed && "placeName" in embeddedPlaceParsed
      ? embeddedPlaceParsed.placeName
      : undefined);

  const name =
    ogParsed.name ??
    titleParsed.name ??
    urlPlaceName ??
    searchQueryName;

  const address = ogParsed.address ?? titleParsed.address;
  const city = inferCityFromCoordsOrAddress(coords?.lat, coords?.lng, address);
  const neighborhood = inferNeighborhoodFromAddress(address, city);
  const resolvedUrl =
    (finalParsed && finalParsed.kind !== "short_link"
      ? finalParsed.normalizedUrl
      : undefined) ??
    (canonicalParsed ? canonicalParsed.normalizedUrl : undefined) ??
    (embeddedPlaceParsed ? embeddedPlaceParsed.normalizedUrl : undefined) ??
    finalUrl;

  return {
    ...(name ? { name: name.slice(0, 90) } : {}),
    ...(address ? { address: address.slice(0, 140) } : {}),
    ...(neighborhood ? { neighborhood } : {}),
    ...(city ? { city } : {}),
    ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
    resolvedUrl
  };
}

export async function resolveGooglePlaceFromUrls(
  urls: string[],
  opts?: { fetchText?: GooglePlaceTextFetcher }
): Promise<ResolvedGooglePlaceLink | null> {
  if (!Array.isArray(urls) || urls.length === 0) return null;

  for (const rawUrl of urls.slice(0, 3)) {
    if (!isSupportedGooglePlaceLink(rawUrl)) continue;
    const parsed = parseGoogleMapsUrl(rawUrl);
    if (!parsed) continue;

    let initialUrlObj: URL;
    try {
      initialUrlObj = new URL(parsed.normalizedUrl);
    } catch {
      continue;
    }
    const initialHost = initialUrlObj.hostname.toLowerCase();
    if (!isAllowedGoogleMapsRedirectHost(initialHost)) continue;

    if (parsed.kind === "place" && parsed.placeName) {
      const sourceKind: ResolvedGooglePlaceLink["sourceKind"] =
        initialUrlObj.pathname.includes("/maps/place/")
          ? "maps_place"
          : "query_param";
      const lat = parsed.coords?.lat;
      const lng = parsed.coords?.lng;
      const city = inferCityFromCoordsOrAddress(lat, lng, undefined);
      return {
        name: parsed.placeName.slice(0, 90),
        ...(city ? { city } : {}),
        ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
        resolvedUrl: parsed.normalizedUrl,
        sourceKind
      };
    }

    if (
      parsed.kind === "short_link" ||
      parsed.kind === "other_maps" ||
      (parsed.kind === "place" && !parsed.placeName)
    ) {
      try {
        const resp = opts?.fetchText
          ? await opts.fetchText(parsed.normalizedUrl)
          : await safeFetchPublicText(parsed.normalizedUrl, {
              timeoutMs: 5000,
              maxBytes: 400_000,
              maxRedirects: 5,
              userAgent: BROWSER_USER_AGENT,
              allowedHostCheck: isAllowedGoogleMapsRedirectHost
            });

        const finalTarget = resp.finalUrl || parsed.normalizedUrl;
        const extracted = extractPlaceFromGoogleHtml(resp.text || "", finalTarget);
        const name =
          extracted.name ??
          ("placeName" in parsed ? parsed.placeName : undefined);
        const parsedCoords = "coords" in parsed ? parsed.coords : null;
        const lat = extracted.lat ?? parsedCoords?.lat;
        const lng = extracted.lng ?? parsedCoords?.lng;

        if (!name && (lat === undefined || lng === undefined)) {
          continue;
        }

        const sourceKind: ResolvedGooglePlaceLink["sourceKind"] =
          initialHost === "share.google" ? "share_google" : "maps_short_link";
        const city =
          extracted.city ??
          inferCityFromCoordsOrAddress(lat, lng, extracted.address);
        const neighborhood =
          extracted.neighborhood ??
          inferNeighborhoodFromAddress(extracted.address, city);

        return {
          ...(name ? { name: name.slice(0, 90) } : {}),
          ...(extracted.address
            ? { address: extracted.address.slice(0, 140) }
            : {}),
          ...(neighborhood ? { neighborhood } : {}),
          ...(city ? { city } : {}),
          ...(lat !== undefined && lng !== undefined ? { lat, lng } : {}),
          resolvedUrl: extracted.resolvedUrl || finalTarget,
          sourceKind
        };
      } catch {
        continue;
      }
    }
  }

  return null;
}
