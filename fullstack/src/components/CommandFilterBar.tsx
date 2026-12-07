"use client";

import React, { useEffect, useRef, useState } from "react";
import { FOOD_BENCH_OPTIONS, FOOD_COST_OPTIONS } from "@/lib/food-finder";
import type { FilterState, PriceFilterId } from "@/lib/types";
import { blurActiveElement } from "@/lib/modal-lock";
import { CuisineIcon } from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";
import { ModalShell } from "./ModalShell";

interface CommandFilterBarProps {
  cityName?: string;
  filters: FilterState;
  onChange: (next: FilterState) => void;
  cuisines: string[];
  topCreators: Array<{
    handle: string;
    count: number;
    platform?: "x" | "tiktok" | "instagram";
  }>;
  totalMatching: number;
  totalVenues: number;
  gpsActive: boolean;
  onRequestGps: () => void;
  onOpenCommandPalette?: () => void;
  compact?: boolean;
  tablesTonightLoading?: boolean;
  tablesTonightCount?: number | null;
  tablesTonightGuests?: 2 | 4 | 6;
  onChangeTablesTonightGuests?: (guests: 2 | 4 | 6) => void;
  tablesTonightDay?: "tonight" | "tomorrow";
  onChangeTablesTonightDay?: (day: "tonight" | "tomorrow") => void;
}

const DIETARY_OPTIONS = [
  { id: "all", label: "Any dietary / group" },
  { id: "vegetarian", label: "Vegetarian-friendly" },
  { id: "halal_friendly", label: "Halal-friendly" },
  { id: "gluten_free", label: "Gluten-free options" },
  { id: "walk_in", label: "Walk-in friendly" },
  { id: "groups_6_plus", label: "Groups 6+" }
];

const DIET_LABELS: Record<string, string> = {
  vegetarian: "Veg",
  halal_friendly: "Halal",
  gluten_free: "GF",
  walk_in: "Walk-in",
  groups_6_plus: "Groups 6+"
};

const CRAVING_LABELS: Record<string, string> = {
  coffee: "Coffee & Pastry",
  lunch: "Quick Lunch",
  dinner: "Dinner & Feast",
  bars: "Drinks & Bars",
  dessert: "Gelato & Sweets"
};

const WHEN_LABELS: Record<string, string> = {
  now: "Right now",
  morning: "Morning",
  lunch: "Lunch",
  tonight: "Tonight",
  late: "Late night"
};

const COST_CHIP_LABELS: Record<PriceFilterId, string> = {
  all: "Any cost",
  $: "$ Budget",
  $$: "$$ Casual",
  $$$: "$$$ Mid–Up",
  treat: "Splurge"
};

const SOURCE_LABELS: Record<string, string> = {
  x: "X / Twitter",
  tiktok: "TikTok",
  instagram: "Instagram",
  broadsheet: "Broadsheet",
  worlds_best_burgers: "World's Best Burgers",
  awards: "Rankings & Hats",
  editorial: "Press & Guides",
  deal: "EatClub / First Table",
  bookable: "Bookable"
};

