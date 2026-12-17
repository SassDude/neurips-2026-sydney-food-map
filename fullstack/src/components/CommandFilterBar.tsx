"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { DINING_OCCASIONS, FOOD_BENCH_OPTIONS, FOOD_COST_OPTIONS } from "@/lib/food-finder";
import { useBottomSheetDrag } from "@/hooks/useBottomSheetDrag";
import { LIVE_CITIES, type CitySlug } from "@/lib/cities";
import { savedBriefNames } from "@/lib/brief-storage";
import type {
  DiningOccasion,
  FilterState,
  FoodCravingFilter,
  FoodWhenId,
  PriceFilterId
} from "@/lib/types";
import { selectedCuisines, toggleCuisine } from "@/lib/cuisine-selection";
import { CuisineIcon } from "./CuisineIcon";
import { CreatorAvatar } from "./CreatorAvatar";
import { hasOpenModal, ModalShell } from "./ModalShell";

export const DEFAULT_FILTERS: FilterState = {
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
  triedOnly: false,
  diningOnly: false
};

export const SavedBriefContext = React.createContext<{
  open?: (details: HTMLDetailsElement) => void;
  refresh: () => void;
} | null>(null);

interface CommandFilterBarProps {
  cityName?: string;
  businessControls?: React.ReactNode;
  hubShort?: string;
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
  searchAreaLabel?: string;
  onRequestGps: () => void;
  onOpenCommandPalette?: () => void;
  compact?: boolean;
  tablesTonightLoading?: boolean;
  tablesTonightCount?: number | null;
  tablesTonightGuests?: 2 | 4 | 6;
  onChangeTablesTonightGuests?: (guests: 2 | 4 | 6) => void;
  tablesTonightDay?: "tonight" | "tomorrow";
  onChangeTablesTonightDay?: (day: "tonight" | "tomorrow") => void;
  onResetAll?: () => void;
  hasMapBoundsFilter?: boolean;
  onClearMapBounds?: () => void;
  activeListLabel?: string | null;
  onClearActiveList?: () => void;
  openNowTotal?: number;
}

