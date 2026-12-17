"use client";

import { selectedCuisines } from "@/lib/cuisine-selection";
import { SearchAreaPicker } from "./SearchAreaPicker";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import dynamic from "next/dynamic";
import Link from "next/link";
import { track } from "@vercel/analytics";
import {
  CITY_CONFIGS,
  LIVE_CITIES,
  parseCitySlug,
  type CitySlug
} from "@/lib/cities";
import type {
  BookingTimeSlot,
  FilterState,
  ListAttachedVideo,
  ListCustomPlace,
  ListExportFormat,
  ListExportLogEntry,
  ListExportStat,
  LiveWaitSummary,
  MeetupItem,
  SavedBookingItem,
  OfferLoyaltyProgress,
  OfferSubscriptionPrefs,
  OwnerClaimSummary,
  OwnerVenueUpdate,
  SnapshotItem,
  SocialLinks,
  SpotVoteChoice,
  SpotVoteSummary,
  TableMatchProfile,
  TableMatchState,
  TriedEntry,
  UserListItem,
  UserProfile,
  UserVenueReview,
  Venue,
  VenueInstagramReel,
  VenueIntentItem,
  VenueIntentType,
  VenueMediaAttachPayload,
  VenueOwnerOffer,
  VenueReviewStats,
  VenueTikTokVideo,
  VenueYouTubeVideo,
  VisitSource,
  WaitTier,
  WouldReturnChoice
} from "@/lib/types";
import type { ConvexRuntimeBridge, ShellProps } from "./ConvexBridge";
import {
  CITY_HUB_PLACE_QUERIES,
  buildDirectDirectionsUrl,
  buildExactGoogleMapsUrl,
  buildNativeInstagramUrl,
  buildTikTokPlaceUrl
} from "@/lib/referrals";
import { getCityClock, getCityOpenStatus } from "@/lib/hours";
import { computeBench, summarizeTriedEntries } from "@/lib/bench";
import { buildAllVenuePlatformUrls } from "@/lib/integrations";
import { formMatchedTables } from "@/lib/matching";
import { normalizeSocialLinks } from "@/lib/socials";
import { resolveCatalogCreator } from "@/lib/catalog-filters";
import { businessRank, fitsBusinessDinner } from "@/lib/business-dining";
import { venueSearchScore } from "@/lib/venue-search";
import { countDecision, countResults } from "@/lib/dining-metrics";
import { SavedPlaceSuggestion } from "./SavedPlaceSuggestion";
import {
  aggregateLiveWaitReports,
  detectNearbyVenue,
  findNearestVenues,
  parseSharedMealParams,
  resolveVisitConversion,
  sanitizeCompanionsClient,
  sanitizeDishesClient
} from "@/lib/visits";
import { buildForYouProfile, recommendForYou, resolveForYouPreferences } from "@/lib/for-you";
import {
  findSimilarVenues,
  getSydneyMealWindow,
  TASTE_TAGS,
  type TasteRecommendation,
  type PriceTierLock
} from "@/lib/taste";
import {
  dismissPrompt,
  EMPTY_VISIT_PROMPT_STORE,
  enqueueTestPrompt,
  getDueReviewPrompts,
  isVenueReviewed,
  markPromptNotified,
  reconcileVisitPrompts,
  snoozePrompt,
  type VisitPromptStore
} from "@/lib/visit-prompts";
import { prepareReviewPhoto } from "@/lib/image-upload";
import { checkCalendarConflict, type CalendarBusyEvent } from "@/lib/ics";
import {
  advanceYmdOneDay,
  downloadBookingIcs,
  getUpcomingCityBookingIso,
  parseZonedDateTimeToMs,
  resolveVenueBooking
} from "@/lib/bookings";
import { extractSharePayload, type ShareIntentPayload } from "@/lib/share-intent";
import {
  clearPendingRsvp,
  readPendingRsvp,
  savePendingRsvp,
  type PendingRsvpIntent
} from "@/lib/pending-rsvp";
import {
  buildShortlistShareUrl,
  parseShortlistShareParams
} from "@/lib/shortlist-share";
import { ShortlistRecipient } from "./ShortlistRecipient";
import { isSafeEmbedUrl, isSafeHttpUrl } from "@/lib/url-safety";
import {
  normalizeCreatorHandle,
  resolveCatalogCreatorPlatforms,
  resolveVenueRecommenders
} from "@/lib/creator-avatars";
import {
  ACCOUNT_SCOPED_STORAGE_KEYS,
  planStorageOwnershipTransition,
  purgeAccountScopedStorage,
  writeAccountScopedStorage
} from "@/lib/storage-ownership";
import {
  detectInAppBrowser,
  formatInAppBrowserLabel,
  type InAppBrowserKind
} from "@/lib/feedback";
import {
  classifyExitOutcome,
  consumeDailyCohortPing,
  getSydneyDateKey,
  normalizeReferrerHost,
  readOrAdvanceVisitHistory,
  type InteractionEventType,
  type ReturnGapBucket
} from "@/lib/telemetry";
import {
  DEFAULT_FOOD_FINDER_QUERY,
  distanceIdToKm,
  feelingToCravingFilter,
  inferVenuePriceTier,
  isVenueOpenForWhen,
  pickWeightedRouletteVenue,
  rankFoodFinderVenues,
  matchesOccasion,
  venueMatchesCraving,
  venueMatchesPriceFilter,
  type FoodFinderQuery
} from "@/lib/food-finder";
import {
  OFFER_SELF_LOG_COOLDOWN_MS,
  applyOfferProgressLocal,
  findNearbyOffers,
  formatOfferDistance,
  formatOfferRuleSummary,
  matchOfferSubscriberLocal,
  pickUnnotifiedNearbyOffer,
  quantizeCoarseClientCoord
} from "@/lib/offers";
import { BrandLogo } from "./BrandLogo";
import { BenchBadge } from "./BenchBadge";
import { OfficialXLink } from "./OfficialXLink";
import { CommandFilterBar, DEFAULT_FILTERS } from "./CommandFilterBar";
import type { FeedbackPrefill } from "./FeedbackModal";
import { FoodDeciderCarousel } from "./FoodDeciderCarousel";
import { VenueCard } from "./VenueCard";
import type { HostTablePreset } from "./MeetupsView";
import { hasOpenModal, ModalShell } from "./ModalShell";
import { useBottomSheetDrag } from "@/hooks/useBottomSheetDrag";
import type { SubmitSpotPrefill } from "./SubmitSpotModal";
import {
  appendLocalImportedMedia,
  readLocalImportedMedia
} from "./ShareImportBlocks";
import { dinerNavigation, MobileNavigation } from "./MobileNavigation";
import { FreshSydneyFeed, type CityVoteSummary } from "./CityAndTrends";
import { ThemeToggle, useTheme } from "./ThemeProvider";
import {
  classifyLocationCoverage,
  forwardGeocodePlace,
  haversineKm,
  reverseGeocodeArea,
  type LocationCoverage
} from "@/lib/location";
import { decodeWheelShareParam, type SpinWheelMode } from "@/lib/spin-wheel";
import type { MapBounds, MapStyleId, MapViewport } from "./VectorClusterMap";

const VenueSheet = dynamic(() => import("./VenueSheet").then(m => m.VenueSheet), { ssr: false });
const BusinessDinnerTools = dynamic(() => import("./BusinessDinnerTools").then(m => m.BusinessDinnerTools), {
  loading: () => <p role="status" className="min-h-11 py-3 text-sm text-ink-2">Loading dinner planner…</p>
});

const VectorClusterMap = dynamic(
  () => import("./VectorClusterMap").then((m) => m.VectorClusterMap),
  {
    ssr: false,
    loading: () => (
      <div
        className="grid h-full min-h-[310px] w-full place-items-center rounded-2xl border border-line bg-subtle/60 text-sm text-ink-2"
        role="status"
      >Loading map…</div>
    )
  }
);
const BenchView = dynamic(
  () => import("./BenchAndListsViews").then((m) => m.BenchView),
  { ssr: false }
);
const ListsView = dynamic(
  () => import("./BenchAndListsViews").then((m) => m.ListsView),
  { ssr: false }
);
const CalendarSyncModal = dynamic(
  () => import("./BenchAndListsViews").then((m) => m.CalendarSyncModal),
  { ssr: false }
);
const MeetupsView = dynamic(
  () => import("./MeetupsView").then((m) => m.MeetupsView),
  { ssr: false }
);
const TableMatchView = dynamic(
  () => import("./SocialTabs").then((m) => m.TableMatchView),
  { ssr: false }
);
const CuratorsView = dynamic(
  () => import("./SocialTabs").then((m) => m.CuratorsView),
  { ssr: false }
);
const DealsView = dynamic(
  () => import("./SocialTabs").then((m) => m.DealsView),
  { ssr: false }
);
const SnapshotsView = dynamic(
  () => import("./SocialTabs").then((m) => m.SnapshotsView),
  { ssr: false }
);
const SpinWheelModal = dynamic(
  () => import("./SpinWheelModal").then((m) => m.SpinWheelModal),
  { ssr: false }
);
const BookingModal = dynamic(
  () => import("./BookingModal").then((m) => m.BookingModal),
  { ssr: false }
);
const FeedbackModal = dynamic(
  () => import("./FeedbackModal").then((m) => m.FeedbackModal),
  { ssr: false }
);
const SocialImportModal = dynamic(
  () => import("./Modals").then((m) => m.SocialImportModal),
  { ssr: false }
);
const AuthModal = dynamic(
  () => import("./Modals").then((m) => m.AuthModal),
  { ssr: false }
);
const SubmitSpotModal = dynamic(
  () => import("./SubmitSpotModal").then((m) => m.SubmitSpotModal),
  { ssr: false }
);
const ListCollabModal = dynamic(
  () => import("./ListCollabModal").then((m) => m.ListCollabModal),
  { ssr: false }
);
const GroupDinnerPlanner = dynamic(
  () => import("./GroupDinnerPlanner").then(module => module.GroupDinnerPlanner),
  { ssr: false }
);
const CitySwitcherModal = dynamic(
  () => import("./CityAndTrends").then((m) => m.CitySwitcherModal),
  { ssr: false }
);

type TabId = "timeline" | "map" | "bench" | "lists" | "social" | "deals";
type SocialSubId = "meetups" | "match" | "curators" | "snapshots";
type ExploreViewId = "for_you" | "time" | "az";
const EXPLORE_PAGE_SIZE = 12;
const TIMELINE_SECTIONS_PER_PAGE = 2;
const exploreTabClass =
  "btn-press inline-flex items-center justify-center w-full min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] bg-transparent border-0 p-0 cursor-pointer touch-manipulation";

function exploreTabLabelClass(selected: boolean) {
  return `inline-flex items-center justify-center gap-1.5 w-full h-9 sm:h-10 px-1 sm:px-3.5 text-xs font-semibold border-b-2 whitespace-nowrap transition ${
    selected
      ? "bg-accent-soft text-accent-ink border-accent rounded-t-lg"
      : "border-transparent text-muted hover:text-ink"
  }`;
}

const WG_STORAGE_KEYS = ACCOUNT_SCOPED_STORAGE_KEYS;

function isFoodAndDrinkVenue(v: Venue): boolean {
  return (
    v.tier !== "hq" &&
    v.tier !== "precinct" &&
    v.business_status !== "CLOSED_PERMANENTLY" &&
    v.category !== "Beaches & Ocean Pools" &&
    v.category !== "Walks & Sights" &&
    v.cuisine !== "Beaches & Ocean Pools" &&
    v.cuisine !== "Walks & Sights"
  );
}

function isNarrowFilterActive(
  filters: FilterState,
  activeListVenueIds: string[] | null,
  mapScope: "all" | "saved" | "been" = "all"
): boolean {
  return Boolean(
    filters.search.trim() ||
      filters.creator !== "all" ||
      activeListVenueIds ||
      filters.cuisine !== "All" ||
      filters.craving !== "all" ||
      filters.occasion ||
      filters.whenWindow !== "anytime" ||
      filters.source !== "all" ||
      filters.dietary !== "all" ||
      filters.benchTier !== "all" ||
      filters.minBenchScore > 0 ||
      filters.maxPrice !== "all" ||
      filters.maxDistanceKm !== null ||
      filters.minRating > 0 ||
      filters.minSentiment > 0 ||
      filters.minRecs > 0 ||
      filters.hot30dOnly ||
      filters.dealsOnly ||
      filters.tablesTonightOnly ||
      !filters.openOnly ||
      filters.openNowOnly ||
      filters.savedOnly ||
      filters.triedOnly ||
      filters.diningOnly ||
      mapScope !== "all"
  );
}

function urlBase64ToUint8Array(base64String: string): ArrayBuffer {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray.buffer;
}

function arrayBufferToBase64Url(buf: ArrayBuffer | null): string {
  if (!buf) return "";
  const bytes = new Uint8Array(buf);
  let binary = "";
  for (let i = 0; i < bytes.byteLength; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return window
    .btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/g, "");
}

type StoredVenueMediaEntry = {
  youtube?: VenueYouTubeVideo[];
  tiktok?: VenueTikTokVideo[];
  reel?: VenueInstagramReel[];
};

const MAX_LOCAL_VENUE_MEDIA_VENUES = 100;
const MAX_LOCAL_VENUE_MEDIA_ITEMS = 20;

function mergeVenueMediaForDisplay(
  venue: Venue,
  cityKey: CitySlug,
  mediaOverrides: Record<string, StoredVenueMediaEntry>,
  localVenueMedia: Record<string, StoredVenueMediaEntry>,
  convexMediaByVenue: Map<string, StoredVenueMediaEntry>
): Venue {
  const compositeKey = `${cityKey}:${venue.id}`;
  const ov = mediaOverrides[compositeKey];
  const loc = localVenueMedia[compositeKey] || localVenueMedia[venue.id];
  const conv = convexMediaByVenue.get(venue.id);
  if (!ov && !loc && !conv) return venue;

  const extraTt = [
    ...(ov?.tiktok || []),
    ...(loc?.tiktok || []),
    ...(conv?.tiktok || [])
  ];
  const extraIg = [
    ...(ov?.reel || []),
    ...(loc?.reel || []),
    ...(conv?.reel || [])
  ];
  const extraYt = [
    ...(ov?.youtube || []),
    ...(loc?.youtube || []),
    ...(conv?.youtube || [])
  ];

  return {
    ...venue,
    youtube_videos:
      extraYt.length > 0
        ? [...venue.youtube_videos, ...extraYt].filter(
            (item, index, arr) =>
              arr.findIndex((x) => x.videoId === item.videoId) === index
          )
        : venue.youtube_videos,
    tiktok_videos:
      extraTt.length > 0
        ? [...extraTt, ...venue.tiktok_videos].filter(
            (item, index, arr) =>
              arr.findIndex((x) => x.videoId === item.videoId) === index
          )
        : venue.tiktok_videos,
    instagram_reels:
      extraIg.length > 0
        ? [...extraIg, ...venue.instagram_reels].filter(
            (item, index, arr) =>
              arr.findIndex((x) => x.shortcode === item.shortcode) === index
          )
        : venue.instagram_reels
  };
}

function safeReadStorageJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

interface ToastItem {
  id: number;
  message: string;
  undo?: () => void;
}

function generateLocalInviteHex(): string {
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    const bytes = new Uint8Array(12);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  }
  return `${Math.random().toString(16).slice(2)}${Date.now().toString(16)}`.padEnd(24, "0").slice(0, 24);
}

function customPlaceToVenue(
  place: ListCustomPlace,
  index: number,
  authorName: string,
  city: CitySlug = "sydney"
): Venue {
  const cityCfg = CITY_CONFIGS[city];
  const hasCoords =
    typeof place.lat === "number" &&
    typeof place.lng === "number" &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng);
  const lat = hasCoords ? place.lat! : cityCfg.center.lat;
  const lng = hasCoords ? place.lng! : cityCfg.center.lng;
  const distKm = hasCoords
    ? Number(haversineKm(cityCfg.center.lat, cityCfg.center.lng, lat, lng).toFixed(2))
    : 0;
  const walkMin = hasCoords ? Math.max(3, Math.round((distKm / 4.8) * 60)) : 0;
  const safeSourceUrl = isSafeHttpUrl(place.sourceUrl)
    ? place.sourceUrl
    : undefined;
  const resolvedNeighborhood = place.neighborhood || cityCfg.name;
  const resolvedAddress =
    place.address ||
    (place.neighborhood ? `${place.neighborhood}, ${cityCfg.defaultAddress}` : cityCfg.defaultAddress);
  const mapsQuery = `${place.name} ${resolvedAddress}`;
  const googleMapsUrl = hasCoords
    ? buildExactGoogleMapsUrl(lat, lng, place.name, undefined, resolvedAddress, resolvedNeighborhood, city)
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

  return {
    id: place.id,
    city,
    canonical_name: place.name,
    name: place.name,
    rank: 9000 + index,
    tier: "custom",
    citations: 1,
    recent_30d_mentions: 0,
    hot_30d: false,
    business_status: "OPERATIONAL",
    last_verified_label: hasCoords
      ? "Custom List Spot"
      : "List Spot (No Map Pin)",
    category: place.cuisine || "Custom Spot",
    cuisine: place.cuisine || "Modern Australian",
    neighborhood: resolvedNeighborhood,
    address: resolvedAddress,
    lat,
    lng,
    dist_km: distKm,
    walk_min: walkMin,
    transit_label: hasCoords
      ? `${walkMin}m walk from ${cityCfg.hubShort}`
      : "Imported custom list spot",
    tips: place.note || `Added to custom list by ${authorName}.`,
    pros: [`Added by ${authorName}`],
    dietary_tags: [],
    sources: [place.sourcePlatform || "custom"],
    handles: safeSourceUrl
      ? [
          {
            handle: `@${authorName.toLowerCase().replace(/[^a-z0-9]/g, "") || "list"}`,
            url: safeSourceUrl
          }
        ]
      : [],
    creators: [],
    photos: [],
    tiktok_videos: [],
    instagram_reels: [],
    youtube_videos: [],
    featured_reviews:
      place.note || safeSourceUrl
        ? [
            {
              source: "user",
              author: authorName,
              snippet: place.note || `Imported from ${place.sourcePlatform || "custom list"}.`,
              dateLabel: "Custom List",
              ...(safeSourceUrl ? { url: safeSourceUrl } : {})
            }
          ]
        : [],
    urls: {
      ...buildAllVenuePlatformUrls({
        name: place.name,
        neighborhood: resolvedNeighborhood,
        address: resolvedAddress,
        lat,
        lng,
        city
      }),
      google_maps_exact: googleMapsUrl,
      directions_from_here: buildDirectDirectionsUrl(
        lat,
        lng,
        undefined,
        undefined,
        place.name,
        resolvedAddress,
        resolvedNeighborhood,
        undefined,
        undefined,
        city
      ),
      directions_from_icc: buildDirectDirectionsUrl(
        lat,
        lng,
        cityCfg.center.lat,
        cityCfg.center.lng,
        place.name,
        resolvedAddress,
        resolvedNeighborhood,
        undefined,
        CITY_HUB_PLACE_QUERIES[city],
        city
      ),
      apple_maps: `https://maps.apple.com/?ll=${lat.toFixed(6)},${lng.toFixed(6)}&q=${encodeURIComponent(place.name)}`,
      tiktok_search: buildTikTokPlaceUrl(place.name, resolvedNeighborhood, city),
      instagram_direct: buildNativeInstagramUrl(place.name, undefined, city),
      google_reviews: googleMapsUrl
    }
  };
}
function resolveCityBookingDateIso(
  city: CitySlug,
  day: "tonight" | "tomorrow",
  now: Date
): string {
  let todayYmd: string;
  try {
    todayYmd = new Intl.DateTimeFormat("en-CA", {
      timeZone: CITY_CONFIGS[city].timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(now);
  } catch {
    todayYmd = now.toISOString().slice(0, 10);
  }
  return day === "tomorrow" ? advanceYmdOneDay(todayYmd) : todayYmd;
}

function formatConciseMapOpenLabel(label: string): string {
  const compactTime = (text: string) =>
    text.replace(/(\d{1,2}):(\d{2})\s*(AM|PM)/gi, (_, h, m, ap: string) => {
      return `${h}${m === "00" ? "" : `:${m}`}${ap.toLowerCase()}`;
    });

  const normalized = compactTime(label.trim());
  if (/^permanently closed$/i.test(normalized)) return "Permanently closed";
  if (/^open now\s*·\s*until\s+/i.test(normalized)) {
    return normalized.replace(/^open now\s*·\s*until\s+/i, "Open · til ");
  }
  if (/^open\s+until\s+/i.test(normalized)) {
    return normalized.replace(/^open\s+until\s+/i, "Open · til ");
  }
  if (/^closed\s*·\s*opens\s+/i.test(normalized)) {
    return normalized.replace(/^closed\s*·\s*opens\s+/i, "Opens ");
  }
  if (/^opens\s+at\s+/i.test(normalized)) {
    return normalized.replace(/^opens\s+at\s+/i, "Opens ");
  }
  if (/^closed\s*·\s*closed today$/i.test(normalized)) {
    return "Closed today";
  }
  return normalized;
}

export function SydneyTableApp({
  datasetsByCity,
  initialCity = "sydney",
  initialNowMs,
  initialSnapshotsByCity,
  initialMatches,
  lastSyncedLabel,
  convex
}: ShellProps & {
  convex?: ConvexRuntimeBridge;
}) {
  const [activeCity, setActiveCity] = useState<CitySlug>(initialCity);
  const cfg = CITY_CONFIGS[activeCity];
  const cityBundle = datasetsByCity[activeCity];
  const activeSyncedLabel = cityBundle.lastSyncedLabel || lastSyncedLabel;

  const [nowMs, setNowMs] = useState<number>(() => initialNowMs ?? Date.now());
  const nowDate = useMemo(() => new Date(nowMs), [nowMs]);
  useEffect(() => {
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const [isDesktopLg, setIsDesktopLg] = useState(false);
  const [isMobileBottomSheet, setIsMobileBottomSheet] = useState(false);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mql = window.matchMedia("(min-width: 1024px)");
    const sync = () => setIsDesktopLg(mql.matches);
    sync();
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", sync);
      return () => mql.removeEventListener("change", sync);
    }
    mql.addListener(sync);
    return () => mql.removeListener(sync);
  }, []);
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mql = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobileBottomSheet(mql.matches);
    sync();
    if (typeof mql.addEventListener === "function") {
      mql.addEventListener("change", sync);
      return () => mql.removeEventListener("change", sync);
    }
    mql.addListener(sync);
    return () => mql.removeListener(sync);
  }, []);

  const [tab, setTab] = useState<TabId>("timeline");
  const [exploreSort, setExploreSort] = useState<"bench" | "rating" | "near">(
    "bench"
  );
  const [mapSideSort, setMapSideSort] = useState<"bench" | "rating" | "nearest">(
    "bench"
  );
  const [mapSidebarLimit, setMapSidebarLimit] = useState(30);
  const [mobileMapListOpen, setMobileMapListOpen] = useState(false);
  const [mobileMapListSheetEl, setMobileMapListSheetEl] =
    useState<HTMLDivElement | null>(null);
  const mobileMapListSheetRef = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    mobileMapListSheetRef.current = mobileMapListSheetEl;
  }, [mobileMapListSheetEl]);
  const mobileMapListScrollRef = useRef<HTMLDivElement | null>(null);
  const [mobileMapListHandleEl, setMobileMapListHandleEl] =
    useState<HTMLDivElement | null>(null);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const mobileToolsRef = useRef<HTMLDivElement | null>(null);
  const mobileToolsToggleRef = useRef<HTMLButtonElement | null>(null);
  const exploreAsideRef = useRef<HTMLElement | null>(null);
  const [exploreAsideHasMoreScroll, setExploreAsideHasMoreScroll] =
    useState(false);
  const mapSideScrollRef = useRef<HTMLDivElement | null>(null);
  const [mapSideHasMoreScroll, setMapSideHasMoreScroll] = useState(false);
  const [portalReady, setPortalReady] = useState(false);

  const syncExploreAsideScrollFade = useCallback(() => {
    const el = exploreAsideRef.current;
    setExploreAsideHasMoreScroll(
      Boolean(el && el.scrollHeight - el.scrollTop - el.clientHeight > 8)
    );
  }, []);

  const syncMapSideScrollFade = useCallback(() => {
    const el = mapSideScrollRef.current;
    setMapSideHasMoreScroll(
      Boolean(el && el.scrollHeight - el.scrollTop - el.clientHeight > 8)
    );
  }, []);

  useEffect(() => {
    setPortalReady(true);
  }, []);

  useBottomSheetDrag({
    enabled: mobileMapListOpen && isMobileBottomSheet,
    sheetRef: mobileMapListSheetRef,
    sheetEl: mobileMapListSheetEl,
    scrollRef: mobileMapListScrollRef,
    dragEls: [mobileMapListHandleEl],
    onDismiss: () => setMobileMapListOpen(false)
  });

  useEffect(() => {
    if (!mobileToolsOpen) return;
    const rafId = requestAnimationFrame(() => {
      const firstControl = mobileToolsRef.current?.querySelector<HTMLElement>(
        "button, a, [tabindex]:not([tabindex='-1'])"
      );
      firstControl?.focus({ preventScroll: true });
    });
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !hasOpenModal()) {
        setMobileToolsOpen(false);
        mobileToolsToggleRef.current?.focus();
      }
    };
    const handlePointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (
        mobileToolsToggleRef.current &&
        mobileToolsToggleRef.current.contains(target)
      ) {
        return;
      }
      if (mobileToolsRef.current && !mobileToolsRef.current.contains(target)) {
        setMobileToolsOpen(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("pointerdown", handlePointerDown);
    };
  }, [mobileToolsOpen]);
  const [socialSub, setSocialSub] = useState<SocialSubId>("meetups");
  const [listsSubView, setListsSubView] = useState<"lists" | "graph">("lists");
  const [exploreView, setExploreView] = useState<ExploreViewId>("time");
  const [expandedBuckets, setExpandedBuckets] = useState<Record<string, boolean>>({});
  const [azLetter, setAzLetter] = useState<string>("All");
  const [azLimit, setAzLimit] = useState(3);
  const [explorePages, setExplorePages] = useState(1);
  const [exploreReady, setExploreReady] = useState(false);
  const nextExploreCard = useRef<{ tail: HTMLElement; index: number } | null>(null);
  useEffect(() => { setExploreReady(true); }, []);
  useEffect(() => {
    const pending = nextExploreCard.current;
    nextExploreCard.current = null;
    if (pending && explorePages > 1) {
      pending.tail.querySelectorAll<HTMLButtonElement>("[data-venue-open]")[pending.index]?.focus();
    }
  }, [explorePages]);

  const [mediaOverrides, setMediaOverrides] = useState<
    Record<string, StoredVenueMediaEntry>
  >({});
  const [localVenueMedia, setLocalVenueMedia] = useState<
    Record<string, StoredVenueMediaEntry>
  >({});
  const [submitSpotOpen, setSubmitSpotOpen] = useState(false);
  const [submitSpotPrefill, setSubmitSpotPrefill] =
    useState<SubmitSpotPrefill | null>(null);
  const [incomingShare, setIncomingShare] = useState<ShareIntentPayload | null>(
    null
  );
  const [localOfferSub, setLocalOfferSub] =
    useState<OfferSubscriptionPrefs | null>(null);
  const [localOwnerClaims, setLocalOwnerClaims] = useState<OwnerClaimSummary[]>(
    []
  );
  const [localOwnerOffers, setLocalOwnerOffers] = useState<VenueOwnerOffer[]>(
    []
  );
  const [offerNotifiedMap, setOfferNotifiedMap] = useState<
    Record<string, number>
  >({});
  const offerNotifiedMapRef = useRef(offerNotifiedMap);
  useEffect(() => {
    offerNotifiedMapRef.current = offerNotifiedMap;
  }, [offerNotifiedMap]);
  const [localOfferLoyalty, setLocalOfferLoyalty] = useState<
    Record<string, OfferLoyaltyProgress>
  >({});
  const [dismissedNearbyOfferId, setDismissedNearbyOfferId] = useState<
    string | null
  >(null);
  const [highlightedOfferId, setHighlightedOfferId] = useState<string | null>(
    null
  );
  const [claimTargetVenueId, setClaimTargetVenueId] = useState<string | null>(
    null
  );

  const activeCityOffers = useMemo<VenueOwnerOffer[]>(() => {
    const now = nowMs;
    if (convex?.isLive) {
      return (convex.liveOffersByCity?.[activeCity] ?? []).filter(
        (o) => o.active && (!o.expiresAt || o.expiresAt > now)
      );
    }
    return localOwnerOffers.filter(
      (o) =>
        o.city === activeCity &&
        o.active &&
        (!o.expiresAt || o.expiresAt > now)
    );
  }, [convex?.isLive, convex?.liveOffersByCity, activeCity, localOwnerOffers, nowMs]);

  const activeOwnerUpdates = useMemo<Record<string, OwnerVenueUpdate>>(() => {
    if (convex?.isLive) {
      return convex.liveOwnerUpdatesByCity?.[activeCity] ?? {};
    }
    const map: Record<string, OwnerVenueUpdate> = {};
    for (const c of localOwnerClaims) {
      if (c.city !== activeCity || c.status !== "verified") continue;
      if (
        c.venueNotes ||
        c.hoursOverride ||
        c.bookingUrlOverride ||
        c.instagramOverride
      ) {
        map[c.venueId] = {
          venueId: c.venueId,
          contactName: c.contactName,
          venueNotes: c.venueNotes,
          hoursOverride: c.hoursOverride,
          bookingUrlOverride: c.bookingUrlOverride,
          instagramOverride: c.instagramOverride,
          verifiedAt: c.verifiedAt
        };
      }
    }
    return map;
  }, [convex?.isLive, convex?.liveOwnerUpdatesByCity, activeCity, localOwnerClaims]);

  const allMultiCityVenues = useMemo<Venue[]>(() => [
      ...datasetsByCity.sydney.venues,
      ...datasetsByCity.melbourne.venues
    ],
    [datasetsByCity]
  );

  const venues = useMemo<Venue[]>(() => {
    const convexMediaByVenue = new Map<string, StoredVenueMediaEntry>();
    for (const rec of convex?.liveVenueMedia ?? []) {
      if (!isSafeHttpUrl(rec.url) || !isSafeEmbedUrl(rec.embedUrl)) continue;
      const cur = convexMediaByVenue.get(rec.venueId) || {};
      if (rec.mediaType === "tiktok_video") {
        cur.tiktok = [
          ...(cur.tiktok || []),
          {
            videoId: rec.externalId,
            url: rec.url,
            embedUrl: rec.embedUrl,
            author: rec.author,
            caption: rec.caption,
            thumbnailUrl: rec.thumbnailUrl
          }
        ];
      } else if (
        rec.mediaType === "instagram_reel" ||
        rec.mediaType === "instagram_post"
      ) {
        cur.reel = [
          ...(cur.reel || []),
          {
            shortcode: rec.externalId,
            url: rec.url,
            embedUrl: rec.embedUrl,
            author: rec.author,
            caption: rec.caption,
            kind: rec.mediaType === "instagram_post" ? "post" : "reel"
          }
        ];
      } else if (rec.mediaType === "youtube_video") {
        cur.youtube = [
          ...(cur.youtube || []),
          {
            videoId: rec.externalId,
            url: rec.url,
            embedUrl: rec.embedUrl,
            author: rec.author,
            title: rec.caption,
            thumbnailUrl:
              rec.thumbnailUrl ||
              `https://i.ytimg.com/vi/${rec.externalId}/hqdefault.jpg`
          }
        ];
      }
      convexMediaByVenue.set(rec.venueId, cur);
    }

    const seeded = cityBundle.venues.map((v) =>
      mergeVenueMediaForDisplay(
        v,
        activeCity,
        mediaOverrides,
        localVenueMedia,
        convexMediaByVenue
      )
    );

    const liveStatuses = convex?.liveVenueStatuses ?? [];
    const liveInteg = convex?.liveVenueIntegrations;

    const statusById = new Map(liveStatuses.map((s) => [s.venueId, s]));
    const integByVenue = new Map<string, Venue["integrations"]>();
    if (liveInteg?.integrations) {
      for (const row of liveInteg.integrations) {
        const cur = { ...(integByVenue.get(row.venueId) || {}) };
        if (row.provider === "osm") {
          let parsedMeta: Record<string, unknown> = {};
          if (row.metadataJson) {
            try {
              const rawMeta: unknown = JSON.parse(row.metadataJson);
              if (
                rawMeta &&
                typeof rawMeta === "object" &&
                !Array.isArray(rawMeta)
              ) {
                parsedMeta = rawMeta as Record<string, unknown>;
              }
            } catch {
              parsedMeta = {};
            }
          }
          cur.osm = {
            osmId: row.externalId,
            osmUrl: row.url,
            openingHours:
              typeof parsedMeta.openingHours === "string"
                ? parsedMeta.openingHours
                : undefined,
            website:
              typeof parsedMeta.website === "string" ? parsedMeta.website : undefined,
            phone: typeof parsedMeta.phone === "string" ? parsedMeta.phone : undefined,
            wheelchair:
              typeof parsedMeta.wheelchair === "string"
                ? parsedMeta.wheelchair
                : undefined,
            outdoorSeating:
              typeof parsedMeta.outdoorSeating === "string"
                ? parsedMeta.outdoorSeating
                : undefined,
            takeaway:
              typeof parsedMeta.takeaway === "string"
                ? parsedMeta.takeaway
                : undefined,
            delivery:
              typeof parsedMeta.delivery === "string"
                ? parsedMeta.delivery
                : undefined,
            wifi: typeof parsedMeta.wifi === "string" ? parsedMeta.wifi : undefined
          };
        } else {
          cur[row.provider] = {
            provider: row.provider,
            rating: row.rating,
            maxRating: row.maxRating,
            reviewCount: row.reviewCount,
            price: row.price,
            url: row.url,
            status: "cached",
            statusNote: row.statusNote,
            isClosed: row.isClosed
          };
        }
        integByVenue.set(row.venueId, cur);
      }
    }

    const reviewsByVenue = new Map<string, Venue["featured_reviews"]>();
    if (liveInteg?.reviews) {
      for (const r of liveInteg.reviews) {
        const arr = reviewsByVenue.get(r.venueId) || [];
        arr.push({
          source: r.source,
          author: r.author,
          rating: r.rating,
          snippet: r.snippet,
          dateLabel: r.publishedAt ? r.publishedAt.slice(0, 10) : "Synced",
          url: r.sourceUrl
        });
        reviewsByVenue.set(r.venueId, arr);
      }
    }

    const offersByVenue = new Map<string, VenueOwnerOffer[]>();
    for (const offer of activeCityOffers) {
      const list = offersByVenue.get(offer.venueId) || [];
      list.push(offer);
      offersByVenue.set(offer.venueId, list);
    }

    const mergedBase = seeded.map((v) => {
      const liveSt = statusById.get(v.id);
      const liveIn = integByVenue.get(v.id);
      const extraRevs = reviewsByVenue.get(v.id);
      const vOffers = offersByVenue.get(v.id);
      const vOwnerUpd = activeOwnerUpdates[v.id];
      if (!liveSt && !liveIn && !extraRevs && !vOffers && !vOwnerUpd) return v;

      const mergedReviews = extraRevs
        ? [
            ...v.featured_reviews,
            ...extraRevs.filter(
              (er) =>
                !v.featured_reviews.some(
                  (fr) =>
                    fr.source === er.source &&
                    fr.author.toLowerCase() === er.author.toLowerCase() &&
                    fr.snippet.slice(0, 40).toLowerCase() ===
                      er.snippet.slice(0, 40).toLowerCase()
                )
            )
          ]
        : v.featured_reviews;

      const safeOwnerBooking =
        vOwnerUpd?.bookingUrlOverride &&
        isSafeHttpUrl(vOwnerUpd.bookingUrlOverride)
          ? vOwnerUpd.bookingUrlOverride
          : undefined;

      return {
        ...v,
        business_status: liveSt?.businessStatus || v.business_status,
        google_rating: liveSt?.googleRating ?? v.google_rating,
        google_reviews: liveSt?.googleReviews ?? v.google_reviews,
        sentiment_score: liveSt?.sentimentScore ?? v.sentiment_score,
        hours_summary:
          vOwnerUpd?.hoursOverride || liveSt?.hoursSummary || v.hours_summary,
        booking_url: safeOwnerBooking || v.booking_url,
        instagram_handle: vOwnerUpd?.instagramOverride || v.instagram_handle,
        integrations: liveIn ? { ...v.integrations, ...liveIn } : v.integrations,
        featured_reviews: mergedReviews,
        ...(vOffers && vOffers.length > 0 ? { ownerOffers: vOffers } : {}),
        ...(vOwnerUpd ? { ownerUpdate: vOwnerUpd } : {})
      };
    });

    const community = convex?.liveCommunityVenuesByCity?.[activeCity] ?? [];
    if (community.length === 0) return mergedBase;
    const existingIds = new Set(mergedBase.map((v) => v.id));
    const extras: Venue[] = community
      .filter((c) => !existingIds.has(c.id))
      .map((c, i) => {
        const distKm = Number(
          haversineKm(cfg.center.lat, cfg.center.lng, c.lat, c.lng).toFixed(2)
        );
        const walkMin = Math.max(3, Math.round((distKm / 4.8) * 60));
        const cOffers = offersByVenue.get(c.id);
        const cOwnerUpd = activeOwnerUpdates[c.id];
        const safeOwnerBooking =
          cOwnerUpd?.bookingUrlOverride &&
          isSafeHttpUrl(cOwnerUpd.bookingUrlOverride)
            ? cOwnerUpd.bookingUrlOverride
            : undefined;
        return {
          id: c.id,
          city: activeCity,
          canonical_name: c.name,
          name: c.name,
          rank: mergedBase.length + i + 1,
          tier: "community",
          citations: 1,
          recent_30d_mentions: 1,
          hot_30d: false,
          business_status: "OPERATIONAL",
          last_verified_label: "Community Added",
          category: c.cuisine,
          cuisine: c.cuisine,
          neighborhood: c.neighborhood,
          address: c.address,
          lat: c.lat,
          lng: c.lng,
          dist_km: distKm,
          walk_min: walkMin,
          transit_label: `${walkMin}m walk from ${cfg.hubShort}`,
          tips: c.tips,
          price: c.price,
          pros: [`Added by ${c.submittedByName}`],
          dietary_tags: [],
          hours_summary: cOwnerUpd?.hoursOverride,
          booking_url: safeOwnerBooking,
          instagram_handle: cOwnerUpd?.instagramOverride || c.instagramHandle,
          ...(cOffers && cOffers.length > 0 ? { ownerOffers: cOffers } : {}),
          ...(cOwnerUpd ? { ownerUpdate: cOwnerUpd } : {}),
          sources: ["community"],
          handles: [
            {
              handle: `@${c.submittedByName.toLowerCase().replace(/[^a-z0-9]/g, "") || "community"}`,
              url: c.sourceUrl || "https://wheresgood.food"
            }
          ],
          creators: [],
          photos: [],
          tiktok_videos: [],
          instagram_reels: [],
          youtube_videos: [],
          featured_reviews: [
            {
              source: "x",
              author: c.submittedByName,
              snippet: c.tips,
              dateLabel: "Just added",
              url: c.sourceUrl
            }
          ],
          urls: {
            ...buildAllVenuePlatformUrls({
              name: c.name,
              neighborhood: c.neighborhood,
              address: c.address,
              lat: c.lat,
              lng: c.lng,
              city: activeCity
            }),
            google_maps_exact: buildExactGoogleMapsUrl(
              c.lat,
              c.lng,
              c.name,
              undefined,
              c.address,
              c.neighborhood,
              activeCity
            ),
            directions_from_here: buildDirectDirectionsUrl(
              c.lat,
              c.lng,
              undefined,
              undefined,
              c.name,
              c.address,
              c.neighborhood,
              undefined,
              undefined,
              activeCity
            ),
            directions_from_icc: buildDirectDirectionsUrl(
              c.lat,
              c.lng,
              cfg.center.lat,
              cfg.center.lng,
              c.name,
              c.address,
              c.neighborhood,
              undefined,
              CITY_HUB_PLACE_QUERIES[activeCity],
              activeCity
            ),
            apple_maps: `https://maps.apple.com/?ll=${c.lat.toFixed(6)},${c.lng.toFixed(6)}&q=${encodeURIComponent(c.name)}`,
            tiktok_search: buildTikTokPlaceUrl(c.name, c.neighborhood, activeCity),
            instagram_direct: buildNativeInstagramUrl(
              c.name,
              c.instagramHandle,
              activeCity
            ),
            google_reviews: buildExactGoogleMapsUrl(
              c.lat,
              c.lng,
              c.name,
              undefined,
              c.address,
              c.neighborhood,
              activeCity
            )
          }
        };
      });
    return [...mergedBase, ...extras];
  }, [
    activeCity,
    cfg,
    cityBundle.venues,
    convex?.liveCommunityVenuesByCity,
    convex?.liveVenueStatuses,
    convex?.liveVenueIntegrations,
    convex?.liveVenueMedia,
    localVenueMedia,
    mediaOverrides,
    activeCityOffers,
    activeOwnerUpdates
  ]);
  const [sessionResetKey, setSessionResetKey] = useState(0);
  const sessionEpochRef = useRef(0);
  const triedInFlightRef = useRef<Set<string>>(new Set());
  const upvoteInFlightRef = useRef<Set<string>>(new Set());
  const reviewAlertsInFlightRef = useRef(false);
  const pushAlertsInFlightRef = useRef(false);
  const sharedMealConfirmInFlightRef = useRef(false);
  const [localMeetups, setLocalMeetups] = useState<MeetupItem[]>([]);
  const [localSnapshots, setLocalSnapshots] = useState<SnapshotItem[]>([]);
  const [localMatches, setLocalMatches] =
    useState<TableMatchProfile[]>(initialMatches);
  const [localMatchStates, setLocalMatchStates] = useState<
    Record<string, TableMatchState>
  >({});
  const [localTried, setLocalTried] = useState<Record<string, TriedEntry>>({});
  const localTriedRef = useRef(localTried);
  useEffect(() => {
    localTriedRef.current = localTried;
  }, [localTried]);
  const [localIntents, setLocalIntents] = useState<VenueIntentItem[]>([]);
  const localIntentsRef = useRef(localIntents);
  useEffect(() => {
    localIntentsRef.current = localIntents;
  }, [localIntents]);
  const [localLists, setLocalLists] = useState<UserListItem[]>([]);
  const [localUpvotedIds, setLocalUpvotedIds] = useState<Set<string>>(
    new Set()
  );
  const [localListExportStats, setLocalListExportStats] = useState<
    Record<string, ListExportStat>
  >({});
  const localListExportStatsRef = useRef(localListExportStats);
  useEffect(() => {
    localListExportStatsRef.current = localListExportStats;
  }, [localListExportStats]);
  const [localExportHistory, setLocalExportHistory] = useState<
    ListExportLogEntry[]
  >([]);
  const localExportHistoryRef = useRef(localExportHistory);
  useEffect(() => {
    localExportHistoryRef.current = localExportHistory;
  }, [localExportHistory]);
  const sessionExportKeyRef = useRef<string | null>(null);
  const [radarActive, setRadarActive] = useState(false);
  const [radarStatus, setRadarStatus] = useState<string | null>(null);
  const [radarCoords, setRadarCoords] = useState<{
    lat: number;
    lng: number;
    accuracy: number | null;
  } | null>(null);
  const [dismissedRadarVenueId, setDismissedRadarVenueId] = useState<
    string | null
  >(null);
  const radarWatchIdRef = useRef<number | null>(null);
  const [visitPromptStore, setVisitPromptStore] = useState<VisitPromptStore>(
    EMPTY_VISIT_PROMPT_STORE
  );
  const visitPromptStoreRef = useRef(visitPromptStore);
  useEffect(() => {
    visitPromptStoreRef.current = visitPromptStore;
  }, [visitPromptStore]);
  const [reviewAlertsEnabled, setReviewAlertsEnabled] = useState(false);
  const [notifPermission, setNotifPermission] = useState<
    NotificationPermission | "unsupported"
  >("default");
  const [focusReviewOnOpen, setFocusReviewOnOpen] = useState(false);
  const [promptPresetRating, setPromptPresetRating] = useState<number | null>(
    null
  );
  const [forYouCrewKey, setForYouCrewKey] = useState<string | null>(null);
  const [forYouNewOnly, setForYouNewOnly] = useState(false);
  const [forYouOpenNow, setForYouOpenNow] = useState(false);
  const [dislikedIds, setDislikedIds] = useState<Set<string>>(new Set());
  const [tasteDietaryLocks, setTasteDietaryLocks] = useState<string[]>([]);
  const [tasteCuisine, setTasteCuisine] = useState("");
  const [planningDismissed, setPlanningDismissed] = useState(false);
  const [tasteMaxPrice, setTasteMaxPrice] = useState<PriceTierLock | null>(
    null
  );
  const [localWaitReports, setLocalWaitReports] = useState<
    Array<{ venueId: string; waitTier: WaitTier; createdAt: number }>
  >([]);
  const [pendingSharedMeal, setPendingSharedMeal] = useState<{
    venueId: string;
    host: string;
    dishes: string[];
    waitTier?: WaitTier;
  } | null>(null);
  const [promptTick, setPromptTick] = useState<number>(
    () => initialNowMs ?? Date.now()
  );
  const [calendarEvents, setCalendarEvents] = useState<CalendarBusyEvent[]>([]);
  const [referralOverrides, setReferralOverrides] = useState<{
    ft: string;
    ec: string;
  }>({ ft: "", ec: "" });
  const [verifications, setVerifications] = useState<
    Record<string, { status: "ok" | "flag"; at: string }>
  >({});
  const [uxPulse, setUxPulse] = useState<{ rating: number; note: string }>({
    rating: 0,
    note: ""
  });
  const [uxPulseSavedLabel, setUxPulseSavedLabel] = useState("");
  const [uxPulsePrUrl, setUxPulsePrUrl] = useState<string | null>(null);
  const [uxPulseSending, setUxPulseSending] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);
  const [feedbackPrefill, setFeedbackPrefill] =
    useState<FeedbackPrefill | null>(null);
  const [inAppBrowserKind, setInAppBrowserKind] =
    useState<InAppBrowserKind>("none");
  const [inAppBannerDismissed, setInAppBannerDismissed] = useState(false);
  const [showMicroPulse, setShowMicroPulse] = useState(false);

  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [selectedCustomVenue, setSelectedCustomVenue] = useState<Venue | null>(
    null
  );
  const [savedBookings, setSavedBookings] = useState<SavedBookingItem[]>([]);
  const [tablesTonightGuests, setTablesTonightGuests] = useState<2 | 4 | 6>(2);
  const [tablesTonightDay, setTablesTonightDay] = useState<
    "tonight" | "tomorrow"
  >("tonight");
  const [tonightAvailabilityByCity, setTonightAvailabilityByCity] = useState<
    Record<
      string,
      {
        availableIds: Set<string>;
        slotsByVenueId: Record<string, BookingTimeSlot[]>;
        availableCount: number;
        date: string;
        fetchedAtMs: number;
      }
    >
  >({});
  const activeTonightKey = `${activeCity}|${tablesTonightDay}|${tablesTonightGuests}`;
  const activeTonightAvail = tonightAvailabilityByCity[activeTonightKey];
  const tonightSlotDayLabel =
    tablesTonightDay === "tomorrow" ? "Tomorrow" : "Tonight";
  const [tonightLoading, setTonightLoading] = useState(false);
  const tonightReqSeqRef = useRef(0);
  const [bookingTarget, setBookingTarget] = useState<{
    venue: Venue;
    dateTimeLocal?: string;
    guests?: number;
  } | null>(null);
  const [hostTargetVenue, setHostTargetVenue] = useState<Venue | null>(null);
  const [hostTablePreset, setHostTablePreset] =
    useState<HostTablePreset | null>(null);
  const [highlightedMeetupId, setHighlightedMeetupId] = useState<string | null>(
    null
  );
  const [activeListVenueIds, setActiveListVenueIds] = useState<string[] | null>(
    null
  );
  // Only the parsed array itself represents an incoming link. Local lists can have identical IDs.
  const [incomingShortlist, setIncomingShortlist] = useState<string[] | null>(null);
  const [activeShortlistTitle, setActiveShortlistTitle] = useState<string | null>(
    null
  );
  const [activeListCustomPlaces, setActiveListCustomPlaces] = useState<
    ListCustomPlace[]
  >([]);
  const [activeListAuthorName, setActiveListAuthorName] =
    useState<string>("Sydney Diner");
  const [sharedListId, setSharedListId] = useState<string | null>(null);
  const [autoWatchSharedList, setAutoWatchSharedList] = useState(false);
  const [pendingJoinInvite, setPendingJoinInvite] = useState<{
    listId: string;
    inviteCode: string;
  } | null>(null);
  const [collabModalListId, setCollabModalListId] = useState<string | null>(null);
  const [externalEditList, setExternalEditList] = useState<UserListItem | null>(
    null
  );
  const { resolvedTheme } = useTheme();
  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [cityModalPrefill, setCityModalPrefill] = useState<{
    areaLabel?: string;
    citySlug?: string;
  } | null>(null);
  const [shareNearMsg, setShareNearMsg] = useState<string | null>(null);
  const shareNearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    return () => {
      if (shareNearTimerRef.current) {
        clearTimeout(shareNearTimerRef.current);
        shareNearTimerRef.current = null;
      }
    };
  }, []);
  const [localCityVotes, setLocalCityVotes] = useState<CityVoteSummary>({
    counts: {},
    nominations: {}
  });
  const [wheelOpen, setWheelOpen] = useState(false);
  const [wheelInitialMode, setWheelInitialMode] =
    useState<SpinWheelMode>("nearby");
  const [wheelInitialRadiusKm, setWheelInitialRadiusKm] = useState<
    number | null
  >(5);
  const [wheelSharedEntries, setWheelSharedEntries] = useState<Array<{
    label: string;
    addedBy?: string;
    venueId?: string;
  }> | null>(null);
  const [liveAreaLabel, setLiveAreaLabel] = useState<string | null>(null);
  const [locationCoverage, setLocationCoverage] =
    useState<LocationCoverage | null>(null);
  const [locationFocusSeq, setLocationFocusSeq] = useState(0);
  const [searchArea, setSearchArea] = useState<{lat:number;lng:number;label:string} | null>(null);
  const [locating, setLocating] = useState(false);

  const [localSavedIds, setLocalSavedIds] = useState<Set<string>>(new Set());
  const [localSavesRead, setLocalSavesRead] = useState(false);
  const [localRsvpState, setLocalRsvpState] = useState<
    Record<string, "going" | "interested">
  >({});
  const [localUser, setLocalUser] = useState<UserProfile | null>(null);
  const [localSocials, setLocalSocials] = useState<SocialLinks>({});
  const [authOpen, setAuthOpen] = useState(false);
  const [authPromptMessage, setAuthPromptMessage] = useState<string | null>(
    null
  );
  const [pendingRsvp, setPendingRsvp] = useState<PendingRsvpIntent | null>(
    null
  );
  const committingPendingRsvpRef = useRef<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [cmdIndex, setCmdIndex] = useState(0);

  const [finderQuery, setFinderQuery] = useState<FoodFinderQuery>(
    DEFAULT_FOOD_FINDER_QUERY
  );
  const [roulettePickId, setRoulettePickId] = useState<string | null>(null);
  const [spinning, setSpinning] = useState(false);
  const spinTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(0);
  const navWrapRef = useRef<HTMLDivElement | null>(null);
  const navBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const exploreTabRefs = useRef<Record<ExploreViewId, HTMLButtonElement | null>>({
    for_you: null,
    time: null,
    az: null
  });
  const socialTabRefs = useRef<Record<SocialSubId, HTMLButtonElement | null>>({
    meetups: null,
    match: null,
    curators: null,
    snapshots: null
  });
  const [indicatorStyle, setIndicatorStyle] = useState<{
    left: number;
    width: number;
  }>({ left: 4, width: 88 });

  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const [filters, setFilters] = useState<FilterState>(DEFAULT_FILTERS);
  // For You excludes places already tried. Preserve an explicit history filter.
  useEffect(() => {
    if (filters.triedOnly && exploreView === "for_you") setExploreView("time");
  }, [filters.triedOnly, exploreView]);
  useEffect(() => { setAzLimit(3); }, [activeCity, azLetter, exploreView, filters]);
  useEffect(() => {
    setExplorePages(1);
    setExpandedBuckets({});
  }, [activeCity, activeListVenueIds, exploreSort, exploreView, filters]);
  const swRegisteredRef = useRef(false);
  const locateReqSeqRef = useRef(0);
  const shareNearSeqRef = useRef(0);
  const reverseGeocodeSeqRef = useRef(0);
  const reverseGeoAbortRef = useRef<AbortController | null>(null);
  const geocodeAbortRef = useRef<AbortController | null>(null);
  const geocodeSeqRef = useRef(0);
  const [geocodingPlace, setGeocodingPlace] = useState(false);
  const mountedRef = useRef(true);
  const uxPulseAbortRef = useRef<AbortController | null>(null);
  const cmdScrollRafRef = useRef<number | null>(null);
  const savingShortlistRef = useRef(false);
  const saveInFlightRef = useRef<Set<string>>(new Set());
  const rsvpInFlightRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      uxPulseAbortRef.current?.abort();
      geocodeAbortRef.current?.abort();
      reverseGeoAbortRef.current?.abort();
      if (cmdScrollRafRef.current !== null) {
        cancelAnimationFrame(cmdScrollRafRef.current);
        cmdScrollRafRef.current = null;
      }
    };
  }, []);

  const mapScope: "all" | "saved" | "been" = filters.savedOnly
    ? "saved"
    : filters.triedOnly
      ? "been"
      : "all";
  const [sharedMapStyle, setSharedMapStyle] = useState<MapStyleId>(() =>
    resolvedTheme === "dark" ? "dark" : "positron"
  );
  const lastMapThemeRef = useRef(resolvedTheme);
  useEffect(() => {
    if (lastMapThemeRef.current === resolvedTheme) return;
    lastMapThemeRef.current = resolvedTheme;
    setSharedMapStyle(resolvedTheme === "dark" ? "dark" : "positron");
  }, [resolvedTheme]);
  const [sharedMapViewport, setSharedMapViewport] = useState<MapViewport | null>(
    null
  );
  const [mapBoundsFilter, setMapBoundsFilter] = useState<MapBounds | null>(null);

  useEffect(() => {
    setMapSidebarLimit(30);
  }, [activeCity, mapScope, mapSideSort]);

  const toastTimersRef = useRef<
    Map<
      number,
      {
        timer: ReturnType<typeof setTimeout> | null;
        remainingMs: number;
        startedAt: number;
      }
    >
  >(new Map());

  const dismissToast = useCallback((id: number) => {
    const entry = toastTimersRef.current.get(id);
    if (entry?.timer) clearTimeout(entry.timer);
    toastTimersRef.current.delete(id);
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const startToastTimer = useCallback(
    (id: number, delayMs: number) => {
      const existing = toastTimersRef.current.get(id);
      if (existing?.timer) clearTimeout(existing.timer);
      const timer = setTimeout(() => dismissToast(id), delayMs);
      toastTimersRef.current.set(id, {
        timer,
        remainingMs: delayMs,
        startedAt: Date.now()
      });
    },
    [dismissToast]
  );

  const pauseAllToasts = useCallback(() => {
    const now = Date.now();
    toastTimersRef.current.forEach((entry, id) => {
      if (!entry.timer) return;
      clearTimeout(entry.timer);
      const elapsed = now - entry.startedAt;
      toastTimersRef.current.set(id, {
        timer: null,
        remainingMs: Math.max(400, entry.remainingMs - elapsed),
        startedAt: now
      });
    });
  }, []);

  const resumeAllToasts = useCallback(() => {
    toastTimersRef.current.forEach((entry, id) => {
      if (entry.timer) return;
      startToastTimer(id, entry.remainingMs);
    });
  }, [startToastTimer]);

  useEffect(() => {
    const timers = toastTimersRef.current;
    return () => {
      timers.forEach((entry) => {
        if (entry.timer) clearTimeout(entry.timer);
      });
      timers.clear();
    };
  }, []);

  const pushToast = useCallback(
    (message: string, undo?: () => void) => {
      const id = ++toastSeq.current;
      const durationMs = undo ? 6500 : 3200;
      setToasts((prev) => [...prev.slice(-2), { id, message, undo }]);
      startToastTimer(id, durationMs);
    },
    [startToastTimer]
  );

  const activeCityRef = useRef<CitySlug>(activeCity);
  useEffect(() => {
    activeCityRef.current = activeCity;
    return () => {
      geocodeAbortRef.current?.abort();
      geocodeSeqRef.current += 1;
      setGeocodingPlace(false);
    };
  }, [activeCity]);

  const sessionStatsRef = useRef<{
    visitId: string;
    cohortDay: string;
    visitDay: string;
    daysSinceFirst: number;
    visitNumber: number;
    returnGapBucket: ReturnGapBucket;
    entryReferrer: string;
    inAppBrowser: InAppBrowserKind;
    viewport: "mobile" | "desktop";
    visibleStartMs: number | null;
    accumulatedVisibleMs: number;
    maxScrollPct: number;
    firstActionSec: number | undefined;
    actionsCount: number;
    tabsVisited: Set<string>;
    venuesOpenedCount: number;
    zeroResultHits: number;
    hasOutbound: boolean;
    hasEngagedSave: boolean;
    authOpened: boolean;
    authCompleted: boolean;
    lastAction: string;
  } | null>(null);

  const dismissMicroPulse = useCallback(() => {
    setShowMicroPulse(false);
    try {
      window.localStorage.setItem("wg_exit_pulse_seen_v1", "1");
    } catch {
      // Ignore storage errors
    }
  }, []);

  const maybeRevealMicroPulse = useCallback(() => {
    const s = sessionStatsRef.current;
    if (!s || s.hasOutbound || s.hasEngagedSave) return;
    try {
      if (window.localStorage.getItem("wg_exit_pulse_seen_v1")) return;
    } catch {
      return;
    }
    const activeMs =
      s.accumulatedVisibleMs +
      (s.visibleStartMs !== null ? Math.max(0, Date.now() - s.visibleStartMs) : 0);
    if (s.venuesOpenedCount >= 2 || activeMs >= 45_000) {
      setShowMicroPulse(true);
    }
  }, []);

  const sendSessionSummaryBeacon = useCallback(() => {
    if (typeof window === "undefined") return;
    const s = sessionStatsRef.current;
    if (!s) return;
    const now = Date.now();
    const visibleMs =
      s.accumulatedVisibleMs +
      (s.visibleStartMs !== null ? Math.max(0, now - s.visibleStartMs) : 0);
    const dwellSec = Math.max(0, Math.min(7200, Math.round(visibleMs / 1000)));
    const exitOutcome = classifyExitOutcome({
      hasOutbound: s.hasOutbound,
      hasEngagedSave: s.hasEngagedSave,
      authOpened: s.authOpened,
      authCompleted: s.authCompleted,
      zeroResultHits: s.zeroResultHits,
      venuesOpenedCount: s.venuesOpenedCount,
      actionsCount: s.actionsCount,
      dwellSec,
      maxScrollPct: s.maxScrollPct
    });
    const payload = {
      visitId: s.visitId,
      cohortDay: s.cohortDay,
      visitDay: s.visitDay,
      daysSinceFirst: s.daysSinceFirst,
      visitNumber: s.visitNumber,
      returnGapBucket: s.returnGapBucket,
      city: activeCityRef.current,
      entryReferrer: s.entryReferrer,
      inAppBrowser: s.inAppBrowser,
      viewport: s.viewport,
      dwellSec,
      maxScrollPct: s.maxScrollPct,
      ...(s.firstActionSec !== undefined
        ? { firstActionSec: s.firstActionSec }
        : {}),
      actionsCount: s.actionsCount,
      tabsVisited: Array.from(s.tabsVisited).slice(0, 8),
      venuesOpenedCount: s.venuesOpenedCount,
      zeroResultHits: s.zeroResultHits,
      authOpened: s.authOpened,
      authCompleted: s.authCompleted,
      exitOutcome,
      lastAction: s.lastAction
    };
    const serialized = JSON.stringify(payload);
    try {
      if (typeof navigator !== "undefined" && typeof navigator.sendBeacon === "function") {
        const queued = navigator.sendBeacon(
          "/api/telemetry",
          new Blob([serialized], { type: "application/json" })
        );
        if (queued) return;
      }
      if (typeof fetch === "function") {
        void fetch("/api/telemetry", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: serialized,
          keepalive: true
        }).catch(() => {});
      }
    } catch {
      // Non-fatal beacon error
    }
  }, []);

  const emitInteraction = useCallback(
    (
      eventType: InteractionEventType,
      targetId: string,
      label: string,
      cityOverride?: CitySlug
    ) => {
      const targetCity = cityOverride ?? activeCity;
      const s = sessionStatsRef.current;
      if (s && eventType !== "session_start") {
        const now = Date.now();
        s.actionsCount = Math.min(500, s.actionsCount + 1);
        if (s.firstActionSec === undefined) {
          const activeMs =
            s.accumulatedVisibleMs +
            (s.visibleStartMs !== null ? Math.max(0, now - s.visibleStartMs) : 0);
          s.firstActionSec = Math.max(
            0,
            Math.min(7200, Math.round(activeMs / 1000))
          );
        }
        s.lastAction = `${eventType}:${targetId}`.slice(0, 80);
        if (eventType === "tab_switch") {
          s.tabsVisited.add(targetId.slice(0, 24));
        } else if (eventType === "venue_open") {
          s.venuesOpenedCount = Math.min(200, s.venuesOpenedCount + 1);
          maybeRevealMicroPulse();
        } else if (
          eventType === "directions_click" ||
          eventType === "booking_click" ||
          eventType === "integration_click" ||
          eventType === "referral_first_table" ||
          eventType === "referral_eatclub" ||
          eventType === "list_export"
        ) {
          s.hasOutbound = true;
          setShowMicroPulse(false);
        } else if (
          eventType === "save_toggle" ||
          eventType === "feedback_submit"
        ) {
          s.hasEngagedSave = true;
          setShowMicroPulse(false);
        } else if (eventType === "auth_open") {
          s.authOpened = true;
        }
      }
      if (convex?.isLive && convex.onLogInteraction) {
        void convex
          .onLogInteraction({
            eventType,
            targetId: targetId.slice(0, 80) || "app",
            label: label.slice(0, 120) || eventType,
            city: targetCity
          })
          .catch(() => {});
      }
    },
    [activeCity, convex, maybeRevealMicroPulse]
  );

  const openFeedbackModal = useCallback(
    (prefill?: FeedbackPrefill) => {
      setFeedbackPrefill(prefill ?? null);
      setFeedbackOpen(true);
      emitInteraction(
        "feedback_open",
        prefill?.venueId || prefill?.category || "general",
        prefill?.category || "modal"
      );
    },
    [emitInteraction]
  );

  const cohortPingSentRef = useRef(false);
  const pageMountedAtRef = useRef<number>(0);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (!pageMountedAtRef.current) {
      pageMountedAtRef.current = Date.now();
    }
    const detected = detectInAppBrowser(window.navigator.userAgent || "");
    setInAppBrowserKind(detected);
    const vp: "mobile" | "desktop" =
      window.innerWidth < 768 ? "mobile" : "desktop";

    if (!sessionStatsRef.current) {
      const history = readOrAdvanceVisitHistory(Date.now());
      const todayFallback = getSydneyDateKey();
      const rand =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID().replace(/-/g, "").slice(0, 16)
          : Math.random().toString(36).slice(2, 14);
      sessionStatsRef.current = {
        visitId: `v_${Date.now().toString(36)}_${rand}`,
        cohortDay: history.cohortDay || todayFallback,
        visitDay: history.visitDay || todayFallback,
        daysSinceFirst: history.daysSinceFirst,
        visitNumber: history.visitNumber,
        returnGapBucket: history.returnGapBucket,
        entryReferrer: normalizeReferrerHost(document.referrer || ""),
        inAppBrowser: detected,
        viewport: vp,
        visibleStartMs:
          document.visibilityState === "hidden" ? null : Date.now(),
        accumulatedVisibleMs: 0,
        maxScrollPct: 0,
        firstActionSec: undefined,
        actionsCount: 0,
        tabsVisited: new Set([tab]),
        venuesOpenedCount: 0,
        zeroResultHits: 0,
        hasOutbound: false,
        hasEngagedSave: false,
        authOpened: false,
        authCompleted: false,
        lastAction: "none"
      };
    }

    if (cohortPingSentRef.current) return;
    if (convex && !convex.onLogInteraction) return;
    const cohortLabel = consumeDailyCohortPing(detected, vp);
    if (cohortLabel) {
      cohortPingSentRef.current = true;
      emitInteraction("session_start", detected, cohortLabel);
    } else {
      cohortPingSentRef.current = true;
    }
  }, [convex, emitInteraction, tab]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const onScroll = () => {
      const s = sessionStatsRef.current;
      if (!s) return;
      const doc = document.documentElement;
      const scrollable = Math.max(1, doc.scrollHeight - window.innerHeight);
      const pct = Math.min(100, Math.round((window.scrollY / scrollable) * 100));
      const milestone =
        pct >= 90 ? 100 : pct >= 75 ? 75 : pct >= 50 ? 50 : pct >= 25 ? 25 : 0;
      if (milestone > s.maxScrollPct) {
        s.maxScrollPct = milestone;
      }
    };
    const onVisibilityChange = () => {
      const s = sessionStatsRef.current;
      if (!s) return;
      if (document.visibilityState === "hidden") {
        if (s.visibleStartMs !== null) {
          s.accumulatedVisibleMs += Math.max(0, Date.now() - s.visibleStartMs);
          s.visibleStartMs = null;
        }
        sendSessionSummaryBeacon();
      } else if (s.visibleStartMs === null) {
        s.visibleStartMs = Date.now();
      }
    };
    const onPageHide = () => {
      const s = sessionStatsRef.current;
      if (s && s.visibleStartMs !== null) {
        s.accumulatedVisibleMs += Math.max(0, Date.now() - s.visibleStartMs);
        s.visibleStartMs = null;
      }
      sendSessionSummaryBeacon();
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);
    const checkpointTimer = window.setTimeout(() => {
      sendSessionSummaryBeacon();
    }, 30_000);
    const pulseTimer = window.setTimeout(() => {
      maybeRevealMicroPulse();
    }, 45_000);

    return () => {
      window.removeEventListener("scroll", onScroll);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      window.clearTimeout(checkpointTimer);
      window.clearTimeout(pulseTimer);
    };
  }, [maybeRevealMicroPulse, sendSessionSummaryBeacon]);

  const lastTrackedVenueRef = useRef<string | null>(null);
  useEffect(() => {
    if (!selectedVenueId) {
      lastTrackedVenueRef.current = null;
      return;
    }
    if (lastTrackedVenueRef.current === selectedVenueId) return;
    lastTrackedVenueRef.current = selectedVenueId;
    const vName =
      venues.find((v) => v.id === selectedVenueId)?.name || selectedVenueId;
    emitInteraction("venue_open", selectedVenueId, vName);
  }, [selectedVenueId, venues, emitInteraction]);

  const user = convex?.isLive ? convex.user : localUser;
  const handleCloseAuth = useCallback(() => {
    setAuthOpen(false);
    setAuthPromptMessage(null);
  }, []);
  const wasAnonymousAuthOpenRef = useRef(false);

  useEffect(() => {
    if (!authOpen) {
      wasAnonymousAuthOpenRef.current = false;
      return;
    }
    if (!user) {
      wasAnonymousAuthOpenRef.current = true;
    } else if (wasAnonymousAuthOpenRef.current) {
      wasAnonymousAuthOpenRef.current = false;
      setAuthOpen(false);
      setAuthPromptMessage(null);
    }
  }, [authOpen, user]);

  const wasAuthOpenRef = useRef(false);
  useEffect(() => {
    if (authOpen && !wasAuthOpenRef.current) {
      emitInteraction("auth_open", user ? "profile" : "signin", tab);
    }
    wasAuthOpenRef.current = authOpen;
  }, [authOpen, user, tab, emitInteraction]);

  useEffect(() => {
    const s = sessionStatsRef.current;
    if (s && user && s.authOpened && !s.authCompleted) {
      s.authCompleted = true;
    }
  }, [user]);
  const syncedBookingsOwnerRef = useRef<string | null>(null);
  const effectiveBookings = useMemo<SavedBookingItem[]>(() => {
    if (!convex?.isLive || !convex.user) return savedBookings;
    const byId = new Map<string, SavedBookingItem>();
    for (const item of convex.liveBookings ?? []) {
      if (item?.id) byId.set(item.id, item);
    }
    for (const item of savedBookings) {
      if (item?.id && !byId.has(item.id)) byId.set(item.id, item);
    }
    return Array.from(byId.values()).sort((a, b) =>
      a.dateTimeLocal.localeCompare(b.dateTimeLocal)
    );
  }, [convex?.isLive, convex?.user, convex?.liveBookings, savedBookings]);
  const effectiveSocials = useMemo(
    () => user?.socials || localSocials,
    [user, localSocials]
  );
  const savedIds = useMemo(
    () =>
      convex?.isLive && convex.user ? new Set(convex.savedIds) : localSavedIds,
    [convex, localSavedIds]
  );

  const triedMap = useMemo(() => {
    if (convex?.isLive && convex.user) {
      const m: Record<string, TriedEntry> = {};
      convex.triedEntries.forEach((e) => {
        m[e.venueId] = e;
      });
      return m;
    }
    return localTried;
  }, [convex, localTried]);

  const triedIds = useMemo(() => new Set(Object.keys(triedMap)), [triedMap]);

  const allIntents = useMemo<VenueIntentItem[]>(
    () =>
      convex?.isLive && convex.user ? convex.liveIntents : localIntents,
    [convex?.isLive, convex?.user, convex?.liveIntents, localIntents]
  );

  const recentCompanions = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const entry of Object.values(triedMap)) {
      for (const name of sanitizeCompanionsClient(entry.companions ?? [])) {
        const key = name.toLowerCase();
        const prev = counts.get(key);
        if (prev) prev.count += 1;
        else counts.set(key, { name, count: 1 });
      }
    }
    return Array.from(counts.values())
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .map((x) => x.name);
  }, [triedMap]);

  const onSelectActiveVenue = convex?.onSelectActiveVenue;
  useEffect(() => {
    onSelectActiveVenue?.(selectedVenueId);
  }, [onSelectActiveVenue, selectedVenueId]);

  const reviewStatsByVenue = useMemo<Record<string, VenueReviewStats>>(() => {
    if (!convex?.isLive) {
      return summarizeTriedEntries(Object.values(localTried));
    }
    const merged: Record<string, VenueReviewStats> = {
      ...convex.liveReviewStats
    };
    if (!convex.user) {
      const localStats = summarizeTriedEntries(Object.values(localTried));
      for (const [vid, loc] of Object.entries(localStats)) {
        const base = merged[vid];
        if (!base || base.count === 0) {
          merged[vid] = loc;
        } else {
          const totalCount = base.count + loc.count;
          merged[vid] = {
            count: totalCount,
            avgRating: Number(
              (
                (base.avgRating * base.count + loc.avgRating * loc.count) /
                totalCount
              ).toFixed(2)
            ),
            positiveCount: base.positiveCount + loc.positiveCount,
            negativeCount: base.negativeCount + loc.negativeCount,
            photoCount: base.photoCount + loc.photoCount,
            commentCount: base.commentCount + loc.commentCount
          };
        }
      }
    }
    return merged;
  }, [convex?.isLive, convex?.user, convex?.liveReviewStats, localTried]);

  const rsvpState =
    convex?.isLive && convex.user ? convex.liveRsvpState : localRsvpState;

  const meetups = useMemo(() => {
    const baseOfficial = cityBundle.realEvents.map((m) => {
      const liveCounts = convex?.liveRsvpCounts?.[m.id];
      const isPending = Boolean(convex?.liveRsvpPendingKeys?.includes(m.id));
      if (liveCounts) {
        return {
          ...m,
          rsvpCount: liveCounts.going,
          interestedCount: liveCounts.interested,
          countsPending: isPending
        };
      }
      return isPending ? { ...m, countsPending: true } : m;
    });
    const community = convex?.isLive ? convex.liveMeetups : localMeetups;
    return [...community, ...baseOfficial];
  }, [convex, cityBundle.realEvents, localMeetups]);

  const snapshots = useMemo(() => {
    const citySnapshots = initialSnapshotsByCity[activeCity] || [];
    return convex?.isLive
      ? [...convex.liveSnapshots, ...citySnapshots]
      : [...localSnapshots, ...citySnapshots];
  }, [convex, localSnapshots, initialSnapshotsByCity, activeCity]);

  const matches = useMemo(
    () => (convex?.isLive ? convex.liveTableDrops : localMatches),
    [convex, localMatches]
  );

  const matchStates = useMemo(
    () => (convex?.isLive ? convex.liveTableMatchStates : localMatchStates),
    [convex, localMatchStates]
  );

  const matchedTablesCount = useMemo(
    () =>
      formMatchedTables(matches, venues, {
        persistedStates: matchStates,
        nowMs: nowDate.getTime()
      }).tables.length,
    [matches, venues, matchStates, nowDate]
  );

  useEffect(() => {
    convex?.onSharedListIdChange(sharedListId);
  }, [convex, sharedListId]);

  const allLists = useMemo(() => {
    const liveIds = new Set(
      (convex?.isLive ? convex.liveLists : []).map((l) => l.id)
    );
    const rawCityLists: UserListItem[] = convex?.isLive
      ? [...localLists.filter((l) => !liveIds.has(l.id)), ...convex.liveLists]
      : localLists;
    const base: UserListItem[] = [
      ...rawCityLists.filter((l) => (l.city ?? "sydney") === activeCity),
      ...cfg.seedPublicLists
    ];
    if (
      convex?.isLive &&
      convex.resolvedSharedList &&
      !base.some((l) => l.id === convex.resolvedSharedList!.id)
    ) {
      base.unshift(convex.resolvedSharedList);
    }
    return base.map((l) => {
      const liveStat = convex?.liveListExportStats?.[l.id];
      const localStat = localListExportStats[l.id];
      const exportCount = Math.max(
        l.exportCount ?? 0,
        liveStat?.exportCount ?? 0,
        localStat?.exportCount ?? 0
      );
      const candidates: Array<{ at: number; label?: string } | null> = [
        l.lastExportedAt
          ? { at: l.lastExportedAt, label: l.lastExportedLabel }
          : null,
        liveStat?.lastExportedAt
          ? { at: liveStat.lastExportedAt, label: liveStat.lastExportedLabel }
          : null,
        localStat?.lastExportedAt
          ? { at: localStat.lastExportedAt, label: localStat.lastExportedLabel }
          : null
      ];
      const bestLast = candidates
        .filter((x): x is { at: number; label?: string } => x !== null)
        .sort((a, b) => b.at - a.at)[0];

      const exportFields = {
        exportCount,
        ...(bestLast
          ? {
              lastExportedAt: bestLast.at,
              lastExportedLabel: bestLast.label
            }
          : {})
      };

      if (
        convex?.isLive &&
        !l.id.startsWith("seed-") &&
        !l.id.startsWith("list-")
      ) {
        return {
          ...l,
          ...exportFields
        };
      }
      const voted = localUpvotedIds.has(l.id);
      const localIsOwner = !l.id.startsWith("seed-") && l.id.startsWith("list-");
      const ownerFlag = "isOwner" in l ? Boolean(l.isOwner) : false;
      const isOwner = localIsOwner ? (l.isOwner ?? true) : ownerFlag;
      return {
        ...l,
        ...exportFields,
        isOwner,
        ...(localIsOwner
          ? {
              canEdit: l.canEdit ?? true
            }
          : {}),
        upvotes: l.upvotes + (voted ? 1 : 0),
        upvotedByMe: voted
      };
    });
  }, [
    convex,
    localLists,
    localUpvotedIds,
    localListExportStats,
    cfg.seedPublicLists,
    activeCity
  ]);

  const editableLists = useMemo(
    () => allLists.filter((l) => "isOwner" in l && Boolean(l.isOwner)),
    [allLists]
  );

  // Hydrate URL deep-links (?city=, ?creator=, ?cuisine=, ?tab=, ?venue=, ?lat/&lng=, PWA ?share_url=) and Notification permission
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const sharedCity = params.get("city");
      if (params.get("organise") === "1") {
        setFilters(current => ({ ...current, occasion: "group" }));
        setExploreView("time");
        setTab("timeline");
      }
      let resolvedCity = initialCity;
      if (sharedCity) {
        if (sharedCity.toLowerCase() === "melbourne") {
          resolvedCity = "melbourne";
          setActiveCity("melbourne");
        } else if (sharedCity.toLowerCase() !== "sydney") {
          setCityModalOpen(true);
        }
      }
      const sharedWheel = decodeWheelShareParam(params.get("wheel"));
      if (sharedWheel) {
        if (!sharedCity && sharedWheel.city && sharedWheel.city !== resolvedCity) {
          resolvedCity = sharedWheel.city;
          setActiveCity(sharedWheel.city);
        }
        setWheelInitialMode(sharedWheel.mode);
        setWheelInitialRadiusKm(sharedWheel.radiusKm ?? 5);
        setWheelSharedEntries(sharedWheel.entries);
        setWheelOpen(true);
      }
      const resolvedCityVenues = datasetsByCity[resolvedCity].venues;
      const sharedCreator = params.get("creator");
      if (sharedCreator) {
        const trimmedCreator = sharedCreator.trim();
        const resolvedCreator = resolveCatalogCreator(
          resolvedCityVenues,
          trimmedCreator
        );
        const normalizedCreator =
          resolvedCreator ||
          (trimmedCreator.startsWith("@")
            ? trimmedCreator
            : `@${trimmedCreator}`);
        setFilters((f) => ({ ...f, creator: normalizedCreator }));
        setExploreView("az");
        setTab("timeline");
      }
      const sharedCuisine = params.get("cuisine");
      if (sharedCuisine) {
        // Community venue categories can arrive after the initial catalogue.
        const normalizedCuisine = selectedCuisines(sharedCuisine).filter(c => c.length <= 100).slice(0, 100).join("|") || "All";
        setFilters((f) => ({ ...f, cuisine: normalizedCuisine }));
        setTab("timeline");
      }
      const sharedTable = params.get("table");
      const sharedVenue = params.get("venue");
      if (sharedTable) {
        setHighlightedMeetupId(sharedTable);
        setSocialSub("meetups");
        setTab("social");
      } else if (sharedVenue) {
        setSelectedVenueId(sharedVenue);
        if (params.get("review") === "1") {
          setFocusReviewOnOpen(true);
        }
        const sharedOffer = params.get("offer");
        if (sharedOffer) {
          setHighlightedOfferId(sharedOffer);
        }
      }
      const parsedSharedMeal = parseSharedMealParams(window.location.search);
      if (parsedSharedMeal) {
        setPendingSharedMeal(parsedSharedMeal);
      }
      const sharedLat = Number(params.get("lat"));
      const sharedLng = Number(params.get("lng"));
      const b = CITY_CONFIGS[resolvedCity].bounds;
      const hasDeepGeo =
        Number.isFinite(sharedLat) &&
        Number.isFinite(sharedLng) &&
        sharedLat >= b.minLat - 0.1 &&
        sharedLat <= b.maxLat + 0.1 &&
        sharedLng >= b.minLng - 0.1 &&
        sharedLng <= b.maxLng + 0.1;
      if (hasDeepGeo) {
        const coverage = classifyLocationCoverage(sharedLat, sharedLng, datasetsByCity);
        setSearchArea({ lat: sharedLat, lng: sharedLng, label: coverage.fallbackAreaLabel || "Shared area" });
        setLocationFocusSeq((n) => n + 1);
        setFilters((f) => ({ ...f, openNowOnly: true }));
      }
      const sharedTab = params.get("tab");
      if (sharedTab === "directory") {
        setExploreView("az");
        setTab("timeline");
      } else if (
        sharedTab === "meetups" ||
        sharedTab === "match" ||
        sharedTab === "curators" ||
        sharedTab === "snapshots"
      ) {
        setSocialSub(sharedTab);
        setTab("social");
      } else if (
        sharedTab === "timeline" ||
        sharedTab === "map" ||
        sharedTab === "bench" ||
        sharedTab === "lists" ||
        sharedTab === "social" ||
        sharedTab === "deals"
      ) {
        setTab(sharedTab);
      }
      const extractedShare = extractSharePayload({
        share_url: params.get("share_url"),
        share_text: params.get("share_text"),
        share_title: params.get("share_title")
      });
      if (extractedShare.hasPayload) {
        setIncomingShare(extractedShare);
        setImportOpen(true);
        params.delete("share_url");
        params.delete("share_text");
        params.delete("share_title");
        const cleanedQs = params.toString();
        const nextUrl = cleanedQs
          ? `${window.location.pathname}?${cleanedQs}`
          : window.location.pathname;
        window.history.replaceState(null, "", nextUrl);
      }
      const sharedList = params.get("list");
      const joinCode = params.get("join");
      if (sharedList) {
        setSharedListId(sharedList);
        setTab("lists");
        if (params.get("watch") === "1") {
          setAutoWatchSharedList(true);
        }
        if (joinCode && joinCode.trim()) {
          setPendingJoinInvite({
            listId: sharedList,
            inviteCode: joinCode.trim()
          });
          // Scrub secret invite code from the address bar / browser history immediately
          params.delete("join");
          const cleanedQs = params.toString();
          const nextUrl = cleanedQs
            ? `${window.location.pathname}?${cleanedQs}`
            : window.location.pathname;
          window.history.replaceState(null, "", nextUrl);
        }
      }
      const validCityVenueIds = new Set(
        datasetsByCity[resolvedCity].venues
          .filter((v) => v.tier !== "hq")
          .map((v) => v.id)
      );
      const parsedShortlist = parseShortlistShareParams(
        window.location.search,
        validCityVenueIds
      );
      if (parsedShortlist) {
        setActiveListVenueIds(parsedShortlist.venueIds);
        setIncomingShortlist(parsedShortlist.venueIds);
        setActiveListCustomPlaces([]);
        setActiveShortlistTitle(parsedShortlist.title);
        setTab("timeline");
      }
      if (typeof Notification !== "undefined") {
        setNotifPermission(Notification.permission);
      } else {
        setNotifPermission("unsupported");
      }
    } catch {
      // Ignore URL parsing errors
    }
  }, []);

  const restoreAccountScopedStorage = useCallback(
    (expectedOwnerId: string) => {
      try {
        const importedMedia = readLocalImportedMedia(expectedOwnerId);
        if (Object.keys(importedMedia).length > 0) {
          setMediaOverrides((prev) => {
            const next = { ...prev };
            for (const citySlug of ["sydney", "melbourne"] as CitySlug[]) {
              for (const v of datasetsByCity[citySlug].venues) {
                const extra = importedMedia[v.id];
                if (!extra) continue;
                const key = `${citySlug}:${v.id}`;
                const cur = next[key] || {};
                next[key] = {
                  tiktok: extra.tiktok?.length
                    ? [...extra.tiktok, ...(cur.tiktok || [])]
                    : cur.tiktok,
                  reel: extra.reel?.length
                    ? [...extra.reel, ...(cur.reel || [])]
                    : cur.reel,
                  youtube: extra.youtube?.length
                    ? [...(cur.youtube || []), ...extra.youtube]
                    : cur.youtube
                };
              }
            }
            return next;
          });
        }
        const rawSaved = safeReadStorageJson<string[]>("wg_saved");
        if (Array.isArray(rawSaved)) setLocalSavedIds(new Set(rawSaved));
        setLocalSavesRead(true);
        const rawTried = safeReadStorageJson<Record<string, TriedEntry>>("wg_tried");
        if (rawTried && typeof rawTried === "object") setLocalTried(rawTried);
        const rawIntents = safeReadStorageJson<VenueIntentItem[]>("wg_intents");
        if (Array.isArray(rawIntents)) setLocalIntents(rawIntents);
        const rawPrompts = safeReadStorageJson<VisitPromptStore>(
          "wg_visit_prompts"
        );
        if (
          rawPrompts &&
          typeof rawPrompts === "object" &&
          Array.isArray(rawPrompts.prompts)
        ) {
          setVisitPromptStore(rawPrompts);
        }
        const rawAlerts = safeReadStorageJson<boolean>("wg_review_alerts");
        if (typeof rawAlerts === "boolean") setReviewAlertsEnabled(rawAlerts);
        const rawDisliked = safeReadStorageJson<string[]>("wg_disliked");
        if (Array.isArray(rawDisliked)) setDislikedIds(new Set(rawDisliked));
        const rawTastePrefs = safeReadStorageJson<{
          preferredCuisine?: string;
          dietaryLocks?: string[];
          maxPrice?: PriceTierLock | null;
        }>("wg_taste_prefs");
        if (rawTastePrefs && typeof rawTastePrefs === "object") {
          if (Array.isArray(rawTastePrefs.dietaryLocks)) {
            setTasteDietaryLocks(rawTastePrefs.dietaryLocks.filter(id =>
              TASTE_TAGS.some(tag => tag.id === id)
            ));
          }
          if (typeof rawTastePrefs.preferredCuisine === "string") {
            setTasteCuisine(rawTastePrefs.preferredCuisine);
          }
          if (
            rawTastePrefs.maxPrice === "$" ||
            rawTastePrefs.maxPrice === "$$" ||
            rawTastePrefs.maxPrice === "$$$" ||
            rawTastePrefs.maxPrice === "$$$$" ||
            rawTastePrefs.maxPrice === null
          ) {
            setTasteMaxPrice(rawTastePrefs.maxPrice);
          }
        }
        const rawWaits = safeReadStorageJson<
          Array<{ venueId: string; waitTier: WaitTier; createdAt: number }>
        >("wg_wait_reports");
        if (Array.isArray(rawWaits)) setLocalWaitReports(rawWaits);
        const rawLists = safeReadStorageJson<UserListItem[]>("wg_lists");
        if (Array.isArray(rawLists)) setLocalLists(rawLists);
        const rawVotes = safeReadStorageJson<string[]>("wg_votes");
        if (Array.isArray(rawVotes)) setLocalUpvotedIds(new Set(rawVotes));
        const rawExports =
          safeReadStorageJson<Record<string, ListExportStat>>("wg_list_exports");
        if (rawExports && typeof rawExports === "object") {
          setLocalListExportStats(rawExports);
        }
        const rawExportHistory =
          safeReadStorageJson<ListExportLogEntry[]>("wg_export_history");
        if (Array.isArray(rawExportHistory)) {
          setLocalExportHistory(rawExportHistory);
        }
        const rawCal = safeReadStorageJson<CalendarBusyEvent[]>("wg_calendar");
        if (Array.isArray(rawCal)) setCalendarEvents(rawCal);
        const rawBookings = safeReadStorageJson<SavedBookingItem[]>("wg_bookings");
        if (Array.isArray(rawBookings)) {
          setSavedBookings(
            rawBookings
              .filter(
                (b) =>
                  b &&
                  typeof b.id === "string" &&
                  typeof b.venueId === "string" &&
                  typeof b.venueName === "string" &&
                  typeof b.dateTimeLocal === "string"
              )
              .slice(0, 40)
          );
        }
        const rawRefs = safeReadStorageJson<{ ft: string; ec: string }>("wg_refs");
        if (rawRefs && typeof rawRefs === "object") setReferralOverrides(rawRefs);
        const rawRsvp = safeReadStorageJson<Record<string, "going" | "interested">>(
          "wg_rsvps"
        );
        if (rawRsvp && typeof rawRsvp === "object") setLocalRsvpState(rawRsvp);
        const rawMatches = safeReadStorageJson<TableMatchProfile[]>("wg_matches_v1");
        if (Array.isArray(rawMatches)) setLocalMatches(rawMatches);
        const rawMatchStates = safeReadStorageJson<Record<string, TableMatchState>>(
          "wg_match_states_v1"
        );
        if (rawMatchStates && typeof rawMatchStates === "object") {
          setLocalMatchStates(rawMatchStates);
        }
        const rawUser = safeReadStorageJson<UserProfile>("wg_user");
        if (rawUser && typeof rawUser === "object") setLocalUser(rawUser);
        const rawSocials = safeReadStorageJson<SocialLinks>("wg_profile_socials");
        if (rawSocials && typeof rawSocials === "object") setLocalSocials(rawSocials);
        const rawVerif = safeReadStorageJson<
          Record<string, { status: "ok" | "flag"; at: string }>
        >("wg_verifications_v1");
        if (rawVerif && typeof rawVerif === "object") setVerifications(rawVerif);
        const rawPulse = safeReadStorageJson<{ rating: number; note: string }>(
          "wg_ux_pulse_v1"
        );
        if (rawPulse && typeof rawPulse === "object") setUxPulse(rawPulse);
        const rawVenueMedia =
          safeReadStorageJson<Record<string, StoredVenueMediaEntry>>(
            "wg_venue_media_v1"
          );
        if (rawVenueMedia && typeof rawVenueMedia === "object") {
          const sanitizedMedia: Record<string, StoredVenueMediaEntry> = {};
          for (const [k, entry] of Object.entries(rawVenueMedia).slice(
            0,
            MAX_LOCAL_VENUE_MEDIA_VENUES
          )) {
            if (!entry || typeof entry !== "object") continue;
            const cleanYt = Array.isArray(entry.youtube)
              ? entry.youtube
                  .filter(
                    (x) =>
                      x &&
                      typeof x.videoId === "string" &&
                      isSafeHttpUrl(x.url) &&
                      isSafeEmbedUrl(x.embedUrl)
                  )
                  .slice(0, MAX_LOCAL_VENUE_MEDIA_ITEMS)
              : undefined;
            const cleanTt = Array.isArray(entry.tiktok)
              ? entry.tiktok
                  .filter(
                    (x) =>
                      x &&
                      typeof x.videoId === "string" &&
                      isSafeHttpUrl(x.url) &&
                      isSafeEmbedUrl(x.embedUrl)
                  )
                  .slice(0, MAX_LOCAL_VENUE_MEDIA_ITEMS)
              : undefined;
            const cleanIg = Array.isArray(entry.reel)
              ? entry.reel
                  .filter(
                    (x) =>
                      x &&
                      typeof x.shortcode === "string" &&
                      isSafeHttpUrl(x.url) &&
                      isSafeEmbedUrl(x.embedUrl)
                  )
                  .slice(0, MAX_LOCAL_VENUE_MEDIA_ITEMS)
                  .map((x) => ({
                    ...x,
                    kind: (x.kind === "post" ? "post" : "reel") as "reel" | "post"
                  }))
              : undefined;
            if (cleanYt?.length || cleanTt?.length || cleanIg?.length) {
              sanitizedMedia[k] = {
                ...(cleanYt?.length ? { youtube: cleanYt } : {}),
                ...(cleanTt?.length ? { tiktok: cleanTt } : {}),
                ...(cleanIg?.length ? { reel: cleanIg } : {})
              };
            }
          }
          setLocalVenueMedia(sanitizedMedia);
        }
        const rawOfferSub =
          safeReadStorageJson<OfferSubscriptionPrefs>("wg_offer_sub_v1");
        if (rawOfferSub && typeof rawOfferSub === "object") {
          setLocalOfferSub(rawOfferSub);
        }
        const rawLocalClaims =
          safeReadStorageJson<OwnerClaimSummary[]>("wg_local_claims_v1");
        if (Array.isArray(rawLocalClaims)) {
          setLocalOwnerClaims(rawLocalClaims);
        }
        const rawLocalOffers =
          safeReadStorageJson<VenueOwnerOffer[]>("wg_local_offers_v1");
        if (Array.isArray(rawLocalOffers)) {
          setLocalOwnerOffers(rawLocalOffers);
        }
        const rawOfferNotified =
          safeReadStorageJson<Record<string, number>>("wg_offer_notified_v1");
        if (rawOfferNotified && typeof rawOfferNotified === "object") {
          setOfferNotifiedMap(rawOfferNotified);
        }
        const rawOfferLoyalty =
          safeReadStorageJson<Record<string, OfferLoyaltyProgress>>(
            "wg_offer_loyalty_v1"
          );
        if (rawOfferLoyalty && typeof rawOfferLoyalty === "object") {
          setLocalOfferLoyalty(rawOfferLoyalty);
        }
      } catch {
        // Ignore storage errors
      }
    },
    [datasetsByCity]
  );

  const persistUserStorage = useCallback(
    (key: (typeof WG_STORAGE_KEYS)[number], value: unknown) => {
      try {
        return writeAccountScopedStorage({
          storage: localStorage,
          keys: WG_STORAGE_KEYS,
          key,
          value,
          isLive: Boolean(convex?.isLive),
          authResolved: Boolean(convex?.authResolved),
          userId: convex?.user?.id ?? null
        }).written;
      } catch {
        return false;
      }
    },
    [convex?.isLive, convex?.authResolved, convex?.user?.id]
  );

  const handleUpdateProfile = async (updates: {
    displayName?: string;
    socials: SocialLinks;
  }) => {
    const cleanSocials = normalizeSocialLinks(updates.socials) || {};
    if (convex?.isLive && convex.user) {
      await convex.onUpdateProfile({
        displayName: updates.displayName,
        socials: cleanSocials
      });
      return;
    }
    setLocalSocials(cleanSocials);
    persistUserStorage("wg_profile_socials", cleanSocials);
    if (localUser) {
      const nextName = updates.displayName?.trim() || localUser.displayName;
      const nextUser: UserProfile = {
        ...localUser,
        displayName: nextName,
        handle: `@${nextName.toLowerCase().replace(/[^a-z0-9]/g, "") || "member"}`,
        socials: cleanSocials
      };
      setLocalUser(nextUser);
      persistUserStorage("wg_user", nextUser);
    }
  };

  const prevConvexUserIdRef = useRef<string | null>(null);
  const clearedForUserIdRef = useRef<string | null>(null);

  const clearSessionStorageAndState = useCallback(() => {
    if (prevConvexUserIdRef.current !== null) {
      clearedForUserIdRef.current = prevConvexUserIdRef.current;
    }
    sessionEpochRef.current += 1;
    if (
      radarWatchIdRef.current !== null &&
      typeof navigator !== "undefined" &&
      navigator.geolocation
    ) {
      navigator.geolocation.clearWatch(radarWatchIdRef.current);
      radarWatchIdRef.current = null;
    }
    try {
      purgeAccountScopedStorage(localStorage, WG_STORAGE_KEYS);
    } catch {
      // Ignore storage cleanup errors
    }
    setLocalUser(null);
    setLocalSavedIds(new Set());
    setLocalTried({});
    setLocalIntents([]);
    setRadarActive(false);
    setRadarStatus(null);
    setRadarCoords(null);
    setDismissedRadarVenueId(null);
    setVisitPromptStore(EMPTY_VISIT_PROMPT_STORE);
    setReviewAlertsEnabled(false);
    setFocusReviewOnOpen(false);
    setPromptPresetRating(null);
    setForYouCrewKey(null);
    setForYouNewOnly(false);
    setForYouOpenNow(false);
    setDislikedIds(new Set());
    setPlanningDismissed(false);
    setTasteCuisine("");
    setTasteDietaryLocks([]);
    setTasteMaxPrice(null);
    setLocalWaitReports([]);
    setPendingSharedMeal(null);
    setLocalLists([]);
    setLocalUpvotedIds(new Set());
    setLocalListExportStats({});
    setLocalExportHistory([]);
    setCalendarEvents([]);
    setSavedBookings([]);
    setBookingTarget(null);
    setReferralOverrides({ ft: "", ec: "" });
    setLocalRsvpState({});
    setVerifications({});
    setUxPulse({ rating: 0, note: "" });
    setUxPulseSavedLabel("");
    setUxPulsePrUrl(null);
    setUxPulseSending(false);
    setFeedbackPrefill(null);
    setShowMicroPulse(false);
    setActiveListVenueIds(null);
    setActiveListCustomPlaces([]);
    setActiveShortlistTitle(null);
    setSharedListId(null);
    setAutoWatchSharedList(false);
    setCollabModalListId(null);
    setExternalEditList(null);
    setSearchArea(null);
    setUserLocation(null);
    setLiveAreaLabel(null);
    setLocationCoverage(null);
    setSelectedVenueId(null);
    setSelectedCustomVenue(null);
    setHostTargetVenue(null);
    setLocalMeetups([]);
    setLocalSnapshots([]);
    setLocalMatches(initialMatches);
    setLocalMatchStates({});
    setLocalSocials({});
    setLocalCityVotes({ counts: {}, nominations: {} });
    setMediaOverrides({});
    setLocalVenueMedia({});
    setLocalOfferSub(null);
    setLocalOwnerClaims([]);
    setLocalOwnerOffers([]);
    setOfferNotifiedMap({});
    setLocalOfferLoyalty({});
    setDismissedNearbyOfferId(null);
    setHighlightedOfferId(null);
    setClaimTargetVenueId(null);
    setIncomingShare(null);
    setSubmitSpotPrefill(null);
    setToasts([]);
    setSessionResetKey((k) => k + 1);
  }, [initialMatches]);

  const hydratedOwnerRef = useRef<string | null>(null);
  useEffect(() => {
    if (!radarActive) {
      if (
        radarWatchIdRef.current !== null &&
        typeof navigator !== "undefined" &&
        navigator.geolocation
      ) {
        navigator.geolocation.clearWatch(radarWatchIdRef.current);
        radarWatchIdRef.current = null;
      }
      return;
    }
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setRadarStatus("Geolocation is unavailable in this browser.");
      setRadarActive(false);
      return;
    }
    setRadarStatus("Scanning nearby Sydney spots on-device...");
    const watchId = navigator.geolocation.watchPosition(
      (pos) => {
        setRadarCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Number.isFinite(pos.coords.accuracy)
            ? pos.coords.accuracy
            : null
        });
        setRadarStatus("Visit Radar listening on-device (raw GPS stays local).");
      },
      (err) => {
        setRadarStatus(
          err.code === 1
            ? "Location permission denied — radar turned off."
            : "Could not read GPS location right now."
        );
        if (err.code === 1) {
          setRadarActive(false);
        }
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 }
    );
    radarWatchIdRef.current = watchId;
    return () => {
      navigator.geolocation.clearWatch(watchId);
      if (radarWatchIdRef.current === watchId) {
        radarWatchIdRef.current = null;
      }
    };
  }, [radarActive]);

  const toggleRadar = useCallback(() => {
    if (radarActive) {
      setRadarActive(false);
      setRadarCoords(null);
      setRadarStatus(null);
      setDismissedRadarVenueId(null);
    } else {
      setRadarActive(true);
    }
  }, [radarActive]);

  const firstResultsAt = useRef<number | null>(null);
  const seenRecommendations = useRef(new Set<string>());
  const markDecision = useCallback(() => {
    if (firstResultsAt.current === null) return;
    countDecision((performance.now() - firstResultsAt.current) / 1000);
    firstResultsAt.current = null;
  }, []);
  const recordIntent = useCallback(
    async (venueId: string, intentType: VenueIntentType) => {
      if (!venueId) return;
      if (["directions", "booking", "saved"].includes(intentType)) markDecision();
      if (intentType === "directions") {
        emitInteraction("directions_click", venueId, "directions");
      } else if (intentType === "booking") {
        emitInteraction("booking_click", venueId, "booking_intent");
      }
      if (convex?.isLive && convex.user) {
        void convex.onRecordVenueIntent(venueId, intentType).catch(() => {});
        return;
      }
      const now = Date.now();
      const label = new Date(now).toLocaleDateString("en-AU", {
        timeZone: cfg.timezone,
        month: "short",
        day: "numeric"
      });
      const filtered = localIntentsRef.current.filter(
        (it) => !(it.venueId === venueId && it.intentType === intentType)
      );
      const next: VenueIntentItem[] = [
        {
          id: `intent-${venueId}-${intentType}`,
          venueId,
          intentType,
          createdAt: now,
          createdAtLabel: label
        },
        ...filtered
      ].slice(0, 300);
      localIntentsRef.current = next;
      setLocalIntents(next);
      persistUserStorage("wg_intents", next);
    },
    [cfg.timezone, convex, emitInteraction, persistUserStorage, markDecision]
  );

  useEffect(() => {
    const curId = convex?.user?.id ?? null;
    let owner: string | null = null;
    let hasAnyStoredKey = false;
    try {
      owner = localStorage.getItem("wg_storage_owner");
      hasAnyStoredKey = WG_STORAGE_KEYS.some(
        (k) => localStorage.getItem(k) !== null
      );
    } catch {
      // Ignore storage errors
    }
    const plan = planStorageOwnershipTransition({
      owner,
      hasAnyStoredKey,
      isLive: Boolean(convex?.isLive),
      authResolved: Boolean(convex?.authResolved),
      curUserId: curId,
      prevResolvedUserId: prevConvexUserIdRef.current,
      hydratedOwner: hydratedOwnerRef.current
    });
    if (plan.action === "defer") {
      return;
    }
    const alreadyClearedSignOut =
      curId === null &&
      prevConvexUserIdRef.current !== null &&
      clearedForUserIdRef.current === prevConvexUserIdRef.current;
    clearedForUserIdRef.current = null;
    if (plan.clearExisting) {
      if (!alreadyClearedSignOut) {
        clearSessionStorageAndState();
      }
    } else if (plan.action === "restore") {
      restoreAccountScopedStorage(curId ?? "local");
    }
    if (plan.stampOwner !== null) {
      try {
        localStorage.setItem("wg_storage_owner", plan.stampOwner);
      } catch {
        // Ignore storage errors
      }
    }
    prevConvexUserIdRef.current = plan.nextPrevUserId;
    hydratedOwnerRef.current = plan.nextHydratedOwner;
  }, [
    convex?.isLive,
    convex?.authResolved,
    convex?.user?.id,
    clearSessionStorageAndState,
    restoreAccountScopedStorage
  ]);

  useEffect(() => {
    const saved = readPendingRsvp();
    if (saved) {
      setPendingRsvp(saved);
    }
  }, []);

  useEffect(() => {
    if (!convex?.isLive || !convex.user || !pendingRsvp) {
      return;
    }
    const commitKey = `${convex.user.id}:${pendingRsvp.meetupId}:${pendingRsvp.status}:${pendingRsvp.createdAt}`;
    if (committingPendingRsvpRef.current === commitKey) {
      return;
    }
    committingPendingRsvpRef.current = commitKey;
    const intent = pendingRsvp;
    clearPendingRsvp();
    setPendingRsvp(null);
    setAuthPromptMessage(null);
    setHighlightedMeetupId(intent.meetupId);
    setSocialSub("meetups");
    setTab("social");

    const alreadyStatus = convex.liveRsvpState[intent.meetupId];
    if (alreadyStatus === intent.status) {
      pushToast(
        intent.status === "going"
          ? "Your seat is already confirmed!"
          : "You're already on the waitlist!"
      );
      return;
    }

    void (async () => {
      try {
        const res = await convex.onToggleRsvp(intent.meetupId, intent.status);
        if (res && "syncing" in res && res.syncing) {
          pushToast("Syncing meetup headcount — tap again in a moment.");
        } else {
          pushToast(
            intent.status === "going"
              ? "Seat confirmed! Table chat is now unlocked."
              : "Added to waitlist — we'll email you if a seat opens."
          );
        }
      } catch (err) {
        pushToast(
          err instanceof Error
            ? err.message
            : "Could not complete your RSVP right now"
        );
      }
    })();
  }, [
    convex?.isLive,
    convex?.user,
    convex?.liveRsvpState,
    convex?.onToggleRsvp,
    pendingRsvp,
    pushToast
  ]);

  const persistSaved = (next: Set<string>) => {
    setLocalSavedIds(next);
    persistUserStorage("wg_saved", Array.from(next));
  };

  const savedBookingsRef = useRef(savedBookings);
  useEffect(() => {
    savedBookingsRef.current = savedBookings;
  }, [savedBookings]);

  const handleSaveBooking = useCallback(
    (item: SavedBookingItem) => {
      const next = [
        item,
        ...savedBookingsRef.current.filter((b) => b.id !== item.id)
      ].slice(0, 40);
      savedBookingsRef.current = next;
      setSavedBookings(next);
      persistUserStorage("wg_bookings", next);
      if (convex?.isLive && convex.user) {
        void convex.onSaveBooking(item).catch(() => {});
      }
      pushToast(`Saved booking at ${item.venueName} (${item.guests}p)`);
    },
    [convex, persistUserStorage, pushToast]
  );

  const handleRemoveBooking = useCallback(
    (bookingId: string) => {
      const next = savedBookingsRef.current.filter((b) => b.id !== bookingId);
      savedBookingsRef.current = next;
      setSavedBookings(next);
      persistUserStorage("wg_bookings", next);
      if (convex?.isLive && convex.user) {
        void convex.onRemoveBooking(bookingId).catch(() => {});
      }
    },
    [convex, persistUserStorage]
  );

  useEffect(() => {
    if (!convex?.isLive || !convex.user) {
      syncedBookingsOwnerRef.current = null;
      return;
    }
    if (!convex.bookingsLoaded) return;
    if (syncedBookingsOwnerRef.current === convex.user.id) return;
    syncedBookingsOwnerRef.current = convex.user.id;
    const existingIds = new Set((convex.liveBookings ?? []).map((b) => b.id));
    const missing = savedBookings.filter((b) => b?.id && !existingIds.has(b.id));
    for (const bk of missing) {
      void convex.onSaveBooking(bk).catch(() => {});
    }
  }, [convex, savedBookings]);

  const tonightAvailabilityRef = useRef(tonightAvailabilityByCity);
  useEffect(() => {
    tonightAvailabilityRef.current = tonightAvailabilityByCity;
  }, [tonightAvailabilityByCity]);

  const targetTonightDateIso = resolveCityBookingDateIso(
    activeCity,
    tablesTonightDay,
    nowDate
  );

  useEffect(() => {
    if (!filters.tablesTonightOnly && !finderQuery.tablesTonightOnly) {
      tonightReqSeqRef.current += 1;
      setTonightLoading(false);
      return;
    }
    const targetDate = targetTonightDateIso;
    const cacheKey = `${activeCity}|${tablesTonightDay}|${tablesTonightGuests}`;
    const cached = tonightAvailabilityRef.current[cacheKey];
    if (
      cached &&
      cached.date === targetDate &&
      Date.now() - cached.fetchedAtMs < 10 * 60_000
    ) {
      tonightReqSeqRef.current += 1;
      setTonightLoading(false);
      return;
    }
    const reqSeq = ++tonightReqSeqRef.current;
    const controller = new AbortController();
    setTonightLoading(true);
    fetch(
      `/api/booking-availability?city=${encodeURIComponent(activeCity)}&date=${encodeURIComponent(targetDate)}&guests=${tablesTonightGuests}`,
      { signal: controller.signal }
    )
      .then((res) =>
        res.ok ? res.json() : Promise.reject(new Error(`HTTP ${res.status}`))
      )
      .then(
        (data: {
          availableVenueIds?: string[];
          slotsByVenueId?: Record<string, BookingTimeSlot[]>;
          availableCount?: number;
          date?: string;
        }) => {
          if (
            controller.signal.aborted ||
            tonightReqSeqRef.current !== reqSeq
          ) {
            return;
          }
          const availableIds = new Set(
            Array.isArray(data?.availableVenueIds) ? data.availableVenueIds : []
          );
          const slotsByVenueId =
            data?.slotsByVenueId && typeof data.slotsByVenueId === "object"
              ? data.slotsByVenueId
              : {};
          setTonightAvailabilityByCity((prev) => ({
            ...prev,
            [cacheKey]: {
              availableIds,
              slotsByVenueId,
              availableCount: availableIds.size,
              date: typeof data?.date === "string" ? data.date : targetDate,
              fetchedAtMs: Date.now()
            }
          }));
        }
      )
      .catch(() => {
        // Non-fatal network error; fallback filter remains operational
      })
      .finally(() => {
        if (tonightReqSeqRef.current === reqSeq) {
          setTonightLoading(false);
        }
      });
    return () => {
      controller.abort();
      if (tonightReqSeqRef.current === reqSeq) {
        setTonightLoading(false);
      }
    };
  }, [
    filters.tablesTonightOnly,
    finderQuery.tablesTonightOnly,
    activeCity,
    tablesTonightDay,
    tablesTonightGuests,
    targetTonightDateIso
  ]);

  const openVenueBooking = useCallback(
    (venue: Venue, opts?: { dateTimeLocal?: string; guests?: number }) => {
      setBookingTarget({
        venue,
        dateTimeLocal:
          opts?.dateTimeLocal ??
          getUpcomingCityBookingIso(nowDate, venue.city ?? activeCity),
        guests: opts?.guests ?? tablesTonightGuests
      });
    },
    [nowDate, activeCity, tablesTonightGuests]
  );

  const handleBookTonightSlot = useCallback(
    (venue: Venue, time24: string) => {
      const targetDate =
        activeTonightAvail?.date ||
        resolveCityBookingDateIso(activeCity, tablesTonightDay, nowDate);
      setBookingTarget({
        venue,
        dateTimeLocal: `${targetDate}T${time24}`,
        guests: tablesTonightGuests
      });
    },
    [
      activeTonightAvail?.date,
      activeCity,
      nowDate,
      tablesTonightDay,
      tablesTonightGuests
    ]
  );

  const handleShareBookingAsGroupTable = useCallback(
    (preset: HostTablePreset) => {
      setBookingTarget(null);
      setSelectedVenueId(null);
      setSelectedCustomVenue(null);
      setHostTargetVenue(preset.venue);
      setHostTablePreset(preset);
      setSocialSub("meetups");
      setTab("social");
      pushToast(`Pre-filled group table for ${preset.venue.name}`);
    },
    [pushToast]
  );

  const handleTrackListExport = useCallback(
    async (
      list: UserListItem,
      format: ListExportFormat,
      spotCount: number
    ) => {
      try {
        track("export_list_google_maps", {
          listId: list.id,
          format,
          spotCount,
          isPublic: list.isPublic,
          isSeed: list.id.startsWith("seed-")
        });
      } catch {
        // Ignore analytics errors
      }
      emitInteraction("list_export", list.id, `${format}:${spotCount}`);

      const now = Date.now();
      const label = new Date(now).toLocaleDateString("en-AU", {
        timeZone: cfg.timezone,
        month: "short",
        day: "numeric"
      });
      const timeLabel = `${new Date(now).toLocaleTimeString("en-AU", {
        timeZone: cfg.timezone,
        hour: "2-digit",
        minute: "2-digit"
      })} · ${label}`;

      const prevStats = localListExportStatsRef.current;
      const currentCount = Math.max(
        list.exportCount ?? 0,
        prevStats[list.id]?.exportCount ?? 0
      );
      const nextStats: Record<string, ListExportStat> = {
        ...prevStats,
        [list.id]: {
          exportCount: currentCount + 1,
          lastExportedAt: now,
          lastExportedLabel: label
        }
      };
      localListExportStatsRef.current = nextStats;
      setLocalListExportStats(nextStats);
      persistUserStorage("wg_list_exports", nextStats);

      const entry: ListExportLogEntry = {
        id: `exp-${now}-${Math.random().toString(36).slice(2, 7)}`,
        listId: list.id,
        listTitle: list.title,
        format,
        spotCount,
        exportedAt: now,
        exportedAtLabel: timeLabel
      };
      const nextHistory = [entry, ...localExportHistoryRef.current].slice(0, 50);
      localExportHistoryRef.current = nextHistory;
      setLocalExportHistory(nextHistory);
      persistUserStorage("wg_export_history", nextHistory);

      const isConvexTrackable =
        Boolean(convex?.isLive) &&
        list.id !== "saved-want-to-try" &&
        !list.id.startsWith("list-");

      if (isConvexTrackable && convex) {
        if (!sessionExportKeyRef.current) {
          sessionExportKeyRef.current =
            typeof crypto !== "undefined" &&
            typeof crypto.randomUUID === "function"
              ? crypto.randomUUID()
              : `sess-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
        }
        try {
          const res = await convex.onRecordListExport({
            listKey: list.id,
            format,
            clientSessionKey: sessionExportKeyRef.current
          });
          if (res && res.exportCount > 0) {
            setLocalListExportStats((prev) => {
              const next: Record<string, ListExportStat> = {
                ...prev,
                [list.id]: {
                  exportCount: Math.max(
                    res.exportCount,
                    prev[list.id]?.exportCount ?? 0
                  ),
                  lastExportedAt: res.lastExportedAt ?? now,
                  lastExportedLabel: label
                }
              };
              persistUserStorage("wg_list_exports", next);
              return next;
            });
          }
        } catch {
          // Non-fatal: local + analytics tracking already persisted
        }
      }

      pushToast(`Exported "${list.title}" to Google Maps`);
    },
    [cfg.timezone, convex, emitInteraction, persistUserStorage, pushToast]
  );

  const handleShareList = useCallback(
    async (list: UserListItem) => {
      if (typeof window === "undefined") return;
      const isLocalList = list.id.startsWith("list-");
      if (isLocalList && list.venueIds.length === 0) {
        pushToast(
          "Add at least one Atlas spot to copy a share link, or sign in to publish custom spots."
        );
        return;
      }
      const shareUrl = isLocalList
        ? buildShortlistShareUrl({
            origin: window.location.origin,
            city: list.city ?? activeCity,
            venueIds: list.venueIds,
            title: list.title
          })
        : `${window.location.origin}/?list=${encodeURIComponent(list.id)}`;
      const spotCount = isLocalList
        ? Math.min(list.venueIds.length, 30)
        : list.venueIds.length + (list.customPlaces?.length ?? 0);
      emitInteraction(
        "list_export",
        list.id,
        isLocalList ? "shortlist_url" : "list_url"
      );
      try {
        track("share_list_link", {
          listId: list.id,
          isSeed: list.id.startsWith("seed-"),
          spotCount
        });
      } catch {
        // Ignore analytics errors
      }
      try {
        if (navigator.share) {
          await navigator.share({
            title: list.title,
            text: `${list.title} — ${spotCount} curated ${cfg.name} dining spots`,
            url: shareUrl
          });
          pushToast(
            isLocalList
              ? "Shared shortlist link (no sign-in needed to view)"
              : "Shared list link"
          );
          return;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        pushToast(
          isLocalList
            ? "Copied shareable shortlist link (no sign-in needed to view)"
            : "Copied shareable list link"
        );
      } catch {
        pushToast(`Share link: ${shareUrl}`);
      }
    },
    [activeCity, cfg.name, emitInteraction, pushToast]
  );

  const handleShareSavedShortlist = useCallback(async () => {
    if (typeof window === "undefined") return;
    const ids = Array.from(savedIds);
    if (ids.length === 0) {
      pushToast("Save a spot first to copy a shareable shortlist link.");
      return;
    }
    const shareTitle = `${cfg.name} Shortlist`;
    const shareUrl = buildShortlistShareUrl({
      origin: window.location.origin,
      city: activeCity,
      venueIds: ids,
      title: shareTitle
    });
    const spotCount = Math.min(ids.length, 30);
    emitInteraction("list_export", "saved", "shortlist_url");
    try {
      track("share_list_link", {
        listId: "saved-want-to-try",
        isSeed: false,
        spotCount
      });
    } catch {
      // Ignore analytics errors
    }
    try {
      if (navigator.share) {
        await navigator.share({
          title: shareTitle,
          text: `${shareTitle} — ${spotCount} saved ${cfg.name} dining spots`,
          url: shareUrl
        });
        pushToast("Shared shortlist link (no sign-in needed to view)");
        return;
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      pushToast("Copied shareable shortlist link (no sign-in needed to view)");
    } catch {
      pushToast(`Share link: ${shareUrl}`);
    }
  }, [activeCity, cfg.name, emitInteraction, pushToast, savedIds]);

  const handleSaveActiveShortlistToDevice = async () => {
    if (savingShortlistRef.current) return false;
    const toSave = (activeListVenueIds ?? []).filter((id) => !savedIds.has(id));
    if (toSave.length === 0) {
      pushToast("All shortlist spots are already saved on this device");
      return false;
    }
    savingShortlistRef.current = true;
    try {
      emitInteraction("save_toggle", "shortlist_batch", String(toSave.length));
      if (convex?.isLive && convex.user) {
        for (const vid of toSave) {
          await convex.onToggleSave(vid);
        }
        pushToast(
          `Saved ${toSave.length} spot${toSave.length === 1 ? "" : "s"} to your shortlist`
        );
        return true;
      }
      const next = new Set(localSavedIds);
      for (const vid of toSave) {
        next.add(vid);
      }
      if (!persistUserStorage("wg_saved", Array.from(next))) throw new Error("Shortlist storage unavailable");
      setLocalSavedIds(next);
      pushToast(
        `Saved ${toSave.length} spot${toSave.length === 1 ? "" : "s"} to your shortlist`
      );
      return true;
    } finally {
      savingShortlistRef.current = false;
    }
  };

  const toggleSaveImplRef = useRef<(venueId: string) => Promise<void>>(
    async () => {}
  );
  useEffect(() => {
    toggleSaveImplRef.current = async (venueId: string) => {
      if (saveInFlightRef.current.has(venueId)) return;
      saveInFlightRef.current.add(venueId);
      try {
        const venueName = venues.find((v) => v.id === venueId)?.name || "venue";
        const wasSaved = savedIds.has(venueId);
        emitInteraction("save_toggle", venueId, wasSaved ? "unsave" : "save");
        if (!wasSaved) {
          void recordIntent(venueId, "saved");
        }
        if (convex?.isLive && convex.user) {
          await convex.onToggleSave(venueId);
          pushToast(wasSaved ? `Removed ${venueName}` : `Saved ${venueName}`);
          return;
        }
        const epoch = sessionEpochRef.current;
        const next = new Set(localSavedIds);
        if (wasSaved) next.delete(venueId);
        else next.add(venueId);
        persistSaved(next);
        pushToast(wasSaved ? `Removed ${venueName}` : `Saved ${venueName}`, () => {
          if (epoch !== sessionEpochRef.current) return;
          setLocalSavedIds((curr) => {
            const undoSet = new Set(curr);
            if (wasSaved) undoSet.add(venueId);
            else undoSet.delete(venueId);
            persistUserStorage("wg_saved", Array.from(undoSet));
            return undoSet;
          });
        });
      } finally {
        saveInFlightRef.current.delete(venueId);
      }
    };
  });
  const toggleSave = useCallback(
    (venueId: string) => toggleSaveImplRef.current(venueId),
    []
  );
  const handleOpenVenue = useCallback((item: Venue) => {
    setSelectedVenueId(item.id);
  }, []);

  const saveTried = async (entry: {
    venueId: string;
    rating: number;
    note: string;
    photoFile?: File | null;
    clearPhoto?: boolean;
    remove?: boolean;
    wouldReturn?: WouldReturnChoice;
    companions?: string[];
    dishes?: string[];
    waitTier?: WaitTier;
    logNewVisit?: boolean;
    visitSource?: VisitSource;
    gpsVerified?: boolean;
    distanceMeters?: number;
  }): Promise<void> => {
    if (triedInFlightRef.current.has(entry.venueId)) return;
    triedInFlightRef.current.add(entry.venueId);
    try {
    const venueName =
      venues.find((v) => v.id === entry.venueId)?.name || "venue";
    const existing = triedMap[entry.venueId];
    const conversionMeta = !entry.remove
      ? resolveVisitConversion(entry.venueId, allIntents)
      : {};
    const resolvedCompanions =
      entry.companions !== undefined
        ? sanitizeCompanionsClient(entry.companions)
        : existing?.companions;
    const resolvedDishes =
      entry.dishes !== undefined
        ? sanitizeDishesClient(entry.dishes)
        : existing?.dishes;
    const resolvedWaitTier = entry.waitTier;
    const resolvedLastWaitTier = resolvedWaitTier ?? existing?.lastWaitTier;
    const resolvedWouldReturn = entry.wouldReturn ?? existing?.wouldReturn;
    const resolvedGpsVerified = Boolean(
      entry.gpsVerified || existing?.gpsVerified
    );
    const resolvedDistance = entry.distanceMeters ?? existing?.distanceMeters;
    const resolvedConvertedFromIntent =
      existing?.convertedFromIntent ?? conversionMeta.convertedFromIntent;
    const resolvedSwitchedFromVenueId = resolvedConvertedFromIntent
      ? undefined
      : (existing?.switchedFromVenueId ?? conversionMeta.switchedFromVenueId);

    if (!entry.remove && resolvedWaitTier) {
      const nowWait = Date.now();
      const nextWaits = [
        { venueId: entry.venueId, waitTier: resolvedWaitTier, createdAt: nowWait },
        ...localWaitReports.filter(
          (w) => nowWait - w.createdAt <= 3 * 60 * 60 * 1000
        )
      ].slice(0, 100);
      setLocalWaitReports(nextWaits);
      persistUserStorage("wg_wait_reports", nextWaits);
    }

    if (convex?.isLive && convex.user) {
      try {
        let photoStorageId: string | undefined;
        if (!entry.remove && entry.photoFile) {
          const prepared = await prepareReviewPhoto(entry.photoFile, {
            maxDimension: 1200,
            quality: 0.82,
            maxBytes: 1_500_000
          });
          const uploadUrl = await convex.onGenerateReviewPhotoUploadUrl();
          const uploadResp = await fetch(uploadUrl, {
            method: "POST",
            headers: {
              "Content-Type": prepared.blob.type || "image/jpeg"
            },
            body: prepared.blob
          });
          if (!uploadResp.ok) {
            throw new Error("Could not upload review photo. Please try again.");
          }
          const uploadJson = (await uploadResp.json()) as {
            storageId?: string;
          };
          if (!uploadJson?.storageId) {
            throw new Error("Upload completed without a storage ID.");
          }
          photoStorageId = uploadJson.storageId;
        }
        await convex.onUpsertTried({
          venueId: entry.venueId,
          rating: entry.rating,
          note: entry.note,
          photoStorageId,
          clearPhoto: entry.clearPhoto,
          remove: entry.remove,
          ...(entry.remove
            ? {}
            : {
                wouldReturn: resolvedWouldReturn,
                companions: resolvedCompanions,
                dishes: resolvedDishes,
                ...(resolvedWaitTier ? { waitTier: resolvedWaitTier } : {}),
                ...(entry.logNewVisit ? { logNewVisit: true } : {}),
                visitSource:
                  entry.visitSource ??
                  existing?.visitSource ??
                  (resolvedConvertedFromIntent
                    ? "converted_intent"
                    : resolvedGpsVerified
                      ? "gps_checkin"
                      : "manual"),
                gpsVerified: resolvedGpsVerified || undefined,
                distanceMeters: resolvedDistance,
                convertedFromIntent: resolvedConvertedFromIntent,
                switchedFromVenueId: resolvedSwitchedFromVenueId
              })
        });
        pushToast(
          entry.remove
            ? `Removed review for ${venueName}`
            : resolvedGpsVerified
              ? `GPS-verified visit & review saved for ${venueName}`
              : `Published review for ${venueName}`
        );
        return;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : `Could not save review for ${venueName}`;
        pushToast(msg);
        throw err;
      }
    }

    if (convex?.isLive && !convex.authResolved) {
      const msg =
        "Still checking your sign-in status — please try again in a moment.";
      pushToast(msg);
      throw new Error(msg);
    }

    const epoch = sessionEpochRef.current;
    let preparedPhotoUrl: string | undefined;
    if (!entry.remove && entry.photoFile) {
      try {
        const prepared = await prepareReviewPhoto(entry.photoFile, {
          maxDimension: 640,
          quality: 0.72,
          maxBytes: 100_000
        });
        preparedPhotoUrl = prepared.dataUrl;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : "Could not process selected photo.";
        pushToast(msg);
        throw err;
      }
    }

    if (epoch !== sessionEpochRef.current) return;

    const now = Date.now();
    const nowLabel = new Date(now).toLocaleDateString("en-AU", {
      timeZone: cfg.timezone,
      month: "short",
      day: "numeric"
    });

    const buildNextTriedMap = (baseMap: Record<string, TriedEntry>) => {
      const prevEntry = baseMap[entry.venueId];
      const next = { ...baseMap };
      if (entry.remove) {
        delete next[entry.venueId];
      } else {
        const nextPhotoUrl =
          preparedPhotoUrl ?? (entry.clearPhoto ? undefined : prevEntry?.photoUrl);
        const visitEntry = {
          visitedAt: now,
          visitedAtLabel: nowLabel,
          rating: entry.rating,
          ...(entry.note ? { note: entry.note } : {}),
          ...(resolvedCompanions && resolvedCompanions.length > 0
            ? { companions: resolvedCompanions }
            : {}),
          ...(resolvedDishes && resolvedDishes.length > 0
            ? { dishes: resolvedDishes }
            : {}),
          ...(resolvedWaitTier ? { waitTier: resolvedWaitTier } : {}),
          ...(resolvedGpsVerified ? { gpsVerified: true } : {})
        };
        const prevHistory =
          prevEntry?.visitHistory ??
          (prevEntry
            ? [
                {
                  visitedAt: prevEntry.triedAt || now,
                  visitedAtLabel: prevEntry.triedAtLabel || nowLabel,
                  rating: prevEntry.rating,
                  ...(prevEntry.note ? { note: prevEntry.note } : {}),
                  ...(prevEntry.companions?.length
                    ? { companions: prevEntry.companions }
                    : {}),
                  ...(prevEntry.dishes?.length ? { dishes: prevEntry.dishes } : {}),
                  ...(prevEntry.lastWaitTier
                    ? { waitTier: prevEntry.lastWaitTier }
                    : {}),
                  ...(prevEntry.gpsVerified ? { gpsVerified: true } : {})
                }
              ]
            : []);
        const visitCount = !prevEntry
          ? 1
          : entry.logNewVisit
            ? (prevEntry.visitCount ?? 1) + 1
            : (prevEntry.visitCount ?? 1);
        const visitHistory = !prevEntry
          ? [visitEntry]
          : entry.logNewVisit
            ? [visitEntry, ...prevHistory].slice(0, 20)
            : [visitEntry, ...prevHistory.slice(1)].slice(0, 20);

        next[entry.venueId] = {
          venueId: entry.venueId,
          rating: entry.rating,
          note: entry.note,
          ...(nextPhotoUrl ? { photoUrl: nextPhotoUrl } : {}),
          ...(resolvedWouldReturn ? { wouldReturn: resolvedWouldReturn } : {}),
          ...(resolvedCompanions && resolvedCompanions.length > 0
            ? { companions: resolvedCompanions }
            : {}),
          ...(resolvedDishes && resolvedDishes.length > 0
            ? { dishes: resolvedDishes }
            : {}),
          visitCount,
          visitHistory,
          ...(resolvedLastWaitTier ? { lastWaitTier: resolvedLastWaitTier } : {}),
          visitSource:
            entry.visitSource ??
            prevEntry?.visitSource ??
            (resolvedConvertedFromIntent
              ? "converted_intent"
              : resolvedGpsVerified
                ? "gps_checkin"
                : "manual"),
          ...(resolvedGpsVerified ? { gpsVerified: true } : {}),
          ...(resolvedDistance !== undefined
            ? { distanceMeters: resolvedDistance }
            : {}),
          ...(resolvedConvertedFromIntent
            ? { convertedFromIntent: resolvedConvertedFromIntent }
            : {}),
          ...(resolvedSwitchedFromVenueId
            ? { switchedFromVenueId: resolvedSwitchedFromVenueId }
            : {}),
          triedAt: now,
          triedAtLabel: nowLabel
        };
      }
      return { next, prevEntry };
    };

    const baseSnapshot = localTriedRef.current;
    const initialComputed = buildNextTriedMap(baseSnapshot);
    let undoPrevEntry = initialComputed.prevEntry;

    try {
      writeAccountScopedStorage({
        storage: localStorage,
        keys: WG_STORAGE_KEYS,
        key: "wg_tried",
        value: initialComputed.next,
        isLive: Boolean(convex?.isLive),
        authResolved: Boolean(convex?.authResolved),
        userId: convex?.user?.id ?? null
      });
    } catch {
      const msg =
        "Device storage is full — try removing an old photo or signing in to sync to cloud.";
      pushToast(msg);
      throw new Error(msg);
    }

    setLocalTried((prev) => {
      const computed =
        prev === baseSnapshot ? initialComputed : buildNextTriedMap(prev);
      undoPrevEntry = computed.prevEntry;
      localTriedRef.current = computed.next;
      if (prev !== baseSnapshot) {
        persistUserStorage("wg_tried", computed.next);
      }
      return computed.next;
    });
    pushToast(
      entry.remove
        ? `Unmarked ${venueName}`
        : convex?.isLive
          ? `Saved preview for ${venueName} (sign in to publish live)`
          : `Saved review for ${venueName}`,
      () => {
        if (epoch !== sessionEpochRef.current) return;
        setLocalTried((curr) => {
          const revert = { ...curr };
          if (undoPrevEntry) revert[entry.venueId] = undoPrevEntry;
          else delete revert[entry.venueId];
          localTriedRef.current = revert;
          persistUserStorage("wg_tried", revert);
          return revert;
        });
      }
    );
    } finally {
      triedInFlightRef.current.delete(entry.venueId);
    }
  };

  const quickToggleTriedImplRef = useRef<(venueId: string) => void>(() => {});
  useEffect(() => {
    quickToggleTriedImplRef.current = (venueId: string) => {
      if (triedInFlightRef.current.has(venueId)) return;
      const existing = triedMap[venueId];
      if (existing) {
        if (existing.note.trim() || existing.photoUrl) {
          setSelectedVenueId(venueId);
          pushToast("Opened your review so you don't lose your comment or photo");
          return;
        }
        void saveTried({ venueId, rating: 5, note: "", remove: true }).catch(
          () => {}
        );
      } else {
        void saveTried({ venueId, rating: 5, note: "" }).catch(() => {});
      }
    };
  });
  const quickToggleTried = useCallback(
    (venueId: string) => quickToggleTriedImplRef.current(venueId),
    []
  );

  const quickUpdateTried = async (args: {
    venueId: string;
    rating?: number;
    wouldReturn?: WouldReturnChoice;
    companions?: string[];
    remove?: boolean;
  }) => {
    const existing = triedMap[args.venueId];
    if (!existing) return;
    if (args.remove) {
      await saveTried({
        venueId: args.venueId,
        rating: existing.rating,
        note: existing.note,
        remove: true
      }).catch(() => {});
      return;
    }
    await saveTried({
      venueId: args.venueId,
      rating: args.rating ?? existing.rating,
      note: existing.note,
      wouldReturn: args.wouldReturn ?? existing.wouldReturn,
      companions: args.companions ?? existing.companions,
      visitSource: existing.visitSource,
      gpsVerified: existing.gpsVerified,
      distanceMeters: existing.distanceMeters
    }).catch(() => {});
  };

  const handleBulkSyncSavedVenues = async (venueIds: string[]) => {
    const toSave = Array.from(new Set(venueIds)).filter(
      (id) => !savedIds.has(id)
    );
    if (toSave.length === 0) {
      pushToast("All matched spots are already in Your Saved Places");
      return;
    }
    if (convex?.isLive && !convex.authResolved) {
      pushToast("Still checking your sign-in status — please try again in a moment.");
      return;
    }
    if (convex?.isLive && convex.user) {
      let syncedCount = 0;
      for (const vid of toSave) {
        try {
          await convex.onToggleSave(vid, { folder: "Google Maps" });
          syncedCount += 1;
        } catch {
          // Continue syncing remaining matches
        }
      }
      if (syncedCount === 0) {
        pushToast("Could not sync saved spots to cloud — please try again.");
        return;
      }
      emitInteraction("save_toggle", "google_saved_sync", String(syncedCount));
      pushToast(
        `Synced ${syncedCount} spot${syncedCount === 1 ? "" : "s"} from Google Maps to Your Saved Places`
      );
      return;
    }
    emitInteraction("save_toggle", "google_saved_sync", String(toSave.length));
    const next = new Set(localSavedIds);
    for (const vid of toSave) {
      next.add(vid);
    }
    persistSaved(next);
    pushToast(
      `Synced ${toSave.length} spot${toSave.length === 1 ? "" : "s"} from Google Maps to Your Saved Places`
    );
  };

  const handleBulkSyncVisitedFromGoogle = async (
    visits: Array<{
      venueId: string;
      rating?: number;
      note?: string;
      wouldReturn?: WouldReturnChoice;
      visitCount?: number;
      visitedAtIso?: string;
    }>
  ) => {
    const deduped = new Map<
      string,
      {
        venueId: string;
        rating?: number;
        note?: string;
        wouldReturn?: WouldReturnChoice;
        visitCount?: number;
        visitedAtIso?: string;
      }
    >();
    for (const v of visits) {
      if (!v?.venueId) continue;
      if (!deduped.has(v.venueId)) deduped.set(v.venueId, v);
    }
    const items = Array.from(deduped.values());
    if (items.length === 0) return;

    if (convex?.isLive && convex.user) {
      let syncedCount = 0;
      for (const item of items) {
        const existing = triedMap[item.venueId];
        try {
          await convex.onUpsertTried({
            venueId: item.venueId,
            rating: existing?.rating ?? item.rating ?? 4,
            note: (existing?.note || item.note || "").slice(0, 500),
            wouldReturn: existing?.wouldReturn ?? item.wouldReturn ?? "yes",
            companions: existing?.companions,
            dishes: existing?.dishes,
            visitSource: existing?.visitSource ?? "google_import",
            gpsVerified: existing?.gpsVerified,
            distanceMeters: existing?.distanceMeters
          });
          syncedCount += 1;
        } catch {
          // Continue syncing remaining visited spots
        }
      }
      if (syncedCount === 0) {
        pushToast("Could not track visited spots to cloud — please try again.");
        return;
      }
      pushToast(
        `Tracked ${syncedCount} visited spot${syncedCount === 1 ? "" : "s"} from Google — For You taste updated!`
      );
      return;
    }

    if (convex?.isLive && !convex.authResolved) {
      pushToast("Still checking your sign-in status — please try again in a moment.");
      return;
    }

    const next = { ...localTried };
    const now = Date.now();
    for (const item of items) {
      const prev = next[item.venueId];
      const rating = prev?.rating ?? item.rating ?? 4;
      const note = (prev?.note || item.note || "").slice(0, 500);
      const wouldReturn = prev?.wouldReturn ?? item.wouldReturn ?? "yes";
      const parsedMs = item.visitedAtIso ? Date.parse(item.visitedAtIso) : NaN;
      const visitTs =
        Number.isFinite(parsedMs) && parsedMs > 0 && parsedMs <= now + 86_400_000
          ? parsedMs
          : now;
      const visitDateLabel = new Date(visitTs).toLocaleDateString("en-AU", {
        timeZone: cfg.timezone,
        month: "short",
        day: "numeric"
      });
      const addCount = Math.max(1, Math.min(50, Math.round(item.visitCount ?? 1)));
      const visitEntry = {
        visitedAt: visitTs,
        visitedAtLabel: visitDateLabel,
        rating,
        ...(note ? { note } : {})
      };
      next[item.venueId] = {
        venueId: item.venueId,
        rating,
        note,
        ...(prev?.photoUrl ? { photoUrl: prev.photoUrl } : {}),
        wouldReturn,
        ...(prev?.companions?.length ? { companions: prev.companions } : {}),
        ...(prev?.dishes?.length ? { dishes: prev.dishes } : {}),
        visitCount: prev?.visitCount ?? addCount,
        visitHistory: prev?.visitHistory ?? [visitEntry],
        ...(prev?.lastWaitTier ? { lastWaitTier: prev.lastWaitTier } : {}),
        visitSource: prev?.visitSource ?? "google_import",
        ...(prev?.gpsVerified ? { gpsVerified: true } : {}),
        ...(prev?.distanceMeters !== undefined
          ? { distanceMeters: prev.distanceMeters }
          : {}),
        triedAt: prev?.triedAt ?? visitTs,
        triedAtLabel: prev?.triedAtLabel ?? visitDateLabel
      };
    }

    try {
      writeAccountScopedStorage({
        storage: localStorage,
        keys: WG_STORAGE_KEYS,
        key: "wg_tried",
        value: next,
        isLive: Boolean(convex?.isLive),
        authResolved: Boolean(convex?.authResolved),
        userId: convex?.user?.id ?? null
      });
    } catch {
      pushToast(
        "Device storage is full — sign in to sync visited places to cloud."
      );
      return;
    }

    setLocalTried(next);
    pushToast(
      `Tracked ${items.length} visited spot${items.length === 1 ? "" : "s"} from Google — For You taste updated!`
    );
  };

  const quickCheckIn = async (
    venue: Venue,
    distanceMeters?: number,
    gpsVerified?: boolean
  ) => {
    const existing = triedMap[venue.id];
    await saveTried({
      venueId: venue.id,
      rating: existing?.rating ?? 5,
      note: existing?.note ?? "",
      wouldReturn: existing?.wouldReturn,
      companions: existing?.companions,
      visitSource: gpsVerified ? "gps_radar" : "manual",
      gpsVerified,
      distanceMeters
    }).catch(() => {});
  };

  const handleCreateCustomList = async ({
    title,
    description,
    venueIds,
    customPlaces = [],
    attachedVideos = [],
    isPublic,
    collaborative = false
  }: {
    title: string;
    description: string;
    venueIds: string[];
    customPlaces?: ListCustomPlace[];
    attachedVideos?: ListAttachedVideo[];
    isPublic: boolean;
    collaborative?: boolean;
  }): Promise<boolean> => {
    const authorName = user?.displayName || `${cfg.name} Diner`;
    const authorHandle = user?.handle || "@diner";
    if (convex?.isLive && convex.user) {
      try {
        await convex.onCreateList({
          city: activeCity,
          title,
          description,
          authorName,
          authorHandle,
          venueIds,
          ...(customPlaces.length > 0 ? { customPlaces } : {}),
          ...(attachedVideos.length > 0 ? { attachedVideos } : {}),
          isPublic,
          collaborative
        });
        emitInteraction(
          "save_toggle",
          title.slice(0, 40),
          isPublic ? "live_public" : "live_private"
        );
      } catch (err) {
        pushToast(err instanceof Error ? err.message : "Could not save list");
        return false;
      }
    } else if (convex?.isLive && !convex.user && (isPublic || collaborative)) {
      setAuthOpen(true);
      pushToast(
        "Sign in to publish live or collaborative lists — or switch to Private to save locally with no account."
      );
      return false;
    } else {
      const next: UserListItem = {
        id: `list-${Date.now()}`,
        city: activeCity,
        title,
        description,
        authorName,
        authorHandle,
        venueIds,
        ...(customPlaces.length > 0 ? { customPlaces } : {}),
        ...(attachedVideos.length > 0 ? { attachedVideos } : {}),
        isPublic: convex?.isLive ? false : isPublic,
        isOwner: true,
        canEdit: true,
        collaborative: convex?.isLive ? false : collaborative,
        ...(!convex?.isLive && collaborative
          ? { inviteCode: generateLocalInviteHex() }
          : {}),
        upvotes: 1,
        upvotedByMe: true,
        createdAt: Date.now(),
        createdAtLabel: "Just now"
      };
      const updated = [next, ...localLists];
      setLocalLists(updated);
      persistUserStorage("wg_lists", updated);
      emitInteraction("save_toggle", next.id, "local_private");
      if (convex?.isLive && !convex.user) {
        pushToast(
          `Saved "${title}" locally — copy a share link anytime without signing in`
        );
        return true;
      }
    }
    pushToast(isPublic ? `Published "${title}"` : `Saved list "${title}"`);
    return true;
  };

  const handleToggleVenueInList = async (listId: string, venueId: string) => {
    const venueName = venues.find((v) => v.id === venueId)?.name || "spot";
    if (convex?.isLive && !listId.startsWith("list-")) {
      if (!convex.user) {
        setAuthOpen(true);
        pushToast("Sign in to edit your live lists");
        return;
      }
      try {
        const res = await convex.onToggleVenueInList(listId, venueId);
        pushToast(
          res.added
            ? `Added ${venueName} to list`
            : `Removed ${venueName} from list`
        );
      } catch (err) {
        pushToast(err instanceof Error ? err.message : "Could not update list");
      }
      return;
    }
    const target = localLists.find((l) => l.id === listId);
    if (!target) {
      pushToast("Only lists you created can be edited.");
      return;
    }
    const exists = target.venueIds.includes(venueId);
    if (!exists && target.venueIds.length >= 100) {
      pushToast("Each list can hold up to 100 restaurants.");
      return;
    }
    const updated = localLists.map((l) =>
      l.id === listId
        ? {
            ...l,
            isOwner: true,
            venueIds: exists
              ? l.venueIds.filter((id) => id !== venueId)
              : [...l.venueIds, venueId]
          }
        : l
    );
    setLocalLists(updated);
    persistUserStorage("wg_lists", updated);
    pushToast(
      exists
        ? `Removed ${venueName} from "${target.title}"`
        : `Added ${venueName} to "${target.title}"`
    );
  };

  const toggleRsvp = async (
    meetupId: string,
    status: "going" | "interested"
  ) => {
    if (rsvpInFlightRef.current.has(meetupId)) return;
    rsvpInFlightRef.current.add(meetupId);
    try {
      if (convex?.isLive && !convex.user) {
        const intent: PendingRsvpIntent = {
          meetupId,
          status,
          createdAt: Date.now()
        };
        savePendingRsvp(intent);
        setPendingRsvp(intent);
        setAuthPromptMessage(
          status === "going"
            ? "Sign in to claim your seat & unlock table chat — we'll finish your RSVP right after."
            : "Sign in to join the waitlist — we'll email you if a seat opens."
        );
        pushToast(
          status === "going"
            ? "Sign in to claim your seat & unlock table chat"
            : "Sign in to join the waitlist for seat alerts"
        );
        setAuthOpen(true);
        return;
      }
      if (convex?.isLive && convex.user) {
        try {
          const res = await convex.onToggleRsvp(meetupId, status);
          if (res && "syncing" in res && res.syncing) {
            pushToast("Syncing meetup headcount — tap again in a moment.");
          } else {
            pushToast(`Updated RSVP (${status})`);
          }
        } catch (err) {
          pushToast(
            err instanceof Error ? err.message : "Could not update RSVP right now"
          );
        }
        return;
      }
      const next = { ...localRsvpState };
      if (next[meetupId] === status) delete next[meetupId];
      else next[meetupId] = status;
      setLocalRsvpState(next);
      persistUserStorage("wg_rsvps", next);
      pushToast(next[meetupId] ? `Marked ${status}` : "RSVP removed");
    } finally {
      rsvpInFlightRef.current.delete(meetupId);
    }
  };

  const openRequestAreaModal = useCallback(
    (areaLabel?: string, citySlug?: string | null) => {
      setCityModalPrefill({
        areaLabel: areaLabel || liveAreaLabel || undefined,
        citySlug: citySlug || locationCoverage?.matchedExpansionSlug || undefined
      });
      setCityModalOpen(true);
    },
    [liveAreaLabel, locationCoverage]
  );

  const openSpinWheel = useCallback(
    (mode: SpinWheelMode = "nearby", radiusKm: number | null = 5) => {
      setWheelSharedEntries(null);
      setWheelInitialMode(mode);
      setWheelInitialRadiusKm(radiusKm);
      setWheelOpen(true);
    },
    []
  );

  const locateUser = useCallback(
    (opts?: {
      silent?: boolean;
      autoSwitchCity?: boolean;
      setRadiusKm?: number | null;
    }) => {
      if (typeof navigator === "undefined" || !navigator.geolocation) {
        if (!opts?.silent) {
          pushToast("Geolocation is unavailable in this browser.");
        }
        return;
      }
      const reqSeq = ++locateReqSeqRef.current;
      setLocating(true);
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!mountedRef.current || locateReqSeqRef.current !== reqSeq) return;
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          const coverage = classifyLocationCoverage(lat, lng, datasetsByCity);
          setLocationCoverage(coverage);
          setLiveAreaLabel(coverage.fallbackAreaLabel);
          setSearchArea(null);
          setMapBoundsFilter(null);
          setMapSideSort("nearest");
          setUserLocation({ lat, lng });
          setLocationFocusSeq((n) => n + 1);

          if (
            opts?.autoSwitchCity &&
            coverage.matchedLiveCity &&
            coverage.matchedLiveCity !== activeCity
          ) {
            const nextCity = coverage.matchedLiveCity;
            setActiveCity(nextCity);
            setSelectedVenueId(null);
            setSelectedCustomVenue(null);
            setHostTargetVenue(null);
            setActiveListVenueIds(null);
            setActiveListCustomPlaces([]);
            setActiveShortlistTitle(null);
            setRoulettePickId(null);
            setAzLetter("All");
            setSharedMapViewport(null);
            setMapBoundsFilter(null);
            setFilters((f) => ({ ...f, cuisine: "All" }));
            setFinderQuery((q) => ({ ...q, distance: "any" }));
            if (typeof window !== "undefined") {
              try {
                const targetPath = nextCity === "melbourne" ? "/melbourne" : "/";
                window.history.replaceState({}, "", targetPath);
              } catch {
                // Ignore history rewrite error
              }
            }
          }

          if (opts?.setRadiusKm !== undefined) {
            setFilters((f) => ({ ...f, maxDistanceKm: opts.setRadiusKm ?? null }));
          } else if (coverage.status === "covered" && !filters.maxDistanceKm) {
            setFilters((f) => ({ ...f, maxDistanceKm: 5 }));
          } else if (coverage.status !== "covered") {
            setFilters((f) => ({ ...f, maxDistanceKm: null }));
          }
          if (!opts?.silent && coverage.status === "covered") {
            setExploreSort("near");
          }

          reverseGeoAbortRef.current?.abort();
          const geoCtrl = new AbortController();
          reverseGeoAbortRef.current = geoCtrl;
          const geoSeq = ++reverseGeocodeSeqRef.current;
          void reverseGeocodeArea(lat, lng, geoCtrl.signal)
            .then((resolvedName) => {
              if (
                geoCtrl.signal.aborted ||
                !mountedRef.current ||
                reverseGeocodeSeqRef.current !== geoSeq ||
                locateReqSeqRef.current !== reqSeq
              ) {
                return;
              }
              if (resolvedName) {
                setLiveAreaLabel(resolvedName);
              }
            })
            .finally(() => {
              if (reverseGeoAbortRef.current === geoCtrl) {
                reverseGeoAbortRef.current = null;
              }
            });

          if (!opts?.silent) {
            if (coverage.status === "covered") {
              pushToast(
                `Centered near ${coverage.fallbackAreaLabel} (${coverage.countWithin5Km} spots within 5 km)`
              );
            } else {
              pushToast(
                `${coverage.fallbackAreaLabel} isn't mapped yet — tap Request Area on the map!`
              );
            }
          }
          setLocating(false);
        },
        (err) => {
          if (!mountedRef.current || locateReqSeqRef.current !== reqSeq) return;
          setLocating(false);
          if (!opts?.silent) {
            pushToast(
              err.code === 1
                ? "Location permission denied — allow GPS or search your suburb."
                : "Could not detect your live location right now."
            );
          }
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    },
    [activeCity, datasetsByCity, filters.maxDistanceKm, pushToast]
  );

  const requestGps = useCallback(() => {
    setFilters(current => current.business?.office
      ? { ...current, business: { ...current.business, office: undefined, walk10: undefined } } : current);
    setExploreSort("near");
    locateUser({ silent: false, autoSwitchCity: true });
  }, [locateUser]);

  const autoLocateRanRef = useRef(false);
  useEffect(() => {
    if (autoLocateRanRef.current) return;
    autoLocateRanRef.current = true;
    if (typeof window === "undefined" || typeof navigator === "undefined") return;
    if (navigator.webdriver || !navigator.geolocation) return;
    const initialRequest = locateReqSeqRef.current;
    try {
      const params = new URLSearchParams(window.location.search);
      if (
        window.location.pathname.replace(/\/$/, "") === "/melbourne" ||
        params.has("organise") ||
        params.get("lat") ||
        params.get("lng") ||
        params.get("venue") ||
        params.get("table") ||
        params.get("list")
      ) {
        return;
      }
      const hadExplicitCity = Boolean(params.get("city"));
      const autoSwitch = !hadExplicitCity;

      const perms = navigator.permissions;
      if (perms && typeof perms.query === "function") {
        void perms
          .query({ name: "geolocation" as PermissionName })
          .then((status) => {
            if (!mountedRef.current || initialRequest !== locateReqSeqRef.current) return;
            if (status.state === "granted") {
              locateUser({ silent: true, autoSwitchCity: autoSwitch });
            }
          })
          .catch(() => {});
      }
    } catch {
      // Ignore URL/permissions issues
    }
  }, [locateUser]);

  const handleSwitchCity = useCallback(
    (nextCity: CitySlug) => {
      const normalized = parseCitySlug(nextCity);
      if (normalized === activeCity) return;
      locateReqSeqRef.current += 1;
      setLocating(false);
      reverseGeoAbortRef.current?.abort();
      reverseGeocodeSeqRef.current += 1;
      shareNearSeqRef.current += 1;
      if (spinTimerRef.current) {
        clearInterval(spinTimerRef.current);
        spinTimerRef.current = null;
        setSpinning(false);
      }
      setActiveCity(normalized);
      setSearchArea(null);
      setSelectedVenueId(null);
      setSelectedCustomVenue(null);
      setHostTargetVenue(null);
      setActiveListVenueIds(null);
      setActiveListCustomPlaces([]);
      setActiveShortlistTitle(null);
      setRoulettePickId(null);
      setFinderQuery((q) => ({ ...q, distance: "any" }));
      setUserLocation(null);
      setLiveAreaLabel(null);
      setLocationCoverage(null);
      setSharedMapViewport(null);
      setMapBoundsFilter(null);
      setAzLetter("All");
      setFilters((f) => ({
        ...f,
        business: undefined,
        cuisine: "All",
        craving: "all",
        whenWindow: "anytime",
        creator: "all",
        maxDistanceKm: null
      }));
      if (typeof window !== "undefined") {
        try {
          const targetPath = normalized === "melbourne" ? "/melbourne" : "/";
          window.history.pushState({}, "", targetPath);
        } catch {
          // Ignore pushState errors
        }
      }
      try {
        track("switch_city", { city: normalized });
      } catch {
        // Ignore
      }
      emitInteraction("city_switch", normalized, normalized, normalized);
      pushToast(`Switched to ${CITY_CONFIGS[normalized].name} Food Atlas`);
    },
    [activeCity, emitInteraction, pushToast]
  );

  const attachMediaToVenue = (
    venueId: string,
    payload: VenueMediaAttachPayload,
    targetCityOrOptions?:
      | CitySlug
      | { targetCity?: CitySlug; persist?: boolean }
  ) => {
    const targetCity =
      typeof targetCityOrOptions === "string"
        ? targetCityOrOptions
        : targetCityOrOptions?.targetCity;
    const persist =
      typeof targetCityOrOptions === "object" &&
      targetCityOrOptions?.persist === false
        ? false
        : true;
    const resolvedCity =
      targetCity ||
      allMultiCityVenues.find((v) => v.id === venueId)?.city ||
      activeCity;
    const key = `${resolvedCity}:${venueId}`;
    const incomingTt = [
      ...(payload.tiktok ? [payload.tiktok] : []),
      ...(payload.tiktoks || [])
    ].filter((x) => isSafeHttpUrl(x.url) && isSafeEmbedUrl(x.embedUrl));
    const incomingIg = [
      ...(payload.reel ? [payload.reel] : []),
      ...(payload.reels || [])
    ]
      .filter((x) => isSafeHttpUrl(x.url) && isSafeEmbedUrl(x.embedUrl))
      .map((x) => ({
        ...x,
        kind: (x.kind === "post" ? "post" : "reel") as "reel" | "post"
      }));
    const incomingYt = (payload.youtube || []).filter(
      (x) => isSafeHttpUrl(x.url) && isSafeEmbedUrl(x.embedUrl)
    );

    if (!incomingTt.length && !incomingIg.length && !incomingYt.length) return;

    const mergeEntry = (cur: StoredVenueMediaEntry): StoredVenueMediaEntry => ({
      youtube: incomingYt.length
        ? [...(cur.youtube || []), ...incomingYt]
            .filter(
              (item, index, arr) =>
                arr.findIndex((x) => x.videoId === item.videoId) === index
            )
            .slice(0, MAX_LOCAL_VENUE_MEDIA_ITEMS)
        : cur.youtube,
      tiktok: incomingTt.length
        ? [...incomingTt, ...(cur.tiktok || [])]
            .filter(
              (item, index, arr) =>
                arr.findIndex((x) => x.videoId === item.videoId) === index
            )
            .slice(0, MAX_LOCAL_VENUE_MEDIA_ITEMS)
        : cur.tiktok,
      reel: incomingIg.length
        ? [...incomingIg, ...(cur.reel || [])]
            .filter(
              (item, index, arr) =>
                arr.findIndex((x) => x.shortcode === item.shortcode) === index
            )
            .slice(0, MAX_LOCAL_VENUE_MEDIA_ITEMS)
        : cur.reel
    });

    setMediaOverrides((prev) => ({
      ...prev,
      [key]: mergeEntry(prev[key] || {})
    }));

    if (!persist) return;

    const confirmedTtIds = new Set(
      (convex?.liveVenueMedia ?? [])
        .filter(
          (rec) =>
            rec.venueId === venueId && rec.mediaType === "tiktok_video"
        )
        .map((rec) => rec.externalId)
    );
    const confirmedIgCodes = new Set(
      (convex?.liveVenueMedia ?? [])
        .filter(
          (rec) =>
            rec.venueId === venueId &&
            (rec.mediaType === "instagram_reel" ||
              rec.mediaType === "instagram_post")
        )
        .map((rec) => rec.externalId)
    );
    const confirmedYtIds = new Set(
      (convex?.liveVenueMedia ?? [])
        .filter(
          (rec) =>
            rec.venueId === venueId && rec.mediaType === "youtube_video"
        )
        .map((rec) => rec.externalId)
    );
    const deltaTt = incomingTt.filter((x) => !confirmedTtIds.has(x.videoId));
    const deltaIg = incomingIg.filter(
      (x) => !confirmedIgCodes.has(x.shortcode)
    );
    const deltaYt = incomingYt.filter((x) => !confirmedYtIds.has(x.videoId));

    setLocalVenueMedia((prev) => {
      const merged = mergeEntry(prev[key] || prev[venueId] || {});
      const { [key]: _dropKey, [venueId]: _dropRaw, ...rest } = prev;
      const entries = Object.entries(rest).slice(
        -(MAX_LOCAL_VENUE_MEDIA_VENUES - 1)
      );
      const nextMap: Record<string, StoredVenueMediaEntry> = {
        ...Object.fromEntries(entries),
        [key]: merged
      };
      persistUserStorage("wg_venue_media_v1", nextMap);
      return nextMap;
    });

    if (
      convex?.isLive &&
      convex.user &&
      (deltaTt.length || deltaIg.length || deltaYt.length)
    ) {
      void convex
        .onAttachMedia(venueId, {
          ...(deltaTt.length ? { tiktoks: deltaTt } : {}),
          ...(deltaIg.length ? { reels: deltaIg } : {}),
          ...(deltaYt.length ? { youtube: deltaYt } : {})
        })
        .catch(() => {
          // Non-fatal persistence error; local preview already applied
        });
    }
  };

  const attachMediaToVenueRef = useRef(attachMediaToVenue);
  useEffect(() => {
    attachMediaToVenueRef.current = attachMediaToVenue;
  });

  const handleAttachVenueYoutube = useCallback(
    (venueId: string, videos: VenueYouTubeVideo[]) => {
      attachMediaToVenueRef.current(venueId, { youtube: videos });
    },
    []
  );

  const handleAcceptJoinInvite = useCallback(async () => {
    if (!pendingJoinInvite) return;
    if (convex?.isLive && !pendingJoinInvite.listId.startsWith("list-")) {
      if (!convex.user) {
        setAuthOpen(true);
        pushToast("Sign in to join this collaborative list as co-editor");
        return;
      }
      try {
        const res = await convex.onJoinCollaborativeList(pendingJoinInvite);
        setSharedListId(pendingJoinInvite.listId);
        setPendingJoinInvite(null);
        pushToast(
          res.alreadyOwner
            ? `You own "${res.listTitle || "this list"}"`
            : res.alreadyMember
              ? `Already a co-editor on "${res.listTitle || "this list"}"`
              : `Joined "${res.listTitle || "collaborative list"}" as co-editor!`
        );
      } catch (err) {
        pushToast(
          err instanceof Error
            ? err.message
            : "Invalid or expired collaborative invite link"
        );
      }
      return;
    }

    // Local demo mode fallback
    const updated = localLists.map((item) => {
      if (item.id !== pendingJoinInvite.listId) return item;
      const existingCollabs = item.collaborators ?? [];
      const meHandle = user?.handle || "@diner";
      const alreadyIn = existingCollabs.some(
        (c) => c.handle.toLowerCase() === meHandle.toLowerCase()
      );
      return {
        ...item,
        collaborative: true,
        isCollaborator: true,
        canEdit: true,
        collaborators: alreadyIn
          ? existingCollabs
          : [
              ...existingCollabs,
              {
                handle: meHandle,
                displayName: user?.displayName || `${cfg.name} Diner`,
                role: "editor" as const,
                joinedAtLabel: "Just now"
              }
            ]
      };
    });
    setLocalLists(updated);
    persistUserStorage("wg_lists", updated);
    setPendingJoinInvite(null);
    pushToast("Joined collaborative list as co-editor (local preview)");
  }, [pendingJoinInvite, convex, localLists, user, cfg.name, persistUserStorage, pushToast]);

  const cuisines = useMemo(() => {
    const set = new Set<string>();
    venues.forEach((v) => {
      if (v.cuisine && v.cuisine !== "Conference HQ") set.add(v.cuisine);
    });
    return Array.from(set).sort();
  }, [venues]);

  const topCreators = useMemo(() => {
    const platformByHandle = resolveCatalogCreatorPlatforms(venues);
    const entries = new Map<string, { handle: string; count: number }>();
    venues.forEach((v) => {
      const seen = new Set<string>();
      for (const rec of resolveVenueRecommenders(v)) {
        const key = normalizeCreatorHandle(rec.handle).toLowerCase();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        const existing = entries.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          entries.set(key, { handle: rec.handle, count: 1 });
        }
      }
    });
    return Array.from(entries.entries())
      .map(([key, item]) => ({
        handle: item.handle,
        count: item.count,
        platform: platformByHandle.get(key) ?? ("x" as const)
      }))
      .sort((a, b) => b.count - a.count);
  }, [venues]);

  const business = filters.occasion === "business" ? filters.business : undefined;
  const office = business?.office?.city === activeCity ? business.office : undefined;
  const area = office ? null : searchArea;
  const distanceOrigin = office || area || userLocation || cfg.center;
  const originLabel = office ? "your office" : area?.label || (userLocation ? liveAreaLabel || "you" : cfg.hubShort);
  const searchAreaPicker = <div className="flex min-w-0 items-center justify-between gap-2">
    <SearchAreaPicker key={activeCity} city={activeCity} venues={venues}
    value={area} onChange={next => {
      locateReqSeqRef.current += 1;
      shareNearSeqRef.current += 1;
      reverseGeoAbortRef.current?.abort();
      reverseGeocodeSeqRef.current += 1;
      setLocating(false);
      setSearchArea(next);
      setMapBoundsFilter(null);
      setLocationFocusSeq(n => n + 1);
      setExploreSort("near");
      setMapSideSort("nearest");
      setFilters(current => current.business?.office
        ? { ...current, business: { ...current.business, office: undefined, walk10: undefined } } : current);
    }} />
    <span className="min-w-0 truncate text-right text-xs text-muted">
      {area ? "Straight-line distances" : `Distances from ${originLabel}`}
    </span>
  </div>;
  const activeListCustomVenues = useMemo<Venue[]>(() => {
    if (!activeListVenueIds || activeListCustomPlaces.length === 0) return [];
    const existingIds = new Set(venues.map((v) => v.id));
    return activeListCustomPlaces
      .filter(
        (p) =>
          typeof p.lat === "number" &&
          typeof p.lng === "number" &&
          Number.isFinite(p.lat) &&
          Number.isFinite(p.lng) &&
          !existingIds.has(p.id)
      )
      .map((p, idx) => customPlaceToVenue(p, idx, activeListAuthorName, activeCity));
  }, [
    activeCity,
    activeListVenueIds,
    activeListCustomPlaces,
    activeListAuthorName,
    venues
  ]);

  const baseFilteredVenues = useMemo(() => {
    const cuisineSet = new Set(selectedCuisines(filters.cuisine));
    const q = filters.search.trim().toLowerCase();
    const pool =
      activeListVenueIds && activeListCustomVenues.length > 0
        ? [...venues, ...activeListCustomVenues]
        : venues;
    return pool.filter((v) => {
      if (v.tier === "hq") return tab === "map";
      if (
        activeListVenueIds &&
        v.tier !== "custom" &&
        !activeListVenueIds.includes(v.id)
      ) {
        return false;
      }
      if (filters.openOnly && v.business_status === "CLOSED_PERMANENTLY") {
        return false;
      }
      if ((filters.diningOnly || filters.occasion) && !isFoodAndDrinkVenue(v)) {
        return false;
      }
      if (filters.occasion && !matchesOccasion(v, filters.occasion)) return false;
      if (business && !fitsBusinessDinner(v, business)) return false;
      if (filters.openNowOnly && !getCityOpenStatus(v, nowDate).isOpenNow) {
        return false;
      }
      if (
        filters.whenWindow !== "anytime" &&
        !isVenueOpenForWhen(v, filters.whenWindow, nowDate).open
      ) {
        return false;
      }
      if (cuisineSet.size && !cuisineSet.has(v.cuisine)) {
        return false;
      }
      if (
        filters.craving !== "all" &&
        !venueMatchesCraving(v, filters.craving)
      ) {
        return false;
      }
      if (
        filters.dietary !== "all" &&
        !v.dietary_tags.includes(filters.dietary)
      ) {
        return false;
      }
      if (
        filters.benchTier !== "all" &&
        computeBench(v, reviewStatsByVenue[v.id]).tier !== filters.benchTier
      ) {
        return false;
      }
      if (
        filters.minBenchScore > 0 &&
        computeBench(v, reviewStatsByVenue[v.id]).score < filters.minBenchScore
      ) {
        return false;
      }
      if (
        filters.maxPrice !== "all" &&
        !venueMatchesPriceFilter(v, filters.maxPrice).matches
      ) {
        return false;
      }
      if (filters.source !== "all") {
        if (filters.source === "deal") {
          if (!v.deal && !(v.ownerOffers && v.ownerOffers.length > 0)) {
            return false;
          }
        } else if (filters.source === "bookable") {
          if (resolveVenueBooking(v).mode === "walk_in") {
            return false;
          }
        } else if (!v.sources.includes(filters.source)) {
          return false;
        }
      }
      if (filters.creator !== "all") {
        const target = normalizeCreatorHandle(filters.creator).toLowerCase();
        const matchesCreator =
          v.handles.some(
            (h) => normalizeCreatorHandle(h.handle).toLowerCase() === target
          ) ||
          v.creators.some(
            (c) => normalizeCreatorHandle(c.handle).toLowerCase() === target
          );
        if (!matchesCreator) {
          return false;
        }
      }
      if (
        filters.minRating > 0 &&
        (v.google_rating || 0) < filters.minRating
      ) {
        return false;
      }
      if (
        filters.minSentiment > 0 &&
        (v.sentiment_score || 0) < filters.minSentiment
      ) {
        return false;
      }
      if (filters.minRecs > 0 && v.citations < filters.minRecs) {
        return false;
      }
      if (filters.hot30dOnly && !v.hot_30d) {
        return false;
      }
      if (
        filters.dealsOnly &&
        !v.deal &&
        !(v.ownerOffers && v.ownerOffers.length > 0)
      ) {
        return false;
      }
      if (filters.tablesTonightOnly) {
        if (activeTonightAvail) {
          if (!activeTonightAvail.availableIds.has(v.id)) return false;
        } else if (
          v.business_status === "CLOSED_PERMANENTLY" ||
          v.booking_mode !== "embedded" ||
          v.booking_embed_type !== "sevenrooms"
        ) {
          return false;
        }
      }
      if (filters.maxDistanceKm !== null) {
        const km = haversineKm(
          distanceOrigin.lat,
          distanceOrigin.lng,
          v.lat,
          v.lng
        );
        if (km > filters.maxDistanceKm) return false;
      }
      return !q || venueSearchScore(v, q) > 0;
    });
  }, [
    venues,
    filters.search,
    filters.openOnly,
    filters.diningOnly,
    filters.openNowOnly,
    filters.whenWindow,
    filters.cuisine,
    filters.craving,
    filters.occasion,
    business,
    filters.dietary,
    filters.benchTier,
    filters.minBenchScore,
    filters.maxPrice,
    filters.source,
    filters.creator,
    filters.minRating,
    filters.minSentiment,
    filters.minRecs,
    filters.hot30dOnly,
    filters.dealsOnly,
    filters.tablesTonightOnly,
    filters.maxDistanceKm,
    activeListVenueIds,
    activeListCustomVenues,
    tab,
    distanceOrigin,
    reviewStatsByVenue,
    activeTonightAvail,
    nowDate
  ]);

  const filteredVenues = useMemo(() => {
    if (!filters.savedOnly && !filters.triedOnly) return baseFilteredVenues;
    return baseFilteredVenues.filter((v) => {
      if (filters.savedOnly && (!savedIds.has(v.id) || Boolean(triedMap[v.id]))) {
        return false;
      }
      if (filters.triedOnly && !triedMap[v.id]) {
        return false;
      }
      return true;
    });
  }, [baseFilteredVenues, filters.savedOnly, filters.triedOnly, savedIds, triedMap]);

  const selectedVenue = useMemo(
    () => venues.find((v) => v.id === selectedVenueId) || null,
    [venues, selectedVenueId]
  );

  const selectedVenueUserReviews = useMemo<UserVenueReview[]>(() => {
    if (!selectedVenue) return [];
    const liveItems =
      convex?.isLive &&
      convex.liveVenueReviews.venueId === selectedVenue.id
        ? convex.liveVenueReviews.items
        : [];
    if (convex?.isLive && convex.user) {
      return liveItems;
    }
    const localEntry = localTried[selectedVenue.id];
    if (!localEntry) return liveItems;
    const localReview: UserVenueReview = {
      id: `local-${selectedVenue.id}`,
      venueId: selectedVenue.id,
      authorName: user?.displayName || "You",
      authorHandle: user?.handle || "@you",
      rating: localEntry.rating,
      comment: localEntry.note,
      photoUrl: localEntry.photoUrl,
      ...(localEntry.wouldReturn ? { wouldReturn: localEntry.wouldReturn } : {}),
      ...(localEntry.dishes && localEntry.dishes.length > 0
        ? { dishes: localEntry.dishes }
        : {}),
      triedAt: localEntry.triedAt ?? nowDate.getTime(),
      triedAtLabel: localEntry.triedAtLabel || "Just now",
      isMine: true,
      isLocal: true
    };
    return [localReview, ...liveItems];
  }, [
    selectedVenue,
    convex?.isLive,
    convex?.user,
    convex?.liveVenueReviews,
    localTried,
    user,
    nowDate
  ]);

  const nonHqVenues = useMemo(
    () => venues.filter((v) => v.tier !== "hq" && v.tier !== "precinct"),
    [venues]
  );

  const foodAndDrinkVenues = useMemo(
    () => nonHqVenues.filter(isFoodAndDrinkVenue),
    [nonHqVenues]
  );

  const allCatalogCount = useMemo(
    () =>
      venues.filter(
        (v) => v.tier !== "hq" && v.business_status !== "CLOSED_PERMANENTLY"
      ).length,
    [venues]
  );

  const hasNarrowFilter = useMemo(
    () => isNarrowFilterActive(filters, activeListVenueIds),
    [filters, activeListVenueIds]
  );

  const hasMapNarrowFilter = useMemo(
    () =>
      Boolean(mapBoundsFilter) ||
      isNarrowFilterActive(filters, activeListVenueIds, mapScope),
    [filters, activeListVenueIds, mapScope, mapBoundsFilter]
  );

  const nearbyRadarMatch = useMemo(() => {
    if (!radarActive || !radarCoords) return null;
    return detectNearbyVenue(
      radarCoords.lat,
      radarCoords.lng,
      radarCoords.accuracy,
      nonHqVenues
    );
  }, [radarActive, radarCoords, nonHqVenues]);

  const nearestRadarCandidates = useMemo(() => {
    if (!radarActive || !radarCoords) return [];
    return findNearestVenues(radarCoords.lat, radarCoords.lng, nonHqVenues, 5);
  }, [radarActive, radarCoords, nonHqVenues]);

  const liveWaitByVenue = useMemo<Record<string, LiveWaitSummary>>(() => {
    const localAgg = aggregateLiveWaitReports(localWaitReports, promptTick);
    if (!convex?.isLive) return localAgg;
    return {
      ...localAgg,
      ...convex.liveWaitByVenue
    };
  }, [convex?.isLive, convex?.liveWaitByVenue, localWaitReports, promptTick]);

  const tasteProfile = useMemo(
    () =>
      buildForYouProfile({
        cityName: cfg.name,
        venues,
        triedMap,
        savedIds,
        userLists: allLists,
        intents: allIntents,
        dislikedIds,
        nowMs: nowDate.getTime()
      }),
    [venues, triedMap, savedIds, allLists, allIntents, dislikedIds, nowDate, cfg.name]
  );

  const sydneyHourNow = getCityClock(activeCity, nowDate).hourFloat;
  const sydneyMealWindow = useMemo(
    () => getSydneyMealWindow(sydneyHourNow),
    [sydneyHourNow]
  );

  const {
    maxPriceTier: effectiveTasteMaxPrice,
    openNowOnly: effectiveForYouOpenNow,
    tags: forYouTags
  } = useMemo(
    () => resolveForYouPreferences(filters, {
      maxPrice: tasteMaxPrice, dietaryLocks: tasteDietaryLocks, openNowOnly: forYouOpenNow
    }),
    [filters, tasteMaxPrice, tasteDietaryLocks, forYouOpenNow]
  );

  const forYouInput = useMemo<Parameters<typeof recommendForYou>[0]>(
    () => ({
        venues: hasNarrowFilter ? filteredVenues : venues,
        profile: tasteProfile,
        triedMap,
        savedIds,
        benchScoreFn: (v) => computeBench(v, reviewStatsByVenue[v.id]).score,
        isOpenNowFn: (v) => getCityOpenStatus(v, nowDate).isOpenNow,
        crewKey: forYouCrewKey,
        dislikedIds,
        preferredCuisine: tasteCuisine,
        dietaryLocks: forYouTags.map(tag => tag.id),
        maxPriceTier: effectiveTasteMaxPrice,
        sydneyHour: sydneyHourNow,
        excludeSaved: forYouNewOnly,
        openNowOnly: effectiveForYouOpenNow,
        limit: 12
      }),
    [
      venues,
      filteredVenues,
      hasNarrowFilter,
      tasteProfile,
      triedMap,
      savedIds,
      reviewStatsByVenue,
      forYouCrewKey,
      dislikedIds,
      forYouTags,
      tasteCuisine,
      effectiveTasteMaxPrice,
      sydneyHourNow,
      nowDate,
      forYouNewOnly,
      effectiveForYouOpenNow
    ]
  );

  const forYouRecommendations = useMemo(
    () => recommendForYou(forYouInput, resolveCityBookingDateIso(activeCity, "tonight", nowDate)),
    [forYouInput, activeCity, nowDate]
  );

  const handleDislikeVenue = useCallback(
    (venueId: string) => {
      const venueName = venues.find((v) => v.id === venueId)?.name || "spot";
      const epoch = sessionEpochRef.current;
      const next = new Set(dislikedIds);
      next.add(venueId);
      setDislikedIds(next);
      persistUserStorage("wg_disliked", Array.from(next));
      pushToast(`Hid ${venueName} from For You`, () => {
        if (epoch !== sessionEpochRef.current) return;
        setDislikedIds((curr) => {
          const reverted = new Set(curr);
          reverted.delete(venueId);
          persistUserStorage("wg_disliked", Array.from(reverted));
          return reverted;
        });
      });
    },
    [venues, dislikedIds, persistUserStorage, pushToast]
  );

  const handleResetDisliked = useCallback(() => {
    setDislikedIds(new Set());
    persistUserStorage("wg_disliked", []);
    pushToast("Restored hidden venues in For You");
  }, [persistUserStorage, pushToast]);

  const toggleTasteDietaryLock = useCallback(
    (tag: string) => {
      if (filters.dietary === tag) {
        setFilters(f => ({ ...f, dietary: "all" }));
        if (!tasteDietaryLocks.includes(tag)) return;
      }
      const next = tasteDietaryLocks.includes(tag)
        ? tasteDietaryLocks.filter((t) => t !== tag)
        : [...tasteDietaryLocks, tag];
      setTasteDietaryLocks(next);
      persistUserStorage("wg_taste_prefs", {
        preferredCuisine: tasteCuisine,
        dietaryLocks: next,
        maxPrice: tasteMaxPrice
      });
    },
    [persistUserStorage, tasteDietaryLocks, tasteMaxPrice, tasteCuisine, filters.dietary]
  );

  const selectTasteMaxPrice = useCallback(
    (price: PriceTierLock | null) => {
      const next = effectiveTasteMaxPrice === price ? null : price;
      setTasteMaxPrice(next);
      setFilters((f) => ({
        ...f,
        maxPrice: next === "$$$$" ? "treat" : (next ?? "all")
      }));
      persistUserStorage("wg_taste_prefs", {
        preferredCuisine: tasteCuisine,
        dietaryLocks: tasteDietaryLocks,
        maxPrice: next
      });
    },
    [persistUserStorage, tasteDietaryLocks, effectiveTasteMaxPrice, tasteCuisine]
  );

  const forYouMap = useMemo(
    () => new Map(forYouRecommendations.map((r) => [r.venue.id, r])),
    [forYouRecommendations]
  );

  const selectedVenueSimilar = useMemo(
    () =>
      selectedVenue
        ? findSimilarVenues(
            selectedVenue,
            venues,
            (v) => computeBench(v, reviewStatsByVenue[v.id]).score,
            3
          )
        : [],
    [selectedVenue, venues, reviewStatsByVenue]
  );

  // Google Maps-style post-visit review prompts + opt-in browser notifications
  useEffect(() => {
    const prev = visitPromptStoreRef.current;
    const next = reconcileVisitPrompts(prev, {
      venues: nonHqVenues,
      triedMap,
      intents: allIntents,
      bookings: effectiveBookings,
      radarCoords,
      radarMatch: nearbyRadarMatch,
      nowMs: Date.now()
    });
    if (
      JSON.stringify(prev.activeDwell) === JSON.stringify(next.activeDwell) &&
      JSON.stringify(prev.prompts) === JSON.stringify(next.prompts)
    ) {
      return;
    }
    visitPromptStoreRef.current = next;
    setVisitPromptStore(next);
    persistUserStorage("wg_visit_prompts", next);
  }, [
    nonHqVenues,
    triedMap,
    allIntents,
    effectiveBookings,
    radarCoords,
    nearbyRadarMatch,
    promptTick,
    persistUserStorage
  ]);

  useEffect(() => {
    const refresh = () => setPromptTick(Date.now());
    const onVisibility = () => {
      if (document.visibilityState === "visible") refresh();
    };
    const intervalId = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const duePrompts = useMemo(
    () => getDueReviewPrompts(visitPromptStore, promptTick),
    [visitPromptStore, promptTick]
  );

  const handleOpenReviewPrompt = useCallback(
    (venueId: string, presetRating?: number) => {
      setFocusReviewOnOpen(true);
      setPromptPresetRating(
        presetRating && presetRating >= 1 && presetRating <= 5
          ? presetRating
          : null
      );
      setSelectedVenueId(venueId);
    },
    []
  );

  const handleDismissPrompt = useCallback(
    (venueId: string) => {
      const next = dismissPrompt(visitPromptStoreRef.current, venueId, Date.now());
      visitPromptStoreRef.current = next;
      setVisitPromptStore(next);
      persistUserStorage("wg_visit_prompts", next);
    },
    [persistUserStorage]
  );

  const handleSnoozePrompt = useCallback(
    (venueId: string) => {
      const next = snoozePrompt(visitPromptStoreRef.current, venueId, Date.now());
      visitPromptStoreRef.current = next;
      setVisitPromptStore(next);
      persistUserStorage("wg_visit_prompts", next);
      pushToast("Got it — we'll remind you in 1 hour.");
    },
    [persistUserStorage, pushToast]
  );

  const toggleReviewAlerts = useCallback(async () => {
    if (reviewAlertsInFlightRef.current) return;
    reviewAlertsInFlightRef.current = true;
    try {
      if (reviewAlertsEnabled) {
        setReviewAlertsEnabled(false);
        persistUserStorage("wg_review_alerts", false);
        if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
          try {
            const reg = await navigator.serviceWorker.getRegistration();
            const sub = await reg?.pushManager?.getSubscription();
            if (sub) {
              const ep = sub.endpoint;
              await sub.unsubscribe().catch(() => {});
              await convex?.onRemovePushSubscription(ep).catch(() => {});
            }
          } catch {
            // Ignore push unsubscribe errors
          }
        }
        pushToast("Post-visit review notifications paused.");
        return;
      }
      if (typeof Notification === "undefined") {
        setNotifPermission("unsupported");
        setReviewAlertsEnabled(true);
        persistUserStorage("wg_review_alerts", true);
        pushToast("In-app review reminders enabled (browser alerts unsupported).");
        return;
      }
      let perm = Notification.permission;
      if (perm === "default") {
        try {
          perm = await Notification.requestPermission();
        } catch {
          perm = Notification.permission;
        }
      }
      setNotifPermission(perm);
      setReviewAlertsEnabled(true);
      persistUserStorage("wg_review_alerts", true);

      const vapidKey =
        convex?.vapidPublicKey || process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
      if (
        perm === "granted" &&
        vapidKey &&
        typeof navigator !== "undefined" &&
        "serviceWorker" in navigator
      ) {
        try {
          const reg = await navigator.serviceWorker.ready;
          if (reg?.pushManager) {
            let sub = await reg.pushManager.getSubscription();
            if (!sub) {
              sub = await reg.pushManager.subscribe({
                userVisibleOnly: true,
                applicationServerKey: urlBase64ToUint8Array(vapidKey)
              });
            }
            if (sub && convex?.isLive && convex.user) {
              await convex.onSavePushSubscription({
                endpoint: sub.endpoint,
                p256dh: arrayBufferToBase64Url(sub.getKey("p256dh")),
                auth: arrayBufferToBase64Url(sub.getKey("auth")),
                userAgent:
                  typeof navigator !== "undefined"
                    ? navigator.userAgent.slice(0, 160)
                    : undefined
              });
            }
          }
        } catch {
          // Local notification fallback still active
        }
      }

      pushToast(
        perm === "granted"
          ? "Post-visit review notifications enabled!"
          : "In-app review prompts enabled (allow browser notifications to get desktop/mobile alerts)."
      );
    } finally {
      reviewAlertsInFlightRef.current = false;
    }
  }, [reviewAlertsEnabled, convex, persistUserStorage, pushToast]);

  const handlePreviewReviewPrompt = useCallback(() => {
    const unreviewedVisited = Object.values(triedMap).find(
      (e) => !isVenueReviewed(e)
    );
    const unvisitedIntent = allIntents.find((i) => !triedMap[i.venueId]);
    const candidateId =
      unreviewedVisited?.venueId ||
      unvisitedIntent?.venueId ||
      forYouRecommendations[0]?.venue.id ||
      nonHqVenues[0]?.id;
    if (!candidateId) return;
    const now = Date.now();
    const next = enqueueTestPrompt(visitPromptStoreRef.current, candidateId, now);
    visitPromptStoreRef.current = next;
    setVisitPromptStore(next);
    persistUserStorage("wg_visit_prompts", next);
    setPromptTick(now);
    const targetName =
      venues.find((v) => v.id === candidateId)?.name || "this spot";
    pushToast(`Review prompt queued for ${targetName}`);
  }, [
    triedMap,
    allIntents,
    forYouRecommendations,
    nonHqVenues,
    venues,
    persistUserStorage,
    pushToast
  ]);

  useEffect(() => {
    if (
      !reviewAlertsEnabled ||
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    ) {
      return;
    }
    const nextUnnotified = duePrompts.find((p) => !p.notifiedAt);
    if (!nextUnnotified) return;
    const venue = venues.find((v) => v.id === nextUnnotified.venueId);
    if (!venue) return;

    const updated = markPromptNotified(visitPromptStoreRef.current, venue.id, Date.now());
    visitPromptStoreRef.current = updated;
    setVisitPromptStore(updated);
    persistUserStorage("wg_visit_prompts", updated);

    try {
      const body =
        nextUnnotified.trigger === "gps_departed"
          ? `Looks like you just left ${venue.name}. Tap to rate it & share whether you'd go again.`
          : nextUnnotified.trigger === "post_checkin"
            ? `Finished at ${venue.name}? Add a quick star rating, photo & dining note.`
            : nextUnnotified.trigger === "post_booking"
              ? `Your reservation at ${venue.name} should be wrapping up — tap to rate your meal.`
              : `Did you end up visiting ${venue.name}? Rate it to sharpen your Taste Profile.`;
      const options = {
        body,
        icon: "/icon-192.png",
        badge: "/icon-192.png",
        tag: `wg-review-${venue.id}`,
        data: { venueId: venue.id }
      };
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        void navigator.serviceWorker
          .getRegistration()
          .then((reg) => {
            if (reg && typeof reg.showNotification === "function") {
              return reg.showNotification(`How was ${venue.name}?`, options);
            }
            const notif = new Notification(`How was ${venue.name}?`, options);
            notif.onclick = () => {
              window.focus();
              handleOpenReviewPrompt(venue.id);
              notif.close();
            };
          })
          .catch(() => {
            const notif = new Notification(`How was ${venue.name}?`, options);
            notif.onclick = () => {
              window.focus();
              handleOpenReviewPrompt(venue.id);
              notif.close();
            };
          });
      } else {
        const notif = new Notification(`How was ${venue.name}?`, options);
        notif.onclick = () => {
          window.focus();
          handleOpenReviewPrompt(venue.id);
          notif.close();
        };
      }
    } catch {
      // Ignore browser notification construction restrictions
    }
  }, [
    reviewAlertsEnabled,
    duePrompts,
    venues,
    persistUserStorage,
    handleOpenReviewPrompt
  ]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) {
      return;
    }
    if (!swRegisteredRef.current) {
      swRegisteredRef.current = true;
      void navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
    const onSwMessage = (event: MessageEvent) => {
      if (!event.data) return;
      if (
        event.data.type === "OPEN_REVIEW_PROMPT" &&
        typeof event.data.venueId === "string"
      ) {
        handleOpenReviewPrompt(event.data.venueId);
      } else if (
        event.data.type === "OPEN_OFFER_VENUE" &&
        typeof event.data.venueId === "string"
      ) {
        const target = allMultiCityVenues.find(
          (item) => item.id === event.data.venueId
        );
        if (target && target.city !== activeCity) {
          handleSwitchCity(target.city);
        }
        setSelectedCustomVenue(null);
        setSelectedVenueId(event.data.venueId);
        setHighlightedOfferId(
          typeof event.data.offerId === "string" ? event.data.offerId : null
        );
      }
    };
    navigator.serviceWorker.addEventListener("message", onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", onSwMessage);
    };
  }, [handleOpenReviewPrompt, allMultiCityVenues, activeCity, handleSwitchCity]);

  const openNowTotal = useMemo(
    () =>
      venues.filter(
        (v) =>
          v.tier !== "hq" &&
          v.business_status !== "CLOSED_PERMANENTLY" &&
          getCityOpenStatus(v, nowDate).isOpenNow
      ).length,
    [venues, nowDate]
  );

  const multiCitedTotal = useMemo(
    () => nonHqVenues.filter((v) => v.citations >= 2).length,
    [nonHqVenues]
  );

  const ownerOfferVenueIds = useMemo(() => {
    const ids = new Set<string>();
    for (const o of activeCityOffers) {
      ids.add(o.venueId);
    }
    for (const v of nonHqVenues) {
      if (v.ownerOffers && v.ownerOffers.length > 0) {
        ids.add(v.id);
      }
    }
    return ids;
  }, [activeCityOffers, nonHqVenues]);

  const finderRanking = useMemo(() => {
    const finderInput = {
      venues: nonHqVenues,
      query: finderQuery,
      reviewStatsByVenue,
      origin: distanceOrigin,
      gpsActive: Boolean(userLocation || area || office),
      tonightAvailableIds: activeTonightAvail?.availableIds ?? null,
      forYouMap,
      ownerOfferVenueIds,
      now: nowDate
    };
    return rankFoodFinderVenues(finderInput);
  }, [
    nonHqVenues,
    finderQuery,
    reviewStatsByVenue,
    distanceOrigin,
    userLocation,
    activeTonightAvail,
    forYouMap,
    ownerOfferVenueIds,
    nowDate
  ]);

  useEffect(() => {
    return () => {
      if (spinTimerRef.current) {
        clearInterval(spinTimerRef.current);
      }
    };
  }, []);
  const liveUserCoords = radarCoords || userLocation;
  const effectiveOfferSub = convex?.isLive
    ? convex.myOfferSubscription
    : localOfferSub;

  const nearbyActiveOffers = useMemo(() => {
    if (!liveUserCoords) return [];
    return findNearbyOffers(liveUserCoords, activeCityOffers, {
      onlyWithinOfferRadius: true
    });
  }, [liveUserCoords, activeCityOffers]);

  useEffect(() => {
    if (
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    ) {
      return;
    }
    if (!effectiveOfferSub?.enabled && !radarActive) return;
    if (nearbyActiveOffers.length === 0) return;

    const candidate = pickUnnotifiedNearbyOffer(
      nearbyActiveOffers,
      offerNotifiedMapRef.current
    );
    if (!candidate) return;

    const now = Date.now();
    const updatedMap = {
      ...offerNotifiedMapRef.current,
      [candidate.offer.id]: now
    };
    offerNotifiedMapRef.current = updatedMap;
    setOfferNotifiedMap(updatedMap);
    persistUserStorage("wg_offer_notified_v1", updatedMap);

    const distText = formatOfferDistance(candidate.distanceKm);
    const title = `Offer ${distText} away · ${candidate.offer.venueName}`;
    const body = `${candidate.offer.title} · Code: ${candidate.offer.couponCode}`;
    const options = {
      body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag: `offer-${candidate.offer.id}`,
      data: {
        kind: "offer",
        venueId: candidate.offer.venueId,
        offerId: candidate.offer.id,
        url: `/?venue=${encodeURIComponent(candidate.offer.venueId)}&offer=${encodeURIComponent(candidate.offer.id)}`
      }
    };

    try {
      if (typeof navigator !== "undefined" && "serviceWorker" in navigator) {
        void navigator.serviceWorker
          .getRegistration()
          .then((reg) => {
            if (reg && typeof reg.showNotification === "function") {
              return reg.showNotification(title, options);
            }
            const notif = new Notification(title, options);
            notif.onclick = () => {
              window.focus();
              setSelectedCustomVenue(null);
              setSelectedVenueId(candidate.offer.venueId);
              setHighlightedOfferId(candidate.offer.id);
              notif.close();
            };
          })
          .catch(() => {
            const notif = new Notification(title, options);
            notif.onclick = () => {
              window.focus();
              setSelectedCustomVenue(null);
              setSelectedVenueId(candidate.offer.venueId);
              setHighlightedOfferId(candidate.offer.id);
              notif.close();
            };
          });
      } else {
        const notif = new Notification(title, options);
        notif.onclick = () => {
          window.focus();
          setSelectedCustomVenue(null);
          setSelectedVenueId(candidate.offer.venueId);
          setHighlightedOfferId(candidate.offer.id);
          notif.close();
        };
      }
    } catch {
      // Ignore browser notification errors
    }
  }, [
    effectiveOfferSub?.enabled,
    radarActive,
    nearbyActiveOffers,
    persistUserStorage
  ]);

  const handleCopyOfferCode = useCallback(
    (offer: VenueOwnerOffer) => {
      if (typeof navigator !== "undefined" && navigator.clipboard) {
        void navigator.clipboard.writeText(offer.couponCode).catch(() => {});
      }
      void recordIntent(offer.venueId, "deal");
      if (convex?.isLive && !offer.isLocalPreview) {
        void convex.onRecordOfferClick(offer.id);
      } else if (!convex?.isLive) {
        setLocalOwnerOffers((prev) => {
          const next = prev.map((o) =>
            o.id === offer.id
              ? { ...o, redemptionClicks: (o.redemptionClicks ?? 0) + 1 }
              : o
          );
          persistUserStorage("wg_local_offers_v1", next);
          return next;
        });
      }
      pushToast(`Copied ${offer.couponCode} for ${offer.venueName}`);
    },
    [convex, recordIntent, persistUserStorage, pushToast]
  );

  const effectiveOfferLoyalty = useMemo<Record<string, OfferLoyaltyProgress>>(
    () => (convex?.isLive ? convex.myOfferLoyaltyProgress : localOfferLoyalty),
    [convex?.isLive, convex?.myOfferLoyaltyProgress, localOfferLoyalty]
  );

  const handleLogOfferProgress = useCallback(
    async (args: {
      offerId: string;
      mealsDelta?: number;
      spendAmountAud?: number;
      note?: string;
      staffPin?: string;
    }) => {
      if (convex?.isLive) {
        if (!convex.user) {
          setAuthOpen(true);
          throw new Error("Sign in to log meals or spend toward offers.");
        }
        const res = await convex.onLogOfferProgress(args);
        pushToast(
          res.newlyUnlockedCount > 0
            ? "Reward unlocked! Tap Redeem at Counter to claim."
            : "Visit progress logged!"
        );
        return res;
      }

      const offer =
        activeCityOffers.find((o) => o.id === args.offerId) ||
        localOwnerOffers.find((o) => o.id === args.offerId);
      if (!offer || !offer.active) {
        throw new Error("Offer is not active.");
      }

      let verifiedByStaff = false;
      if (offer.staffPinCode) {
        const inputPin = (args.staffPin ?? "").trim().toUpperCase();
        if (!inputPin || inputPin !== offer.staffPinCode.toUpperCase()) {
          throw new Error(
            "Incorrect staff counter PIN — ask your server to verify this visit."
          );
        }
        verifiedByStaff = true;
      }

      const existing = localOfferLoyalty[offer.id];
      const now = Date.now();
      if (
        !verifiedByStaff &&
        existing?.lastStampAt &&
        now - existing.lastStampAt < OFFER_SELF_LOG_COOLDOWN_MS
      ) {
        const mins = Math.max(
          1,
          Math.ceil(
            (OFFER_SELF_LOG_COOLDOWN_MS - (now - existing.lastStampAt)) / 60_000
          )
        );
        throw new Error(
          `Cooldown active: wait ${mins} min before logging another self-reported visit on this offer.`
        );
      }

      const { next, newlyUnlockedCount } = applyOfferProgressLocal(
        existing,
        offer,
        {
          mealsDelta: args.mealsDelta,
          spendAmountAud: args.spendAmountAud,
          note: args.note,
          verifiedByStaff,
          nowMs: now
        }
      );
      const updatedMap = { ...localOfferLoyalty, [offer.id]: next };
      setLocalOfferLoyalty(updatedMap);
      persistUserStorage("wg_offer_loyalty_v1", updatedMap);
      pushToast(
        newlyUnlockedCount > 0
          ? `Reward unlocked for ${offer.venueName}!`
          : `Progress saved for ${offer.venueName}`
      );
      return { ...next, newlyUnlockedCount };
    },
    [
      convex,
      activeCityOffers,
      localOwnerOffers,
      localOfferLoyalty,
      persistUserStorage,
      pushToast
    ]
  );

  const handleRedeemOfferReward = useCallback(
    async (args: { offerId: string; staffPin?: string }) => {
      if (convex?.isLive) {
        if (!convex.user) {
          setAuthOpen(true);
          throw new Error("Sign in to redeem rewards.");
        }
        const res = await convex.onRedeemOfferReward(args);
        pushToast(`Counter pass confirmed: ${res.redemptionPassCode}`);
        return res;
      }

      const offer =
        activeCityOffers.find((o) => o.id === args.offerId) ||
        localOwnerOffers.find((o) => o.id === args.offerId);
      if (!offer || !offer.active) {
        throw new Error("Offer is not active.");
      }
      const existing = localOfferLoyalty[offer.id];
      if (!existing || existing.unlockedRewards < 1) {
        throw new Error(
          "Complete the meal or spend goal first to unlock this reward."
        );
      }
      if (offer.staffPinCode) {
        const inputPin = (args.staffPin ?? "").trim().toUpperCase();
        if (!inputPin || inputPin !== offer.staffPinCode.toUpperCase()) {
          throw new Error(
            "Incorrect staff counter PIN — ask your server to verify redemption."
          );
        }
      }

      const now = Date.now();
      const nextUnlocked = existing.unlockedRewards - 1;
      const nextRedeemed = existing.redeemedCount + 1;
      const updatedProgress: OfferLoyaltyProgress = {
        ...existing,
        unlockedRewards: nextUnlocked,
        redeemedCount: nextRedeemed,
        lastRedeemedAt: now,
        updatedAt: now
      };
      const updatedMap = { ...localOfferLoyalty, [offer.id]: updatedProgress };
      setLocalOfferLoyalty(updatedMap);
      persistUserStorage("wg_offer_loyalty_v1", updatedMap);

      const updatedOffers = localOwnerOffers.map((o) =>
        o.id === offer.id
          ? { ...o, redemptionCount: (o.redemptionCount ?? 0) + 1 }
          : o
      );
      setLocalOwnerOffers(updatedOffers);
      persistUserStorage("wg_local_offers_v1", updatedOffers);

      const redemptionPassCode = `WG-${offer.couponCode.slice(0, 8)}-${String(now).slice(-4)}`;
      pushToast(`Counter pass confirmed: ${redemptionPassCode}`);
      return {
        redeemed: true,
        redemptionPassCode,
        unlockedRewards: nextUnlocked,
        redeemedCount: nextRedeemed,
        redeemedAt: now
      };
    },
    [
      convex,
      activeCityOffers,
      localOwnerOffers,
      localOfferLoyalty,
      persistUserStorage,
      pushToast
    ]
  );

  const handleFinderQueryChange = useCallback((next: FoodFinderQuery) => {
    setFinderQuery(next);
    setRoulettePickId(null);
  }, []);

  const spinRoulette = useCallback(
    (overrideQuery?: FoodFinderQuery) => {
      const activeQuery = overrideQuery ?? finderQuery;
      const overrideInput = {
        venues: nonHqVenues,
        query: activeQuery,
        reviewStatsByVenue,
        origin: distanceOrigin,
        gpsActive: Boolean(userLocation || area || office),
        tonightAvailableIds: activeTonightAvail?.availableIds ?? null,
        forYouMap,
        ownerOfferVenueIds,
        now: nowDate
      };
      const ranking = overrideQuery
        ? rankFoodFinderVenues(overrideInput)
        : finderRanking;
      const pool = ranking.matches;
      if (pool.length === 0) return;

      const finalChoice =
        pickWeightedRouletteVenue(pool, roulettePickId) ?? pool[0];
      const previewPool = pool.slice(0, 8);
      if (spinTimerRef.current) {
        clearInterval(spinTimerRef.current);
        spinTimerRef.current = null;
      }
      const prefersReducedMotion =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (prefersReducedMotion) {
        setSpinning(false);
        setRoulettePickId(finalChoice.venue.id);
        emitInteraction(
          "roulette_spin",
          finalChoice.venue.id,
          activeQuery.feeling
        );
        void recordIntent(finalChoice.venue.id, "roulette");
        return;
      }
      setSpinning(true);
      let step = 0;
      spinTimerRef.current = setInterval(() => {
        step += 1;
        setRoulettePickId(previewPool[step % previewPool.length].venue.id);
        if (step >= 3) {
          if (spinTimerRef.current) {
            clearInterval(spinTimerRef.current);
            spinTimerRef.current = null;
          }
          setSpinning(false);
          setRoulettePickId(finalChoice.venue.id);
          emitInteraction(
            "roulette_spin",
            finalChoice.venue.id,
            activeQuery.feeling
          );
          void recordIntent(finalChoice.venue.id, "roulette");
        }
      }, 70);
    },
    [
      emitInteraction,
      nonHqVenues,
      finderQuery,
      finderRanking,
      roulettePickId,
      reviewStatsByVenue,
      distanceOrigin,
      userLocation,
      activeTonightAvail,
      recordIntent,
      forYouMap,
      ownerOfferVenueIds,
      nowDate
    ]
  );

  const roulettePick = useMemo(
    () => (roulettePickId ? venues.find((v) => v.id === roulettePickId) || null : null),
    [venues, roulettePickId]
  );

  const [finderApplySeq, setFinderApplySeq] = useState(0);
  const handleApplyFinderToAtlas = useCallback(
    (q: FoodFinderQuery, exactCount: number, closestVenueIds?: string[]) => {
      const nextDist = distanceIdToKm(q.distance);
      const nextCraving = feelingToCravingFilter(q.feeling);
      const resolvedClosestIds =
        closestVenueIds ??
        (exactCount === 0
          ? finderRanking.matches.map((m) => m.venue.id)
          : undefined);
      setMapBoundsFilter(null);
      if (exactCount === 0 && resolvedClosestIds && resolvedClosestIds.length > 0) {
        setActiveListVenueIds(resolvedClosestIds);
        setActiveListCustomPlaces([]);
        setActiveShortlistTitle("Decider Closest Picks");
        setFilters({
          ...DEFAULT_FILTERS,
          diningOnly: true
        });
      } else {
        setActiveListVenueIds(null);
        setActiveListCustomPlaces([]);
        setActiveShortlistTitle(null);
        setFilters({
          ...DEFAULT_FILTERS,
          diningOnly: true,
          cuisine: "All",
          craving: nextCraving,
          dealsOnly: q.feeling === "deal",
          whenWindow: q.when,
          openNowOnly: q.when === "now",
          tablesTonightOnly: q.tablesTonightOnly,
          maxDistanceKm: nextDist,
          benchTier: "all",
          minBenchScore: q.minBenchScore,
          maxPrice: q.maxPrice
        });
      }
      const priorityKey: string = q.priority;
      if (priorityKey === "bench") {
        setExploreSort("bench");
      } else if (priorityKey === "closest") {
        setExploreSort("near");
      } else if (priorityKey === "rating") {
        setExploreSort("rating");
      }
      if (q.feeling === "for_you") {
        setExploreView("for_you");
        if (
          q.maxPrice === "$" ||
          q.maxPrice === "$$" ||
          q.maxPrice === "$$$"
        ) {
          setTasteMaxPrice(q.maxPrice);
        } else if (q.maxPrice === "all") {
          setTasteMaxPrice(null);
        }
      }
      emitInteraction(
        "filter_use",
        "food_decider_apply",
        `${q.feeling}:${q.when}:${q.distance}:b${q.minBenchScore}:${q.maxPrice}`
      );
      setFinderApplySeq((n) => n + 1);
    },
    [emitInteraction, finderRanking.matches]
  );

  const filteredNonHq = useMemo(
    () => filteredVenues.filter((v) => v.tier !== "hq"),
    [filteredVenues]
  );
  const sortedFilteredNonHq = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    const hasAnyOpen =
      exploreSort === "bench" &&
      filteredNonHq.some((v) => getCityOpenStatus(v, nowDate).isOpenNow);
    return filteredNonHq
      .map((v) => {
        const rel = venueSearchScore(v, q);
        const distKm = haversineKm(distanceOrigin.lat, distanceOrigin.lng, v.lat, v.lng);
        return {
          venue: v,
          rel,
          conversation: filters.occasion === "business" ? businessRank(v, business?.partySize, office ? distKm : undefined) : 0,
          open: hasAnyOpen ? (getCityOpenStatus(v, nowDate).isOpenNow ? 1 : 0) : 0,
          benchScore: computeBench(v, reviewStatsByVenue[v.id]).score,
          rating: v.google_rating ?? 0,
          distKm
        };
      })
      .sort((a, b) => {
        if (q && b.rel !== a.rel) return b.rel - a.rel;
        if (exploreSort === "rating") {
          return b.rating - a.rating || b.benchScore - a.benchScore;
        }
        if (exploreSort === "near") {
          return a.distKm - b.distKm || a.venue.walk_min - b.venue.walk_min;
        }
        if (a.conversation !== b.conversation) return b.conversation - a.conversation;
        if (hasAnyOpen && b.open !== a.open) return b.open - a.open;
        return b.benchScore - a.benchScore || b.rating - a.rating;
      })
      .map((entry) => entry.venue);
  }, [
    filteredNonHq,
    filters.search,
    filters.occasion,
    business?.partySize,
    office,
    exploreSort,
    nowDate,
    reviewStatsByVenue,
    distanceOrigin
  ]);
  useEffect(() => {
    if (tab !== "timeline" || exploreView !== "time" || !sortedFilteredNonHq.length) return;
    const seen = seenRecommendations.current;
    const fresh = sortedFilteredNonHq.slice(0, 4).filter(venue => !seen.has(venue.city + ":" + venue.id));
    if (!fresh.length) return;
    if (!seen.size) firstResultsAt.current = performance.now();
    fresh.forEach(venue => seen.add(venue.city + ":" + venue.id));
    countResults(fresh);
  }, [tab, exploreView, sortedFilteredNonHq]);
  const businessControls = filters.occasion === "business" && (
    <div className="w-full min-w-0">
      <BusinessDinnerTools key={activeCity} city={activeCity} venues={sortedFilteredNonHq} value={business ?? {}} onChange={next => {
        if (next.office && next.office !== office) setExploreSort("bench");
        setFilters(current => ({ ...current, business: next }));
      }} />
      {office && <p className="pb-2 text-[13px] leading-snug text-ink-2">
        {exploreSort === "bench"
          ? "Best fit favours venues within 800 m of your office. Distances are straight lines."
          : "Distances are straight lines from your office."}
      </p>}
    </div>
  );

  const nonHqMatchingCount = filteredNonHq.length;
  const nonHqMatchingCountRef = useRef(nonHqMatchingCount);
  useEffect(() => {
    nonHqMatchingCountRef.current = nonHqMatchingCount;
  }, [nonHqMatchingCount]);
  useEffect(() => {
    if (finderApplySeq <= 0) return;
    const appliedCount = nonHqMatchingCountRef.current;
    pushToast(
      appliedCount > 0
        ? `Applied Food Decider filters (${appliedCount} spots)`
        : "Applied Food Decider filters to Map & List"
    );
  }, [finderApplySeq, pushToast]);

  const resetAllFilters = useCallback(() => {
    setSearchArea(null);
    setActiveListVenueIds(null);
    setActiveListCustomPlaces([]);
    setActiveShortlistTitle(null);
    setFinderQuery(DEFAULT_FOOD_FINDER_QUERY);
    setRoulettePickId(null);
    setMapBoundsFilter(null);
    setForYouOpenNow(false);
    setTasteDietaryLocks([]);
    setTasteMaxPrice(null);
    setForYouCrewKey(null);
    setForYouNewOnly(false);
    setFilters(DEFAULT_FILTERS);
  }, []);

  const handleCommandFilterChange = useCallback((next: FilterState) => {
    if (!next.openNowOnly) {
      setForYouOpenNow(false);
    }
    if (next.maxPrice === "all") {
      setTasteMaxPrice(null);
    }
    setFilters(next);
  }, []);

  const lastZeroResultSigRef = useRef<string | null>(null);
  useEffect(() => {
    if (tab !== "timeline" && tab !== "map") return;
    if (nonHqMatchingCount > 0) {
      lastZeroResultSigRef.current = null;
      return;
    }
    const sig = `${activeCity}:${filters.search.trim()}:${filters.cuisine}:${filters.dietary}:${filters.openNowOnly}:${filters.tablesTonightOnly}:${filters.dealsOnly}`;
    if (lastZeroResultSigRef.current === sig) return;
    const timer = window.setTimeout(() => {
      lastZeroResultSigRef.current = sig;
      if (sessionStatsRef.current) {
        sessionStatsRef.current.zeroResultHits = Math.min(
          100,
          sessionStatsRef.current.zeroResultHits + 1
        );
        sessionStatsRef.current.lastAction = "filter:zero_results";
      }
      emitInteraction(
        "filter_use",
        "zero_results",
        filters.search.trim()
          ? `search:${filters.search.trim().slice(0, 60)}`
          : `filter:${filters.cuisine}`
      );
    }, 800);
    return () => window.clearTimeout(timer);
  }, [
    tab,
    nonHqMatchingCount,
    activeCity,
    filters.search,
    filters.cuisine,
    filters.dietary,
    filters.openNowOnly,
    filters.tablesTonightOnly,
    filters.dealsOnly,
    emitInteraction
  ]);

  const tzShort = useMemo(() => {
    try {
      const parts = new Intl.DateTimeFormat("en-AU", {
        timeZone: cfg.timezone,
        timeZoneName: "short"
      }).formatToParts(nowDate);
      return parts.find((p) => p.type === "timeZoneName")?.value || "LOCAL";
    } catch {
      return "LOCAL";
    }
  }, [cfg.timezone, nowDate]);

  const timelineBuckets = useMemo(() => {
    const dining = filteredVenues.filter(
      (v) => v.tier !== "hq" && v.tier !== "precinct"
    );
    const sortByHeroRank = (a: Venue, b: Venue) => {
      const photoDiff =
        Number(Boolean(b.thumbnail)) - Number(Boolean(a.thumbnail));
      if (photoDiff !== 0) return photoDiff;
      const scoreDiff =
        computeBench(b, reviewStatsByVenue[b.id]).score -
        computeBench(a, reviewStatsByVenue[a.id]).score;
      if (scoreDiff !== 0) return scoreDiff;
      const ratingDiff = (b.google_rating ?? 0) - (a.google_rating ?? 0);
      if (ratingDiff !== 0) return ratingDiff;
      return (b.citations ?? 0) - (a.citations ?? 0);
    };
    const sortOpenFirst = (items: Venue[]) => {
      if (filters.openNowOnly) {
        const open: Venue[] = [];
        const closed: Venue[] = [];
        for (const v of items) {
          if (getCityOpenStatus(v, nowDate).isOpenNow) open.push(v);
          else closed.push(v);
        }
        open.sort(sortByHeroRank);
        closed.sort(sortByHeroRank);
        return [...open, ...closed];
      }
      const tier1OpenPhotoHero: Venue[] = [];
      const tier2PhotoOpen: Venue[] = [];
      const tier2PhotoClosed: Venue[] = [];
      const tier3NoPhotoOpen: Venue[] = [];
      const tier3NoPhotoClosed: Venue[] = [];
      for (const v of items) {
        const isOpen = getCityOpenStatus(v, nowDate).isOpenNow;
        const hasPhoto = Boolean(v.thumbnail);
        const benchScore = computeBench(v, reviewStatsByVenue[v.id]).score;
        if (hasPhoto) {
          if (isOpen && benchScore >= 65) {
            tier1OpenPhotoHero.push(v);
          } else if (isOpen) {
            tier2PhotoOpen.push(v);
          } else {
            tier2PhotoClosed.push(v);
          }
        } else if (isOpen) {
          tier3NoPhotoOpen.push(v);
        } else {
          tier3NoPhotoClosed.push(v);
        }
      }
      tier1OpenPhotoHero.sort(sortByHeroRank);
      tier2PhotoOpen.sort(sortByHeroRank);
      tier2PhotoClosed.sort(sortByHeroRank);
      tier3NoPhotoOpen.sort(sortByHeroRank);
      tier3NoPhotoClosed.sort(sortByHeroRank);
      return [
        ...tier1OpenPhotoHero,
        ...tier2PhotoOpen,
        ...tier2PhotoClosed,
        ...tier3NoPhotoOpen,
        ...tier3NoPhotoClosed
      ];
    };
    const isOutdoorOrSight = (v: Venue) =>
      v.cuisine === "Beaches & Ocean Pools" ||
      v.cuisine === "Walks & Sights" ||
      v.category === "Beaches & Ocean Pools" ||
      v.category === "Walks & Sights";
    const buildBucket = (
      id: string,
      timeTag: string,
      title: string,
      subtitle: string,
      allItems: Venue[]
    ) => ({
      id,
      timeTag,
      title,
      subtitle,
      items: allItems.slice(0, 6),
      allItems,
      totalCount: allItems.length
    });

    const getWalkMins = (v: Venue) =>
      userLocation || area || office
        ? Math.round(
            haversineKm(distanceOrigin.lat, distanceOrigin.lng, v.lat, v.lng) *
              12.5
          )
        : v.walk_min;

    const morningItems = dining.filter(
      (v) =>
        v.cuisine === "Coffee & Brunch" ||
        v.cuisine === "Bakery & Croissants"
    );
    const baseLunchItems = dining.filter(
      (v) =>
        getWalkMins(v) <= 18 &&
        v.cuisine !== "Coffee & Brunch" &&
        v.cuisine !== "Bakery & Croissants" &&
        v.cuisine !== "Gelato & Desserts" &&
        v.cuisine !== "Pubs & Wine Bars" &&
        !isOutdoorOrSight(v)
    );
    const baseDinnerItems = dining.filter(
      (v) =>
        v.cuisine === "Dining" ||
        v.cuisine === "Burgers & Casual" ||
        v.cuisine === "Steakhouse & Grill" ||
        v.cuisine === "French & Italian" ||
        v.cuisine === "Chinese & Cantonese" ||
        v.cuisine === "Korean" ||
        v.cuisine === "Japanese" ||
        v.cuisine === "Malaysian & SE Asian" ||
        v.cuisine === "Seafood & Oysters" ||
        v.cuisine === "Vietnamese"
    );
    const lateItems = dining.filter(
      (v) =>
        !isOutdoorOrSight(v) &&
        (v.cuisine === "Gelato & Desserts" ||
          v.cuisine === "Pubs & Wine Bars" ||
          isVenueOpenForWhen(v, "late", nowDate).open)
    );
    const outdoorItems = dining.filter(isOutdoorOrSight);

    const matchedBucketVenueIds = new Set<string>();
    for (const group of [
      morningItems,
      baseLunchItems,
      baseDinnerItems,
      lateItems,
      outdoorItems
    ]) {
      for (const v of group) {
        matchedBucketVenueIds.add(v.id);
      }
    }

    const extraLunchItems: Venue[] = [];
    const extraDinnerItems: Venue[] = [];
    for (const v of dining) {
      if (matchedBucketVenueIds.has(v.id)) continue;
      const openTonight = isVenueOpenForWhen(v, "tonight", nowDate).open;
      const openLunch = isVenueOpenForWhen(v, "lunch", nowDate).open;
      if (openTonight || !openLunch) {
        extraDinnerItems.push(v);
      } else {
        extraLunchItems.push(v);
      }
    }

    const buckets = [
      buildBucket(
        "morning",
        `07:00 – 11:00 ${tzShort}`,
        "Morning Coffee, Bakeries & Brunch",
        `Roasters, flaky croissants & early brunch near ${originLabel}`,
        sortOpenFirst(morningItems)
      ),
      buildBucket(
        "lunch",
        `11:30 – 15:30 ${tzShort}`,
        `Quick Lunch Walk (<18 min from ${originLabel})`,
        "Fast dumplings, pork rolls, laksa, and fresh seafood",
        sortOpenFirst([...baseLunchItems, ...extraLunchItems])
      ),
      ...(sydneyHourNow >= 15.0 && sydneyHourNow < 17.5
        ? [
            buildBucket(
              "afternoon",
              `15:00 – 17:30 ${tzShort}`,
              "Likely open this afternoon",
              "Based on estimated hours. Check with the venue before heading out.",
              sortOpenFirst(
                dining.filter(
                  (v) =>
                    !isOutdoorOrSight(v) &&
                    getCityOpenStatus(v, nowDate).isOpenNow
                )
              )
            )
          ]
        : []),
      buildBucket(
        "dinner",
        `17:30 – 22:30 ${tzShort}`,
        "Dinner, Steakhouses & Group Banquets",
        "Book-ahead icons and First Table 50% off early sittings",
        sortOpenFirst([...baseDinnerItems, ...extraDinnerItems])
      ),
      buildBucket(
        "late",
        `21:00 – LATE ${tzShort}`,
        "Late-Night Dining, Bars & Desserts",
        "Late-open kitchens, sweet runs, and basement cocktail dens",
        sortOpenFirst(lateItems)
      ),
      buildBucket(
        "beaches-walks",
        "DAY OFF · SUNRISE TO SUNSET",
        "Beaches, Ocean Pools & Coastal Walks",
        `Skip the CBD: ocean swims, coastal coves & scenic walks in ${cfg.name}`,
        sortOpenFirst(outdoorItems)
      )
    ].filter((b) => b.items.length > 0);

    const priorityOrder =
      sydneyHourNow >= 5 && sydneyHourNow < 11
        ? ["morning", "lunch", "dinner", "late", "beaches-walks"]
        : sydneyHourNow >= 11 && sydneyHourNow < 15.0
          ? ["lunch", "dinner", "morning", "late", "beaches-walks"]
          : sydneyHourNow >= 15.0 && sydneyHourNow < 17.5
            ? [
                "afternoon",
                "dinner",
                "late",
                "lunch",
                "morning",
                "beaches-walks"
              ]
            : sydneyHourNow >= 17.5 && sydneyHourNow < 21.5
              ? ["dinner", "late", "lunch", "morning", "beaches-walks"]
              : ["late", "dinner", "morning", "lunch", "beaches-walks"];

    return [...buckets].sort(
      (a, b) => priorityOrder.indexOf(a.id) - priorityOrder.indexOf(b.id)
    );
  }, [
    filteredVenues,
    filters.openNowOnly,
    cfg.hubShort,
    cfg.name,
    tzShort,
    userLocation,
    area,
    office,
    originLabel,
    distanceOrigin,
    liveAreaLabel,
    sydneyHourNow,
    nowDate,
    reviewStatsByVenue
  ]);

  const azGroups = useMemo(() => {
    if (exploreView !== "az") return { entries: [], present: new Set<string>(), total: 0 };
    const sorted = [...filteredVenues]
      .filter((v) => v.tier !== "hq")
      .sort((a, b) => a.name.localeCompare(b.name));
    const map = new Map<string, Venue[]>();
    const present = new Set<string>();
    sorted.forEach((v) => {
      const ch = v.name.replace(/^[^A-Za-z]+/, "").charAt(0).toUpperCase();
      const key = /[A-Z]/.test(ch) ? ch : "#";
      present.add(key);
      if (azLetter !== "All" && key !== azLetter) return;
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(v);
    });
    return { entries: Array.from(map.entries()), present, total: sorted.length };
  }, [filteredVenues, azLetter, exploreView]);

  const mapVenues = useMemo(() => {
    const scoped =
      mapScope === "saved"
        ? filteredVenues.filter(
            (v) => v.tier === "hq" || (savedIds.has(v.id) && !triedMap[v.id])
          )
        : mapScope === "been"
          ? filteredVenues.filter(
              (v) => v.tier === "hq" || Boolean(triedMap[v.id])
            )
          : filteredVenues;
    if (!mapBoundsFilter) return scoped;
    return scoped.filter(
      (v) =>
        v.tier === "hq" ||
        (v.lat >= mapBoundsFilter.south &&
          v.lat <= mapBoundsFilter.north &&
          v.lng >= mapBoundsFilter.west &&
          v.lng <= mapBoundsFilter.east)
    );
  }, [filteredVenues, mapScope, savedIds, triedMap, mapBoundsFilter]);

  const sortedMapSideSpots = useMemo(() => {
    const list = [...mapVenues].filter((v) => v.tier !== "hq");
    const hasAnyOpen =
      mapSideSort === "bench" &&
      list.some((v) => getCityOpenStatus(v, nowDate).isOpenNow);
    return list.sort((a, b) => {
      if (mapSideSort === "rating") {
        return (
          (b.google_rating ?? 0) - (a.google_rating ?? 0) ||
          computeBench(b, reviewStatsByVenue[b.id]).score -
            computeBench(a, reviewStatsByVenue[a.id]).score
        );
      }
      if (mapSideSort === "nearest") {
        const da = haversineKm(
          distanceOrigin.lat,
          distanceOrigin.lng,
          a.lat,
          a.lng
        );
        const db = haversineKm(
          distanceOrigin.lat,
          distanceOrigin.lng,
          b.lat,
          b.lng
        );
        return da - db || a.walk_min - b.walk_min;
      }
      if (hasAnyOpen) {
        const aOpen = getCityOpenStatus(a, nowDate).isOpenNow ? 1 : 0;
        const bOpen = getCityOpenStatus(b, nowDate).isOpenNow ? 1 : 0;
        if (bOpen !== aOpen) return bOpen - aOpen;
      }
      return (
        computeBench(b, reviewStatsByVenue[b.id]).score -
          computeBench(a, reviewStatsByVenue[a.id]).score ||
        (b.google_rating ?? 0) - (a.google_rating ?? 0)
      );
    });
  }, [mapVenues, mapSideSort, reviewStatsByVenue, distanceOrigin, nowDate]);

  const mapSideSpots = useMemo(
    () => sortedMapSideSpots.slice(0, mapSidebarLimit),
    [sortedMapSideSpots, mapSidebarLimit]
  );

  useEffect(() => {
    const rafId = requestAnimationFrame(() => {
      syncExploreAsideScrollFade();
      syncMapSideScrollFade();
    });
    return () => cancelAnimationFrame(rafId);
  }, [
    tab,
    isDesktopLg,
    mapSideSpots.length,
    finderRanking.matches.length,
    syncExploreAsideScrollFade,
    syncMapSideScrollFade
  ]);

  const mapSideRowMetrics = useMemo(() => {
    return mapSideSpots.map((v) => {
      const bench = computeBench(v, reviewStatsByVenue[v.id]);
      const openStatus = getCityOpenStatus(v, nowDate);
      const priceLabel = v.price?.trim() || inferVenuePriceTier(v).tier;
      const distKm = haversineKm(
        distanceOrigin.lat,
        distanceOrigin.lng,
        v.lat,
        v.lng
      );
      const dist =
        distKm < 1 ? `${Math.round(distKm * 1000)}m` : `${distKm.toFixed(1)} km`;
      const walkMin = Math.max(1, Math.round(distKm * 12.5));
      const metaLine = [
        priceLabel,
        typeof v.google_rating === "number"
          ? `★ ${v.google_rating.toFixed(1)}`
          : null,
        dist,
        `~${walkMin}m walk`
      ]
        .filter(Boolean)
        .join(" · ");
      return { venue: v, bench, openStatus, metaLine };
    });
  }, [mapSideSpots, reviewStatsByVenue, nowDate, distanceOrigin]);

  const passportBadgeCount = useMemo(() => {
    const venueMap = new Set(venues.map((v) => v.id));
    const unique = new Set<string>();
    savedIds.forEach((id) => {
      if (venueMap.has(id)) unique.add(id);
    });
    Object.keys(triedMap).forEach((id) => {
      if (venueMap.has(id)) unique.add(id);
    });
    return unique.size;
  }, [venues, savedIds, triedMap]);
  const effectiveNavTab: TabId =
    tab === "bench" || tab === "social" || tab === "deals" ? "timeline" : tab;

  const navItems = dinerNavigation(passportBadgeCount);
  const nextOpenTable = meetups.find(m => !m.isOfficialSideEvent && m.seatsTotal > m.rsvpCount);

  // Update sliding indicator position on tab switch & resize
  const syncIndicator = useCallback(() => {
    const el = navBtnRefs.current[effectiveNavTab];
    if (!el || !el.offsetWidth) return;
    const nextLeft = el.offsetLeft;
    const nextWidth = el.offsetWidth;
    setIndicatorStyle((prev) =>
      prev.left === nextLeft && prev.width === nextWidth
        ? prev
        : { left: nextLeft, width: nextWidth }
    );
  }, [effectiveNavTab]);

  useEffect(() => {
    syncIndicator();
    const wrap = navWrapRef.current;
    if (!wrap || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(syncIndicator);
    ro.observe(wrap);
    window.addEventListener("resize", syncIndicator);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", syncIndicator);
    };
  }, [syncIndicator, filteredVenues.length, passportBadgeCount]);

  const selectNavTab = (nextTab: TabId, opts?: { preserveList?: boolean }) => {
    if (!opts?.preserveList) {
      setActiveListVenueIds(null);
      setActiveListCustomPlaces([]);
      setActiveShortlistTitle(null);
      if (tab === "map" && nextTab !== "map") {
        setFilters((f) =>
          f.savedOnly || f.triedOnly
            ? { ...f, savedOnly: false, triedOnly: false }
            : f
        );
      }
    }
    setTab(nextTab);
    emitInteraction("tab_switch", nextTab, nextTab);
    if (typeof window !== "undefined") {
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  };
  const handleSwitchView = selectNavTab;

  // Global Cmd+K / / Command Palette shortcut
  const cmdOptions = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    const actions = [
      {
        id: "act-wheel",
        title: "Open Food Spin Wheel (Friends & Within 5 km)",
        sub: "Add friends' choices or spin verified spots within 5 km",
        kind: "RUN" as const,
        run: () => openSpinWheel("nearby", 5)
      },
      {
        id: "act-spin",
        title: "Spin a Quick Pick (Instant Roulette)",
        sub: "Instant recommendation for right now",
        kind: "RUN" as const,
        run: () => {
          setTab("timeline");
          spinRoulette();
        }
      },
      {
        id: "act-open",
        title: `Filter: Open Right Now in ${cfg.name}`,
        sub: "Toggle live open hours filter",
        kind: "RUN" as const,
        run: () => {
          setFilters((f) => {
            const nextOpenNow = !f.openNowOnly;
            return {
              ...f,
              openNowOnly: nextOpenNow,
              whenWindow:
                !nextOpenNow && f.whenWindow === "now" ? "anytime" : f.whenWindow
            };
          });
          setTab("timeline");
        }
      },
      {
        id: "act-tonight",
        title: `Filter: Tables Available Tonight in ${cfg.name}`,
        sub: "Check live SevenRooms evening openings across venues",
        kind: "RUN" as const,
        run: () => {
          setFilters((f) => ({ ...f, tablesTonightOnly: !f.tablesTonightOnly }));
          setTab("timeline");
        }
      },
      {
        id: "act-map",
        title: "Open Full-Screen Cluster Map",
        sub:
          activeCity === "melbourne"
            ? "Vector map across CBD, Fitzroy, Collingwood & Carlton"
            : "Vector map across CBD, Haymarket & Surry Hills",
        kind: "RUN" as const,
        run: () => setTab("map")
      },
      {
        id: "act-bench",
        title: "Open RestaurantBench Leaderboard",
        sub: "Top 0–100 composite scores",
        kind: "RUN" as const,
        run: () => setTab("bench")
      },
      {
        id: "act-graph",
        title: "Open Dining Knowledge Graph",
        sub: "Explore people, creators, lists, visited web & place types",
        kind: "RUN" as const,
        run: () => {
          setListsSubView("graph");
          setTab("lists");
        }
      },
      {
        id: "act-cal",
        title: "Sync .ics Calendar",
        sub: "Check Free / Conflict against NeurIPS sessions",
        kind: "RUN" as const,
        run: () => setCalendarOpen(true)
      },
      {
        id: "act-feedback",
        title: "Send Feedback / Report a Bug",
        sub: "Files a review PR and notifies the maintainer",
        kind: "RUN" as const,
        run: () => openFeedbackModal({ category: "bug" })
      }
    ];
    const vList = venues
      .filter((v) => v.tier !== "hq")
      .filter((v) => {
        if (!q) return v.tier === "top10";
        return `${v.name} ${v.cuisine} ${v.neighborhood}`
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 8)
      .map((v) => ({
        id: v.id,
        title: v.name,
        sub: `${v.cuisine} · ${v.neighborhood} · Bench ${computeBench(v, reviewStatsByVenue[v.id]).score}`,
        kind: "OPEN" as const,
        run: () => setSelectedVenueId(v.id)
      }));
    const aList = actions.filter(
      (a) =>
        !q ||
        a.title.toLowerCase().includes(q) ||
        a.sub.toLowerCase().includes(q)
    );
    return [...vList, ...aList].slice(0, 10);
  }, [cmdQuery, venues, spinRoulette, reviewStatsByVenue, openFeedbackModal, cfg.name, activeCity, openSpinWheel]);

  useEffect(() => {
    setCmdIndex(0);
  }, [cmdQuery, cmdOpen]);

  useEffect(() => {
    const anyModalOpen =
      authOpen ||
      importOpen ||
      calendarOpen ||
      submitSpotOpen ||
      cityModalOpen ||
      feedbackOpen;
    const onKey = (e: KeyboardEvent) => {
      if (anyModalOpen || hasOpenModal()) return;
      const activeEl =
        document.activeElement instanceof HTMLElement
          ? document.activeElement
          : null;
      const activeTag = (activeEl?.tagName || "").toUpperCase();
      const isEditingControl =
        activeTag === "INPUT" ||
        activeTag === "TEXTAREA" ||
        activeTag === "SELECT" ||
        Boolean(activeEl?.isContentEditable);
      if (isEditingControl) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdQuery("");
        setCmdOpen(true);
      } else if (e.key === "/") {
        e.preventDefault();
        setCmdQuery("");
        setCmdOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cmdOpen, authOpen, importOpen, calendarOpen, submitSpotOpen, cityModalOpen, feedbackOpen]);

  const handleInstaHost = useCallback((v: Venue) => {
    setSelectedVenueId(null);
    setHostTablePreset(null);
    setHostTargetVenue(v);
    setSocialSub("meetups");
    setTab("social");
  }, []);

  const handleHostTableFromList = useCallback(
    (list: UserListItem, preferredVenue?: Venue) => {
      const lookupPools = [
        ...venues,
        ...datasetsByCity.sydney.venues,
        ...datasetsByCity.melbourne.venues
      ];
      const byId = new Map<string, Venue>();
      for (const v of lookupPools) {
        if (!byId.has(v.id)) byId.set(v.id, v);
      }

      let target = preferredVenue;
      if (!target) {
        let bestScore = -Infinity;
        for (const vid of list.venueIds) {
          const candidate = byId.get(vid);
          if (!candidate || candidate.tier === "hq" || candidate.tier === "precinct") {
            continue;
          }
          const score = list.spotVotes?.[vid]?.score ?? 0;
          if (!target || score > bestScore) {
            target = candidate;
            bestScore = score;
          }
        }
      }

      if (!target) {
        pushToast("Add at least one Atlas restaurant to host a table.");
        return;
      }

      const bookingMode: HostTablePreset["bookingMode"] =
        target.deal?.platforms.includes("first_table")
          ? "host_first_table"
          : target.deal?.platforms.includes("eatclub")
            ? "host_eatclub"
            : "standard";

      const mustGoCount = list.spotVotes?.[target.id]?.mustGo ?? 0;
      const voteNote = mustGoCount > 0 ? ` (${mustGoCount} Must-Go votes)` : "";
      const preset: HostTablePreset = {
        venue: target,
        title: `Group Table: ${list.title}`.slice(0, 80),
        seats: 6,
        bookingMode,
        description: `Hosting from "${list.title}"${voteNote}. ${list.description}`.slice(
          0,
          280
        )
      };

      setCollabModalListId(null);
      setSelectedVenueId(null);
      setHostTargetVenue(target);
      setHostTablePreset(preset);
      setSocialSub("meetups");
      setTab("social");
    },
    [venues, datasetsByCity, pushToast]
  );

  const handleVoteListSpot = useCallback(
    async ({
      listId,
      spotKey,
      vote,
      note
    }: {
      listId: string;
      spotKey: string;
      vote: SpotVoteChoice | null;
      note?: string;
    }) => {
      if (convex?.isLive && !listId.startsWith("list-")) {
        if (!convex.user) {
          setAuthOpen(true);
          pushToast("Sign in to vote on spots");
          return;
        }
        try {
          await convex.onVoteListSpot({ listId, spotKey, vote, note });
          pushToast(
            vote === "must_go"
              ? "Voted Must-Go"
              : vote === "maybe"
                ? "Voted Maybe"
                : vote === "pass"
                  ? "Voted Pass"
                  : "Cleared your spot vote"
          );
        } catch (err) {
          pushToast(
            err instanceof Error ? err.message : "Could not save spot vote"
          );
        }
        return;
      }

      const meHandle = user?.handle || "@you";
      const meName = user?.displayName || `${cfg.name} Diner`;
      const deltaFor = (v?: SpotVoteChoice) =>
        v === "must_go" ? { mg: 1, mb: 0, ps: 0 } : v === "maybe" ? { mg: 0, mb: 1, ps: 0 } : v === "pass" ? { mg: 0, mb: 0, ps: 1 } : { mg: 0, mb: 0, ps: 0 };

      const updated = localLists.map((item) => {
        if (item.id !== listId) return item;
        const nextVotes: Record<string, SpotVoteSummary> = {
          ...(item.spotVotes ?? {})
        };
        const cur = nextVotes[spotKey] ?? {
          mustGo: 0,
          maybe: 0,
          pass: 0,
          score: 0,
          notes: []
        };
        const prevD = deltaFor(cur.myVote);
        const nextD = deltaFor(vote ?? undefined);
        const mustGo = Math.max(0, cur.mustGo - prevD.mg + nextD.mg);
        const maybe = Math.max(0, cur.maybe - prevD.mb + nextD.mb);
        const pass = Math.max(0, cur.pass - prevD.ps + nextD.ps);
        const score = mustGo * 3 + maybe - pass * 2;
        const cleanNote = note?.trim() ? note.trim().slice(0, 120) : undefined;
        const filteredNotes = (cur.notes ?? []).filter((n) => n.handle !== meHandle);
        if (vote && cleanNote) {
          filteredNotes.unshift({
            handle: meHandle,
            displayName: meName,
            vote,
            note: cleanNote
          });
        }
        if (mustGo + maybe + pass === 0) {
          delete nextVotes[spotKey];
        } else {
          nextVotes[spotKey] = {
            mustGo,
            maybe,
            pass,
            score,
            ...(vote ? { myVote: vote } : {}),
            ...(vote && cleanNote ? { myNote: cleanNote } : {}),
            notes: filteredNotes.slice(0, 8)
          };
        }
        return {
          ...item,
          spotVotes: nextVotes,
          lastEditedByHandle: meHandle,
          lastEditedAtLabel: "Just now"
        };
      });
      setLocalLists(updated);
      persistUserStorage("wg_lists", updated);
      pushToast(
        vote === "must_go"
          ? "Voted Must-Go"
          : vote === "maybe"
            ? "Voted Maybe"
            : vote === "pass"
              ? "Voted Pass"
              : "Cleared your spot vote"
      );
    },
    [convex, localLists, user, cfg.name, persistUserStorage, pushToast]
  );

  const handleTogglePushAlerts = useCallback(async () => {
    if (pushAlertsInFlightRef.current) return;
    if (!convex?.isLive) {
      pushToast("Live sync is required for lock-screen table alerts");
      return;
    }
    if (!convex.user) {
      setAuthOpen(true);
      pushToast("Sign in to turn on lock-screen table alerts");
      return;
    }
    if (!convex.vapidPublicKey) {
      pushToast("Push alerts are still finishing setup");
      return;
    }
    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("PushManager" in window) ||
      !("Notification" in window)
    ) {
      const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent || "");
      pushToast(
        isIos
          ? "On iPhone, tap Share -> Add to Home Screen first to enable lock-screen alerts."
          : "This browser does not support Web Push notifications."
      );
      return;
    }

    pushAlertsInFlightRef.current = true;
    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();
      if (convex.pushEnabled && existing) {
        const ep = existing.endpoint;
        await existing.unsubscribe();
        await convex.onRemovePushSubscription(ep);
        pushToast("Turned off lock-screen table alerts");
        return;
      }

      const perm =
        Notification.permission === "granted"
          ? "granted"
          : await Notification.requestPermission();
      if (perm !== "granted") {
        pushToast("Notifications were blocked in browser settings");
        return;
      }

      const padding = "=".repeat((4 - (convex.vapidPublicKey.length % 4)) % 4);
      const b64 = (convex.vapidPublicKey + padding)
        .replace(/-/g, "+")
        .replace(/_/g, "/");
      const raw = atob(b64);
      const appServerKey = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i += 1) {
        appServerKey[i] = raw.charCodeAt(i);
      }

      const sub =
        existing ||
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: appServerKey
        }));
      const json = sub.toJSON();
      if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) {
        throw new Error("Browser returned an incomplete push subscription.");
      }
      await convex.onSavePushSubscription({
        endpoint: json.endpoint,
        p256dh: json.keys.p256dh,
        auth: json.keys.auth,
        userAgent: navigator.userAgent?.slice(0, 160)
      });
      pushToast("Lock-screen table alerts enabled!");
    } catch (err) {
      pushToast(
        err instanceof Error
          ? err.message
          : "Could not enable lock-screen alerts"
      );
    } finally {
      pushAlertsInFlightRef.current = false;
    }
  }, [convex, pushToast]);

  const getDistanceLabel = (v: Venue) => {
    const km = haversineKm(distanceOrigin.lat, distanceOrigin.lng, v.lat, v.lng);
    return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)} km`;
  };

  const countWithin5Km = useMemo(
    () =>
      nonHqVenues.filter(
        (v) =>
          v.business_status !== "CLOSED_PERMANENTLY" &&
          haversineKm(distanceOrigin.lat, distanceOrigin.lng, v.lat, v.lng) <= 5
      ).length,
    [nonHqVenues, distanceOrigin]
  );

  const otherCitySearchMatches = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    if (!q) return { city: null as CitySlug | null, count: 0 };
    const otherCity: CitySlug = activeCity === "sydney" ? "melbourne" : "sydney";
    const list = datasetsByCity[otherCity]?.venues || [];
    const count = list.filter((v) => {
      if (v.tier === "hq" || v.business_status === "CLOSED_PERMANENTLY") {
        return false;
      }
      return venueSearchScore(v, q) > 0;
    }).length;
    return { city: otherCity, count };
  }, [filters.search, activeCity, datasetsByCity]);

  const uncoveredMapNotice = useMemo(() => {
    if (!userLocation || !locationCoverage || locationCoverage.status === "covered") {
      return null;
    }
    const areaLabel = liveAreaLabel || locationCoverage.fallbackAreaLabel;
    const nearestCity = locationCoverage.nearestVenue?.city || activeCity;
    const nearestCityName = CITY_CONFIGS[nearestCity].name;
    const nearestDistKm =
      locationCoverage.nearestVenue?.distKm ??
      Math.round(
        haversineKm(
          userLocation.lat,
          userLocation.lng,
          cfg.center.lat,
          cfg.center.lng
        )
      );
    return {
      areaLabel,
      status: locationCoverage.status,
      nearestDistKm,
      nearestCityName,
      onRequestArea: () =>
        openRequestAreaModal(areaLabel, locationCoverage.matchedExpansionSlug),
      onJumpToCity: () => {
        setUserLocation(null);
        setLiveAreaLabel(null);
        setLocationCoverage(null);
        setFilters((f) => ({ ...f, maxDistanceKm: null }));
        if (nearestCity !== activeCity) {
          handleSwitchCity(nearestCity);
        }
      }
    };
  }, [
    userLocation,
    locationCoverage,
    liveAreaLabel,
    activeCity,
    cfg.center.lat,
    cfg.center.lng,
    openRequestAreaModal,
    handleSwitchCity
  ]);

  const handleShareNearMe = async () => {
    const buildAndShare = async (lat: number, lng: number, isGps: boolean) => {
      const dining = venues.filter(
        (v) => v.tier !== "hq" && v.tier !== "precinct"
      );
      let closestArea = cfg.defaultNeighborhood;
      let bestDist = Infinity;
      for (const v of dining) {
        const d = haversineKm(lat, lng, v.lat, v.lng);
        if (d < bestDist) {
          bestDist = d;
          closestArea = v.neighborhood;
        }
      }
      const qs = new URLSearchParams();
      if (activeCity !== "sydney") {
        qs.set("city", activeCity);
      }
      if (isGps) {
        qs.set("lat", lat.toFixed(4));
        qs.set("lng", lng.toFixed(4));
      }
      qs.set("area", closestArea);
      if (filters.cuisine !== "All") {
        qs.set("cuisine", filters.cuisine);
      }
      const basePath = activeCity === "melbourne" ? "/melbourne" : "/";
      const shareUrl = `${window.location.origin}${basePath}?${qs.toString()}`;
      try {
        if (navigator.share) {
          await navigator.share({
            title: `Open near ${closestArea} right now | wheresgood.food`,
            text: `Live open spots near ${closestArea} on wheresgood.food`,
            url: shareUrl
          });
          if (!mountedRef.current) return;
          setShareNearMsg(`Shared ${closestArea} radar!`);
        } else {
          await navigator.clipboard.writeText(shareUrl);
          if (!mountedRef.current) return;
          setShareNearMsg(`Copied ${closestArea} live card link!`);
        }
      } catch (err) {
        if ((err as { name?: string } | null)?.name === "AbortError") {
          return;
        }
        try {
          await navigator.clipboard.writeText(shareUrl);
          if (!mountedRef.current) return;
          setShareNearMsg(`Copied ${closestArea} live card link!`);
        } catch {
          if (!mountedRef.current) return;
          setShareNearMsg(shareUrl);
        }
      }
      if (!mountedRef.current) return;
      if (shareNearTimerRef.current) {
        clearTimeout(shareNearTimerRef.current);
      }
      shareNearTimerRef.current = setTimeout(() => {
        if (!mountedRef.current) return;
        setShareNearMsg(null);
        shareNearTimerRef.current = null;
      }, 3500);
    };

    if (area || userLocation) {
      const point = area || userLocation!;
      await buildAndShare(point.lat, point.lng, true);
      return;
    }

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      const reqSeq = ++shareNearSeqRef.current;
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          if (!mountedRef.current || shareNearSeqRef.current !== reqSeq) return;
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setUserLocation({ lat, lng });
          void buildAndShare(lat, lng, true);
        },
        () => {
          if (!mountedRef.current || shareNearSeqRef.current !== reqSeq) return;
          void buildAndShare(cfg.center.lat, cfg.center.lng, false);
        },
        {
          timeout: 4500
        }
      );
    } else {
      await buildAndShare(cfg.center.lat, cfg.center.lng, false);
    }
  };

  return (
    <div
      data-app-shell="true"
      className="min-h-screen bg-mist text-ink pb-[calc(5.25rem+env(safe-area-inset-bottom))] md:pb-10"
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:rounded-full focus:bg-accent focus:px-4 focus:py-2 focus:text-xs focus:font-bold focus:text-white"
      >
        Skip to main content
      </a>
      {/* Calm B × C Single-Row Desktop / Single-Row Mobile Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-peach/95 dark:bg-mist/95 backdrop-blur-md pt-[env(safe-area-inset-top)]">
        <div className="relative mx-auto max-w-7xl pl-[max(0.375rem,env(safe-area-inset-left))] pr-[max(0.375rem,env(safe-area-inset-right))] min-[375px]:pl-[max(0.625rem,env(safe-area-inset-left))] min-[375px]:pr-[max(0.625rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] py-1.5 sm:py-2 [@media(max-height:500px)]:py-1 flex flex-wrap lg:flex-nowrap items-center justify-between gap-x-1 sm:gap-x-2 gap-y-0.5">
          <div className="w-full flex flex-nowrap items-center justify-between gap-1 min-[375px]:gap-1.5 sm:gap-2">
            <div className="flex flex-nowrap items-center gap-2 flex-1 lg:flex-none min-w-0">
              <button
                type="button"
                onClick={() => {
                  resetAllFilters();
                  selectNavTab("timeline");
                }}
                aria-label="wheresgood.food Home"
                className="flex items-center text-left min-h-[44px] [@media(pointer:fine)]:lg:min-h-[36px] shrink-0"
              >
                <BrandLogo size="sm" />
              </button>

              <button
                type="button"
                aria-haspopup="dialog"
                onClick={() => {
                  setCityModalPrefill(null);
                  setCityModalOpen(true);
                }}
                className="btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] bg-transparent border-0 p-0 rounded-full min-w-[56px] min-[375px]:min-w-[82px] shrink max-w-[96px] min-[375px]:max-w-[116px] sm:min-w-0 sm:max-w-none"
                title="Switch city or vote for the next city edition"
              >
                <span className="inline-flex items-center gap-1 sm:gap-1.5 rounded-full border border-line-strong bg-surface h-9 sm:h-8 px-2 sm:px-3 text-[11.5px] sm:text-xs font-semibold text-ink hover:border-ink transition min-w-0 max-w-full">
                  <svg
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="hidden min-[375px]:block text-accent shrink-0"
                    aria-hidden="true"
                  >
                    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  <span className="truncate">{cfg.name}</span>
                  <span aria-hidden="true" className="text-[10px] text-muted shrink-0">
                    ▾
                  </span>
                </span>
              </button>
            </div>

            {/* 3-Tab Sliding-Indicator Pill Nav (Desktop/Tablet) */}
            <nav
              aria-label="Primary sections"
              className="hidden md:flex items-center justify-center flex-1 min-w-0"
            >
              <div
                ref={navWrapRef}
                className="relative inline-flex items-center gap-0.5 rounded-full border border-line-strong bg-track p-1 no-scrollbar"
              >
                <span
                  aria-hidden="true"
                  style={{
                    width: `${indicatorStyle.width}px`,
                    transform: `translate3d(${indicatorStyle.left}px, 0, 0)`
                  }}
                  className={`absolute top-1 bottom-1 left-0 rounded-full bg-segment-active border border-line-strong shadow-sm pointer-events-none transition-[transform,width,opacity] duration-200 ease-out ${
                    tab === "bench" || tab === "social" || tab === "deals"
                      ? "opacity-0"
                      : "opacity-100"
                  }`}
                />
                {navItems.map((item) => {
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      ref={(el) => {
                        navBtnRefs.current[item.id] = el;
                      }}
                      type="button"
                      aria-current={tab === item.id ? "page" : undefined}
                      onClick={() => {
                        setActiveListVenueIds(null);
                        setActiveListCustomPlaces([]);
                        setActiveShortlistTitle(null);
                        selectNavTab(item.id);
                      }}
                      className={`relative z-10 inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 min-h-[44px] [@media(pointer:fine)]:md:min-h-0 py-1 text-xs font-semibold transition-colors duration-150 ${
                        active ? "text-ink font-bold" : "text-muted hover:text-ink"
                      }`}
                    >
                      <span>{item.label}</span>
                      {item.id === "lists" &&
                        typeof item.count === "number" &&
                        item.count > 0 && (
                          <span
                            className={`font-mono tabular rounded-full px-1.5 text-[10px] border ${
                              active
                                ? "bg-accent-soft text-accent-ink border-accent/25"
                                : "bg-surface text-muted border-line"
                            }`}
                          >
                            {item.count}
                          </span>
                        )}
                    </button>
                  );
                })}
              </div>
            </nav>

            <div className="flex items-center gap-0.5 min-[375px]:gap-1 sm:gap-1.5 shrink-0">
              {duePrompts.length > 0 && (() => {
                const topPromptVenue = venues.find(
                  (v) => v.id === duePrompts[0].venueId
                );
                return (
                  <button
                    type="button"
                    onClick={() => handleOpenReviewPrompt(duePrompts[0].venueId)}
                    title={
                      topPromptVenue
                        ? `Leave a quick review for ${topPromptVenue.name}`
                        : "Pending restaurant review prompt"
                    }
                    className="btn-press hidden sm:inline-flex items-center gap-1 rounded-full border border-honey-border bg-honey-soft px-2.5 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:h-8 text-[11px] font-bold text-honey-ink tabular hover:border-honey"
                  >
                    <span aria-hidden="true">🔔</span> Review ({duePrompts.length})
                  </button>
                );
              })()}
              <button
                type="button"
                onClick={() => setSubmitSpotOpen(true)}
                aria-label={`+ Spot — Submit a missing ${cfg.name} spot`}
                className="btn-press hidden lg:inline-flex shrink-0 items-center rounded-full border border-line bg-surface hover:border-line-strong px-2.5 h-8 min-h-[44px] [@media(pointer:fine)]:lg:min-h-[32px] [@media(pointer:fine)]:lg:h-8 text-[11px] font-semibold text-accent-ink hover:bg-accent-soft transition"
              >
                + Spot
              </button>
              <button
                ref={mobileToolsToggleRef}
                type="button"
                onClick={() => setMobileToolsOpen((o) => !o)}
                aria-label="More header tools"
                aria-expanded={mobileToolsOpen}
                aria-controls="mobile-header-tools"
                className="btn-press inline-flex min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] shrink-0 items-center justify-center rounded-full bg-transparent border-0 p-0"
              >
                <span
                  className={`inline-flex h-9 w-11 sm:h-8 text-xs font-semibold items-center justify-center rounded-full border transition ${
                    mobileToolsOpen
                      ? "border-ink bg-ink text-white"
                      : tab === "bench" || tab === "social" || tab === "deals"
                        ? "border-accent/60 bg-accent-soft text-accent-ink"
                        : "border-line-strong bg-surface text-ink hover:border-ink"
                  }`}
                >
                  More
                </span>
              </button>
              <div className="hidden lg:inline-flex">
                <ThemeToggle />
              </div>
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                aria-label={
                  user
                    ? `${user.displayName} — Account and ${passportBadgeCount} saved places`
                    : "Sign in"
                }
                className="btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] bg-transparent border-0 p-0 rounded-full shrink-0"
              >
                <span className="inline-flex items-center justify-center rounded-full bg-ink px-2 min-[375px]:px-2.5 sm:px-3 h-9 sm:h-8 text-[11.5px] font-semibold text-white hover:bg-ink-2 tabular whitespace-nowrap max-w-[64px] min-[360px]:max-w-[72px] min-[375px]:max-w-[96px] min-[420px]:max-w-[118px] sm:max-w-none truncate transition">
                  {user ? (
                    <span className="min-w-0 truncate">
                      {user.displayName}
                      <span className="hidden sm:inline"> ({passportBadgeCount})</span>
                    </span>
                  ) : (
                    "Sign in"
                  )}
                </span>
              </button>
            </div>
          </div>

          {/* Quiet Utility Controls (floating popover on Desktop when toggled, 2-section drawer on Mobile/Tablet) */}
          <div
            id="mobile-header-tools"
            ref={mobileToolsRef}
            onBlur={(e) => {
              if (
                e.relatedTarget &&
                !mobileToolsRef.current?.contains(e.relatedTarget as Node) &&
                !mobileToolsToggleRef.current?.contains(e.relatedTarget as Node)
              ) {
                setMobileToolsOpen(false);
              }
            }}
            onClickCapture={(e) => {
              const target = e.target as HTMLElement | null;
              if (
                target?.closest("button") &&
                !target.closest("[data-keep-tools-open='true']")
              ) {
                mobileToolsToggleRef.current?.focus({ preventScroll: true });
              }
            }}
            onClick={(e) => {
              const target = e.target as HTMLElement | null;
              if (
                target?.closest("button, a") &&
                !target.closest("[data-keep-tools-open='true']")
              ) {
                mobileToolsToggleRef.current?.focus({ preventScroll: true });
                setMobileToolsOpen(false);
              }
            }}
            className={`${
              mobileToolsOpen ? "flex" : "hidden"
            } absolute top-full z-40 bg-surface shadow-float max-lg:inset-x-0 max-lg:max-h-[70dvh] max-lg:overflow-y-auto max-lg:overscroll-contain max-lg:px-3 max-lg:rounded-b-2xl w-full lg:w-auto flex-col gap-1.5 pt-2 pb-1 border-t border-line/60 shrink-0 lg:mt-1.5 lg:min-w-[14rem] lg:right-6 lg:items-stretch lg:gap-1 lg:rounded-2xl lg:border lg:border-line lg:p-2`}
          >
            <div className="flex flex-wrap items-center gap-1 lg:flex lg:flex-col lg:items-stretch lg:gap-0.5 lg:pb-1.5 lg:mb-1 lg:border-b lg:border-line">
              <button
                type="button"
                aria-current={tab === "bench" ? "page" : undefined}
                onClick={() => selectNavTab("bench")}
                className={`btn-press shrink-0 rounded-full lg:rounded-xl px-2.5 lg:px-3 min-h-[44px] [@media(pointer:fine)]:lg:min-h-[34px] lg:w-full lg:text-left text-[11px] lg:text-xs font-semibold transition whitespace-nowrap ${
                  tab === "bench"
                    ? "bg-accent-soft text-accent-ink"
                    : "text-ink hover:bg-subtle"
                }`}
              >
                Restaurant rankings
              </button>
              <button
                type="button"
                aria-current={tab === "social" ? "page" : undefined}
                onClick={() => selectNavTab("social")}
                className={`btn-press shrink-0 rounded-full lg:rounded-xl px-2.5 lg:px-3 min-h-[44px] [@media(pointer:fine)]:lg:min-h-[34px] lg:w-full lg:text-left text-[11px] lg:text-xs font-semibold transition whitespace-nowrap ${
                  tab === "social"
                    ? "bg-accent-soft text-accent-ink"
                    : "text-ink hover:bg-subtle"
                }`}
              >
                Meetups
              </button>
              <button
                type="button"
                aria-current={tab === "deals" ? "page" : undefined}
                onClick={() => selectNavTab("deals")}
                className={`btn-press shrink-0 rounded-full lg:rounded-xl px-2.5 lg:px-3 min-h-[44px] [@media(pointer:fine)]:lg:min-h-[34px] lg:w-full lg:text-left text-[11px] lg:text-xs font-semibold transition whitespace-nowrap ${
                  tab === "deals"
                    ? "bg-accent-soft text-accent-ink"
                    : "text-ink hover:bg-subtle"
                }`}
              >
                Dining deals
              </button>
              {nextOpenTable && (
                <button
                  type="button"
                  className="btn-press min-h-[44px] rounded-xl px-3 text-left text-xs font-semibold text-matcha-ink bg-matcha-soft"
                  onClick={() => {
                    setHighlightedMeetupId(nextOpenTable.id);
                    setSocialSub("meetups");
                    selectNavTab("social");
                  }}
                >
                  Join a table at {nextOpenTable.venueName} &middot; {nextOpenTable.dateGroup} &middot; {nextOpenTable.timeLabel}
                </button>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 lg:contents">
              <button
                type="button"
                onClick={() => setSubmitSpotOpen(true)}
                aria-label={`+ Spot — Submit a missing ${cfg.name} spot`}
                className="btn-press inline-flex lg:hidden shrink-0 items-center rounded-full border border-line bg-surface hover:border-line-strong px-2.5 min-h-[44px] text-[11px] font-semibold text-accent-ink hover:bg-accent-soft transition"
              >
                + Spot
              </button>
              <button
                type="button"
                onClick={() => setCalendarOpen(true)}
                className={`btn-press shrink-0 rounded-full lg:rounded-xl px-2.5 lg:px-3 min-h-[44px] [@media(pointer:fine)]:lg:min-h-[34px] lg:w-full lg:text-left text-[11px] lg:text-xs font-semibold transition ${
                  calendarEvents.length > 0
                    ? "bg-matcha-soft border border-matcha-border text-matcha-ink"
                    : "text-muted hover:text-ink hover:bg-subtle"
                }`}
              >
                {calendarEvents.length > 0
                  ? `Sync Cal (${calendarEvents.length})`
                  : "Sync Cal"}
              </button>
              <button
                type="button"
                onClick={() => setImportOpen(true)}
                aria-label="+ Video — Add TikTok or Instagram Video"
                title="Add TikTok or Instagram Video"
                className="btn-press shrink-0 rounded-full lg:rounded-xl px-2.5 lg:px-3 min-h-[44px] [@media(pointer:fine)]:lg:min-h-[34px] lg:w-full lg:text-left text-[11px] lg:text-xs font-semibold text-muted hover:text-ink hover:bg-subtle transition"
              >
                + Video
              </button>
              <button
                type="button"
                onClick={() => openFeedbackModal({ category: "bug" })}
                aria-label="Send feedback or report a bug"
                className="btn-press shrink-0 rounded-full lg:rounded-xl px-2.5 lg:px-3 min-h-[44px] [@media(pointer:fine)]:lg:min-h-[34px] lg:w-full lg:text-left text-[11px] lg:text-xs font-semibold text-muted hover:text-ink hover:bg-subtle transition"
              >
                Feedback
              </button>
              <OfficialXLink variant="header" className="min-h-[44px] [@media(pointer:fine)]:lg:min-h-[34px] lg:h-auto !py-0 lg:!py-1.5 px-2 lg:px-3 lg:rounded-xl lg:w-full lg:justify-start" />
              {duePrompts.length > 0 && (() => {
                const topPromptVenue = venues.find(
                  (v) => v.id === duePrompts[0].venueId
                );
                return (
                  <button
                    type="button"
                    onClick={() => handleOpenReviewPrompt(duePrompts[0].venueId)}
                    title={
                      topPromptVenue
                        ? `Leave a quick review for ${topPromptVenue.name}`
                        : "Pending restaurant review prompt"
                    }
                    className="btn-press sm:hidden inline-flex items-center gap-1 shrink-0 rounded-full border border-honey-border bg-honey-soft px-2.5 min-h-[44px] text-[11px] font-bold text-honey-ink tabular hover:border-honey whitespace-nowrap"
                  >
                    <span aria-hidden="true">🔔</span> Review ({duePrompts.length})
                  </button>
                );
              })()}
              <div
                data-keep-tools-open="true"
                className="lg:hidden inline-flex items-center gap-1.5"
                onClick={(e) => e.stopPropagation()}
              >
                <span className="text-[11px] font-semibold text-muted">
                  Theme
                </span>
                <ThemeToggle />
              </div>
            </div>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl pl-[max(0.75rem,env(safe-area-inset-left))] pr-[max(0.75rem,env(safe-area-inset-right))] sm:pl-[max(1.5rem,env(safe-area-inset-left))] sm:pr-[max(1.5rem,env(safe-area-inset-right))] py-1 sm:py-2 space-y-1.5 sm:space-y-2 focus:outline-none"
      >
        {inAppBrowserKind !== "none" && !inAppBannerDismissed && (
          <div className="rounded-2xl border border-honey-border bg-honey-soft px-3.5 py-2.5 shadow-card flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="text-ink font-medium">
              Opened in <strong>{formatInAppBrowserLabel(inAppBrowserKind)}</strong>? Open in{" "}
              <strong>Safari / Chrome</strong> to keep saved spots &amp; use Google Sign-In.
            </span>
            <div className="flex flex-wrap items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const currentUrl =
                    typeof window !== "undefined"
                      ? window.location.href
                      : "https://wheresgood.food";
                  navigator.clipboard?.writeText(currentUrl).catch(() => {});
                  emitInteraction(
                    "inapp_open_external",
                    inAppBrowserKind,
                    "copy_link"
                  );
                  pushToast("Link copied — paste in Safari or Chrome");
                }}
                className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2"
              >
                Copy Link
              </button>
              <button
                type="button"
                onClick={() => setInAppBannerDismissed(true)}
                aria-label="Dismiss browser tip"
                className="min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] inline-flex items-center justify-center rounded-lg border border-line-strong bg-surface text-sm text-muted hover:text-ink"
              >
                ×
              </button>
            </div>
          </div>
        )}

        {pendingSharedMeal && (() => {
          const mealVenue = venues.find(
            (v) => v.id === pendingSharedMeal.venueId
          );
          if (!mealVenue) return null;
          return (
            <div className="anim-arc-in rounded-2xl border border-matcha-border bg-matcha-soft/80 px-4 py-3.5 shadow-card flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-matcha-ink">
                  Shared Meal Invite
                </span>
                <div className="text-xs sm:text-sm font-bold text-ink">
                  @{pendingSharedMeal.host} tagged a meal with you at{" "}
                  {mealVenue.name}
                </div>
                {pendingSharedMeal.dishes.length > 0 && (
                  <p className="text-[11px] text-muted">
                    Dishes ordered: {pendingSharedMeal.dishes.join(", ")}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    if (sharedMealConfirmInFlightRef.current) return;
                    sharedMealConfirmInFlightRef.current = true;
                    try {
                      const existing = triedMap[mealVenue.id];
                      await saveTried({
                        venueId: mealVenue.id,
                        rating: existing?.rating ?? 5,
                        note: existing?.note ?? "",
                        wouldReturn: existing?.wouldReturn,
                        companions: sanitizeCompanionsClient([
                          ...(existing?.companions ?? []),
                          pendingSharedMeal.host
                        ]),
                        dishes:
                          pendingSharedMeal.dishes.length > 0
                            ? sanitizeDishesClient([
                                ...(existing?.dishes ?? []),
                                ...pendingSharedMeal.dishes
                              ])
                            : existing?.dishes,
                        waitTier: pendingSharedMeal.waitTier
                      }).catch(() => {});
                      setPendingSharedMeal(null);
                      try {
                        const nextUrl = new URL(window.location.href);
                        nextUrl.searchParams.delete("shared_meal");
                        nextUrl.searchParams.delete("host");
                        nextUrl.searchParams.delete("dishes");
                        nextUrl.searchParams.delete("wait");
                        window.history.replaceState({}, "", nextUrl.toString());
                      } catch {
                        // Ignore history rewrite error
                      }
                      handleOpenReviewPrompt(mealVenue.id, 5);
                    } finally {
                      sharedMealConfirmInFlightRef.current = false;
                    }
                  }}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-xl bg-matcha px-3.5 py-2 text-xs font-bold text-white hover:bg-matcha-hover"
                >
                  ✓ Confirm I Ate Here &amp; Review
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPendingSharedMeal(null);
                    try {
                      const nextUrl = new URL(window.location.href);
                      nextUrl.searchParams.delete("shared_meal");
                      nextUrl.searchParams.delete("host");
                      nextUrl.searchParams.delete("dishes");
                      nextUrl.searchParams.delete("wait");
                      window.history.replaceState({}, "", nextUrl.toString());
                    } catch {
                      // Ignore
                    }
                  }}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-xl border border-line-strong bg-surface px-2.5 py-2 text-[11px] font-semibold text-muted hover:text-ink"
                >
                  Dismiss
                </button>
              </div>
            </div>
          );
        })()}

        {duePrompts.length > 0 && (() => {
          const topPrompt = duePrompts[0];
          const pVenue = venues.find((v) => v.id === topPrompt.venueId);
          if (!pVenue) return null;
          const headline =
            topPrompt.trigger === "gps_departed"
              ? `Looks like you just left ${pVenue.name}`
              : topPrompt.trigger === "post_checkin"
                ? `How was ${pVenue.name}?`
                : topPrompt.trigger === "post_booking"
                  ? `How was your table at ${pVenue.name}?`
                  : topPrompt.trigger === "manual_test"
                    ? `Review reminder preview for ${pVenue.name}`
                    : `Did you end up visiting ${pVenue.name}?`;
          const subline =
            topPrompt.trigger === "gps_departed"
              ? "Tap a star to rate your visit — your review updates RestaurantBench and sharpens your Taste Profile."
              : topPrompt.trigger === "post_checkin"
                ? "Add a star rating, photo, and whether you'd go again."
                : topPrompt.trigger === "post_booking"
                  ? "Your saved reservation window wrapped up — add a quick star rating, dish note, or photo."
                  : "If you went, tap a star below to log it and tune future recommendations.";
          return (
            <div className="anim-arc-in rounded-2xl border border-honey-border bg-honey-soft/75 px-4 py-3.5 shadow-card flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-honey-soft border border-honey-border px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-honey-ink">
                    Post-Visit Review Prompt
                  </span>
                  {duePrompts.length > 1 && (
                    <span className="text-[11px] font-semibold text-muted">
                      +{duePrompts.length - 1} more pending
                    </span>
                  )}
                </div>
                <div className="text-xs sm:text-sm font-bold text-ink">
                  {headline}
                </div>
                <p className="text-[11px] text-muted">{subline}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex items-center gap-1 rounded-xl border border-line bg-surface p-1"
                  role="group"
                  aria-label={`Quick rate ${pVenue.name}`}
                >
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => handleOpenReviewPrompt(pVenue.id, star)}
                      className="btn-press inline-flex items-center justify-center min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[30px] [@media(pointer:fine)]:sm:min-w-[36px] rounded-lg px-2 py-1 text-xs font-bold text-honey-ink hover:bg-honey-soft"
                      title={`Rate ${pVenue.name} ${star} star${star > 1 ? "s" : ""}`}
                    >
                      {star}★
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenReviewPrompt(pVenue.id)}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-xl bg-ink px-3 py-2 sm:py-1.5 text-xs font-semibold text-white hover:bg-ink-2"
                >
                  Write Review &amp; Photo
                </button>
                <button
                  type="button"
                  onClick={() => handleSnoozePrompt(pVenue.id)}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-xl border border-line-strong bg-surface px-2.5 py-2 sm:py-1.5 text-[11px] font-semibold text-muted hover:text-ink"
                >
                  Remind in 1h
                </button>
                <button
                  type="button"
                  onClick={() => handleDismissPrompt(pVenue.id)}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-xl border border-line-strong bg-surface px-2.5 py-2 sm:py-1.5 text-[11px] font-semibold text-muted hover:text-ink"
                >
                  Didn&apos;t go
                </button>
              </div>
            </div>
          );
        })()}

        {radarActive &&
          nearbyRadarMatch?.withinGeofence &&
          !triedMap[nearbyRadarMatch.venue.id] &&
          dismissedRadarVenueId !== nearbyRadarMatch.venue.id && (
            <div className="anim-arc-in rounded-2xl border border-matcha-border bg-matcha-soft px-4 py-3 shadow-card flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs text-matcha-ink">
                <strong>Live Visit Radar:</strong> You&apos;re ~
                {nearbyRadarMatch.distanceMeters}m from{" "}
                <button
                  type="button"
                  onClick={() =>
                    setSelectedVenueId(nearbyRadarMatch.venue.id)
                  }
                  className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] py-1 font-bold underline"
                >
                  {nearbyRadarMatch.venue.name}
                </button>
                . Check in here to log your visit &amp; track conversion?
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    void quickCheckIn(
                      nearbyRadarMatch.venue,
                      nearbyRadarMatch.distanceMeters,
                      nearbyRadarMatch.withinGeofence
                    );
                    setSelectedVenueId(nearbyRadarMatch.venue.id);
                  }}
                  className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-xl bg-matcha px-3 py-1.5 text-xs font-bold text-white"
                >
                  ✓ Yes, I Went Here
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedRadarVenueId(nearbyRadarMatch.venue.id)
                  }
                  className="inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-xl border border-matcha-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-matcha-ink"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

        {(tab === "timeline" || tab === "map") &&
          nearbyActiveOffers.length > 0 &&
          dismissedNearbyOfferId !== nearbyActiveOffers[0].offer.id && (() => {
            const top = nearbyActiveOffers[0];
            return (
              <div className="anim-arc-in rounded-2xl border border-honey-border bg-honey-soft px-4 py-3 shadow-card flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-honey-ink">
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface border border-honey-border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-honey-ink mr-1.5">
                    🏷️ Nearby Offer · {formatOfferDistance(top.distanceKm)}
                  </span>
                  <strong>{top.offer.venueName}:</strong> {top.offer.title}
                  {(top.offer.qualifierType === "meal_count" ||
                    top.offer.qualifierType === "spend_threshold") && (
                    <span className="ml-1.5 inline-flex items-center rounded-md border border-honey-border bg-surface px-1.5 py-0.5 text-[10.5px] font-bold text-honey-ink">
                      {formatOfferRuleSummary(top.offer)}
                    </span>
                  )}
                  {top.offer.couponCode ? (
                    <span className="ml-1.5 inline-flex items-center rounded-md border border-honey-border bg-surface px-1.5 py-0.5 font-mono text-[11px] font-bold text-honey-ink">
                      {top.offer.couponCode}
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {top.offer.couponCode ? (
                    <button
                      type="button"
                      onClick={() => void handleCopyOfferCode(top.offer)}
                      className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-xl bg-honey px-3 py-1.5 text-xs font-bold text-white"
                    >
                      Copy Code
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedCustomVenue(null);
                      setHighlightedOfferId(top.offer.id);
                      setSelectedVenueId(top.offer.venueId);
                    }}
                    className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-xl border border-honey-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-honey-ink"
                  >
                    View Spot
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("deals")}
                    className="min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-xl border border-honey-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-honey-ink"
                  >
                    All Offers ({nearbyActiveOffers.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setDismissedNearbyOfferId(top.offer.id)}
                    className="min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] rounded-xl border border-honey-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-honey-ink"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            );
          })()}

        {activeListVenueIds && (
          <div className="rounded-xl border border-accent/25 bg-accent-soft px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-accent-ink">
            <span>
              {activeShortlistTitle
                ? `Shared shortlist: "${activeShortlistTitle}"`
                : "Viewing custom list"}{" "}
              ({activeListVenueIds.length + activeListCustomPlaces.length} spots
              {activeListCustomPlaces.length > activeListCustomVenues.length
                ? ` · ${activeListCustomPlaces.length - activeListCustomVenues.length} without map pins`
                : ""}
              )
            </span>
            <div className="flex flex-wrap items-center gap-2">
              {activeListVenueIds === incomingShortlist ? (
                <ShortlistRecipient
                  ids={activeListVenueIds}
                  venues={venues}
                  savedIds={savedIds}
                  account={Boolean(convex?.isLive && convex.user)}
                  onOpen={setSelectedVenueId}
                  onSave={handleSaveActiveShortlistToDevice}
                />
              ) : activeShortlistTitle && (
                <button
                  type="button"
                  onClick={() => void handleSaveActiveShortlistToDevice().catch(() => pushToast("Could not save the shortlist. Try again."))}
                  className="btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full bg-matcha px-3 py-1 text-[11px] font-bold text-white hover:bg-matcha/90"
                >
                  Save All to My Device
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setActiveListVenueIds(null);
                  setActiveListCustomPlaces([]);
                  setActiveShortlistTitle(null);
                }}
                className="inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] px-1 underline"
              >
                Show all spots
              </button>
            </div>
          </div>
        )}

        {uncoveredMapNotice && (
          <div className="anim-arc-in rounded-2xl border border-accent/30 bg-surface px-4 py-3 shadow-card flex flex-wrap items-center justify-between gap-2.5">
            <div className="min-w-0 flex-1 space-y-0.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 font-mono text-[10px] font-bold uppercase text-accent-ink">
                  Live Location · Not Mapped Yet
                </span>
                <span className="text-[11px] font-mono text-muted tabular">
                  {uncoveredMapNotice.nearestDistKm} km from {uncoveredMapNotice.nearestCityName}
                </span>
              </div>
              <p className="text-xs font-semibold text-ink">
                No verified spots around{" "}
                <span className="text-accent font-bold">{uncoveredMapNotice.areaLabel}</span>{" "}
                yet. Request this area or use the Spin Wheel with friends&apos; choices.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={uncoveredMapNotice.onRequestArea}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full bg-accent px-3.5 py-1.5 text-xs font-bold text-white hover:bg-accent-hover"
              >
                Request {uncoveredMapNotice.areaLabel}
              </button>
              <button
                type="button"
                onClick={() => openSpinWheel("friends", null)}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-line-strong bg-subtle px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
              >
                Friends&apos; Wheel
              </button>
              <button
                type="button"
                onClick={uncoveredMapNotice.onJumpToCity}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-muted hover:text-ink"
              >
                Jump to {uncoveredMapNotice.nearestCityName}
              </button>
            </div>
          </div>
        )}

        {tab === "timeline" && (() => {
          const cityNameIdx = cfg.heroTitle.indexOf(cfg.name);
          const heroHeadingContent =
            cityNameIdx >= 0 ? (
              <>
                {cfg.heroTitle.slice(0, cityNameIdx)}
                <em className="italic text-accent">{cfg.name}</em>
                {cfg.heroTitle.slice(cityNameIdx + cfg.name.length)}
              </>
            ) : (
              cfg.heroTitle
            );

          const renderVenueCard = (
            v: Venue,
            i: number,
            opts?: {
              matchPercent?: number;
              matchReason?: string;
              withDislike?: boolean;
              priority?: boolean;
            }
          ) => (
            <VenueCard
              key={v.id}
              venue={v}
              index={i}
              priority={opts?.priority ?? i < 4}
              saved={savedIds.has(v.id)}
              tried={Boolean(triedMap[v.id])}
              reviewStats={reviewStatsByVenue[v.id]}
              liveWaitBadge={liveWaitByVenue[v.id]}
              tonightSlots={activeTonightAvail?.slotsByVenueId[v.id]}
              tonightSlotDayLabel={tonightSlotDayLabel}
              nowDate={nowDate}
              matchPercent={opts?.matchPercent}
              matchReason={opts?.matchReason}
              onToggleSave={toggleSave}
              onToggleTried={quickToggleTried}
              onDislike={opts?.withDislike ? handleDislikeVenue : undefined}
              onHostTable={opts?.withDislike ? undefined : handleInstaHost}
              onBookSlot={handleBookTonightSlot}
              onDinnerBooking={filters.occasion === "business" ? venue => openVenueBooking(venue, { guests: business?.partySize }) : undefined}
              dinnerGuests={business?.partySize}
              onWalk={markDecision}
              dishQuery={filters.search}
              officeOrigin={office}
              privateDining={filters.occasion === "private"}
              onOpen={handleOpenVenue}
              distanceLabel={getDistanceLabel(v)}
            />
          );

          const renderForYouPick = (rec: TasteRecommendation, index: number) => (
            <div key={rec.venue.id} className="min-w-0 space-y-1.5">
              <p className="px-1 text-xs leading-relaxed text-muted">
                <strong className="text-ink">Why this pick</strong> · {rec.reasons.join(" · ")}
                {forYouTags.length > 0 && (
                  <span className="block">Tagged {forYouTags.map(tag => tag.label).join(", ")} · Confirm with venue</span>
                )}
              </p>
              {renderVenueCard(rec.venue, index, { withDislike: true })}
            </div>
          );

          const mobileDeciderJump = (
            <button
              type="button"
              onClick={() => {
                const reduced =
                  typeof window !== "undefined" &&
                  window.matchMedia?.("(prefers-reduced-motion: reduce)")?.matches;
                document
                  .getElementById("mobile-food-decider")
                  ?.scrollIntoView({
                    behavior: reduced ? "auto" : "smooth",
                    block: "start"
                  });
              }}
              className="btn-press lg:hidden shrink-0 inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] bg-transparent border-0 p-0 rounded-full cursor-pointer touch-manipulation"
            >
              <span className="inline-flex items-center rounded-full bg-accent-soft min-h-9 px-2 text-[13px] font-semibold text-accent-ink hover:underline whitespace-nowrap">
                {exploreView === "time" && hasNarrowFilter
                  ? <><span className="sm:hidden">Pick for me ↓</span><span className="hidden sm:inline">Help me pick ↓</span></>
                  : "Help me pick ↓"}
              </span>
            </button>
          );

          const firstTimeBucket = timelineBuckets[0];
          const resultLimit = explorePages * EXPLORE_PAGE_SIZE;
          const sectionLimit = explorePages * TIMELINE_SECTIONS_PER_PAGE;
          const moreExploreResults = exploreView === "time" && (
            hasNarrowFilter
              ? sortedFilteredNonHq.length > resultLimit
              : timelineBuckets.length > sectionLimit
          );
          const hasExploreTail =
            exploreView === "for_you"
              ? forYouRecommendations.length > 4
              : exploreView === "az"
                ? azGroups.entries.length > 2
                : hasNarrowFilter || nonHqMatchingCount === 0
                  ? sortedFilteredNonHq.length > 4
                  : timelineBuckets.length > 1;

          return (
          <div className="space-y-1.5 sm:space-y-4">
            <section className="max-md:sr-only md:flex md:items-baseline md:justify-between md:gap-x-4 md:pt-2">
              <h1 className="font-editorial text-[32px] sm:text-[46px] font-normal tracking-[-0.02em] text-ink leading-[1.06]">
                {heroHeadingContent}
              </h1>
              <div className="hidden md:flex flex-wrap items-center gap-2 text-sm text-muted">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span
                    aria-hidden="true"
                    className={`h-1.5 w-1.5 rounded-full shrink-0 ${
                      openNowTotal > 0 ? "bg-matcha" : "bg-line-strong"
                    }`}
                  />
                  <span>
                    <span suppressHydrationWarning className="font-semibold text-ink tabular">
                      {openNowTotal}
                    </span>{" "}
                    likely open
                  </span>
                </span>
                {userLocation && !office && !area && (
                  <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10.5px] font-bold text-matcha-ink">
                    📍 {liveAreaLabel || "Live"} · {countWithin5Km} ≤5km
                  </span>
                )}
              </div>
            </section>

            {/* On phones the filter bar uses the heading space for discovery actions. */}
            {searchAreaPicker}
            <CommandFilterBar
              businessControls={businessControls}
              cityName={cfg.name}
              hubShort={cfg.hubShort}
              searchAreaLabel={area?.label}
              filters={filters}
              onChange={handleCommandFilterChange}
              cuisines={cuisines}
              topCreators={topCreators}
              totalMatching={filteredNonHq.length}
              totalVenues={
                filters.openOnly
                  ? allCatalogCount
                  : venues.filter((v) => v.tier !== "hq").length
              }
              gpsActive={Boolean(userLocation && !office && !area)}
              onRequestGps={requestGps}
              onOpenCommandPalette={() => {
                setCmdQuery("");
                setCmdOpen(true);
              }}
              tablesTonightLoading={tonightLoading}
              tablesTonightCount={activeTonightAvail?.availableCount ?? null}
              tablesTonightGuests={tablesTonightGuests}
              onChangeTablesTonightGuests={setTablesTonightGuests}
              tablesTonightDay={tablesTonightDay}
              onChangeTablesTonightDay={setTablesTonightDay}
              onResetAll={resetAllFilters}
              openNowTotal={openNowTotal}
              activeListLabel={activeShortlistTitle}
              onClearActiveList={() => {
                setActiveListVenueIds(null);
                setActiveListCustomPlaces([]);
                setActiveShortlistTitle(null);
              }}
            />


            {!planningDismissed && !filters.occasion && !activeListVenueIds &&
              (exploreView === "for_you" || (exploreView === "time" && !hasNarrowFilter)) && (
              <SavedPlaceSuggestion
                input={forYouInput}
                now={nowDate}
                hasTasteLocks={Boolean(tasteMaxPrice || tasteDietaryLocks.length)}
                groupHref={activeCity === "melbourne" ? "/melbourne?organise=1" : "/?organise=1"}
                onOpen={handleOpenVenue}
                onHide={handleDislikeVenue}
                onDismiss={() => setPlanningDismissed(true)}
                onPassport={() => {
                  setListsSubView("lists");
                  setTab("lists");
                }}
              />
            )}
            {filters.occasion === "group" && (
              <GroupDinnerPlanner city={activeCity} venues={foodAndDrinkVenues} onOpenVenue={handleOpenVenue} />
            )}
            {/* B × C Desktop 7fr / 5fr Split: Photo Cards Left + Sticky Live Map & Roulette Right */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 items-start">
              {/* Left Column Top (First above-the-fold VenueCards on BOTH Mobile & Desktop) */}
              <div className="min-w-0 lg:col-span-7 lg:col-start-1 lg:row-start-1 space-y-1.5">
                <div className="flex items-center justify-between gap-1 sm:flex-wrap sm:gap-2">
                  <div
                    role="tablist"
                    aria-label="Explore view mode"
                    onKeyDown={(e) => {
                      const modes: ExploreViewId[] = filters.triedOnly ? ["time", "az"] : ["for_you", "time", "az"];
                      const idx = modes.indexOf(exploreView);
                      let nextMode: ExploreViewId | null = null;
                      if (e.key === "ArrowRight") {
                        nextMode = modes[(idx + 1) % modes.length];
                      } else if (e.key === "ArrowLeft") {
                        nextMode = modes[(idx - 1 + modes.length) % modes.length];
                      } else if (e.key === "Home") {
                        nextMode = modes[0];
                      } else if (e.key === "End") {
                        nextMode = modes[modes.length - 1];
                      }
                      if (nextMode) {
                        e.preventDefault();
                        setExploreView(nextMode);
                        exploreTabRefs.current[nextMode]?.focus();
                      }
                    }}
                    className="grid flex-1 grid-cols-[1fr_1.15fr_0.7fr] sm:flex-none sm:inline-flex items-center border-b border-line"
                  >
                    <button
                      ref={(el) => {
                        exploreTabRefs.current.for_you = el;
                      }}
                      id="explore-tab-for_you"
                      disabled={filters.triedOnly}
                      title={filters.triedOnly ? "Clear the tried filter to discover new places" : undefined}
                      type="button"
                      role="tab"
                      aria-selected={exploreView === "for_you"}
                      aria-controls="explore-tabpanel"
                      tabIndex={exploreView === "for_you" ? 0 : -1}
                      onClick={() => setExploreView("for_you")}
                      className={exploreTabClass}
                    >
                      <span className={exploreTabLabelClass(exploreView === "for_you")}>
                        <svg
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth={2}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          className="hidden sm:block w-3.5 h-3.5 shrink-0"
                          aria-hidden="true"
                        >
                          <path d="M12 3l1.9 4.6L18.5 9.5l-4.6 1.9L12 16l-1.9-4.6L5.5 9.5l4.6-1.9L12 3z" />
                          <path d="M19 15l.8 2 .2.2 2 .8-2 .8-.2.2-.8 2-.8-2-.2-.2-2-.8 2-.8.2-.2.8-2z" />
                        </svg>
                        <span>For You</span>
                      </span>
                    </button>
                    <button
                      ref={(el) => {
                        exploreTabRefs.current.time = el;
                      }}
                      id="explore-tab-time"
                      type="button"
                      role="tab"
                      aria-selected={exploreView === "time"}
                      aria-controls="explore-tabpanel"
                      tabIndex={exploreView === "time" ? 0 : -1}
                      onClick={() => setExploreView("time")}
                      className={exploreTabClass}
                    >
                      <span className={exploreTabLabelClass(exploreView === "time")}>
                        {filters.occasion ? "Matches" : <span>By Time<span className="max-sm:sr-only"> of Day</span></span>}
                      </span>
                    </button>
                    <button
                      ref={(el) => {
                        exploreTabRefs.current.az = el;
                      }}
                      id="explore-tab-az"
                      type="button"
                      role="tab"
                      aria-selected={exploreView === "az"}
                      aria-controls="explore-tabpanel"
                      tabIndex={exploreView === "az" ? 0 : -1}
                      onClick={() => setExploreView("az")}
                      className={exploreTabClass}
                    >
                      <span className={exploreTabLabelClass(exploreView === "az")}>
                        A–Z
                      </span>
                    </button>
                  </div>
                  {mobileDeciderJump}
                  <span className="max-sm:sr-only text-[11px] font-medium text-muted">
                    {exploreView === "for_you"
                      ? tasteProfile.signalCount > 0
                        ? `${forYouRecommendations.length} picks`
                        : "Save, rate, or visit spots to tune"
                      : exploreView === "az"
                        ? `${azGroups.total} spots A–Z`
                          : hasNarrowFilter ? null : `Local time in ${cfg.name}`}
                  </span>
                </div>

                <div
                  id="explore-tabpanel"
                  role="tabpanel"
                  aria-labelledby={`explore-tab-${exploreView}`}
                >
                {exploreView === "for_you" ? (
                  <div className="space-y-4">
                    <div className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="space-y-1 min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-[10px] font-bold uppercase text-accent">
                              <span aria-hidden="true">✨</span> For You
                            </span>
                            <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 text-[10px] font-bold text-accent-ink uppercase tabular">
                              {tasteProfile.signalCount} {tasteProfile.signalCount === 1 ? "spot" : "spots"} in your history
                            </span>
                            <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10px] font-bold text-matcha-ink">
                              <span aria-hidden="true">🕒</span> {sydneyMealWindow.label}
                            </span>
                          </div>
                          <h2 className="font-display text-base sm:text-lg font-bold text-ink">
                            Your next places to try
                          </h2>
                          <p className="text-xs text-muted">
                            {tasteProfile.activitySummary}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {forYouRecommendations.length > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setActiveListVenueIds(
                                  forYouRecommendations.map((r) => r.venue.id)
                                );
                                setActiveListCustomPlaces([]);
                                setActiveShortlistTitle("For You Picks");
                                setMapBoundsFilter(null);
                                setFilters((f) =>
                                  f.savedOnly || f.triedOnly
                                    ? { ...f, savedOnly: false, triedOnly: false }
                                    : f
                                );
                                setTab("map");
                              }}
                              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] inline-flex items-center justify-center rounded-full bg-ink px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-ink-2 shrink-0"
                            >
                              View {forYouRecommendations.length} Picks on Map
                            </button>
                          )}
                        </div>
                      </div>

                      {tasteProfile.signalCount > 0 && (
                        <div className="flex flex-wrap gap-1.5 text-[11px]">
                          {tasteProfile.topCuisines.map((c) => (
                            <span
                              key={c}
                              className="rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-0.5 font-semibold text-matcha-ink"
                            >
                              ♥ {c}
                            </span>
                          ))}
                          {tasteProfile.topNeighborhoods.map((n) => (
                            <span
                              key={n}
                              className="rounded-full bg-subtle border border-line px-2.5 py-0.5 font-semibold text-ink"
                            >
                              📍 {n}
                            </span>
                          ))}
                          {tasteProfile.preferredPrice && (
                            <span className="rounded-full bg-honey-soft border border-honey-border px-2.5 py-0.5 font-semibold text-honey-ink">
                              {tasteProfile.preferredPrice} comfort zone
                            </span>
                          )}
                          {tasteProfile.typicalWalkMin && (
                            <span className="rounded-full bg-subtle border border-line px-2.5 py-0.5 font-semibold text-muted">
                              ~{tasteProfile.typicalWalkMin}m typical walk
                            </span>
                          )}
                          {tasteProfile.avoidedCuisines.map((c) => (
                            <span
                              key={c}
                              className="rounded-full bg-closed-soft border border-closed-border px-2.5 py-0.5 font-semibold text-closed-ink"
                            >
                              Less often · {c}
                            </span>
                          ))}
                        </div>
                      )}

                      <div className="space-y-2 border-t border-line pt-3 text-xs text-muted">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="flex min-w-0 flex-wrap items-center gap-2 font-semibold text-ink">
                            Show more of
                            <select
                              value={tasteCuisine}
                              onChange={event => {
                                const preferredCuisine = event.target.value;
                                setTasteCuisine(preferredCuisine);
                                persistUserStorage("wg_taste_prefs", {
                                  preferredCuisine, dietaryLocks: tasteDietaryLocks, maxPrice: tasteMaxPrice
                                });
                              }}
                              className="min-h-[44px] max-w-full rounded-xl border border-line bg-surface px-3 text-base sm:text-sm"
                            >
                              <option value="">Any cuisine</option>
                              {tasteCuisine && !cuisines.includes(tasteCuisine) && (
                                <option value={tasteCuisine}>{tasteCuisine} (unavailable here)</option>
                              )}
                              {cuisines.map(c => <option key={c} value={c}>{c}</option>)}
                            </select>
                          </label>
                          <button
                            type="button"
                            className="min-h-[44px] px-2 font-semibold text-accent-ink underline"
                            onClick={() => {
                              setTasteCuisine("");
                              setTasteDietaryLocks([]);
                              setTasteMaxPrice(null);
                              setForYouCrewKey(null);
                              setForYouNewOnly(false);
                              setForYouOpenNow(false);
                              setFilters(f => ({ ...f, dietary: "all", maxPrice: "all", openNowOnly: false }));
                              persistUserStorage("wg_taste_prefs", {});
                            }}
                          >
                            Reset For You preferences
                          </button>
                        </div>
                        <p>Cuisine moves picks up the list. Other cuisines can still appear. We also use Bench scores and time of day. Saves, visits, lists and hidden spots shape your history. For other spots, only the latest directions, booking or deal action counts.</p>
                        <p>Every selected tag is required. Tags are unverified and may refer to different dishes. Ask the venue about ingredients, preparation and cross-contact.</p>
                        <p role="status" className="font-semibold text-ink">
                          {forYouRecommendations.length} picks · {forYouTags.map(tag => tag.label).join(" + ") || "No tags selected"}
                          {tasteCuisine && ` · ${forYouRecommendations.filter(pick => pick.venue.cuisine === tasteCuisine).length} ${tasteCuisine} picks`}
                          {effectiveTasteMaxPrice && ` · Price limit ${effectiveTasteMaxPrice}`}
                        </p>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-line/70">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-mono text-[10px] font-bold uppercase text-muted mr-1">
                            For Crew:
                          </span>
                          <button
                            type="button"
                            aria-pressed={forYouCrewKey === null}
                            onClick={() => setForYouCrewKey(null)}
                            className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] inline-flex items-center rounded-full px-3 sm:px-2.5 py-1 text-[11px] font-semibold border ${
                              forYouCrewKey === null
                                ? "bg-ink text-white border-ink"
                                : "bg-subtle text-ink border-line-strong hover:border-ink"
                            }`}
                          >
                            Overall
                          </button>
                          {Object.values(tasteProfile.crewProfiles)
                            .sort((a, b) => b.count - a.count)
                            .map((crew) => (
                              <button
                                key={crew.key}
                                type="button"
                                aria-pressed={forYouCrewKey === crew.key}
                                onClick={() =>
                                  setForYouCrewKey((prev) =>
                                    prev === crew.key ? null : crew.key
                                  )
                                }
                                className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] inline-flex items-center rounded-full px-3 sm:px-2.5 py-1 text-[11px] font-semibold border ${
                                  forYouCrewKey === crew.key
                                    ? "bg-accent text-white border-accent"
                                    : "bg-subtle text-ink border-line-strong hover:border-ink"
                                }`}
                              >
                                {crew.name === "Solo" ? "Solo" : `@${crew.name}`} ({crew.count})
                              </button>
                            ))}
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          {(["$", "$$", "$$$"] as const).map((tier) => (
                            <button
                              key={tier}
                              type="button"
                              aria-pressed={effectiveTasteMaxPrice === tier}
                              onClick={() => selectTasteMaxPrice(tier)}
                              className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] inline-flex items-center rounded-full px-3 sm:px-2.5 py-1 text-[11px] font-semibold border ${
                                effectiveTasteMaxPrice === tier
                                  ? "bg-ink text-white border-ink"
                                  : "bg-subtle text-muted border-line-strong hover:text-ink"
                              }`}
                            >
                              ≤ {tier}
                            </button>
                          ))}
                          {TASTE_TAGS.map((d) => {
                            const active = forYouTags.includes(d);
                            return (
                              <button
                                key={d.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => toggleTasteDietaryLock(d.id)}
                                className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] inline-flex items-center rounded-full px-3 sm:px-2.5 py-1 text-[11px] font-semibold border ${
                                  active
                                    ? "bg-matcha-soft border-matcha text-matcha-ink"
                                    : "bg-subtle text-muted border-line-strong hover:text-ink"
                                }`}
                              >
                                {active ? `✓ ${d.label}` : d.label}
                              </button>
                            );
                          })}
                          <button
                            type="button"
                            aria-pressed={forYouNewOnly}
                            onClick={() => setForYouNewOnly((v) => !v)}
                            className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] inline-flex items-center rounded-full px-3 sm:px-2.5 py-1 text-[11px] font-semibold border ${
                              forYouNewOnly
                                ? "bg-accent-soft border-accent text-accent-ink"
                                : "bg-subtle text-muted border-line-strong hover:text-ink"
                            }`}
                          >
                            {forYouNewOnly ? "✓ New Spots Only" : "New Spots Only"}
                          </button>
                          <button
                            type="button"
                            aria-pressed={effectiveForYouOpenNow}
                            onClick={() => {
                              const next = !effectiveForYouOpenNow;
                              setForYouOpenNow(next);
                              setFilters((f) => ({
                                ...f,
                                openNowOnly: next,
                                whenWindow:
                                  !next && f.whenWindow === "now"
                                    ? "anytime"
                                    : f.whenWindow
                              }));
                            }}
                            className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] inline-flex items-center rounded-full px-3 sm:px-2.5 py-1 text-[11px] font-semibold border ${
                              effectiveForYouOpenNow
                                ? "bg-matcha-soft border-matcha text-matcha-ink"
                                : "bg-subtle text-muted border-line-strong hover:text-ink"
                            }`}
                          >
                            {effectiveForYouOpenNow ? "✓ Likely open" : "Likely open"}
                          </button>
                          {dislikedIds.size > 0 && (
                            <button
                              type="button"
                              onClick={handleResetDisliked}
                              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] inline-flex items-center rounded-full px-3 sm:px-2.5 py-1 text-[11px] font-semibold border border-closed-border bg-closed-soft text-closed-ink"
                            >
                              Reset hidden ({dislikedIds.size})
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {forYouRecommendations.length > 0 ? (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {forYouRecommendations.slice(0, 4).map(renderForYouPick)}
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="rounded-2xl border border-line bg-surface p-6 text-center text-xs text-muted space-y-3">
                          <p>
                            No unvisited spots match all your filters. Try a wider area or remove a time limit. Missing tags mean suitability is unknown.
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setTasteCuisine("");
                              persistUserStorage("wg_taste_prefs", {});
                              resetAllFilters();
                            }}
                            className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full bg-ink px-4 py-1.5 text-xs font-semibold text-white hover:bg-ink-2"
                          >
                            Reset all filters and preferences
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ) : exploreView === "az" ? (
                  <div className="space-y-4">
                    <div
                      role="group"
                      aria-label="Jump to letter"
                      className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-2xl border border-line bg-surface p-2"
                    >
                      <button
                        type="button"
                        aria-pressed={azLetter === "All"}
                        onClick={() => setAzLetter("All")}
                        className={`min-w-[44px] min-h-[44px] [@media(pointer:fine)]:sm:min-w-[34px] [@media(pointer:fine)]:sm:min-h-[34px] px-2.5 rounded-lg font-display text-xs font-bold border ${
                          azLetter === "All"
                            ? "bg-accent-soft text-accent-ink border-accent/75"
                            : "border-transparent text-ink hover:bg-subtle"
                        }`}
                      >
                        All
                      </button>
                      {"ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("").map((L) => {
                        const enabled = azGroups.present.has(L);
                        return (
                          <button
                            key={L}
                            type="button"
                            aria-pressed={azLetter === L}
                            disabled={!enabled}
                            onClick={() => setAzLetter(L)}
                            className={`min-w-[44px] min-h-[44px] [@media(pointer:fine)]:sm:min-w-[34px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-lg font-display text-xs font-bold border disabled:opacity-25 ${
                              azLetter === L
                                ? "bg-accent-soft text-accent-ink border-accent/75"
                                : "border-transparent text-ink hover:bg-subtle"
                            }`}
                          >
                            {L}
                          </button>
                        );
                      })}
                    </div>

                    {azGroups.entries.slice(0, 2).map(([letter, items], groupIdx) => (
                      <section key={letter} className="space-y-3">
                        <div className="flex items-center justify-between gap-2 border-b border-line pb-1.5">
                          <div className="flex items-baseline gap-3">
                            <h2 className="font-display text-3xl font-bold leading-none text-accent tracking-tight">
                              {letter}
                            </h2>
                            <span className="font-mono text-[11px] text-muted">
                              {items.length} spot{items.length > 1 ? "s" : ""}
                            </span>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {items.map((v, i) => renderVenueCard(v, groupIdx === 0 ? i : azGroups.entries[0][1].length + i))}
                        </div>
                      </section>
                    ))}
                  </div>
                ) : hasNarrowFilter || nonHqMatchingCount === 0 ? (
                  nonHqMatchingCount === 0 ? (
                    (() => {
                      const searchTerm = filters.search.trim();
                      const otherCfg = otherCitySearchMatches.city
                        ? CITY_CONFIGS[otherCitySearchMatches.city]
                        : null;
                      return (
                        <div className="rounded-2xl border border-line bg-surface p-6 text-center space-y-3 shadow-card">
                          <span className="inline-block rounded-full bg-accent-soft border border-accent/25 px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase text-accent-ink">
                            Not on the {cfg.name} map yet
                          </span>
                          <h2 className="font-display text-lg font-bold text-ink">
                            {searchTerm
                              ? `No mapped spots matching "${searchTerm}" in ${cfg.name}`
                              : `No spots match your current ${cfg.name} filters`}
                          </h2>
                          <p className="text-xs text-muted max-w-md mx-auto">
                            {searchTerm
                              ? "Request this suburb or area so we add it next, submit your favourite local spot, or center the map on it."
                              : `Try clearing one of your active ${cfg.name} filters or let us know what's missing.`}
                          </p>
                          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                            {otherCitySearchMatches.count > 0 && otherCfg && (
                              <button
                                type="button"
                                onClick={() => handleSwitchCity(otherCfg.slug)}
                                className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full bg-matcha px-4 py-2 text-xs font-bold text-white hover:bg-matcha-hover"
                              >
                                Found {otherCitySearchMatches.count} in {otherCfg.name} · Switch →
                              </button>
                            )}
                            {searchTerm && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => openRequestAreaModal(searchTerm)}
                                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover"
                                >
                                  Request &ldquo;{searchTerm}&rdquo; on Map
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSubmitSpotPrefill(null);
                                    setSubmitSpotOpen(true);
                                  }}
                                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-accent/35 bg-accent-soft px-4 py-2 text-xs font-bold text-accent-ink hover:border-accent"
                                >
                                  + Add a spot
                                </button>
                                <button
                                  type="button"
                                  disabled={geocodingPlace}
                                  onClick={async () => {
                                    if (geocodingPlace) return;
                                    geocodeAbortRef.current?.abort();
                                    const ctrl = new AbortController();
                                    geocodeAbortRef.current = ctrl;
                                    const seq = ++geocodeSeqRef.current;
                                    const targetCity = activeCity;
                                    setGeocodingPlace(true);
                                    try {
                                      const geo = await forwardGeocodePlace(
                                        searchTerm,
                                        cfg.center,
                                        ctrl.signal
                                      );
                                      if (
                                        ctrl.signal.aborted ||
                                        !mountedRef.current ||
                                        geocodeSeqRef.current !== seq ||
                                        activeCityRef.current !== targetCity
                                      ) {
                                        return;
                                      }
                                      if (!geo) {
                                        openRequestAreaModal(searchTerm);
                                        return;
                                      }
                                      const cov = classifyLocationCoverage(
                                        geo.lat,
                                        geo.lng,
                                        datasetsByCity
                                      );
                                      locateReqSeqRef.current += 1;
                                      setLocating(false);
                                      setMapBoundsFilter(null);
                                      setSearchArea({lat: geo.lat, lng: geo.lng, label: geo.label});
                                      setMapSideSort("nearest");
                                      setExploreSort("near");
                                      setLocationFocusSeq((n) => n + 1);
                                      setFilters((f) => ({
                                        ...f,
                                        business: f.business ? {...f.business, office: undefined, walk10: undefined} : undefined,
                                        search: "",
                                        maxDistanceKm: cov.status === "covered" ? 5 : null
                                      }));
                                      setTab("map");
                                    } finally {
                                      if (
                                        mountedRef.current &&
                                        geocodeSeqRef.current === seq
                                      ) {
                                        setGeocodingPlace(false);
                                      }
                                      if (geocodeAbortRef.current === ctrl) {
                                        geocodeAbortRef.current = null;
                                      }
                                    }
                                  }}
                                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-line-strong bg-subtle px-4 py-2 text-xs font-semibold text-ink hover:border-ink disabled:opacity-60"
                                >
                                  {geocodingPlace ? "Locating…" : "Show on Map"}
                                </button>
                              </>
                            )}
                            <button
                              type="button"
                              onClick={resetAllFilters}
                              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
                            >
                              Reset Filters
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                openFeedbackModal({
                                  category: filters.search.trim()
                                    ? "missing_spot"
                                    : "ux",
                                  title: filters.search.trim()
                                    ? `Missing spot or search hit: ${filters.search.trim().slice(0, 60)}`
                                    : `0 results for ${selectedCuisines(filters.cuisine).join(", ") || "All"} filter in ${cfg.name}`,
                                  details: `Got 0 matching spots in ${cfg.name}. Search: "${filters.search.trim() || "none"}", Cuisine: ${selectedCuisines(filters.cuisine).join(", ") || "All"}, OpenNow: ${filters.openNowOnly}, TablesTonight: ${filters.tablesTonightOnly}.`
                                })
                              }
                              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-line-strong bg-surface px-4 py-2 text-xs font-semibold text-ink hover:border-ink"
                            >
                              Missing a spot or filter issue? Send feedback
                            </button>
                          </div>
                        </div>
                      );
                    })()
                  ) : (
                    <>
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1">
                        <h2 className="text-xs font-bold text-ink">
                          <span className="hidden sm:inline">{filters.occasion === "business" ? "Business dinners" : "Matching Spots"} </span>
                          <span className="sm:hidden">{sortedFilteredNonHq.length} {sortedFilteredNonHq.length === 1 ? "spot" : "spots"}</span>
                          <span className="hidden sm:inline">({sortedFilteredNonHq.length})</span>
                        </h2>
                        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                          <div
                            role="group"
                            aria-label="Sort matching spots"
                            className="inline-flex shrink-0 items-center rounded-full bg-track p-0.5"
                          >
                            {(
                              [
                                ["bench", filters.occasion === "business" ? "Best fit" : "Bench", filters.occasion === "business" ? "Best fit — conversation suitability then opening status and guide score" : "Bench — sort by RestaurantBench score"],
                                ["rating", "Rating", "Rating — sort by Google rating"],
                                ["near", "Near", "Near — sort by nearest distance"]
                              ] as const
                            ).map(([sortId, sortLabel, sortAria]) => {
                              const active = exploreSort === sortId;
                              return (
                                <button
                                  key={sortId}
                                  type="button"
                                  aria-label={sortAria}
                                  aria-pressed={active}
                                  onClick={() => setExploreSort(sortId)}
                                  className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] inline-flex items-center rounded-full px-1.5 sm:px-2.5 py-0.5 text-xs font-semibold border transition ${
                                    active
                                      ? "bg-segment-active text-ink shadow-sm border-line-strong"
                                      : "border-transparent text-muted hover:text-ink"
                                  }`}
                                >
                                  {sortLabel}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                        {sortedFilteredNonHq.slice(0, 4).map((v, i) => renderVenueCard(v, i))}
                      </div>
                    </>
                  )
                ) : (
                  <div className="space-y-3">
                    {tasteProfile.signalCount > 0 && forYouRecommendations.length > 0 && (
                      <section className="rounded-2xl border border-accent/25 bg-surface p-3.5 shadow-card space-y-3">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <span className="font-mono text-[10px] font-bold uppercase text-accent">
                              <span aria-hidden="true">✨</span> Picked For You
                            </span>
                            <h2 className="font-display text-sm sm:text-base font-bold text-ink">
                              Top Matches Based on Your Taste
                            </h2>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => setExploreView("for_you")}
                              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full border border-accent/75 bg-accent-soft px-3 py-1 text-xs font-semibold text-accent-ink hover:border-accent whitespace-nowrap"
                            >
                              See All {forYouRecommendations.length} Picks →
                            </button>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                          {forYouRecommendations.slice(0, 2).map(renderForYouPick)}
                        </div>
                      </section>
                    )}

                    {firstTimeBucket && (() => {
                      const isExpanded = Boolean(expandedBuckets[firstTimeBucket.id]);
                      const visibleItems = isExpanded
                        ? firstTimeBucket.allItems
                        : firstTimeBucket.items;
                      return (
                        <section className="space-y-1 sm:space-y-2.5">
                          <div className="space-y-0.5 sm:border-b border-line sm:pb-2">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                                <span className="hidden sm:inline font-mono text-xs font-bold text-accent shrink-0">
                                  {firstTimeBucket.timeTag}
                                </span>
                                <h2 className="font-display text-base sm:text-lg font-bold text-ink">
                                  {firstTimeBucket.title}
                                </h2>
                              </div>
                            </div>
                            <p className="hidden sm:block text-xs text-muted">
                              {firstTimeBucket.subtitle}
                            </p>
                          </div>
                          <div
                            id={isExpanded ? `bucket-grid-${firstTimeBucket.id}` : undefined}
                            className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                          >
                            {visibleItems.map((v, i) => renderVenueCard(v, i))}
                          </div>
                          {firstTimeBucket.items.length < firstTimeBucket.totalCount && (
                            <div className="pt-0.5 flex justify-center sm:justify-start">
                              <button
                                type="button"
                                aria-expanded={isExpanded}
                                aria-controls={
                                  isExpanded
                                    ? `bucket-grid-${firstTimeBucket.id}`
                                    : undefined
                                }
                                onClick={() =>
                                  setExpandedBuckets((prev) => ({
                                    ...prev,
                                    [firstTimeBucket.id]: !prev[firstTimeBucket.id]
                                  }))
                                }
                                className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-line-strong bg-surface px-3.5 py-1 text-xs font-semibold text-ink hover:border-ink"
                              >
                                {isExpanded
                                  ? "Show fewer"
                                  : `Show all ${firstTimeBucket.totalCount}`}
                              </button>
                            </div>
                          )}
                        </section>
                      );
                    })()}
                  </div>
                )}
                </div>
              </div>

              {/* Right Column Sticky: Live Vector Map (Desktop) + Food Decider Roulette */}
              <aside
                ref={exploreAsideRef}
                onScroll={syncExploreAsideScrollFade}
                aria-label="Interactive map and food decider"
                className="min-w-0 lg:col-span-5 lg:col-start-8 lg:row-start-1 lg:row-span-2 lg:sticky lg:top-[64px] lg:max-h-[calc(100dvh-76px)] lg:overflow-y-auto [scrollbar-width:thin] space-y-2 lg:pb-3"
              >
                {isDesktopLg && (
                  <div className="hidden lg:block lg:h-[clamp(280px,44dvh,520px)] overflow-hidden rounded-2xl">
                    <VectorClusterMap
                      city={activeCity}
                      venues={filteredVenues}
                      selectedVenueId={selectedVenueId || selectedCustomVenue?.id || null}
                      onSelectVenue={(v) => {
                        if (v.tier === "custom") {
                          setSelectedVenueId(null);
                          setSelectedCustomVenue(v);
                        } else {
                          setSelectedCustomVenue(null);
                          setSelectedVenueId(v.id);
                        }
                      }}
                      userLocation={area || userLocation}
                      manualArea={Boolean(area)}
                      maxDistanceKm={filters.maxDistanceKm}
                      tonightAvailableIds={
                        filters.tablesTonightOnly
                          ? activeTonightAvail?.availableIds
                          : undefined
                      }
                      tablesTonightActive={filters.tablesTonightOnly}
                      tablesTonightDayLabel={tonightSlotDayLabel}
                      nowDate={nowDate}
                      heightClass="h-full"
                      resolvedTheme={resolvedTheme}
                      locationFocusSeq={locationFocusSeq}
                      liveAreaLabel={area?.label || liveAreaLabel}
                      locating={locating}
                      onLocateMe={requestGps}
                      uncoveredNotice={area ? null : uncoveredMapNotice}
                      reviewStatsByVenue={reviewStatsByVenue}
                      savedIds={savedIds}
                      triedIds={triedIds}
                      styleMode={sharedMapStyle}
                      onStyleModeChange={setSharedMapStyle}
                      initialViewport={sharedMapViewport}
                      onViewportChange={setSharedMapViewport}
                      onExpandMap={() => selectNavTab("map", { preserveList: true })}
                    />
                  </div>
                )}

                <details id="mobile-food-decider" open={!isDesktopLg} className="scroll-mt-20">
                  <summary className="cursor-pointer rounded-xl bg-surface border border-line-strong px-4 py-3 text-sm font-semibold text-ink">
                    Help me choose a restaurant
                  </summary>
                  <FoodDeciderCarousel
                    cityName={cfg.name}
                    hubShort={office ? "office" : area?.label || cfg.hubShort}
                    query={finderQuery}
                    onChange={handleFinderQueryChange}
                    ranking={finderRanking}
                    pickedVenue={roulettePick}
                    spinning={spinning}
                    onSpin={spinRoulette}
                    onApplyToAtlas={handleApplyFinderToAtlas}
                    onInspectVenue={(v) => setSelectedVenueId(v.id)}
                    onHostTable={handleInstaHost}
                    onOpenBookingModal={openVenueBooking}
                    onRecordDirections={(vid) => void recordIntent(vid, "directions")}
                    gpsActive={Boolean(userLocation && !office && !area)}
                    distanceOrigin={distanceOrigin}
                    onRequestGps={requestGps}
                    tablesTonightCount={
                      activeTonightAvail?.availableCount ?? null
                    }
                    tablesTonightLoading={tonightLoading}
                    onShareNearMe={handleShareNearMe}
                    shareNearMsg={shareNearMsg}
                    hasTasteSignals={tasteProfile.signalCount > 0}
                    reviewStatsByVenue={reviewStatsByVenue}
                    nowDate={nowDate}
                    excludeFromDefaultTopIds={timelineBuckets[0]?.items.slice(0, 4).map((v) => v.id)}
                    onOpenSpinWheel={() => setWheelOpen(true)}
                  />
                </details>
                <div
                  aria-hidden="true"
                  className={`hidden lg:block pointer-events-none sticky bottom-0 h-8 -mt-8 bg-gradient-to-t from-mist via-mist/80 to-transparent transition-opacity duration-150 ${
                    exploreAsideHasMoreScroll ? "opacity-100" : "opacity-0"
                  }`}
                />
              </aside>

              {/* Left Column Continuation: Remaining Cards / Buckets */}
              {hasExploreTail && (
                <div className="min-w-0 lg:col-span-7 lg:col-start-1 lg:row-start-2 space-y-6">
                  {exploreView === "for_you" ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {forYouRecommendations.slice(4).map((rec, i) => renderForYouPick(rec, i + 4))}
                    </div>
                  ) : exploreView === "az" ? (
                    <div className="space-y-5">
                      {azGroups.entries.slice(2, azLimit).map(([letter, items]) => (
                        <section key={letter} className="space-y-3">
                          <div className="flex items-baseline gap-3 border-b border-line pb-1.5">
                            <h2 id={`az-heading-${letter}`} tabIndex={-1} className="scroll-mt-24 font-display text-3xl font-bold leading-none text-accent tracking-tight">
                              {letter}
                            </h2>
                            <span className="font-mono text-[11px] text-muted">
                              {items.length} spot{items.length > 1 ? "s" : ""}
                            </span>
                          </div>
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            {items.map((v, i) =>
                              renderVenueCard(v, i, { priority: false })
                            )}
                          </div>
                        </section>
                      ))}
                      {azGroups.entries.length > azLimit && (
                        <button type="button" className="min-h-11 w-full rounded-xl border border-line-strong bg-surface text-sm font-semibold text-ink"
                          onClick={() => {
                            const next = azGroups.entries[azLimit][0];
                            setAzLimit(limit => limit + 3);
                            requestAnimationFrame(() => document.getElementById(`az-heading-${next}`)?.focus());
                          }}>
                          Show more places from {azGroups.entries[azLimit][0]}
                        </button>
                      )}
                    </div>
                  ) : hasNarrowFilter || nonHqMatchingCount === 0 ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {sortedFilteredNonHq.slice(4, resultLimit).map((v, i) =>
                        renderVenueCard(v, i + 4, { priority: false })
                      )}
                    </div>
                  ) : (
                    <div className="space-y-6">
                      {timelineBuckets.slice(1, sectionLimit).map((bucket) => {
                        const isExpanded = Boolean(expandedBuckets[bucket.id]);
                        const visibleItems = isExpanded ? bucket.allItems : bucket.items;
                        return (
                          <section key={bucket.id} className="space-y-2.5">
                            <div className="space-y-0.5 border-b border-line pb-2">
                              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
                                <span className="font-mono text-[11px] font-bold text-accent shrink-0">
                                  {bucket.timeTag}
                                </span>
                                <h2 className="font-display text-base sm:text-lg font-bold text-ink">
                                  {bucket.title}
                                </h2>
                              </div>
                              <p className="text-xs text-muted">
                                {bucket.subtitle}
                              </p>
                            </div>
                            <div
                              id={isExpanded ? `bucket-grid-${bucket.id}` : undefined}
                              className="grid grid-cols-1 sm:grid-cols-2 gap-3.5"
                            >
                              {visibleItems.map((v, i) =>
                                renderVenueCard(v, i, { priority: false })
                              )}
                            </div>
                            {bucket.items.length < bucket.totalCount && (
                              <div className="pt-0.5 flex justify-center sm:justify-start">
                                <button
                                  type="button"
                                  aria-expanded={isExpanded}
                                  aria-controls={
                                    isExpanded
                                      ? `bucket-grid-${bucket.id}`
                                      : undefined
                                  }
                                  onClick={() =>
                                    setExpandedBuckets((prev) => ({
                                      ...prev,
                                      [bucket.id]: !prev[bucket.id]
                                    }))
                                  }
                                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-line-strong bg-surface px-3.5 py-1 text-xs font-semibold text-ink hover:border-ink"
                                >
                                  {isExpanded
                                    ? "Show fewer"
                                    : `Show all ${bucket.totalCount}`}
                                </button>
                              </div>
                            )}
                          </section>
                        );
                      })}
                    </div>
                  )}
                  {moreExploreResults && (
                    <button
                      type="button"
                      disabled={!exploreReady}
                      className="min-h-11 w-full rounded-xl border border-line-strong bg-surface text-sm font-semibold text-ink"
                      onClick={(event) => {
                        const tail = event.currentTarget.parentElement!;
                        nextExploreCard.current = { tail, index: tail.querySelectorAll("[data-venue-open]").length };
                        setExplorePages(pages => pages + 1);
                      }}
                    >
                      {hasNarrowFilter
                        ? `Show more places (${resultLimit} of ${sortedFilteredNonHq.length} shown)`
                        : "Show more sections"}
                    </button>
                  )}
                </div>
              )}
            </div>

            {!hasNarrowFilter && (
              <FreshSydneyFeed
                city={activeCity}
                trends={convex?.liveTrendsByCity?.[activeCity] ?? []}
                cronRuns={convex?.liveCronRuns ?? []}
                venues={venues}
                onOpenVenue={(v) => setSelectedVenueId(v.id)}
              />
            )}
            <div className="flex justify-center pt-1 md:hidden">
              <OfficialXLink variant="ink" size="xs" className="min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px]" />
            </div>
          </div>
          );
        })()}

        {tab === "map" && (() => {
          const baseMapAllVenues = baseFilteredVenues.filter((v) => {
            if (v.tier === "hq") return false;
            if (!mapBoundsFilter) return true;
            return (
              v.lat >= mapBoundsFilter.south &&
              v.lat <= mapBoundsFilter.north &&
              v.lng >= mapBoundsFilter.west &&
              v.lng <= mapBoundsFilter.east
            );
          });
          const filteredSavedVenues = baseMapAllVenues.filter(
            (v) => savedIds.has(v.id) && !triedMap[v.id]
          );
          const filteredBeenVenues = baseMapAllVenues.filter((v) =>
            Boolean(triedMap[v.id])
          );
          const mapSpotCount = sortedMapSideSpots.length;

          const renderMapSideHeader = () => (
            <div className="shrink-0 flex items-center justify-between gap-2 border-b border-line px-3.5 py-2.5">
              <div className="min-w-0">
                <h2 className="text-xs font-bold text-ink truncate">
                  Spot List ({mapSpotCount})
                </h2>
                <span
                  aria-live="polite"
                  className="font-mono text-[10px] font-semibold text-muted"
                >
                  Showing {mapSideSpots.length} of {mapSpotCount}
                </span>
              </div>
              <div
                role="group"
                aria-label="Sort map spots"
                className="inline-flex shrink-0 items-center rounded-full border border-line-strong bg-track p-0.5"
              >
                {(
                  [
                    ["bench", "Bench", "Bench — sort by RestaurantBench score"],
                    ["rating", "Rating", "Rating — sort by Google rating"],
                    ["nearest", "Near", "Near — sort by nearest distance"]
                  ] as const
                ).map(([sortId, sortLabel, sortAria]) => {
                  const active = mapSideSort === sortId;
                  return (
                    <button
                      key={sortId}
                      type="button"
                      aria-label={sortAria}
                      aria-pressed={active}
                      onClick={() => setMapSideSort(sortId)}
                      className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] inline-flex items-center rounded-full px-2.5 sm:px-2 py-0.5 text-[11px] font-semibold border transition ${
                        active
                          ? "bg-segment-active text-ink shadow-sm border-line-strong"
                          : "border-transparent text-muted hover:text-ink"
                      }`}
                    >
                      {sortLabel}
                    </button>
                  );
                })}
              </div>
            </div>
          );

          const renderMapSideRows = () =>
            mapSideRowMetrics.length === 0 ? (
              <div className="p-4 text-center text-xs text-muted space-y-2.5">
                <p>
                  {mapScope === "saved"
                    ? "No saved Want to Go spots match here yet."
                    : mapScope === "been"
                      ? "No visited Been spots match here yet."
                      : mapBoundsFilter
                        ? "No spots match inside this map area."
                        : hasMapNarrowFilter
                          ? "No spots match the current filters."
                          : "No spots available in this view."}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  {mapScope !== "all" && (
                    <button
                      type="button"
                      onClick={() =>
                        setFilters((f) => ({
                          ...f,
                          savedOnly: false,
                          triedOnly: false
                        }))
                      }
                      className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full bg-ink px-4 py-1.5 text-xs font-semibold text-ink-fg hover:opacity-90"
                    >
                      Show All Spots
                    </button>
                  )}
                  {hasMapNarrowFilter && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full border border-line-strong bg-surface px-4 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                    >
                      Reset Filters
                    </button>
                  )}
                  {mapScope !== "all" && (
                    <button
                      type="button"
                      onClick={() => selectNavTab("timeline")}
                      className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full border border-line-strong bg-surface px-4 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                    >
                      Explore spots
                    </button>
                  )}
                </div>
              </div>
            ) : (
              <>
                {mapSideRowMetrics.map(({ venue: v, bench, openStatus, metaLine }) => {
                  const isSelected =
                    (selectedVenueId || selectedCustomVenue?.id) === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => {
                        if (v.tier === "custom") {
                          setSelectedVenueId(null);
                          setSelectedCustomVenue(v);
                        } else {
                          setSelectedCustomVenue(null);
                          setSelectedVenueId(v.id);
                        }
                        setMobileMapListOpen(false);
                      }}
                      className={`w-full min-h-[44px] text-left px-3.5 py-2.5 transition hover:bg-subtle flex items-center gap-2.5 ${
                        isSelected ? "bg-accent-soft/60" : ""
                      }`}
                    >
                      {v.thumbnail ? (
                        <img
                          src={v.thumbnail}
                          alt=""
                          loading="lazy"
                          className="h-11 w-11 shrink-0 rounded-lg object-cover border border-line bg-muted-soft"
                        />
                      ) : (
                        <div
                          aria-hidden="true"
                          className="h-11 w-11 shrink-0 rounded-lg border border-line bg-subtle flex items-center justify-center font-display text-xs font-bold text-muted"
                        >
                          {v.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="inline-flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-bold text-ink truncate">
                              {v.name}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1 shrink-0 text-[10.5px] font-semibold ${
                                openStatus.isOpenNow
                                  ? "text-matcha-ink"
                                  : "text-muted"
                              }`}
                            >
                              <span
                                aria-hidden="true"
                                title={openStatus.label}
                                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                                  openStatus.isOpenNow ? "bg-matcha" : "bg-line-strong"
                                }`}
                              />
                              <span suppressHydrationWarning className="whitespace-nowrap">
                                {formatConciseMapOpenLabel(openStatus.label)}
                              </span>
                            </span>
                          </span>
                          <BenchBadge
                            grade={bench.grade}
                            score={bench.score}
                            variant="compact"
                          />
                        </div>
                        <div className="text-[11px] text-muted truncate">
                          {v.cuisine} · {v.neighborhood}
                        </div>
                        {metaLine && (
                          <div className="text-[10.5px] text-muted tabular truncate">
                            {metaLine}
                          </div>
                        )}
                      </div>
                    </button>
                  );
                })}
                {sortedMapSideSpots.length > mapSideSpots.length && (
                  <div className="p-3 flex justify-center">
                    <button
                      type="button"
                      onClick={() => setMapSidebarLimit((n) => n + 30)}
                      className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-full border border-line-strong bg-subtle px-4 py-1.5 text-xs font-semibold text-ink hover:border-ink"
                    >
                      Show more ({sortedMapSideSpots.length - mapSideSpots.length} left)
                    </button>
                  </div>
                )}
              </>
            );

          return (
            <div className="space-y-2.5">
              <h1 className="sr-only">{cfg.name} Dining Map</h1>
              {searchAreaPicker}
              <CommandFilterBar
                cityName={cfg.name}
                hubShort={cfg.hubShort}
                searchAreaLabel={area?.label}
                filters={filters}
                onChange={handleCommandFilterChange}
                cuisines={cuisines}
                topCreators={topCreators}
                totalMatching={mapBoundsFilter ? mapSpotCount : filteredNonHq.length}
                totalVenues={
                  filters.openOnly
                    ? allCatalogCount
                    : venues.filter((v) => v.tier !== "hq").length
                }
                businessControls={businessControls}
                gpsActive={Boolean(userLocation && !office && !area)}
                onRequestGps={requestGps}
                onOpenCommandPalette={() => {
                  setCmdQuery("");
                  setCmdOpen(true);
                }}
                compact
                tablesTonightLoading={tonightLoading}
                tablesTonightCount={activeTonightAvail?.availableCount ?? null}
                tablesTonightGuests={tablesTonightGuests}
                onChangeTablesTonightGuests={setTablesTonightGuests}
                tablesTonightDay={tablesTonightDay}
                onChangeTablesTonightDay={setTablesTonightDay}
                onResetAll={resetAllFilters}
                openNowTotal={openNowTotal}
                hasMapBoundsFilter={Boolean(mapBoundsFilter)}
                onClearMapBounds={() => setMapBoundsFilter(null)}
                activeListLabel={activeShortlistTitle}
                onClearActiveList={() => {
                  setActiveListVenueIds(null);
                  setActiveListCustomPlaces([]);
                  setActiveShortlistTitle(null);
                }}
              />
              <div className="flex items-center justify-between gap-2">
                <div
                  role="group"
                  aria-label="Map saved and discovery filters"
                  className="flex flex-1 min-w-0 items-center gap-1 sm:gap-1.5 overflow-x-auto no-scrollbar overscroll-x-contain pr-1 min-[360px]:pr-3 pb-0.5 min-[360px]:max-sm:[mask-image:linear-gradient(to_right,#000_calc(100%-12px),transparent_100%)] min-[360px]:max-sm:[-webkit-mask-image:linear-gradient(to_right,#000_calc(100%-12px),transparent_100%)]"
                >
                  {(
                    [
                      [
                        "all",
                        <>
                          <span className="min-[360px]:hidden">All</span>
                          <span className="hidden min-[360px]:inline min-[420px]:hidden">
                            All ({baseMapAllVenues.length})
                          </span>
                          <span className="hidden min-[420px]:inline">
                            All Spots ({baseMapAllVenues.length})
                          </span>
                        </>
                      ],
                      [
                        "saved",
                        <>
                          <span className="min-[360px]:hidden">Saved</span>
                          <span className="hidden min-[360px]:inline">
                            Want to Go ({filteredSavedVenues.length})
                          </span>
                        </>
                      ],
                      [
                        "been",
                        <>
                          <span className="min-[360px]:hidden">Been</span>
                          <span className="hidden min-[360px]:inline">
                            Been ({filteredBeenVenues.length})
                          </span>
                        </>
                      ]
                    ] as const
                  ).map(([scopeId, scopeLabel]) => {
                    const active = mapScope === scopeId;
                    return (
                      <button
                        key={scopeId}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setActiveListVenueIds(null);
                          setActiveListCustomPlaces([]);
                          setActiveShortlistTitle(null);
                          if (scopeId === "all") {
                            setFilters((f) =>
                              f.savedOnly || f.triedOnly
                                ? { ...f, savedOnly: false, triedOnly: false }
                                : f
                            );
                          } else if (scopeId === "saved") {
                            setFilters((f) => ({
                              ...f,
                              savedOnly: true,
                              triedOnly: false
                            }));
                          } else {
                            setFilters((f) => ({
                              ...f,
                              triedOnly: true,
                              savedOnly: false
                            }));
                          }
                        }}
                        className={`btn-press min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-0 inline-flex items-center justify-center shrink-0 rounded-full px-2 min-[360px]:px-2.5 sm:px-3.5 py-1.5 text-[11.5px] sm:text-xs font-semibold border whitespace-nowrap ${
                          active
                            ? scopeId === "been"
                              ? "bg-matcha text-white border-matcha"
                              : scopeId === "saved"
                                ? "bg-accent text-white border-accent"
                                : "bg-ink text-white border-ink"
                            : "bg-subtle text-ink border-line-strong hover:border-ink"
                        }`}
                      >
                        {scopeLabel}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-expanded={mobileMapListOpen}
                  aria-controls={
                    mobileMapListOpen && !isDesktopLg
                      ? "mobile-map-spot-list-sheet"
                      : undefined
                  }
                  onClick={() => setMobileMapListOpen((o) => !o)}
                  className={`btn-press lg:hidden min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] shrink-0 rounded-full px-2.5 sm:px-3 py-1 text-[11.5px] sm:text-xs font-semibold border whitespace-nowrap ${
                    mobileMapListOpen
                      ? "bg-ink text-white border-ink"
                      : "bg-surface text-ink border-line-strong hover:border-ink"
                  }`}
                >
                  List ({mapSpotCount})
                </button>
              </div>
              <div className="lg:grid lg:grid-cols-[1fr_320px] lg:gap-4 lg:items-start space-y-2.5 lg:space-y-0">
                <VectorClusterMap
                  city={activeCity}
                  venues={mapVenues}
                  selectedVenueId={selectedVenueId || selectedCustomVenue?.id || null}
                  onSelectVenue={(v) => {
                    if (v.tier === "custom") {
                      setSelectedVenueId(null);
                      setSelectedCustomVenue(v);
                    } else {
                      setSelectedCustomVenue(null);
                      setSelectedVenueId(v.id);
                    }
                  }}
                  userLocation={area || userLocation}
                  manualArea={Boolean(area)}
                  maxDistanceKm={filters.maxDistanceKm}
                  tonightAvailableIds={
                    filters.tablesTonightOnly
                      ? activeTonightAvail?.availableIds
                      : undefined
                  }
                  tablesTonightActive={filters.tablesTonightOnly}
                  tablesTonightDayLabel={tonightSlotDayLabel}
                  nowDate={nowDate}
                  fullHeight
                  resolvedTheme={resolvedTheme}
                  locationFocusSeq={locationFocusSeq}
                  liveAreaLabel={area?.label || liveAreaLabel}
                  locating={locating}
                  onLocateMe={requestGps}
                  uncoveredNotice={area ? null : uncoveredMapNotice}
                  reviewStatsByVenue={reviewStatsByVenue}
                  savedIds={savedIds}
                  triedIds={triedIds}
                  styleMode={sharedMapStyle}
                  onStyleModeChange={setSharedMapStyle}
                  initialViewport={sharedMapViewport}
                  onViewportChange={setSharedMapViewport}
                  onSearchArea={setMapBoundsFilter}
                  areaFilterActive={Boolean(mapBoundsFilter)}
                  onClearAreaFilter={() => setMapBoundsFilter(null)}
                />
                <ModalShell
                  open={mobileMapListOpen && !isDesktopLg}
                  onClose={() => setMobileMapListOpen(false)}
                  placement="bottom-sheet"
                  layer="sheet"
                  ariaLabel="Map venue list"
                  ariaLabelledBy="map-spot-list-heading"
                >
                  {({ maxCardHeight, handleClose }) => (
                    <div
                      id="mobile-map-spot-list-sheet"
                      ref={setMobileMapListSheetEl}
                      role="region"
                      aria-label="Matching map spots"
                      style={
                        maxCardHeight
                          ? { maxHeight: `${maxCardHeight}px` }
                          : undefined
                      }
                      className="anim-modal-fade relative z-10 flex w-full sm:max-w-lg max-h-[82dvh] [@media(max-height:500px)]:max-h-full flex-col overflow-hidden rounded-t-2xl sm:rounded-2xl border border-line bg-surface shadow-float"
                    >
                      <div
                        ref={setMobileMapListHandleEl}
                        className="shrink-0 touch-none sm:touch-auto select-none border-b border-line"
                      >
                        <div
                          className="pt-2 pb-1 flex justify-center sm:hidden"
                          aria-hidden="true"
                        >
                          <div className="h-1 w-10 rounded-full bg-line-strong/70" />
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 px-3.5 pb-2 pt-0.5">
                          <h2
                            id="map-spot-list-heading"
                            className="order-1 text-xs font-bold text-ink truncate"
                          >
                            Spot List ({mapSpotCount})
                          </h2>
                          <div
                            role="group"
                            aria-label="Sort map spots"
                            className="order-3 w-full min-[380px]:order-2 min-[380px]:w-auto min-[380px]:ml-auto grid grid-cols-3 min-[380px]:inline-flex shrink-0 items-center rounded-full border border-line-strong bg-track p-0.5"
                          >
                            {(
                              [
                                ["bench", "Bench", "Bench — sort by RestaurantBench score"],
                                ["rating", "Rating", "Rating — sort by Google rating"],
                                ["nearest", "Near", "Near — sort by nearest distance"]
                              ] as const
                            ).map(([sortId, sortLabel, sortAria]) => {
                              const active = mapSideSort === sortId;
                              return (
                                <button
                                  key={sortId}
                                  type="button"
                                  data-no-sheet-drag="true"
                                  aria-label={sortAria}
                                  aria-pressed={active}
                                  onClick={() => setMapSideSort(sortId)}
                                  className={`btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[30px] w-full min-[380px]:w-auto inline-flex items-center justify-center rounded-full px-2 py-0.5 text-[11px] font-semibold border cursor-pointer touch-manipulation transition ${
                                    active
                                      ? "bg-segment-active text-ink shadow-sm border-line-strong"
                                      : "border-transparent text-muted hover:text-ink"
                                  }`}
                                >
                                  {sortLabel}
                                </button>
                              );
                            })}
                          </div>
                          <button
                            type="button"
                            data-no-sheet-drag="true"
                            onClick={handleClose}
                            aria-label="Close map venue list"
                            className="order-2 min-[380px]:order-3 btn-press inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-line-strong bg-subtle text-sm font-bold text-ink hover:border-ink"
                          >
                            ×
                          </button>
                        </div>
                      </div>
                      <div
                        ref={mobileMapListScrollRef}
                        data-modal-scroll="true"
                        className="flex-1 min-h-0 overflow-y-auto overscroll-contain touch-pan-y divide-y divide-line/60 pb-[calc(1rem+env(safe-area-inset-bottom))]"
                      >
                        {renderMapSideRows()}
                      </div>
                    </div>
                  )}
                </ModalShell>
                <aside
                  aria-label="Matching map spots"
                  className="hidden lg:flex lg:flex-col rounded-2xl border border-line bg-surface shadow-card overflow-hidden lg:h-[calc(100dvh-235px)] lg:min-h-[460px] lg:max-h-[620px]"
                >
                  {renderMapSideHeader()}
                  <div className="relative flex-1 min-h-0 flex flex-col">
                    <div
                      ref={mapSideScrollRef}
                      onScroll={syncMapSideScrollFade}
                      className="flex-1 overflow-y-auto divide-y divide-line/60"
                    >
                      {renderMapSideRows()}
                    </div>
                    <div
                      aria-hidden="true"
                      className={`pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-surface via-surface/80 to-transparent transition-opacity duration-150 ${
                        mapSideHasMoreScroll ? "opacity-100" : "opacity-0"
                      }`}
                    />
                  </div>
                </aside>
              </div>
            </div>
          );
        })()}

        {tab === "bench" && (
          <div className="space-y-3">
            <div>
              <button
                type="button"
                onClick={() => selectNavTab("timeline")}
                className="btn-press inline-flex items-center gap-1 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
              >
                ← Back to Explore
              </button>
            </div>
            <BenchView
              cityName={cfg.name}
              venues={venues}
              triedMap={triedMap}
              reviewStatsMap={reviewStatsByVenue}
              nowDate={nowDate}
              onOpenVenue={(v) => setSelectedVenueId(v.id)}
              onToggleTried={quickToggleTried}
              onHostTable={handleInstaHost}
              onOpenBookingModal={openVenueBooking}
            />
          </div>
        )}

        {tab === "lists" && (
          <ListsView
            savesReady={convex?.isLive
              ? convex.authResolved && (convex.user ? convex.savedLoaded : localSavesRead)
              : localSavesRead}
            city={activeCity}
            cityName={cfg.name}
            venues={venues}
            savedIds={savedIds}
            triedMap={triedMap}
            reviewStatsByVenue={reviewStatsByVenue}
            nowDate={nowDate}
            lists={allLists}
            exportHistory={localExportHistory}
            calendarEvents={calendarEvents}
            savedBookings={effectiveBookings}
            onRemoveSavedBooking={handleRemoveBooking}
            onOpenCalendarSync={() => setCalendarOpen(true)}
            onOpenCollabList={(list) => setCollabModalListId(list.id)}
            onVoteListSpot={handleVoteListSpot}
            pendingJoinInvite={pendingJoinInvite}
            onAcceptJoinInvite={handleAcceptJoinInvite}
            onDismissJoinInvite={() => setPendingJoinInvite(null)}
            externalEditList={externalEditList}
            onConsumeExternalEdit={() => setExternalEditList(null)}
            sharedListId={sharedListId}
            autoWatchSharedList={autoWatchSharedList}
            onDismissSharedList={() => {
              setSharedListId(null);
              setAutoWatchSharedList(false);
            }}
            intents={allIntents}
            radarActive={radarActive}
            radarStatus={radarStatus}
            nearbyDetected={nearbyRadarMatch}
            nearestCandidates={nearestRadarCandidates}
            tasteProfile={tasteProfile}
            communityVisits={convex?.liveCommunityVisits ?? []}
            viewerName={user?.displayName || "You"}
            viewerHandle={user?.handle || "@you"}
            forYouRecommendations={forYouRecommendations}
            subView={listsSubView}
            onSubViewChange={setListsSubView}
            reviewAlertsEnabled={reviewAlertsEnabled}
            notificationPermission={notifPermission}
            duePromptsCount={duePrompts.length}
            onToggleRadar={toggleRadar}
            onToggleReviewAlerts={toggleReviewAlerts}
            onPreviewReviewPrompt={handlePreviewReviewPrompt}
            onOpenCitySwitcher={() => setCityModalOpen(true)}
            onExploreForYou={() => {
              setExploreView("for_you");
              setTab("timeline");
            }}
            onQuickCheckIn={quickCheckIn}
            onUpdateTriedQuick={quickUpdateTried}
            onBulkSyncSavedVenues={handleBulkSyncSavedVenues}
            onBulkSyncVisitedVenues={handleBulkSyncVisitedFromGoogle}
            onToggleVenueInList={handleToggleVenueInList}
            onCreateList={handleCreateCustomList}
            onUpdateList={async (
              listId,
              {
                title,
                description,
                venueIds,
                customPlaces,
                attachedVideos,
                isPublic,
                collaborative
              }
            ) => {
              if (convex?.isLive && !listId.startsWith("list-")) {
                if (!convex.user) {
                  setAuthOpen(true);
                  pushToast("Sign in to save changes");
                  return false;
                }
                try {
                  await convex.onUpdateList({
                    listId,
                    city: activeCity,
                    title,
                    description,
                    venueIds,
                    ...(customPlaces.length > 0 ? { customPlaces } : {}),
                    ...(attachedVideos.length > 0 ? { attachedVideos } : {}),
                    isPublic,
                    collaborative
                  });
                } catch (err) {
                  pushToast(
                    err instanceof Error ? err.message : "Could not update list"
                  );
                  return false;
                }
              } else if (
                convex?.isLive &&
                !convex.user &&
                (isPublic || collaborative)
              ) {
                setAuthOpen(true);
                pushToast(
                  "Sign in to publish publicly or collaborate — keep Private to save locally."
                );
                return false;
              } else if (
                convex?.isLive &&
                convex.user &&
                listId.startsWith("list-") &&
                (isPublic || collaborative)
              ) {
                try {
                  await convex.onCreateList({
                    city: activeCity,
                    title,
                    description,
                    authorName: user?.displayName || `${cfg.name} Diner`,
                    authorHandle: user?.handle || "@diner",
                    venueIds,
                    ...(customPlaces.length > 0 ? { customPlaces } : {}),
                    ...(attachedVideos.length > 0 ? { attachedVideos } : {}),
                    isPublic,
                    collaborative
                  });
                  const remaining = localLists.filter((item) => item.id !== listId);
                  setLocalLists(remaining);
                  persistUserStorage("wg_lists", remaining);
                  pushToast(`Published "${title}" live`);
                  return true;
                } catch (err) {
                  pushToast(
                    err instanceof Error ? err.message : "Could not publish list"
                  );
                  return false;
                }
              } else {
                const updated = localLists.map((item) =>
                  item.id === listId
                    ? {
                        ...item,
                        city: item.city ?? activeCity,
                        title,
                        description,
                        venueIds,
                        customPlaces:
                          customPlaces.length > 0 ? customPlaces : undefined,
                        attachedVideos:
                          attachedVideos.length > 0 ? attachedVideos : undefined,
                        isPublic,
                        collaborative,
                        ...(collaborative && !item.inviteCode
                          ? { inviteCode: generateLocalInviteHex() }
                          : {}),
                        lastEditedByHandle: user?.handle || item.authorHandle,
                        lastEditedAtLabel: "Just now"
                      }
                    : item
                );
                setLocalLists(updated);
                persistUserStorage("wg_lists", updated);
              }
              pushToast(`Updated "${title}"`);
              return true;
            }}
            onDeleteList={async (listId) => {
              if (convex?.isLive && !listId.startsWith("list-")) {
                if (!convex.user) {
                  setAuthOpen(true);
                  return false;
                }
                try {
                  await convex.onDeleteList(listId);
                } catch (err) {
                  pushToast(
                    err instanceof Error ? err.message : "Could not delete list"
                  );
                  return false;
                }
              } else {
                const updated = localLists.filter((item) => item.id !== listId);
                setLocalLists(updated);
                persistUserStorage("wg_lists", updated);
              }
              if (sharedListId === listId) {
                setSharedListId(null);
              }
              pushToast("Deleted list");
              return true;
            }}
            onToggleSave={toggleSave}
            onToggleTried={quickToggleTried}
            onUpvoteList={async (listId) => {
              if (upvoteInFlightRef.current.has(listId)) return;
              upvoteInFlightRef.current.add(listId);
              try {
                if (convex?.isLive && convex.user && !listId.startsWith("seed-")) {
                  await convex.onUpvoteList(listId);
                  return;
                }
                const next = new Set(localUpvotedIds);
                if (next.has(listId)) next.delete(listId);
                else next.add(listId);
                setLocalUpvotedIds(next);
                persistUserStorage("wg_votes", Array.from(next));
              } catch {
                pushToast("Could not update upvote — please try again");
              } finally {
                upvoteInFlightRef.current.delete(listId);
              }
            }}
            onTrackListExport={handleTrackListExport}
            onShareList={handleShareList}
            onShareSavedShortlist={handleShareSavedShortlist}
            onAttachVenueYoutube={handleAttachVenueYoutube}
            onOpenVenue={(v) => {
              setSelectedCustomVenue(null);
              setFocusReviewOnOpen(false);
              setPromptPresetRating(null);
              setSelectedVenueId(v.id);
            }}
            onOpenCustomPlace={(place, author) => {
              setSelectedVenueId(null);
              setFocusReviewOnOpen(false);
              setPromptPresetRating(null);
              setSelectedCustomVenue(
                customPlaceToVenue(place, 0, author, activeCity)
              );
            }}
            onHostTable={handleInstaHost}
            onHostTableFromList={handleHostTableFromList}
            onViewListOnMap={(ids, custom, title?: string) => {
              const listCustom = custom ?? [];
              resetAllFilters();
              setActiveListVenueIds(ids);
              setActiveListCustomPlaces(listCustom);
              setActiveShortlistTitle(title?.trim() || "Selected List");
              setActiveListAuthorName(user?.displayName || `${cfg.name} Diner`);
              setTab("map");
              const unpinned = listCustom.filter(
                (p) => typeof p.lat !== "number" || typeof p.lng !== "number"
              ).length;
              if (unpinned > 0) {
                pushToast(
                  `Showing pinned spots on map (${unpinned} custom spot${
                    unpinned === 1 ? "" : "s"
                  } without coordinates)`
                );
              }
            }}
            onOpenBookingModal={openVenueBooking}
            onViewSavedOnMap={() => {
              resetAllFilters();
              setFilters({
                ...DEFAULT_FILTERS,
                savedOnly: true
              });
              setTab("map");
            }}
            onViewAllVisitedOnMap={() => {
              resetAllFilters();
              setFilters({
                ...DEFAULT_FILTERS,
                triedOnly: true
              });
              setTab("map");
            }}
            userDisplayName={user?.displayName || `${cfg.name} Diner`}
            isAuthenticated={Boolean(user)}
          />
        )}

        {tab === "social" && (
          <div className="space-y-4">
            {(socialSub === "meetups" || socialSub === "match") && (
              <h1 className="sr-only">
                {cfg.name} Social, Meetups &amp; Community
              </h1>
            )}
            <div>
              <button
                type="button"
                onClick={() => selectNavTab("timeline")}
                className="btn-press inline-flex items-center gap-1 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
              >
                ← Back to Explore
              </button>
            </div>
            <div
              role="tablist"
              aria-label="Social sections"
              onKeyDown={(e) => {
                const subIds: SocialSubId[] = [
                  "meetups",
                  "match",
                  "curators",
                  "snapshots"
                ];
                const idx = subIds.indexOf(socialSub);
                let nextSub: SocialSubId | null = null;
                if (e.key === "ArrowRight") {
                  nextSub = subIds[(idx + 1) % subIds.length];
                } else if (e.key === "ArrowLeft") {
                  nextSub = subIds[(idx - 1 + subIds.length) % subIds.length];
                } else if (e.key === "Home") {
                  nextSub = subIds[0];
                } else if (e.key === "End") {
                  nextSub = subIds[subIds.length - 1];
                }
                if (nextSub) {
                  e.preventDefault();
                  setSocialSub(nextSub);
                  socialTabRefs.current[nextSub]?.focus();
                }
              }}
              className="inline-flex flex-wrap rounded-full border border-line bg-surface p-1 gap-1"
            >
              {(
                [
                  ["meetups", `Meetups (${meetups.length})`],
                  [
                    "match",
                    matchedTablesCount > 0
                      ? `Table Drops (${matchedTablesCount})`
                      : "Table Drops"
                  ],
                  ["curators", `Curators (${topCreators.length})`],
                  ["snapshots", `Snapshots (${snapshots.length})`]
                ] as Array<[SocialSubId, string]>
              ).map(([sid, label]) => (
                <button
                  key={sid}
                  ref={(el) => {
                    socialTabRefs.current[sid] = el;
                  }}
                  id={`social-tab-${sid}`}
                  type="button"
                  role="tab"
                  aria-selected={socialSub === sid}
                  aria-controls="social-tabpanel"
                  tabIndex={socialSub === sid ? 0 : -1}
                  onClick={() => setSocialSub(sid)}
                  className={`btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    socialSub === sid
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div
              id="social-tabpanel"
              role="tabpanel"
              aria-labelledby={`social-tab-${socialSub}`}
            >
            {socialSub === "meetups" && (
              <>
                {effectiveBookings.length > 0 && (
                  <div className="mb-4 rounded-2xl border-[1.5px] border-matcha bg-surface p-4 shadow-card space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-matcha-ink">
                          Saved Reservations ({effectiveBookings.length})
                        </span>
                        <h2 className="font-display text-base font-bold text-ink">
                          My Upcoming Bookings
                        </h2>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {convex?.isLive && convex.user ? (
                          convex.pushEnabled ? (
                            <span className="rounded-full bg-matcha-soft border border-matcha-border px-2.5 py-0.5 text-[10.5px] font-semibold text-matcha-ink">
                              Cloud synced · Push reminders on
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setAuthOpen(true)}
                              className="min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] rounded-full bg-subtle border border-line-strong px-2.5 py-0.5 text-[10.5px] font-semibold text-ink hover:border-ink"
                            >
                              Cloud synced · Enable push alerts
                            </button>
                          )
                        ) : (
                          <span className="rounded-full bg-subtle border border-line px-2.5 py-0.5 text-[10.5px] font-semibold text-muted">
                            Saved on this device{convex?.isLive ? " · Sign in for cloud sync & push alerts" : ""}
                          </span>
                        )}
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {effectiveBookings.map((bk) => {
                        const matchedVenue =
                          venues.find((v) => v.id === bk.venueId) ||
                          allMultiCityVenues.find((v) => v.id === bk.venueId);
                        const bookingTz = matchedVenue?.city
                          ? CITY_CONFIGS[matchedVenue.city].timezone
                          : cfg.timezone;
                        const slotMs = parseZonedDateTimeToMs(
                          bk.dateTimeLocal,
                          bookingTz
                        );
                        const formattedSlot = Number.isFinite(slotMs)
                          ? new Date(slotMs).toLocaleString("en-AU", {
                              timeZone: bookingTz,
                              weekday: "short",
                              month: "short",
                              day: "numeric",
                              hour: "numeric",
                              minute: "2-digit"
                            })
                          : bk.dateTimeLocal.replace("T", " · ");
                        const calCheck = Number.isFinite(slotMs)
                          ? checkCalendarConflict(calendarEvents, slotMs, 90)
                          : { free: true };
                        return (
                          <div
                            key={bk.id}
                            className="rounded-xl border border-line bg-subtle p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (matchedVenue) {
                                      if (matchedVenue.city !== activeCity) {
                                        handleSwitchCity(matchedVenue.city);
                                      }
                                      setSelectedVenueId(matchedVenue.id);
                                    }
                                  }}
                                  className="font-display text-sm font-bold text-ink hover:text-accent truncate text-left"
                                >
                                  {bk.venueName}
                                </button>
                                <div className="text-[11px] text-muted">
                                  {formattedSlot} · {bk.guests}p ·{" "}
                                  {bk.provider || "Direct"}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveBooking(bk.id)}
                                aria-label={`Remove booking at ${bk.venueName}`}
                                className="min-w-[44px] min-h-[44px] [@media(pointer:fine)]:sm:min-w-[28px] [@media(pointer:fine)]:sm:min-h-[28px] inline-flex items-center justify-center rounded-lg border border-line-strong bg-surface px-2 py-0.5 text-xs font-bold text-muted hover:text-ink hover:border-ink"
                              >
                                ×
                              </button>
                            </div>
                            {calendarEvents.length > 0 && (
                              <div>
                                <span
                                  className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                                    calCheck.free
                                      ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                                      : "bg-rush-soft border-rush-border text-rush-ink"
                                  }`}
                                >
                                  {calCheck.free
                                    ? "Calendar Free"
                                    : `Conflict: ${calCheck.conflictTitle}`}
                                </span>
                              </div>
                            )}
                            <div className="flex flex-wrap gap-1.5">
                              {matchedVenue && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (matchedVenue.city !== activeCity) {
                                      handleSwitchCity(matchedVenue.city);
                                    }
                                    const bookingMode: HostTablePreset["bookingMode"] =
                                      matchedVenue.deal?.platforms.includes(
                                        "first_table"
                                      )
                                        ? "host_first_table"
                                        : matchedVenue.deal?.platforms.includes(
                                              "eatclub"
                                            )
                                          ? "host_eatclub"
                                          : "standard";
                                    const seats = Math.max(
                                      2,
                                      Math.min(10, bk.guests >= 2 ? bk.guests : 4)
                                    );
                                    handleShareBookingAsGroupTable({
                                      venue: matchedVenue,
                                      title: `Table at ${matchedVenue.name} (${seats} seats)`,
                                      seats,
                                      bookingMode,
                                      dateTime: bk.dateTimeLocal,
                                      description: `Reserved ${seats} seats at ${matchedVenue.name} (${matchedVenue.neighborhood}) via ${bk.provider || "Direct"}. Join our table!`
                                    });
                                  }}
                                  className="btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-matcha-border bg-matcha-soft px-2.5 py-1 text-[11px] font-bold text-matcha-ink hover:bg-matcha hover:text-white"
                                >
                                  Share as Group Table
                                </button>
                              )}
                              {matchedVenue && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    downloadBookingIcs(
                                      matchedVenue,
                                      bk.dateTimeLocal,
                                      bk.guests
                                    )
                                  }
                                  className="btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                                >
                                  + .ics
                                </button>
                              )}
                              {matchedVenue && (
                                <a
                                  href={buildDirectDirectionsUrl(
                                    matchedVenue.lat,
                                    matchedVenue.lng,
                                    undefined,
                                    undefined,
                                    matchedVenue.name,
                                    matchedVenue.address,
                                    matchedVenue.neighborhood,
                                    undefined,
                                    undefined,
                                    matchedVenue.city
                                  )}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                                >
                                  Directions ↗
                                </a>
                              )}
                              {bk.bookingUrl && isSafeHttpUrl(bk.bookingUrl) && (
                                <a
                                  href={bk.bookingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="btn-press inline-flex items-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line-strong bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
                                >
                                  Open ↗
                                </a>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
                <MeetupsView
                city={activeCity}
                meetups={meetups}
                venues={venues}
                reviewStatsByVenue={reviewStatsByVenue}
                nowDate={nowDate}
                rsvpState={rsvpState}
                rsvpsIncludedInCounts={Boolean(convex?.isLive && convex.user)}
                savedIds={savedIds}
                lists={allLists}
                isConvexLive={Boolean(convex?.isLive)}
                highlightedMeetupId={highlightedMeetupId}
                calendarEvents={calendarEvents}
                referralOverrides={referralOverrides}
                onToggleRsvp={toggleRsvp}
                userSocials={effectiveSocials}
                onCreateMeetup={async (item) => {
                  let resolvedId = item.id;
                  if (convex?.isLive) {
                    if (!convex.user) {
                      setAuthOpen(true);
                      pushToast("Sign in to publish live to wheresgood.food");
                      return false;
                    }
                    try {
                      const createdId = await convex.onCreateMeetup(item);
                      if (typeof createdId === "string" && createdId.trim()) {
                        resolvedId = createdId.trim();
                      }
                    } catch (err) {
                      pushToast(
                        err instanceof Error
                          ? err.message
                          : "Could not publish group table"
                      );
                      return false;
                    }
                  } else {
                    setLocalMeetups((prev) => [item, ...prev]);
                  }
                  setHostTargetVenue(null);
                  setHostTablePreset(null);
                  pushToast(
                    item.tweetOptIn && item.hostXHandle
                      ? "Published group table & queued @wheresgoodfood shoutout"
                      : "Published group table"
                  );
                  return resolvedId;
                }}
                onUpdateMeetup={async (args) => {
                  if (convex?.isLive) {
                    if (!convex.user) {
                      setAuthOpen(true);
                      pushToast("Sign in to edit your table");
                      return false;
                    }
                    try {
                      await convex.onUpdateMeetup(args);
                      pushToast("Updated group table");
                      return true;
                    } catch (err) {
                      pushToast(
                        err instanceof Error
                          ? err.message
                          : "Could not update group table"
                      );
                      return false;
                    }
                  } else {
                    setLocalMeetups((prev) =>
                      prev.map((m) =>
                        m.id === args.meetupId
                          ? {
                              ...m,
                              title: args.title,
                              startsAtIso: args.startsAtIso,
                              dateGroup: args.dateGroup,
                              timeLabel: args.timeLabel,
                              seatsTotal: args.seatsTotal,
                              bookingMode: args.bookingMode,
                              description: args.description,
                              lumaUrl: args.lumaUrl,
                              guestNote: args.guestNote
                            }
                          : m
                      )
                    );
                    pushToast("Updated group table");
                    return true;
                  }
                }}
                onCancelMeetup={async (meetupId) => {
                  if (convex?.isLive) {
                    if (!convex.user) {
                      setAuthOpen(true);
                      pushToast("Sign in to cancel your table");
                      return;
                    }
                    try {
                      await convex.onCancelMeetup(meetupId);
                      pushToast("Cancelled group table");
                    } catch (err) {
                      pushToast(
                        err instanceof Error
                          ? err.message
                          : "Could not cancel group table"
                      );
                    }
                  } else {
                    setLocalMeetups((prev) =>
                      prev.filter((m) => m.id !== meetupId)
                    );
                    pushToast("Cancelled group table");
                  }
                }}
                onPostTableMessage={async (meetupId, body) => {
                  if (!convex?.isLive || !convex.user) {
                    setAuthOpen(true);
                    pushToast("Sign in to send table messages");
                    return;
                  }
                  try {
                    await convex.onPostTableMessage(meetupId, body);
                  } catch (err) {
                    pushToast(
                      err instanceof Error
                        ? err.message
                        : "Could not send message"
                    );
                  }
                }}
                onMarkAttendance={async (args) => {
                  if (!convex?.isLive || !convex.user) return;
                  try {
                    await convex.onMarkAttendance(args);
                    pushToast(
                      args.attendance === "attended"
                        ? "Marked attendee as Showed Up"
                        : args.attendance === "no_show"
                          ? "Marked attendee as No-Show"
                          : "Marked attendee as Excused"
                    );
                  } catch (err) {
                    pushToast(
                      err instanceof Error
                        ? err.message
                        : "Could not update attendance"
                    );
                  }
                }}
                onOpenCalendarSync={() => setCalendarOpen(true)}
                onOpenGroupMatch={() => setSocialSub("match")}
                pushAvailable={Boolean(convex?.isLive && convex.vapidPublicKey)}
                pushEnabled={Boolean(convex?.pushEnabled)}
                onTogglePushAlerts={handleTogglePushAlerts}
                defaultVenue={hostTargetVenue}
                defaultPreset={hostTablePreset}
                userDisplayName={user?.displayName || "Community Host"}
                userXHandle={effectiveSocials?.xHandle}
              />
              </>
            )}

            {socialSub === "match" && (
              <TableMatchView
                key={`table-match-${sessionResetKey}`}
                city={activeCity}
                matches={matches}
                venues={venues}
                reviewStatsByVenue={reviewStatsByVenue}
                cuisines={cuisines}
                tasteProfile={tasteProfile}
                triedMap={triedMap}
                dislikedIds={dislikedIds}
                onOpenVenue={(v) => setSelectedVenueId(v.id)}
                onHostMeetupAtVenue={(v) => {
                  setHostTargetVenue(v);
                  setSocialSub("meetups");
                }}
                matchStates={matchStates}
                calendarEvents={calendarEvents}
                referralOverrides={referralOverrides}
                userDisplayName={user?.displayName || `${cfg.name} Diner`}
                userHandle={user?.handle}
                userSocials={effectiveSocials}
                userSavedVenueIds={Array.from(savedIds)}
                userTriedVenueIds={Object.keys(triedMap)}
                onSaveUserSocials={(socials) =>
                  handleUpdateProfile({
                    displayName: user?.displayName,
                    socials
                  })
                }
                onOpenProfile={() => setAuthOpen(true)}
                onJoinMatch={async (m) => {
                  if (convex?.isLive) {
                    if (!convex.user) {
                      setAuthOpen(true);
                      pushToast("Sign in to publish live to wheresgood.food");
                      return false;
                    }
                    try {
                      await convex.onJoinTableDrop(m);
                    } catch (err) {
                      pushToast(
                        err instanceof Error
                          ? err.message
                          : "Could not join Table Drop"
                      );
                      return false;
                    }
                  } else {
                    const next = [{ ...m, isMine: true }, ...localMatches];
                    setLocalMatches(next);
                    persistUserStorage("wg_matches_v1", next);
                  }
                  pushToast(
                    m.tweetOptIn && m.socials?.xHandle
                      ? "Joined Table Drop & queued @wheresgoodfood shoutout"
                      : "Joined Table Drop"
                  );
                  return true;
                }}
                onLeaveMatch={async (profileId) => {
                  if (convex?.isLive) {
                    if (!convex.user) {
                      setAuthOpen(true);
                      pushToast("Sign in to manage your live drop seat");
                      return;
                    }
                    try {
                      await convex.onLeaveTableDrop(profileId);
                    } catch (err) {
                      pushToast(
                        err instanceof Error
                          ? err.message
                          : "Could not leave Table Drop right now"
                      );
                    }
                  } else {
                    const next = localMatches.filter((p) => p.id !== profileId);
                    setLocalMatches(next);
                    persistUserStorage("wg_matches_v1", next);
                  }
                }}
                onUpdateMatchState={async (nextState) => {
                  if (convex?.isLive) {
                    if (!convex.user) {
                      setAuthOpen(true);
                      pushToast("Sign in to update live table state");
                      return;
                    }
                    await convex.onUpsertTableMatchState(nextState);
                  } else {
                    const next = {
                      ...localMatchStates,
                      [nextState.matchKey]: nextState
                    };
                    setLocalMatchStates(next);
                    persistUserStorage("wg_match_states_v1", next);
                  }
                }}
                onPublishToMeetups={async (meetup) => {
                  const meetupWithCity: MeetupItem = {
                    ...meetup,
                    city: activeCity,
                    tweetOptIn: false
                  };
                  if (convex?.isLive && convex.user) {
                    const createdId = await convex.onCreateMeetup(meetupWithCity);
                    return createdId || meetup.id;
                  }
                  setLocalMeetups((prev) => {
                    if (prev.some((m) => m.id === meetupWithCity.id)) {
                      return prev.map((m) =>
                        m.id === meetupWithCity.id ? meetupWithCity : m
                      );
                    }
                    return [meetupWithCity, ...prev];
                  });
                  return meetup.id;
                }}
              />
            )}

            {socialSub === "curators" && (
              <CuratorsView
                city={activeCity}
                venues={venues}
                onSelectCreator={(handle) => {
                  setFilters((f) => ({ ...f, creator: handle }));
                  setExploreView("az");
                  setTab("timeline");
                }}
                onShareCreator={(handle) =>
                  pushToast(`Copied list link for ${handle}`)
                }
              />
            )}

            {socialSub === "snapshots" && (
              <SnapshotsView
                city={activeCity}
                snapshots={snapshots}
                venues={venues}
                onAddSnapshot={async (s) => {
                  if (convex?.isLive) {
                    if (!convex.user) {
                      setAuthOpen(true);
                      pushToast("Sign in to publish live to wheresgood.food");
                      return false;
                    }
                    try {
                      await convex.onAddSnapshot(s);
                    } catch (err) {
                      pushToast(
                        err instanceof Error
                          ? err.message
                          : "Could not post snapshot"
                      );
                      return false;
                    }
                  } else {
                    setLocalSnapshots((prev) => [s, ...prev]);
                  }
                  pushToast("Posted snapshot");
                  return true;
                }}
                onOpenVenue={(vid) => setSelectedVenueId(vid)}
                userDisplayName={user?.displayName || `${cfg.name} Diner`}
              />
            )}
            </div>
          </div>
        )}

        {tab === "deals" && (
          <div className="space-y-3">
            <div>
              <button
                type="button"
                onClick={() => selectNavTab("timeline")}
                className="btn-press inline-flex items-center gap-1 min-h-[44px] [@media(pointer:fine)]:sm:min-h-[34px] rounded-full border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
              >
                ← Back to Explore
              </button>
            </div>
            <DealsView
            key={`deals-${sessionResetKey}`}
            city={activeCity}
            venues={venues}
            offers={activeCityOffers}
            loyaltyProgressByOffer={effectiveOfferLoyalty}
            myClaims={
              convex?.isLive
                ? convex.myClaimsAndOffers.claims
                : localOwnerClaims
            }
            myOffers={
              convex?.isLive
                ? convex.myClaimsAndOffers.offers
                : localOwnerOffers
            }
            offerSubscription={effectiveOfferSub}
            userLocation={userLocation}
            radarCoords={radarCoords}
            initialClaimVenueId={claimTargetVenueId}
            pushEnabled={Boolean(convex?.pushEnabled)}
            isSignedIn={Boolean(user)}
            isConvexLive={Boolean(convex?.isLive)}
            referralOverrides={referralOverrides}
            onSaveReferrals={(next) => {
              setReferralOverrides(next);
              persistUserStorage("wg_refs", next);
              pushToast("Referral links saved");
            }}
            onOpenAuth={() => setAuthOpen(true)}
            onRequestGps={requestGps}
            onTogglePushAlerts={handleTogglePushAlerts}
            onCopyOfferCode={handleCopyOfferCode}
            onLogOfferProgress={handleLogOfferProgress}
            onRedeemOfferReward={handleRedeemOfferReward}
            onOpenVenue={(v) => {
              setSelectedCustomVenue(null);
              setHighlightedOfferId(null);
              setSelectedVenueId(v.id);
            }}
            onOpenOfferVenue={(venueId, offerId) => {
              setSelectedCustomVenue(null);
              setHighlightedOfferId(offerId ?? null);
              setSelectedVenueId(venueId);
            }}
            onHostAtVenue={(v) => {
              setHostTargetVenue(v);
              setSocialSub("meetups");
              setTab("social");
            }}
            onSaveOfferSubscription={async (args) => {
              if (convex?.isLive) {
                if (!convex.user) {
                  setAuthOpen(true);
                  pushToast("Sign in to subscribe to nearby offer alerts");
                  return false;
                }
                await convex.onUpsertOfferSubscription(args);
                pushToast("Offer alert preferences saved");
                return true;
              }
              const sameCityPrev =
                localOfferSub?.city === args.city ? localOfferSub : null;
              const nextLat = args.clearLocation
                ? undefined
                : typeof args.coarseLat === "number" &&
                    Number.isFinite(args.coarseLat)
                  ? quantizeCoarseClientCoord(args.coarseLat)
                  : sameCityPrev?.coarseLat;
              const nextLng = args.clearLocation
                ? undefined
                : typeof args.coarseLng === "number" &&
                    Number.isFinite(args.coarseLng)
                  ? quantizeCoarseClientCoord(args.coarseLng)
                  : sameCityPrev?.coarseLng;
              const nextSub: OfferSubscriptionPrefs = {
                city: args.city,
                enabled: args.enabled,
                notifyMode: args.notifyMode,
                radiusKm: args.radiusKm,
                channelPush: args.channelPush,
                channelEmail: args.channelEmail,
                ...(args.clearLocation
                  ? {}
                  : args.areaLabel
                    ? { areaLabel: args.areaLabel }
                    : sameCityPrev?.areaLabel
                      ? { areaLabel: sameCityPrev.areaLabel }
                      : {}),
                ...(typeof nextLat === "number" && typeof nextLng === "number"
                  ? {
                      coarseLat: nextLat,
                      coarseLng: nextLng,
                      hasLocation: true
                    }
                  : { hasLocation: false }),
                updatedAt: Date.now()
              };
              setLocalOfferSub(nextSub);
              persistUserStorage("wg_offer_sub_v1", nextSub);
              pushToast("Offer alert preferences saved locally");
              return true;
            }}
            onSubmitClaim={async (claim) => {
              if (convex?.isLive) {
                if (!convex.user) {
                  setAuthOpen(true);
                  pushToast("Sign in to submit a restaurant claim");
                  return false;
                }
                await convex.onSubmitClaim(claim);
                setClaimTargetVenueId(null);
                pushToast("Claim submitted for verification");
                return true;
              }
              const target =
                allMultiCityVenues.find((v) => v.id === claim.venueId) ||
                venues.find((v) => v.id === claim.venueId);
              const now = Date.now();
              const claimId = `local-claim-${now}`;
              const offerId = `local-offer-${now}`;
              const radiusKm = claim.offerRadiusKm ?? 2;
              const couponCode = claim.couponCode.trim().toUpperCase();
              const targetCity = target?.city ?? activeCity;
              const fallbackCenter = CITY_CONFIGS[targetCity].center;
              const nextClaim: OwnerClaimSummary = {
                id: claimId,
                venueId: claim.venueId,
                city: targetCity,
                venueName: target?.name ?? claim.venueId,
                neighborhood: target?.neighborhood ?? CITY_CONFIGS[targetCity].name,
                contactName: claim.contactName,
                ownerEmail: claim.ownerEmail,
                couponTitle: claim.couponTitle,
                couponCode,
                rewardType: claim.rewardType ?? "custom",
                ...(claim.discountPercent !== undefined
                  ? { discountPercent: claim.discountPercent }
                  : {}),
                ...(claim.discountAmountAud !== undefined
                  ? { discountAmountAud: claim.discountAmountAud }
                  : {}),
                ...(claim.freeItemName
                  ? { freeItemName: claim.freeItemName }
                  : {}),
                qualifierType: claim.qualifierType ?? "instant",
                ...(claim.requiredMeals !== undefined
                  ? { requiredMeals: claim.requiredMeals }
                  : {}),
                ...(claim.requiredSpendAud !== undefined
                  ? { requiredSpendAud: claim.requiredSpendAud }
                  : {}),
                ...(claim.spendMode ? { spendMode: claim.spendMode } : {}),
                ...(claim.venueNotes ? { venueNotes: claim.venueNotes } : {}),
                ...(claim.hoursOverride
                  ? { hoursOverride: claim.hoursOverride }
                  : {}),
                ...(claim.bookingUrlOverride
                  ? { bookingUrlOverride: claim.bookingUrlOverride }
                  : {}),
                ...(claim.instagramOverride
                  ? { instagramOverride: claim.instagramOverride }
                  : {}),
                offerRadiusKm: radiusKm,
                status: "verified",
                verifiedAt: now,
                createdAt: now
              };
              const nextOffer: VenueOwnerOffer = {
                id: offerId,
                claimId,
                venueId: claim.venueId,
                city: targetCity,
                venueName: nextClaim.venueName,
                neighborhood: nextClaim.neighborhood,
                lat: target?.lat ?? fallbackCenter.lat,
                lng: target?.lng ?? fallbackCenter.lng,
                title: claim.couponTitle,
                couponCode,
                rewardType: claim.rewardType ?? "custom",
                ...(claim.discountPercent !== undefined
                  ? { discountPercent: claim.discountPercent }
                  : {}),
                ...(claim.discountAmountAud !== undefined
                  ? { discountAmountAud: claim.discountAmountAud }
                  : {}),
                ...(claim.freeItemName
                  ? { freeItemName: claim.freeItemName }
                  : {}),
                qualifierType: claim.qualifierType ?? "instant",
                ...(claim.requiredMeals !== undefined
                  ? { requiredMeals: claim.requiredMeals }
                  : {}),
                ...(claim.requiredSpendAud !== undefined
                  ? { requiredSpendAud: claim.requiredSpendAud }
                  : {}),
                ...(claim.spendMode ? { spendMode: claim.spendMode } : {}),
                requiresStaffPin: false,
                redemptionCount: 0,
                radiusKm,
                targetMode: "nearby",
                active: true,
                createdAt: now,
                isLocalPreview: true
              };
              const updatedClaims = [
                nextClaim,
                ...localOwnerClaims.filter((c) => c.venueId !== claim.venueId)
              ];
              const updatedOffers = couponCode ? [nextOffer, ...localOwnerOffers] : localOwnerOffers;
              setLocalOwnerClaims(updatedClaims);
              setLocalOwnerOffers(updatedOffers);
              persistUserStorage("wg_local_claims_v1", updatedClaims);
              persistUserStorage("wg_local_offers_v1", updatedOffers);
              setClaimTargetVenueId(null);
              pushToast(couponCode ? "Shop verified & offer live in local preview" : "Listing saved in local preview only");
              return true;
            }}
            onUpdateOwnerVenueDetails={async (args) => {
              if (convex?.isLive) {
                await convex.onUpdateOwnerVenueDetails(args);
                pushToast("Venue details updated");
                return;
              }
              const updatedClaims = localOwnerClaims.map((c) =>
                c.id === args.claimId
                  ? {
                      ...c,
                      venueNotes: args.venueNotes,
                      hoursOverride: args.hoursOverride,
                      bookingUrlOverride: args.bookingUrlOverride,
                      instagramOverride: args.instagramOverride
                    }
                  : c
              );
              setLocalOwnerClaims(updatedClaims);
              persistUserStorage("wg_local_claims_v1", updatedClaims);
              pushToast("Venue details updated locally");
            }}
            onUpsertVenueOffer={async (args) => {
              if (convex?.isLive) {
                const res = await convex.onUpsertVenueOffer(args);
                pushToast(
                  args.offerId ? "Shop offer updated" : "Shop offer published"
                );
                return res;
              }
              const now = Date.now();
              const expiresAt =
                typeof args.expiresInDays === "number" &&
                Number.isFinite(args.expiresInDays) &&
                args.expiresInDays > 0
                  ? now + args.expiresInDays * 86_400_000
                  : undefined;
              const couponCode = args.couponCode.trim().toUpperCase();
              const cleanPin =
                args.staffPinCode !== undefined
                  ? args.staffPinCode.trim().toUpperCase() || undefined
                  : undefined;
              if (args.offerId) {
                const updatedOffers = localOwnerOffers.map((o) => {
                  if (o.id !== args.offerId) return o;
                  const nextPin = args.clearStaffPin
                    ? undefined
                    : args.staffPinCode !== undefined
                      ? cleanPin
                      : o.staffPinCode;
                  return {
                    ...o,
                    title: args.title,
                    description: args.description,
                    couponCode,
                    badgeLabel: args.badgeLabel,
                    rewardType: args.rewardType ?? "custom",
                    discountPercent: args.discountPercent,
                    discountAmountAud: args.discountAmountAud,
                    freeItemName: args.freeItemName,
                    qualifierType: args.qualifierType ?? "instant",
                    requiredMeals: args.requiredMeals,
                    requiredSpendAud: args.requiredSpendAud,
                    spendMode: args.spendMode,
                    staffPinCode: nextPin,
                    requiresStaffPin: Boolean(nextPin),
                    radiusKm: args.radiusKm,
                    targetMode: args.targetMode,
                    active: args.active ?? o.active,
                    ...(expiresAt !== undefined ? { expiresAt } : {})
                  };
                });
                setLocalOwnerOffers(updatedOffers);
                persistUserStorage("wg_local_offers_v1", updatedOffers);
                pushToast("Shop offer updated locally");
                return { offerId: args.offerId };
              }
              const claim = localOwnerClaims.find((c) => c.id === args.claimId);
              const target = claim
                ? allMultiCityVenues.find((v) => v.id === claim.venueId) ||
                  venues.find((v) => v.id === claim.venueId)
                : undefined;
              const targetCity = claim?.city ?? target?.city ?? activeCity;
              const fallbackCenter = CITY_CONFIGS[targetCity].center;
              const newId = `local-offer-${now}`;
              const created: VenueOwnerOffer = {
                id: newId,
                claimId: args.claimId,
                venueId: claim?.venueId ?? target?.id ?? "",
                city: targetCity,
                venueName: claim?.venueName ?? target?.name ?? "Verified Shop",
                neighborhood:
                  claim?.neighborhood ??
                  target?.neighborhood ??
                  CITY_CONFIGS[targetCity].name,
                lat: target?.lat ?? fallbackCenter.lat,
                lng: target?.lng ?? fallbackCenter.lng,
                title: args.title,
                ...(args.description ? { description: args.description } : {}),
                couponCode,
                ...(args.badgeLabel ? { badgeLabel: args.badgeLabel } : {}),
                rewardType: args.rewardType ?? "custom",
                ...(args.discountPercent !== undefined
                  ? { discountPercent: args.discountPercent }
                  : {}),
                ...(args.discountAmountAud !== undefined
                  ? { discountAmountAud: args.discountAmountAud }
                  : {}),
                ...(args.freeItemName
                  ? { freeItemName: args.freeItemName }
                  : {}),
                qualifierType: args.qualifierType ?? "instant",
                ...(args.requiredMeals !== undefined
                  ? { requiredMeals: args.requiredMeals }
                  : {}),
                ...(args.requiredSpendAud !== undefined
                  ? { requiredSpendAud: args.requiredSpendAud }
                  : {}),
                ...(args.spendMode ? { spendMode: args.spendMode } : {}),
                ...(cleanPin ? { staffPinCode: cleanPin } : {}),
                requiresStaffPin: Boolean(cleanPin),
                redemptionCount: 0,
                radiusKm: args.radiusKm,
                targetMode: args.targetMode,
                active: args.active ?? true,
                ...(expiresAt !== undefined ? { expiresAt } : {}),
                createdAt: now,
                isLocalPreview: true
              };
              const updatedOffers = [created, ...localOwnerOffers];
              setLocalOwnerOffers(updatedOffers);
              persistUserStorage("wg_local_offers_v1", updatedOffers);
              pushToast("Shop offer published locally");
              return { offerId: newId };
            }}
            onToggleVenueOfferActive={async (args) => {
              if (convex?.isLive) {
                await convex.onToggleVenueOfferActive(args);
                pushToast(
                  args.active ? "Offer activated" : "Offer paused"
                );
                return;
              }
              const updatedOffers = localOwnerOffers.map((o) =>
                o.id === args.offerId ? { ...o, active: args.active } : o
              );
              setLocalOwnerOffers(updatedOffers);
              persistUserStorage("wg_local_offers_v1", updatedOffers);
              pushToast(
                args.active ? "Offer activated locally" : "Offer paused locally"
              );
            }}
            onDeleteVenueOffer={async (offerId) => {
              if (convex?.isLive) {
                await convex.onDeleteVenueOffer(offerId);
                pushToast("Offer removed");
                return;
              }
              const updatedOffers = localOwnerOffers.filter(
                (o) => o.id !== offerId
              );
              setLocalOwnerOffers(updatedOffers);
              persistUserStorage("wg_local_offers_v1", updatedOffers);
              pushToast("Offer removed locally");
            }}
            onEstimateOfferReach={async (args) => {
              if (convex?.isLive) {
                return await convex.onEstimateOfferReach(args);
              }
              const claim = localOwnerClaims.find((c) => c.id === args.claimId);
              const target = claim
                ? allMultiCityVenues.find((v) => v.id === claim.venueId) ||
                  venues.find((v) => v.id === claim.venueId)
                : undefined;
              const targetCity = claim?.city ?? target?.city ?? activeCity;
              const fallbackCenter = CITY_CONFIGS[targetCity].center;
              const matched = effectiveOfferSub
                ? matchOfferSubscriberLocal(effectiveOfferSub, {
                    city: targetCity,
                    targetMode: args.targetMode,
                    radiusKm: args.radiusKm,
                    lat: target?.lat ?? fallbackCenter.lat,
                    lng: target?.lng ?? fallbackCenter.lng
                  }).matched
                : false;
              if (matched && effectiveOfferSub) {
                return {
                  label: "1–2 matching subscribers (local preview)",
                  exactCount: null,
                  hasPush: effectiveOfferSub.channelPush,
                  hasEmail: effectiveOfferSub.channelEmail
                };
              }
              return {
                label: "0 matching subscribers yet",
                exactCount: 0,
                hasPush: false,
                hasEmail: false
              };
            }}
            onBroadcastVenueOffer={async (offerId) => {
              if (convex?.isLive) {
                const res = await convex.onBroadcastVenueOffer(offerId);
                pushToast("Offer alert broadcast queued");
                return res;
              }
              const now = Date.now();
              const offer = localOwnerOffers.find((o) => o.id === offerId);
              const matched =
                offer && effectiveOfferSub
                  ? matchOfferSubscriberLocal(effectiveOfferSub, offer).matched
                  : false;
              const updatedOffers = localOwnerOffers.map((o) =>
                o.id === offerId
                  ? {
                      ...o,
                      broadcastCount: (o.broadcastCount ?? 0) + 1,
                      lastBroadcastAt: now,
                      lastBroadcastReach: matched ? 1 : 0
                    }
                  : o
              );
              setLocalOwnerOffers(updatedOffers);
              persistUserStorage("wg_local_offers_v1", updatedOffers);
              pushToast("Simulated offer broadcast in local preview");
              return {
                scheduled: true,
                logId: `local-broadcast-${now}`
              };
            }}
          />
          </div>
        )}

        {showMicroPulse && (
          <div className="rounded-2xl border border-line bg-surface px-4 py-2.5 shadow-card flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-ink">
              Finding a great spot so far?
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  emitInteraction("feedback_submit", "micro_pulse", "positive");
                  dismissMicroPulse();
                  pushToast("Glad it's helping!");
                }}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-matcha-border bg-matcha-soft px-2.5 py-1 text-[11px] font-semibold text-matcha-ink"
              >
                Yes 👍
              </button>
              <button
                type="button"
                onClick={() => {
                  dismissMicroPulse();
                  openFeedbackModal({
                    category: "ux",
                    title: "Friction finding a spot"
                  });
                }}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line bg-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-ink"
              >
                Something&apos;s missing / buggy
              </button>
              <button
                type="button"
                onClick={dismissMicroPulse}
                aria-label="Dismiss quick feedback check"
                className="min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] inline-flex items-center justify-center rounded-lg border border-line-strong bg-surface text-sm text-muted hover:text-ink"
              >
                ×
              </button>
            </div>
          </div>
        )}
      </main>

      {/* Editorial Footer + 5-Second UX Pulse */}
      <footer className="border-t border-line bg-surface/85 py-6">
        <div className="mx-auto max-w-7xl px-3.5 sm:px-6 flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-md space-y-1.5">
            <div className="flex items-center gap-2">
              <strong className="font-display text-sm font-bold text-ink">
                wheresgood.food · {cfg.name} Atlas
              </strong>
              <span className="font-mono text-[10.5px] text-muted">
                {allCatalogCount} spots ({foodAndDrinkVenues.length} dining)
              </span>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              {activeCity === "melbourne"
                ? "Open-data Melbourne dining atlas across CBD laneways, Fitzroy, Collingwood, Carlton & inner suburbs."
                : "Open-data Sydney dining atlas built for NeurIPS 2026 attendees around ICC Sydney."}
            </p>
            <div className="pt-1 flex flex-wrap items-center gap-2 text-xs">
              <OfficialXLink variant="ink" size="sm" />
              <Link
                href={activeCity === "melbourne" ? "/sheets?city=melbourne" : "/sheets"}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-full border border-line bg-subtle px-3 py-1 text-[11px] font-semibold text-ink hover:border-ink transition"
              >
                Viral Sheets
              </Link>
              <span className="text-[11px] text-muted">
                Tag @wheresgoodfood on X for nearby recs, CLI commands, group tables, table drops, or place requests
              </span>
            </div>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (uxPulseSending) return;
              persistUserStorage("wg_ux_pulse_v1", uxPulse);
              const trimmedNote = uxPulse.note.trim();
              if (trimmedNote.length < 10) {
                openFeedbackModal({
                  category: "ux",
                  ...(uxPulse.rating >= 1 && uxPulse.rating <= 5
                    ? { rating: uxPulse.rating }
                    : {}),
                  title:
                    trimmedNote.length >= 4
                      ? trimmedNote
                      : uxPulse.rating
                        ? `Quick UX rating: ${uxPulse.rating}/5`
                        : "",
                  details: trimmedNote
                });
                return;
              }

              uxPulseAbortRef.current?.abort();
              const controller = new AbortController();
              uxPulseAbortRef.current = controller;
              setUxPulseSending(true);
              setUxPulsePrUrl(null);
              try {
                const vp: "mobile" | "desktop" =
                  typeof window !== "undefined" && window.innerWidth < 768
                    ? "mobile"
                    : "desktop";
                const pagePath =
                  typeof window !== "undefined"
                    ? `${window.location.pathname}${window.location.search}`.slice(
                        0,
                        160
                      )
                    : "/";
                const resp = await fetch("/api/feedback", {
                  method: "POST",
                  signal: controller.signal,
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({
                    category: "ux",
                    ...(uxPulse.rating >= 1 && uxPulse.rating <= 5
                      ? { rating: uxPulse.rating }
                      : {}),
                    title: trimmedNote.slice(0, 120),
                    details: trimmedNote,
                    city: activeCity,
                    activeTab: tab,
                    pagePath,
                    viewport: vp,
                    inAppBrowser: inAppBrowserKind,
                    ...(user?.handle ? { authorHandle: user.handle } : {}),
                    openedAtMs: pageMountedAtRef.current || Date.now() - 5000
                  })
                });
                const data = (await resp.json().catch(() => ({}))) as {
                  ok?: boolean;
                  mode?: "pr_opened" | "queued";
                  feedbackKey?: string;
                  prNumber?: number;
                  prUrl?: string;
                };
                if (!mountedRef.current || controller.signal.aborted) return;
                if (resp.ok && data.ok) {
                  const prUrlSafe =
                    typeof data.prUrl === "string" && isSafeHttpUrl(data.prUrl)
                      ? data.prUrl
                      : null;
                  setUxPulsePrUrl(prUrlSafe);
                  setUxPulseSavedLabel(
                    data.mode === "pr_opened" && data.prNumber
                      ? `PR #${data.prNumber}`
                      : "SENT"
                  );
                  emitInteraction(
                    "feedback_submit",
                    data.feedbackKey || "ux-pulse",
                    `ux:${data.mode || "queued"}`
                  );
                  pushToast(
                    data.mode === "pr_opened" && data.prNumber
                      ? `Filed UX feedback as PR #${data.prNumber}`
                      : "UX feedback sent & queued for review PR"
                  );
                } else {
                  setUxPulseSavedLabel("SAVED LOCAL");
                  pushToast("Saved note locally — open Feedback Form to retry");
                }
              } catch (err) {
                if (
                  !mountedRef.current ||
                  controller.signal.aborted ||
                  (err instanceof DOMException && err.name === "AbortError")
                ) {
                  return;
                }
                setUxPulseSavedLabel("SAVED LOCAL");
                pushToast("Saved note locally — open Feedback Form to retry");
              } finally {
                if (uxPulseAbortRef.current === controller) {
                  uxPulseAbortRef.current = null;
                }
                if (mountedRef.current) {
                  setUxPulseSending(false);
                }
              }
            }}
            className="flex-1 min-w-[290px] max-w-md rounded-2xl border border-line bg-surface p-3.5 shadow-card space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <strong className="text-xs font-bold text-ink">
                5-Second UX Pulse · Quick Feedback
              </strong>
              <div className="flex items-center gap-2">
                {uxPulsePrUrl ? (
                  <a
                    href={uxPulsePrUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-mono text-[10px] font-bold text-accent underline"
                  >
                    {uxPulseSavedLabel || "VIEW PR"} ↗
                  </a>
                ) : (
                  uxPulseSavedLabel && (
                    <span className="font-mono text-[10px] font-bold text-accent">
                      {uxPulseSavedLabel}
                    </span>
                  )
                )}
              </div>
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span id="ux-pulse-ease-label" className="text-[11px] text-muted">
                Ease of finding a spot (1–5):
              </span>
              <div
                role="group"
                aria-labelledby="ux-pulse-ease-label"
                className="flex gap-1"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    aria-label={`Rate ease of finding a spot ${n} out of 5`}
                    aria-pressed={uxPulse.rating === n}
                    onClick={() => {
                      const next = { ...uxPulse, rating: n };
                      setUxPulse(next);
                      persistUserStorage("wg_ux_pulse_v1", next);
                    }}
                    className={`min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] rounded-lg font-mono text-xs font-bold border ${
                      uxPulse.rating === n
                        ? "bg-accent border-accent text-white"
                        : "bg-subtle border-line-strong text-ink hover:border-ink"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <input
                type="text"
                aria-label="Quick feedback note or bug report"
                value={uxPulse.note}
                onChange={(e) =>
                  setUxPulse((p) => ({ ...p, note: e.target.value }))
                }
                placeholder="1-line friction note or bug (10+ chars sends directly)..."
                className="flex-1 min-w-[160px] min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl border border-line-strong bg-subtle px-2.5 py-1.5 text-base sm:text-xs text-ink"
              />
              <button
                type="submit"
                disabled={uxPulseSending}
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl bg-ink px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 shrink-0"
              >
                {uxPulseSending ? "Sending..." : "Send"}
              </button>
              <button
                type="button"
                onClick={() =>
                  openFeedbackModal({
                    category: "bug",
                    ...(uxPulse.rating >= 1 && uxPulse.rating <= 5
                      ? { rating: uxPulse.rating }
                      : {}),
                    details: uxPulse.note.trim()
                  })
                }
                className="btn-press inline-flex items-center justify-center min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-xl border border-line-strong bg-surface px-2.5 py-1.5 text-xs font-semibold text-ink hover:border-ink shrink-0"
              >
                Full Form
              </button>
            </div>
          </form>
        </div>
      </footer>

      {/* MOBILE FIXED BOTTOM TAB BAR (3 Focused 44px+ Thumb Targets) */}
      <MobileNavigation current={tab} count={passportBadgeCount} onSelect={selectNavTab} />

      {/* Instant Command Palette (0ms Open) */}
      <ModalShell
        open={cmdOpen}
        onClose={() => setCmdOpen(false)}
        ariaLabel="Command Palette"
        layer="modal"
        placement="top"
        backdropClassName="bg-ink/45 dark:bg-black/70 sm:backdrop-blur-[3px]"
      >
        {({ maxCardHeight, handleClose }) => (
          <div
            style={
              maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
            }
            className="anim-modal-fade relative z-10 w-full max-w-xl max-h-[calc(100dvh-5rem)] flex flex-col overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-float"
          >
            <div className="shrink-0 flex items-center gap-2 border-b border-line px-3.5 py-2.5">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth={2}
                className="w-4 h-4 text-muted shrink-0"
                aria-hidden="true"
              >
                <circle cx="11" cy="11" r="7" />
                <path d="M21 21l-4.3-4.3" strokeLinecap="round" />
              </svg>
              <input
                id="cmdInput"
                type="search"
                role="combobox"
                aria-expanded={cmdOpen}
                aria-controls="cmdListbox"
                aria-autocomplete="list"
                aria-label={`Search ${cfg.name} spots or quick actions`}
                aria-activedescendant={
                  cmdOptions[cmdIndex]
                    ? `cmd-opt-${cmdOptions[cmdIndex].id}`
                    : undefined
                }
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (!cmdOptions.length) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    const nextIdx = (cmdIndex + 1) % cmdOptions.length;
                    setCmdIndex(nextIdx);
                    const nextOpt = cmdOptions[nextIdx];
                    if (nextOpt) {
                      if (cmdScrollRafRef.current !== null) {
                        cancelAnimationFrame(cmdScrollRafRef.current);
                      }
                      cmdScrollRafRef.current = requestAnimationFrame(() => {
                        cmdScrollRafRef.current = null;
                        document
                          .getElementById(`cmd-opt-${nextOpt.id}`)
                          ?.scrollIntoView({ block: "nearest" });
                      });
                    }
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    const nextIdx =
                      (cmdIndex - 1 + cmdOptions.length) % cmdOptions.length;
                    setCmdIndex(nextIdx);
                    const nextOpt = cmdOptions[nextIdx];
                    if (nextOpt) {
                      if (cmdScrollRafRef.current !== null) {
                        cancelAnimationFrame(cmdScrollRafRef.current);
                      }
                      cmdScrollRafRef.current = requestAnimationFrame(() => {
                        cmdScrollRafRef.current = null;
                        document
                          .getElementById(`cmd-opt-${nextOpt.id}`)
                          ?.scrollIntoView({ block: "nearest" });
                      });
                    }
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    const picked = cmdOptions[cmdIndex];
                    handleClose();
                    picked?.run();
                  }
                }}
                placeholder={`Jump to any ${cfg.name} spot, cuisine, or quick action...`}
                className="flex-1 min-w-0 bg-transparent text-base sm:text-sm text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent rounded-lg px-1.5 placeholder:text-muted"
              />
              <button
                type="button"
                onClick={handleClose}
                aria-label="ESC — Close Command Palette"
                className="cursor-pointer touch-manipulation min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[28px] [@media(pointer:fine)]:sm:min-w-0 inline-flex items-center justify-center font-mono text-[10px] font-semibold text-muted bg-subtle border border-line-strong rounded px-2 py-1 hover:text-ink"
              >
                ESC
              </button>
            </div>
            <div role="status" aria-live="polite" className="sr-only">
              {cmdOptions.length} {cmdOptions.length === 1 ? "result" : "results"}
            </div>
            {cmdOptions.length === 0 ? (
              <div className="p-5 text-center text-xs text-muted">
                No matching spots or commands.
              </div>
            ) : (
              <div
                id="cmdListbox"
                role="listbox"
                aria-label="Command palette results"
                data-modal-scroll="true"
                className="flex-1 max-h-80 overflow-y-auto overscroll-contain touch-pan-y divide-y divide-subtle [-webkit-overflow-scrolling:touch]"
              >
                {cmdOptions.map((item, idx) => (
                  <div
                    key={item.id}
                    id={`cmd-opt-${item.id}`}
                    role="option"
                    tabIndex={-1}
                    aria-selected={idx === cmdIndex}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => {
                      handleClose();
                      item.run();
                    }}
                    className={`w-full cursor-pointer px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs ${
                      idx === cmdIndex
                        ? "bg-accent-soft text-accent-ink"
                        : "text-ink hover:bg-accent-soft/60"
                    }`}
                  >
                    <div>
                      <div className="font-bold">{item.title}</div>
                      <div className="text-[11px] text-muted">{item.sub}</div>
                    </div>
                    <span className="font-mono text-[10px] font-bold text-muted bg-subtle border border-line rounded px-1.5 py-0.5">
                      {item.kind}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </ModalShell>

      {/* Sonner-Style Toast Stack */}
      {portalReady
        ? createPortal(
            <div
              aria-live="polite"
              aria-atomic="false"
              onMouseEnter={pauseAllToasts}
              onMouseLeave={resumeAllToasts}
              onFocus={pauseAllToasts}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  resumeAllToasts();
                }
              }}
              className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] md:bottom-5 right-[max(1rem,env(safe-area-inset-right))] left-[max(1rem,env(safe-area-inset-left))] md:left-auto z-[75] flex flex-col gap-2 md:max-w-sm pointer-events-none"
            >
              {toasts.map((t) => (
                <div
                  key={t.id}
                  role="status"
                  className="anim-arc-in pointer-events-auto rounded-xl bg-ink text-white border border-white/10 px-3.5 py-2.5 text-xs font-semibold shadow-float flex items-center justify-between gap-3"
                >
                  <span>{t.message}</span>
                  {t.undo && (
                    <button
                      type="button"
                      onClick={() => {
                        t.undo?.();
                        dismissToast(t.id);
                      }}
                      className="min-h-[44px] [@media(pointer:fine)]:sm:min-h-[28px] rounded-lg border border-white/30 bg-white/10 px-2.5 py-0.5 text-[11px] font-bold text-white"
                    >
                      Undo
                    </button>
                  )}
                </div>
              ))}
            </div>,
            document.body
          )
        : null}

      {(() => {
        const activeVenue = selectedVenue || selectedCustomVenue;
        if (!activeVenue) return null;
        return (
          <VenueSheet
            key={`venue-sheet-${sessionResetKey}`}
            venue={activeVenue}
            distanceLabel={activeVenue ? getDistanceLabel(activeVenue) + (area ? " from " + area.label : "") : undefined}
            walkMinutes={
              activeVenue
                ? Math.max(
                    1,
                    Math.round(
                      haversineKm(
                        distanceOrigin.lat,
                        distanceOrigin.lng,
                        activeVenue.lat,
                        activeVenue.lng
                      ) * 12.5
                    )
                  )
                : undefined
            }
            nowDate={nowDate}
        saved={activeVenue ? savedIds.has(activeVenue.id) : false}
        triedEntry={activeVenue ? triedMap[activeVenue.id] : undefined}
        userReviews={selectedVenue ? selectedVenueUserReviews : []}
        reviewStats={
          selectedVenue ? reviewStatsByVenue[selectedVenue.id] : undefined
        }
        isSignedIn={Boolean(user)}
        isConvexLive={Boolean(convex?.isLive)}
        onOpenAuth={() => setAuthOpen(true)}
        verification={activeVenue ? verifications[activeVenue.id] : undefined}
        calendarEvents={calendarEvents}
        referralOverrides={referralOverrides}
        myLists={editableLists}
        recentCompanions={recentCompanions}
        focusReview={focusReviewOnOpen}
        initialPromptRating={promptPresetRating}
        liveWaitSummary={
          selectedVenue ? liveWaitByVenue[selectedVenue.id] : undefined
        }
        userDisplayName={user?.displayName || `${cfg.name} Diner`}
        userCoords={liveUserCoords}
        highlightedOfferId={highlightedOfferId}
        onCopyOfferCode={handleCopyOfferCode}
        loyaltyProgressByOffer={effectiveOfferLoyalty}
        onLogOfferProgress={handleLogOfferProgress}
        onRedeemOfferReward={handleRedeemOfferReward}
        onClaimThisVenue={(v) => {
          setSelectedVenueId(null);
          setSelectedCustomVenue(null);
          setHighlightedOfferId(null);
          setClaimTargetVenueId(v.id);
          setTab("deals");
        }}
        similarVenues={selectedVenue ? selectedVenueSimilar : []}
        onSelectSimilarVenue={(v) => {
          setSelectedCustomVenue(null);
          setHighlightedOfferId(null);
          setFocusReviewOnOpen(false);
          setPromptPresetRating(null);
          setSelectedVenueId(v.id);
        }}
        onClose={() => {
          const url = new URL(window.location.href);
          if (url.searchParams.has("venue")) {
            url.searchParams.delete("venue");
            window.history.replaceState(window.history.state, "", url);
          }
          setSelectedVenueId(null);
          setSelectedCustomVenue(null);
          setHighlightedOfferId(null);
          setFocusReviewOnOpen(false);
          setPromptPresetRating(null);
        }}
        onToggleSave={toggleSave}
        onRecordIntent={recordIntent}
        onToggleVenueInList={handleToggleVenueInList}
        onCreateListWithVenue={({ title, venueId, isPublic }) =>
          handleCreateCustomList({
            title,
            description: `Custom ${cfg.name} shortlist.`,
            venueIds: [venueId],
            isPublic
          })
        }
        onSaveTried={saveTried}
        onVerifyVenue={(vid, status) => {
          const entry = {
            status,
            at: new Date().toLocaleDateString("en-AU", {
              timeZone: cfg.timezone,
              month: "short",
              day: "numeric"
            })
          };
          const next = { ...verifications, [vid]: entry };
          setVerifications(next);
          persistUserStorage("wg_verifications_v1", next);
          pushToast(
            status === "ok"
              ? "Thanks — confirmed open!"
              : "Flagged issue for review"
          );
        }}
        onOpenCalendarSync={() => setCalendarOpen(true)}
        onFilterByCreator={(handle) => {
          setFilters((f) => ({ ...f, creator: handle }));
          setExploreView("time");
          setTab("timeline");
        }}
        onAttachMedia={attachMediaToVenue}
        onTrackIntegrationClick={(provider, venueTarget) => {
          try {
            track("integration_click", {
              provider,
              venueId: venueTarget.id,
              venueName: venueTarget.name
            });
          } catch {
            // Ignore analytics errors
          }
          emitInteraction(
            "integration_click",
            venueTarget.id,
            `${provider}:${venueTarget.name}`
          );
        }}
        onReportVenueFeedback={(v) => {
          setSelectedVenueId(null);
          setSelectedCustomVenue(null);
          openFeedbackModal({
            category: "wrong_info",
            venueId: v.id,
            venueName: v.name,
            title: `Update info for ${v.name}`
          });
        }}
        onHostMeetupAtVenue={(v) => {
          setSelectedVenueId(null);
          setSelectedCustomVenue(null);
          setHostTargetVenue(v);
          setSocialSub("meetups");
          setTab("social");
        }}
        savedBookings={effectiveBookings}
        onOpenBookingModal={openVenueBooking}
        onSaveBooking={handleSaveBooking}
          />
        );
      })()}

      {Boolean(bookingTarget?.venue) && (
        <BookingModal
          key={`booking-${sessionResetKey}`}
          venue={bookingTarget?.venue ?? null}
          nowDate={nowDate}
          initialDateTime={bookingTarget?.dateTimeLocal}
          initialGuests={bookingTarget?.guests}
          calendarEvents={calendarEvents}
          savedBookings={effectiveBookings}
          onClose={() => setBookingTarget(null)}
          onSaveBooking={handleSaveBooking}
          onShareAsGroupTable={handleShareBookingAsGroupTable}
          onOpenCalendarSync={() => setCalendarOpen(true)}
          onTrackBooking={(provider, venueTarget) => {
            markDecision();
            try {
              track("integration_click", {
                provider,
                venueId: venueTarget.id,
                venueName: venueTarget.name
              });
            } catch {
              // Ignore analytics errors
            }
            emitInteraction(
              "booking_click",
              venueTarget.id,
              `${provider}:${venueTarget.name}`
            );
          }}
        />
      )}

      {authOpen && (
        <AuthModal
          key={`auth-${sessionResetKey}`}
          open={authOpen}
          onClose={handleCloseAuth}
          promptMessage={authPromptMessage}
          user={user}
          socials={effectiveSocials}
          savedCount={savedIds.size}
          onViewSaved={() => setTab("lists")}
          googleAuthEnabled={convex?.googleAuthEnabled}
          onGoogleSignIn={convex?.onGoogleSignIn}
          onPasswordAuth={convex?.onPasswordAuth}
          onUpdateProfile={handleUpdateProfile}
          onLocalSignIn={(profile) => {
            setLocalUser(profile);
            if (profile.socials) {
              setLocalSocials(profile.socials);
              persistUserStorage("wg_profile_socials", profile.socials);
            }
            persistUserStorage("wg_user", profile);
            pushToast(`Signed in as ${profile.displayName}`);
          }}
          onSignOut={async () => {
            clearSessionStorageAndState();
            const revoked = convex?.isLive ? await convex.onSignOut() : true;
            clearPendingRsvp();
            setPendingRsvp(null);
            setAuthPromptMessage(null);
            pushToast(
              revoked
                ? "Signed out"
                : "Signed out locally — server session revocation could not be verified"
            );
          }}
        />
      )}

      {importOpen && (
        <SocialImportModal
          key={`social-import-${sessionResetKey}`}
          open={importOpen}
          city={activeCity}
          onClose={() => {
            setImportOpen(false);
            setIncomingShare(null);
          }}
          initialPayload={incomingShare}
          venues={allMultiCityVenues}
          saveReady={
            !convex?.isLive ||
            (convex.authResolved && (!convex.user || convex.savedLoaded))
          }
          onOpenVenue={(vid) => {
            const v = allMultiCityVenues.find((item) => item.id === vid);
            if (v && v.city !== activeCity) {
              handleSwitchCity(v.city);
            }
            setSelectedVenueId(vid);
          }}
          onSubmitMissingSpot={(prefill) => {
            setSubmitSpotPrefill(prefill);
            setSubmitSpotOpen(true);
          }}
          onMatchedVenueSave={async (venueId, embed, meta) => {
            if (convex?.isLive && !convex.authResolved) {
              throw new Error(
                "Still checking your sign-in status — please tap Save again in a moment."
              );
            }
            if (convex?.isLive && convex.user) {
              if (!convex.savedLoaded) {
                throw new Error(
                  "Still syncing your saved spots — please tap Save again in a moment."
                );
              }
              if (!savedIds.has(venueId)) {
                await convex.onToggleSave(venueId, meta);
              }
              if (embed && (embed.tiktok || embed.reel || embed.youtube)) {
                appendLocalImportedMedia(venueId, embed, convex.user.id);
                try {
                  await convex.onAttachMedia(venueId, embed);
                } catch {
                  // Non-fatal media embed failure (e.g. quota); keep venue saved
                }
              }
            } else {
              const next = new Set(localSavedIds);
              next.add(venueId);
              persistSaved(next);
              if (embed && (embed.tiktok || embed.reel || embed.youtube)) {
                appendLocalImportedMedia(venueId, embed, "local", {
                  isLive: Boolean(convex?.isLive),
                  authResolved: convex ? Boolean(convex.authResolved) : true
                });
              }
            }
            if (embed) {
              attachMediaToVenue(
                venueId,
                {
                  tiktok: embed.tiktok,
                  reel: embed.reel,
                  youtube: embed.youtube ? [embed.youtube] : undefined
                },
                { persist: false }
              );
            }
            pushToast("Pinned social video & saved venue");
          }}
        />
      )}

      {calendarOpen && (
        <CalendarSyncModal
          key={`calendar-${sessionResetKey}`}
          open={calendarOpen}
          city={activeCity}
          onClose={() => setCalendarOpen(false)}
          events={calendarEvents}
          onSetEvents={(next) => {
            setCalendarEvents(next);
            persistUserStorage("wg_calendar", next);
            pushToast(
              next.length
                ? `Synced ${next.length} calendar events`
                : "Calendar cleared"
            );
          }}
        />
      )}

      {submitSpotOpen && (
        <SubmitSpotModal
          key={`submit-spot-${sessionResetKey}`}
          open={submitSpotOpen}
          activeCity={submitSpotPrefill?.city || activeCity}
          onClose={() => {
            setSubmitSpotOpen(false);
            setSubmitSpotPrefill(null);
          }}
          prefill={submitSpotPrefill}
          user={user}
          onOpenAuth={() => setAuthOpen(true)}
          onSubmitSpot={async (spot) => {
            if (!convex?.isLive) {
              throw new Error(
                "Live cloud sync is currently unavailable — please refresh and try again shortly."
              );
            }
            await convex.onSubmitCommunityVenue(spot);
            try {
              track("submit_community_spot", {
                city: spot.city,
                neighborhood: spot.neighborhood,
                cuisine: spot.cuisine
              });
            } catch {
              // Ignore
            }
            pushToast(
              `Submitted ${spot.name} for review — it will appear on the ${CITY_CONFIGS[spot.city].name} map once approved.`
            );
          }}
        />
      )}

      {feedbackOpen && (
        <FeedbackModal
          key={`feedback-${sessionResetKey}`}
          open={feedbackOpen}
          onClose={() => {
            setFeedbackOpen(false);
            setFeedbackPrefill(null);
          }}
          city={activeCity}
          activeTab={tab}
          user={user}
          prefill={feedbackPrefill}
          onSubmitted={(res) => {
            emitInteraction(
              "feedback_submit",
              res.feedbackKey,
              `${res.category}:${res.mode}`
            );
            pushToast(
              res.mode === "pr_opened" && res.prNumber
                ? `Opened feedback PR #${res.prNumber}`
                : "Feedback logged for review PR"
            );
          }}
        />
      )}

      {Boolean(collabModalListId) && (
        <ListCollabModal
          key={`list-collab-${sessionResetKey}`}
          open={Boolean(collabModalListId)}
          onClose={() => setCollabModalListId(null)}
          list={allLists.find((l) => l.id === collabModalListId) ?? null}
          venues={venues}
          isSignedIn={Boolean(user)}
          onRequireAuth={() => setAuthOpen(true)}
          onManageCollab={async ({ listId, action }) => {
            if (convex?.isLive && !listId.startsWith("list-")) {
              if (!convex.user) {
                setAuthOpen(true);
                return;
              }
              const res = await convex.onManageListCollab({ listId, action });
              pushToast(
                action === "disable"
                  ? "Co-editing paused"
                  : action === "rotate_invite"
                    ? "Generated a fresh invite link"
                    : "Co-editing enabled — share the invite link!"
              );
              return res;
            }
            let resultState: { collaborative: boolean; inviteCode?: string } = {
              collaborative: action !== "disable"
            };
            const updated = localLists.map((item) => {
              if (item.id !== listId) return item;
              if (action === "disable") {
                resultState = { collaborative: false };
                return { ...item, collaborative: false };
              }
              const nextCode =
                action === "rotate_invite" || !item.inviteCode
                  ? generateLocalInviteHex()
                  : item.inviteCode;
              resultState = { collaborative: true, inviteCode: nextCode };
              return { ...item, collaborative: true, inviteCode: nextCode };
            });
            setLocalLists(updated);
            persistUserStorage("wg_lists", updated);
            pushToast(
              action === "disable"
                ? "Co-editing paused"
                : action === "rotate_invite"
                  ? "Rotated invite link"
                  : "Co-editing enabled"
            );
            return resultState;
          }}
          onRemoveCollaborator={async ({ listId, collaboratorId, handle }) => {
            if (convex?.isLive && !listId.startsWith("list-")) {
              const res = await convex.onRemoveListCollaborator({
                listId,
                collaboratorId,
                handle
              });
              pushToast(
                handle || collaboratorId
                  ? `Removed ${handle || "co-editor"} from co-editors`
                  : "Left collaborative list"
              );
              return res.removed;
            }
            const updated = localLists.map((item) => {
              if (item.id !== listId) return item;
              if (!handle && !collaboratorId) {
                return { ...item, isCollaborator: false };
              }
              return {
                ...item,
                collaborators: (item.collaborators ?? []).filter((c) => {
                  if (collaboratorId && c.id) return c.id !== collaboratorId;
                  if (handle) return c.handle.toLowerCase() !== handle.toLowerCase();
                  return true;
                })
              };
            });
            setLocalLists(updated);
            persistUserStorage("wg_lists", updated);
            pushToast(handle ? `Removed ${handle}` : "Left list");
            return true;
          }}
          onAddSpotToList={async ({ listId, venueId }) => {
            if (convex?.isLive && !listId.startsWith("list-")) {
              if (!convex.user) {
                setAuthOpen(true);
                return false;
              }
              try {
                await convex.onAddSpotToList({ listId, venueId });
                const vName =
                  venues.find((v) => v.id === venueId)?.name || "spot";
                pushToast(`Added ${vName} to shared list`);
                return true;
              } catch (err) {
                pushToast(
                  err instanceof Error ? err.message : "Could not add spot"
                );
                return false;
              }
            }
            const updated = localLists.map((item) => {
              if (item.id !== listId) return item;
              if (item.venueIds.includes(venueId)) return item;
              return {
                ...item,
                venueIds: [...item.venueIds, venueId],
                lastEditedByHandle: user?.handle || item.authorHandle,
                lastEditedAtLabel: "Just now"
              };
            });
            setLocalLists(updated);
            persistUserStorage("wg_lists", updated);
            const vName = venues.find((v) => v.id === venueId)?.name || "spot";
            pushToast(`Added ${vName}`);
            return true;
          }}
          onVoteSpot={handleVoteListSpot}
          onHostTableFromList={handleHostTableFromList}
          pushEnabled={Boolean(convex?.pushEnabled)}
          onEnablePushAlerts={convex?.isLive ? handleTogglePushAlerts : undefined}
          onOpenFullEditor={(targetList) => {
            setExternalEditList(targetList);
            setTab("lists");
          }}
          onToast={pushToast}
        />
      )}

      {wheelOpen && (
        <SpinWheelModal
          key={`spin-${sessionResetKey}`}
          open={wheelOpen}
          city={activeCity}
          cityName={cfg.name}
          hubShort={cfg.hubShort}
          venues={venues}
          nowDate={nowDate}
          userLocation={userLocation}
          distanceOrigin={distanceOrigin}
          liveAreaLabel={liveAreaLabel}
          locating={locating}
          savedIds={savedIds}
          lists={allLists}
          reviewStatsByVenue={reviewStatsByVenue}
          initialMode={wheelInitialMode}
          initialRadiusKm={wheelInitialRadiusKm}
          initialSharedEntries={wheelSharedEntries}
          onLocateMe={requestGps}
          onRequestArea={(area) => openRequestAreaModal(area)}
          onOpenVenue={(v) => setSelectedVenueId(v.id)}
          onHostTable={handleInstaHost}
          onRecordIntent={(vid, kind) => void recordIntent(vid, kind)}
          onToast={pushToast}
          onClose={() => {
            setWheelOpen(false);
            setWheelSharedEntries(null);
          }}
        />
      )}

      {cityModalOpen && (
        <CitySwitcherModal
          key={`city-switcher-${sessionResetKey}`}
          open={cityModalOpen}
          activeCity={activeCity}
          cityPinCounts={{ [activeCity]: allCatalogCount }}
          onSwitchCity={handleSwitchCity}
          onClose={() => {
            setCityModalOpen(false);
            setCityModalPrefill(null);
          }}
          initialRequestArea={cityModalPrefill?.areaLabel ?? null}
          initialRequestSlug={cityModalPrefill?.citySlug ?? null}
          cityVotes={convex?.isLive ? convex.liveCityVotes : localCityVotes}
          sharedVotes={!!convex?.isLive}
          onVoteCity={async ({ citySlug, spotSuggestion, socialUrl }) => {
            if (convex?.isLive && convex.user) {
              await convex.onVoteNextCity({
                citySlug,
                spotSuggestion,
                socialUrl
              });
              return "shared";
            } else {
              if (convex?.isLive) throw new Error("Sign in to send your request.");
              setLocalCityVotes((prev) => ({
                counts: {
                  ...prev.counts,
                  [citySlug]: (prev.counts[citySlug] || 0) + 1
                },
                nominations: spotSuggestion
                  ? {
                      ...prev.nominations,
                      [citySlug]: [
                        {
                          spot: spotSuggestion,
                          socialUrl,
                          createdAt: Date.now()
                        },
                        ...(prev.nominations[citySlug] || [])
                      ]
                    }
                  : prev.nominations
              }));
              return "preview";
            }
          }}
        />
      )}
    </div>
  );
}
