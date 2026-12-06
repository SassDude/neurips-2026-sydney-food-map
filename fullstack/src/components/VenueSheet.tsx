"use client";

import React, { useEffect, useRef, useState } from "react";
import type {
  TriedEntry,
  Venue,
  VenueInstagramReel,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "@/lib/types";
import { CITY_CONFIGS } from "@/lib/cities";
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
  isSafeEmbedUrl,
  isSafeHttpUrl,
  parseSocialUrl,
  toSafeXCitationUrl
} from "@/lib/url-safety";
import { CuisineIcon, HeartIcon, StarIcon } from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";

const BUSY_HOURS_LABELS = [
  "6a", "7a", "8a", "9a", "10a", "11a", "12p", "1p", "2p",
  "3p", "4p", "5p", "6p", "7p", "8p", "9p", "10p"
];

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
    payload: {
      tiktok?: VenueTikTokVideo;
      reel?: VenueInstagramReel;
      youtube?: VenueYouTubeVideo[];
    }
  ) => void;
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
  onHostMeetupAtVenue
}: VenueSheetProps) {
  const [socialUrl, setSocialUrl] = useState("");
  const [embedding, setEmbedding] = useState(false);
  const [autoLoading, setAutoLoading] = useState(false);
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
    if (!venue) return;
    if (venue.youtube_videos.length > 0 || venue.tier === "hq") return;
    const venueCity = venue.city || "sydney";
    let cancelled = false;
    setAutoLoading(true);
    fetch(
      `/api/venue-media?venueId=${encodeURIComponent(venue.id)}&name=${encodeURIComponent(venue.name)}&neighborhood=${encodeURIComponent(venue.neighborhood)}&city=${encodeURIComponent(venueCity)}`
    )
      .then((r) => r.json())
      .then((d: { videos?: VenueYouTubeVideo[] }) => {
        if (!cancelled && Array.isArray(d.videos) && d.videos.length > 0) {
          onAttachMedia(venue.id, { youtube: d.videos });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setAutoLoading(false);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [venue?.id]);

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
  const directBookUrl =
    isSafeHttpUrl(venue.booking_url) && venue.booking_url
      ? venue.booking_url
      : venue.urls.google_maps_exact;
  const directBookLabel = venue.booking_provider
    ? `Reserve on ${venue.booking_provider}`
    : "Reserve / Check Availability";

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
      ? `${venue.instagram_reels.length} reels`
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
      } else if (data.videoId && data.embedUrl) {
        onAttachMedia(venue.id, {
          tiktok: {
            videoId: data.videoId,
            url: data.sourceUrl,
            embedUrl: data.embedUrl,
            author: data.authorName || "TikTok Creator",
            caption: data.caption || `${venue.name} on TikTok`,
            thumbnailUrl: data.thumbnailUrl
          }
        });
        setSocialUrl("");
        setEmbedMessage("TikTok embedded right on this venue card.");
      } else if (data.reelShortcode && data.embedUrl) {
        onAttachMedia(venue.id, {
          reel: {
            shortcode: data.reelShortcode,
            url: data.sourceUrl,
            embedUrl: data.embedUrl,
            author: venue.instagram_handle
              ? `@${venue.instagram_handle}`
              : "Instagram Reel",
            caption: data.caption || `${venue.name} Reel`
          }
        });
        setSocialUrl("");
        setEmbedMessage("Instagram Reel embedded right on this venue card.");
      } else if (data.youtubeVideoId && data.embedUrl) {
        onAttachMedia(venue.id, {
          youtube: [
            {
              videoId: data.youtubeVideoId,
              title: data.caption || `${venue.name} Video`,
              author: data.authorName || "YouTube Creator",
              url: data.sourceUrl,
              embedUrl: data.embedUrl,
              thumbnailUrl:
                data.thumbnailUrl ||
                `https://i.ytimg.com/vi/${data.youtubeVideoId}/hqdefault.jpg`
            }
          ]
        });
        setSocialUrl("");
        setEmbedMessage("YouTube video embedded right on this venue card.");
      } else {
        setEmbedMessage(
          "Paste a direct TikTok, Instagram Reel, or YouTube Shorts URL."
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
              className={`btn-press inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold border ${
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
                className="btn-press rounded-xl bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover"
              >
                {directBookLabel} ({bookGuests})
              </a>
            </div>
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
              Exact Pin (Google Maps)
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
              TikTok #Tag Videos
            </a>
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

            {venue.youtube_videos.filter((v) => isSafeEmbedUrl(v.embedUrl)).length > 0 && (
              <div className="space-y-3">
                {venue.youtube_videos
                  .filter((v) => isSafeEmbedUrl(v.embedUrl))
                  .map((v) => (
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
                        <span className="font-semibold text-ink truncate">
                          {v.title}
                        </span>
                        <span className="text-muted shrink-0">{v.author}</span>
                      </div>
                    </div>
                  ))}
              </div>
            )}

            {venue.tiktok_videos.filter((v) => isSafeEmbedUrl(v.embedUrl)).length > 0 && (
              <div className="space-y-3">
                {venue.tiktok_videos
                  .filter((v) => isSafeEmbedUrl(v.embedUrl))
                  .map((v) => {
                    const safePostUrl = isSafeHttpUrl(v.url) ? v.url : undefined;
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
                          referrerPolicy="strict-origin-when-cross-origin"
                          className="w-full h-[500px]"
                          allow="encrypted-media; picture-in-picture"
                        />
                        <div className="bg-surface px-3 py-2 flex items-center justify-between gap-2 text-[11px] border-t border-line">
                          <span className="font-medium text-ink truncate">
                            {v.caption || `${venue.name} on TikTok`}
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

            {venue.instagram_reels.filter((r) => isSafeEmbedUrl(r.embedUrl)).length > 0 && (
              <div className="space-y-3">
                {venue.instagram_reels
                  .filter((r) => isSafeEmbedUrl(r.embedUrl))
                  .map((r) => {
                    const safeReelUrl = isSafeHttpUrl(r.url) ? r.url : undefined;
                    return (
                      <div
                        key={r.shortcode}
                        className="overflow-hidden rounded-xl border border-line bg-surface"
                      >
                        <iframe
                          src={r.embedUrl}
                          title={r.caption || `${venue.name} Instagram Reel`}
                          loading="lazy"
                          sandbox="allow-scripts allow-same-origin allow-presentation"
                          referrerPolicy="strict-origin-when-cross-origin"
                          className="w-full h-[480px]"
                        />
                        <div className="bg-surface px-3 py-2 flex items-center justify-between gap-2 text-[11px] border-t border-line">
                          <span className="font-medium text-ink truncate">
                            {r.caption || `${venue.name} Reel`}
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

            <form onSubmit={handleEmbedSubmit} className="space-y-2 pt-1">
              <label className="block text-[11px] font-semibold text-ink">
                Add another TikTok video or Instagram Reel for {venue.name}
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={socialUrl}
                  onChange={(e) => setSocialUrl(e.target.value)}
                  placeholder="https://www.tiktok.com/@.../video/... or instagram.com/reel/..."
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

          {venue.featured_reviews.length > 0 && (
            <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
              <h3 className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                Best Verified Reviews
              </h3>
              <div className="space-y-2.5">
                {venue.featured_reviews.map((rev, i) => (
                  <blockquote
                    key={`${rev.author}-${i}`}
                    className="rounded-xl bg-subtle border border-line p-3 text-xs leading-relaxed text-ink"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold">
                        {rev.author}{" "}
                        <span className="font-normal text-muted">
                          · {rev.source.toUpperCase()}
                        </span>
                      </span>
                      {rev.rating && (
                        <span className="inline-flex items-center gap-0.5 font-bold text-honey-ink tabular">
                          <StarIcon className="w-3 h-3 text-honey" />
                          {rev.rating}.0
                        </span>
                      )}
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