const DIETARY_OPTIONS = [
  { id: "all", label: "Any dietary" },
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

const CRAVING_OPTIONS: ReadonlyArray<{ id: FoodCravingFilter; label: string }> = [
  { id: "all", label: "All cravings" },
  { id: "coffee", label: "Coffee & Pastry" },
  { id: "lunch", label: "Quick Lunch" },
  { id: "dinner", label: "Dinner & Feast" },
  { id: "bars", label: "Drinks & Bars" },
  { id: "dessert", label: "Gelato & Sweets" }
];

const CRAVING_LABELS: Record<string, string> = {
  coffee: "Coffee & Pastry",
  lunch: "Quick Lunch",
  dinner: "Dinner & Feast",
  bars: "Drinks & Bars",
  dessert: "Gelato & Sweets"
};

const WHEN_OPTIONS: ReadonlyArray<{ id: FoodWhenId; label: string }> = [
  { id: "anytime", label: "Anytime" },
  { id: "now", label: "Likely open" },
  { id: "morning", label: "Morning" },
  { id: "lunch", label: "Lunch" },
  { id: "tonight", label: "Tonight" },
  { id: "late", label: "Late" }
];

const WHEN_LABELS: Record<string, string> = {
  now: "Right now",
  morning: "Morning",
  lunch: "Lunch",
  tonight: "Tonight",
  late: "Late night"
};

const COST_CHIP_LABELS: Record<PriceFilterId, string> = {
  all: "Any cost",
  $: "≤$ Budget",
  $$: "≤$$ Casual",
  $$$: "≤$$$ Mid–Up",
  treat: "$$$+ Splurge"
};

const occasionGroups: { label: string; choices: DiningOccasion[] }[] = [
  { label: "Find food", choices: ["lunch", "drinks"] },
  { label: "Plan an occasion", choices: ["business", "date"] },
  { label: "Decide together", choices: ["group", "private"] }
];
const occasionOrder = occasionGroups.flatMap(group => group.choices);
const mobileShortcutClass =
  "group inline-flex items-center justify-center gap-1 min-h-11 cursor-pointer rounded-full px-1 min-[390px]:px-2 text-sm leading-tight font-medium text-ink-2 aria-[pressed=false]:hover:bg-subtle aria-pressed:bg-ink aria-pressed:text-ink-fg aria-pressed:font-semibold";
const occasionButtonClass =
  "min-h-11 cursor-pointer px-1 lg:px-2 border-b-2 border-transparent font-medium text-ink-2 hover:border-line-strong hover:text-ink aria-pressed:border-accent aria-pressed:font-bold aria-pressed:text-accent-ink";
const inactiveOption = "bg-subtle text-ink border-line-strong hover:border-ink hover:bg-line";
const selectedOption = "bg-ink text-ink-fg border-ink";

const shortcutPill =
  "inline-flex items-center gap-1.5 rounded-full px-3 md:px-2 lg:px-3.5 h-9 font-semibold border transition-colors";
const inactiveShortcut = "bg-subtle text-ink-2 border-transparent hover:border-line-strong hover:text-ink";

function ShortcutIcon({ kind }: { kind: "near" | "open" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"
      className="hidden min-[360px]:block size-4 shrink-0 text-accent-ink group-aria-pressed:text-ink-fg">
      {kind === "near" ? (
        <>
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
          <circle cx="12" cy="10" r="2.7" />
        </>
      ) : (
        <>
          <circle cx="12" cy="12" r="9" />
          <path d="M12 7v5l3 2" />
        </>
      )}
    </svg>
  );
}

const DISTANCE_OPTIONS = [
  { value: null as number | null, selectLabel: "Any distance", chipLabel: "Any" },
  { value: 0.8, selectLabel: "Within 800m", chipLabel: "800m" },
  { value: 1.5, selectLabel: "Within 1.5 km", chipLabel: "1.5km" },
  { value: 3, selectLabel: "Within 3 km", chipLabel: "3km" },
  { value: 5, selectLabel: "Within 5 km", chipLabel: "5km" }
] as const;

function BudgetOptions({
  value,
  onSelect
}: {
  value: PriceFilterId;
  onSelect: (id: PriceFilterId) => void;
}) {
  return (
    <div
      role="group"
      aria-label="Budget"
      className="grid grid-cols-3 min-[360px]:grid-cols-5 gap-1.5"
    >
      {FOOD_COST_OPTIONS.map((opt) => {
        const active = value === opt.id;
        const label =
          opt.id === "all"
            ? "Any"
            : opt.id === "treat"
              ? "$$$+"
              : `≤${opt.id}`;
        return (
          <button
            key={opt.id}
            type="button"
            aria-pressed={active}
            aria-label={COST_CHIP_LABELS[opt.id]}
            title={COST_CHIP_LABELS[opt.id]}
            onClick={() => onSelect(opt.id)}
            className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-1.5 text-[13px] sm:text-xs font-semibold border whitespace-nowrap ${
              active
                ? selectedOption
                : inactiveOption
            }`}
          >
            {label}
          </button>
        );
      })}
    </div>
  );
}

function DistanceOptions({
  value,
  originLabel,
  onSelect
}: {
  value: number | null;
  originLabel: string;
  onSelect: (km: number | null) => void;
}) {
  return (
    <div
      role="group"
      aria-label={`Distance from ${originLabel}`}
      className="grid grid-cols-3 min-[360px]:grid-cols-5 gap-1.5"
    >
      {DISTANCE_OPTIONS.map((opt) => {
        const active = value === opt.value;
        return (
          <button
            key={String(opt.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onSelect(opt.value)}
            className={`btn-press min-h-[44px] min-w-0 cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-1 text-xs sm:text-xs font-semibold border whitespace-nowrap ${
              active
                ? selectedOption
                : inactiveOption
            }`}
          >
            {opt.chipLabel}
          </button>
        );
      })}
    </div>
  );
}

const RATING_OPTIONS = [
  { value: 0, selectLabel: "Any rating", chipLabel: "Any" },
  { value: 4.0, selectLabel: "4.0+ Google", chipLabel: "4.0+ ★" },
  { value: 4.5, selectLabel: "4.5+ Google", chipLabel: "4.5+ ★" },
  { value: 4.7, selectLabel: "4.7+ Elite", chipLabel: "4.7+ ★" }
] as const;

const SENTIMENT_OPTIONS = [
  { value: 0, label: "Any sentiment" },
  { value: 80, label: "80%+ positive" },
  { value: 88, label: "88%+ beloved" },
  { value: 92, label: "92%+ cult tier" }
] as const;

const REC_OPTIONS = [
  { value: 0, label: "Any recs" },
  { value: 2, label: "2+ recs" },
  { value: 3, label: "3+ recs" },
  { value: 5, label: "5+ recs" }
] as const;

const SOURCE_OPTIONS = [
  { id: "all", label: "All sources" },
  { id: "x", label: "X / Twitter" },
  { id: "tiktok", label: "TikTok" },
  { id: "instagram", label: "Instagram" },
  { id: "broadsheet", label: "Broadsheet" },
  { id: "worlds_best_burgers", label: "World's Best Burgers" },
  { id: "awards", label: "Global Rankings & Hats" },
  { id: "editorial", label: "All Press & Food Guides" },
  { id: "deal", label: "EatClub / First Table" },
  { id: "bookable", label: "Direct / OpenTable Booking" }
] as const;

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

function SelectField({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative">
      {children}
      <svg
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        aria-hidden="true"
        className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted"
      >
        <path d="M6 8l4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function CommandFilterBar({
  cityName = "Sydney",
  businessControls,
  hubShort = "ICC Sydney",
  filters,
  onChange,
  cuisines,
  topCreators,
  totalMatching,
  totalVenues,
  gpsActive,
  searchAreaLabel,
  onRequestGps,
  onOpenCommandPalette,
  compact = false,
  tablesTonightLoading = false,
  tablesTonightCount = null,
  tablesTonightGuests = 2,
  onChangeTablesTonightGuests,
  tablesTonightDay = "tonight",
  onChangeTablesTonightDay,
  onResetAll,
  hasMapBoundsFilter = false,
  onClearMapBounds,
  activeListLabel = null,
  onClearActiveList
}: CommandFilterBarProps) {
  const shortcutDefault = compact ? inactiveOption : inactiveShortcut;
  const city = compact ? undefined : LIVE_CITIES.find(item => item.name === cityName)?.slug;
  const [savedCity, setSavedCity] = useState<CitySlug>();
  const [requestedCity, setRequestedCity] = useState<CitySlug>();
  const [briefRevision, refreshBriefs] = React.useReducer((value: number) => value + 1, 0);
  useEffect(() => {
    if (!city) return;
    try {
      setSavedCity(savedBriefNames(city, localStorage).length ? city : undefined);
    } catch {
      setSavedCity(undefined);
    }
  }, [city, briefRevision]);
  useEffect(() => {
    if (filters.occasion !== "business") setRequestedCity(undefined);
  }, [city, filters.occasion]);
  useEffect(() => { setRequestedCity(undefined); }, [city]);
  useEffect(() => {
    window.addEventListener("storage", refreshBriefs);
    return () => window.removeEventListener("storage", refreshBriefs);
  }, [refreshBriefs]);

  const openBriefs = useCallback((details: HTMLDetailsElement) => {
    const planner = details.parentElement?.closest("details");
    if (planner) planner.open = true;
    details.open = true;
    const summary = details.querySelector("summary");
    summary?.focus({ preventScroll: true });
    summary?.scrollIntoView?.({ block: "center" });
    setRequestedCity(undefined);
  }, []);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [popoverOpen, setPopoverOpen] = useState(false);
  const [cuisineRailOpen, setCuisineRailOpen] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const [drawerHandleEl, setDrawerHandleEl] = useState<HTMLDivElement | null>(null);
  const [drawerCardEl, setDrawerCardEl] = useState<HTMLDivElement | null>(null);
  const [announcedMatching, setAnnouncedMatching] = useState(totalMatching);
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const moreFiltersBtnRef = useRef<HTMLButtonElement | null>(null);
  const cuisineBtnRef = useRef<HTMLButtonElement | null>(null);
  const cuisinePanelRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const drawerCardRef = useRef<HTMLDivElement | null>(null);
  const drawerScrollRef = useRef<HTMLDivElement | null>(null);
  const mobileDrawerOpenRef = useRef(false);
  const focusRafRef = useRef<number | null>(null);
  const drawerTitleId = useId();
  const moreFiltersHintId = useId();

  const scheduleFocus = useCallback((el: HTMLElement | null) => {
    if (focusRafRef.current !== null) {
      cancelAnimationFrame(focusRafRef.current);
    }
    focusRafRef.current = requestAnimationFrame(() => {
      focusRafRef.current = null;
      el?.focus({ preventScroll: true });
    });
  }, []);

  const [searchReady, setSearchReady] = useState(false);
  useEffect(() => {
    setSearchReady(true);
    return () => {
      if (focusRafRef.current !== null) {
        cancelAnimationFrame(focusRafRef.current);
        focusRafRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    drawerCardRef.current = drawerCardEl;
    mobileDrawerOpenRef.current = mobileDrawerOpen;
  }, [drawerCardEl, mobileDrawerOpen]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setAnnouncedMatching(totalMatching);
    }, 400);
    return () => clearTimeout(timer);
  }, [totalMatching]);

  const update = (patch: Partial<FilterState>) => {
    const next: FilterState = { ...filters, ...patch };
    if (next.occasion !== "business") next.business = undefined;
    if (patch.occasion === "private") next.tablesTonightOnly = false;
    if (patch.tablesTonightOnly && filters.occasion === "private") next.occasion = undefined;
    if (patch.savedOnly === true) {
      next.triedOnly = false;
    }
    if (patch.triedOnly === true) {
      next.savedOnly = false;
    }
    if (patch.cuisine !== undefined && patch.cuisine !== "All") {
      next.craving = "all";
    }
    if (patch.craving !== undefined && patch.craving !== "all") {
      next.cuisine = "All";
    }
    if (patch.whenWindow === undefined) {
      if (patch.openNowOnly === true) {
        next.whenWindow = "now";
      } else if (patch.openNowOnly === false && filters.whenWindow === "now") {
        next.whenWindow = "anytime";
      }
    }
    if (patch.minBenchScore !== undefined && patch.minBenchScore > 0) {
      next.benchTier = "all";
    }
    if (patch.benchTier !== undefined && patch.benchTier !== "all") {
      next.minBenchScore = 0;
    }
    onChange(next);
  };

  useEffect(() => {
    if (!popoverOpen) return;

    const rafId = requestAnimationFrame(() => {
      popoverRef.current?.querySelector("button")?.focus({ preventScroll: true });
    });

    const onPointerDownOutside = (e: PointerEvent) => {
      if (anchorRef.current && !anchorRef.current.contains(e.target as Node)) {
        setPopoverOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (hasOpenModal()) return;
        e.preventDefault();
        e.stopPropagation();
        setPopoverOpen(false);
        scheduleFocus(moreFiltersBtnRef.current);
      }
    };
    document.addEventListener("pointerdown", onPointerDownOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("pointerdown", onPointerDownOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [popoverOpen, scheduleFocus]);

  useEffect(() => {
    if (!cuisineRailOpen) return;
    const panel = cuisinePanelRef.current;
    const selected = panel?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    (selected ?? panel?.querySelector("button"))?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (hasOpenModal() || popoverOpen) return;
        e.preventDefault();
        e.stopPropagation();
        setCuisineRailOpen(false);
        scheduleFocus(cuisineBtnRef.current);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
    };
  }, [cuisineRailOpen, popoverOpen, scheduleFocus]);

  const [isMobileSheet, setIsMobileSheet] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(min-width: 768px)");
    const syncDesktopWidth = (e?: MediaQueryListEvent) => {
      if ((e ? e.matches : mq.matches) && mobileDrawerOpenRef.current) {
        setMobileDrawerOpen(false);
      }
    };
    syncDesktopWidth();
    mq.addEventListener("change", syncDesktopWidth);
    return () => mq.removeEventListener("change", syncDesktopWidth);
  }, []);

  useEffect(() => {
    if (typeof window === "undefined" || !window.matchMedia) return;
    const mq = window.matchMedia("(max-width: 639px)");
    const syncMobileSheet = (e?: MediaQueryListEvent) => {
      setIsMobileSheet(e ? e.matches : mq.matches);
    };
    syncMobileSheet();
    mq.addEventListener("change", syncMobileSheet);
    return () => mq.removeEventListener("change", syncMobileSheet);
  }, []);

  const moreOptionsActiveCount =
    (filters.minSentiment > 0 ? 1 : 0) +
    (filters.minRecs > 0 ? 1 : 0) +
    (filters.minRating > 0 ? 1 : 0) +
    (filters.creator !== "all" ? 1 : 0) +
    (filters.diningOnly ? 1 : 0) +
    (filters.craving !== "all" ? 1 : 0) +
    (filters.whenWindow !== "anytime" &&
    !(filters.whenWindow === "now" && filters.openNowOnly)
      ? 1
      : 0) +
    (!compact && filters.savedOnly ? 1 : 0) +
    (!compact && filters.triedOnly ? 1 : 0) +
    (!filters.openOnly ? 1 : 0) +
    (filters.openNowOnly ? 1 : 0) +
    (filters.tablesTonightOnly ? 1 : 0) +
    (filters.dealsOnly ? 1 : 0) +
    (filters.hot30dOnly ? 1 : 0);

  const [moreOptionsOpen, setMoreOptionsOpen] = useState(
    () => moreOptionsActiveCount > 0
  );
  const prevMobileDrawerOpenRef = useRef(false);

  useEffect(() => {
    if (
      mobileDrawerOpen &&
      !prevMobileDrawerOpenRef.current &&
      moreOptionsActiveCount > 0
    ) {
      setMoreOptionsOpen(true);
    }
    prevMobileDrawerOpenRef.current = mobileDrawerOpen;
  }, [mobileDrawerOpen, moreOptionsActiveCount]);

  useBottomSheetDrag({
    enabled: mobileDrawerOpen && isMobileSheet,
    sheetRef: drawerCardRef,
    sheetEl: drawerCardEl,
    scrollRef: drawerScrollRef,
    dragEls: [drawerHandleEl],
    onDismiss: () => setMobileDrawerOpen(false)
  });

  const distanceOriginLabel = filters.occasion === "business" && filters.business?.office ? "office" : gpsActive
    ? "you (GPS)"
    : searchAreaLabel ? searchAreaLabel : cityName === "Sydney"
      ? "Darling Harbour / CBD"
      : hubShort;

  const activeAdvancedCount =
    (filters.minRating > 0 ? 1 : 0) +
    (filters.minSentiment > 0 ? 1 : 0) +
    (filters.minRecs > 0 ? 1 : 0) +
    (filters.maxDistanceKm !== null ? 1 : 0) +
    (filters.source !== "all" ? 1 : 0) +
    (filters.creator !== "all" ? 1 : 0) +
    (filters.dietary !== "all" ? 1 : 0) +
    (filters.benchTier !== "all" ||
    (filters.minBenchScore > 0 && filters.minBenchScore !== 70)
      ? 1
      : 0) +
    (filters.maxPrice !== "all" && filters.maxPrice !== "$$" ? 1 : 0) +
    (filters.whenWindow !== "anytime" &&
    !(filters.whenWindow === "now" && filters.openNowOnly)
      ? 1
      : 0) +
    (filters.craving !== "all" ? 1 : 0) +
    (filters.diningOnly ? 1 : 0) +
    (!filters.openOnly ? 1 : 0) +
    (!compact && filters.savedOnly ? 1 : 0) +
    (!compact && filters.triedOnly ? 1 : 0);

  const selected = selectedCuisines(filters.cuisine);
  const sharedFilterCount =
    selected.length +
    (filters.maxPrice !== "all" && filters.maxPrice !== "$$" ? 1 : 0) +
    (filters.diningOnly ? 1 : 0) +
    (filters.craving !== "all" ? 1 : 0) +
    (filters.whenWindow !== "anytime" &&
    !(filters.whenWindow === "now" && filters.openNowOnly)
      ? 1
      : 0) +
    (filters.maxDistanceKm !== null ? 1 : 0) +
    (filters.benchTier !== "all" ||
    (filters.minBenchScore > 0 && filters.minBenchScore < 70)
      ? 1
      : 0) +
    (filters.dietary !== "all" ? 1 : 0) +
    (filters.minRating > 0 ? 1 : 0) +
    (filters.minSentiment > 0 ? 1 : 0) +
    (filters.minRecs > 0 ? 1 : 0) +
    (filters.source !== "all" ? 1 : 0) +
    (filters.creator !== "all" ? 1 : 0) +
    (!compact && filters.savedOnly ? 1 : 0) +
    (!compact && filters.triedOnly ? 1 : 0) +
    (!filters.openOnly ? 1 : 0);

  const desktopPopoverCount = sharedFilterCount + (compact ? 0 :
    Number(filters.dealsOnly) + Number(filters.hot30dOnly) +
    Number(filters.minBenchScore >= 70 && filters.benchTier === "all"));

  const mobileDrawerFilterCount =
    sharedFilterCount +
    (filters.maxPrice === "$$" ? 1 : 0) +
    (filters.minBenchScore >= 70 && filters.benchTier === "all" ? 1 : 0) +
    (filters.openNowOnly ? 1 : 0) +
    (filters.tablesTonightOnly ? 1 : 0) +
    (filters.dealsOnly ? 1 : 0) +
    (filters.hot30dOnly ? 1 : 0);

  const hasAnyFilter =
    Boolean(filters.occasion) ||
    Boolean(hasMapBoundsFilter) ||
    Boolean(activeListLabel) ||
    activeAdvancedCount > 0 ||
    (!compact && filters.savedOnly) ||
    (!compact && filters.triedOnly) ||
    Boolean(filters.diningOnly) ||
    filters.search.trim().length > 0 ||
    selected.length > 0 ||
    filters.minBenchScore > 0 ||
    filters.maxPrice !== "all" ||
    filters.openNowOnly ||
    filters.hot30dOnly ||
    filters.dealsOnly ||
    filters.tablesTonightOnly;

  const resetAll = () =>
    onResetAll ? onResetAll() : onChange(DEFAULT_FILTERS);

  const tonightDayLabel = tablesTonightDay === "tomorrow" ? "Tomorrow" : "Tonight";
  const activeChips: Array<{ key: string; label: string; clear: () => void }> = [];
  if (filters.occasion) {
    activeChips.push({
      key: "occasion",
      label: DINING_OCCASIONS[filters.occasion].label,
      clear: () => update({ occasion: undefined })
    });
  }
  if (hasMapBoundsFilter) {
    activeChips.push({
      key: "mapBounds",
      label: "Map Area",
      clear: () => onClearMapBounds?.()
    });
  }
  if (activeListLabel) {
    activeChips.push({
      key: "activeList",
      label: `List: ${activeListLabel}`,
      clear: () => onClearActiveList?.()
    });
  }
  if (filters.openNowOnly) {
    activeChips.push({
      key: "openNow",
      label: "Likely open",
      clear: () => update({ openNowOnly: false })
    });
  }
  if (filters.dealsOnly) {
    activeChips.push({
      key: "dealsOnly",
      label: "50% Deals",
      clear: () => update({ dealsOnly: false })
    });
  }
  if (filters.hot30dOnly) {
    activeChips.push({
      key: "hot30dOnly",
      label: "Hot 30d",
      clear: () => update({ hot30dOnly: false })
    });
  }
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
      label: `Recommender ${filters.creator}`,
      clear: () => update({ creator: "all" })
    });
  }
  function changeCuisine(label: string) {
    update({ cuisine: toggleCuisine(filters.cuisine, label) });
  }

  for (const label of selected) {
    activeChips.push({
      key: `cuisine-${label}`,
      label,
      clear: () => changeCuisine(label)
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
  if (!compact && filters.savedOnly) {
    activeChips.push({
      key: "saved",
      label: "Want to Go",
      clear: () => update({ savedOnly: false })
    });
  }
  if (!compact && filters.triedOnly) {
    activeChips.push({
      key: "tried",
      label: "Been Only",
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
  if (filters.diningOnly) {
    activeChips.push({
      key: "diningOnly",
      label: "Dining Only",
      clear: () => update({ diningOnly: false })
    });
  }

  const cuisineButtons = ["All", ...cuisines].map((label) => {
    const all = label === "All";
    const active = all ? selected.length === 0 : selected.includes(label);
    return (
      <button
        key={label}
        type="button"
        aria-pressed={active}
        onClick={() => changeCuisine(label)}
        className={`btn-press inline-flex shrink-0 min-h-[44px] [@media(pointer:fine)]:md:min-h-[32px] items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold border ${
          active ? selectedOption : inactiveOption
        }`}
      >
        {!all && (
          <CuisineIcon cuisine={label} className={`w-3.5 h-3.5 ${active ? "text-inherit" : "text-accent"}`} />
        )}
        {all ? "All Cuisines" : label}
      </button>
    );
  });

  const cuisinePicker = (
    <fieldset className="col-span-full min-w-0">
      <legend className="text-xs font-semibold text-ink-2">
        Cuisine (match any selected)
      </legend>
      <div data-modal-scroll="true" className="flex flex-wrap gap-1.5 max-h-40 overflow-y-auto p-1">
        {cuisineButtons}
      </div>
    </fieldset>
  );

  const onlyOccasion = !compact && activeChips.length === 1 &&
    activeChips[0].key === "occasion" && !filters.search.trim();

  const selectCls = (active: boolean) =>
    `w-full min-w-0 min-h-[44px] [@media(pointer:fine)]:md:min-h-[36px] appearance-none rounded-xl border pl-3 pr-8 py-2 text-base [@media(pointer:fine)]:md:text-[13px] font-medium cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-1 ${
      active
        ? "bg-accent-soft border-accent text-accent-ink"
        : "bg-surface border-line-strong hover:border-ink focus-visible:border-ink text-ink"
    }`;

  return (
    <>
      <section
        aria-label="Atlas filters"
        className={`relative z-20 mx-auto flex w-full flex-col gap-1 ${
          compact ? "" : "max-md:!mt-0 md:gap-2 md:pt-0.5"
        }`}
      >
        {!compact && (
          <div role="group" aria-label="Quick actions" className="flex flex-wrap items-center gap-1 md:hidden">
            <button
              type="button"
              onClick={() => searchRef.current?.focus()}
              className="mr-auto min-h-11 cursor-pointer font-editorial text-[26px] min-[360px]:text-[30px] leading-none tracking-tight text-ink"
            >
              Find food
            </button>
            <button
              type="button"
              aria-pressed={gpsActive}
              onClick={onRequestGps}
              className={mobileShortcutClass}
            >
              <ShortcutIcon kind="near" />
              {gpsActive ? "GPS On" : "Near Me"}
            </button>
            <button
              type="button"
              aria-pressed={filters.openNowOnly}
              onClick={() => update({ openNowOnly: !filters.openNowOnly })}
              className={mobileShortcutClass}
            >
              <ShortcutIcon kind="open" />
              Likely open
            </button>
          </div>
        )}
        <div
          role="search"
          aria-label={`${cityName} places`}
          className={`flex items-center gap-1 md:gap-2 rounded-2xl border border-line-strong bg-surface pl-2 min-[390px]:pl-3 md:pl-4 pr-1 shadow-card has-[input:focus]:border-accent has-[input:focus]:ring-2 has-[input:focus]:ring-accent/20 ${
            compact ? "py-0.5 max-md:mb-0.5" : "py-1"
          }`}
        >
          <label className="flex flex-1 min-w-0 cursor-text items-center gap-1 md:gap-2">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              className="hidden min-[360px]:block size-4 md:size-5 text-accent-ink shrink-0"
              aria-hidden="true"
            >
              <circle cx="11" cy="11" r="7" />
              <path d="M21 21l-4.3-4.3" strokeLinecap="round" />
            </svg>
            <input
              ref={searchRef}
              type="search"
              readOnly={!searchReady}
              enterKeyHint="search"
              aria-label={`Search dish, place or area in ${cityName}`}
              value={filters.search}
              onChange={(e) => update({ search: e.target.value })}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.currentTarget.blur();
                }
              }}
              placeholder="Search dish, place or area"
              className="flex-1 min-w-0 min-h-[44px] [&::-webkit-search-cancel-button]:hidden bg-transparent py-0.5 text-base text-ink placeholder:text-ink-2 md:text-lg px-1 supports-[selector(:has(*))]:focus-visible:outline-none"
            />
          </label>
          <div className="flex items-center gap-0.5 md:gap-1 shrink-0">
            {filters.search && (
              <button
                type="button"
                onClick={() => {
                  update({ search: "" });
                  searchRef.current?.focus();
                }}
                aria-label="Clear search"
                className="w-11 h-11 cursor-pointer shrink-0 rounded-xl hover:bg-subtle text-ink-2 text-xl flex items-center justify-center"
              >
                <span aria-hidden="true">×</span>
              </button>
            )}
            <button
              type="button"
              aria-haspopup="dialog"
              aria-expanded={mobileDrawerOpen}
              onClick={() => setMobileDrawerOpen(true)}
              className={`md:hidden btn-press cursor-pointer shrink-0 inline-flex items-center gap-1 rounded-xl px-2 min-[410px]:px-3 min-h-[44px] text-sm font-bold ${
                mobileDrawerFilterCount > 0
                  ? "bg-ink text-ink-fg"
                  : "bg-accent text-white hover:bg-accent-hover"
              }`}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" className="hidden min-[390px]:block h-4 w-4">
                <path d="M2 6h3m4 0h9M2 14h9m4 0h3" />
                <circle cx="7" cy="6" r="2" />
                <circle cx="13" cy="14" r="2" />
              </svg>
              Filters
              <span className="sr-only">Price · Cuisine</span>
              {mobileDrawerFilterCount > 0 && (
                <span className="font-mono text-xs tabular">
                  {mobileDrawerFilterCount}
                </span>
              )}
            </button>
            {onOpenCommandPalette && (
              <button
                type="button"
                onClick={onOpenCommandPalette}
                aria-label="/ — Open Command Palette"
                title="Open Command Palette"
                className="hidden md:inline-flex items-center justify-center min-w-[44px] min-h-[44px] cursor-pointer text-ink-2 hover:bg-subtle rounded-xl"
              >
                <kbd className="rounded-md border border-line-strong bg-subtle px-2 py-0.5 font-mono text-sm">/</kbd>
              </button>
            )}
            <div className="hidden md:block relative" ref={anchorRef}>
              <button
                ref={moreFiltersBtnRef}
                aria-describedby={moreFiltersHintId}
                type="button"
                onClick={() => {
                  setCuisineRailOpen(false);
                  setPopoverOpen((v) => !v);
                }}
                aria-expanded={popoverOpen}
                aria-controls={popoverOpen ? "more-filters-popover" : undefined}
                aria-haspopup="dialog"
                className="btn-press inline-flex items-center gap-2 rounded-xl bg-accent text-white hover:bg-accent-hover px-4 min-h-[44px] cursor-pointer text-sm font-semibold"
              >
                <span>More Filters</span>
                <span id={moreFiltersHintId} aria-hidden="true" className="hidden border-l border-current pl-2 text-xs font-medium xl:inline">
                  Deals &amp; scores
                </span>
                {desktopPopoverCount > 0 && (
                  <span className="rounded-full bg-ink px-1.5 py-0.5 font-mono text-xs font-bold text-ink-fg tabular">
                    {desktopPopoverCount}
                  </span>
                )}
                <span
                  aria-hidden="true"
                  className={`text-xs transition-transform ${popoverOpen ? "rotate-180" : ""}`}
                >
                  ▾
                </span>
              </button>

              {popoverOpen && (
                <div
                  id="more-filters-popover"
                  ref={popoverRef}
                  tabIndex={-1}
                  role="dialog"
                  aria-label="Additional filters"
                  onBlur={(e) => {
                    const related = e.relatedTarget as Node | null;
                    if (
                      related &&
                      !popoverRef.current?.contains(related) &&
                      !anchorRef.current?.contains(related)
                    ) {
                      setPopoverOpen(false);
                    }
                  }}
                  style={{ transformOrigin: "top right" }}
                  className="anim-modal-fade absolute right-0 top-[calc(100%+8px)] z-40 w-[min(520px,calc(100vw-32px))] max-h-[calc(100dvh-140px)] overflow-y-auto overscroll-contain rounded-2xl border border-line-strong bg-surface p-3 shadow-float"
                >
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h2 className="text-xs font-bold text-ink">
                      Filter {cityName} places
                    </h2>
                    <div className="flex items-center gap-2">
                      {hasAnyFilter && (
                        <button
                          type="button"
                          onClick={() => {
                            resetAll();
                            scheduleFocus(popoverRef.current);
                          }}
                          className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:md:min-h-[28px] px-1.5 text-xs font-bold text-accent hover:underline cursor-pointer"
                        >
                          Reset all
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setPopoverOpen(false);
                          scheduleFocus(moreFiltersBtnRef.current);
                        }}
                        aria-label="Close filters popover"
                        className="inline-flex w-11 h-11 [@media(pointer:fine)]:md:w-7 [@media(pointer:fine)]:md:h-7 items-center justify-center rounded-full border border-line-strong bg-subtle text-sm leading-none text-ink hover:border-ink cursor-pointer"
                      >
                        <span aria-hidden="true">×</span>
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 mb-3 pb-3 border-b border-line">
                    <button
                      type="button"
                      aria-pressed={filters.openOnly}
                      onClick={() => update({ openOnly: !filters.openOnly })}
                      className={`btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:md:min-h-[30px] rounded-full px-3 py-1.5 text-xs font-semibold border ${
                        filters.openOnly
                          ? selectedOption
                          : "bg-subtle text-ink border-line-strong hover:border-ink"
                      }`}
                    >
                      {filters.openOnly ? "Still Trading Only" : "Including Closed"}
                    </button>
                    <button
                      type="button"
                      aria-pressed={Boolean(filters.diningOnly)}
                      onClick={() => update({ diningOnly: !filters.diningOnly })}
                      className={`btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:md:min-h-[30px] rounded-full px-3 py-1.5 text-xs font-semibold border ${
                        filters.diningOnly
                          ? selectedOption
                          : "bg-subtle text-ink border-line-strong hover:border-ink"
                      }`}
                    >
                      Dining Only
                    </button>
                    {!compact && (
                      <>
                        <button
                          type="button"
                          aria-pressed={filters.dealsOnly}
                          onClick={() => update({ dealsOnly: !filters.dealsOnly })}
                          className={`btn-press min-h-11 rounded-full border px-3 text-xs font-semibold cursor-pointer ${filters.dealsOnly ? selectedOption : inactiveOption}`}
                        >
                          50% Deals
                        </button>
                        <button
                          type="button"
                          aria-pressed={filters.hot30dOnly}
                          onClick={() => update({ hot30dOnly: !filters.hot30dOnly })}
                          className={`btn-press min-h-11 rounded-full border px-3 text-xs font-semibold cursor-pointer ${filters.hot30dOnly ? selectedOption : inactiveOption}`}
                        >
                          Hot 30d
                        </button>
                        <button
                          type="button"
                          aria-pressed={filters.savedOnly}
                          onClick={() => update({ savedOnly: !filters.savedOnly })}
                          className={`btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:md:min-h-[30px] rounded-full px-3 py-1.5 text-xs font-semibold border ${
                            filters.savedOnly
                              ? selectedOption
                              : "bg-subtle text-ink border-line-strong hover:border-ink"
                          }`}
                        >
                          Want to Go
                        </button>
                        <button
                          type="button"
                          aria-pressed={filters.triedOnly}
                          onClick={() => update({ triedOnly: !filters.triedOnly })}
                          className={`btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:md:min-h-[30px] rounded-full px-3 py-1.5 text-xs font-semibold border ${
                            filters.triedOnly
                              ? selectedOption
                              : "bg-subtle text-ink border-line-strong hover:border-ink"
                          }`}
                        >
                          Been Only
                        </button>
                      </>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    {cuisinePicker}
                    <label className="block space-y-1 text-xs font-semibold text-ink-2">
                      <span>Budget / Cost</span>
                      <SelectField>
                        <select
                          value={filters.maxPrice}
                          onChange={(e) =>
                            update({ maxPrice: e.target.value as PriceFilterId })
                          }
                          className={selectCls(filters.maxPrice !== "all")}
                        >
                          {FOOD_COST_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.id === "treat" ? "$$$–$$$$ Splurge" : opt.label}
                            </option>
                          ))}
                        </select>
                      </SelectField>
                    </label>

                    <label className="block space-y-1 text-xs font-semibold text-ink-2">
                      <span>When</span>
                      <SelectField>
                        <select
                          value={
                            filters.whenWindow === "anytime" && filters.openNowOnly
                              ? "now"
                              : filters.whenWindow
                          }
                          onChange={(e) => {
                            const nextWhen = e.target.value as FoodWhenId;
                            update({
                              whenWindow: nextWhen,
                              openNowOnly:
                                nextWhen === "now"
                                  ? true
                                  : filters.whenWindow === "now" || nextWhen === "anytime"
                                    ? false
                                    : filters.openNowOnly
                            });
                          }}
                          className={selectCls(
                            filters.whenWindow !== "anytime" || filters.openNowOnly
                          )}
                        >
                          {WHEN_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </SelectField>
                    </label>

                    <label className="block space-y-1 text-xs font-semibold text-ink-2">
                      <span>Craving</span>
                      <SelectField>
                        <select
                          value={filters.craving}
                          onChange={(e) =>
                            update({ craving: e.target.value as FoodCravingFilter })
                          }
                          className={selectCls(filters.craving !== "all")}
                        >
                          {CRAVING_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </SelectField>
                    </label>

                    <div className="block space-y-1 text-xs font-semibold text-ink-2">
                      <div className="flex items-center justify-between gap-1.5">
                        <span className="truncate">
                          Distance ({distanceOriginLabel})
                        </span>
                        <button
                          type="button"
                          aria-pressed={gpsActive}
                          onClick={onRequestGps}
                          className={`btn-press shrink-0 inline-flex items-center min-h-[44px] [@media(pointer:fine)]:md:min-h-[32px] rounded-full border px-2 py-0.5 text-xs font-semibold transition ${
                            gpsActive
                              ? selectedOption
                              : "bg-subtle text-ink border-line-strong hover:border-ink"
                          }`}
                        >
                          {gpsActive ? "Use My GPS · On" : "Use My GPS"}
                        </button>
                      </div>
                      <SelectField>
                        <select
                          aria-label={`Distance from ${distanceOriginLabel}`}
                          value={filters.maxDistanceKm ?? ""}
                          onChange={(e) =>
                            update({
                              maxDistanceKm: e.target.value
                                ? Number(e.target.value)
                                : null
                            })
                          }
                          className={selectCls(filters.maxDistanceKm !== null)}
                        >
                          {DISTANCE_OPTIONS.map((opt) => (
                            <option
                              key={String(opt.value)}
                              value={opt.value ?? ""}
                            >
                              {opt.selectLabel}
                            </option>
                          ))}
                        </select>
                      </SelectField>
                    </div>

                    <label className="block space-y-1 text-xs font-semibold text-ink-2">
                      <span>Bench Score</span>
                      <SelectField>
                        <select
                          value={filters.minBenchScore}
                          onChange={(e) =>
                            update({
                              minBenchScore: Number(e.target.value),
                              benchTier: "all"
                            })
                          }
                          className={selectCls(
                            filters.minBenchScore > 0 || filters.benchTier !== "all"
                          )}
                        >
                          {FOOD_BENCH_OPTIONS.map((opt) => (
                            <option key={opt.score} value={opt.score}>
                              {opt.score === 0
                                ? opt.label
                                : `${opt.label} (${opt.badge})`}
                            </option>
                          ))}
                        </select>
                      </SelectField>
                    </label>

                    <label className="block space-y-1 text-xs font-semibold text-ink-2">
                      <span>Dietary &amp; Groups</span>
                      <SelectField>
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
                      </SelectField>
                    </label>

                    <label className="block space-y-1 text-xs font-semibold text-ink-2">
                      <span>Google Rating</span>
                      <SelectField>
                        <select
                          value={filters.minRating}
                          onChange={(e) => update({ minRating: Number(e.target.value) })}
                          className={selectCls(filters.minRating > 0)}
                        >
                          {RATING_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.selectLabel}
                            </option>
                          ))}
                        </select>
                      </SelectField>
                    </label>

                    <label className="block space-y-1 text-xs font-semibold text-ink-2">
                      <span>Sentiment Score</span>
                      <SelectField>
                        <select
                          value={filters.minSentiment}
                          onChange={(e) => update({ minSentiment: Number(e.target.value) })}
                          className={selectCls(filters.minSentiment > 0)}
                        >
                          {SENTIMENT_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </SelectField>
                    </label>

                    <label className="block space-y-1 text-xs font-semibold text-ink-2">
                      <span>Recommendations</span>
                      <SelectField>
                        <select
                          value={filters.minRecs}
                          onChange={(e) => update({ minRecs: Number(e.target.value) })}
                          className={selectCls(filters.minRecs > 0)}
                        >
                          {REC_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </SelectField>
                    </label>

                    <label className="block space-y-1 text-xs font-semibold text-ink-2">
                      <span>Source Platform</span>
                      <SelectField>
                        <select
                          value={filters.source}
                          onChange={(e) => update({ source: e.target.value })}
                          className={selectCls(filters.source !== "all")}
                        >
                          {SOURCE_OPTIONS.map((opt) => (
                            <option key={opt.id} value={opt.id}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </SelectField>
                    </label>

                    <label className="block space-y-1 text-xs font-semibold text-ink-2">
                      <span>Recommender</span>
                      <SelectField>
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
                      </SelectField>
                    </label>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        {!compact && (
          <div role="group" aria-label="Dining occasion" className="hidden border-b border-line text-[13px] leading-4 md:flex md:flex-nowrap md:justify-between lg:justify-start lg:gap-x-2 xl:gap-x-4 lg:text-sm">
            <button
              type="button"
              aria-pressed={!filters.occasion}
              onClick={() => update({ occasion: undefined })}
              className={occasionButtonClass}
            >
              All places
            </button>
            {occasionOrder.map((occasion) => (
              <button
                key={occasion}
                type="button"
                aria-pressed={filters.occasion === occasion}
                onClick={() => update({ occasion: filters.occasion === occasion ? undefined : occasion })}
                className={occasionButtonClass}
              >
                {DINING_OCCASIONS[occasion].label}
              </button>
            ))}
          </div>
        )}
        {!compact && (
          <div role="group" aria-label="Dinner planning" className="mt-1 grid grid-cols-[minmax(0,1fr)_auto] min-[375px]:grid-cols-2 items-stretch gap-1.5 md:hidden">
            <select
              aria-label="Dining occasion"
              value={filters.occasion ?? ""}
              onChange={(event) => update({ occasion: (event.target.value || undefined) as DiningOccasion | undefined })}
              className={`min-w-0 min-h-11 cursor-pointer rounded-xl pl-2 pr-0 text-sm min-[360px]:text-base font-semibold ${
                filters.occasion ? "bg-ink text-ink-fg" : "bg-subtle text-ink"
              }`}
            >
              <option value="">{filters.occasion ? "Any occasion" : "Plan a dinner"}</option>
              {occasionGroups.map(({ label, choices }) => (
                <optgroup key={label} label={label}>
                  {choices.map(value => (
                    <option key={value} value={value}>{DINING_OCCASIONS[value].label}</option>
                  ))}
                </optgroup>
              ))}
            </select>
            <button
              type="button"
              aria-pressed={filters.occasion === "group"}
              onClick={() => update({ occasion: filters.occasion === "group" ? undefined : "group" })}
              className="btn-press inline-flex items-center justify-center gap-1.5 min-h-11 cursor-pointer rounded-xl bg-subtle px-2 text-sm font-semibold text-ink hover:bg-accent-soft aria-pressed:bg-ink aria-pressed:text-ink-fg"
            >
              <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" className="hidden min-[390px]:block size-4 shrink-0">
                <circle cx="9" cy="8" r="3.5" />
                <path d="M2 20v-1a7 5 0 0 1 14 0v1M16 5a3.5 3.5 0 0 1 0 6.5M18 15q4 1 4 5" />
              </svg>
              Decide together
            </button>
          </div>
        )}
        {city && savedCity === city && (
          <button type="button" className="min-h-11 text-sm font-semibold text-accent-ink underline underline-offset-4"
            onClick={() => {
              setRequestedCity(city);
              if (filters.occasion !== "business") update({ occasion: "business" });
            }}>
            Saved dinner briefs on this device in {cityName}
          </button>
        )}
        {filters.occasion && (
          <div className="relative flex items-start justify-between gap-2">
            {businessControls ? (
              <SavedBriefContext.Provider value={{
                open: city && requestedCity === city ? openBriefs : undefined,
                refresh: refreshBriefs
              }}>{businessControls}</SavedBriefContext.Provider>
            ) : <p className="self-center text-sm md:text-[13px] leading-snug text-ink-2" role="status">
              {DINING_OCCASIONS[filters.occasion].hint}
            </p>}
            {onlyOccasion && (
              <button
                type="button"
                aria-label={`Clear occasion: ${DINING_OCCASIONS[filters.occasion].label}`}
                className={`min-h-11 shrink-0 text-sm md:text-xs font-semibold text-accent-ink underline underline-offset-4 ${businessControls ? "absolute right-0 top-0" : ""}`}
                onClick={() => update({ occasion: undefined })}
              >
                Clear occasion
              </button>
            )}
          </div>
        )}
        <div className={`${compact ? "flex" : "hidden"} items-center gap-1.5 md:block`}>
        <div className="relative flex-1 min-w-0 overflow-hidden md:overflow-visible">
        <div role="group" aria-label="Quick filters" className="w-full min-w-0 flex items-center gap-1.5 md:flex-wrap overflow-x-auto md:overflow-visible no-scrollbar overscroll-x-contain max-md:[mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent_100%)] max-md:[-webkit-mask-image:linear-gradient(to_right,#000_calc(100%-28px),transparent_100%)] pr-7 md:pr-0 text-sm md:text-[13px]">
          <button
            type="button"
            aria-pressed={filters.openNowOnly}
            onClick={() => update({ openNowOnly: !filters.openNowOnly })}
            className="group btn-press shrink-0 inline-flex items-center min-h-[44px] bg-transparent p-0 border-0 rounded-full cursor-pointer touch-manipulation"
          >
            <span
              className={`${shortcutPill} ${
                filters.openNowOnly
                  ? selectedOption
                  : shortcutDefault
              }`}
            >
              {!compact && <ShortcutIcon kind="open" />}
              <span>Likely open</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() =>
              update({ tablesTonightOnly: !filters.tablesTonightOnly })
            }
            aria-pressed={filters.tablesTonightOnly}
            title="Filter to restaurants with verified live table openings tonight"
            className="group btn-press shrink-0 inline-flex items-center min-h-[44px] bg-transparent p-0 border-0 rounded-full cursor-pointer touch-manipulation"
          >
            <span
              className={`${shortcutPill} ${
                filters.tablesTonightOnly
                  ? selectedOption
                  : shortcutDefault
              }`}
            >
              <span>
                {tablesTonightLoading && filters.tablesTonightOnly
                  ? `Checking ${tonightDayLabel}...`
                  : filters.tablesTonightOnly
                    ? `Tables ${tonightDayLabel}`
                    : "Tables Tonight"}
              </span>
              {typeof tablesTonightCount === "number" && (
                <span
                  className={`rounded-full px-1 md:px-1.5 py-0.5 text-xs md:text-[10px] font-bold tabular ${
                    filters.tablesTonightOnly
                      ? "bg-surface/20 text-ink-fg"
                      : "bg-track text-ink-2"
                  }`}
                >
                  {tablesTonightCount}
                </span>
              )}
            </span>
          </button>

          <button
            ref={cuisineBtnRef}
            type="button"
            aria-expanded={cuisineRailOpen}
            aria-controls={cuisineRailOpen ? "cuisine-rail-panel" : undefined}
            onClick={() => setCuisineRailOpen((v) => !v)}
            className="group btn-press shrink-0 inline-flex items-center min-h-[44px] bg-transparent p-0 border-0 rounded-full cursor-pointer touch-manipulation"
          >
            <span
              className={`${shortcutPill} ${
                selected.length > 0
                  ? selectedOption
                  : shortcutDefault
              }`}
            >
              <span>{selected.length > 1 ? `${selected.length} cuisines` : selected[0] ?? "Cuisine"}</span>
              <span aria-hidden="true" className="ml-1">{cuisineRailOpen ? "▴" : "▾"}</span>
            </span>
          </button>

          <button
            type="button"
            aria-pressed={gpsActive}
            onClick={onRequestGps}
            className="group btn-press shrink-0 inline-flex items-center min-h-[44px] bg-transparent p-0 border-0 rounded-full cursor-pointer touch-manipulation"
          >
            <span
              className={`${shortcutPill} ${
                gpsActive
                  ? selectedOption
                  : shortcutDefault
              }`}
            >
              {!compact && <ShortcutIcon kind="near" />}
              {gpsActive ? "GPS On" : "Near Me"}
            </span>
          </button>

          {!compact && (
            <select
              aria-label="Price range"
              value={filters.maxPrice}
              onChange={(event) => update({ maxPrice: event.target.value as PriceFilterId })}
              className={`max-w-32 min-h-11 [@media(pointer:fine)]:md:min-h-9 cursor-pointer rounded-full border px-2 text-[13px] font-semibold ${
                filters.maxPrice === "all" ? inactiveShortcut : selectedOption
              }`}
            >
              {FOOD_COST_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.id === "all" ? "Any price" : COST_CHIP_LABELS[option.id]}
                </option>
              ))}
            </select>
          )}
          {compact && <>
          <button
            type="button"
            aria-pressed={filters.dealsOnly}
            onClick={() => update({ dealsOnly: !filters.dealsOnly })}
            className="btn-press shrink-0 inline-flex items-center min-h-[44px] bg-transparent p-0 border-0 rounded-full cursor-pointer touch-manipulation"
          >
            <span
              className={`inline-flex items-center rounded-full px-3 md:px-3.5 h-9 md:h-11 font-semibold border transition ${
                filters.dealsOnly
                  ? selectedOption
                  : inactiveOption
              }`}
            >
              50% Deals
            </span>
          </button>

          <button
            type="button"
            aria-pressed={filters.minBenchScore >= 70}
            onClick={() =>
              update({
                minBenchScore: filters.minBenchScore >= 70 ? 0 : 70,
                benchTier: "all"
              })
            }
            className="btn-press shrink-0 inline-flex items-center min-h-[44px] bg-transparent p-0 border-0 rounded-full cursor-pointer touch-manipulation"
          >
            <span
              className={`inline-flex items-center rounded-full px-3 md:px-3.5 h-9 md:h-11 font-semibold border transition ${
                filters.minBenchScore >= 70
                  ? selectedOption
                  : inactiveOption
              }`}
            >
              {filters.minBenchScore >= 82 ? "Bench 82+" : "Bench 70+"}
            </span>
          </button>

          <button
            type="button"
            aria-pressed={filters.maxPrice === "$$"}
            onClick={() =>
              update({ maxPrice: filters.maxPrice === "$$" ? "all" : "$$" })
            }
            className="btn-press shrink-0 inline-flex items-center min-h-[44px] bg-transparent p-0 border-0 rounded-full cursor-pointer touch-manipulation"
          >
            <span
              className={`inline-flex items-center rounded-full px-3 md:px-3.5 h-9 md:h-11 font-semibold border transition ${
                filters.maxPrice === "$$"
                  ? selectedOption
                  : inactiveOption
              }`}
            >
              ≤ $$
            </span>
          </button>

          <button
            type="button"
            aria-pressed={filters.hot30dOnly}
            onClick={() => update({ hot30dOnly: !filters.hot30dOnly })}
            className="btn-press shrink-0 inline-flex items-center min-h-[44px] bg-transparent p-0 border-0 rounded-full cursor-pointer touch-manipulation"
          >
            <span
              className={`inline-flex items-center rounded-full px-3 md:px-3.5 h-9 md:h-11 font-semibold border transition ${
                filters.hot30dOnly
                  ? selectedOption
                  : inactiveOption
              }`}
            >
              Hot 30d
            </span>
          </button>
          </>}

          <span className="hidden md:inline md:ml-auto whitespace-nowrap text-sm font-bold text-ink tabular">
            {totalMatching} {totalMatching === 1 ? "place" : "places"}
          </span>
        </div>
        </div>
        {(hasAnyFilter || totalMatching !== totalVenues) && (
          <span className="md:hidden shrink-0 rounded-full border border-line-strong bg-subtle px-2 py-1 font-mono text-xs font-bold text-ink tabular">
            {totalMatching}/{totalVenues}
          </span>
        )}
        </div>

        <span role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {announcedMatching} of {totalVenues} matching spots
        </span>

        {/* Shared Active Filter Chips Bar (Mobile & Desktop) */}
        {!onlyOccasion && activeChips.length > 0 && (
          <div role="group" aria-label="Active filters" className="flex items-center gap-1.5 overflow-x-auto overscroll-x-contain text-sm md:flex-wrap md:overflow-visible md:text-xs">
            <button
              type="button"
              onClick={resetAll}
              className="min-h-11 cursor-pointer rounded-full border border-line-strong px-3 shrink-0 font-semibold text-ink hover:bg-subtle"
            >
              Clear filters
            </button>
            {activeChips.map((chip) => (
              <button
                key={chip.key}
                type="button"
                aria-label={`Remove ${chip.label}`}
                onClick={chip.clear}
                className="inline-flex max-w-full cursor-pointer break-words min-h-[44px] items-center gap-1 rounded-full bg-accent-soft px-3 py-1 shrink-0 font-semibold text-accent-ink hover:underline"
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
                <span>
                  {chip.label} <span aria-hidden="true">×</span>
                </span>
              </button>
            ))}
          </div>
        )}

        {/* Shared Tables Tonight Party Size & Day Selector */}
        {filters.tablesTonightOnly && (
          <div className="mt-2.5 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-subtle px-3 py-2 text-xs">
            <div
              className="inline-flex items-center gap-1"
              role="group"
              aria-label="Reservation evening"
            >
              <span className="font-mono text-[10px] font-bold uppercase text-ink-2 mr-1">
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
                    className={`btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:md:min-h-[32px] rounded-full px-3 md:px-2.5 py-1 text-[11px] font-semibold border transition ${
                      active
                        ? selectedOption
                        : inactiveOption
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
              <span className="font-mono text-[10px] font-bold uppercase text-ink-2 mr-1">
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
                    className={`btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:md:min-h-[32px] rounded-full px-3 md:px-2.5 py-1 text-[11px] font-semibold border tabular transition ${
                      active
                        ? selectedOption
                        : inactiveOption
                    }`}
                  >
                    {g}p
                  </button>
                );
              })}
            </div>

            <span className="ml-auto font-mono text-[10.5px] font-semibold text-ink-2 tabular">
              {tablesTonightLoading
                ? `Checking ${tablesTonightGuests}p openings...`
                : typeof tablesTonightCount === "number"
                  ? `${tablesTonightCount} ${cityName} venues open for ${tablesTonightGuests}p`
                  : `Showing ${tablesTonightGuests}p availability`}
            </span>
          </div>
        )}

        {/* Collapsible Horizontal Cuisine Strip */}
        {cuisineRailOpen && (
          <div id="cuisine-rail-panel" ref={cuisinePanelRef} role="group" aria-label="Cuisine" className="mt-1 min-w-0">
            <p className="text-xs text-muted">Match any selected cuisine</p>
            <div className="flex items-center gap-1.5 overflow-x-auto p-1 overscroll-x-contain">
              {cuisineButtons}
            </div>
          </div>
        )}
      </section>

      {/* MOBILE BOTTOM-SHEET FILTER DRAWER */}
      <ModalShell
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        ariaLabel="Mobile filters"
        ariaLabelledBy={drawerTitleId}
        backdropAriaLabel="Close mobile filters"
        layer="modal"
        placement="bottom-sheet"
        wrapperClassName="md:hidden"
        backdropClassName="bg-ink/55 dark:bg-black/70"
      >
        {({ maxCardHeight, keyboardOpen, handleClose }) => (
          <div
            ref={setDrawerCardEl}
            style={
              maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
            }
            className="anim-modal-fade relative z-10 w-full sm:max-w-lg max-h-[88dvh] [@media(max-height:500px)]:max-h-full flex flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border-t sm:border border-line bg-sheet shadow-float"
          >
            <div
              ref={setDrawerHandleEl}
              className="shrink-0 px-5 pt-4 pb-2 space-y-3 touch-none sm:touch-auto"
            >
              <div className="mx-auto h-1 w-10 rounded-full bg-line-strong sm:hidden" />
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 id={drawerTitleId} className="font-display text-base font-bold text-ink truncate">
                    Filter {cityName} Spots
                  </h2>
                  <span
                    className="shrink-0 rounded-full bg-subtle border border-line px-2 py-0.5 font-mono text-[11px] font-semibold text-muted tabular"
                  >
                    {totalMatching} spots
                  </span>
                  <span role="status" aria-live="polite" className="sr-only">
                    {announcedMatching} spots
                  </span>
                </div>
                <button
                  type="button"
                  data-no-sheet-drag="true"
                  onClick={handleClose}
                  aria-label="Close"
                  className="h-11 w-11 -mr-1.5 shrink-0 inline-flex items-center justify-center bg-transparent border-0 p-0 cursor-pointer touch-manipulation group"
                >
                  <span
                    aria-hidden="true"
                    className="h-9 w-9 inline-flex items-center justify-center rounded-full border border-line-strong bg-surface text-lg leading-none text-ink group-hover:bg-subtle group-active:scale-95"
                  >
                    ×
                  </span>
                </button>
              </div>
            </div>

            <div className="relative flex-1 min-h-0 flex flex-col">
              <div
                ref={drawerScrollRef}
                data-modal-scroll="true"
                className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-6 space-y-3 [-webkit-overflow-scrolling:touch]"
              >
                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-ink-2">
                    Budget
                  </span>
                  <BudgetOptions
                    value={filters.maxPrice}
                    onSelect={(maxPrice) => update({ maxPrice })}
                  />
                </div>

                {cuisinePicker}

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-ink-2">
                    Bench Score
                  </span>
                  <div
                    role="group"
                    aria-label="Bench Score"
                    className="grid grid-cols-2 gap-2"
                  >
                    {FOOD_BENCH_OPTIONS.map((opt) => {
                      const active =
                        opt.score === 0
                          ? filters.minBenchScore === 0 && filters.benchTier === "all"
                          : filters.minBenchScore === opt.score;
                      return (
                        <button
                          key={opt.score}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            update({ minBenchScore: opt.score, benchTier: "all" })
                          }
                          className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-2 text-[12px] min-[360px]:text-[13px] font-semibold border ${
                            active
                              ? selectedOption
                              : inactiveOption
                          }`}
                        >
                          {opt.score === 0 ? opt.label : `${opt.label} (${opt.badge})`}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="block text-xs font-semibold text-ink-2">
                      Distance from {distanceOriginLabel}
                    </span>
                    <button
                      type="button"
                      aria-pressed={gpsActive}
                      onClick={onRequestGps}
                      className="btn-press -my-1.5 inline-flex items-center min-h-[44px] bg-transparent p-0 border-0 rounded-full cursor-pointer touch-manipulation"
                    >
                      <span
                        className={`inline-flex items-center justify-center h-8 rounded-full border px-3 text-[13px] sm:text-xs font-semibold transition ${
                          gpsActive
                            ? selectedOption
                            : inactiveOption
                        }`}
                      >
                        {gpsActive ? "Use My GPS · On" : "Use My GPS"}
                      </span>
                    </button>
                  </div>
                  <DistanceOptions
                    value={filters.maxDistanceKm}
                    originLabel={distanceOriginLabel}
                    onSelect={(maxDistanceKm) => update({ maxDistanceKm })}
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-muted">Dietary / Groups</span>
                    <SelectField>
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
                    </SelectField>
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-muted">Source</span>
                    <SelectField>
                      <select
                        value={filters.source}
                        onChange={(e) => update({ source: e.target.value })}
                        className={selectCls(filters.source !== "all")}
                      >
                        {SOURCE_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </SelectField>
                  </label>
                </div>

                <div className="border-t border-line py-1.5">
                  <button
                    type="button"
                    aria-expanded={moreOptionsOpen}
                    aria-controls={moreOptionsOpen ? "mobile-more-options-panel" : undefined}
                    onClick={() => setMoreOptionsOpen((v) => !v)}
                    className="flex w-full min-h-[44px] cursor-pointer items-center justify-between gap-2 text-[13px] font-semibold text-ink select-none"
                  >
                    <span className="inline-flex items-center gap-2">
                      <span>More options</span>
                      {moreOptionsActiveCount > 0 && (
                        <span className="rounded-full bg-accent-soft px-2 py-0.5 font-mono text-[10px] font-bold text-accent-ink tabular">
                          {moreOptionsActiveCount} active
                        </span>
                      )}
                    </span>
                    <svg
                      viewBox="0 0 20 20"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={1.8}
                      aria-hidden="true"
                      className={`h-4 w-4 text-muted transition-transform shrink-0 ${
                        moreOptionsOpen ? "rotate-180" : ""
                      }`}
                    >
                      <path
                        d="M6 8l4 4 4-4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </button>
                  {moreOptionsOpen && (
                    <div id="mobile-more-options-panel" className="pt-1.5 pb-1 space-y-3">
                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold text-ink-2">
                        Quick Toggles
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          aria-pressed={filters.openNowOnly}
                          onClick={() => update({ openNowOnly: !filters.openNowOnly })}
                          className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-3 text-xs font-semibold border ${
                            filters.openNowOnly
                              ? selectedOption
                              : inactiveOption
                          }`}
                        >
                          Likely open
                        </button>
                        <button
                          type="button"
                          aria-pressed={filters.tablesTonightOnly}
                          onClick={() =>
                            update({ tablesTonightOnly: !filters.tablesTonightOnly })
                          }
                          className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center gap-1.5 rounded-full px-3 text-xs font-semibold border ${
                            filters.tablesTonightOnly
                              ? selectedOption
                              : inactiveOption
                          }`}
                        >
                          <span>
                            {filters.tablesTonightOnly
                              ? `Tables ${tonightDayLabel}`
                              : "Tables Tonight"}
                          </span>
                          {typeof tablesTonightCount === "number" && (
                            <span
                              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular ${
                                filters.tablesTonightOnly
                                  ? "bg-surface/20 text-ink-fg"
                                  : "bg-track text-ink-2"
                              }`}
                            >
                              {tablesTonightCount}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          aria-pressed={filters.dealsOnly}
                          onClick={() => update({ dealsOnly: !filters.dealsOnly })}
                          className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-3 text-xs font-semibold border ${
                            filters.dealsOnly
                              ? selectedOption
                              : inactiveOption
                          }`}
                        >
                          50% Deals
                        </button>
                        <button
                          type="button"
                          aria-pressed={filters.hot30dOnly}
                          onClick={() => update({ hot30dOnly: !filters.hot30dOnly })}
                          className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-3 text-xs font-semibold border ${
                            filters.hot30dOnly
                              ? selectedOption
                              : inactiveOption
                          }`}
                        >
                          Hot 30d
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-2 border-t border-line">
                      <label className="block space-y-1 text-xs">
                        <span className="font-semibold text-muted">When</span>
                        <SelectField>
                          <select
                            value={
                              filters.whenWindow === "anytime" && filters.openNowOnly
                                ? "now"
                                : filters.whenWindow
                            }
                            onChange={(e) => {
                              const nextWhen = e.target.value as FoodWhenId;
                              update({
                                whenWindow: nextWhen,
                                openNowOnly:
                                  nextWhen === "now"
                                    ? true
                                    : filters.whenWindow === "now" ||
                                        nextWhen === "anytime"
                                      ? false
                                      : filters.openNowOnly
                              });
                            }}
                            className={selectCls(
                              filters.whenWindow !== "anytime" || filters.openNowOnly
                            )}
                          >
                            {WHEN_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </SelectField>
                      </label>

                      <label className="block space-y-1 text-xs">
                        <span className="font-semibold text-muted">Craving</span>
                        <SelectField>
                          <select
                            value={filters.craving}
                            onChange={(e) =>
                              update({ craving: e.target.value as FoodCravingFilter })
                            }
                            className={selectCls(filters.craving !== "all")}
                          >
                            {CRAVING_OPTIONS.map((opt) => (
                              <option key={opt.id} value={opt.id}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </SelectField>
                      </label>

                      <label className="block space-y-1 text-xs">
                        <span className="font-semibold text-muted">Sentiment</span>
                        <SelectField>
                          <select
                            value={filters.minSentiment}
                            onChange={(e) =>
                              update({ minSentiment: Number(e.target.value) })
                            }
                            className={selectCls(filters.minSentiment > 0)}
                          >
                            {SENTIMENT_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </SelectField>
                      </label>

                      <label className="block space-y-1 text-xs">
                        <span className="font-semibold text-muted">
                          Recommendations
                        </span>
                        <SelectField>
                          <select
                            value={filters.minRecs}
                            onChange={(e) =>
                              update({ minRecs: Number(e.target.value) })
                            }
                            className={selectCls(filters.minRecs > 0)}
                          >
                            {REC_OPTIONS.map((opt) => (
                              <option key={opt.value} value={opt.value}>
                                {opt.label}
                              </option>
                            ))}
                          </select>
                        </SelectField>
                      </label>
                    </div>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold text-ink-2">
                        Min Google Rating
                      </span>
                      <div
                        role="group"
                        aria-label="Min Google Rating"
                        className="grid grid-cols-2 gap-2"
                      >
                        {RATING_OPTIONS.map((opt) => {
                          const active = filters.minRating === opt.value;
                          return (
                            <button
                              key={opt.value}
                              type="button"
                              aria-pressed={active}
                              onClick={() => update({ minRating: opt.value })}
                              className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-3 text-[13px] sm:text-xs font-semibold border ${
                                active
                                  ? selectedOption
                                  : inactiveOption
                              }`}
                            >
                              {opt.chipLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <label className="block space-y-1 text-xs">
                      <span className="font-semibold text-muted">Recommender</span>
                      <SelectField>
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
                      </SelectField>
                    </label>

                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold text-ink-2">
                        {compact ? "Dining & Trading" : "Saved / Been & Trading"}
                      </span>
                      <div className="grid grid-cols-2 gap-2">
                        {!compact && (
                          <>
                            <button
                              type="button"
                              aria-pressed={filters.savedOnly}
                              onClick={() => update({ savedOnly: !filters.savedOnly })}
                              className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-3 text-[13px] sm:text-xs font-semibold border ${
                                filters.savedOnly
                                  ? selectedOption
                                  : inactiveOption
                              }`}
                            >
                              Want to Go
                            </button>
                            <button
                              type="button"
                              aria-pressed={filters.triedOnly}
                              onClick={() => update({ triedOnly: !filters.triedOnly })}
                              className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-3 text-[13px] sm:text-xs font-semibold border ${
                                filters.triedOnly
                                  ? selectedOption
                                  : inactiveOption
                              }`}
                            >
                              Been Only
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          aria-pressed={filters.openOnly}
                          onClick={() => update({ openOnly: !filters.openOnly })}
                          className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-3 text-[13px] sm:text-xs font-semibold border ${
                            filters.openOnly
                              ? selectedOption
                              : inactiveOption
                          }`}
                        >
                          {filters.openOnly ? "Still Trading Only" : "Including Closed"}
                        </button>
                        <button
                          type="button"
                          aria-pressed={Boolean(filters.diningOnly)}
                          onClick={() => update({ diningOnly: !filters.diningOnly })}
                          className={`btn-press min-h-[44px] cursor-pointer touch-manipulation inline-flex items-center justify-center rounded-full px-3 text-[13px] sm:text-xs font-semibold border ${
                            filters.diningOnly
                              ? selectedOption
                              : inactiveOption
                          }`}
                        >
                          Dining Only
                        </button>
                      </div>
                    </div>
                  </div>
                  )}
                </div>
              </div>
              <div
                aria-hidden="true"
                className="h-4 -mt-4 pointer-events-none bg-gradient-to-t from-sheet/75 to-transparent relative z-10 shrink-0"
              />
            </div>

            <div
              className={`shrink-0 border-t border-line/70 bg-sheet px-5 py-3 ${
                keyboardOpen
                  ? "pb-3"
                  : "pb-[calc(0.9rem+env(safe-area-inset-bottom))]"
              } shadow-[var(--wg-shadow-dock)] flex items-center gap-2.5`}
            >
              {hasAnyFilter && (
                <button
                  type="button"
                  onClick={resetAll}
                  className="btn-press shrink-0 min-h-[44px] cursor-pointer touch-manipulation rounded-full border border-line-strong bg-subtle px-4 py-3 text-sm font-bold text-ink hover:border-ink"
                >
                  Reset
                </button>
              )}
              <button
                type="button"
                onClick={handleClose}
                className="flex-1 min-h-[44px] cursor-pointer touch-manipulation rounded-full bg-ink py-3 text-sm font-bold text-ink-fg"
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
