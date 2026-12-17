"use client";

import React, { useEffect, useRef, useState } from "react";
import { computeBench } from "@/lib/bench";
import { getCityOpenStatus } from "@/lib/hours";
import {
  DEFAULT_FOOD_FINDER_QUERY,
  FOOD_BENCH_OPTIONS,
  FOOD_COST_OPTIONS,
  FOOD_DISTANCE_OPTIONS,
  FOOD_FEELING_OPTIONS,
  FOOD_PRIORITY_OPTIONS,
  FOOD_WHEN_OPTIONS,
  haversineDistanceKm,
  isVenueOpenForWhen,
  venueMatchesPriceFilter,
  type FoodFinderQuery,
  type FoodFinderResult,
  type RankedFoodVenue
} from "@/lib/food-finder";
import type { Venue, VenueReviewStats } from "@/lib/types";
import { getUpcomingCityBookingIso, resolveVenueBooking } from "@/lib/bookings";
import { isSafeHttpUrl } from "@/lib/url-safety";
import { BenchBadge } from "./BenchBadge";

interface FoodDeciderCarouselProps {
  cityName: string;
  hubShort: string;
  query: FoodFinderQuery;
  onChange: (next: FoodFinderQuery) => void;
  ranking: FoodFinderResult;
  pickedVenue: Venue | null;
  spinning: boolean;
  onSpin: (overrideQuery?: FoodFinderQuery) => void;
  onApplyToAtlas: (
    query: FoodFinderQuery,
    exactCount: number,
    closestVenueIds?: string[]
  ) => void;
  onInspectVenue: (venue: Venue) => void;
  onHostTable?: (venue: Venue) => void;
  onOpenBookingModal?: (
    venue: Venue,
    opts?: { dateTimeLocal?: string; guests?: number }
  ) => void;
  onRecordDirections?: (venueId: string) => void;
  gpsActive: boolean;
  distanceOrigin?: { lat: number; lng: number } | null;
  onRequestGps: () => void;
  tablesTonightCount?: number | null;
  tablesTonightLoading?: boolean;
  onShareNearMe?: () => void;
  shareNearMsg?: string | null;
  hasTasteSignals?: boolean;
  reviewStatsByVenue?: Record<string, VenueReviewStats>;
  onOpenSpinWheel?: () => void;
  excludeFromDefaultTopId?: string | null;
  excludeFromDefaultTopIds?: string[];
  nowDate?: Date;
}

const SLIDE_META = [
  {
    index: 0,
    shortTitle: "1. Craving",
    question: "What do you feel like?",
    nextHint: "When"
  },
  {
    index: 1,
    shortTitle: "2. When",
    question: "When do you want it?",
    nextHint: "Distance"
  },
  {
    index: 2,
    shortTitle: "3. Distance",
    question: "How far would you travel?",
    nextHint: "Score & Cost"
  },
  {
    index: 3,
    shortTitle: "4. Score & Cost",
    question: "Benchmark score & cost",
    nextHint: "Apply"
  }
] as const;

const FEELING_SHORT_BADGE: Record<string, string> = {
  coffee: "Coffee",
  lunch: "Lunch",
  dinner: "Dinner",
  bars: "Bars",
  dessert: "Sweets",
  deal: "50% Off",
  for_you: "For You"
};

const WHEN_SHORT_BADGE: Record<string, string> = {
  now: "Now",
  morning: "Morning",
  lunch: "Lunch",
  tonight: "Tonight",
  late: "Late"
};

const DIST_SHORT_BADGE: Record<string, string> = {
  walk_10: "≤800m",
  walk_20: "≤1.5km",
  ride_short: "≤3km",
  across_town: "≤5km"
};

const COST_SHORT_BADGE: Record<string, string> = {
  $: "$",
  $$: "$$",
  $$$: "$$$",
  treat: "$$$+"
};

