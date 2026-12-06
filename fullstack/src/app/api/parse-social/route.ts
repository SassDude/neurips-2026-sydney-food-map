import { NextResponse } from "next/server";
import { z } from "zod";
import { loadAtlasData } from "@/lib/venues-data";

const BodySchema = z.object({
  url: z.string().url().max(600),
  note: z.string().max(400).optional()
});

interface ParsedSocialResult {
  platform: "tiktok" | "instagram" | "x" | "unknown";
  sourceUrl: string;
  videoId?: string;
  reelShortcode?: string;
  embedUrl?: string;
  authorName?: string;
  caption?: string;
  thumbnailUrl?: string;
  matchedVenueId?: string;
  matchedVenueName?: string;
  geocodedCandidate?: {
    name: string;
    address: string;
    lat: number;
    lng: number;
  };
}

function detectPlatform(url: string): ParsedSocialResult["platform"] {
  const lower = url.toLowerCase();
  if (lower.includes("tiktok.com")) return "tiktok";
  if (lower.includes("instagram.com") || lower.includes("instagr.am")) return "instagram";
  if (lower.includes("x.com") || lower.includes("twitter.com")) return "x";
  return "unknown";
}

function extractTikTokVideoId(url: string): string | undefined {
  const m = url.match(/\/video\/(\d{10,24})/);
  return m?.[1];
}

function extractInstagramShortcode(url: string): string | undefined {
  const m = url.match(/\/(?:reel|p|tv)\/([A-Za-z0-9_-]{5,20})/);
  return m?.[1];
}

export async function POST(request: Request) {
  try {
    const json = await request.json();
    const parsed = BodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Please paste a valid TikTok, Instagram, or X URL." },
        { status: 400 }
      );
    }

    const { url, note } = parsed.data;
    const platform = detectPlatform(url);
    const result: ParsedSocialResult = {
      platform,
      sourceUrl: url
    };

    if (platform === "tiktok") {
      try {
        const oembedResp = await fetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`,
          {
            headers: { "User-Agent": "SydneyTableBot/1.0" },
            signal: AbortSignal.timeout(8000)
          }
        );
        if (oembedResp.ok) {
          const oembed = (await oembedResp.json()) as {
            title?: string;
            author_name?: string;
            thumbnail_url?: string;
            embed_product_id?: string;
          };
          result.caption = oembed.title || note || "";
          result.authorName = oembed.author_name;
          result.thumbnailUrl = oembed.thumbnail_url;
          const vid = oembed.embed_product_id || extractTikTokVideoId(url);
          if (vid) {
            result.videoId = vid;
            result.embedUrl = `https://www.tiktok.com/embed/v2/${vid}`;
          }
        }
      } catch {
        const vid = extractTikTokVideoId(url);
        if (vid) {
          result.videoId = vid;
          result.embedUrl = `https://www.tiktok.com/embed/v2/${vid}`;
        }
      }
    } else if (platform === "instagram") {
      const shortcode = extractInstagramShortcode(url);
      if (shortcode) {
        result.reelShortcode = shortcode;
        result.embedUrl = `https://www.instagram.com/reel/${shortcode}/embed/`;
      }
      result.caption = note || "";
    } else {
      result.caption = note || "";
    }

    // Match against existing 105 curated Sydney venues by name / handle
    const haystack = `${result.caption || ""} ${note || ""} ${url}`.toLowerCase();
    const { venues } = loadAtlasData();
    const matched = venues.find((v) => {
      if (v.tier === "hq" || v.tier === "precinct") return false;
      const nameHit = haystack.includes(v.name.toLowerCase());
      const igHit =
        v.instagram_handle &&
        haystack.includes(v.instagram_handle.replace(/^@/, "").toLowerCase());
      return nameHit || Boolean(igHit);
    });

    if (matched) {
      result.matchedVenueId = matched.id;
      result.matchedVenueName = matched.name;
    } else if (note && note.trim().length >= 3) {
      // Fallback: geocode inside Sydney bounding box via Photon (OpenStreetMap)
      try {
        const q = `${note.trim()} Sydney NSW Australia`;
        const geoResp = await fetch(
          `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=-33.8752&lon=151.1997&limit=1`,
          { signal: AbortSignal.timeout(6000) }
        );
        if (geoResp.ok) {
          const geo = (await geoResp.json()) as {
            features?: Array<{
              geometry: { coordinates: [number, number] };
              properties: { name?: string; street?: string; suburb?: string; city?: string };
            }>;
          };
          const feat = geo.features?.[0];
          if (feat) {
            const [lng, lat] = feat.geometry.coordinates;
            if (lat >= -34.15 && lat <= -33.65 && lng >= 150.85 && lng <= 151.35) {
              const p = feat.properties;
              result.geocodedCandidate = {
                name: p.name || note.trim(),
                address: [p.street, p.suburb || p.city || "Sydney NSW"]
                  .filter(Boolean)
                  .join(", "),
                lat,
                lng
              };
            }
          }
        }
      } catch {
        // Non-fatal geocoder fallback
      }
    }

    return NextResponse.json(result);
  } catch {
    return NextResponse.json(
      { error: "Unable to parse social link right now." },
      { status: 500 }
    );
  }
}
