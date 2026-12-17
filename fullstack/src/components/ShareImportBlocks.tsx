"use client";

import React, { useMemo, useState } from "react";
import type { CitySlug } from "@/lib/cities";
import {
  ACCOUNT_SCOPED_STORAGE_KEYS,
  purgeAccountScopedStorage,
  writeAccountScopedStorage
} from "@/lib/storage-ownership";
import type {
  Venue,
  VenueInstagramReel,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "@/lib/types";
import type { DiningPlatform } from "@/lib/url-safety";
import { usePwaInstall } from "./PwaManager";
import type { SubmitSpotPrefill } from "./SubmitSpotModal";

export interface ParsedSocialApiResponse {
  platform:
    | "tiktok"
    | "instagram"
    | "x"
    | "youtube"
    | DiningPlatform
    | "maps"
    | "web"
    | "place";
  sourceUrl?: string;
  videoId?: string;
  reelShortcode?: string;
  instagramKind?: "reel" | "post";
  youtubeVideoId?: string;
  isShort?: boolean;
  isCollection?: boolean;
  collectionOwner?: string;
  collectionName?: string;
  embedUrl?: string;
  authorName?: string;
  caption?: string;
  thumbnailUrl?: string;
  placeQuery?: string;
  matchedVenueId?: string;
  matchedVenueName?: string;
  matchedVenueCity?: CitySlug;
  suggestedVenues?: Array<{
    id: string;
    name: string;
    neighborhood: string;
    cuisine: string;
    city?: CitySlug;
  }>;
  geocodedCandidate?: {
    city?: CitySlug;
    name: string;
    address: string;
    lat: number;
    lng: number;
  };
  error?: string;
}

export interface ShareMediaEmbed {
  tiktok?: VenueTikTokVideo;
  reel?: VenueInstagramReel;
  youtube?: VenueYouTubeVideo;
}

export type ImportedVenueMediaMap = Record<
  string,
  {
    tiktok?: VenueTikTokVideo[];
    reel?: VenueInstagramReel[];
    youtube?: VenueYouTubeVideo[];
  }
>;

export const IMPORTED_MEDIA_STORAGE_KEY = "wg_imported_media";

export function readLocalImportedMedia(
  expectedOwnerId?: string
): ImportedVenueMediaMap {
  if (typeof window === "undefined") return {};
  try {
    if (expectedOwnerId !== undefined) {
      const storedOwner = window.localStorage.getItem("wg_storage_owner");
      const ownerMatches =
        (expectedOwnerId === "local" &&
          (!storedOwner || storedOwner === "local")) ||
        storedOwner === expectedOwnerId;
      if (!ownerMatches) {
        return {};
      }
    }
    const raw = window.localStorage.getItem(IMPORTED_MEDIA_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object"
      ? (parsed as ImportedVenueMediaMap)
      : {};
  } catch {
    return {};
  }
}

export function appendLocalImportedMedia(
  venueId: string,
  embed: ShareMediaEmbed,
  ownerId = "local",
  storageContext?: { isLive: boolean; authResolved: boolean }
): ImportedVenueMediaMap {
  const isLive = storageContext?.isLive ?? false;
  const authResolved = storageContext?.authResolved ?? true;
  if (isLive && !authResolved) {
    return readLocalImportedMedia(ownerId);
  }
  let existing: ImportedVenueMediaMap = {};
  if (typeof window !== "undefined") {
    try {
      const storedOwner = window.localStorage.getItem("wg_storage_owner");
      const ownerMatches =
        (ownerId === "local" && (!storedOwner || storedOwner === "local")) ||
        storedOwner === ownerId;
      if (ownerMatches) {
        existing = readLocalImportedMedia(ownerId);
      } else {
        purgeAccountScopedStorage(
          window.localStorage,
          ACCOUNT_SCOPED_STORAGE_KEYS
        );
      }
    } catch {
      existing = {};
    }
  }
  if (!embed.tiktok && !embed.reel && !embed.youtube) return existing;

  const current = existing[venueId] || {};
  const nextEntry = {
    tiktok: embed.tiktok
      ? [
          embed.tiktok,
          ...(current.tiktok || []).filter(
            (x) => x.videoId !== embed.tiktok?.videoId
          )
        ]
      : current.tiktok,
    reel: embed.reel
      ? [
          embed.reel,
          ...(current.reel || []).filter(
            (x) => x.shortcode !== embed.reel?.shortcode
          )
        ]
      : current.reel,
    youtube: embed.youtube
      ? [
          embed.youtube,
          ...(current.youtube || []).filter(
            (x) => x.videoId !== embed.youtube?.videoId
          )
        ]
      : current.youtube
  };

  const nextMap: ImportedVenueMediaMap = {
    ...existing,
    [venueId]: nextEntry
  };

  if (typeof window !== "undefined") {
    try {
      writeAccountScopedStorage({
        storage: window.localStorage,
        keys: ACCOUNT_SCOPED_STORAGE_KEYS,
        key: IMPORTED_MEDIA_STORAGE_KEY,
        value: nextMap,
        isLive,
        authResolved,
        userId: ownerId === "local" ? null : ownerId
      });
    } catch {
      // Ignore storage quota errors
    }
  }
  return nextMap;
}

export function buildMediaEmbedFromParsed(
  data: ParsedSocialApiResponse,
  fallbackVenueName?: string
): ShareMediaEmbed {
  const embed: ShareMediaEmbed = {};
  const label = fallbackVenueName || data.matchedVenueName || "Sydney Spot";
  if (data.videoId && data.embedUrl) {
    embed.tiktok = {
      videoId: data.videoId,
      url: data.sourceUrl || data.embedUrl,
      embedUrl: data.embedUrl,
      author: data.authorName || "TikTok Creator",
      caption: data.caption || label,
      thumbnailUrl: data.thumbnailUrl
    };
  } else if (data.reelShortcode && data.embedUrl) {
    const kind = data.instagramKind === "post" ? "post" : "reel";
    embed.reel = {
      shortcode: data.reelShortcode,
      url: data.sourceUrl || data.embedUrl,
      embedUrl: data.embedUrl,
      author: kind === "post" ? "Instagram Post" : "Instagram Reel",
      caption: data.caption || label,
      kind
    };
  } else if (data.youtubeVideoId && data.embedUrl) {
    embed.youtube = {
      videoId: data.youtubeVideoId,
      title: data.caption || label,
      author: data.authorName || "YouTube Creator",
      url: data.sourceUrl || data.embedUrl,
      embedUrl: data.embedUrl,
      thumbnailUrl:
        data.thumbnailUrl ||
        `https://i.ytimg.com/vi/${data.youtubeVideoId}/hqdefault.jpg`,
      ...(data.isShort ? { isShort: true } : {})
    };
  }
  return embed;
}

export function buildSubmitPrefillFromParsed(
  data: ParsedSocialApiResponse | null,
  rawUrl: string,
  note: string,
  title?: string
): SubmitSpotPrefill {
  return {
    city: data?.geocodedCandidate?.city || data?.matchedVenueCity,
    name:
      data?.geocodedCandidate?.name ||
      data?.placeQuery ||
      title ||
      note ||
      "",
    address: data?.geocodedCandidate?.address,
    lat: data?.geocodedCandidate?.lat,
    lng: data?.geocodedCandidate?.lng,
    tips: data?.caption || note || "",
    sourceUrl: data?.sourceUrl || rawUrl || undefined
  };
}

export function formatPlatformBadge(
  platform: ParsedSocialApiResponse["platform"]
): string {
  switch (platform) {
    case "tiktok":
      return "TikTok";
    case "instagram":
      return "Instagram";
    case "youtube":
      return "YouTube";
    case "x":
      return "X Post";
    case "maps":
      return "Maps Pin";
    case "yelp":
      return "Yelp";
    case "zomato":
      return "Zomato";
    case "opentable":
      return "OpenTable";
    case "sevenrooms":
      return "SevenRooms";
    case "resy":
      return "Resy";
    case "nowbookit":
      return "NowBookIt";
    case "tripadvisor":
      return "TripAdvisor";
    case "foursquare":
      return "Foursquare";
    case "web":
      return "Web Link";
    default:
      return "Place Note";
  }
}

export function PhoneDirectShareCard({ compact = false }: { compact?: boolean }) {
  const { isStandalone, isIos, canPromptInstall, promptInstall } = usePwaInstall();
  const [copiedShortcut, setCopiedShortcut] = useState(false);
  const copiedTimerRef = React.useRef<number | null>(null);

  React.useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const shortcutPrefix = "https://wheresgood.food/share?text=";

  const copyShortcutUrl = () => {
    navigator.clipboard
      ?.writeText(shortcutPrefix)
      .then(() => {
        setCopiedShortcut(true);
        if (copiedTimerRef.current !== null) {
          window.clearTimeout(copiedTimerRef.current);
        }
        copiedTimerRef.current = window.setTimeout(() => {
          copiedTimerRef.current = null;
          setCopiedShortcut(false);
        }, 2400);
      })
      .catch(() => {});
  };

  return (
    <div
      className={`rounded-xl border border-line bg-subtle ${
        compact ? "p-3" : "p-3.5"
      } space-y-2 text-[11px]`}
    >
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="font-bold text-ink">
          Save straight from your phone Share Sheet
        </div>
        {isStandalone && (
          <span className="rounded-full bg-matcha-soft border border-matcha-border text-matcha-ink px-2 py-0.5 font-mono text-[10px] font-bold">
            Installed App Active
          </span>
        )}
      </div>

      {!isIos ? (
        <div className="space-y-2">
          {isStandalone ? (
            <p className="text-muted leading-relaxed">
              In TikTok, Instagram, Google Maps, YouTube, or X: tap{" "}
              <strong>Share</strong> and choose <strong>wheresgood</strong> to
              auto-match &amp; save straight here.
            </p>
          ) : canPromptInstall ? (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-muted leading-relaxed flex-1 min-w-[180px]">
                Install the app so <strong>wheresgood</strong> appears directly in
                your Android Share Sheet (save reels &amp; pins in 1 tap).
              </p>
              <button
                type="button"
                onClick={() => void promptInstall()}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2 shrink-0"
              >
                Install App for 1-Tap Share
              </button>
            </div>
          ) : (
            <p className="text-muted leading-relaxed">
              In Chrome menu (⋮) tap <strong>Add to Home screen / Install app</strong>{" "}
              so <strong>wheresgood</strong> appears in your phone&apos;s Share Sheet
              when sharing from TikTok, Instagram, or Maps.
            </p>
          )}
          <details className="pt-1 text-muted">
            <summary className="cursor-pointer font-semibold text-ink hover:text-accent">
              Using an iPhone / iPad? 1-Tap Apple Shortcut setup
            </summary>
            <div className="mt-1.5 space-y-1.5 leading-relaxed">
              <p>
                Enable <em>Show in Share Sheet</em> (URLs &amp; Text) →{" "}
                <em>URL Encode</em> (Shortcut Input) → <em>Open URLs</em> with{" "}
                <code className="text-ink break-all">{shortcutPrefix}</code> +{" "}
                <em>URL Encoded Text</em>.
              </p>
              <button
                type="button"
                onClick={copyShortcutUrl}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
              >
                {copiedShortcut ? "Copied URL prefix!" : "Copy /share URL prefix"}
              </button>
            </div>
          </details>
        </div>
      ) : (
        <div className="space-y-1.5 text-muted leading-relaxed">
          {!isStandalone && (
            <p>
              1) In Safari tap <strong>Share → Add to Home Screen</strong> to
              install the app.
            </p>
          )}
          <p>
            {isStandalone ? "1-Tap" : "2)"} <strong>Apple Shortcut:</strong>{" "}
            Enable <em>Show in Share Sheet</em> (URLs &amp; Text) →{" "}
            <em>URL Encode</em> (Shortcut Input) → <em>Open URLs</em> with{" "}
            <code className="text-ink break-all">{shortcutPrefix}</code> +{" "}
            <em>URL Encoded Text</em>.
          </p>
          <div className="flex items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={copyShortcutUrl}
              className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
            >
              {copiedShortcut ? "Copied URL prefix!" : "Copy /share URL prefix"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export function ShareVenuePicker({
  venues,
  suggestedVenues,
  geocodedCandidate,
  onPickVenue,
  onSubmitMissingSpot,
  busy = false
}: {
  venues: Venue[];
  suggestedVenues?: ParsedSocialApiResponse["suggestedVenues"];
  geocodedCandidate?: ParsedSocialApiResponse["geocodedCandidate"];
  onPickVenue: (venue: Venue) => void;
  onSubmitMissingSpot?: () => void;
  busy?: boolean;
}) {
  const [query, setQuery] = useState("");

  const pickableVenues = useMemo(() => {
    const valid = venues.filter(
      (v) =>
        v.tier !== "hq" &&
        v.tier !== "precinct" &&
        v.business_status !== "CLOSED_PERMANENTLY"
    );
    const q = query.trim().toLowerCase();
    if (!q) return valid.slice(0, 6);
    return valid
      .filter((v) =>
        `${v.name} ${v.neighborhood} ${v.cuisine}`.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [venues, query]);

  const venueById = useMemo(() => {
    const map = new Map<string, Venue>();
    venues.forEach((v) => map.set(v.id, v));
    return map;
  }, [venues]);

  return (
    <div className="rounded-xl border border-line bg-subtle p-3.5 space-y-3">
      {suggestedVenues && suggestedVenues.length > 0 && (
        <div className="space-y-1.5">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
            Suggested Sydney Matches
          </div>
          <div className="flex flex-wrap gap-1.5">
            {suggestedVenues.map((s) => {
              const target = venueById.get(s.id);
              if (!target) return null;
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={busy}
                  onClick={() => onPickVenue(target)}
                  className="btn-press min-h-[44px] sm:min-h-[36px] rounded-full border border-accent/35 bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-accent hover:bg-accent-soft disabled:opacity-50"
                >
                  {s.name} · <span className="text-muted">{s.neighborhood}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="space-y-1.5">
        <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-muted">
          Pick a Sydney Venue to Save &amp; Pin
        </div>
        <input
          type="search"
          value={query}
          aria-label="Search spots to save and pin"
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search Sydney spots (e.g. Single O, Bistecca, Ragazzi)..."
          className="w-full min-h-[44px] rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink"
        />
        <div
          data-modal-scroll="true"
          className="max-h-44 overflow-y-auto overscroll-contain touch-pan-y divide-y divide-line rounded-xl border border-line bg-surface [-webkit-overflow-scrolling:touch]"
        >
          {pickableVenues.length === 0 ? (
            <div className="p-3 text-center text-[11px] text-muted">
              No matching atlas venue yet.
            </div>
          ) : (
            pickableVenues.map((v) => (
              <button
                key={v.id}
                type="button"
                disabled={busy}
                onClick={() => onPickVenue(v)}
                className="w-full min-h-[44px] px-3 py-2 text-left flex items-center justify-between gap-2 text-xs hover:bg-accent-soft/60 disabled:opacity-50"
              >
                <div className="min-w-0">
                  <div className="font-bold text-ink truncate">{v.name}</div>
                  <div className="text-[11px] text-muted truncate">
                    {v.cuisine} · {v.neighborhood}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-accent-soft border border-accent/25 px-2.5 py-0.5 text-[10.5px] font-bold text-accent-ink">
                  Save &amp; Pin
                </span>
              </button>
            ))
          )}
        </div>
      </div>

      {onSubmitMissingSpot && (
        <div className="pt-0.5 flex items-center justify-between gap-2 flex-wrap">
          <span className="text-[11px] text-muted">
            {geocodedCandidate
              ? `Geocoded: ${geocodedCandidate.name} (${geocodedCandidate.address})`
              : "Spot missing from the atlas?"}
          </span>
          <button
            type="button"
            onClick={onSubmitMissingSpot}
            className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-accent/35 bg-accent-soft px-3 py-1.5 text-[11px] font-semibold text-accent-ink hover:border-accent"
          >
            + Submit as New Sydney Spot
          </button>
        </div>
      )}
    </div>
  );
}