export function FoodDeciderCarousel({
  cityName,
  hubShort,
  query,
  onChange,
  ranking,
  pickedVenue,
  spinning,
  onSpin,
  onApplyToAtlas,
  onInspectVenue,
  onHostTable,
  onOpenBookingModal,
  onRecordDirections,
  gpsActive,
  distanceOrigin = null,
  onRequestGps,
  tablesTonightCount = null,
  tablesTonightLoading = false,
  onShareNearMe,
  shareNearMsg = null,
  hasTasteSignals = false,
  reviewStatsByVenue,
  onOpenSpinWheel,
  excludeFromDefaultTopId = null,
  excludeFromDefaultTopIds,
  nowDate
}: FoodDeciderCarouselProps) {
  const [activeSlide, setActiveSlide] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const latestQueryRef = useRef(query);

  useEffect(() => {
    latestQueryRef.current = query;
  }, [query]);

  const isDirty =
    query.feeling !== DEFAULT_FOOD_FINDER_QUERY.feeling ||
    query.when !== DEFAULT_FOOD_FINDER_QUERY.when ||
    query.tablesTonightOnly !== DEFAULT_FOOD_FINDER_QUERY.tablesTonightOnly ||
    query.distance !== DEFAULT_FOOD_FINDER_QUERY.distance ||
    query.minBenchScore !== DEFAULT_FOOD_FINDER_QUERY.minBenchScore ||
    query.maxPrice !== DEFAULT_FOOD_FINDER_QUERY.maxPrice ||
    query.priority !== DEFAULT_FOOD_FINDER_QUERY.priority;

  const updateQuery = (patch: Partial<FoodFinderQuery>) => {
    const next = { ...latestQueryRef.current, ...patch };
    latestQueryRef.current = next;
    onChange(next);
  };

  const stepBadges: Array<string | null> = [
    query.feeling !== "roulette" ? (FEELING_SHORT_BADGE[query.feeling] ?? null) : null,
    query.when !== "anytime" || query.tablesTonightOnly
      ? [
          WHEN_SHORT_BADGE[query.when],
          query.tablesTonightOnly ? "Tables" : null
        ]
          .filter(Boolean)
          .join(" · ")
      : null,
    query.distance !== "any" ? (DIST_SHORT_BADGE[query.distance] ?? null) : null,
    query.minBenchScore > 0 || query.maxPrice !== "all"
      ? [
          query.minBenchScore > 0 ? `${query.minBenchScore}+` : null,
          query.maxPrice !== "all" ? COST_SHORT_BADGE[query.maxPrice] : null
        ]
          .filter(Boolean)
          .join(" · ")
      : null
  ];

  const goSlide = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(SLIDE_META.length - 1, nextIdx));
    setActiveSlide(clamped);
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    touchStartRef.current = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dx = t.clientX - start.x;
    const dy = t.clientY - start.y;
    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) goSlide(activeSlide + 1);
      else goSlide(activeSlide - 1);
    }
  };

  const rouletteFeelingOpt = FOOD_FEELING_OPTIONS[0];
  const cravingOptions = FOOD_FEELING_OPTIONS.slice(1);
  const forYouOpt = cravingOptions.find((o) => o.id === "for_you");
  const gridCravingOptions = cravingOptions.filter((o) => o.id !== "for_you");

  // Resolve featured card: explicit roulette pick if present, else #1 ranked spot
  const featuredEntry: RankedFoodVenue | null = (() => {
    if (pickedVenue) {
      const fromRanked = ranking.matches.find(
        (m) => m.venue.id === pickedVenue.id
      );
      if (fromRanked) return fromRanked;
      const bench = computeBench(pickedVenue, reviewStatsByVenue?.[pickedVenue.id]);
      const priceInfo = venueMatchesPriceFilter(pickedVenue, query.maxPrice);
      const whenInfo = isVenueOpenForWhen(pickedVenue, query.when, nowDate);
      const hasOrigin =
        distanceOrigin &&
        Number.isFinite(distanceOrigin.lat) &&
        Number.isFinite(distanceOrigin.lng);
      const distanceKm = hasOrigin
        ? Number(
            haversineDistanceKm(
              distanceOrigin.lat,
              distanceOrigin.lng,
              pickedVenue.lat,
              pickedVenue.lng
            ).toFixed(2)
          )
        : pickedVenue.dist_km || 0;
      const walkMin = hasOrigin
        ? Math.max(2, Math.round((distanceKm / 4.8) * 60))
        : pickedVenue.walk_min || 0;
      return {
        venue: pickedVenue,
        bench,
        distanceKm,
        walkMin,
        priceTier: priceInfo.displayPrice.replace(/^~/, "") as RankedFoodVenue["priceTier"],
        priceRank: priceInfo.effectiveRank,
        priceInferred: priceInfo.inferred,
        displayPrice: priceInfo.displayPrice,
        dealHelped: priceInfo.dealHelped,
        openForWhen: whenInfo.open,
        openNow: getCityOpenStatus(pickedVenue, nowDate).isOpenNow,
        openLabel: whenInfo.label,
        hasTonightTable: false,
        finderScore: bench.score,
        reasons: []
      };
    }
    const excludedTopIds = new Set<string>(excludeFromDefaultTopIds || []);
    if (excludeFromDefaultTopId) excludedTopIds.add(excludeFromDefaultTopId);
    if (!isDirty && excludedTopIds.size > 0) {
      return (
        ranking.matches.find(
          (m) => !excludedTopIds.has(m.venue.id) && m.openNow === true
        ) ??
        ranking.matches.find((m) => !excludedTopIds.has(m.venue.id)) ??
        ranking.matches[0] ??
        null
      );
    }
    return (
      ranking.matches.find((m) => m.openNow === true) ??
      ranking.matches[0] ??
      null
    );
  })();

  const runnerUps = featuredEntry
    ? ranking.matches
        .filter((m) => m.venue.id !== featuredEntry.venue.id)
        .slice(0, 5)
    : [];

  const slideInfo = SLIDE_META[activeSlide];

  return (
    <section
      aria-label="Food Decider Carousel"
      className="rounded-2xl border border-line bg-surface p-2.5 sm:py-2 space-y-1.5 shadow-card"
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <div className="font-mono text-[11px] font-bold uppercase tracking-wide text-accent">
            Food Decider · Roulette
          </div>
          <h2 className="font-display text-sm sm:text-[15px] font-bold text-ink leading-tight">
            {slideInfo.question}
          </h2>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          <span
            data-testid="finder-match-pill"
            role="status"
            aria-live="polite"
            aria-atomic="true"
            title="Matching dining spots (excludes beaches, walks & HQ)"
            className={`rounded-full border px-2 py-0.5 font-mono text-[11px] font-bold tabular ${
              ranking.exactCount > 0
                ? "border-matcha-border bg-matcha-soft text-matcha-ink"
                : "border-honey-border bg-honey-soft text-honey-ink"
            }`}
          >
            {ranking.exactCount > 0
              ? `${ranking.exactCount} ${ranking.exactCount === 1 ? "dining spot" : "dining spots"}`
              : "Closest picks"}
          </span>
          <span className="sr-only" role="status" aria-live="polite" aria-atomic="true">
            {pickedVenue
              ? `Roulette picked ${pickedVenue.name} in ${pickedVenue.neighborhood}`
              : ""}
          </span>
          {onOpenSpinWheel && (
            <button
              type="button"
              onClick={onOpenSpinWheel}
              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] inline-flex items-center gap-1 rounded-full border border-line-strong bg-mist dark:bg-sheet px-2.5 py-0.5 text-[11px] font-semibold text-ink hover:border-ink"
            >
              Food Wheel
            </button>
          )}
          {isDirty && (
            <button
              type="button"
              onClick={() => {
                onChange(DEFAULT_FOOD_FINDER_QUERY);
                setActiveSlide(0);
              }}
              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] rounded-full border border-line-strong bg-mist dark:bg-sheet px-2.5 py-0.5 text-[11px] font-semibold text-muted hover:border-ink hover:text-ink"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* 4-Step Progress & Navigation Pills */}
      <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
          {SLIDE_META.map((s) => {
            const active = activeSlide === s.index;
            const badge = stepBadges[s.index];
            return (
              <button
                key={s.index}
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => goSlide(s.index)}
                className={`btn-press shrink-0 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold border ${
                  active
                    ? "bg-accent-soft text-accent-ink border-accent/75"
                    : badge
                      ? "bg-accent-soft/60 text-accent-ink border-accent/55"
                      : "bg-mist dark:bg-sheet text-muted border-line-strong hover:border-ink hover:text-ink"
                }`}
              >
                <span>{s.shortTitle}</span>
                {badge && (
                  <span
                    className={`rounded-full px-1.5 py-0 text-[11px] font-bold ${
                      active
                        ? "bg-accent/15 text-accent-ink"
                        : "bg-surface text-ink"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
      </div>

      {/* Active Carousel Slide (swipeable) */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={() => {
          touchStartRef.current = null;
        }}
      >
        {activeSlide === 0 && (
          <div className="space-y-1">
            {/* Compact 2-column top strip: Roulette + For You */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
              <button
                type="button"
                aria-pressed={query.feeling === "roulette"}
                onClick={() => {
                  const nextQuery: FoodFinderQuery = {
                    ...latestQueryRef.current,
                    feeling: "roulette"
                  };
                  latestQueryRef.current = nextQuery;
                  onChange(nextQuery);
                  onSpin(nextQuery);
                }}
                className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] w-full flex items-center justify-between gap-2 rounded-xl border px-2.5 py-0.5 text-left transition-transform ${
                  spinning ? "scale-[0.98]" : ""
                } ${
                  query.feeling === "roulette"
                    ? "border-accent/75 bg-accent-soft text-accent-ink"
                    : "bg-mist dark:bg-sheet border-line-strong hover:border-ink text-ink"
                }`}
              >
                <div className="flex items-center gap-2 min-w-0">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="w-4 h-4 text-accent shrink-0"
                    aria-hidden="true"
                  >
                    <rect x="3" y="3" width="18" height="18" rx="4" />
                    <circle cx="8.5" cy="8.5" r="1" fill="currentColor" />
                    <circle cx="15.5" cy="8.5" r="1" fill="currentColor" />
                    <circle cx="12" cy="12" r="1" fill="currentColor" />
                    <circle cx="8.5" cy="15.5" r="1" fill="currentColor" />
                    <circle cx="15.5" cy="15.5" r="1" fill="currentColor" />
                  </svg>
                  <div className="min-w-0">
                    <div className="text-xs font-bold leading-tight truncate">
                      {rouletteFeelingOpt.label} · Surprise Me
                    </div>
                    <div
                      className={`text-[11px] leading-tight truncate ${
                        query.feeling === "roulette"
                          ? "text-accent-ink"
                          : "text-muted"
                      }`}
                    >
                      Bench, cost &amp; walk
                    </div>
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-white">
                  Pick 1
                </span>
              </button>

              {forYouOpt && (() => {
                const selected = query.feeling === forYouOpt.id;
                const sub = !hasTasteSignals ? "Top picks" : forYouOpt.sublabel;
                return (
                  <button
                    key={forYouOpt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateQuery({ feeling: forYouOpt.id })}
                    className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] w-full flex items-center justify-between gap-2 rounded-xl border px-2.5 py-0.5 text-left transition-colors ${
                      selected
                        ? "bg-ink text-ink-fg border-transparent"
                        : "bg-mist dark:bg-sheet border-line-strong hover:border-ink text-ink"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold leading-tight truncate">
                        {forYouOpt.label}
                      </div>
                      <div
                        className={`text-[11px] leading-tight truncate ${
                          selected ? "text-ink-fg/85" : "text-muted"
                        }`}
                      >
                        {sub}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        selected
                          ? "bg-ink-fg/15 text-ink-fg"
                          : "bg-surface border border-line text-ink"
                      }`}
                    >
                      {hasTasteSignals ? "Tailored" : "Smart"}
                    </span>
                  </button>
                );
              })()}
            </div>

            {/* Craving grid (NOTE: never use role="tab" here to preserve Explore For You tab selector) */}
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3 gap-1">
              {gridCravingOptions.map((opt) => {
                const selected = query.feeling === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateQuery({ feeling: opt.id })}
                    className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-xl border px-2.5 py-1.5 [@media(pointer:fine)]:sm:py-1 text-left transition-colors ${
                      selected
                        ? "bg-ink text-ink-fg border-transparent"
                        : "bg-mist dark:bg-sheet border-line-strong hover:border-ink text-ink"
                    }`}
                  >
                    <div className="text-[11.5px] font-semibold leading-tight truncate">
                      {opt.label}
                    </div>
                    <div
                      className={`text-[11px] leading-tight truncate ${
                        selected ? "text-ink-fg/85" : "text-muted"
                      }`}
                    >
                      {opt.sublabel}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeSlide === 1 && (
          <div className="space-y-2">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {FOOD_WHEN_OPTIONS.map((opt) => {
                const selected = query.when === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateQuery({ when: opt.id })}
                    className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border px-2.5 py-2 text-left ${
                      selected
                        ? "bg-ink text-ink-fg border-transparent"
                        : "bg-mist dark:bg-sheet text-ink border-line-strong hover:border-ink"
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">
                      {opt.label}
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 ${
                        selected ? "text-ink-fg/85" : "text-muted"
                      }`}
                    >
                      {opt.sublabel}
                    </div>
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-between gap-2 pt-0.5">
              <button
                type="button"
                aria-pressed={query.tablesTonightOnly}
                onClick={() =>
                  updateQuery({ tablesTonightOnly: !query.tablesTonightOnly })
                }
                className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                  query.tablesTonightOnly
                    ? "bg-matcha text-white border-matcha"
                    : "bg-mist dark:bg-sheet text-ink border-line-strong hover:border-ink"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current" />
                <span>
                  {tablesTonightLoading && query.tablesTonightOnly
                    ? "Checking Tables Tonight..."
                    : "Tables Tonight only"}
                </span>
                {typeof tablesTonightCount === "number" && (
                  <span
                    className={`rounded-full px-1.5 text-[11px] font-bold tabular ${
                      query.tablesTonightOnly
                        ? "bg-black/25 text-white"
                        : "bg-matcha-soft text-matcha-ink"
                    }`}
                  >
                    {tablesTonightCount}
                  </span>
                )}
              </button>
              <span className="text-[11px] text-muted">
                Checks live {cityName} hours
              </span>
            </div>
          </div>
        )}

        {activeSlide === 2 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] font-semibold text-ink">
                {gpsActive ? "Origin: From Your GPS" : `Origin: From ${hubShort}`}
              </span>
              <button
                type="button"
                onClick={onRequestGps}
                className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                  gpsActive
                    ? "border-matcha-border bg-matcha-soft text-matcha-ink"
                    : "bg-mist dark:bg-sheet text-ink border-line-strong hover:border-ink"
                }`}
              >
                {gpsActive ? "GPS Active · Refresh" : "Use My GPS"}
              </button>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
              {FOOD_DISTANCE_OPTIONS.map((opt) => {
                const selected = query.distance === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateQuery({ distance: opt.id })}
                    className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border px-2.5 py-2 text-left ${
                      selected
                        ? "bg-ink text-ink-fg border-transparent"
                        : "bg-mist dark:bg-sheet text-ink border-line-strong hover:border-ink"
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">
                      {opt.label}
                    </div>
                    <div
                      className={`text-[11px] mt-0.5 tabular ${
                        selected ? "text-ink-fg/85" : "text-muted"
                      }`}
                    >
                      {opt.sublabel}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {activeSlide === 3 && (
          <div className="space-y-2">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase text-muted">
                <span>Min Bench Score</span>
                <span className="font-mono">0–100 composite</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FOOD_BENCH_OPTIONS.map((opt) => {
                  const selected = query.minBenchScore === opt.score;
                  return (
                    <button
                      key={opt.score}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateQuery({ minBenchScore: opt.score })}
                      className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        selected
                          ? "bg-ink text-ink-fg border-transparent"
                          : "bg-mist dark:bg-sheet text-ink border-line-strong hover:border-ink"
                      }`}
                    >
                      <span
                        className={`rounded px-1 text-[11px] font-bold ${
                          selected
                            ? "bg-ink-fg/15 text-ink-fg"
                            : opt.score >= 82
                              ? "bg-matcha text-white"
                              : opt.score >= 70
                                ? "bg-matcha-hover text-white"
                                : "bg-subtle text-muted"
                        }`}
                      >
                        {opt.badge}
                      </span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="flex items-center justify-between text-[11px] font-bold uppercase text-muted">
                <span>Budget / Cost</span>
                <span>50% deals stretch up a tier</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FOOD_COST_OPTIONS.map((opt) => {
                  const selected = query.maxPrice === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateQuery({ maxPrice: opt.id })}
                      className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        selected
                          ? "bg-ink text-ink-fg border-transparent"
                          : "bg-mist dark:bg-sheet text-ink border-line-strong hover:border-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-[11px] font-bold uppercase text-muted">
                Ranking &amp; Roulette Weight
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FOOD_PRIORITY_OPTIONS.map((opt) => {
                  const selected = query.priority === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={selected}
                      onClick={() => updateQuery({ priority: opt.id })}
                      className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        selected
                          ? "bg-accent text-white border-accent/75"
                          : "bg-mist dark:bg-sheet text-ink border-line-strong hover:border-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[11px] text-muted">
                Weighted by Bench, cost &amp; walk.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Slide Footer Navigation */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => goSlide(activeSlide - 1)}
          disabled={activeSlide === 0}
          className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] rounded-full border border-line-strong bg-mist dark:bg-sheet px-3 py-0.5 text-[11px] font-semibold text-ink disabled:opacity-55 hover:border-ink"
        >
          <span aria-hidden="true">←</span> Back
        </button>
        <div className="flex items-center gap-1.5" aria-hidden="true">
          {SLIDE_META.map((s) => (
            <span
              key={s.index}
              className={`h-1.5 rounded-full transition-all ${
                activeSlide === s.index ? "w-4 bg-accent" : "w-1.5 bg-line-strong"
              }`}
            />
          ))}
        </div>
        {activeSlide < SLIDE_META.length - 1 ? (
          <button
            type="button"
            onClick={() => goSlide(activeSlide + 1)}
            className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] rounded-full border border-line-strong bg-surface px-3 py-0.5 text-[11px] font-semibold text-ink hover:border-ink"
          >
            Next: {slideInfo.nextHint} <span aria-hidden="true">→</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSpin()}
            className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] rounded-full bg-accent px-3 py-0.5 text-[11px] font-semibold text-white hover:bg-accent-hover"
          >
            Spin with Filters
          </button>
        )}
      </div>

      {/* Relaxed Notice */}
      {ranking.relaxed && ranking.relaxedNote && (
        <div className="rounded-xl border border-honey-border bg-honey-soft/75 px-2.5 py-1.5 text-[11px] font-medium text-honey-ink">
          {ranking.relaxedNote}
        </div>
      )}

      {/* Featured Result Card */}
      {featuredEntry &&
        (() => {
          const v = featuredEntry.venue;
          const upcomingBookingIso = getUpcomingCityBookingIso(
            nowDate ?? new Date(),
            v.city ??
              (cityName.toLowerCase().includes("melbourne")
                ? "melbourne"
                : "sydney")
          );
          const booking = resolveVenueBooking(v, {
            dateTimeLocal: upcomingBookingIso
          });
          const isEmbedBookable = Boolean(
            onOpenBookingModal &&
              booking.mode === "embedded" &&
              booking.embedUrl &&
              !booking.isClosed
          );
          const hasExternalBook = Boolean(
            booking.mode !== "walk_in" &&
              !booking.isClosed &&
              booking.externalUrl &&
              isSafeHttpUrl(booking.externalUrl)
          );
          const safeWalkHref = isSafeHttpUrl(v.urls.directions_from_here)
            ? v.urls.directions_from_here
            : undefined;
          const isRoulettePick = Boolean(pickedVenue && pickedVenue.id === v.id);
          const isOpenPositive =
            featuredEntry.openNow ||
            (query.when !== "anytime" &&
              featuredEntry.openForWhen &&
              !/^Closed/i.test(featuredEntry.openLabel));
          return (
            <div className="border-t border-line pt-1 space-y-1">
              <div className="flex items-start gap-2">
                {v.thumbnail && (
                  <img
                    src={v.thumbnail}
                    alt={v.name}
                    loading="lazy"
                    className="h-11 w-11 shrink-0 rounded-lg object-cover border border-line bg-muted-soft"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="rounded-[6px] px-1.5 py-0.5 font-mono text-[11px] font-bold uppercase bg-subtle border border-line text-muted">
                      {isRoulettePick ? (
                        <>
                          <span aria-hidden="true">🎲</span> Roulette Pick
                        </>
                      ) : (
                        <>
                          <span aria-hidden="true">★</span> Top Match
                        </>
                      )}
                    </span>
                    <BenchBadge
                      grade={featuredEntry.bench.grade}
                      score={featuredEntry.bench.score}
                      variant="compact"
                    />
                    <span className="rounded-[6px] px-1.5 py-0.5 font-mono text-[11px] font-bold tabular border border-line bg-subtle text-ink">
                      {featuredEntry.displayPrice}
                    </span>
                    {v.deal && (
                      <span className="rounded-[6px] px-1.5 py-0.5 font-mono text-[11px] font-bold border border-matcha-border bg-matcha-soft text-matcha-ink">
                        {v.deal.badge || "50% Deal"}
                      </span>
                    )}
                    {hasTasteSignals && typeof featuredEntry.tasteMatchPercent === "number" && (
                      <span className="rounded-[6px] px-1.5 py-0.5 font-mono text-[11px] font-bold tabular border border-accent/25 bg-accent-soft text-accent-ink">
                        {featuredEntry.tasteMatchPercent}% match
                      </span>
                    )}
                  </div>
                  <div className="mt-0.5 flex items-baseline justify-between gap-2 flex-wrap">
                    <strong className="text-xs font-bold text-ink truncate">
                      {v.name}
                    </strong>
                    <span className="text-[11px] font-medium text-muted tabular">
                      {featuredEntry.walkMin}m walk · {featuredEntry.distanceKm.toFixed(1)} km
                    </span>
                  </div>
                  <div className="text-[11px] text-muted truncate">
                    {v.neighborhood} ·{" "}
                    <span
                      className={
                        isOpenPositive
                          ? "font-semibold text-matcha-ink"
                          : "font-medium text-muted"
                      }
                    >
                      {featuredEntry.openLabel}
                    </span>
                    {featuredEntry.reasons[0] ? ` · ${featuredEntry.reasons[0]}` : ""}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onInspectVenue(v)}
                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-full border border-transparent bg-ink px-3 py-0.5 text-[11px] font-semibold text-ink-fg hover:bg-ink-2"
                >
                  View Spot
                </button>
                {isEmbedBookable && onOpenBookingModal ? (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenBookingModal(v, {
                        dateTimeLocal: upcomingBookingIso
                      })
                    }
                    className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-full border border-accent bg-accent px-3 py-0.5 text-[11px] font-semibold text-white hover:bg-accent-hover"
                  >
                    Book
                  </button>
                ) : hasExternalBook && booking.externalUrl ? (
                  <a
                    href={booking.externalUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-press inline-flex items-center gap-0.5 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-full border border-accent bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-accent-hover transition-colors"
                  >
                    <span>Book</span>
                    <span aria-hidden="true">↗</span>
                  </a>
                ) : null}
                {onHostTable && (
                  <button
                    type="button"
                    onClick={() => onHostTable(v)}
                    className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-full border border-line-strong bg-mist dark:bg-sheet px-2.5 py-0.5 text-[11px] font-semibold text-ink hover:border-ink transition-colors"
                  >
                    Meetup
                  </button>
                )}
                {safeWalkHref && (
                  <a
                    href={safeWalkHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Directions to ${v.name}`}
                    onClick={() => onRecordDirections?.(v.id)}
                    className="btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-full border border-line-strong bg-mist dark:bg-sheet px-2.5 py-0.5 text-[11px] font-semibold text-ink hover:border-ink transition-colors"
                  >
                    Directions
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onSpin()}
                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] ml-auto rounded-full border border-line-strong bg-mist dark:bg-sheet px-2.5 py-0.5 text-[11px] font-semibold text-ink hover:border-ink transition-colors"
                >
                  Spin Again
                </button>
              </div>
            </div>
          );
        })()}

      {/* Runner-Up Horizontal Mini-Carousel */}
      {runnerUps.length > 0 && (isDirty || Boolean(pickedVenue)) && (
        <div
          role="region"
          aria-label="Runner-up matches"
          className="flex items-stretch gap-2 overflow-x-auto snap-x no-scrollbar pb-0.5"
        >
          {runnerUps.map((m) => (
            <button
              key={m.venue.id}
              type="button"
              onClick={() => onInspectVenue(m.venue)}
              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[38px] snap-start shrink-0 w-[154px] rounded-xl border border-line-strong bg-mist dark:bg-sheet p-1.5 text-left hover:border-ink"
            >
              <div className="flex items-center justify-between gap-1">
                <BenchBadge
                  grade={m.bench.grade}
                  score={m.bench.score}
                  variant="compact"
                />
                <span className="font-mono text-[11px] font-semibold text-muted tabular">
                  {m.displayPrice} · {m.walkMin}m
                </span>
              </div>
              <div className="mt-1 text-[11px] font-bold text-ink truncate">
                {m.venue.name}
              </div>
              <div className="text-[11px] text-muted truncate">
                {m.venue.neighborhood}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Bottom Sync Row */}
      <div className="border-t border-line pt-2 mt-1.5 space-y-0.5">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <button
            type="button"
            onClick={() =>
              onApplyToAtlas(
                query,
                ranking.exactCount,
                ranking.exactCount === 0
                  ? ranking.matches.map((m) => m.venue.id)
                  : undefined
              )
            }
            className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-full border px-3.5 py-0.5 text-[11px] font-semibold transition ${
              isDirty
                ? "border-transparent bg-ink text-ink-fg hover:bg-ink-2"
                : "border-line-strong bg-surface text-ink hover:border-ink"
            }`}
          >
            {query.feeling === "for_you"
              ? `Open For You Picks (${Math.min(12, ranking.exactCount || ranking.matches.length)})`
              : ranking.exactCount > 0
                ? `Apply to Map & List (${ranking.exactCount})`
                : `Apply Closest Picks (${ranking.matches.length})`}
          </button>
          {onShareNearMe && (
            <button
              type="button"
              onClick={onShareNearMe}
              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-full border border-line-strong bg-surface px-3 py-0.5 text-[11px] font-semibold text-ink hover:border-matcha transition"
            >
              {shareNearMsg || "Share Near Me"}
            </button>
          )}
        </div>
        <p className="text-[11px] leading-tight text-muted">
          {isDirty
            ? "Standalone roulette · doesn\u2019t filter feed until applied"
            : "Standalone roulette · apply anytime to sync map & list"}
        </p>
      </div>
    </section>
  );
}
