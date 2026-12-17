"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type {
  BookingTimeSlot,
  LiveWaitSummary,
  Venue,
  VenueReviewStats
} from "@/lib/types";
import { getCityOpenStatus, listedDinnerDays } from "@/lib/hours";
import { isSafeHttpUrl } from "@/lib/url-safety";
import { privateRoomFor } from "@/lib/private-dining";
import { approvedPhotography, videoPreview } from "@/lib/approved-photography";
import { roomCaution } from "@/lib/business-dining";
import { getSetMenu, sampleDish } from "@/lib/venue-menus";
import { searchDish } from "@/lib/venue-search";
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
  priority?: boolean;
  matchPercent?: number;
  matchReason?: string;
  onToggleSave: (venueId: string) => void;
  onToggleTried?: (venueId: string) => void;
  onDislike?: (venueId: string) => void;
  onHostTable?: (venue: Venue) => void;
  onBookSlot?: (venue: Venue, time24: string) => void;
  onDinnerBooking?: (venue: Venue) => void;
  dishQuery?: string;
  privateDining?: boolean;
  onOpen: (venue: Venue) => void;
  distanceLabel?: string;
  officeOrigin?: { lat: number; lng: number };
  dinnerGuests?: number;
  onWalk?: () => void;
  nowDate?: Date;
}


function formatConciseNeighborhood(neighborhood: string): string {
  const trimmed = (neighborhood || "").trim();
  if (!trimmed) return "";
  return trimmed.split(/\s*[/,•·]\s*/)[0]?.trim() || trimmed;
}

function dinnerHoursLabel(venue: Venue, verified: boolean): string {
  const days = verified ? listedDinnerDays(venue) : null;
  if (!days?.length) return "Confirm dinner hours";
  return days.length === 7 ? "Evening hours listed daily" : `Evenings: ${days.join(", ")}`;
}