export function CommandFilterBar({
  cityName = "Sydney",
  filters,
  onChange,
  cuisines,
  topCreators,
  totalMatching,
  totalVenues,
  gpsActive,
  onRequestGps,
  onOpenCommandPalette,
  compact = false,
  tablesTonightLoading = false,
  tablesTonightCount = null,
  tablesTonightGuests = 2,
  onChangeTablesTonightGuests,
  tablesTonightDay = "tonight",
  onChangeTablesTonightDay
}: CommandFilterBarProps) {
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const anchorRef = useRef<HTMLDivElement | null>(null);

  const update = (patch: Partial<FilterState>) => {
    const next: FilterState = { ...filters, ...patch };
    if (patch.cuisine !== undefined && patch.cuisine !== "All") {
      next.craving = "all";
    }
    if (patch.openNowOnly === false && filters.whenWindow === "now") {
      next.whenWindow = "anytime";
    }
    onChange(next);
  };

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPopoverOpen(false);
        blurActiveElement();
        setMobileDrawerOpen(false);
      }
    };
    document.addEventListener("click", onDocClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onDocClick);
      document.removeEventListener("keydown", onKey);
    };
  }, []);

  const activeAdvancedCount =
    (filters.minRating > 0 ? 1 : 0) +
    (filters.minSentiment > 0 ? 1 : 0) +
    (filters.minRecs > 0 ? 1 : 0) +
    (filters.maxDistanceKm !== null ? 1 : 0) +
    (filters.source !== "all" ? 1 : 0) +
    (filters.creator !== "all" ? 1 : 0) +
    (filters.dietary !== "all" ? 1 : 0) +
    (filters.benchTier !== "all" ? 1 : 0) +
    (filters.minBenchScore > 0 ? 1 : 0) +
    (filters.maxPrice !== "all" ? 1 : 0) +
    (filters.whenWindow !== "anytime" ? 1 : 0) +
    (filters.craving !== "all" ? 1 : 0) +
    (!filters.openOnly ? 1 : 0) +
    (filters.savedOnly ? 1 : 0) +
    (filters.triedOnly ? 1 : 0);

  const resetAll = () =>
    onChange({
      search: "",
      cuisine: "All",
      craving: "all",
      whenWindow: "anytime",
      source: "all",
      creator: "all",
      dietary: "all",
      benchTier: "all",
      minBenchScore: 0,
      maxPrice: "all",
      maxDistanceKm: null,
      minRating: 0,
      minSentiment: 0,
      minRecs: 0,
      hot30dOnly: false,
      dealsOnly: false,
      tablesTonightOnly: false,
      openOnly: true,
      openNowOnly: false,
      savedOnly: false,
      triedOnly: false
    });

  const tonightDayLabel = tablesTonightDay === "tomorrow" ? "Tomorrow" : "Tonight";
  const activeChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (filters.tablesTonightOnly) {
    activeChips.push({
      key: "tonight",
      label:
        typeof tablesTonightCount === "number"
          ? `Tables ${tonightDayLabel} · ${tablesTonightGuests}p (${tablesTonightCount})`
          : `Tables ${tonightDayLabel} · ${tablesTonightGuests}p`,
      clear: () => update({ tablesTonightOnly: false })
    });
  }
  if (filters.creator !== "all") {
    activeChips.push({
      key: "creator",
      label: `Curator ${filters.creator}`,
      clear: () => update({ creator: "all" })
    });
  }
  if (filters.cuisine !== "All") {
    activeChips.push({
      key: "cuisine",
      label: filters.cuisine,
      clear: () => update({ cuisine: "All" })
    });
  }
  if (filters.craving !== "all") {
    activeChips.push({
      key: "craving",
      label: CRAVING_LABELS[filters.craving] || filters.craving,
      clear: () => update({ craving: "all" })
    });
  }
  if (
    filters.whenWindow !== "anytime" &&
    !(filters.whenWindow === "now" && filters.openNowOnly)
  ) {
    activeChips.push({
      key: "whenWindow",
      label: `When: ${WHEN_LABELS[filters.whenWindow] || filters.whenWindow}`,
      clear: () => update({ whenWindow: "anytime" })
    });
  }
  if (filters.minBenchScore > 0) {
    activeChips.push({
      key: "minBenchScore",
      label: `Bench ${filters.minBenchScore}+`,
      clear: () => update({ minBenchScore: 0 })
    });
  }
  if (filters.maxPrice !== "all") {
    activeChips.push({
      key: "maxPrice",
      label: `Cost: ${COST_CHIP_LABELS[filters.maxPrice] || filters.maxPrice}`,
      clear: () => update({ maxPrice: "all" })
    });
  }
  if (filters.minRating > 0) {
    activeChips.push({
      key: "rating",
      label: `${filters.minRating}+★`,
      clear: () => update({ minRating: 0 })
    });
  }
  if (filters.minSentiment > 0) {
    activeChips.push({
      key: "sent",
      label: `${filters.minSentiment}%+`,
      clear: () => update({ minSentiment: 0 })
    });
  }
  if (filters.minRecs > 0) {
    activeChips.push({
      key: "recs",
      label: `${filters.minRecs}+ recs`,
      clear: () => update({ minRecs: 0 })
    });
  }
  if (filters.benchTier !== "all") {
    activeChips.push({
      key: "bench",
      label: filters.benchTier,
      clear: () => update({ benchTier: "all" })
    });
  }
  if (filters.maxDistanceKm !== null) {
    activeChips.push({
      key: "dist",
      label: `<=${filters.maxDistanceKm}km`,
      clear: () => update({ maxDistanceKm: null })
    });
  }
  if (filters.dietary !== "all") {
    activeChips.push({
      key: "diet",
      label: DIET_LABELS[filters.dietary] || filters.dietary,
      clear: () => update({ dietary: "all" })
    });
  }
  if (filters.source !== "all") {
    activeChips.push({
      key: "src",
      label: `Source: ${SOURCE_LABELS[filters.source] || filters.source.toUpperCase()}`,
      clear: () => update({ source: "all" })
    });
  }
  if (filters.savedOnly) {
    activeChips.push({
      key: "saved",
      label: "Saved Only",
      clear: () => update({ savedOnly: false })
    });
  }
  if (filters.triedOnly) {
    activeChips.push({
      key: "tried",
      label: "Tried Only",
      clear: () => update({ triedOnly: false })
    });
  }
  if (!filters.openOnly) {
    activeChips.push({
      key: "open",
      label: "Including Closed",
      clear: () => update({ openOnly: true })
    });
  }

  const selectCls = (active: boolean) =>
    `w-full min-w-0 rounded-xl border px-3 py-2 text-base md:text-xs font-semibold cursor-pointer focus:outline-none ${
      active
        ? "bg-accent-soft border-accent text-accent-ink"
        : "bg-subtle border-line text-ink"
    }`;

  return (
    <>
      <section
        aria-label="Atlas filters"
        className={`relative z-20 w-full mx-auto rounded-2xl border border-line bg-surface/85 backdrop-blur-md shadow-card ${
          compact ? "p-2.5 sm:p-3" : "p-3 sm:p-3.5"
        }`}
      >
        {/* MOBILE COMPACT BAR (< 768px) */}
        <div className="md:hidden space-y-2">
          <div className="flex items-center gap-1.5">
            <input
              type="search"
              value={filters.search}
              onChange={(e) => update({ search: e.target.value })}
              placeholder="Search spots, dishes, @handles..."
              className="flex-1 min-w-0 rounded-xl border border-line bg-subtle px-3 py-2.5 text-sm text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
            <button
              type="button"
              onClick={() => update({ openNowOnly: !filters.openNowOnly })}
              className={`btn-press shrink-0 rounded-xl px-2.5 py-2.5 text-xs font-semibold border ${
                filters.openNowOnly
                  ? "bg-matcha text-white border-matcha"
                  : "bg-surface text-ink border-line"
              }`}
            >
              Open Now
            </button>
            <button
              type="button"
              onClick={() => setMobileDrawerOpen(true)}
              className={`btn-press shrink-0 inline-flex items-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-semibold border ${
                activeAdvancedCount > 0
                  ? "bg-ink text-white border-ink"
                  : "bg-surface text-ink border-line"
              }`}
            >
              <span>Filters</span>
              {activeAdvancedCount > 0 && (
                <span className="rounded-full bg-accent px-1.5 text-[10px] text-white tabular">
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
                className={`btn-press shrink-0 rounded-full px-2.5 py-1 font-semibold border ${
                  gpsActive
                    ? "bg-ink text-white border-ink"
                    : "bg-surface text-ink border-line"
                }`}
              >
                {gpsActive ? "GPS On" : "Near Me"}
              </button>
              <button
                type="button"
                onClick={() => update({ hot30dOnly: !filters.hot30dOnly })}
                className={`btn-press shrink-0 rounded-full px-2.5 py-1 font-semibold border ${
                  filters.hot30dOnly
                    ? "bg-accent text-white border-accent"
                    : "bg-surface text-ink border-line"
                }`}
              >
                Hot 30d
              </button>
              <button
                type="button"
                onClick={() => update({ dealsOnly: !filters.dealsOnly })}
                className={`btn-press shrink-0 rounded-full px-2.5 py-1 font-semibold ${
                  filters.dealsOnly
                    ? "bg-matcha text-white border border-matcha"
                    : "bg-surface text-matcha-ink border-[1.5px] border-matcha"
                }`}
              >
                50% Deals
              </button>
              <button
                type="button"
                onClick={() =>
                  update({ tablesTonightOnly: !filters.tablesTonightOnly })
                }
                aria-pressed={filters.tablesTonightOnly}
                className={`btn-press shrink-0 inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-semibold border ${
                  filters.tablesTonightOnly
                    ? "bg-matcha text-white border-matcha"
                    : "bg-surface text-ink border-line"
                }`}
              >
                <span>
                  {tablesTonightLoading && filters.tablesTonightOnly
                    ? `Checking ${tonightDayLabel}...`
                    : filters.tablesTonightOnly
                      ? `Tables ${tonightDayLabel}`
                      : "Tables Tonight"}
                </span>
                {filters.tablesTonightOnly &&
                  typeof tablesTonightCount === "number" && (
                    <span className="rounded-full bg-white/20 px-1 text-[10px] tabular">
                      {tablesTonightCount}
                    </span>
                  )}
              </button>
            </div>
            <span className="shrink-0 pl-2 font-mono font-bold text-ink tabular">
              {totalMatching} spots
            </span>
          </div>
        </div>

        {/* DESKTOP STREAMLINED PRIMARY ROW (>= 768px) */}
        <div className="hidden md:block">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 min-w-[220px] flex items-center">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="w-4 h-4 text-muted absolute left-3 pointer-events-none"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.3-4.3" strokeLinecap="round" />
              </svg>
              <input
                type="search"
                value={filters.search}
                onChange={(e) => update({ search: e.target.value })}
                placeholder="Search venues, dishes, suburbs, or @handles..."
                className="w-full rounded-xl border border-line bg-subtle pl-9 pr-16 py-2 text-[13px] text-ink placeholder:text-muted focus:border-accent focus:bg-surface focus:outline-none"
              />
              <div className="absolute right-2 flex items-center gap-1">
                {filters.search && (
                  <button
                    type="button"
                    onClick={() => update({ search: "" })}
                    aria-label="Clear search"
                    className="w-5 h-5 rounded-full bg-muted-soft text-ink text-[11px] font-bold flex items-center justify-center"
                  >
                    ×
                  </button>
                )}
                {onOpenCommandPalette && (
                  <button
                    type="button"
                    onClick={onOpenCommandPalette}
                    title="Open Command Palette"
                    className="font-mono text-[10px] font-semibold text-muted bg-surface border border-line rounded px-1.5 py-0.5 hover:border-ink"
                  >
                    /
                  </button>
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => update({ openNowOnly: !filters.openNowOnly })}
              className={`btn-press inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold border ${
                filters.openNowOnly
                  ? "bg-matcha text-white border-matcha"
                  : "bg-surface text-ink border-line hover:border-ink"
              }`}
            >
              <span className="w-1.5 h-1.5 rounded-full bg-current" />
              Open Now
            </button>

            <button
              type="button"
              onClick={onRequestGps}
              className={`btn-press rounded-full px-3.5 py-2 text-xs font-semibold border ${
                gpsActive
                  ? "bg-ink text-white border-ink"
                  : "bg-surface text-ink border-line hover:border-ink"
              }`}
            >
              {gpsActive ? "GPS On" : "Near Me"}
            </button>

            <button
              type="button"
              onClick={() => update({ hot30dOnly: !filters.hot30dOnly })}
              className={`btn-press rounded-full px-3.5 py-2 text-xs font-semibold border ${
                filters.hot30dOnly
                  ? "bg-accent text-white border-accent"
                  : "bg-surface text-ink border-line hover:border-ink"
              }`}
            >
              Hot 30d
            </button>

            <button
              type="button"
              onClick={() => update({ dealsOnly: !filters.dealsOnly })}
              className={`btn-press rounded-full px-3.5 py-2 text-xs font-semibold ${
                filters.dealsOnly
                  ? "bg-matcha text-white border-[1.5px] border-matcha"
                  : "bg-surface text-matcha-ink border-[1.5px] border-matcha hover:bg-matcha-soft"
              }`}
            >
              50% Deals
            </button>

            <button
              type="button"
              onClick={() =>
                update({ tablesTonightOnly: !filters.tablesTonightOnly })
              }
              aria-pressed={filters.tablesTonightOnly}
              title="Filter to restaurants with verified live table openings tonight"
              className={`btn-press inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold border ${
                filters.tablesTonightOnly
                  ? "bg-matcha text-white border-matcha"
                  : "bg-surface text-ink border-line hover:border-ink"
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  tablesTonightLoading
                    ? "bg-amber-400 animate-pulse"
                    : filters.tablesTonightOnly
                      ? "bg-white"
                      : "bg-matcha"
                }`}
              />
              <span>
                {tablesTonightLoading && filters.tablesTonightOnly
                  ? `Checking ${tonightDayLabel}...`
                  : filters.tablesTonightOnly
                    ? `Tables ${tonightDayLabel}`
                    : "Tables Tonight"}
              </span>
              {typeof tablesTonightCount === "number" && (
                <span
                  className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular ${
                    filters.tablesTonightOnly
                      ? "bg-white/20 text-white"
                      : "bg-matcha-soft text-matcha-ink"
                  }`}
                >
                  {tablesTonightCount}
                </span>
              )}
            </button>

            {/* Origin-Aware More Filters Popover */}
            <div className="relative" ref={anchorRef}>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setPopoverOpen((v) => !v);
                }}
                aria-expanded={popoverOpen}
                className="btn-press inline-flex items-center gap-1.5 rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                <span>More Filters</span>
                {activeAdvancedCount > 0 && (
                  <span className="rounded-full bg-ink px-1.5 py-0.5 text-[10px] font-bold text-white tabular">
                    {activeAdvancedCount}
                  </span>
                )}
              </button>

              <div
                role="dialog"
                aria-label="Additional filters"
                style={{ transformOrigin: "top right" }}
                className={`absolute right-0 top-[calc(100%+8px)] z-40 w-[min(520px,calc(100vw-32px))] rounded-2xl border border-line-strong bg-surface/95 backdrop-blur-xl p-4 shadow-float transition duration-150 ease-out ${
                  popoverOpen
                    ? "opacity-100 scale-100 translate-y-0 pointer-events-auto"
                    : "opacity-0 scale-95 -translate-y-1 pointer-events-none"
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <strong className="text-xs font-bold text-ink">
                    Refine {cityName} Atlas
                  </strong>
                  <button
                    type="button"
                    onClick={resetAll}
                    className="text-[11.5px] font-bold text-accent hover:underline"
                  >
                    Reset all
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <label className="block space-y-1 text-[11px] font-bold text-muted">
                    <span>Google Rating</span>
                    <select
                      value={filters.minRating}
                      onChange={(e) => update({ minRating: Number(e.target.value) })}
                      className={selectCls(filters.minRating > 0)}
                    >
                      <option value={0}>Any rating</option>
                      <option value={4.0}>4.0+ Google</option>
                      <option value={4.5}>4.5+ Google</option>
                      <option value={4.7}>4.7+ Elite</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-[11px] font-bold text-muted">
                    <span>Sentiment Score</span>
                    <select
                      value={filters.minSentiment}
                      onChange={(e) => update({ minSentiment: Number(e.target.value) })}
                      className={selectCls(filters.minSentiment > 0)}
                    >
                      <option value={0}>Any sentiment</option>
                      <option value={80}>80%+ positive</option>
                      <option value={88}>88%+ beloved</option>
                      <option value={92}>92%+ cult tier</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-[11px] font-bold text-muted">
                    <span>Recommendations</span>
                    <select
                      value={filters.minRecs}
                      onChange={(e) => update({ minRecs: Number(e.target.value) })}
                      className={selectCls(filters.minRecs > 0)}
                    >
                      <option value={0}>Any recs</option>
                      <option value={2}>2+ recs</option>
                      <option value={3}>3+ recs</option>
                      <option value={5}>5+ recs</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-[11px] font-bold text-muted">
                    <span>Bench Tier</span>
                    <select
                      value={filters.benchTier}
                      onChange={(e) => update({ benchTier: e.target.value })}
                      className={selectCls(filters.benchTier !== "all")}
                    >
                      <option value="all">Any tier</option>
                      <option value="Must Visit">S · Must Visit</option>
                      <option value="Need to Try">A · Need to Try</option>
                      <option value="Strong Pick">B · Strong Pick</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-[11px] font-bold text-muted">
                    <span>Min Bench Score</span>
                    <select
                      value={filters.minBenchScore}
                      onChange={(e) =>
                        update({ minBenchScore: Number(e.target.value) })
                      }
                      className={selectCls(filters.minBenchScore > 0)}
                    >
                      {FOOD_BENCH_OPTIONS.map((opt) => (
                        <option key={opt.score} value={opt.score}>
                          {opt.score === 0 ? opt.label : `${opt.label} (${opt.badge})`}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1 text-[11px] font-bold text-muted">
                    <span>Budget / Cost</span>
                    <select
                      value={filters.maxPrice}
                      onChange={(e) =>
                        update({ maxPrice: e.target.value as PriceFilterId })
                      }
                      className={selectCls(filters.maxPrice !== "all")}
                    >
                      {FOOD_COST_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1 text-[11px] font-bold text-muted">
                    <span>Max Distance</span>
                    <select
                      value={filters.maxDistanceKm ?? ""}
                      onChange={(e) =>
                        update({
                          maxDistanceKm: e.target.value ? Number(e.target.value) : null
                        })
                      }
                      className={selectCls(filters.maxDistanceKm !== null)}
                    >
                      <option value="">Any distance</option>
                      <option value="0.8">Within 800m</option>
                      <option value="1.5">Within 1.5 km</option>
                      <option value="3">Within 3 km</option>
                      <option value="5">Within 5 km</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-[11px] font-bold text-muted">
                    <span>Dietary &amp; Groups</span>
                    <select
                      value={filters.dietary}
                      onChange={(e) => update({ dietary: e.target.value })}
                      className={selectCls(filters.dietary !== "all")}
                    >
                      {DIETARY_OPTIONS.map((opt) => (
                        <option key={opt.id} value={opt.id}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </label>

                  <label className="block space-y-1 text-[11px] font-bold text-muted">
                    <span>Source Platform</span>
                    <select
                      value={filters.source}
                      onChange={(e) => update({ source: e.target.value })}
                      className={selectCls(filters.source !== "all")}
                    >
                      <option value="all">All sources</option>
                      <option value="x">X / Twitter</option>
                      <option value="tiktok">TikTok</option>
                      <option value="instagram">Instagram</option>
                      <option value="broadsheet">Broadsheet</option>
                      <option value="worlds_best_burgers">World&apos;s Best Burgers</option>
                      <option value="awards">Global Rankings &amp; Hats</option>
                      <option value="editorial">All Press &amp; Food Guides</option>
                      <option value="deal">EatClub / First Table</option>
                      <option value="bookable">Direct / OpenTable Booking</option>
                    </select>
                  </label>

                  <label className="block space-y-1 text-[11px] font-bold text-muted">
                    <span>Recommender</span>
                    <select
                      value={filters.creator}
                      onChange={(e) => update({ creator: e.target.value })}
                      className={selectCls(filters.creator !== "all")}
                    >
                      <option value="all">Any recommender</option>
                      {topCreators.map((c) => (
                        <option key={c.handle} value={c.handle}>
                          {c.handle} ({c.count})
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="flex flex-wrap gap-1.5 mt-3 pt-3 border-t border-line">
                  <button
                    type="button"
                    onClick={() => update({ openOnly: !filters.openOnly })}
                    className={`btn-press rounded-full px-3 py-1.5 text-xs font-semibold border ${
                      filters.openOnly
                        ? "bg-ink text-white border-ink"
                        : "bg-surface text-ink border-line"
                    }`}
                  >
                    {filters.openOnly ? "Still Trading Only" : "Including Closed"}
                  </button>
                  <button
                    type="button"
                    onClick={() => update({ savedOnly: !filters.savedOnly })}
                    className={`btn-press rounded-full px-3 py-1.5 text-xs font-semibold border ${
                      filters.savedOnly
                        ? "bg-accent text-white border-accent"
                        : "bg-surface text-ink border-line"
                    }`}
                  >
                    Saved Only
                  </button>
                  <button
                    type="button"
                    onClick={() => update({ triedOnly: !filters.triedOnly })}
                    className={`btn-press rounded-full px-3 py-1.5 text-xs font-semibold border ${
                      filters.triedOnly
                        ? "bg-matcha text-white border-matcha"
                        : "bg-surface text-ink border-line"
                    }`}
                  >
                    Tried Only
                  </button>
                </div>
              </div>
            </div>

            <span className="ml-auto font-mono text-xs font-bold text-ink tabular">
              {totalMatching} / {totalVenues}
            </span>
          </div>

          {/* Active Filter Chips Bar */}
          {activeChips.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5">
              {activeChips.map((chip) => (
                <button
                  key={chip.key}
                  type="button"
                  onClick={chip.clear}
                  className="inline-flex items-center gap-1 rounded-full border border-accent/25 bg-accent-soft px-2.5 py-1 text-[11px] font-semibold text-accent-ink hover:border-accent"
                >
                  {chip.key === "creator" && (
                    <CreatorAvatar
                      handle={filters.creator}
                      platform={
                        topCreators.find(
                          (c) =>
                            c.handle.replace(/^@+/, "").toLowerCase() ===
                            filters.creator.replace(/^@+/, "").toLowerCase()
                        )?.platform
                      }
                      size="xs"
                    />
                  )}
                  <span>{chip.label} ×</span>
                </button>
              ))}
              <button
                type="button"
                onClick={resetAll}
                className="text-[11px] font-bold text-muted underline hover:text-ink ml-1"
              >
                Reset all
              </button>
            </div>
          )}
        </div>

        {/* Shared Tables Tonight Party Size & Day Selector */}
        {filters.tablesTonightOnly && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-matcha-border bg-matcha-soft/65 px-3 py-2 text-xs">
            <div
              className="inline-flex items-center gap-1"
              role="group"
              aria-label="Reservation evening"
            >
              <span className="font-mono text-[10px] font-bold uppercase text-matcha-ink mr-1">
                When:
              </span>
              {(["tonight", "tomorrow"] as const).map((dayOpt) => {
                const active = tablesTonightDay === dayOpt;
                const label = dayOpt === "tonight" ? "Tonight" : "Tomorrow";
                return (
                  <button
                    key={dayOpt}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeTablesTonightDay?.(dayOpt)}
                    className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border transition ${
                      active
                        ? "bg-matcha text-white border-matcha"
                        : "bg-surface text-matcha-ink border-matcha-border hover:border-matcha"
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>

            <div
              className="inline-flex items-center gap-1"
              role="group"
              aria-label="Party size"
            >
              <span className="font-mono text-[10px] font-bold uppercase text-matcha-ink mr-1">
                Party:
              </span>
              {([2, 4, 6] as const).map((g) => {
                const active = tablesTonightGuests === g;
                return (
                  <button
                    key={g}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onChangeTablesTonightGuests?.(g)}
                    className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border tabular transition ${
                      active
                        ? "bg-ink text-white border-ink"
                        : "bg-surface text-ink border-line hover:border-ink"
                    }`}
                  >
                    {g}p
                  </button>
                );
              })}
            </div>

            <span className="ml-auto font-mono text-[10.5px] font-semibold text-matcha-ink tabular">
              {tablesTonightLoading
                ? `Checking ${tablesTonightGuests}p openings...`
                : typeof tablesTonightCount === "number"
                  ? `${tablesTonightCount} ${cityName} venues open for ${tablesTonightGuests}p`
                  : `Showing ${tablesTonightGuests}p availability`}
            </span>
          </div>
        )}

        {/* Shared Horizontal Cuisine Strip */}
        <div className="mt-2.5 flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar overscroll-x-contain">
          <button
            type="button"
            onClick={() => update({ cuisine: "All" })}
            className={`btn-press inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border ${
              filters.cuisine === "All"
                ? "bg-ink text-white border-ink"
                : "bg-subtle text-ink border-line hover:border-ink"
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
                className={`btn-press inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border ${
                  active
                    ? "bg-ink text-white border-ink"
                    : "bg-subtle text-ink border-line hover:border-ink"
                }`}
              >
                <CuisineIcon
                  cuisine={c}
                  className={`w-3.5 h-3.5 ${active ? "text-white" : "text-accent"}`}
                />
                <span>{c}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* MOBILE BOTTOM-SHEET FILTER DRAWER */}
      <ModalShell
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        ariaLabel="Mobile filters"
        backdropAriaLabel="Close mobile filters"
        layer="modal"
        placement="bottom-sheet"
        wrapperClassName="md:hidden"
        backdropClassName="bg-ink/55 dark:bg-black/70"
        closeOnEscape={false}
      >
        {({ maxCardHeight, handleClose }) => (
          <div
            style={
              maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
            }
            className="anim-modal-fade relative z-10 w-full max-h-[88dvh] flex flex-col overflow-hidden rounded-t-3xl bg-surface shadow-float"
          >
            <div className="shrink-0 px-5 pt-4 pb-2 space-y-3">
              <div className="mx-auto h-1 w-10 rounded-full bg-line-strong" />
              <div className="flex items-center justify-between gap-2">
                <h3 className="font-display text-base font-bold text-ink">
                  Filter {cityName} Spots
                </h3>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={resetAll}
                    className="cursor-pointer touch-manipulation text-xs font-bold text-accent underline"
                  >
                    Reset all
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    aria-label="Close"
                    className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-full border border-line bg-surface text-lg leading-none text-ink cursor-pointer touch-manipulation hover:bg-subtle active:scale-95"
                  >
                    ×
                  </button>
                </div>
              </div>
            </div>

            <div
              data-modal-scroll="true"
              className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4 [-webkit-overflow-scrolling:touch]"
            >

            <div className="grid grid-cols-2 gap-2.5">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-muted">Google Rating</span>
                <select
                  value={filters.minRating}
                  onChange={(e) => update({ minRating: Number(e.target.value) })}
                  className={selectCls(filters.minRating > 0)}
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
                  onChange={(e) => update({ minSentiment: Number(e.target.value) })}
                  className={selectCls(filters.minSentiment > 0)}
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
                  className={selectCls(filters.minRecs > 0)}
                >
                  <option value={0}>Any recs</option>
                  <option value={2}>2+ recs</option>
                  <option value={3}>3+ recs</option>
                  <option value={5}>5+ recs</option>
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-muted">Min Bench Score</span>
                <select
                  value={filters.minBenchScore}
                  onChange={(e) =>
                    update({ minBenchScore: Number(e.target.value) })
                  }
                  className={selectCls(filters.minBenchScore > 0)}
                >
                  {FOOD_BENCH_OPTIONS.map((opt) => (
                    <option key={opt.score} value={opt.score}>
                      {opt.score === 0 ? opt.label : `${opt.label} (${opt.badge})`}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-muted">Budget / Cost</span>
                <select
                  value={filters.maxPrice}
                  onChange={(e) =>
                    update({ maxPrice: e.target.value as PriceFilterId })
                  }
                  className={selectCls(filters.maxPrice !== "all")}
                >
                  {FOOD_COST_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.label}
                    </option>
                  ))}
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
                  className={selectCls(filters.maxDistanceKm !== null)}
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
                  className={selectCls(filters.dietary !== "all")}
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
                  className={selectCls(filters.source !== "all")}
                >
                  <option value="all">All sources</option>
                  <option value="x">X / Twitter</option>
                  <option value="tiktok">TikTok</option>
                  <option value="instagram">Instagram</option>
                  <option value="broadsheet">Broadsheet</option>
                  <option value="worlds_best_burgers">World&apos;s Best Burgers</option>
                  <option value="awards">Global Rankings &amp; Hats</option>
                  <option value="editorial">All Press &amp; Food Guides</option>
                  <option value="deal">EatClub / First Table</option>
                  <option value="bookable">Direct / OpenTable Booking</option>
                </select>
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-muted">Recommended by person</span>
              <select
                value={filters.creator}
                onChange={(e) => update({ creator: e.target.value })}
                className={selectCls(filters.creator !== "all")}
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
                    : "bg-subtle text-ink border-line"
                }`}
              >
                {filters.openOnly ? "Still Trading Only" : "Including Closed"}
              </button>
              <button
                type="button"
                onClick={() => update({ savedOnly: !filters.savedOnly })}
                className={`rounded-full px-3 py-2 text-xs font-semibold border ${
                  filters.savedOnly
                    ? "bg-accent text-white border-accent"
                    : "bg-subtle text-ink border-line"
                }`}
              >
                Saved Only
              </button>
              <button
                type="button"
                onClick={() => update({ triedOnly: !filters.triedOnly })}
                className={`rounded-full px-3 py-2 text-xs font-semibold border ${
                  filters.triedOnly
                    ? "bg-matcha text-white border-matcha"
                    : "bg-subtle text-ink border-line"
                }`}
              >
                Tried Only
              </button>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="w-full cursor-pointer touch-manipulation rounded-2xl bg-ink py-3.5 text-sm font-bold text-white"
            >
              Show {totalMatching} {cityName} Spots
            </button>
            </div>
          </div>
        )}
      </ModalShell>
    </>
  );
}
