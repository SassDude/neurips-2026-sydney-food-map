"use client";

import React, { useState } from "react";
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

const DIETARY_OPTIONS = [
  { id: "all", label: "Any dietary / group" },
  { id: "vegetarian", label: "Vegetarian-friendly" },
  { id: "halal_friendly", label: "Halal-friendly" },
  { id: "gluten_free", label: "Gluten-free options" },
  { id: "walk_in", label: "Walk-in friendly" },
  { id: "groups_6_plus", label: "Groups 6+" }
];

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
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const update = (patch: Partial<FilterState>) =>
    onChange({ ...filters, ...patch });

  const activeAdvancedCount =
    (filters.minRating > 0 ? 1 : 0) +
    (filters.minSentiment > 0 ? 1 : 0) +
    (filters.minRecs > 0 ? 1 : 0) +
    (filters.maxDistanceKm !== null ? 1 : 0) +
    (filters.source !== "all" ? 1 : 0) +
    (filters.creator !== "all" ? 1 : 0) +
    (filters.dietary !== "all" ? 1 : 0) +
    (filters.benchTier !== "all" ? 1 : 0) +
    (filters.hot30dOnly ? 1 : 0) +
    (filters.dealsOnly ? 1 : 0) +
    (filters.openNowOnly ? 1 : 0) +
    (filters.savedOnly ? 1 : 0) +
    (filters.triedOnly ? 1 : 0);

  const hasAnyFilter =
    Boolean(filters.search) ||
    filters.cuisine !== "All" ||
    !filters.openOnly ||
    activeAdvancedCount > 0;

  const resetAll = () =>
    onChange({
      search: "",
      cuisine: "All",
      source: "all",
      creator: "all",
      dietary: "all",
      benchTier: "all",
      maxDistanceKm: null,
      minRating: 0,
      minSentiment: 0,
      minRecs: 0,
      hot30dOnly: false,
      dealsOnly: false,
      openOnly: true,
      openNowOnly: false,
      savedOnly: false,
      triedOnly: false
    });

  const activePill = (isActive: boolean) =>
    isActive
      ? "bg-ink text-white border-ink shadow-sm"
      : "bg-paper/70 text-ink border-line hover:border-ink/40";

  return (
    <>
      <section
        aria-label="Atlas filters"
        className={`w-full mx-auto rounded-2xl border border-line bg-white/95 backdrop-blur shadow-card ${
          compact ? "p-2.5 sm:p-3" : "p-3 sm:p-4"
        }`}
      >
        {/* MOBILE COMPACT BAR (< 768px): 1 clean row + Cuisine strip so map/cards stay above the fold */}
        <div className="md:hidden space-y-2">
          <div className="flex items-center gap-1.5">
            <input
              type="search"
              value={filters.search}
              onChange={(e) => update({ search: e.target.value })}
              placeholder="Search spots, dishes, @handles..."
              className="flex-1 min-w-0 rounded-xl border border-line bg-paper/80 px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:border-ink focus:bg-white focus:outline-none"
            />
            <button
              type="button"
              onClick={() => update({ openNowOnly: !filters.openNowOnly })}
              className={`shrink-0 rounded-xl px-2.5 py-2.5 text-xs font-semibold border transition ${
                filters.openNowOnly
                  ? "bg-emerald-700 text-white border-emerald-700"
                  : "bg-paper text-ink border-line"
              }`}
            >
              Open Now
            </button>
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold border transition ${
                activeAdvancedCount > 0
                  ? "bg-ink text-white border-ink"
                  : "bg-white text-ink border-line"
              }`}
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="w-3.5 h-3.5"
                aria-hidden="true"
              >
                <path d="M4 6h16M7 12h10M10 18h4" strokeLinecap="round" />
              </svg>
              <span>Filters</span>
              {activeAdvancedCount > 0 && (
                <span className="rounded-full bg-rose-maple px-1.5 text-[10px] text-white">
                  {activeAdvancedCount}
                </span>
              )}
            </button>
          </div>

          <div className="flex items-center justify-between text-[11px] text-muted px-0.5">
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={onRequestGps}
                className={`shrink-0 rounded-full px-2.5 py-1 font-semibold border ${
                  gpsActive
                    ? "bg-sky-600 text-white border-sky-600"
                    : "bg-paper text-ink border-line"
                }`}
              >
                {gpsActive ? "GPS On" : "Near Me"}
              </button>
              <button
                type="button"
                onClick={() => update({ hot30dOnly: !filters.hot30dOnly })}
                className={`shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold border ${
                  filters.hot30dOnly
                    ? "bg-flame text-white border-flame"
                    : "bg-orange-50 text-orange-900 border-orange-200"
                }`}
              >
                <FlameIcon className="w-3 h-3" />
                Hot 30d
              </button>
              <button
                type="button"
                onClick={() => update({ dealsOnly: !filters.dealsOnly })}
                className={`shrink-0 rounded-full px-2.5 py-1 font-semibold border ${
                  filters.dealsOnly
                    ? "bg-sage text-white border-sage"
                    : "bg-emerald-50 text-emerald-900 border-emerald-200"
                }`}
              >
                50% Deals
              </button>
            </div>
            <span className="shrink-0 pl-2 font-semibold text-ink">
              {totalMatching} spots
            </span>
          </div>
        </div>

        {/* DESKTOP FULL BAR (>= 768px) */}
        <div className="hidden md:block">
          <div className="flex flex-wrap items-center gap-1.5">
            <div className="relative flex-1 min-w-[160px]">
              <input
                type="search"
                value={filters.search}
                onChange={(e) => update({ search: e.target.value })}
                placeholder="Search spots, dishes, @handles..."
                className="w-full rounded-xl border border-line bg-paper/70 px-3 py-1.5 text-xs text-ink placeholder:text-muted focus:border-ink focus:bg-white focus:outline-none"
              />
            </div>

            <label
              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-semibold transition ${activePill(filters.minRating > 0)}`}
            >
              <StarIcon className="w-3.5 h-3.5 text-amber-400" />
              <select
                aria-label="Minimum Google rating"
                value={filters.minRating}
                onChange={(e) => update({ minRating: Number(e.target.value) })}
                className="bg-transparent focus:outline-none cursor-pointer"
              >
                <option value={0} className="text-ink bg-white">Rating</option>
                <option value={4.0} className="text-ink bg-white">4.0+</option>
                <option value={4.5} className="text-ink bg-white">4.5+</option>
                <option value={4.7} className="text-ink bg-white">4.7+</option>
              </select>
            </label>

            <label
              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-semibold transition ${activePill(filters.minSentiment > 0)}`}
            >
              <select
                aria-label="Minimum sentiment score"
                value={filters.minSentiment}
                onChange={(e) =>
                  update({ minSentiment: Number(e.target.value) })
                }
                className="bg-transparent focus:outline-none cursor-pointer"
              >
                <option value={0} className="text-ink bg-white">Sentiment</option>
                <option value={80} className="text-ink bg-white">80%+</option>
                <option value={88} className="text-ink bg-white">88%+</option>
                <option value={92} className="text-ink bg-white">92%+</option>
              </select>
            </label>

            <label
              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1.5 text-xs font-semibold transition ${activePill(filters.minRecs > 0)}`}
            >
              <select
                aria-label="Minimum recommendations"
                value={filters.minRecs}
                onChange={(e) => update({ minRecs: Number(e.target.value) })}
                className="bg-transparent focus:outline-none cursor-pointer"
              >
                <option value={0} className="text-ink bg-white">Recs</option>
                <option value={2} className="text-ink bg-white">2+ recs</option>
                <option value={3} className="text-ink bg-white">3+ recs</option>
                <option value={5} className="text-ink bg-white">5+ recs</option>
              </select>
            </label>

            <select
              aria-label="RestaurantBench tier"
              value={filters.benchTier}
              onChange={(e) => update({ benchTier: e.target.value })}
              className={`rounded-xl border px-2 py-1.5 text-xs font-semibold focus:outline-none cursor-pointer transition ${activePill(filters.benchTier !== "all")}`}
            >
              <option value="all" className="text-ink bg-white">Bench Tier</option>
              <option value="Must Visit" className="text-ink bg-white">S · Must Visit</option>
              <option value="Need to Try" className="text-ink bg-white">A · Need to Try</option>
              <option value="Strong Pick" className="text-ink bg-white">B · Strong Pick</option>
            </select>

            <div
              className={`inline-flex items-center gap-1 rounded-xl border px-2 py-1 text-xs font-semibold transition ${activePill(filters.maxDistanceKm !== null)}`}
            >
              <button
                type="button"
                onClick={onRequestGps}
                className={`rounded-md px-1.5 py-0.5 text-[11px] font-semibold transition ${
                  gpsActive
                    ? "bg-sky-600 text-white"
                    : "bg-white text-ink border border-line hover:border-ink"
                }`}
              >
                {gpsActive ? "GPS" : "Near Me"}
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
                <option value="" className="text-ink bg-white">Dist</option>
                <option value="0.8" className="text-ink bg-white">800m</option>
                <option value="1.5" className="text-ink bg-white">1.5 km</option>
                <option value="3" className="text-ink bg-white">3 km</option>
                <option value="5" className="text-ink bg-white">5 km</option>
              </select>
            </div>

            <select
              aria-label="Dietary and group tags"
              value={filters.dietary}
              onChange={(e) => update({ dietary: e.target.value })}
              className={`rounded-xl border px-2 py-1.5 text-xs font-semibold focus:outline-none cursor-pointer transition ${activePill(filters.dietary !== "all")}`}
            >
              {DIETARY_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id} className="text-ink bg-white">
                  {opt.label}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by source platform"
              value={filters.source}
              onChange={(e) => update({ source: e.target.value })}
              className={`rounded-xl border px-2 py-1.5 text-xs font-semibold focus:outline-none cursor-pointer transition ${activePill(filters.source !== "all")}`}
            >
              <option value="all" className="text-ink bg-white">Source</option>
              <option value="x" className="text-ink bg-white">X / Twitter</option>
              <option value="tiktok" className="text-ink bg-white">TikTok</option>
              <option value="instagram" className="text-ink bg-white">Instagram</option>
              <option value="deal" className="text-ink bg-white">EatClub / First Table</option>
            </select>

            <select
              aria-label="Filter by person"
              value={filters.creator}
              onChange={(e) => update({ creator: e.target.value })}
              className={`rounded-xl border px-2 py-1.5 text-xs font-semibold focus:outline-none cursor-pointer max-w-[130px] transition ${activePill(filters.creator !== "all")}`}
            >
              <option value="all" className="text-ink bg-white">Person</option>
              {topCreators.map((c) => (
                <option key={c.handle} value={c.handle} className="text-ink bg-white">
                  {c.handle} ({c.count})
                </option>
              ))}
            </select>
          </div>

          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => update({ openNowOnly: !filters.openNowOnly })}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition border ${
                  filters.openNowOnly
                    ? "bg-emerald-700 text-white border-emerald-700"
                    : "bg-emerald-50 text-emerald-900 border-emerald-200 hover:border-emerald-400"
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full ${
                    filters.openNowOnly ? "bg-emerald-300" : "bg-emerald-500"
                  }`}
                />
                Open Right Now (Sydney)
              </button>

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
                {filters.openOnly ? "Still Trading Only" : "Including Closed"}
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

              <button
                type="button"
                onClick={() => update({ triedOnly: !filters.triedOnly })}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold transition border ${
                  filters.triedOnly
                    ? "bg-sage text-white border-sage"
                    : "bg-paper text-ink border-line hover:border-ink"
                }`}
              >
                Tried Only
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
              {hasAnyFilter && (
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
        </div>

        {/* Shared Horizontal Cuisine Strip with Custom Inline SVG Icons */}
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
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

      {/* MOBILE BOTTOM-SHEET FILTER DRAWER */}
      {mobileDrawerOpen && (
        <div
          className="fixed inset-0 z-50 md:hidden flex items-end bg-black/45 backdrop-blur-[2px]"
          onClick={() => setMobileDrawerOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Mobile filters"
        >
          <div
            className="w-full max-h-[85vh] overflow-y-auto rounded-t-3xl bg-white p-5 pb-8 shadow-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mx-auto h-1 w-10 rounded-full bg-stone-300" />
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink">Filter Sydney Spots</h3>
              <button
                type="button"
                onClick={resetAll}
                className="text-xs font-semibold text-rose-maple underline"
              >
                Reset all
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-muted">Google Rating</span>
                <select
                  value={filters.minRating}
                  onChange={(e) => update({ minRating: Number(e.target.value) })}
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-semibold"
                >
                  <option value={0}>Any rating</option>
                  <option value={4.0}>4.0+ Google</option>
                  <option value={4.5}>4.5+ Google</option>
                  <option value={4.7}>4.7+ Elite</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-muted">Sentiment</span>
                <select
                  value={filters.minSentiment}
                  onChange={(e) =>
                    update({ minSentiment: Number(e.target.value) })
                  }
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-semibold"
                >
                  <option value={0}>Any sentiment</option>
                  <option value={80}>80%+ positive</option>
                  <option value={88}>88%+ beloved</option>
                  <option value={92}>92%+ cult tier</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-muted">Recommendations</span>
                <select
                  value={filters.minRecs}
                  onChange={(e) => update({ minRecs: Number(e.target.value) })}
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-semibold"
                >
                  <option value={0}>Any recs</option>
                  <option value={2}>2+ recs</option>
                  <option value={3}>3+ recs</option>
                  <option value={5}>5+ recs</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-muted">Distance</span>
                <select
                  value={filters.maxDistanceKm ?? ""}
                  onChange={(e) =>
                    update({
                      maxDistanceKm: e.target.value ? Number(e.target.value) : null
                    })
                  }
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-semibold"
                >
                  <option value="">Any distance</option>
                  <option value="0.8">Within 800m</option>
                  <option value="1.5">Within 1.5 km</option>
                  <option value="3">Within 3 km</option>
                  <option value="5">Within 5 km</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-muted">Dietary / Groups</span>
                <select
                  value={filters.dietary}
                  onChange={(e) => update({ dietary: e.target.value })}
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-semibold"
                >
                  {DIETARY_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-muted">Source</span>
                <select
                  value={filters.source}
                  onChange={(e) => update({ source: e.target.value })}
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-semibold"
                >
                  <option value="all">All sources</option>
                  <option value="x">X / Twitter</option>
                  <option value="tiktok">TikTok</option>
                  <option value="instagram">Instagram</option>
                  <option value="deal">EatClub / First Table</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-muted">Recommended by person</span>
              <select
                value={filters.creator}
                onChange={(e) => update({ creator: e.target.value })}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-semibold"
              >
                <option value="all">Any recommender</option>
                {topCreators.map((c) => (
                  <option key={c.handle} value={c.handle}>
                    {c.handle} ({c.count})
                  </option>
                ))}
              </select>
            </label>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => update({ openOnly: !filters.openOnly })}
                className={`rounded-full px-3 py-2 text-xs font-semibold border ${
                  filters.openOnly
                    ? "bg-ink text-white border-ink"
                    : "bg-paper text-ink border-line"
                }`}
              >
                {filters.openOnly ? "Still Trading Only" : "Including Closed"}
              </button>
              <button
                type="button"
                onClick={() => update({ savedOnly: !filters.savedOnly })}
                className={`rounded-full px-3 py-2 text-xs font-semibold border ${
                  filters.savedOnly
                    ? "bg-rose-maple text-white border-rose-maple"
                    : "bg-paper text-ink border-line"
                }`}
              >
                Saved Only
              </button>
            </div>

            <button
              type="button"
              onClick={() => setMobileDrawerOpen(false)}
              className="w-full rounded-2xl bg-ink py-3.5 text-sm font-bold text-white"
            >
              Show {totalMatching} Sydney Spots
            </button>
          </div>
        </div>
      )}
    </>
  );
}