export const VenueCard = React.memo(function VenueCard({
  venue,
  saved,
  tried = false,
  reviewStats,
  liveWaitBadge,
  tonightSlots,
  tonightSlotDayLabel = "Tonight",
  index = 0,
  priority = false,
  matchPercent,
  matchReason,
  onToggleSave,
  onToggleTried,
  onDislike,
  onHostTable,
  onBookSlot,
  onDinnerBooking,
  dishQuery,
  privateDining,
  onOpen,
  distanceLabel,
  officeOrigin,
  dinnerGuests,
  onWalk,
  nowDate
}: VenueCardProps) {
  const [poppingSave, setPoppingSave] = useState(false);
  const [poppingTried, setPoppingTried] = useState(false);
  const [failedPhotos, setFailedPhotos] = useState<string[]>([]);
  // The loader also credits the default video thumbnail as a verified venue photo.
  const roomPhoto = onDinnerBooking || privateDining ? venue.photos?.find(photo =>
    photo.url && !failedPhotos.includes(photo.url) &&
    /^verified\b/i.test(photo.credit) &&
    /\b(dining[- ](?:room|area|hall)|interior)\b/i.test(photo.caption) &&
    !/ytimg\.com|youtube\.com/i.test(photo.url) &&
    !/\b(video|thumbnail|poster)\b/i.test(photo.caption) &&
    !venue.youtube_videos.some(video => video.thumbnailUrl === photo.url)
  ) : undefined;
  const candidate = !onDinnerBooking && !privateDining ? approvedPhotography(venue) : undefined;
  const photo = candidate && !failedPhotos.includes(candidate.url) ? candidate : undefined;
  const thumbnail = roomPhoto?.url ?? photo?.url ?? (venue.thumbnail && !failedPhotos.includes(venue.thumbnail) ? venue.thumbnail : undefined);
  const preview = videoPreview(venue, thumbnail);
  const prioritizeImage = priority && index === 0;
  const portrait = preview?.portrait && !onDinnerBooking && !privateDining;
  const saveRafRef = useRef<number | null>(null);
  const triedRafRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (saveRafRef.current !== null) {
        window.cancelAnimationFrame(saveRafRef.current);
        saveRafRef.current = null;
      }
      if (triedRafRef.current !== null) {
        window.cancelAnimationFrame(triedRafRef.current);
        triedRafRef.current = null;
      }
    };
  }, []);
  const isClosedPerm = venue.business_status === "CLOSED_PERMANENTLY";
  const openStatus = useMemo(
    () => getCityOpenStatus(venue, nowDate),
    [venue, nowDate]
  );
  const temporarilyClosed = venue.business_status === "CLOSED_TEMPORARILY";
  const verifiedOpen = openStatus.isVerifiedHours && openStatus.isOpenNow;
  const bench = useMemo(
    () => computeBench(venue, reviewStats),
    [venue, reviewStats]
  );
  const allRecommenders = useMemo(
    () => resolveVenueRecommenders(venue),
    [venue]
  );
  const recCount =
    allRecommenders.length > 0 ? allRecommenders.length : venue.citations;
  const uniqueHandles = allRecommenders.slice(0, 3);
  const conciseNeighborhood = formatConciseNeighborhood(venue.neighborhood);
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
    <span className="rounded-[6px] bg-closed-soft border border-closed-border px-2 py-0.5 text-[11px] font-bold text-closed-ink shadow-sm">
      Closed
    </span>
  ) : venue.deal ? (
    <span className="rounded-[6px] bg-accent px-2 py-0.5 text-[11px] font-bold text-white border border-white/25 shadow-sm">
      {venue.deal.badge}
    </span>
  ) : primaryOffer ? (
    <span className="rounded-[6px] bg-accent px-2 py-0.5 text-[11px] font-bold text-white border border-white/25 shadow-sm">
      {formatOfferCardPill(primaryOffer)}
    </span>
  ) : null;

  const triggerSave = (e: React.MouseEvent) => {
    e.stopPropagation();
    setPoppingSave(false);
    if (saveRafRef.current !== null) {
      window.cancelAnimationFrame(saveRafRef.current);
    }
    saveRafRef.current = window.requestAnimationFrame(() => {
      saveRafRef.current = null;
      setPoppingSave(true);
    });
    onToggleSave(venue.id);
  };

  const triggerTried = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!onToggleTried) return;
    setPoppingTried(false);
    if (triedRafRef.current !== null) {
      window.cancelAnimationFrame(triedRafRef.current);
    }
    triedRafRef.current = window.requestAnimationFrame(() => {
      triedRafRef.current = null;
      setPoppingTried(true);
    });
    onToggleTried(venue.id);
  };

  const walkText = distanceLabel || (venue.walk_min ? `${venue.walk_min}m` : "");
  const walkingUrl = officeOrigin && [officeOrigin, venue].every(({ lat, lng }) =>
    Number.isFinite(lat) && Math.abs(lat) <= 90 && Number.isFinite(lng) && Math.abs(lng) <= 180
  ) ? "https://www.google.com/maps/dir/?" + new URLSearchParams({
    api: "1",
    origin: `${officeOrigin.lat},${officeOrigin.lng}`,
    destination: `${venue.lat},${venue.lng}`,
    travelmode: "walking"
  }) : undefined;

  const rawEditorialWhy =
    matchReason ||
    (venue.pros[0] ? venue.pros[0] : venue.tips || venue.tiktok_buzz || "");
  const editorialWhy = rawEditorialWhy
    .trim()
    .replace(/^[a-z]/, (c) => c.toUpperCase());

  const contextBadges: React.ReactNode[] = [];
  if (!isClosedPerm && venue.booking_mode === "embedded") {
    contextBadges.push(
      <span
        key="book"
        className="shrink-0 whitespace-nowrap rounded-[6px] bg-matcha-soft px-1.5 py-0.5 font-semibold text-matcha-ink"
      >
        Instant booking
      </span>
    );
  }
  if (!isClosedPerm && liveWaitBadge) {
    contextBadges.push(
      <span
        key="wait"
        className={`inline-flex shrink-0 whitespace-nowrap items-center gap-1 rounded-[6px] px-1.5 py-0.5 font-semibold border border-transparent tabular ${
          liveWaitBadge.dominantTier === "no_wait"
            ? "bg-matcha-soft/80 text-matcha-ink"
            : liveWaitBadge.dominantTier === "wait_15"
              ? "bg-honey-soft/80 text-honey-ink"
              : "bg-rush-soft/80 text-rush-ink"
        }`}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinecap="round"
          strokeLinejoin="round"
          className="w-2.5 h-2.5 shrink-0"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="10" />
          <polyline points="12 6 12 12 16 14" />
        </svg>
        <span>{liveWaitBadge.label}</span>
      </span>
    );
  }
  const dining = Boolean(onDinnerBooking || privateDining);
  const googleRating = venue.google_rating ? (
    <span className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-ink tabular">
      Google<span className="sr-only"> rating </span>
      <StarIcon className="h-3.5 w-3.5 text-honey" />
      {venue.google_rating.toFixed(1)}/5<span className="sr-only"> stars</span>
    </span>
  ) : null;
  const dinnerMenu = onDinnerBooking && getSetMenu(venue, dinnerGuests);
  const dish = dishQuery && !isClosedPerm ? searchDish(venue, dishQuery) : undefined;
  const sample = !dishQuery?.trim() && !onDinnerBooking && !isClosedPerm ? sampleDish(venue) : undefined;
  const mediaAspect = onDinnerBooking ? "max-sm:h-28 sm:min-h-36 sm:aspect-[2/1]" : "max-sm:h-[120px] sm:min-h-32 sm:aspect-[16/10]";
  const listedRoom = privateDining || onDinnerBooking ? privateRoomFor(venue) : undefined;
  const room = onDinnerBooking && listedRoom?.minGuests && dinnerGuests && dinnerGuests < listedRoom.minGuests
    ? undefined : listedRoom;
  const caution = dining && !isClosedPerm ? roomCaution(venue) : null;
  const noiseWarning = caution && /\b(loud|nois[ey]|live music|deafening|acoustics)\b/i.test(caution);
  const detail = dining && !isClosedPerm
    ? [
        caution && `Watch out: ${caution}`,
        listedRoom?.description,
        !noiseWarning && (listedRoom || caution ? "Acoustics unknown" : "Acoustics unknown. Request a quiet table.")
      ].filter(Boolean).join(" · ")
    : editorialWhy;
  const roomSource = listedRoom && !isClosedPerm
    ? new URL(listedRoom.url).hostname.replace(/^www\./, "")
    : null;
  const eveningLabel = onDinnerBooking && !isClosedPerm && !temporarilyClosed
    ? dinnerHoursLabel(venue, openStatus.isVerifiedHours)
    : null;


  const headerOverlay = (
    <div className={`absolute inset-0 z-[2] flex flex-col justify-between p-2.5 max-sm:px-3 pb-2 min-w-0`}>
      <div className="order-2 flex items-end justify-between gap-2 min-w-0">
        <h3 className="font-display min-w-0 flex-1 text-xl sm:text-[19px] font-bold leading-tight tracking-[-0.02em] text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.5)]">
          <button
            type="button"
            data-venue-open="true"
            onClick={() => onOpen(venue)}
            className="flex min-h-[44px] w-full items-end text-left text-inherit cursor-pointer focus-visible:outline-2 focus-visible:outline-white after:pointer-events-none after:content-[''] after:absolute after:inset-0"
          >
            <span className="line-clamp-2 max-w-full break-words rounded-md bg-black/65 px-1.5 py-0.5" title={venue.name}>{venue.name}</span>
          </button>
        </h3>
      </div>
      <div className="order-1 flex items-start justify-between gap-2">
        <div className="min-w-0">{photoBadge}</div>
        <button
          type="button"
          aria-pressed={saved}
          aria-label={`Save ${venue.name}`}
          title={saved ? `Saved ${venue.name}` : `Save ${venue.name}`}
          onClick={triggerSave}
          onAnimationEnd={() => setPoppingSave(false)}
          className={`btn-press relative z-20 inline-flex min-h-[44px] min-w-[44px] px-2.5 py-2 shrink-0 items-center justify-center rounded-full sm:backdrop-blur-[2px] border transition ${
            saved
              ? "bg-accent border-accent text-white hover:bg-accent-hover"
              : thumbnail
                ? "bg-black/65 hover:bg-black/80 border-white/30 text-white"
                : "bg-white/15 hover:bg-white/25 border-white/30 text-white"
          } ${poppingSave ? "squash-pop ring-ripple" : ""}`}
        >
          <HeartIcon filled={saved} className="w-[18px] h-[18px]" />
        </button>
      </div>
    </div>
  );

  return (
    <article
      data-venue-card="true"
      style={{ "--stagger-i": index } as React.CSSProperties}
      onClick={(e) => {
        const el = e.target as HTMLElement | null;
        if (el && !el.closest("button, a, input, select, details")) {
          onOpen(venue);
        }
      }}
      className={`anim-card-enter hover-lift group relative isolate min-w-0 overflow-hidden flex flex-col cursor-pointer rounded-2xl border shadow-card has-[[data-venue-open]:focus-visible]:ring-2 has-[[data-venue-open]:focus-visible]:ring-accent has-[[data-venue-open]:focus-visible]:ring-offset-2 ${
        isClosedPerm
          ? "border-dashed border-closed-border bg-closed-soft/60"
          : "border-line bg-surface"
      }`}
    >
      {thumbnail ? (
        <div
          data-venue-media="true"
          className={`relative ${mediaAspect} w-full overflow-hidden bg-stone-950 ${portrait ? "bg-gradient-to-br from-stone-700 to-stone-950" : ""}`}
        >
          <div className="absolute inset-0">
            <img
              key={thumbnail}
              src={thumbnail}
              onError={() => setFailedPhotos(previous => [...previous, thumbnail])}
              alt={roomPhoto?.caption ?? photo?.caption ?? ""}
              referrerPolicy="no-referrer"
              loading={prioritizeImage ? "eager" : "lazy"}
              fetchPriority={prioritizeImage ? "high" : undefined}
              className={`absolute inset-0 z-0 h-full w-full object-cover transition duration-300 ease-out ${
                preview ? "scale-[1.12] group-hover:scale-[1.15]" : "group-hover:scale-[1.03]"
              } ${
                isClosedPerm ? "grayscale-[45%] opacity-80" : ""
              }`}
            />
          </div>
          <div
            aria-hidden="true"
            className={`pointer-events-none absolute inset-0 z-[1]`}
            style={{
              background:
                portrait
                  ? "linear-gradient(180deg, transparent 44%, rgba(16,14,12,0.72) 76%, rgba(16,14,12,0.95))"
                  : "linear-gradient(180deg, transparent 44%, rgba(16,14,12,0.68) 74%, rgba(16,14,12,0.90) 100%)"
            }}
          />
          {headerOverlay}
        </div>
      ) : (
        <div
          data-venue-header="true"
          className={`relative ${mediaAspect} w-full overflow-hidden bg-gradient-to-br from-stone-800 via-stone-900 to-stone-950 text-white`}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 z-[1] flex flex-col items-center justify-center gap-1.5 px-14 pb-3 text-center max-sm:justify-start max-sm:pt-2"
          >
            <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-white/10 bg-white/[0.06] shadow-inner">
              <CuisineIcon
                cuisine={venue.cuisine}
                className="w-6 h-6 text-white/45"
              />
            </div>
          </div>
          {headerOverlay}
        </div>
      )}

      <div className="flex flex-1 flex-col justify-between px-3 pt-1.5 pb-1 sm:p-3.5 bg-surface">
        <div className="space-y-0.5 sm:space-y-1">
          <div className="flex flex-wrap items-center gap-x-1 sm:gap-x-1.5 gap-y-0.5 text-[13px] leading-snug sm:text-sm font-medium text-ink-2">
            {conciseNeighborhood && (
              <span className="min-w-0 break-words" title={venue.neighborhood}>
                {conciseNeighborhood}
              </span>
            )}
            {venue.price && (
              <>
                {conciseNeighborhood && (
                  <span aria-hidden="true" className="shrink-0">
                    ·
                  </span>
                )}
                <span className="shrink-0 whitespace-nowrap">{venue.price}</span>
              </>
            )}
            {walkText && (
              <>
                {(conciseNeighborhood || venue.price) && (
                  <span aria-hidden="true" className="shrink-0">
                    ·
                  </span>
                )}
                <span className="shrink-0 whitespace-nowrap">{walkText}</span>
              </>
            )}
            <span
              suppressHydrationWarning
              className={`inline-flex min-w-0 items-center gap-1.5 font-semibold ${
                verifiedOpen
                  ? "text-matcha-ink"
                  : isClosedPerm
                    ? "text-closed-ink"
                    : "text-ink-2"
              }`}
            >
              <span
                suppressHydrationWarning
                className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                  verifiedOpen
                    ? "bg-matcha"
                    : isClosedPerm
                      ? "bg-closed"
                      : "bg-line-strong"
                }`}
              />
              <span
                suppressHydrationWarning
              >
                <span className="break-words">{isClosedPerm ? "Closed" : !openStatus.isVerifiedHours ? openStatus.label : verifiedOpen ? "Likely open" : "Likely closed"}</span>
                {!temporarilyClosed && !isClosedPerm && (
                  <span className="block text-xs font-normal text-ink-2">{openStatus.sublabel}</span>
                )}
              </span>
            </span>
            {openStatus.sourceUrl && (
              <a href={openStatus.sourceUrl} target="_blank" rel="noopener noreferrer"
                className="relative z-10 inline-flex min-h-11 items-center text-xs font-medium text-accent-ink underline underline-offset-2">
                Official hours ↗<span className="sr-only"> for {venue.name} (opens in a new tab)</span>
              </a>
            )}
            {!isClosedPerm && isSafeHttpUrl(venue.urls?.google_maps_exact) && (
              <a href={venue.urls.google_maps_exact} target="_blank" rel="noopener noreferrer"
                className="relative z-10 inline-flex min-h-11 items-center text-xs font-medium text-accent-ink underline underline-offset-2">
                Hours on Google Maps ↗<span className="sr-only"> for {venue.name} (opens in a new tab)</span>
              </a>
            )}
          </div>

          {/* Keep seating warnings and room availability visible in full. */}
          <p className={`text-sm leading-snug ${dining ? "text-ink" : "line-clamp-2 text-ink-2"}`}>
            <span className="font-bold sm:font-semibold text-ink">{venue.cuisine}</span>
            {detail && (dining || (!sample && !dish)) && ` · ${detail}`}
            {listedRoom && !room && roomSource && (
              <a href={listedRoom.url} target="_blank" rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-xs text-ink-2 underline underline-offset-2">
                Room minimum · {roomSource} · Checked {listedRoom.checked} ↗
              </a>
            )}
          </p>
          {sample && <a href={sample.url} target="_blank" rel="noopener noreferrer"
            onClick={event => event.stopPropagation()} className="relative z-10 block min-h-11 py-1 text-sm text-ink">
            <span className="flex items-baseline justify-between gap-2 font-semibold">
              <span className="min-w-0 break-words underline underline-offset-2">{sample.name}</span>
              <span className="shrink-0 tabular-nums">${sample.priceAUD.toFixed(2)}</span>
            </span>
            <span className="block text-xs text-ink-2">Menu checked {sample.checked} · {sample.label}</span>
          </a>}
          {dish && <a href={dish.url} target="_blank" rel="noopener noreferrer"
            onClick={event => event.stopPropagation()} className="relative z-10 block min-h-11 break-words py-1 text-sm text-ink">
            <span className="font-semibold underline underline-offset-2">{dish.name}</span>
            <span className="font-semibold tabular-nums">
              {dish.priceAUD !== undefined
                ? ` · ${dish.freshness === "Recently checked" ? "" : "Previously "}$${dish.priceAUD.toFixed(2)}`
                : dish.setMenu ? " · Part of a set menu" : " · Price not listed"}
              {dish.sharingOnly && " · To share"}
            </span>
            <span className="block text-[13px] text-ink-2">
              {dish.label} · {dish.event && `Event${dish.eventDate ? " " + dish.eventDate : ""} · `}
              {dish.verified ? `Checked ${dish.checked}` : "Check date unverified"}
              {dish.freshness !== "Recently checked" && ` · ${dish.freshness}`}
            </span>
          </a>}
          {(dinnerMenu || walkingUrl) && (
            <div className="flex flex-wrap items-center justify-between gap-x-2 sm:gap-x-3 text-sm font-semibold">
              {dinnerMenu && (
                <a className="relative z-10 flex min-h-11 flex-col justify-center text-ink max-sm:whitespace-nowrap"
                  title={dinnerMenu.label}
                  href={dinnerMenu.url} target="_blank" rel="noopener noreferrer" onClick={event => event.stopPropagation()}>
                  <span className="underline underline-offset-2"><span className="max-sm:sr-only">{dinnerMenu.label}</span><span aria-hidden="true" className="sm:hidden">Menu</span> · ${dinnerMenu.priceAUD} pp</span>
                  {(!dish || dish.url !== dinnerMenu.url || dish.checked !== dinnerMenu.checked) && (
                    <span className="text-xs font-normal text-ink-2">Checked {dinnerMenu.checked}</span>
                  )}
                </a>
              )}
              {dinnerMenu && dinnerGuests && (
                <span className="flex-1 basis-24 text-ink-2 font-medium">
                  ${Number((dinnerMenu.priceAUD * dinnerGuests).toFixed(2))} for {dinnerGuests} before extras
                </span>
              )}
              {walkingUrl && (
                <a href={walkingUrl} target="_blank" rel="noopener noreferrer" onClick={onWalk}
                  aria-label={`Walking directions from office to ${venue.name} in Google Maps (opens in a new tab)`}
                  className="inline-flex min-h-11 [@media(pointer:fine)]:md:min-h-8 items-center text-accent-ink underline underline-offset-4">
                  <span>Walk<span className="max-sm:sr-only">ing directions</span></span> <span aria-hidden="true" className="ml-1">↗</span>
                </a>
              )}
            </div>
          )}
          {room && eveningLabel && (
            <p className="text-sm leading-snug text-ink-2">{eveningLabel}</p>
          )}

          {(room || onDinnerBooking) && !isClosedPerm ? (
            <div className="relative z-20 flex flex-wrap items-center justify-between gap-2 max-sm:pt-0.5">
              {room ? (
                <a
                  className="inline-flex min-h-11 flex-1 basis-36 flex-col items-center justify-center rounded-2xl border border-line-strong px-2 py-1 text-center text-sm font-semibold text-ink hover:bg-subtle"
                  href={room.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-description={`${roomSource} checked ${room.checked}`}
                  aria-label={`Private room enquiries at ${venue.name} (opens in a new tab)`}
                >
                  <span>Private room ↗</span>
                  <span className="text-xs font-normal text-ink-2 [overflow-wrap:anywhere]">{roomSource} · Checked {room.checked}</span>
                </a>
              ) : (
                <span className="flex-1 sm:basis-32 text-sm font-medium leading-snug text-ink-2">{eveningLabel}</span>
              )}
              {onDinnerBooking && (
                <button
                  type="button"
                  className="btn-press min-h-11 flex-1 sm:basis-32 whitespace-nowrap rounded-full bg-ink px-1 sm:px-3 py-1 text-sm font-bold sm:font-semibold text-ink-fg hover:bg-ink-2"
                  aria-label={`${room ? "Standard table booking options" : "Booking options"} for ${venue.name}`}
                  onClick={() => onDinnerBooking(venue)}
                >
                  {room ? "Standard table" : "Booking options"}
                </button>
              )}
            </div>
          ) : !privateDining && contextBadges.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-[13px]">
              {contextBadges}
            </div>
          )}

          {!privateDining && !isClosedPerm && tonightSlots && tonightSlots.length > 0 && (
            <div className="relative z-20 flex sm:flex-wrap items-center gap-1 pt-0.5 text-[13px] whitespace-nowrap">
              <span className="font-bold text-matcha-ink sm:font-mono sm:uppercase">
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
                    className="btn-press group/slot inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] py-1 [@media(pointer:fine)]:sm:py-0"
                  >
                    <span className="inline-flex items-center justify-center rounded-full bg-matcha-soft border border-matcha-border h-7 px-1 sm:px-2.5 font-semibold text-matcha-ink group-hover/slot:bg-matcha group-hover/slot:text-white transition tabular">
                      {slot.label}
                    </span>
                  </button>
                ) : (
                  <span
                    key={slot.time24}
                    className="inline-flex items-center rounded-full bg-matcha-soft border border-matcha-border h-7 px-1 sm:px-2.5 font-mono font-semibold text-matcha-ink tabular"
                  >
                    {slot.label}
                  </span>
                )
              )}
            </div>
          )}

          <div className="flex sm:flex-wrap items-start justify-between gap-x-2 sm:gap-x-3 text-[13px] min-[375px]:text-sm text-ink-2">
            {isClosedPerm ? googleRating : (
              <details className="min-w-0 flex-1 basis-48">
                <summary className="w-fit max-w-full min-h-11 cursor-pointer py-3 leading-5 font-medium marker:text-accent-ink">
                  {googleRating}
                  <span className="whitespace-nowrap tabular font-semibold text-ink">{googleRating && " · "}Guide {Math.round(bench.score)}/100</span>
                  <span className="sr-only"> for {venue.name}</span>
                </summary>
                <div className="space-y-1 rounded-lg bg-subtle p-2.5 leading-snug">
                  <p>
                    <strong className="block text-ink">Guide score {Math.round(bench.score)}/100</strong>
                    RestaurantBench combines recommendations, ratings, sentiment, recent buzz and access.
                  </p>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 tabular">
                    {typeof matchPercent === "number" && <span>{matchPercent}% match</span>}
                    {recCount > 0 && <span>{recCount} recommendation{recCount === 1 ? "" : "s"}</span>}
                    {bench.reviewCount > 0 && bench.avgUserRating !== undefined && (
                      <span className="inline-flex items-center gap-1">
                        Diners {bench.avgUserRating.toFixed(1)}/5 ({bench.reviewCount})
                        {bench.photoReviewCount > 0 && <CameraIcon className="h-3.5 w-3.5" />}
                      </span>
                    )}
                    {primaryEditorial && <span title={primaryEditorial.title}>{primaryEditorial.badge}</span>}
                    {videoCount > 0 && !portrait && <span>{videoCount} video{videoCount === 1 ? "" : "s"}</span>}
                  </div>
                </div>
              </details>
            )}
            {portrait && (
              <a href={preview.source} target="_blank" rel="noopener noreferrer"
                aria-label={`YouTube preview for ${venue.name} (opens in a new tab)`}
                className="inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-1 font-semibold text-accent-ink hover:underline">
                <span aria-hidden="true">&#9654;</span> <span className="max-[379px]:sr-only">YouTube</span>
              </a>
            )}
          </div>
          {photo && (
            <p className="flex flex-wrap items-center gap-x-2 text-xs text-ink-2">
              <a href={photo.source} target="_blank" rel="noopener noreferrer"
                className="inline-flex min-h-11 min-w-11 items-center justify-center">
                <span className="underline underline-offset-2">Photo by {photo.author}</span>
                <span className="sr-only"> on Wikimedia Commons (opens in a new tab)</span>
              </a>
              <a href={photo.licenceUrl} target="_blank" rel="noopener noreferrer"
                className="inline-flex min-h-11 min-w-11 items-center justify-center underline underline-offset-2">
                <span>{photo.licence}</span><span className="sr-only"> (opens in a new tab)</span>
              </a>
              <span>{photo.year} · Cropped</span>
            </p>
          )}
        </div>

        {/* Footer: Creator Avatars + Quick Actions */}
        <div className="mt-0.5 sm:mt-1.5 flex sm:flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-line pt-1 sm:pt-1.5">
          <div className="flex flex-1 sm:basis-24 items-center gap-1.5 min-w-0">
            {uniqueHandles.length > 0 && (
              <div className="flex -space-x-1.5 max-[379px]:[&>*:not(:first-child)]:hidden">
                {uniqueHandles.map((h) => (
                  <CreatorAvatar
                    key={h.handle}
                    handle={h.handle}
                    platform={h.platform}
                    size="xs"
                    decorative
                  />
                ))}
              </div>
            )}
            <span className="min-w-0 text-[13px] font-medium text-ink max-sm:truncate sm:[overflow-wrap:anywhere]">
              {allRecommenders.length > 0
                ? `${allRecommenders[0].handle}${
                    allRecommenders.length > 1 ? ` +${allRecommenders.length - 1}` : ""
                  }`
                : venue.instagram_handle
                  ? `@${venue.instagram_handle}`
                  : null}
            </span>
          </div>

          <div className="relative z-20 ml-auto flex shrink-0 sm:shrink sm:flex-wrap items-center gap-2 sm:gap-1.5 text-[11px]">
            {onDislike && (
              <button
                type="button"
                aria-label={`Not for me: ${venue.name}`}
                title="Not for me — hide and tune down similar spots"
                onClick={(e) => {
                  e.stopPropagation();
                  onDislike(venue.id);
                }}
                className="btn-press group/dislike inline-flex min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[30px] [@media(pointer:fine)]:sm:min-w-[30px] items-center justify-center py-1.5 sm:py-0"
              >
                <span className="inline-flex h-8 w-8 [@media(pointer:fine)]:sm:h-7 [@media(pointer:fine)]:sm:w-7 items-center justify-center rounded-full text-ink-2 group-hover/dislike:bg-closed-soft group-hover/dislike:text-closed-ink transition">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-3.5 h-3.5"
                    aria-hidden="true"
                  >
                    <path d="M17 14V2" />
                    <path d="M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88Z" />
                  </svg>
                </span>
              </button>
            )}
            {onToggleTried && (
              <button
                type="button"
                aria-pressed={tried}
                aria-label={`Been to ${venue.name}`}
                onClick={triggerTried}
                onAnimationEnd={() => setPoppingTried(false)}
                className={`btn-press group/been inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] items-center justify-center ${
                  poppingTried ? "squash-pop" : ""
                }`}
              >
                <span
                  className={`inline-flex items-center justify-center rounded-full h-11 [@media(pointer:fine)]:sm:h-8 px-2.5 sm:px-3 text-[13px] sm:text-xs font-semibold whitespace-nowrap transition ${
                    tried
                      ? "bg-matcha-soft text-matcha-ink"
                      : "bg-subtle text-ink ring-1 ring-inset ring-line-strong group-hover/been:bg-line"
                  }`}
                >
                  {tried ? "✓ Been" : "+ Been"}
                </span>
              </button>
            )}
            {onHostTable && !isClosedPerm && (
              <button
                type="button"
                aria-label={`Host meetup at ${venue.name}`}
                onClick={(e) => {
                  e.stopPropagation();
                  onHostTable(venue);
                }}
                className="btn-press group/host inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] items-center justify-center"
              >
                <span className="inline-flex items-center justify-center rounded-full h-11 [@media(pointer:fine)]:sm:h-8 px-2.5 sm:px-3 text-[13px] sm:text-xs font-semibold whitespace-nowrap bg-subtle text-ink ring-1 ring-inset ring-line-strong group-hover/host:bg-line transition">
                  Meetup
                </span>
              </button>
            )}
            {(!primaryEditorial || isClosedPerm) &&
              (hasBroadsheet || hasEditorialAward || hasEditorial) && (
              <span
                title={
                  primaryEditorial?.badge ||
                  (hasBroadsheet ? "Broadsheet Sydney" : "Press pick")
                }
                className="hidden sm:inline-flex items-center gap-1 font-mono text-[11px] font-bold uppercase text-muted"
              >
                {hasBroadsheet && "Broadsheet"}
                {!hasBroadsheet && hasEditorialAward && "Awarded"}
                {!hasBroadsheet && !hasEditorialAward && "Press"}
              </span>
            )}
          </div>
        </div>
      </div>
    </article>
  );
});
