"use client";

import React from "react";
import type { FilterState } from "@/lib/types";
import { CuisineIcon, FlameIcon, StarIcon } from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";

interface CommandFilterBarProps {
  filters: FilterState;
  onChange: (next: FilterState) => void;
  cuisines: string[];
  topCreators: Array<{ handle: string; count: number }>;
  totalMatching: number;
  totalVenues: number;
  gpsActive: boolean;
  onRequestGps: () => void;
  compact?: boolean;
}

export function CommandFilterBar({
  filters,
  onChange,
  cuisines,
  topCreators,
  totalMatching,
  totalVenues,
  gpsActive,
  onRequestGps,
  compact = false
}: CommandFilterBarProps) {
  const update = (patch: Partial<FilterState>) =>
    onChange({ ...filters, ...patch });

  const hasActiveFilters =
    Boolean(filters.search) ||
    filters.cuisine !== "All" ||
    filters.source !== "all" ||
    filters.creator !== "all" ||
    filters.maxDistanceKm !== null ||
    filters.minRating > 0 ||
    filters.minSentiment > 0 ||
    filters.minRecs > 0 ||
    filters.hot30dOnly ||
    filters.dealsOnly ||
    !filters.openOnly ||
    filters.savedOnly;

  const resetAll = () =>
    onChange({
      search: "",
      cuisine: "All",
      source: "all",
      creator: "all",
      maxDistanceKm: null,
      minRating: 0,
      minSentiment: 0,
      minRecs: 0,
      hot30dOnly: false,
      dealsOnly: false,
      openOnly: true,
      savedOnly: false
    });

  return (
    <section
      aria-label="Atlas filters"
      className={`w-full mx-auto rounded-2xl border border-line bg-white/95 backdrop-blur shadow-card ${
        compact ? "p-3" : "p-4"
      }`}
    >
      {/* Row 1: Search + Numeric Quality Filters (Rating, Sentiment, Recs, Distance) */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[200px]">
          <input
            type="search"
            value={filters.search}
            onChange={(e) => update({ search: e.target.value })}
            placeholder="Search venues, dishes, suburbs, or @handles..."
            className="w-full rounded-xl border border-line bg-paper/70 px-3.5 py-2 text-sm text-ink placeholder:text-muted focus:border-ink focus:bg-white focus:outline-none"
          />
        </div>

        {/* Min Google Rating */}
        <label className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-paper/70 px-2.5 py-1.5 text-xs font-medium text-ink">
          <StarIcon className="w-3.5 h-3.5 text-amber-500" />
          <select
            aria-label="Minimum Google rating"
            value={filters.minRating}
            onChange={(e) => update({ minRating: Number(e.target.value) })}
            className="bg-transparent focus:outline-none cursor-pointer"
          >
            <option value={0}>Any rating</option>
            <option value={4.0}>4.0+ Google</option>
            <option value={4.5}>4.5+ Google</option>
            <option value={4.7}>4.7+ Elite</option>
          </select>
        </label>

        {/* Min Sentiment */}
        <label className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-paper/70 px-2.5 py-1.5 text-xs font-medium text-ink">
          <select
            aria-label="Minimum sentiment score"
            value={filters.minSentiment}
            onChange={(e) => update({ minSentiment: Number(e.target.value) })}
            className="bg-transparent focus:outline-none cursor-pointer"
          >
            <option value={0}>Any sentiment</option>
            <option value={80}>80%+ positive</option>
            <option value={88}>88%+ beloved</option>
            <option value={92}>92%+ cult tier</option>
          </select>
        </label>

        {/* Min Recommendations */}
        <label className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-paper/70 px-2.5 py-1.5 text-xs font-medium text-ink">
          <select
            aria-label="Minimum recommendations"
            value={filters.minRecs}
            onChange={(e) => update({ minRecs: Number(e.target.value) })}
            className="bg-transparent focus:outline-none cursor-pointer"
          >
            <option value={0}>Any recs</option>
            <option value={2}>2+ recs</option>
            <option value={3}>3+ recs</option>
            <option value={5}>5+ recs</option>
          </select>
        </label>

        {/* Distance Radius */}
        <div className="inline-flex items-center gap-1 rounded-xl border border-line bg-paper/70 px-2.5 py-1.5 text-xs font-medium text-ink">
          <button
            type="button"
            onClick={onRequestGps}
            className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition ${
              gpsActive
                ? "bg-sky-600 text-white"
                : "bg-white text-ink border border-line hover:border-ink"
            }`}
          >
            {gpsActive ? "GPS On" : "Near Me"}
          </button>
          <select
            aria-label="Maximum distance"
            value={filters.maxDistanceKm ?? ""}
            onChange={(e) =>
              update({
                maxDistanceKm: e.target.value ? Number(e.target.value) : null
              })
            }
            className="bg-transparent focus:outline-none cursor-pointer"
          >
            <option value="">Any dist</option>
            <option value="0.8">Within 800m</option>
            <option value="1.5">Within 1.5 km</option>
            <option value="3">Within 3 km</option>
            <option value="5">Within 5 km</option>
          </select>
        </div>

        {/* Source Selector */}
        <select
          aria-label="Filter by source platform"
          value={filters.source}
          onChange={(e) => update({ source: e.target.value })}
          className="rounded-xl border border-line bg-paper/70 px-2.5 py-2 text-xs font-medium text-ink focus:outline-none cursor-pointer"
        >
          <option value="all">All sources</option>
          <option value="x">X / Twitter</option>
          <option value="tiktok">TikTok</option>
          <option value="instagram">Instagram</option>
          <option value="deal">EatClub / First Table</option>
        </select>

        {/* Creator Filter */}
        <select
          aria-label="Filter by person"
          value={filters.creator}
          onChange={(e) => update({ creator: e.target.value })}
          className="rounded-xl border border-line bg-paper/70 px-2.5 py-2 text-xs font-medium text-ink focus:outline-none cursor-pointer max-w-[165px]"
        >
          <option value="all">Any recommender</option>
          {topCreators.map((c) => (
            <option key={c.handle} value={c.handle}>
              {c.handle} ({c.count})
            </option>
          ))}
        </select>
      </div>

      {/* Row 2: Quick Momentum / Status Toggles + Active Creator Pill */}
      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => update({ hot30dOnly: !filters.hot30dOnly })}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition border ${
              filters.hot30dOnly
                ? "bg-flame text-white border-flame"
                : "bg-orange-50 text-orange-800 border-orange-200 hover:border-orange-400"
            }`}
          >
            <FlameIcon className="w-3.5 h-3.5" />
            Hot 30d
          </button>

          <button
            type="button"
            onClick={() => update({ dealsOnly: !filters.dealsOnly })}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition border ${
              filters.dealsOnly
                ? "bg-sage text-white border-sage"
                : "bg-emerald-50 text-emerald-800 border-emerald-200 hover:border-emerald-400"
            }`}
          >
            50% First Table &amp; EatClub
          </button>

          <button
            type="button"
            onClick={() => update({ openOnly: !filters.openOnly })}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition border ${
              filters.openOnly
                ? "bg-ink text-white border-ink"
                : "bg-paper text-muted border-line hover:text-ink"
            }`}
          >
            {filters.openOnly ? "Still Open Only" : "Including Closed"}
          </button>

          <button
            type="button"
            onClick={() => update({ savedOnly: !filters.savedOnly })}
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition border ${
              filters.savedOnly
                ? "bg-rose-maple text-white border-rose-maple"
                : "bg-paper text-ink border-line hover:border-ink"
            }`}
          >
            Saved Only
          </button>

          {filters.creator !== "all" && (
            <button
              type="button"
              onClick={() => update({ creator: "all" })}
              className="inline-flex items-center gap-1.5 rounded-full bg-rose-soft text-ink pl-1 pr-2.5 py-0.5 text-xs font-semibold border border-rose-200"
            >
              <CreatorAvatar handle={filters.creator} size="xs" />
              <span>{filters.creator}</span>
              <span className="text-muted">x</span>
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 text-xs text-muted">
          <span className="font-medium text-ink">
            {totalMatching} of {totalVenues} places
          </span>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAll}
              className="underline hover:text-ink font-medium"
            >
              Reset
            </button>
          )}
        </div>
      </div>

      {/* Row 3: Cuisine Strip with Custom Inline SVG Icons (zero emojis) */}
      <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        <button
          type="button"
          onClick={() => update({ cuisine: "All" })}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition ${
            filters.cuisine === "All"
              ? "bg-ink text-white border-ink"
              : "bg-paper/80 text-ink border-line hover:border-ink/40"
          }`}
        >
          All Cuisines
        </button>
        {cuisines.map((c) => {
          const active = filters.cuisine === c;
          return (
            <button
              key={c}
              type="button"
              onClick={() => update({ cuisine: active ? "All" : c })}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                active
                  ? "bg-ink text-white border-ink"
                  : "bg-paper/80 text-ink border-line hover:border-ink/40"
              }`}
            >
              <CuisineIcon cuisine={c} className="w-3.5 h-3.5" />
              <span>{c}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
