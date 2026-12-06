"use client";

import React from "react";
import type { Venue } from "@/lib/types";
import { CuisineIcon, FlameIcon, HeartIcon, StarIcon } from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";

interface VenueCardProps {
  venue: Venue;
  saved: boolean;
  onToggleSave: (venueId: string) => void;
  onOpen: (venue: Venue) => void;
  distanceLabel?: string;
}

export function VenueCard({
  venue,
  saved,
  onToggleSave,
  onOpen,
  distanceLabel
}: VenueCardProps) {
  const isClosed = venue.business_status === "CLOSED_PERMANENTLY";
  const uniqueHandles = venue.handles.slice(0, 3);

  return (
    <article
      onClick={() => onOpen(venue)}
      className={`group relative flex flex-col justify-between rounded-2xl border bg-white p-4 shadow-card transition hover:-translate-y-0.5 hover:border-ink/35 cursor-pointer ${
        isClosed ? "border-red-200 bg-red-50/30 opacity-80" : "border-line"
      }`}
    >
      <div>
        {/* Optional Thumbnail */}
        {venue.thumbnail && (
          <div className="relative mb-3 h-36 w-full overflow-hidden rounded-xl bg-stone-100">
            <img
              src={venue.thumbnail}
              alt={venue.name}
              loading="lazy"
              className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
            />
            <div className="absolute left-2 top-2 flex flex-wrap items-center gap-1">
              {venue.hot_30d && !isClosed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-flame px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                  <FlameIcon className="w-3 h-3" />
                  Hot 30d
                </span>
              )}
              {isClosed && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                  Closed
                </span>
              )}
              {venue.deal && (
                <span className="rounded-full bg-sage px-2 py-0.5 text-[10px] font-bold text-white shadow-sm">
                  {venue.deal.badge}
                </span>
              )}
            </div>
            <button
              type="button"
              aria-label={saved ? `Remove ${venue.name} from saved` : `Save ${venue.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(venue.id);
              }}
              className={`absolute right-2 top-2 inline-flex h-8 w-8 items-center justify-center rounded-full backdrop-blur transition ${
                saved
                  ? "bg-rose-maple text-white"
                  : "bg-white/90 text-ink hover:bg-white"
              }`}
            >
              <HeartIcon filled={saved} className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Top Row (when no thumbnail) */}
        {!venue.thumbnail && (
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {venue.hot_30d && !isClosed && (
                <span className="inline-flex items-center gap-1 rounded-full bg-orange-100 text-orange-800 px-2 py-0.5 text-[10px] font-bold">
                  <FlameIcon className="w-3 h-3 text-flame" />
                  Hot 30d
                </span>
              )}
              {isClosed && (
                <span className="rounded-full bg-red-600 px-2 py-0.5 text-[10px] font-bold text-white">
                  Closed
                </span>
              )}
              {venue.deal && (
                <span className="rounded-full bg-emerald-100 text-emerald-900 px-2 py-0.5 text-[10px] font-bold">
                  {venue.deal.badge}
                </span>
              )}
            </div>
            <button
              type="button"
              aria-label={saved ? `Remove ${venue.name} from saved` : `Save ${venue.name}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggleSave(venue.id);
              }}
              className={`inline-flex h-7 w-7 items-center justify-center rounded-full border transition ${
                saved
                  ? "bg-rose-maple border-rose-maple text-white"
                  : "bg-paper border-line text-muted hover:text-ink"
              }`}
            >
              <HeartIcon filled={saved} className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Cuisine + Suburb + Distance */}
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted">
          <span className="inline-flex items-center gap-1 font-medium text-ink/80">
            <CuisineIcon cuisine={venue.cuisine} className="w-3.5 h-3.5 text-rose-maple" />
            {venue.cuisine}
          </span>
          <span className="truncate">
            {venue.neighborhood}
            {distanceLabel ? ` · ${distanceLabel}` : venue.walk_min ? ` · ${venue.walk_min}m walk` : ""}
          </span>
        </div>

        {/* Name */}
        <h3 className="mt-1 text-base font-bold tracking-tight text-ink group-hover:text-rose-maple transition">
          {venue.name}
        </h3>

        {/* Metrics Strip: Recs + Google Rating + Sentiment */}
        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          {venue.citations > 0 && (
            <span className="inline-flex items-center gap-1 rounded-md bg-ink text-white px-2 py-0.5 font-semibold">
              {venue.citations}x rec{venue.citations > 1 ? "s" : ""}
            </span>
          )}
          {venue.google_rating && (
            <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 border border-amber-200 px-2 py-0.5 font-semibold text-amber-950">
              <StarIcon className="w-3 h-3 text-amber-500" />
              {venue.google_rating.toFixed(1)}
              {venue.google_reviews_label ? ` (${venue.google_reviews_label})` : ""}
            </span>
          )}
          {venue.sentiment_score && (
            <span className="rounded-md bg-paper border border-line px-2 py-0.5 font-medium text-ink">
              {venue.sentiment_score}% {venue.sentiment_label || "Positive"}
            </span>
          )}
        </div>

        {/* Short Tip / Review Highlight */}
        <p className="mt-2.5 line-clamp-2 text-xs leading-relaxed text-muted">
          {venue.pros[0] ? `Standout: ${venue.pros[0]}. ` : ""}
          {venue.tips}
        </p>
      </div>

      {/* Footer: Creator PFPs + Media/Source Chips */}
      <div className="mt-3 pt-2.5 border-t border-line/70 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {uniqueHandles.length > 0 ? (
            <div className="flex -space-x-1.5">
              {uniqueHandles.map((h) => (
                <CreatorAvatar key={h.handle} handle={h.handle} size="xs" />
              ))}
            </div>
          ) : null}
          <span className="truncate text-[11px] text-muted">
            {uniqueHandles.length > 0
              ? uniqueHandles.map((h) => h.handle).join(", ")
              : venue.instagram_handle
                ? `@${venue.instagram_handle}`
                : venue.neighborhood}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0 text-[10px] font-semibold uppercase tracking-wide text-muted">
          {venue.sources.includes("x") && (
            <span className="rounded bg-stone-100 px-1.5 py-0.5 text-ink">X</span>
          )}
          {venue.sources.includes("tiktok") && (
            <span className="rounded bg-stone-100 px-1.5 py-0.5 text-ink">TT</span>
          )}
          {(venue.sources.includes("instagram") || venue.instagram_handle) && (
            <span className="rounded bg-rose-soft px-1.5 py-0.5 text-rose-maple">IG</span>
          )}
        </div>
      </div>
    </article>
  );
}
