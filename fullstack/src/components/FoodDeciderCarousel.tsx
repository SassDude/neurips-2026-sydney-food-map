"use client";

import React, { useRef, useState } from "react";
import { computeBench } from "@/lib/bench";
import {
  DEFAULT_FOOD_FINDER_QUERY,
  FOOD_BENCH_OPTIONS,
  FOOD_COST_OPTIONS,
  FOOD_DISTANCE_OPTIONS,
  FOOD_FEELING_OPTIONS,
  FOOD_PRIORITY_OPTIONS,
  FOOD_WHEN_OPTIONS,
  isVenueOpenForWhen,
  venueMatchesPriceFilter,
  type FoodFinderQuery,
  type FoodFinderResult,
  type RankedFoodVenue
} from "@/lib/food-finder";
import type { Venue } from "@/lib/types";
import { isSafeHttpUrl } from "@/lib/url-safety";

interface FoodDeciderCarouselProps {
  cityName: string;
  hubShort: string;
  query: FoodFinderQuery;
  onChange: (next: FoodFinderQuery) => void;
  ranking: FoodFinderResult;
  pickedVenue: Venue | null;
  spinning: boolean;
  onSpin: (overrideQuery?: FoodFinderQuery) => void;
  onApplyToAtlas: (query: FoodFinderQuery, exactCount: number) => void;
  onInspectVenue: (venue: Venue) => void;
  onHostTable?: (venue: Venue) => void;
  onRecordDirections?: (venueId: string) => void;
  gpsActive: boolean;
  onRequestGps: () => void;
  tablesTonightCount?: number | null;
  tablesTonightLoading?: boolean;
  onShareNearMe?: () => void;
  shareNearMsg?: string | null;
  hasTasteSignals?: boolean;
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
  onRecordDirections,
  gpsActive,
  onRequestGps,
  tablesTonightCount = null,
  tablesTonightLoading = false,
  onShareNearMe,
  shareNearMsg = null,
  hasTasteSignals = false
}: FoodDeciderCarouselProps) {
  const [activeSlide, setActiveSlide] = useState(0);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const latestQueryRef = useRef(query);
  latestQueryRef.current = query;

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

  // Resolve featured card: explicit roulette pick if present, else #1 ranked spot
  const featuredEntry: RankedFoodVenue | null = (() => {
    if (pickedVenue) {
      const fromRanked = ranking.matches.find(
        (m) => m.venue.id === pickedVenue.id
      );
      if (fromRanked) return fromRanked;
      const bench = computeBench(pickedVenue);
      const priceInfo = venueMatchesPriceFilter(pickedVenue, query.maxPrice);
      const whenInfo = isVenueOpenForWhen(pickedVenue, query.when);
      return {
        venue: pickedVenue,
        bench,
        distanceKm: pickedVenue.dist_km || 0,
        walkMin: pickedVenue.walk_min || 0,
        priceTier: priceInfo.displayPrice.replace(/^~/, "") as RankedFoodVenue["priceTier"],
        priceRank: priceInfo.effectiveRank,
        priceInferred: priceInfo.inferred,
        displayPrice: priceInfo.displayPrice,
        dealHelped: priceInfo.dealHelped,
        openForWhen: whenInfo.open,
        openLabel: whenInfo.label,
        hasTonightTable: false,
        finderScore: bench.score,
        reasons: []
      };
    }
    return ranking.matches[0] ?? null;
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
      className="rounded-xl border border-line bg-surface p-3 space-y-2.5"
    >
      {/* Header Row */}
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div className="min-w-0">
          <div className="font-mono text-[10px] font-bold uppercase tracking-wide text-accent">
            Food Decider · Roulette
          </div>
          <h3 className="font-display text-sm sm:text-[15px] font-bold text-ink leading-snug">
            {slideInfo.question}
          </h3>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap shrink-0">
          <span
            data-testid="finder-match-pill"
            className={`rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold tabular ${
              ranking.exactCount > 0
                ? "border-matcha-border bg-matcha-soft text-matcha-ink"
                : "border-honey-border bg-honey-soft text-honey-ink"
            }`}
          >
            {ranking.exactCount > 0
              ? `${ranking.exactCount} ${ranking.exactCount === 1 ? "spot" : "spots"}`
              : "Closest picks"}
          </span>
          {isDirty && (
            <button
              type="button"
              onClick={() => {
                onChange(DEFAULT_FOOD_FINDER_QUERY);
                setActiveSlide(0);
              }}
              className="btn-press rounded-full border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold text-muted hover:text-ink"
            >
              Reset
            </button>
          )}
          <button
            type="button"
            onClick={() => onSpin()}
            className={`btn-press rounded-full bg-accent px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-accent-hover transition-transform ${
              spinning ? "scale-[0.95]" : ""
            }`}
          >
            Spin Roulette
          </button>
        </div>
      </div>

      {/* 4-Step Progress & Navigation Pills */}
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => goSlide(activeSlide - 1)}
          disabled={activeSlide === 0}
          aria-label="Previous question"
          className="btn-press shrink-0 h-7 w-7 inline-flex items-center justify-center rounded-full border border-line bg-subtle text-xs font-bold text-ink disabled:opacity-35 hover:border-ink"
        >
          ←
        </button>
        <div className="flex flex-1 items-center gap-1 overflow-x-auto no-scrollbar">
          {SLIDE_META.map((s) => {
            const active = activeSlide === s.index;
            const badge = stepBadges[s.index];
            return (
              <button
                key={s.index}
                type="button"
                aria-current={active ? "step" : undefined}
                onClick={() => goSlide(s.index)}
                className={`btn-press shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold border ${
                  active
                    ? "bg-ink text-white border-ink"
                    : badge
                      ? "bg-accent-soft text-accent-ink border-accent/30"
                      : "bg-subtle text-muted border-line hover:text-ink"
                }`}
              >
                <span>{s.shortTitle}</span>
                {badge && (
                  <span
                    className={`rounded-full px-1.5 py-0 text-[9.5px] font-bold ${
                      active ? "bg-white/20 text-white" : "bg-surface text-ink"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          type="button"
          onClick={() => goSlide(activeSlide + 1)}
          disabled={activeSlide === SLIDE_META.length - 1}
          aria-label="Next question"
          className="btn-press shrink-0 h-7 w-7 inline-flex items-center justify-center rounded-full border border-line bg-subtle text-xs font-bold text-ink disabled:opacity-35 hover:border-ink"
        >
          →
        </button>
      </div>

      {/* Active Carousel Slide (swipeable) */}
      <div
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        className="rounded-xl border border-line bg-subtle/70 p-2.5"
      >
        {activeSlide === 0 && (
          <div className="space-y-2">
            {/* Roulette hero option */}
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
              className={`btn-press w-full flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left ${
                query.feeling === "roulette"
                  ? "border-accent bg-accent-soft text-accent-ink"
                  : "border-line bg-surface text-ink hover:border-accent"
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <span className="text-base leading-none" aria-hidden="true">
                  🎲
                </span>
                <div className="min-w-0">
                  <div className="text-xs font-bold leading-tight">
                    {rouletteFeelingOpt.label} · Surprise Me
                  </div>
                  <div className="text-[10.5px] opacity-80 truncate">
                    {rouletteFeelingOpt.sublabel} weighted by Bench score, cost &amp; walk
                  </div>
                </div>
              </div>
              <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[10px] font-bold text-white">
                Spin
              </span>
            </button>

            {/* Craving grid (NOTE: never use role="tab" here to preserve Explore For You tab selector) */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
              {cravingOptions.map((opt) => {
                const selected = query.feeling === opt.id;
                const sub =
                  opt.id === "for_you" && !hasTasteSignals
                    ? "Top picks"
                    : opt.sublabel;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={selected}
                    onClick={() => updateQuery({ feeling: opt.id })}
                    className={`btn-press rounded-xl border px-2.5 py-1.5 text-left ${
                      selected
                        ? "bg-ink text-white border-ink"
                        : "bg-surface text-ink border-line hover:border-ink"
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight truncate">
                      {opt.label}
                    </div>
                    <div
                      className={`text-[9.5px] truncate mt-0.5 ${
                        selected ? "text-white/75" : "text-muted"
                      }`}
                    >
                      {sub}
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
                    className={`btn-press rounded-xl border px-2.5 py-2 text-left ${
                      selected
                        ? "bg-ink text-white border-ink"
                        : "bg-surface text-ink border-line hover:border-ink"
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">
                      {opt.label}
                    </div>
                    <div
                      className={`text-[9.5px] mt-0.5 ${
                        selected ? "text-white/75" : "text-muted"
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
                className={`btn-press inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold ${
                  query.tablesTonightOnly
                    ? "bg-matcha text-white border-matcha"
                    : "bg-surface text-ink border-line hover:border-ink"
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
                    className={`rounded-full px-1.5 text-[9.5px] font-bold tabular ${
                      query.tablesTonightOnly
                        ? "bg-white/20 text-white"
                        : "bg-matcha-soft text-matcha-ink"
                    }`}
                  >
                    {tablesTonightCount}
                  </span>
                )}
              </button>
              <span className="text-[10px] text-muted">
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
                className={`btn-press rounded-full border px-2.5 py-1 text-[10.5px] font-semibold ${
                  gpsActive
                    ? "border-matcha-border bg-matcha-soft text-matcha-ink"
                    : "border-line bg-surface text-ink hover:border-ink"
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
                    className={`btn-press rounded-xl border px-2.5 py-2 text-left ${
                      selected
                        ? "bg-ink text-white border-ink"
                        : "bg-surface text-ink border-line hover:border-ink"
                    }`}
                  >
                    <div className="text-[11px] font-bold leading-tight">
                      {opt.label}
                    </div>
                    <div
                      className={`text-[9.5px] mt-0.5 tabular ${
                        selected ? "text-white/75" : "text-muted"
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
          <div className="space-y-2.5">
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-bold uppercase text-muted">
                <span>Min RestaurantBench Score</span>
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
                      className={`btn-press inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        selected
                          ? "bg-ink text-white border-ink"
                          : "bg-surface text-ink border-line hover:border-ink"
                      }`}
                    >
                      <span
                        className={`rounded px-1 text-[9.5px] font-bold ${
                          selected
                            ? "bg-white/20 text-white"
                            : opt.score >= 82
                              ? "bg-honey-soft text-honey-ink"
                              : opt.score >= 70
                                ? "bg-accent-soft text-accent-ink"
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
              <div className="flex items-center justify-between text-[10px] font-bold uppercase text-muted">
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
                      className={`btn-press rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        selected
                          ? "bg-ink text-white border-ink"
                          : "bg-surface text-ink border-line hover:border-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-[10px] font-bold uppercase text-muted">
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
                      className={`btn-press rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                        selected
                          ? "bg-accent text-white border-accent"
                          : "bg-surface text-ink border-line hover:border-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-muted">
                Bench score &amp; cost actively weight both top picks and Roulette spin odds.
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
          className="btn-press rounded-full border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink disabled:opacity-40 hover:border-ink"
        >
          ← Back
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
            className="btn-press rounded-full border border-line bg-ink px-3 py-1 text-[11px] font-semibold text-white hover:bg-ink-2"
          >
            Next: {slideInfo.nextHint} →
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onSpin()}
            className="btn-press rounded-full bg-accent px-3 py-1 text-[11px] font-semibold text-white hover:bg-accent-hover"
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
          const safeWalkHref = isSafeHttpUrl(v.urls.directions_from_here)
            ? v.urls.directions_from_here
            : undefined;
          const isRoulettePick = Boolean(pickedVenue && pickedVenue.id === v.id);
          return (
            <div className="rounded-xl border border-line bg-subtle p-2.5 space-y-2">
              <div className="flex items-start gap-2.5">
                {v.thumbnail && (
                  <img
                    src={v.thumbnail}
                    alt={v.name}
                    loading="lazy"
                    className="h-12 w-12 shrink-0 rounded-lg object-cover border border-line bg-muted-soft"
                  />
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1 flex-wrap">
                    <span className="rounded px-1.5 py-0.5 font-mono text-[9.5px] font-bold uppercase bg-surface border border-line text-muted">
                      {isRoulettePick ? "🎲 Roulette Pick" : "★ Top Match"}
                    </span>
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular border ${
                        featuredEntry.bench.tier === "Must Visit"
                          ? "bg-honey-soft text-honey-ink border-honey-border"
                          : featuredEntry.bench.tier === "Need to Try"
                            ? "bg-accent text-white border-accent"
                            : "bg-ink text-white border-ink"
                      }`}
                    >
                      {featuredEntry.bench.score} · {featuredEntry.bench.grade}
                    </span>
                    <span className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular border border-line bg-surface text-ink">
                      {featuredEntry.displayPrice}
                    </span>
                    {v.deal && (
                      <span className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold border border-matcha-border bg-matcha-soft text-matcha-ink">
                        {v.deal.badge || "50% Deal"}
                      </span>
                    )}
                    {typeof featuredEntry.tasteMatchPercent === "number" && (
                      <span className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular border border-accent/25 bg-accent-soft text-accent-ink">
                        ✨ {featuredEntry.tasteMatchPercent}% match
                      </span>
                    )}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2 flex-wrap">
                    <strong className="text-xs font-bold text-ink truncate">
                      {v.name}
                    </strong>
                    <span className="text-[10.5px] font-medium text-muted tabular">
                      {featuredEntry.walkMin}m walk · {featuredEntry.distanceKm.toFixed(1)} km
                    </span>
                  </div>
                  <div className="text-[10.5px] text-muted truncate">
                    {v.neighborhood} ·{" "}
                    <span
                      className={
                        featuredEntry.openForWhen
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
                  className="btn-press rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-white hover:bg-ink-2"
                >
                  Inspect
                </button>
                {onHostTable && (
                  <button
                    type="button"
                    onClick={() => onHostTable(v)}
                    className="btn-press rounded-full border border-line bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                  >
                    + Host
                  </button>
                )}
                {safeWalkHref && (
                  <a
                    href={safeWalkHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => onRecordDirections?.(v.id)}
                    className="btn-press rounded-full bg-accent-soft border border-accent/25 px-2.5 py-1 text-[11px] font-semibold text-accent-ink"
                  >
                    Walk
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => onSpin()}
                  className="btn-press ml-auto rounded-full border border-accent/30 bg-surface px-2.5 py-1 text-[11px] font-semibold text-accent-ink hover:border-accent"
                >
                  Spin Again
                </button>
              </div>
            </div>
          );
        })()}

      {/* Runner-Up Horizontal Mini-Carousel */}
      {runnerUps.length > 0 && (
        <div
          aria-label="Runner-up matches"
          className="flex items-stretch gap-2 overflow-x-auto snap-x no-scrollbar pb-0.5"
        >
          {runnerUps.map((m) => (
            <button
              key={m.venue.id}
              type="button"
              onClick={() => onInspectVenue(m.venue)}
              className="btn-press snap-start shrink-0 w-[166px] rounded-xl border border-line bg-subtle p-2 text-left hover:border-ink"
            >
              <div className="flex items-center justify-between gap-1">
                <span className="rounded bg-surface border border-line px-1.5 py-0.5 font-mono text-[9.5px] font-bold text-ink tabular">
                  {m.bench.score} · {m.bench.grade}
                </span>
                <span className="font-mono text-[10px] font-semibold text-muted tabular">
                  {m.displayPrice} · {m.walkMin}m
                </span>
              </div>
              <div className="mt-1 text-[11px] font-bold text-ink truncate">
                {m.venue.name}
              </div>
              <div className="text-[10px] text-muted truncate">
                {m.venue.neighborhood}
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Bottom Sync Row */}
      <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
        <button
          type="button"
          onClick={() => onApplyToAtlas(query, ranking.exactCount)}
          className="btn-press rounded-full bg-ink px-3.5 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2"
        >
          Apply to Map &amp; List ({ranking.exactCount})
        </button>
        {onShareNearMe && (
          <button
            type="button"
            onClick={onShareNearMe}
            className="btn-press rounded-full border border-matcha-border bg-matcha-soft px-3 py-1.5 text-[11px] font-semibold text-matcha-ink hover:border-matcha transition"
          >
            {shareNearMsg || "Share Near Me"}
          </button>
        )}
      </div>
    </section>
  );
}
