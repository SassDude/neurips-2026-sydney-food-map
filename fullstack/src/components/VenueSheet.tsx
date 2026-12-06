"use client";

import React, { useEffect, useState } from "react";
import type {
  TriedEntry,
  Venue,
  VenueInstagramReel,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "@/lib/types";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
import { computeBench } from "@/lib/bench";
import { checkCalendarConflict, type CalendarBusyEvent } from "@/lib/ics";
import {
  getSydneyClock,
  getSydneyOpenStatus,
  getVenueHoursMeta
} from "@/lib/hours";
import { CuisineIcon, FlameIcon, HeartIcon, StarIcon } from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";

const BUSY_HOURS_LABELS = [
  "6a", "7a", "8a", "9a", "10a", "11a", "12p", "1p", "2p",
  "3p", "4p", "5p", "6p", "7p", "8p", "9p", "10p"
];

interface VenueSheetProps {
  venue: Venue | null;
  saved: boolean;
  triedEntry?: TriedEntry;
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
  calendarEvents,
  referralOverrides,
  onClose,
  onToggleSave,
  onSaveTried,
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

  // Auto-pull real playable restaurant review videos when opening any venue with 0 preloaded videos
  useEffect(() => {
    if (!venue) return;
    if (venue.youtube_videos.length > 0 || venue.tier === "hq") return;
    let cancelled = false;
    setAutoLoading(true);
    fetch(
      `/api/venue-media?name=${encodeURIComponent(venue.name)}&neighborhood=${encodeURIComponent(venue.neighborhood)}`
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

  const isClosedPerm = venue.business_status === "CLOSED_PERMANENTLY";
  const openStatus = getSydneyOpenStatus(venue);
  const hoursMeta = getVenueHoursMeta(venue);
  const sydneyClock = getSydneyClock();
  const bench = computeBench(venue);
  const slotMs = Date.parse(`${bookDateTime}:00+11:00`);
  const calCheck = Number.isFinite(slotMs)
    ? checkCalendarConflict(calendarEvents, slotMs, 90)
    : { free: true };
  const directBookUrl = venue.booking_url || venue.urls.google_maps_exact;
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

  const handleEmbedSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!socialUrl.trim()) return;
    setEmbedding(true);
    setEmbedMessage(null);
    try {
      const resp = await fetch("/api/parse-social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: socialUrl.trim(), note: venue.name })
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
      } else {
        setEmbedMessage(
          "Paste a direct TikTok video URL (tiktok.com/@user/video/...) or Instagram Reel URL (instagram.com/reel/...)."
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
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/45 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={venue.name}
    >
      <div
        className="relative w-full max-h-[92vh] sm:max-h-full sm:h-full sm:max-w-xl overflow-y-auto rounded-t-3xl sm:rounded-none bg-paper shadow-2xl border-t sm:border-t-0 sm:border-l border-line flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Mobile grab handle */}
        <div className="sm:hidden pt-2.5 pb-1 flex justify-center bg-paper">
          <div className="h-1 w-10 rounded-full bg-stone-300" />
        </div>

        {/* Sticky Top Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-paper/95 backdrop-blur px-4 sm:px-5 py-3">
          <div className="flex items-center gap-2 min-w-0">
            <CuisineIcon
              cuisine={venue.cuisine}
              className="w-4 h-4 text-rose-maple shrink-0"
            />
            <span className="truncate text-xs font-semibold text-muted">
              {venue.cuisine} · {venue.neighborhood}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleSave(venue.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold border transition ${
                saved
                  ? "bg-rose-maple text-white border-rose-maple"
                  : "bg-white text-ink border-line hover:border-ink"
              }`}
            >
              <HeartIcon filled={saved} className="w-3.5 h-3.5" />
              {saved ? "Saved" : "Save"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-line bg-white text-ink hover:bg-stone-100"
              aria-label="Close venue details"
            >
              x
            </button>
          </div>
        </div>

        <div className="p-4 sm:p-5 pb-24 sm:pb-8 space-y-5 flex-1">
          {/* Open / Closed Verification Banner */}
          {isClosedPerm ? (
            <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900">
              <p className="font-bold">
                Flagged Closed ({venue.last_verified_label})
              </p>
              <p className="mt-0.5">
                Our daily still-open audit caught that this location is no longer trading. Skip this walk unless it reopens.
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-semibold ${
                  openStatus.isOpenNow
                    ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                    : "bg-stone-100 border-line text-muted"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    openStatus.isOpenNow ? "bg-emerald-500" : "bg-stone-400"
                  }`}
                />
                {openStatus.label}
              </span>
              {venue.hot_30d && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-1 font-semibold text-orange-900">
                  <FlameIcon className="w-3.5 h-3.5 text-flame" />
                  Hot 30d ({venue.recent_30d_mentions} mentions)
                </span>
              )}
            </div>
          )}

          {/* Title & Address */}
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-ink">
              {venue.name}
            </h2>
            <p className="mt-1 text-sm text-muted">
              {venue.address} ·{" "}
              {venue.transit_label || `${venue.walk_min}m walk from ICC`}
            </p>
          </div>

          {/* Photo Gallery */}
          {venue.photos.length > 0 && (
            <div className="grid grid-cols-2 gap-2">
              {venue.photos.slice(0, 4).map((photo, idx) => (
                <figure
                  key={`${photo.url}-${idx}`}
                  className={`overflow-hidden rounded-xl border border-line bg-white ${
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

          {/* Review & Social Volume Scoreboard (Google Reviews + Sentiment + TikTok/IG/Videos) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <div className="rounded-xl border border-line bg-white p-3">
              <div className="text-[10px] font-semibold uppercase text-muted">
                Google Maps
              </div>
              <div className="mt-1 flex items-center gap-1 text-base font-bold text-ink">
                <StarIcon className="w-3.5 h-3.5 text-amber-500" />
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
            <div className="rounded-xl border border-line bg-white p-3">
              <div className="text-[10px] font-semibold uppercase text-muted">
                Sentiment
              </div>
              <div className="mt-1 text-base font-bold text-ink">
                {venue.sentiment_score ? `${venue.sentiment_score}%` : "Tracked"}
              </div>
              <div className="text-[10px] text-muted truncate">
                {venue.sentiment_label || "Verified"}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-white p-3">
              <div className="text-[10px] font-semibold uppercase text-muted">
                TikTok / Video
              </div>
              <div className="mt-1 text-base font-bold text-ink">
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
            <div className="rounded-xl border border-line bg-white p-3">
              <div className="text-[10px] font-semibold uppercase text-muted">
                Instagram
              </div>
              <div className="mt-1 text-sm font-bold text-rose-maple truncate">
                {igCountLabel}
              </div>
              <div className="text-[10px] text-muted">
                {venue.citations > 0 ? `${venue.citations}x X recs` : "Direct app"}
              </div>
            </div>
          </div>

          {/* OPENING HOURS & BUSY HOURS CHART */}
          <div className="rounded-2xl border border-line bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                Opening Hours &amp; Busy Times ({sydneyClock.formattedTime})
              </h3>
              <span className="rounded-full bg-paper border border-line px-2 py-0.5 text-[10px] font-semibold text-muted">
                {hoursMeta.verified ? "Verified Hours" : "Typical Hours"}
              </span>
            </div>

            <p className="text-xs font-medium text-ink">{hoursMeta.summary}</p>

            {/* 17-Hour Popular / Busy Bar Chart (6 AM - 10 PM) */}
            <div>
              <div className="flex items-end gap-1 h-16 pt-2">
                {hoursMeta.busy_bars.map((val, idx) => {
                  const hourNum = 6 + idx;
                  const isNow = hourNum === sydneyClock.hourInt;
                  const hPct = Math.max(6, val);
                  return (
                    <div
                      key={BUSY_HOURS_LABELS[idx]}
                      className="flex-1 flex flex-col items-center justify-end h-full"
                      title={`${BUSY_HOURS_LABELS[idx]}: ${val}% busy`}
                    >
                      <div
                        style={{ height: `${hPct}%` }}
                        className={`w-full rounded-t-sm transition ${
                          isNow
                            ? "bg-rose-maple"
                            : val >= 85
                              ? "bg-flame/80"
                              : val > 0
                                ? "bg-ink/25"
                                : "bg-stone-100"
                        }`}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="mt-1 flex justify-between text-[9px] font-mono text-muted">
                <span>6a</span>
                <span>9a</span>
                <span>12p</span>
                <span>3p</span>
                <span>6p</span>
                <span>9p</span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px]">
              <div className="rounded-xl bg-orange-50/70 border border-orange-200/70 px-3 py-2 text-orange-950">
                <span className="font-bold">Peak rush:</span> {hoursMeta.busy_peak}
              </div>
              <div className="rounded-xl bg-emerald-50/70 border border-emerald-200/70 px-3 py-2 text-emerald-950">
                <span className="font-bold">Best walk-in:</span>{" "}
                {hoursMeta.quiet_window}
              </div>
            </div>
          </div>

          {/* Direct Booking & Calendar Availability Launcher */}
          <div className="rounded-2xl border border-line bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                Book a Table &amp; Check Calendar
              </h3>
              <span className="rounded-full bg-ink text-white px-2.5 py-0.5 text-[10px] font-bold">
                Bench {bench.score}/100 · {bench.tier}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="datetime-local"
                value={bookDateTime}
                onChange={(e) => setBookDateTime(e.target.value)}
                className="rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
              />
              <select
                value={bookGuests}
                onChange={(e) => setBookGuests(Number(e.target.value))}
                className="rounded-xl border border-line bg-paper px-3 py-2 text-xs font-semibold text-ink"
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
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    calCheck.free
                      ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
                      : "bg-amber-50 text-amber-950 border border-amber-200"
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
                  className="text-[11px] font-semibold text-rose-maple underline"
                >
                  Sync .ics calendar to check if you&apos;re free
                </button>
              )}

              <a
                href={directBookUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-xl bg-rose-maple px-4 py-2 text-xs font-bold text-white hover:opacity-95"
              >
                {directBookLabel} ({bookGuests})
              </a>
            </div>
          </div>

          {/* Tried Passport Tracker */}
          <div className="rounded-2xl border border-line bg-white p-4 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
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
                    className={`h-8 w-8 rounded-lg border text-xs font-bold ${
                      n <= triedRating
                        ? "bg-amber-400 border-amber-500 text-ink"
                        : "bg-paper border-line text-muted"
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
                className="flex-1 min-w-[140px] rounded-xl border border-line bg-paper px-3 py-2 text-xs"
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
                className="rounded-xl bg-sage px-3.5 py-2 text-xs font-semibold text-white"
              >
                {triedEntry ? "Update Tried" : "✓ Mark Tried"}
              </button>
            </div>
          </div>

          {/* Direct Action Links */}
          <div className="grid grid-cols-2 gap-2">
            <a
              href={venue.urls.google_maps_exact}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center rounded-xl bg-ink px-3 py-3 text-xs font-semibold text-white hover:bg-black transition"
            >
              Exact Pin (Google Maps)
            </a>
            <a
              href={venue.urls.directions_from_here}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center rounded-xl border border-line bg-white px-3 py-3 text-xs font-semibold text-ink hover:border-ink transition"
            >
              Walk from Here
            </a>
            <a
              href={venue.urls.instagram_direct}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center rounded-xl border border-rose-200 bg-rose-soft/70 px-3 py-3 text-xs font-semibold text-rose-900 hover:bg-rose-soft transition"
            >
              {venue.instagram_handle
                ? `IG @${venue.instagram_handle}`
                : "Open Instagram"}
            </a>
            <a
              href={venue.urls.tiktok_search}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center rounded-xl border border-line bg-white px-3 py-3 text-xs font-semibold text-ink hover:border-ink transition"
            >
              TikTok #Tag Videos
            </a>
          </div>

          {/* EatClub / First Table Referral Card */}
          {venue.deal && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-emerald-900">
                  {venue.deal.badge}
                </span>
                <span className="rounded-full bg-white px-2 py-0.5 text-[10px] font-semibold text-emerald-800 border border-emerald-200">
                  Partner Verified
                </span>
              </div>
              <p className="text-xs text-emerald-950/90 leading-relaxed">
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
                      : referralOverrides.ec
                  );
                  return (
                    <a
                      key={platform}
                      href={res.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center rounded-xl bg-sage px-3.5 py-2.5 text-xs font-semibold text-white hover:opacity-95"
                    >
                      {platform === "first_table"
                        ? res.isReferralActive
                          ? `First Table · ${HOST_REFERRAL_LABEL}`
                          : "Book on First Table Sydney"
                        : res.isReferralActive
                          ? `EatClub · ${HOST_REFERRAL_LABEL}`
                          : "View Deal on EatClub"}
                    </a>
                  );
                })}
                <button
                  type="button"
                  onClick={() => onHostMeetupAtVenue(venue)}
                  className="inline-flex items-center rounded-xl border border-emerald-300 bg-white px-3.5 py-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                >
                  Host Group Table
                </button>
              </div>
            </div>
          )}

          {/* AUTO-PULLED ON-PLATFORM RESTAURANT VIDEOS + TIKTOK/IG EMBEDDER */}
          <div className="rounded-2xl border border-line bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                Auto-Pulled Food Reviews, TikToks &amp; Reels
              </h3>
              <span className="text-[11px] font-semibold text-rose-maple">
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

            {/* Auto-pulled verified YouTube food review embeds */}
            {venue.youtube_videos.length > 0 && (
              <div className="space-y-3">
                {venue.youtube_videos.map((v) => (
                  <div
                    key={v.videoId}
                    className="overflow-hidden rounded-xl border border-line bg-black"
                  >
                    <iframe
                      src={v.embedUrl}
                      title={v.title}
                      loading="lazy"
                      className="w-full aspect-video"
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                    <div className="bg-white px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-ink truncate">
                        {v.title}
                      </span>
                      <span className="text-muted shrink-0">{v.author}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}

            {venue.tiktok_videos.length > 0 && (
              <div className="space-y-3">
                {venue.tiktok_videos.map((v) => (
                  <div
                    key={v.videoId}
                    className="overflow-hidden rounded-xl border border-line bg-black"
                  >
                    <iframe
                      src={v.embedUrl}
                      title={v.caption}
                      className="w-full h-[500px]"
                      allow="encrypted-media; picture-in-picture"
                    />
                  </div>
                ))}
              </div>
            )}

            {venue.instagram_reels.length > 0 && (
              <div className="space-y-3">
                {venue.instagram_reels.map((r) => (
                  <div
                    key={r.shortcode}
                    className="overflow-hidden rounded-xl border border-line bg-white"
                  >
                    <iframe
                      src={r.embedUrl}
                      title={r.caption}
                      className="w-full h-[480px]"
                    />
                  </div>
                ))}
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
                  className="flex-1 min-w-0 rounded-xl border border-line bg-paper px-3 py-2.5 text-xs text-ink placeholder:text-muted focus:border-ink focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={embedding}
                  className="rounded-xl bg-ink px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
                >
                  {embedding ? "..." : "Embed"}
                </button>
              </div>
              {embedMessage && (
                <p className="text-[11px] font-medium text-rose-maple">
                  {embedMessage}
                </p>
              )}
            </form>
          </div>

          {/* What to Order + Watch Out */}
          <div className="rounded-2xl border border-line bg-white p-4 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
              Local Consensus &amp; What to Order
            </h3>
            <p className="text-sm leading-relaxed text-ink">{venue.tips}</p>
            {venue.pros.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {venue.pros.map((pro) => (
                  <span
                    key={pro}
                    className="rounded-full bg-paper border border-line px-2.5 py-1 text-xs font-medium text-ink"
                  >
                    + {pro}
                  </span>
                ))}
              </div>
            )}
            {venue.watch_out && (
              <p className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-950">
                <strong className="font-semibold">Watch out:</strong>{" "}
                {venue.watch_out}
              </p>
            )}
          </div>

          {/* Indexed Best Reviews */}
          {venue.featured_reviews.length > 0 && (
            <div className="rounded-2xl border border-line bg-white p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                Best Verified Reviews
              </h3>
              <div className="space-y-2.5">
                {venue.featured_reviews.map((rev, i) => (
                  <blockquote
                    key={`${rev.author}-${i}`}
                    className="rounded-xl bg-paper/80 border border-line/80 p-3 text-xs leading-relaxed text-ink"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="font-semibold">
                        {rev.author}{" "}
                        <span className="font-normal text-muted">
                          · {rev.source.toUpperCase()}
                        </span>
                      </span>
                      {rev.rating && (
                        <span className="inline-flex items-center gap-0.5 font-semibold text-amber-700">
                          <StarIcon className="w-3 h-3 text-amber-500" />
                          {rev.rating}.0
                        </span>
                      )}
                    </div>
                    <p className="text-ink/90">&ldquo;{rev.snippet}&rdquo;</p>
                  </blockquote>
                ))}
              </div>
            </div>
          )}

          {/* Recommended By */}
          {venue.handles.length > 0 && (
            <div className="rounded-2xl border border-line bg-white p-4 space-y-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                Recommended By ({venue.handles.length})
              </h3>
              <div className="flex flex-wrap gap-2">
                {venue.handles.map((h) => (
                  <div
                    key={h.handle}
                    className="inline-flex items-center gap-2 rounded-full border border-line bg-paper pl-1.5 pr-3 py-1 text-xs"
                  >
                    <CreatorAvatar handle={h.handle} size="sm" />
                    <button
                      type="button"
                      onClick={() => {
                        onFilterByCreator(h.handle);
                        onClose();
                      }}
                      className="font-semibold text-ink hover:text-rose-maple"
                    >
                      {h.handle}
                    </button>
                    {h.url && (
                      <a
                        href={h.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-[10px] text-muted underline hover:text-ink"
                      >
                        post
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {!venue.deal && (
            <button
              type="button"
              onClick={() => onHostMeetupAtVenue(venue)}
              className="w-full rounded-xl border border-ink bg-white py-3 text-xs font-semibold text-ink hover:bg-ink hover:text-white transition"
            >
              Host a NeurIPS Table Meetup at {venue.name}
            </button>
          )}
        </div>

        {/* Sticky Mobile Bottom Action Bar (44px+ thumb targets) */}
        <div className="sm:hidden sticky bottom-0 z-20 border-t border-line bg-white/95 backdrop-blur px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] grid grid-cols-3 gap-2">
          <a
            href={venue.urls.directions_from_here}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center rounded-xl bg-ink py-2.5 text-xs font-bold text-white"
          >
            Walk There
          </a>
          <a
            href={venue.urls.instagram_direct}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-center rounded-xl bg-rose-soft py-2.5 text-xs font-bold text-rose-900"
          >
            Instagram
          </a>
          <button
            type="button"
            onClick={() => onToggleSave(venue.id)}
            className={`rounded-xl py-2.5 text-xs font-bold border ${
              saved
                ? "bg-rose-maple text-white border-rose-maple"
                : "bg-paper text-ink border-line"
            }`}
          >
            {saved ? "Saved" : "Save Spot"}
          </button>
        </div>
      </div>
    </div>
  );
}
