"use client";

import React, { useState } from "react";
import type {
  BookingTimeSlot,
  LiveWaitSummary,
  Venue,
  VenueReviewStats
} from "@/lib/types";
import { getCityOpenStatus } from "@/lib/hours";
import { computeBench } from "@/lib/bench";
import { formatOfferCardPill } from "@/lib/offers";
import { resolveVenueRecommenders } from "@/lib/creator-avatars";
import { CameraIcon, CuisineIcon, HeartIcon, StarIcon } from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";

interface VenueCardProps {
  venue: Venue;
  saved: boolean;
  tried?: boolean;
  reviewStats?: VenueReviewStats;
  liveWaitBadge?: LiveWaitSummary;
  tonightSlots?: BookingTimeSlot[];
  tonightSlotDayLabel?: string;
  index?: number;
  matchPercent?: number;
  matchReason?: string;
  onToggleSave: (venueId: string) => void;
  onToggleTried?: (venueId: string) => void;
  onDislike?: (venueId: string) => void;
  onHostTable?: (venue: Venue) => void;
  onBookSlot?: (venue: Venue, time24: string) => void;
  onOpen: (venue: Venue) => void;
  distanceLabel?: string;
}

export function VenueCard({
  venue,
  saved,
  tried = false,
  reviewStats,
  liveWaitBadge,
  tonightSlots,
  tonightSlotDayLabel = "Tonight",
  index = 0,
  matchPercent,
  matchReason,
  onToggleSave,
  onToggleTried,
  onDislike,
  onHostTable,
  onBookSlot,
  onOpen,
  distanceLabel
}: VenueCardProps) {
  const [poppingSave, setPoppingSave] = useState(false);
  const [poppingTried, setPoppingTried] = useState(false);
  const isClosedPerm = venue.business_status === "CLOSED_PERMANENTLY";
  const openStatus = getCityOpenStatus(venue);
  const bench = computeBench(venue, reviewStats);
  const uniqueHandles = resolveVenueRecommenders(venue).slice(0, 3);
  const videoCount =
    venue.youtube_videos.length +
    venue.tiktok_videos.length +
    venue.instagram_reels.length;
  const primaryOffer = venue.ownerOffers?.[0];
  const primaryEditorial =
    venue.editorial_refs?.find((r) => r.kind === "ranking") ||
    venue.editorial_refs?.find((r) => r.kind === "hat") ||
    venue.editorial_refs?.find((r) => r.kind === "review" || r.kind === "guide");
  const hasEditorialAward =
    venue.sources.includes("worlds_best_burgers") ||
    venue.sources.includes("awards");
  const hasBroadsheet = venue.sources.includes("broadsheet");
  const hasEditorial = venue.sources.includes("editorial");

  const photoBadge = isClosedPerm ? (
    <span className="rounded-full bg-closed-soft border border-closed-border px-2 py-0.5 text-[10px] font-bold text-closed-ink">
      Closed
    </span>
  ) : venue.deal ? (
    <span className="rounded-full bg-matcha-soft border-[1.5px] border-matcha px-2 py-0.5 text-[10px] font-bold text-matcha-ink">
      {venue.deal.badge}
    </span>
  ) : primaryOffer ? (
    <span className="rounded-full bg-honey-soft border-[1.5px] border-honey px-2 py-0.5 text-[10px] font-bold text-honey-ink">
      {formatOfferCardPill(primaryOffer)}
    </span>
  ) : venue.hot_30d ? (
    <span className="rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-white">
      Hot 30d
    </span>
  ) : null;

  const triggerSave = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPoppingSave(false);
    requestAnimationFrame(() => setPoppingSave(true));
    onToggleSave(venue.id);
  };

  const triggerTried = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onToggleTried) return;
    setPoppingTried(false);
    requestAnimationFrame(() => setPoppingTried(true));
    onToggleTried(venue.id);
  };

  return (
    <article
      tabIndex={0}
      role="button"
      onClick={() => onOpen(venue)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onOpen(venue);
        }
      }}
      style={{ "--stagger-i": index } as React.CSSProperties}
      className={`anim-card-enter hover-lift btn-press group relative min-w-0 overflow-hidden flex flex-col justify-between rounded-2xl border p-3.5 shadow-card cursor-pointer ${
        isClosedPerm
          ? "border-dashed border-closed-border bg-closed-soft/60 opacity-75"
          : "border-line bg-surface"
      }`}
    >
      <div>
        {venue.thumbnail ? (
          <div className="relative mb-2.5 h-36 w-full overflow-hidden rounded-xl bg-muted-soft">
            <img
              src={venue.thumbnail}
              alt={venue.name}
              loading="lazy"
              className="h-full w-full object-cover transition duration-300 ease-out group-hover:scale-[1.03]"
            />
            <div className="absolute left-2 top-2 flex flex-wrap items-center gap-1">
              {photoBadge}
            </div>
            <button
              type="button"
              aria-label={
                saved ? `Remove ${venue.name} from saved` : `Save ${venue.name}`
              }
              onClick={triggerSave}
              onAnimationEnd={() => setPoppingSave(false)}
              className={`btn-press absolute right-2 top-2 inline-flex h-9 w-9 items-center justify-center rounded-full border border-ink/10 backdrop-blur ${
                poppingSave ? "squash-pop ring-ripple" : ""
              } ${
                saved
                  ? "bg-accent text-white border-accent"
                  : "bg-surface/95 text-ink"
              }`}
            >
              <HeartIcon filled={saved} className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              {photoBadge}
            </div>
            <button
              type="button"
              aria-label={
                saved ? `Remove ${venue.name} from saved` : `Save ${venue.name}`
              }
              onClick={triggerSave}
              onAnimationEnd={() => setPoppingSave(false)}
              className={`btn-press inline-flex h-8 px-3 items-center justify-center rounded-full border text-xs font-semibold ${
                poppingSave ? "squash-pop" : ""
              } ${
                saved
                  ? "bg-accent border-accent text-white"
                  : "bg-subtle border-line text-ink hover:border-ink"
              }`}
            >
              {saved ? "Saved" : "Save"}
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-2 text-[11px] min-w-0">
          <span className="inline-flex shrink-0 items-center gap-1 font-semibold text-ink">
            <CuisineIcon
              cuisine={venue.cuisine}
              className="w-3.5 h-3.5 text-ink-2"
            />
            {venue.cuisine}
          </span>
          <span className="min-w-0 truncate text-right font-mono text-[10.5px] text-muted tabular">
            {venue.neighborhood}
            {distanceLabel
              ? ` · ${distanceLabel}`
              : venue.walk_min
                ? ` · ${venue.walk_min}m`
                : ""}
          </span>
        </div>

        <h3 className="font-display mt-1 text-base font-bold tracking-tight text-ink">
          {venue.name}
        </h3>

        <div className="mt-1 flex items-center gap-1.5 text-[11px]">
          <span
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${
              openStatus.isOpenNow
                ? "bg-matcha"
                : isClosedPerm
                  ? "bg-closed"
                  : "bg-line-strong"
            }`}
          />
          <span
            className={
              openStatus.isOpenNow
                ? "font-bold text-matcha-ink"
                : isClosedPerm
                  ? "font-semibold text-closed-ink"
                  : "text-muted font-medium"
            }
          >
            {openStatus.label}
          </span>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[10px]">
          {typeof matchPercent === "number" && !isClosedPerm && (
            <span className="rounded-md bg-accent-soft border border-accent/30 px-1.5 py-0.5 font-bold text-accent-ink tabular">
              ✨ {matchPercent}% match
            </span>
          )}
          {!isClosedPerm && primaryOffer && (
            <span
              title={primaryOffer.title}
              className="rounded-md bg-honey-soft border border-honey-border px-1.5 py-0.5 font-bold text-honey-ink tabular"
            >
              🏷️{" "}
              {primaryOffer.qualifierType === "meal_count" ||
              primaryOffer.qualifierType === "spend_threshold"
                ? formatOfferCardPill(primaryOffer)
                : primaryOffer.couponCode}
            </span>
          )}
          {!isClosedPerm &&
            (bench.tier === "Must Visit" || bench.tier === "Need to Try") && (
              <span
                className={`rounded-md px-1.5 py-0.5 font-bold tabular border ${
                  bench.tier === "Must Visit"
                    ? "bg-honey-soft text-honey-ink border-honey-border"
                    : "bg-accent text-white border-accent"
                }`}
              >
                {bench.score} · {bench.grade}
              </span>
            )}
          {venue.citations > 0 && (
            <span className="rounded-md bg-subtle border border-line px-1.5 py-0.5 font-semibold text-ink tabular">
              {venue.citations}x rec{venue.citations > 1 ? "s" : ""}
            </span>
          )}
          {videoCount > 0 && (
            <span className="rounded-md bg-accent-soft border border-accent/25 px-1.5 py-0.5 font-semibold text-accent-ink tabular">
              {videoCount} video{videoCount > 1 ? "s" : ""}
            </span>
          )}
          {!isClosedPerm && primaryEditorial && (
            <span
              className={`rounded-md px-1.5 py-0.5 font-semibold border truncate max-w-[180px] ${
                primaryEditorial.kind === "ranking"
                  ? "bg-honey-soft border-honey-border text-honey-ink"
                  : primaryEditorial.kind === "hat"
                    ? "bg-ink text-white border-ink"
                    : "bg-subtle border-line text-ink"
              }`}
              title={primaryEditorial.title}
            >
              {primaryEditorial.kind === "ranking"
                ? `🏆 ${primaryEditorial.badge}`
                : primaryEditorial.kind === "hat"
                  ? `🎩 ${primaryEditorial.badge}`
                  : primaryEditorial.badge}
            </span>
          )}
          {!isClosedPerm && venue.booking_mode === "embedded" && (
            <span className="rounded-md bg-matcha-soft border border-matcha-border px-1.5 py-0.5 font-semibold text-matcha-ink">
              Book in-app
            </span>
          )}
          {venue.google_rating && (
            <span className="inline-flex items-center gap-1 rounded-md bg-honey-soft border border-honey-border px-1.5 py-0.5 font-bold text-honey-ink tabular">
              <StarIcon className="w-3 h-3 text-honey" />
              {venue.google_rating.toFixed(1)}
            </span>
          )}
          {!isClosedPerm &&
            bench.reviewCount > 0 &&
            bench.avgUserRating !== undefined && (
              <span
                className="inline-flex items-center gap-1 rounded-md bg-matcha-soft border border-matcha-border px-1.5 py-0.5 font-semibold text-matcha-ink tabular"
                title={`${bench.reviewCount} diner review${bench.reviewCount > 1 ? "s" : ""}${
                  bench.photoReviewCount > 0
                    ? ` · ${bench.photoReviewCount} photo${bench.photoReviewCount > 1 ? "s" : ""}`
                    : ""
                }${bench.userDelta !== 0 ? ` · ${bench.userDelta > 0 ? "+" : ""}${bench.userDelta} Bench` : ""}`}
              >
                <StarIcon className="w-3 h-3 text-matcha" />
                {bench.avgUserRating.toFixed(1)} ({bench.reviewCount})
                {bench.photoReviewCount > 0 && (
                  <CameraIcon className="w-3 h-3 text-matcha-ink" />
                )}
              </span>
            )}
          {!isClosedPerm && liveWaitBadge && (
            <span
              className={`rounded-md px-1.5 py-0.5 font-semibold border tabular ${
                liveWaitBadge.dominantTier === "no_wait"
                  ? "bg-matcha-soft text-matcha-ink border-matcha-border"
                  : liveWaitBadge.dominantTier === "wait_15"
                    ? "bg-honey-soft text-honey-ink border-honey-border"
                    : "bg-rush-soft text-rush-ink border-rush-border"
              }`}
              title={`Reported by ${liveWaitBadge.reportCount} diner(s) in the last 3h`}
            >
              ⏱ {liveWaitBadge.label}
            </span>
          )}
          {onDislike && (
            <button
              type="button"
              aria-label={`Not for me: ${venue.name}`}
              title="Not for me — hide and tune down similar spots"
              onClick={(e) => {
                e.stopPropagation();
                onDislike(venue.id);
              }}
              className="btn-press rounded-md border border-line bg-surface px-1.5 py-0.5 font-semibold text-muted hover:border-closed hover:text-closed-ink"
            >
              👎
            </button>
          )}
          {onToggleTried && (
            <button
              type="button"
              onClick={triggerTried}
              onAnimationEnd={() => setPoppingTried(false)}
              className={`btn-press rounded-md px-2 py-0.5 font-semibold border ${
                poppingTried ? "squash-pop" : ""
              } ${
                tried
                  ? "bg-matcha-soft text-matcha-ink border-matcha-border"
                  : "bg-surface text-muted border-line hover:text-ink"
              }`}
            >
              {tried ? "✓ Tried" : "+ Tried"}
            </button>
          )}
          {onHostTable && !isClosedPerm && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onHostTable(venue);
              }}
              className="btn-press rounded-md px-2 py-0.5 font-semibold border bg-surface text-muted border-line hover:border-ink hover:text-ink"
            >
              + Host
            </button>
          )}
        </div>

        {!isClosedPerm && tonightSlots && tonightSlots.length > 0 && (
          <div className="mt-2 flex flex-wrap items-center gap-1 text-[10px]">
            <span className="font-mono font-bold uppercase text-matcha-ink">
              {tonightSlotDayLabel}:
            </span>
            {tonightSlots.slice(0, 3).map((slot) =>
              onBookSlot ? (
                <button
                  key={slot.time24}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onBookSlot(venue, slot.time24);
                  }}
                  aria-label={`Book ${venue.name} ${tonightSlotDayLabel.toLowerCase()} at ${slot.label}`}
                  className="btn-press rounded-md bg-matcha-soft border border-matcha-border px-1.5 py-0.5 font-mono font-semibold text-matcha-ink hover:bg-matcha hover:text-white transition tabular"
                >
                  {slot.label}
                </button>
              ) : (
                <span
                  key={slot.time24}
                  className="rounded-md bg-matcha-soft border border-matcha-border px-1.5 py-0.5 font-mono font-semibold text-matcha-ink tabular"
                >
                  {slot.label}
                </span>
              )
            )}
            {tonightSlots.length > 3 && (
              <span className="font-mono text-[10px] font-semibold text-muted">
                +{tonightSlots.length - 3}
              </span>
            )}
          </div>
        )}

        {matchReason && (
          <p className="mt-1.5 truncate text-[11px] font-semibold text-matcha-ink">
            Why: {matchReason}
          </p>
        )}

        <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted">
          {venue.pros[0] ? `Standout: ${venue.pros[0]}. ` : ""}
          {venue.tips}
        </p>
      </div>

      <div className="mt-3 pt-2.5 border-t border-line flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {uniqueHandles.length > 0 && (
            <div className="flex -space-x-1.5">
              {uniqueHandles.map((h) => (
                <CreatorAvatar
                  key={h.handle}
                  handle={h.handle}
                  platform={h.platform}
                  size="xs"
                />
              ))}
            </div>
          )}
          <span className="truncate text-[11px] text-muted">
            {uniqueHandles.length > 0
              ? uniqueHandles.map((h) => h.handle).join(", ")
              : venue.instagram_handle
                ? `@${venue.instagram_handle}`
                : venue.neighborhood}
          </span>
        </div>

        <div className="flex items-center gap-1 shrink-0 font-mono text-[10px] font-bold uppercase text-ink">
          {venue.sources.includes("x") && (
            <span className="rounded bg-subtle border border-line px-1.5 py-0.5">
              X
            </span>
          )}
          {venue.sources.includes("tiktok") && (
            <span className="rounded bg-subtle border border-line px-1.5 py-0.5">
              TT
            </span>
          )}
          {(venue.sources.includes("instagram") || venue.instagram_handle) && (
            <span className="rounded bg-accent-soft border border-accent/25 px-1.5 py-0.5 text-accent-ink">
              IG
            </span>
          )}
          {hasBroadsheet && (
            <span
              className="rounded bg-subtle border border-line px-1.5 py-0.5 text-ink"
              title="Featured on Broadsheet"
            >
              BS
            </span>
          )}
          {hasEditorialAward && (
            <span
              className="rounded bg-honey-soft border border-honey-border px-1.5 py-0.5 text-honey-ink"
              title="Global Rankings / Chef Hats"
            >
              🏆
            </span>
          )}
          {hasEditorial && !hasBroadsheet && !hasEditorialAward && (
            <span
              className="rounded bg-subtle border border-line px-1.5 py-0.5 text-ink"
              title="Press & Food Guide Coverage"
            >
              PRESS
            </span>
          )}
        </div>
      </div>
    </article>
  );
}
