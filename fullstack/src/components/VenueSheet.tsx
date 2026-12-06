"use client";

import React, { useEffect, useRef, useState } from "react";
import type {
  TriedEntry,
  Venue,
  VenueInstagramReel,
  VenueIntegrationsPayload,
  VenueMediaAttachPayload,
  VenueReviewSnippet,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "@/lib/types";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
import { computeBench } from "@/lib/bench";
import { checkCalendarConflict, type CalendarBusyEvent } from "@/lib/ics";
import {
  formatHourFloat,
  getCityClock,
  getCityOpenStatus,
  getVenueHoursMeta
} from "@/lib/hours";
import {
  buildOpenTableUrl,
  buildResyUrl,
  buildSevenRoomsBookingUrl
} from "@/lib/integrations";
import {
  isSafeEmbedUrl,
  isSafeHttpUrl,
  isSafeProviderUrl,
  parseSocialUrl,
  sanitizePhoneHref,
  toSafeXCitationUrl
} from "@/lib/url-safety";
import { CuisineIcon, HeartIcon, StarIcon } from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";

const BUSY_HOURS_LABELS = [
  "6a", "7a", "8a", "9a", "10a", "11a", "12p", "1p", "2p",
  "3p", "4p", "5p", "6p", "7p", "8p", "9p", "10p"
];

const autoFetchedVenues = new Set<string>();

interface VenueSheetProps {
  venue: Venue | null;
  saved: boolean;
  triedEntry?: TriedEntry;
  verification?: { status: "ok" | "flag"; at: string };
  calendarEvents: CalendarBusyEvent[];
  referralOverrides: { ft: string; ec: string };
  onClose: () => void;
  onToggleSave: (venueId: string) => void;
  onSaveTried: (entry: {
    venueId: string;
    rating: number;
    note: string;
    remove?: boolean;
  }) => void;
  onVerifyVenue?: (venueId: string, status: "ok" | "flag") => void;
  onOpenCalendarSync: () => void;
  onFilterByCreator: (handle: string) => void;
  onAttachMedia: (
    venueId: string,
    payload: VenueMediaAttachPayload,
    targetCityOrOptions?:
      | CitySlug
      | { targetCity?: CitySlug; persist?: boolean }
  ) => void;
  onTrackIntegrationClick?: (provider: string, venue: Venue) => void;
  onHostMeetupAtVenue: (venue: Venue) => void;
}

export function VenueSheet({
  venue,
  saved,
  triedEntry,
  verification,
  calendarEvents,
  referralOverrides,
  onClose,
  onToggleSave,
  onSaveTried,
  onVerifyVenue,
  onOpenCalendarSync,
  onFilterByCreator,
  onAttachMedia,
  onTrackIntegrationClick,
  onHostMeetupAtVenue
}: VenueSheetProps) {
  const [socialUrl, setSocialUrl] = useState("");
  const [embedding, setEmbedding] = useState(false);
  const [autoLoading, setAutoLoading] = useState(false);
  const [mediaFilter, setMediaFilter] = useState<
    "all" | "tiktok" | "instagram" | "youtube"
  >("all");
  const [liveIntegrations, setLiveIntegrations] =
    useState<VenueIntegrationsPayload | null>(null);
  const [integrationsLoading, setIntegrationsLoading] = useState(false);
  const [embedMessage, setEmbedMessage] = useState<string | null>(null);
  const [bookDateTime, setBookDateTime] = useState("2026-12-08T19:00");
  const [bookGuests, setBookGuests] = useState(2);
  const [triedRating, setTriedRating] = useState(triedEntry?.rating ?? 5);
  const [triedNote, setTriedNote] = useState(triedEntry?.note ?? "");
  const [scrubHour, setScrubHour] = useState<{ hr: number; val: number } | null>(
    null
  );

  const sheetRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ startY: number | null; lastDy: number; startT: number }>({
    startY: null,
    lastDy: 0,
    startT: 0
  });

  useEffect(() => {
    setScrubHour(null);
    setMediaFilter("all");
    setTriedRating(triedEntry?.rating ?? 5);
    setTriedNote(triedEntry?.note ?? "");
    if (sheetRef.current) {
      sheetRef.current.style.transform = "";
      sheetRef.current.style.transition = "";
    }
  }, [venue?.id, triedEntry?.rating, triedEntry?.note]);

  useEffect(() => {
    if (!venue) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [venue, onClose]);

  useEffect(() => {
    if (!venue || venue.tier === "hq") return;
    const venueCity = venue.city || "sydney";
    const cacheKey = `${venueCity}:${venue.id}`;
    const hasAllMedia =
      venue.youtube_videos.length > 0 &&
      venue.tiktok_videos.length > 0 &&
      venue.instagram_reels.length > 0;
    if (hasAllMedia || autoFetchedVenues.has(cacheKey)) return;

    let cancelled = false;
    setAutoLoading(true);
    const skipYoutubeParam =
      venue.youtube_videos.length > 0 ? "&skipYoutube=1" : "";
    fetch(
      `/api/venue-media?venueId=${encodeURIComponent(venue.id)}&name=${encodeURIComponent(venue.name)}&neighborhood=${encodeURIComponent(venue.neighborhood)}&city=${encodeURIComponent(venueCity)}${skipYoutubeParam}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            videos?: VenueYouTubeVideo[];
            tiktoks?: VenueTikTokVideo[];
            instagramReels?: VenueInstagramReel[];
            reels?: VenueInstagramReel[];
          } | null
        ) => {
          if (cancelled || !d) return;
          autoFetchedVenues.add(cacheKey);
          const yt = Array.isArray(d.videos) ? d.videos : [];
          const tt = Array.isArray(d.tiktoks) ? d.tiktoks : [];
          const ig = Array.isArray(d.instagramReels)
            ? d.instagramReels
            : Array.isArray(d.reels)
              ? d.reels
              : [];
          if (yt.length > 0 || tt.length > 0 || ig.length > 0) {
            onAttachMedia(
              venue.id,
              {
                ...(yt.length > 0 ? { youtube: yt } : {}),
                ...(tt.length > 0 ? { tiktoks: tt } : {}),
                ...(ig.length > 0 ? { reels: ig } : {})
              },
              { persist: false, targetCity: venueCity }
            );
          }
        }
      )
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAutoLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.id]);

  useEffect(() => {
    if (!venue || venue.tier === "hq" || venue.tier === "precinct") {
      setLiveIntegrations(null);
      return;
    }
    let cancelled = false;
    setLiveIntegrations(null);
    setIntegrationsLoading(true);
    fetch(
      `/api/venue-integrations?venueId=${encodeURIComponent(venue.id)}&dateTime=${encodeURIComponent(bookDateTime)}&covers=${bookGuests}`
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((d: VenueIntegrationsPayload | null) => {
        if (!cancelled && d && d.venueId === venue.id) {
          setLiveIntegrations(d);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIntegrationsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [venue?.id, venue?.tier, bookDateTime, bookGuests]);

  if (!venue) return null;

  const venueCity = venue.city || "sydney";
  const cityCfg = CITY_CONFIGS[venueCity];
  const isClosedPerm = venue.business_status === "CLOSED_PERMANENTLY";
  const openStatus = getCityOpenStatus(venue);
  const hoursMeta = getVenueHoursMeta(venue);
  const cityClock = getCityClock(venueCity);
  const bench = computeBench(venue);
  const slotMs = Date.parse(`${bookDateTime}:00+11:00`);
  const calCheck = Number.isFinite(slotMs)
    ? checkCalendarConflict(calendarEvents, slotMs, 90)
    : { free: true };

  const openTableBookingUrl = buildOpenTableUrl(venue, {
    dateTimeLocal: bookDateTime,
    covers: bookGuests
  });
  const resyBookingUrl = buildResyUrl(venue, {
    dateTimeLocal: bookDateTime,
    covers: bookGuests
  });
  const sevenRoomsBookingUrl = buildSevenRoomsBookingUrl(venue.booking_url, {
    dateTimeLocal: bookDateTime,
    covers: bookGuests
  });
  const hasDedicatedBooking = Boolean(
    isSafeHttpUrl(venue.booking_url) && venue.booking_url
  );
  const directBookUrl =
    sevenRoomsBookingUrl ||
    (hasDedicatedBooking ? venue.booking_url! : openTableBookingUrl);
  const directBookLabel = venue.booking_provider
    ? `Reserve on ${venue.booking_provider}`
    : "Reserve on OpenTable AU";

  const yelpInfo = liveIntegrations?.yelp || venue.integrations?.yelp;
  const zomatoInfo = liveIntegrations?.zomato || venue.integrations?.zomato;
  const fsqInfo = liveIntegrations?.foursquare || venue.integrations?.foursquare;
  const taInfo = liveIntegrations?.tripadvisor || venue.integrations?.tripadvisor;
  const otInfo = liveIntegrations?.opentable || venue.integrations?.opentable;
  const osmInfo = liveIntegrations?.osm || venue.integrations?.osm;

  const mergedReviews: VenueReviewSnippet[] = [...venue.featured_reviews];
  for (const rev of liveIntegrations?.reviews || []) {
    const dup = mergedReviews.some(
      (existing) =>
        existing.source === rev.source &&
        existing.author.toLowerCase() === rev.author.toLowerCase() &&
        existing.snippet.slice(0, 40).toLowerCase() ===
          rev.snippet.slice(0, 40).toLowerCase()
    );
    if (!dup) mergedReviews.push(rev);
  }

  const totalOnPlatformVideos =
    venue.youtube_videos.length +
    venue.tiktok_videos.length +
    venue.instagram_reels.length;

  const tiktokCountLabel =
    venue.tiktok_videos.length > 0
      ? `${venue.tiktok_videos.length} embedded`
      : venue.sources.includes("tiktok")
        ? "Viral buzz"
        : "Search live";

  const igCountLabel =
    venue.instagram_reels.length > 0
      ? `${venue.instagram_reels.length} reels & posts`
      : venue.instagram_handle
        ? `@${venue.instagram_handle}`
        : "Tag feed";

  const handleTouchStart = (e: React.TouchEvent) => {
    if (typeof window !== "undefined" && window.innerWidth >= 640) return;
    dragRef.current = {
      startY: e.touches[0].clientY,
      lastDy: 0,
      startT: Date.now()
    };
    if (sheetRef.current) sheetRef.current.style.transition = "none";
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    const startY = dragRef.current.startY;
    if (startY === null || !sheetRef.current) return;
    const raw = e.touches[0].clientY - startY;
    const dy = raw < 0 ? raw * 0.22 : raw;
    dragRef.current.lastDy = dy;
    sheetRef.current.style.transform = `translate3d(0, ${dy}px, 0)`;
  };

  const handleTouchEnd = () => {
    const { startY, lastDy, startT } = dragRef.current;
    if (startY === null || !sheetRef.current) return;
    const dt = Math.max(1, Date.now() - startT);
    const velocity = lastDy / dt;
    sheetRef.current.style.transition =
      "transform 260ms cubic-bezier(0.32, 0.72, 0, 1)";
    if (lastDy > 95 || (velocity > 0.55 && lastDy > 30)) {
      sheetRef.current.style.transform = "";
      onClose();
    } else {
      sheetRef.current.style.transform = "translate3d(0, 0, 0)";
    }
    dragRef.current.startY = null;
  };

  const handleEmbedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socialUrl.trim()) return;
    setEmbedding(true);
    setEmbedMessage(null);
    try {
      const resp = await fetch("/api/parse-social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: socialUrl.trim(), note: venue.name, city: venueCity })
      });
      const data = await resp.json();
      if (!resp.ok) {
        setEmbedMessage(data.error || "Could not parse link.");
      } else if (
        data.platform === "youtube" &&
        (data.youtubeVideoId || data.videoId) &&
        data.embedUrl
      ) {
        const ytId = data.youtubeVideoId || data.videoId;
        onAttachMedia(venue.id, {
          youtube: [
            {
              videoId: ytId,
              title: data.caption || `${venue.name} Video`,
              author: data.authorName || "YouTube Creator",
              url: data.sourceUrl,
              embedUrl: data.embedUrl,
              thumbnailUrl:
                data.thumbnailUrl ||
                `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
            }
          ]
        });
        setSocialUrl("");
        setMediaFilter("all");
        setEmbedMessage("YouTube video embedded right on this venue card.");
      } else if (data.reelShortcode && data.embedUrl) {
        const kind = data.instagramKind === "post" ? "post" : "reel";
        onAttachMedia(venue.id, {
          reel: {
            shortcode: data.reelShortcode,
            url: data.sourceUrl,
            embedUrl: data.embedUrl,
            author: venue.instagram_handle
              ? `@${venue.instagram_handle}`
              : kind === "post"
                ? "Instagram Post"
                : "Instagram Reel",
            caption:
              data.caption ||
              `${venue.name} ${kind === "post" ? "Post" : "Reel"}`,
            kind
          }
        });
        setSocialUrl("");
        setMediaFilter("all");
        setEmbedMessage(
          kind === "post"
            ? "Instagram Post embedded right on this venue card."
            : "Instagram Reel embedded right on this venue card."
        );
      } else if (data.videoId && data.embedUrl) {
        onAttachMedia(venue.id, {
          tiktok: {
            videoId: data.videoId,
            url: data.sourceUrl || data.embedUrl,
            embedUrl: data.embedUrl,
            author: data.authorName || "TikTok Creator",
            caption: data.caption || `${venue.name} on TikTok`,
            thumbnailUrl: data.thumbnailUrl
          }
        });
        setSocialUrl("");
        setMediaFilter("all");
        setEmbedMessage("TikTok embedded right on this venue card.");
      } else {
        setEmbedMessage(
          "Paste a direct TikTok, Instagram Reel / Post, or YouTube Shorts URL."
        );
      }
    } catch {
      setEmbedMessage("Network error while fetching embed metadata.");
    } finally {
      setEmbedding(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-ink/45 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={venue.name}
    >
      <div
        ref={sheetRef}
        className="relative w-full max-h-[92%] sm:max-h-full sm:h-full sm:max-w-xl overflow-y-auto rounded-t-3xl sm:rounded-none bg-mist shadow-float border-t sm:border-t-0 sm:border-l border-line flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile rubber-band drag handle */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="sm:hidden pt-2.5 pb-1 flex justify-center bg-mist/95 touch-none cursor-grab"
        >
          <div className="h-1 w-10 rounded-full bg-line-strong" />
        </div>

        {/* Sticky Top Header */}
        <div
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-mist/92 backdrop-blur-md px-4 sm:px-5 py-3"
        >
          <div className="flex items-center gap-2 min-w-0">
            <CuisineIcon
              cuisine={venue.cuisine}
              className="w-4 h-4 text-accent shrink-0"
            />
            <span className="truncate text-xs font-semibold text-muted">
              {venue.cuisine} · {venue.neighborhood}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleSave(venue.id)}
              className={`btn-press hidden sm:inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold border ${
                saved
                  ? "bg-accent text-white border-accent"
                  : "bg-surface text-ink border-line hover:border-ink"
              }`}
            >
              <HeartIcon filled={saved} className="w-3.5 h-3.5" />
              {saved ? "Saved" : "Save"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-surface text-ink hover:border-ink"
              aria-label="Close venue details"
            >
              ×
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 pb-24 sm:pb-8 space-y-3.5 flex-1">
          {/* Open / Closed Verification Banner */}
          {isClosedPerm ? (
            <div className="anim-arc-in rounded-xl border border-dashed border-closed-border bg-closed-soft px-4 py-3 text-xs text-closed-ink">
              <p className="font-bold">
                Flagged Closed ({venue.last_verified_label})
              </p>
              <p className="mt-0.5 text-closed-ink/85">
                Our still-open check caught that this location is no longer trading.
              </p>
            </div>
          ) : (
            <div className="anim-arc-in flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
                  openStatus.isOpenNow
                    ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                    : "bg-surface border-line text-muted"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    openStatus.isOpenNow ? "bg-matcha" : "bg-line-strong"
                  }`}
                />
                {openStatus.label}
              </span>
              {venue.hot_30d && (
                <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-1 font-bold text-white">
                  Hot 30d ({venue.recent_30d_mentions} mentions)
                </span>
              )}
              {venue.deal && (
                <span className="inline-flex items-center rounded-full bg-matcha-soft border-[1.5px] border-matcha px-2.5 py-1 font-bold text-matcha-ink">
                  {venue.deal.badge}
                </span>
              )}
            </div>
          )}

          {/* Title & Address */}
          <div className="anim-arc-in">
            <h2 className="font-display text-2xl font-bold tracking-tight text-ink">
              {venue.name}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {venue.address} ·{" "}
              {venue.transit_label || `${venue.walk_min}m walk from ${cityCfg.hubShort}`}
            </p>
          </div>

          {/* Photo Gallery */}
          {venue.photos.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {venue.photos.slice(0, 4).map((photo, idx) => (
                <figure
                  key={`${photo.url}-${idx}`}
                  className={`overflow-hidden rounded-xl border border-line bg-surface ${
                    idx === 0 && venue.photos.length % 2 === 1 ? "col-span-2" : ""
                  }`}
                >
                  <img
                    src={photo.url}
                    alt={photo.caption}
                    className="h-44 w-full object-cover"
                  />
                  <figcaption className="px-2.5 py-1.5 text-[10px] text-muted truncate">
                    {photo.caption}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}

          {/* 4-Metric Scoreboard */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
              <div className="font-mono text-[9.5px] font-bold uppercase text-muted">
                Google Maps
              </div>
              <div className="font-display tabular mt-1 flex items-center gap-1 text-base font-bold text-ink">
                <StarIcon className="w-3.5 h-3.5 text-honey" />
                {venue.google_rating ? venue.google_rating.toFixed(1) : "N/A"}
              </div>
              <div className="text-[10px] text-muted">
                {venue.google_reviews
                  ? `${venue.google_reviews.toLocaleString()} reviews`
                  : venue.google_reviews_label
                    ? `${venue.google_reviews_label} reviews`
                    : "Places sync"}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
              <div className="font-mono text-[9.5px] font-bold uppercase text-muted">
                Sentiment
              </div>
              <div className="font-display tabular mt-1 text-base font-bold text-ink">
                {venue.sentiment_score ? `${venue.sentiment_score}%` : "Tracked"}
              </div>
              <div className="text-[10px] text-muted truncate">
                {venue.sentiment_label || "Verified"}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
              <div className="font-mono text-[9.5px] font-bold uppercase text-muted">
                Videos
              </div>
              <div className="font-display tabular mt-1 text-base font-bold text-ink">
                {totalOnPlatformVideos > 0
                  ? `${totalOnPlatformVideos} live`
                  : venue.citations > 0
                    ? `${venue.citations}x X`
                    : "Live"}
              </div>
              <div className="text-[10px] text-muted truncate">
                {tiktokCountLabel}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-surface p-3 shadow-card">
              <div className="font-mono text-[9.5px] font-bold uppercase text-muted">
                Instagram
              </div>
              <div className="mt-1 text-sm font-bold text-accent truncate">
                {igCountLabel}
              </div>
              <div className="text-[10px] text-muted">
                {venue.citations > 0 ? `${venue.citations}x X recs` : "Direct app"}
              </div>
            </div>
          </div>

          {/* Interactive 17-Hour Opening & Busy Scrubber */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Busyness Scrubber ({cityClock.formattedTime})
              </h3>
              <span className="rounded-full bg-accent-soft border border-accent/25 px-2.5 py-0.5 font-mono text-[10px] font-bold text-accent-ink tabular">
                {scrubHour
                  ? `${formatHourFloat(scrubHour.hr)} · ${
                      scrubHour.val === 0 ? "Closed" : `${scrubHour.val}% busy`
                    }`
                  : `${hoursMeta.verified ? "Verified Hours" : "Typical"} · Hover bar`}
              </span>
            </div>

            <p className="text-xs font-semibold text-ink">{hoursMeta.summary}</p>

            <div>
              <div className="flex items-end gap-1 h-16 pt-2">
                {hoursMeta.busy_bars.map((val, idx) => {
                  const hourNum = 6 + idx;
                  const isNow = hourNum === cityClock.hourInt;
                  const isScrub = scrubHour?.hr === hourNum;
                  const hPct = Math.max(8, val);
                  return (
                    <button
                      key={BUSY_HOURS_LABELS[idx]}
                      type="button"
                      onMouseEnter={() => setScrubHour({ hr: hourNum, val })}
                      onClick={() => setScrubHour({ hr: hourNum, val })}
                      className="flex-1 flex flex-col items-center justify-end h-full px-[1px] cursor-pointer"
                      aria-label={`${BUSY_HOURS_LABELS[idx]}: ${val}% busy`}
                    >
                      <div
                        style={{ height: `${hPct}%` }}
                        className={`anim-bar-grow w-full rounded-t transition ${
                          isScrub || isNow
                            ? "bg-accent"
                            : val >= 85
                              ? "bg-rush"
                              : val > 0
                                ? "bg-line-strong"
                                : "bg-subtle border border-line"
                        }`}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="mt-1 flex justify-between text-[9.5px] font-mono text-muted">
                <span>6a</span>
                <span>9a</span>
                <span>12p</span>
                <span>3p</span>
                <span>6p</span>
                <span>9p</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl bg-rush-soft border border-rush-border px-3 py-2 text-rush-ink">
                <span className="font-bold">Peak rush:</span> {hoursMeta.busy_peak}
              </div>
              <div className="rounded-xl bg-matcha-soft border border-matcha-border px-3 py-2 text-matcha-ink">
                <span className="font-bold">Best walk-in:</span>{" "}
                {hoursMeta.quiet_window}
              </div>
            </div>
          </div>

          {/* Direct Booking & Calendar Availability */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Book a Table &amp; Check Calendar
              </h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold tabular border ${
                  bench.tier === "Must Visit"
                    ? "bg-honey-soft text-honey-ink border-honey-border"
                    : bench.tier === "Need to Try"
                      ? "bg-accent text-white border-accent"
                      : "bg-ink text-white border-ink"
                }`}
              >
                Bench {bench.score}/100 · {bench.tier}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="datetime-local"
                value={bookDateTime}
                onChange={(e) => setBookDateTime(e.target.value)}
                className="rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
              />
              <select
                value={bookGuests}
                onChange={(e) => setBookGuests(Number(e.target.value))}
                className="rounded-xl border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink"
              >
                <option value={1}>1 guest (Solo)</option>
                <option value={2}>2 guests</option>
                <option value={4}>4 guests (Ideal First Table)</option>
                <option value={6}>6 guests (Group)</option>
              </select>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              {calendarEvents.length > 0 ? (
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                    calCheck.free
                      ? "bg-matcha-soft text-matcha-ink border-matcha-border"
                      : "bg-rush-soft text-rush-ink border-rush-border"
                  }`}
                >
                  {calCheck.free
                    ? "Calendar Free at this time"
                    : `Conflict: ${calCheck.conflictTitle}`}
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onOpenCalendarSync}
                  className="text-[11px] font-semibold text-accent underline"
                >
                  Sync .ics calendar to check if you&apos;re free
                </button>
              )}

              <a
                href={directBookUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("booking", venue)}
                className="btn-press rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover"
              >
                {directBookLabel} ({bookGuests})
              </a>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-line text-[11px]">
              <span className="font-mono text-[10px] font-bold uppercase text-muted mr-1">
                Book via:
              </span>
              <a
                href={openTableBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("opentable", venue)}
                className="btn-press rounded-full border border-accent/30 bg-accent-soft px-2.5 py-1 font-semibold text-accent-ink hover:border-accent"
              >
                OpenTable ({bookGuests}p)
              </a>
              <a
                href={resyBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("resy", venue)}
                className="btn-press rounded-full border border-line bg-subtle px-2.5 py-1 font-semibold text-ink hover:border-ink"
              >
                Resy
              </a>
              {hasDedicatedBooking && (
                <a
                  href={sevenRoomsBookingUrl || venue.booking_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("direct_booking", venue)}
                  className="btn-press rounded-full border border-line bg-subtle px-2.5 py-1 font-semibold text-ink hover:border-ink"
                >
                  {venue.booking_provider || "Direct Booking"}
                </a>
              )}
            </div>

            {otInfo?.availableSlots && otInfo.availableSlots.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                <span className="font-mono text-[10px] font-bold uppercase text-matcha-ink">
                  Live OpenTable slots:
                </span>
                {otInfo.availableSlots.map((slot) => (
                  <a
                    key={slot}
                    href={openTableBookingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onTrackIntegrationClick?.("opentable_slot", venue)}
                    className="rounded-lg border border-matcha-border bg-matcha-soft px-2 py-0.5 font-mono text-[10.5px] font-bold text-matcha-ink hover:bg-matcha hover:text-white"
                  >
                    {slot}
                  </a>
                ))}
              </div>
            )}
          </div>

          {/* Tried Passport Tracker */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Have You Tried {venue.name}?
              </h3>
              {triedEntry && (
                <button
                  type="button"
                  onClick={() =>
                    onSaveTried({
                      venueId: venue.id,
                      rating: triedRating,
                      note: triedNote,
                      remove: true
                    })
                  }
                  className="text-[11px] text-muted underline"
                >
                  Remove
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => setTriedRating(n)}
                    className={`btn-press h-8 w-8 rounded-lg border text-xs font-bold ${
                      n <= triedRating
                        ? "bg-honey-soft border-honey text-honey-ink"
                        : "bg-subtle border-line text-muted"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={triedNote}
                onChange={(e) => setTriedNote(e.target.value)}
                placeholder="Quick note (e.g. must order banana bread)"
                className="flex-1 min-w-[140px] rounded-xl border border-line bg-subtle px-3 py-2 text-xs"
              />
              <button
                type="button"
                onClick={() =>
                  onSaveTried({
                    venueId: venue.id,
                    rating: triedRating,
                    note: triedNote
                  })
                }
                className={`btn-press rounded-xl px-3.5 py-2 text-xs font-semibold ${
                  triedEntry
                    ? "bg-matcha text-white hover:bg-matcha-hover"
                    : "bg-ink text-white hover:bg-ink-2"
                }`}
              >
                {triedEntry ? "✓ Update Tried" : "✓ Mark Tried"}
              </button>
            </div>
          </div>

          {/* Direct Action Links */}
          <div className="grid grid-cols-2 gap-2">
            <a
              href={venue.urls.google_maps_exact}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press flex items-center justify-center rounded-xl bg-ink px-3 py-3 text-xs font-semibold text-white hover:bg-ink-2"
            >
              Open in Google Maps
            </a>
            <a
              href={venue.urls.directions_from_here}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press flex items-center justify-center rounded-xl border border-line bg-surface px-3 py-3 text-xs font-semibold text-ink hover:border-ink"
            >
              Walk from Here
            </a>
            <a
              href={venue.urls.instagram_direct}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press flex items-center justify-center rounded-xl border border-accent/25 bg-accent-soft px-3 py-3 text-xs font-semibold text-accent-ink hover:border-accent"
            >
              {venue.instagram_handle
                ? `IG @${venue.instagram_handle}`
                : "Open Instagram"}
            </a>
            <a
              href={venue.urls.tiktok_search}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press flex items-center justify-center rounded-xl border border-line bg-surface px-3 py-3 text-xs font-semibold text-ink hover:border-ink"
            >
              TikTok Places
            </a>
          </div>

          {/* Cross-Platform Ratings, OpenStreetMap Live Info, Editorial Guides & Delivery/Ride */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Cross-Platform Ratings, Delivery &amp; Local Guides
              </h3>
              <span className="font-mono text-[10px] font-semibold text-muted">
                {integrationsLoading
                  ? "Checking Yelp, Zomato, OpenTable & OSM..."
                  : osmInfo
                    ? "OpenStreetMap Data"
                    : "Synced Deep-Links"}
              </span>
            </div>

            {/* 5-Platform Rating & Discovery Tiles */}
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
              <a
                href={
                  isSafeProviderUrl(yelpInfo?.url, ["yelp.com", "yelp.com.au"])
                    ? yelpInfo!.url
                    : venue.urls.yelp_search
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("yelp", venue)}
                className="rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">Yelp AU</span>
                  {yelpInfo?.rating && (
                    <span className="rounded-full bg-honey-soft border border-honey-border px-1.5 py-0.5 text-[10px] font-bold text-honey-ink tabular">
                      {yelpInfo.rating.toFixed(1)}★
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  {yelpInfo?.reviewCount
                    ? `${yelpInfo.reviewCount.toLocaleString()} reviews${yelpInfo.price ? ` · ${yelpInfo.price}` : ""}`
                    : "Reviews & photos →"}
                </div>
              </a>

              <a
                href={openTableBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("opentable", venue)}
                className="rounded-xl border border-accent/25 bg-accent-soft/60 p-2.5 hover:border-accent transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-accent-ink">OpenTable</span>
                  {otInfo?.rating && (
                    <span className="rounded-full bg-surface border border-accent/25 px-1.5 py-0.5 text-[10px] font-bold text-accent-ink tabular">
                      {otInfo.rating.toFixed(1)}★
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-accent-ink/85 truncate">
                  Book {bookGuests}p · {bookDateTime.slice(11, 16)} →
                </div>
              </a>

              <a
                href={
                  isSafeProviderUrl(zomatoInfo?.url, ["zomato.com"])
                    ? zomatoInfo!.url
                    : venue.urls.zomato_search
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("zomato", venue)}
                className="rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">Zomato</span>
                  {zomatoInfo?.rating ? (
                    <span className="rounded-full bg-matcha-soft border border-matcha-border px-1.5 py-0.5 text-[10px] font-bold text-matcha-ink tabular">
                      {zomatoInfo.rating.toFixed(1)}★
                    </span>
                  ) : (
                    <span className="rounded-full bg-surface border border-line px-1.5 py-0.5 text-[9px] font-semibold text-muted">
                      Archive
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  {zomatoInfo?.rating
                    ? `${zomatoInfo.reviewCount || "Rated"} votes`
                    : "Exited AU · global/archive"}
                </div>
              </a>

              <a
                href={
                  isSafeProviderUrl(fsqInfo?.url, ["foursquare.com"])
                    ? fsqInfo!.url
                    : venue.urls.foursquare_search
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("foursquare", venue)}
                className="rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">Foursquare</span>
                  {fsqInfo?.rating && (
                    <span className="rounded-full bg-honey-soft border border-honey-border px-1.5 py-0.5 text-[10px] font-bold text-honey-ink tabular">
                      {fsqInfo.rating.toFixed(1)}/{fsqInfo.maxRating || 10}
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  {fsqInfo?.tastes?.length
                    ? fsqInfo.tastes.slice(0, 2).join(", ")
                    : "City Guide & tips →"}
                </div>
              </a>

              <a
                href={
                  isSafeProviderUrl(taInfo?.url, [
                    "tripadvisor.com",
                    "tripadvisor.com.au"
                  ])
                    ? taInfo!.url
                    : venue.urls.tripadvisor_search
                }
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("tripadvisor", venue)}
                className="rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">TripAdvisor</span>
                  {taInfo?.rating && (
                    <span className="rounded-full bg-matcha-soft border border-matcha-border px-1.5 py-0.5 text-[10px] font-bold text-matcha-ink tabular">
                      {taInfo.rating.toFixed(1)}/5
                    </span>
                  )}
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  {taInfo?.reviewCount
                    ? `${taInfo.reviewCount.toLocaleString()} reviews`
                    : "Traveler rankings →"}
                </div>
              </a>

              <a
                href={resyBookingUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => onTrackIntegrationClick?.("resy", venue)}
                className="rounded-xl border border-line bg-subtle p-2.5 hover:border-ink transition"
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-bold text-ink">Resy</span>
                  <span className="rounded-full bg-surface border border-line px-1.5 py-0.5 text-[9px] font-semibold text-muted">
                    Tables
                  </span>
                </div>
                <div className="mt-1 text-[10.5px] text-muted truncate">
                  Check {bookGuests} seats →
                </div>
              </a>
            </div>

            {/* Live OpenStreetMap Overpass Amenity & Contact Bar */}
            {osmInfo && (
              <div className="rounded-xl border border-matcha-border bg-matcha-soft/50 px-3 py-2.5 space-y-1.5 text-[11px]">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-mono text-[10px] font-bold uppercase text-matcha-ink">
                    OpenStreetMap Tag Info
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    {isSafeHttpUrl(osmInfo.website) &&
                      osmInfo.website!.startsWith("https://") && (() => {
                        let hostLabel = "site";
                        try {
                          hostLabel = new URL(osmInfo.website!).hostname.replace(/^www\./, "");
                        } catch {
                          return null;
                        }
                        return (
                          <a
                            href={osmInfo.website}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() => onTrackIntegrationClick?.("website", venue)}
                            className="font-semibold text-ink underline hover:text-accent"
                          >
                            Website (OSM · {hostLabel})
                          </a>
                        );
                      })()}
                    {sanitizePhoneHref(osmInfo.phone) && (
                      <a
                        href={sanitizePhoneHref(osmInfo.phone)!}
                        onClick={() => onTrackIntegrationClick?.("phone", venue)}
                        className="font-semibold text-ink underline hover:text-accent"
                      >
                        {osmInfo.phone}
                      </a>
                    )}
                    {isSafeProviderUrl(osmInfo.osmUrl, ["openstreetmap.org"]) && (
                      <a
                        href={osmInfo.osmUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-muted underline hover:text-ink"
                      >
                        OSM Map
                      </a>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {osmInfo.openingHours && (
                    <span className="rounded-full bg-surface border border-matcha-border px-2 py-0.5 text-[10px] font-medium text-ink">
                      Hours: {osmInfo.openingHours}
                    </span>
                  )}
                  {osmInfo.wheelchair && osmInfo.wheelchair !== "no" && (
                    <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10px] font-medium text-ink">
                      Wheelchair: {osmInfo.wheelchair}
                    </span>
                  )}
                  {osmInfo.outdoorSeating === "yes" && (
                    <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10px] font-medium text-ink">
                      Outdoor seating
                    </span>
                  )}
                  {osmInfo.takeaway && osmInfo.takeaway !== "no" && (
                    <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10px] font-medium text-ink">
                      Takeaway
                    </span>
                  )}
                  {osmInfo.delivery && osmInfo.delivery !== "no" && (
                    <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10px] font-medium text-ink">
                      Delivery
                    </span>
                  )}
                  {osmInfo.wifi && osmInfo.wifi !== "no" && (
                    <span className="rounded-full bg-surface border border-line px-2 py-0.5 text-[10px] font-medium text-ink">
                      Wi-Fi
                    </span>
                  )}
                  {(osmInfo.dietary || []).map((d) => (
                    <span
                      key={d}
                      className="rounded-full bg-surface border border-matcha-border px-2 py-0.5 text-[10px] font-semibold text-matcha-ink"
                    >
                      {d}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {/* Sydney Editorial Guides + Delivery & Ride Deep-Links */}
            <div className="space-y-1.5 pt-1">
              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-mono text-[10px] font-bold uppercase text-muted mr-0.5">
                  Guides:
                </span>
                <a
                  href={venue.urls.broadsheet_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("broadsheet", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Broadsheet
                </a>
                <a
                  href={venue.urls.goodfood_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("goodfood", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Good Food
                </a>
                <a
                  href={venue.urls.timeout_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("timeout", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Time Out
                </a>
                <a
                  href={venue.urls.concrete_playground_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("concrete_playground", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Concrete Playground
                </a>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-mono text-[10px] font-bold uppercase text-muted mr-0.5">
                  Order / Ride:
                </span>
                <a
                  href={venue.urls.ubereats_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("ubereats", venue)}
                  className="rounded-full border border-matcha-border bg-matcha-soft px-2.5 py-1 font-semibold text-matcha-ink hover:border-matcha"
                >
                  Uber Eats AU
                </a>
                <a
                  href={venue.urls.doordash_search}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("doordash", venue)}
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-semibold text-ink hover:border-ink"
                >
                  DoorDash AU
                </a>
                <a
                  href={venue.urls.uber_ride}
                  target="_blank"
                  rel="noopener noreferrer"
                  onClick={() => onTrackIntegrationClick?.("uber_ride", venue)}
                  className="rounded-full border border-line bg-ink px-2.5 py-1 font-semibold text-white hover:bg-ink-2"
                >
                  Uber Ride Here
                </a>
                <a
                  href={venue.urls.apple_maps}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  Apple Maps
                </a>
                <a
                  href={venue.urls.osm_map}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-full border border-line bg-subtle px-2.5 py-1 font-medium text-ink hover:border-ink"
                >
                  OpenStreetMap
                </a>
              </div>
            </div>
          </div>

          {/* 1-Tap Crowd Verification */}
          {onVerifyVenue && (
            <div className="rounded-2xl border border-line bg-surface px-4 py-3 shadow-card flex items-center justify-between gap-2 flex-wrap">
              <div className="text-xs">
                <strong className="text-ink">Still open &amp; accurate?</strong>
                <span className="block font-mono text-[10px] text-muted">
                  {verification
                    ? verification.status === "ok"
                      ? `Confirmed open by you (${verification.at})`
                      : `Issue flagged (${verification.at})`
                    : "1-tap crowd check"}
                </span>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onVerifyVenue(venue.id, "ok")}
                  className={`btn-press rounded-full px-3 py-1.5 text-xs font-semibold border ${
                    verification?.status === "ok"
                      ? "bg-matcha text-white border-matcha"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  Confirm Open
                </button>
                <button
                  type="button"
                  onClick={() => onVerifyVenue(venue.id, "flag")}
                  className={`btn-press rounded-full px-3 py-1.5 text-xs font-semibold border ${
                    verification?.status === "flag"
                      ? "bg-ink text-white border-ink"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  Flag Issue
                </button>
              </div>
            </div>
          )}

          {/* Deal Card */}
          {venue.deal && (
            <div className="rounded-2xl border-[1.5px] border-matcha bg-surface p-4 shadow-card space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-matcha-ink">
                  {venue.deal.badge}
                </span>
                <span className="rounded-full bg-matcha-soft px-2 py-0.5 text-[10px] font-bold text-matcha-ink border border-matcha-border">
                  Partner Verified
                </span>
              </div>
              <p className="text-xs text-muted leading-relaxed">
                {venue.deal.detail}
              </p>
              <div className="flex flex-wrap gap-2 pt-1">
                {venue.deal.platforms.map((platform) => {
                  const res = getDealReferralUrl(
                    platform,
                    venue.name,
                    venue.deal?.url,
                    platform === "first_table"
                      ? referralOverrides.ft
                      : referralOverrides.ec,
                    venueCity
                  );
                  const safeDealHref = isSafeHttpUrl(res.url) ? res.url : undefined;
                  return safeDealHref ? (
                    <a
                      key={platform}
                      href={safeDealHref}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`btn-press inline-flex items-center rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                        platform === "first_table"
                          ? "bg-matcha text-white hover:bg-matcha-hover"
                          : "bg-matcha-soft text-matcha-ink border-[1.5px] border-matcha"
                      }`}
                    >
                      {platform === "first_table"
                        ? res.isReferralActive
                          ? `First Table · ${HOST_REFERRAL_LABEL}`
                          : `Book on First Table ${cityCfg.name}`
                        : res.isReferralActive
                          ? `EatClub · ${HOST_REFERRAL_LABEL}`
                          : "View Deal on EatClub"}
                    </a>
                  ) : null;
                })}
                <button
                  type="button"
                  onClick={() => onHostMeetupAtVenue(venue)}
                  className="btn-press inline-flex items-center rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink"
                >
                  Host Group Table
                </button>
              </div>
            </div>
          )}

          {/* Auto-pulled Videos + Embedder */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Food Reviews, TikToks &amp; Reels
              </h3>
              <span className="font-mono text-[11px] font-bold text-accent tabular">
                {autoLoading
                  ? "Pulling live videos..."
                  : `${totalOnPlatformVideos} playable`}
              </span>
            </div>

            {venue.tiktok_buzz && (
              <p className="text-xs text-muted leading-relaxed">
                {venue.tiktok_buzz}
              </p>
            )}

            {(() => {
              const safeYt = venue.youtube_videos.filter((v) =>
                isSafeEmbedUrl(v.embedUrl)
              );
              const safeTt = venue.tiktok_videos.filter((v) =>
                isSafeEmbedUrl(v.embedUrl)
              );
              const safeIg = venue.instagram_reels.filter((r) =>
                isSafeEmbedUrl(r.embedUrl)
              );
              const totalSafe = safeYt.length + safeTt.length + safeIg.length;
              const showTt = mediaFilter === "all" || mediaFilter === "tiktok";
              const showIg =
                mediaFilter === "all" || mediaFilter === "instagram";
              const showYt = mediaFilter === "all" || mediaFilter === "youtube";

              const filterPills: Array<{
                id: "all" | "tiktok" | "instagram" | "youtube";
                label: string;
              }> = [
                { id: "all", label: `All (${totalSafe})` },
                ...(safeTt.length > 0
                  ? [{ id: "tiktok" as const, label: `TikTok (${safeTt.length})` }]
                  : []),
                ...(safeIg.length > 0
                  ? [
                      {
                        id: "instagram" as const,
                        label: `Instagram (${safeIg.length})`
                      }
                    ]
                  : []),
                ...(safeYt.length > 0
                  ? [{ id: "youtube" as const, label: `YouTube (${safeYt.length})` }]
                  : [])
              ];

              return (
                <>
                  {totalSafe > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {filterPills.map((pill) => {
                        const active = mediaFilter === pill.id;
                        return (
                          <button
                            key={pill.id}
                            type="button"
                            onClick={() => setMediaFilter(pill.id)}
                            className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
                              active
                                ? "bg-ink text-white"
                                : "border border-line bg-subtle text-muted hover:text-ink"
                            }`}
                          >
                            {pill.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {showTt && safeTt.length > 0 && (
                    <div className="space-y-3">
                      {safeTt.map((v) => {
                        const safePostUrl = isSafeHttpUrl(v.url)
                          ? v.url
                          : undefined;
                        return (
                          <div
                            key={v.videoId}
                            className="overflow-hidden rounded-xl border border-line bg-ink"
                          >
                            <iframe
                              src={v.embedUrl}
                              title={v.caption || `${venue.name} TikTok review`}
                              loading="lazy"
                              sandbox="allow-scripts allow-same-origin allow-presentation"
                              referrerPolicy="no-referrer"
                              className="w-full h-[500px]"
                              allow="encrypted-media; picture-in-picture"
                            />
                            <div className="bg-surface px-3 py-2 flex items-center justify-between gap-2 text-[11px] border-t border-line">
                              <span className="inline-flex items-center gap-1.5 font-medium text-ink truncate">
                                <span className="rounded bg-ink/10 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-ink shrink-0">
                                  TikTok
                                </span>
                                <span className="truncate">
                                  {v.caption || `${venue.name} on TikTok`}
                                </span>
                              </span>
                              {safePostUrl ? (
                                <a
                                  href={safePostUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-accent font-semibold hover:underline shrink-0"
                                >
                                  {v.author || "@tiktok"} ↗
                                </a>
                              ) : (
                                <span className="text-muted shrink-0">
                                  {v.author || "@tiktok"}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {showIg && safeIg.length > 0 && (
                    <div className="space-y-3">
                      {safeIg.map((r) => {
                        const safeReelUrl = isSafeHttpUrl(r.url)
                          ? r.url
                          : undefined;
                        const isPost =
                          r.kind === "post" || r.embedUrl.includes("/p/");
                        return (
                          <div
                            key={r.shortcode}
                            className="overflow-hidden rounded-xl border border-line bg-surface"
                          >
                            <iframe
                              src={r.embedUrl}
                              title={
                                r.caption ||
                                `${venue.name} Instagram ${isPost ? "Post" : "Reel"}`
                              }
                              loading="lazy"
                              sandbox="allow-scripts allow-same-origin allow-presentation"
                              referrerPolicy="no-referrer"
                              className="w-full h-[480px]"
                            />
                            <div className="bg-surface px-3 py-2 flex items-center justify-between gap-2 text-[11px] border-t border-line">
                              <span className="inline-flex items-center gap-1.5 font-medium text-ink truncate">
                                <span className="rounded bg-accent/15 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-accent-ink shrink-0">
                                  {isPost ? "IG Post" : "IG Reel"}
                                </span>
                                <span className="truncate">
                                  {r.caption ||
                                    `${venue.name} ${isPost ? "Post" : "Reel"}`}
                                </span>
                              </span>
                              {safeReelUrl ? (
                                <a
                                  href={safeReelUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-accent font-semibold hover:underline shrink-0"
                                >
                                  {r.author || "Instagram"} ↗
                                </a>
                              ) : (
                                <span className="text-muted shrink-0">
                                  {r.author || "Instagram"}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {showYt && safeYt.length > 0 && (
                    <div className="space-y-3">
                      {safeYt.map((v) => (
                        <div
                          key={v.videoId}
                          className="overflow-hidden rounded-xl border border-line bg-ink"
                        >
                          <iframe
                            src={v.embedUrl}
                            title={v.title}
                            loading="lazy"
                            sandbox="allow-scripts allow-same-origin allow-presentation"
                            referrerPolicy="strict-origin-when-cross-origin"
                            className="w-full aspect-video"
                            allow="accelerometer; autoplay; encrypted-media; gyroscope; picture-in-picture"
                            allowFullScreen
                          />
                          <div className="bg-surface px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                            <span className="inline-flex items-center gap-1.5 font-semibold text-ink truncate">
                              <span className="rounded bg-ink/10 px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase text-ink shrink-0">
                                YouTube
                              </span>
                              <span className="truncate">{v.title}</span>
                            </span>
                            <span className="text-muted shrink-0">
                              {v.author}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              );
            })()}

            <form onSubmit={handleEmbedSubmit} className="space-y-2 pt-1">
              <label className="block text-[11px] font-semibold text-ink">
                Add a TikTok, Instagram Reel / Post, or YouTube video for{" "}
                {venue.name}
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={socialUrl}
                  onChange={(e) => setSocialUrl(e.target.value)}
                  placeholder="https://tiktok.com/@.../video/... or instagram.com/reel/... or /p/..."
                  className="flex-1 min-w-0 rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={embedding}
                  className="btn-press rounded-xl bg-ink px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
                >
                  {embedding ? "..." : "Embed"}
                </button>
              </div>
              {embedMessage && (
                <p className="text-[11px] font-semibold text-accent-ink">
                  {embedMessage}
                </p>
              )}
            </form>
          </div>

          {/* What to Order + Watch Out */}
          <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
            <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
              Local Consensus &amp; What to Order
            </h3>
            <p className="text-sm leading-relaxed text-ink">{venue.tips}</p>
            {venue.pros.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {venue.pros.map((pro) => (
                  <span
                    key={pro}
                    className="rounded-full bg-subtle border border-line px-2.5 py-1 text-xs font-medium text-ink"
                  >
                    + {pro}
                  </span>
                ))}
              </div>
            )}
            {venue.watch_out && (
              <p className="rounded-xl bg-honey-soft border border-honey-border px-3 py-2 text-xs text-honey-ink">
                <strong className="font-semibold">Watch out:</strong>{" "}
                {venue.watch_out}
              </p>
            )}
          </div>

          {mergedReviews.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Best Verified Reviews ({mergedReviews.length})
              </h3>
              <div className="space-y-2.5">
                {mergedReviews.map((rev, i) => (
                  <blockquote
                    key={`${rev.source}-${rev.author}-${i}`}
                    className="rounded-xl bg-subtle border border-line p-3 text-xs leading-relaxed text-ink"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold">
                        {rev.author}{" "}
                        <span className="font-normal text-muted">
                          · {rev.source.toUpperCase()}
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        {rev.rating && (
                          <span className="inline-flex items-center gap-0.5 font-bold text-honey-ink tabular">
                            <StarIcon className="w-3 h-3 text-honey" />
                            {rev.rating.toFixed(1)}
                          </span>
                        )}
                        {isSafeHttpUrl(rev.url) && (
                          <a
                            href={rev.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] font-semibold text-accent underline"
                          >
                            source
                          </a>
                        )}
                      </div>
                    </div>
                    <p className="text-muted">&ldquo;{rev.snippet}&rdquo;</p>
                  </blockquote>
                ))}
              </div>
            </div>
          )}

          {(() => {
            const seenHandles = new Set<string>();
            const recommenders: Array<{
              handle: string;
              platform: "x" | "tiktok" | "instagram";
              url?: string;
            }> = [];
            for (const h of venue.handles) {
              const key = h.handle.toLowerCase();
              if (!seenHandles.has(key)) {
                seenHandles.add(key);
                const detectedPlatform = h.url ? parseSocialUrl(h.url)?.platform : undefined;
                const plat: "x" | "tiktok" | "instagram" =
                  detectedPlatform === "tiktok" ||
                  detectedPlatform === "instagram" ||
                  detectedPlatform === "x"
                    ? detectedPlatform
                    : "x";
                const validUrl =
                  plat === "x"
                    ? (toSafeXCitationUrl(h.handle, h.url) ?? undefined)
                    : detectedPlatform === plat && isSafeHttpUrl(h.url)
                      ? h.url
                      : undefined;
                recommenders.push({ handle: h.handle, platform: plat, url: validUrl });
              }
            }
            for (const c of venue.creators) {
              const key = c.handle.toLowerCase();
              if (!seenHandles.has(key)) {
                seenHandles.add(key);
                const validUrl =
                  c.platform === "x"
                    ? (toSafeXCitationUrl(c.handle, c.url) ?? undefined)
                    : isSafeHttpUrl(c.url)
                      ? c.url
                      : undefined;
                recommenders.push({
                  handle: c.handle,
                  platform: c.platform,
                  url: validUrl
                });
              }
            }
            if (recommenders.length === 0) return null;
            return (
              <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
                <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                  Recommended By ({recommenders.length})
                </h3>
                <div className="flex flex-wrap gap-2">
                  {recommenders.map((h) => (
                    <div
                      key={h.handle}
                      className="inline-flex items-center gap-2 rounded-full border border-line bg-subtle pl-1.5 pr-3 py-1 text-xs"
                    >
                      <CreatorAvatar
                        handle={h.handle}
                        platform={h.platform}
                        size="sm"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          onFilterByCreator(h.handle);
                          onClose();
                        }}
                        className="font-semibold text-ink hover:text-accent"
                      >
                        {h.handle}
                      </button>
                      {(() => {
                        const citationUrl =
                          h.platform === "x"
                            ? toSafeXCitationUrl(h.handle, h.url)
                            : isSafeHttpUrl(h.url)
                              ? h.url
                              : undefined;
                        if (!citationUrl) return null;
                        return (
                          <a
                            href={citationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[10px] text-accent underline"
                          >
                            {citationUrl.includes("/status/")
                              ? "post"
                              : h.platform === "tiktok"
                                ? "tiktok"
                                : "profile"}
                          </a>
                        );
                      })()}
                    </div>
                  ))}
                </div>
              </div>
            );
          })()}

          {!venue.deal && (
            <button
              type="button"
              onClick={() => onHostMeetupAtVenue(venue)}
              className="btn-press w-full rounded-xl border border-ink bg-surface py-3 text-xs font-semibold text-ink hover:bg-ink hover:text-white"
            >
              {venueCity === "melbourne"
                ? `Host a Group Table Meetup at ${venue.name}`
                : `Host a NeurIPS Table Meetup at ${venue.name}`}
            </button>
          )}
        </div>

        {/* Sticky Mobile Bottom Action Bar */}
        <div className="sm:hidden sticky bottom-0 z-20 border-t border-line bg-surface/95 backdrop-blur px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] grid grid-cols-3 gap-2">
          {isSafeHttpUrl(venue.urls.directions_from_here) && (
            <a
              href={venue.urls.directions_from_here}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press flex items-center justify-center rounded-xl bg-ink py-2.5 text-xs font-bold text-white"
            >
              Walk There
            </a>
          )}
          {isSafeHttpUrl(venue.urls.instagram_direct) && (
            <a
              href={venue.urls.instagram_direct}
              target="_blank"
              rel="noopener noreferrer"
              className="btn-press flex items-center justify-center rounded-xl bg-accent-soft py-2.5 text-xs font-bold text-accent-ink border border-accent/25"
            >
              Instagram
            </a>
          )}
          <button
            type="button"
            onClick={() => onToggleSave(venue.id)}
            className={`btn-press rounded-xl py-2.5 text-xs font-bold border ${
              saved
                ? "bg-accent text-white border-accent"
                : "bg-subtle text-ink border-line"
            }`}
          >
            {saved ? "Saved" : "Save Spot"}
          </button>
        </div>
      </div>
    </div>
  );
}
