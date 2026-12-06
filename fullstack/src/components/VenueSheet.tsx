"use client";

import React, { useState } from "react";
import type { Venue, VenueInstagramReel, VenueTikTokVideo } from "@/lib/types";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
import { CuisineIcon, FlameIcon, HeartIcon, StarIcon } from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";

interface VenueSheetProps {
  venue: Venue | null;
  saved: boolean;
  onClose: () => void;
  onToggleSave: (venueId: string) => void;
  onFilterByCreator: (handle: string) => void;
  onAttachMedia: (
    venueId: string,
    payload: { tiktok?: VenueTikTokVideo; reel?: VenueInstagramReel }
  ) => void;
  onHostMeetupAtVenue: (venue: Venue) => void;
}

export function VenueSheet({
  venue,
  saved,
  onClose,
  onToggleSave,
  onFilterByCreator,
  onAttachMedia,
  onHostMeetupAtVenue
}: VenueSheetProps) {
  const [socialUrl, setSocialUrl] = useState("");
  const [embedding, setEmbedding] = useState(false);
  const [embedMessage, setEmbedMessage] = useState<string | null>(null);

  if (!venue) return null;

  const isClosed = venue.business_status === "CLOSED_PERMANENTLY";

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
            author: venue.instagram_handle ? `@${venue.instagram_handle}` : "Instagram Reel",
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
      className="fixed inset-0 z-50 flex justify-end bg-black/40 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={venue.name}
    >
      <div
        className="relative h-full w-full max-w-xl overflow-y-auto bg-paper shadow-2xl border-l border-line"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Sticky Top Header */}
        <div className="sticky top-0 z-20 flex items-center justify-between gap-3 border-b border-line bg-paper/95 backdrop-blur px-5 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <CuisineIcon cuisine={venue.cuisine} className="w-4 h-4 text-rose-maple shrink-0" />
            <span className="truncate text-xs font-semibold text-muted">
              {venue.cuisine} · {venue.neighborhood}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onToggleSave(venue.id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border transition ${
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
              className="inline-flex h-8 w-8 items-center justify-center rounded-full border border-line bg-white text-ink hover:bg-stone-100"
              aria-label="Close venue details"
            >
              x
            </button>
          </div>
        </div>

        <div className="p-5 space-y-5">
          {/* Open / Closed Verification Banner */}
          {isClosed ? (
            <div className="rounded-xl border border-red-300 bg-red-50 px-4 py-3 text-xs text-red-900">
              <p className="font-bold">Flagged Closed ({venue.last_verified_label})</p>
              <p className="mt-0.5">
                Our daily still-open audit caught that this location is no longer trading. Skip this walk unless it reopens.
              </p>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-1 font-semibold text-emerald-900">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                {venue.last_verified_label}
              </span>
              {venue.hot_30d && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 px-2.5 py-1 font-semibold text-orange-900">
                  <FlameIcon className="w-3.5 h-3.5 text-flame" />
                  Hot in past 30 days ({venue.recent_30d_mentions} mentions)
                </span>
              )}
            </div>
          )}

          {/* Title & Address */}
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-ink">{venue.name}</h2>
            <p className="mt-1 text-sm text-muted">
              {venue.address} · {venue.transit_label || `${venue.walk_min}m walk from ICC`}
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

          {/* Scoreboard */}
          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-line bg-white p-3">
              <div className="text-[11px] font-medium text-muted">Google Rating</div>
              <div className="mt-1 flex items-center gap-1 text-lg font-bold text-ink">
                <StarIcon className="w-4 h-4 text-amber-500" />
                {venue.google_rating ? venue.google_rating.toFixed(1) : "N/A"}
              </div>
              <div className="text-[10px] text-muted">
                {venue.google_reviews_label
                  ? `${venue.google_reviews_label} reviews`
                  : "Live Places sync"}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-white p-3">
              <div className="text-[11px] font-medium text-muted">Sentiment</div>
              <div className="mt-1 text-lg font-bold text-ink">
                {venue.sentiment_score ? `${venue.sentiment_score}%` : "Tracked"}
              </div>
              <div className="text-[10px] text-muted">
                {venue.sentiment_label || "Community verified"}
              </div>
            </div>
            <div className="rounded-xl border border-line bg-white p-3">
              <div className="text-[11px] font-medium text-muted">Recommendations</div>
              <div className="mt-1 text-lg font-bold text-ink">
                {venue.citations > 0 ? `${venue.citations}x` : "Featured"}
              </div>
              <div className="text-[10px] text-muted">
                {venue.price ? `Price: ${venue.price}` : venue.neighborhood}
              </div>
            </div>
          </div>

          {/* Fixed Direct Deep Links (Zero disambiguation / Native app support) */}
          <div className="grid grid-cols-2 gap-2">
            <a
              href={venue.urls.google_maps_exact}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center rounded-xl bg-ink px-3.5 py-2.5 text-xs font-semibold text-white hover:bg-black transition"
            >
              Open Exact Pin (Google Maps)
            </a>
            <a
              href={venue.urls.directions_from_here}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center rounded-xl border border-line bg-white px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink transition"
            >
              Walk Directions from Here
            </a>
            <a
              href={venue.urls.instagram_direct}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center rounded-xl border border-rose-200 bg-rose-soft/70 px-3.5 py-2.5 text-xs font-semibold text-rose-900 hover:bg-rose-soft transition"
            >
              {venue.instagram_handle
                ? `Instagram @${venue.instagram_handle}`
                : "Open Instagram Tag"}
            </a>
            <a
              href={venue.urls.tiktok_search}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-center rounded-xl border border-line bg-white px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink transition"
            >
              Search TikTok Videos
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
                {venue.deal.platforms.map((platform) => (
                  <a
                    key={platform}
                    href={getDealReferralUrl(platform, venue.name)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center rounded-xl bg-sage px-3.5 py-2 text-xs font-semibold text-white hover:opacity-95"
                  >
                    {platform === "first_table"
                      ? `First Table · ${HOST_REFERRAL_LABEL}`
                      : `EatClub · ${HOST_REFERRAL_LABEL}`}
                  </a>
                ))}
                <button
                  type="button"
                  onClick={() => onHostMeetupAtVenue(venue)}
                  className="inline-flex items-center rounded-xl border border-emerald-300 bg-white px-3.5 py-2 text-xs font-semibold text-emerald-900 hover:bg-emerald-50"
                >
                  Host Group Table Here
                </button>
              </div>
            </div>
          )}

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
                <strong className="font-semibold">Watch out:</strong> {venue.watch_out}
              </p>
            )}
          </div>

          {/* Embedded TikToks & Instagram Reels Player */}
          <div className="rounded-2xl border border-line bg-white p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-muted">
                TikToks &amp; Instagram Reels On-Platform
              </h3>
              <span className="text-[11px] text-muted">
                {venue.tiktok_videos.length + venue.instagram_reels.length} embedded
              </span>
            </div>

            {venue.tiktok_buzz && (
              <p className="text-xs text-muted leading-relaxed">{venue.tiktok_buzz}</p>
            )}

            {venue.tiktok_videos.length > 0 && (
              <div className="grid grid-cols-1 gap-3">
                {venue.tiktok_videos.map((v) => (
                  <div
                    key={v.videoId}
                    className="overflow-hidden rounded-xl border border-line bg-black"
                  >
                    <iframe
                      src={v.embedUrl}
                      title={v.caption}
                      className="w-full h-[520px]"
                      allow="encrypted-media; picture-in-picture"
                    />
                  </div>
                ))}
              </div>
            )}

            {venue.instagram_reels.length > 0 && (
              <div className="grid grid-cols-1 gap-3">
                {venue.instagram_reels.map((r) => (
                  <div
                    key={r.shortcode}
                    className="overflow-hidden rounded-xl border border-line bg-white"
                  >
                    <iframe
                      src={r.embedUrl}
                      title={r.caption}
                      className="w-full h-[500px]"
                    />
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleEmbedSubmit} className="space-y-2 pt-1">
              <label className="block text-[11px] font-semibold text-ink">
                Paste a TikTok video or Instagram Reel URL to watch &amp; pin it here
              </label>
              <div className="flex gap-2">
                <input
                  type="url"
                  value={socialUrl}
                  onChange={(e) => setSocialUrl(e.target.value)}
                  placeholder="https://www.tiktok.com/@creator/video/... or instagram.com/reel/..."
                  className="flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink placeholder:text-muted focus:border-ink focus:bg-white focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={embedding}
                  className="rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
                >
                  {embedding ? "Loading..." : "Embed"}
                </button>
              </div>
              {embedMessage && (
                <p className="text-[11px] font-medium text-rose-maple">{embedMessage}</p>
              )}
            </form>
          </div>

          {/* Indexed Best Reviews (Google + X) */}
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
                        <span className="font-normal text-muted">· {rev.source.toUpperCase()}</span>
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

          {/* Recommended By (Real PFPs + Click to Filter Person) */}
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
                      title={`See all recommendations by ${h.handle}`}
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

          {/* Host Meetup Button */}
          {!venue.deal && (
            <button
              type="button"
              onClick={() => onHostMeetupAtVenue(venue)}
              className="w-full rounded-xl border border-ink bg-white py-2.5 text-xs font-semibold text-ink hover:bg-ink hover:text-white transition"
            >
              Host a NeurIPS Table Meetup at {venue.name}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
