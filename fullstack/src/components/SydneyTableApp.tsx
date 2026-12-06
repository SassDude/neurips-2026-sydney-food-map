"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { track } from "@vercel/analytics";
import type {
  FilterState,
  LiveWaitSummary,
  MeetupItem,
  SnapshotItem,
  TableMatchProfile,
  TriedEntry,
  UserListItem,
  UserProfile,
  UserVenueReview,
  Venue,
  VenueInstagramReel,
  VenueIntentItem,
  VenueIntentType,
  VenueReviewStats,
  VenueTikTokVideo,
  VenueYouTubeVideo,
  VisitSource,
  WaitTier,
  WouldReturnChoice
} from "@/lib/types";
import type { ConvexRuntimeBridge } from "./ConvexBridge";
import {
  buildDirectDirectionsUrl,
  buildExactGoogleMapsUrl,
  buildNativeInstagramUrl,
  buildTikTokDirectTagUrl
} from "@/lib/referrals";
import { getSydneyClock, getSydneyOpenStatus } from "@/lib/hours";
import { computeBench, summarizeTriedEntries } from "@/lib/bench";
import {
  aggregateLiveWaitReports,
  detectNearbyVenue,
  findNearestVenues,
  parseSharedMealParams,
  resolveVisitConversion,
  sanitizeCompanionsClient,
  sanitizeDishesClient
} from "@/lib/visits";
import {
  buildTasteProfile,
  findSimilarVenues,
  getSydneyMealWindow,
  recommendVenues,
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
import type { CalendarBusyEvent } from "@/lib/ics";
import { BrandLogo } from "./BrandLogo";
import { CommandFilterBar } from "./CommandFilterBar";
import { VectorClusterMap } from "./VectorClusterMap";
import { VenueCard } from "./VenueCard";
import { VenueSheet } from "./VenueSheet";
import { MeetupsView } from "./MeetupsView";
import {
  CuratorsView,
  DealsView,
  SnapshotsView,
  TableMatchView
} from "./SocialTabs";
import {
  BenchView,
  CalendarSyncModal,
  ListsView
} from "./BenchAndListsViews";
import { AuthModal, SocialImportModal } from "./Modals";
import { SubmitSpotModal } from "./SubmitSpotModal";
import { HeartIcon, MapPinIcon } from "./CuisineIcon";
import {
  CitySwitcherModal,
  FreshSydneyFeed,
  type CityVoteSummary
} from "./CityAndTrends";

type TabId = "timeline" | "map" | "bench" | "lists" | "social" | "deals";
type SocialSubId = "meetups" | "match" | "curators" | "snapshots";
type ExploreViewId = "for_you" | "time" | "az";
type RouletteMood = "for_you" | "open_close" | "coffee" | "lunch" | "dinner" | "deal";

const WG_STORAGE_KEYS = [
  "wg_saved",
  "wg_tried",
  "wg_intents",
  "wg_visit_prompts",
  "wg_review_alerts",
  "wg_disliked",
  "wg_taste_prefs",
  "wg_wait_reports",
  "wg_lists",
  "wg_votes",
  "wg_calendar",
  "wg_refs",
  "wg_rsvps",
  "wg_user",
  "wg_verifications_v1",
  "wg_ux_pulse_v1",
  "wg_storage_owner"
] as const;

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

function haversineKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

const SEED_PUBLIC_LISTS: UserListItem[] = [
  {
    id: "seed-icc-walk",
    title: "Skip Darling Harbour Tourist Traps (<15m walk from ICC)",
    description:
      "Fast specialty coffee, pork rolls, Penang laksa, and KBBQ right beside the convention centre.",
    authorName: "wheresgood.food Sydney",
    authorHandle: "@wheresgood",
    venueIds: [
      "edition-roasters",
      "marrickville-pork-roll-darling-sq",
      "ho-jiak-haymarket",
      "bornga",
      "auvers-haymarket"
    ],
    isPublic: true,
    upvotes: 14,
    createdAtLabel: "Dec 2026"
  },
  {
    id: "seed-steak-jazz",
    title: "Sydney Basement Steakhouses & Late-Night Jazz",
    description:
      "Book-ahead icons for lab dinners and post-poster drinks in the CBD.",
    authorName: "wheresgood.food Sydney",
    authorHandle: "@wheresgood",
    venueIds: [
      "bistecca",
      "the-gidley",
      "restaurant-hubert",
      "mr-wong",
      "ramblin-rascal-tavern"
    ],
    isPublic: true,
    upvotes: 11,
    createdAtLabel: "Dec 2026"
  }
];

const MOODS: Array<{ id: RouletteMood; label: string }> = [
  { id: "open_close", label: "Open & Close" },
  { id: "coffee", label: "Coffee & Pastry" },
  { id: "lunch", label: "Quick Lunch" },
  { id: "dinner", label: "Group Dinner" },
  { id: "deal", label: "50% Deal" }
];

export function SydneyTableApp({
  initialVenues,
  initialMeetups,
  initialSnapshots,
  initialMatches,
  lastSyncedLabel,
  convex
}: {
  initialVenues: Venue[];
  initialMeetups: MeetupItem[];
  initialSnapshots: SnapshotItem[];
  initialMatches: TableMatchProfile[];
  lastSyncedLabel: string;
  convex?: ConvexRuntimeBridge;
}) {
  const [tab, setTab] = useState<TabId>("timeline");
  const [socialSub, setSocialSub] = useState<SocialSubId>("meetups");
  const [exploreView, setExploreView] = useState<ExploreViewId>("time");
  const [azLetter, setAzLetter] = useState<string>("All");

  const [baseVenues, setVenues] = useState<Venue[]>(initialVenues);
  const [submitSpotOpen, setSubmitSpotOpen] = useState(false);

  const venues = useMemo<Venue[]>(() => {
    const community = convex?.liveCommunityVenues ?? [];
    if (community.length === 0) return baseVenues;
    const existingIds = new Set(baseVenues.map((v) => v.id));
    const extras: Venue[] = community
      .filter((c) => !existingIds.has(c.id))
      .map((c, i) => {
        const distKm = Number(
          haversineKm(-33.8752, 151.1997, c.lat, c.lng).toFixed(2)
        );
        const walkMin = Math.max(3, Math.round((distKm / 4.8) * 60));
        return {
          id: c.id,
          canonical_name: c.name,
          name: c.name,
          rank: baseVenues.length + i + 1,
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
          transit_label: `${walkMin}m walk from ICC`,
          tips: c.tips,
          price: c.price,
          pros: [`Added by ${c.submittedByName}`],
          dietary_tags: [],
          instagram_handle: c.instagramHandle,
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
            google_maps_exact: buildExactGoogleMapsUrl(c.lat, c.lng, c.name),
            directions_from_here: buildDirectDirectionsUrl(c.lat, c.lng),
            directions_from_icc: buildDirectDirectionsUrl(c.lat, c.lng, -33.8752, 151.1997),
            apple_maps: `https://maps.apple.com/?ll=${c.lat.toFixed(6)},${c.lng.toFixed(6)}&q=${encodeURIComponent(c.name)}`,
            tiktok_search: buildTikTokDirectTagUrl(c.name),
            instagram_direct: buildNativeInstagramUrl(c.name, c.instagramHandle),
            google_reviews: buildExactGoogleMapsUrl(c.lat, c.lng, c.name)
          }
        };
      });
    return [...baseVenues, ...extras];
  }, [baseVenues, convex?.liveCommunityVenues]);
  const [sessionResetKey, setSessionResetKey] = useState(0);
  const sessionEpochRef = useRef(0);
  const [localMeetups, setLocalMeetups] = useState<MeetupItem[]>([]);
  const [localSnapshots, setLocalSnapshots] = useState<SnapshotItem[]>([]);
  const [localMatches, setLocalMatches] =
    useState<TableMatchProfile[]>(initialMatches);
  const [localTried, setLocalTried] = useState<Record<string, TriedEntry>>({});
  const [localIntents, setLocalIntents] = useState<VenueIntentItem[]>([]);
  const [localLists, setLocalLists] = useState<UserListItem[]>([]);
  const [localUpvotedIds, setLocalUpvotedIds] = useState<Set<string>>(
    new Set()
  );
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
  const [promptTick, setPromptTick] = useState<number>(() => Date.now());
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

  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [hostTargetVenue, setHostTargetVenue] = useState<Venue | null>(null);
  const [activeListVenueIds, setActiveListVenueIds] = useState<string[] | null>(
    null
  );
  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [shareNearMsg, setShareNearMsg] = useState<string | null>(null);
  const [localCityVotes, setLocalCityVotes] = useState<CityVoteSummary>({
    counts: {},
    nominations: {}
  });

  const [localSavedIds, setLocalSavedIds] = useState<Set<string>>(new Set());
  const [localRsvpState, setLocalRsvpState] = useState<
    Record<string, "going" | "interested">
  >({});
  const [localUser, setLocalUser] = useState<UserProfile | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [cmdOpen, setCmdOpen] = useState(false);
  const [cmdQuery, setCmdQuery] = useState("");
  const [cmdIndex, setCmdIndex] = useState(0);

  const [rouletteMood, setRouletteMood] = useState<RouletteMood>("open_close");
  const [roulettePickId, setRoulettePickId] = useState<string | null>(null);
  const [spinning, setSpinning] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(0);
  const navWrapRef = useRef<HTMLDivElement | null>(null);
  const navBtnRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [indicatorStyle, setIndicatorStyle] = useState<{
    left: number;
    width: number;
  }>({ left: 4, width: 88 });

  const [userLocation, setUserLocation] = useState<{
    lat: number;
    lng: number;
  } | null>(null);

  const [filters, setFilters] = useState<FilterState>({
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

  const pushToast = useCallback((message: string, undo?: () => void) => {
    const id = ++toastSeq.current;
    setToasts((prev) => [...prev.slice(-2), { id, message, undo }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  }, []);

  const user = convex?.isLive ? convex.user : localUser;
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

  const triedEntriesCount = useMemo(
    () => Object.keys(triedMap).length,
    [triedMap]
  );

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
    const baseOfficial = initialMeetups.map((m) => {
      const liveCounts = convex?.liveRsvpCounts?.[m.id];
      return liveCounts
        ? {
            ...m,
            rsvpCount: liveCounts.going,
            interestedCount: liveCounts.interested
          }
        : m;
    });
    const community = convex?.isLive ? convex.liveMeetups : localMeetups;
    return [...community, ...baseOfficial];
  }, [convex, initialMeetups, localMeetups]);

  const snapshots = useMemo(
    () =>
      convex?.isLive
        ? [...convex.liveSnapshots, ...initialSnapshots]
        : [...localSnapshots, ...initialSnapshots],
    [convex, localSnapshots, initialSnapshots]
  );

  const matches = useMemo(
    () => (convex?.isLive ? convex.liveTableDrops : localMatches),
    [convex, localMatches]
  );

  const allLists = useMemo(() => {
    const base = convex?.isLive
      ? [...convex.liveLists, ...SEED_PUBLIC_LISTS]
      : [...localLists, ...SEED_PUBLIC_LISTS];
    return base.map((l) => {
      if (convex?.isLive && !l.id.startsWith("seed-")) return l;
      const voted = localUpvotedIds.has(l.id);
      return {
        ...l,
        isOwner: !convex?.isLive && !l.id.startsWith("seed-") ? true : l.isOwner,
        upvotes: l.upvotes + (voted ? 1 : 0),
        upvotedByMe: voted
      };
    });
  }, [convex, localLists, localUpvotedIds]);

  const editableLists = useMemo(
    () => allLists.filter((l) => l.isOwner),
    [allLists]
  );

  // Hydrate URL deep-links (?creator=, ?cuisine=, ?tab=, ?venue=, ?lat/&lng=, ?city=, PWA ?share_url=) and localStorage
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const sharedCreator = params.get("creator");
      if (sharedCreator) {
        setFilters((f) => ({ ...f, creator: sharedCreator }));
        setExploreView("az");
        setTab("timeline");
      }
      const sharedCuisine = params.get("cuisine");
      if (sharedCuisine) {
        const normalizedCuisine =
          sharedCuisine.toLowerCase() === "all" ? "All" : sharedCuisine;
        setFilters((f) => ({ ...f, cuisine: normalizedCuisine }));
        setTab("timeline");
      }
      const sharedVenue = params.get("venue");
      if (sharedVenue) {
        setSelectedVenueId(sharedVenue);
        if (params.get("review") === "1") {
          setFocusReviewOnOpen(true);
        }
      }
      const parsedSharedMeal = parseSharedMealParams(window.location.search);
      if (parsedSharedMeal) {
        setPendingSharedMeal(parsedSharedMeal);
      }
      const sharedLat = Number(params.get("lat"));
      const sharedLng = Number(params.get("lng"));
      if (
        Number.isFinite(sharedLat) &&
        Number.isFinite(sharedLng) &&
        sharedLat > -34.2 &&
        sharedLat < -33.5 &&
        sharedLng > 150.8 &&
        sharedLng < 151.5
      ) {
        setUserLocation({ lat: sharedLat, lng: sharedLng });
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
      const sharedCity = params.get("city");
      if (sharedCity && sharedCity.toLowerCase() !== "sydney") {
        setCityModalOpen(true);
      }
      if (params.get("share_url") || params.get("share_text")) {
        setImportOpen(true);
      }
      const rawSaved = safeReadStorageJson<string[]>("wg_saved");
      if (Array.isArray(rawSaved)) setLocalSavedIds(new Set(rawSaved));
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
        dietaryLocks?: string[];
        maxPrice?: PriceTierLock | null;
      }>("wg_taste_prefs");
      if (rawTastePrefs && typeof rawTastePrefs === "object") {
        if (Array.isArray(rawTastePrefs.dietaryLocks)) {
          setTasteDietaryLocks(rawTastePrefs.dietaryLocks);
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
      if (typeof Notification !== "undefined") {
        setNotifPermission(Notification.permission);
      } else {
        setNotifPermission("unsupported");
      }
      const rawLists = safeReadStorageJson<UserListItem[]>("wg_lists");
      if (Array.isArray(rawLists)) setLocalLists(rawLists);
      const rawVotes = safeReadStorageJson<string[]>("wg_votes");
      if (Array.isArray(rawVotes)) setLocalUpvotedIds(new Set(rawVotes));
      const rawCal = safeReadStorageJson<CalendarBusyEvent[]>("wg_calendar");
      if (Array.isArray(rawCal)) setCalendarEvents(rawCal);
      const rawRefs = safeReadStorageJson<{ ft: string; ec: string }>("wg_refs");
      if (rawRefs && typeof rawRefs === "object") setReferralOverrides(rawRefs);
      const rawRsvp = safeReadStorageJson<Record<string, "going" | "interested">>("wg_rsvps");
      if (rawRsvp && typeof rawRsvp === "object") setLocalRsvpState(rawRsvp);
      const rawUser = safeReadStorageJson<UserProfile>("wg_user");
      if (rawUser && typeof rawUser === "object") setLocalUser(rawUser);
      const rawVerif = safeReadStorageJson<
        Record<string, { status: "ok" | "flag"; at: string }>
      >("wg_verifications_v1");
      if (rawVerif && typeof rawVerif === "object") setVerifications(rawVerif);
      const rawPulse = safeReadStorageJson<{ rating: number; note: string }>(
        "wg_ux_pulse_v1"
      );
      if (rawPulse && typeof rawPulse === "object") setUxPulse(rawPulse);
    } catch {
      // Ignore storage/URL parsing errors
    }
  }, []);

  const persistUserStorage = useCallback(
    (key: (typeof WG_STORAGE_KEYS)[number], value: unknown) => {
      try {
        localStorage.setItem(key, JSON.stringify(value));
        localStorage.setItem("wg_storage_owner", convex?.user?.id ?? "local");
      } catch {
        // Ignore storage errors
      }
    },
    [convex?.user?.id]
  );

  const clearSessionStorageAndState = useCallback(() => {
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
      for (const k of WG_STORAGE_KEYS) {
        localStorage.removeItem(k);
      }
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
    setTasteDietaryLocks([]);
    setTasteMaxPrice(null);
    setLocalWaitReports([]);
    setPendingSharedMeal(null);
    setLocalLists([]);
    setLocalUpvotedIds(new Set());
    setCalendarEvents([]);
    setReferralOverrides({ ft: "", ec: "" });
    setLocalRsvpState({});
    setVerifications({});
    setUxPulse({ rating: 0, note: "" });
    setUxPulseSavedLabel("");
    setActiveListVenueIds(null);
    setUserLocation(null);
    setSelectedVenueId(null);
    setHostTargetVenue(null);
    setLocalMeetups([]);
    setLocalSnapshots([]);
    setLocalMatches(initialMatches);
    setLocalCityVotes({ counts: {}, nominations: {} });
    setToasts([]);
    setSessionResetKey((k) => k + 1);
  }, [initialMatches]);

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
    setRadarActive((prev) => {
      if (prev) {
        setRadarCoords(null);
        setRadarStatus(null);
        setDismissedRadarVenueId(null);
        return false;
      }
      return true;
    });
  }, []);

  const recordIntent = useCallback(
    async (venueId: string, intentType: VenueIntentType) => {
      if (!venueId) return;
      if (convex?.isLive && convex.user) {
        void convex.onRecordVenueIntent(venueId, intentType).catch(() => {});
        return;
      }
      const now = Date.now();
      const label = new Date(now).toLocaleDateString("en-AU", {
        month: "short",
        day: "numeric"
      });
      setLocalIntents((prev) => {
        const filtered = prev.filter(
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
        persistUserStorage("wg_intents", next);
        return next;
      });
    },
    [convex, persistUserStorage]
  );

  const prevConvexUserIdRef = useRef<string | null>(null);
  useEffect(() => {
    const curId = convex?.user?.id ?? null;
    if (
      prevConvexUserIdRef.current !== null &&
      prevConvexUserIdRef.current !== curId
    ) {
      clearSessionStorageAndState();
    } else if (curId !== null) {
      try {
        const owner = localStorage.getItem("wg_storage_owner");
        if (owner && owner !== curId) {
          clearSessionStorageAndState();
        }
        localStorage.setItem("wg_storage_owner", curId);
      } catch {
        // Ignore storage errors
      }
    } else if (convex?.isLive && convex.authResolved) {
      try {
        const owner = localStorage.getItem("wg_storage_owner");
        if (owner && owner !== "local") {
          clearSessionStorageAndState();
        }
      } catch {
        // Ignore storage errors
      }
    }
    prevConvexUserIdRef.current = curId;
  }, [
    convex?.isLive,
    convex?.authResolved,
    convex?.user?.id,
    clearSessionStorageAndState
  ]);

  const persistSaved = (next: Set<string>) => {
    setLocalSavedIds(next);
    persistUserStorage("wg_saved", Array.from(next));
  };

  const toggleSave = async (venueId: string) => {
    const venueName = venues.find((v) => v.id === venueId)?.name || "venue";
    const wasSaved = savedIds.has(venueId);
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
      const undoSet = new Set(next);
      if (wasSaved) undoSet.add(venueId);
      else undoSet.delete(venueId);
      persistSaved(undoSet);
    });
  };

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

    const epoch = sessionEpochRef.current;
    const prev = localTried[entry.venueId];
    const next = { ...localTried };
    if (entry.remove) {
      delete next[entry.venueId];
    } else {
      let nextPhotoUrl = entry.clearPhoto ? undefined : prev?.photoUrl;
      if (entry.photoFile) {
        try {
          const prepared = await prepareReviewPhoto(entry.photoFile, {
            maxDimension: 640,
            quality: 0.72,
            maxBytes: 100_000
          });
          nextPhotoUrl = prepared.dataUrl;
        } catch (err) {
          const msg =
            err instanceof Error
              ? err.message
              : "Could not process selected photo.";
          pushToast(msg);
          throw err;
        }
      }
      const now = Date.now();
      const nowLabel = new Date(now).toLocaleDateString("en-AU", {
        month: "short",
        day: "numeric"
      });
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
      const prevHistory = prev?.visitHistory ?? (prev ? [{
        visitedAt: prev.triedAt || now,
        visitedAtLabel: prev.triedAtLabel || nowLabel,
        rating: prev.rating,
        ...(prev.note ? { note: prev.note } : {}),
        ...(prev.companions?.length ? { companions: prev.companions } : {}),
        ...(prev.dishes?.length ? { dishes: prev.dishes } : {}),
        ...(prev.lastWaitTier ? { waitTier: prev.lastWaitTier } : {}),
        ...(prev.gpsVerified ? { gpsVerified: true } : {})
      }] : []);
      const visitCount = !prev
        ? 1
        : entry.logNewVisit
          ? (prev.visitCount ?? 1) + 1
          : (prev.visitCount ?? 1);
      const visitHistory = !prev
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
          prev?.visitSource ??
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

    try {
      localStorage.setItem("wg_tried", JSON.stringify(next));
      localStorage.setItem("wg_storage_owner", convex?.user?.id ?? "local");
    } catch {
      const msg =
        "Device storage is full — try removing an old photo or signing in to sync to cloud.";
      pushToast(msg);
      throw new Error(msg);
    }

    setLocalTried(next);
    pushToast(
      entry.remove
        ? `Unmarked ${venueName}`
        : convex?.isLive
          ? `Saved preview for ${venueName} (sign in to publish live)`
          : `Saved review for ${venueName}`,
      () => {
        if (epoch !== sessionEpochRef.current) return;
        const revert = { ...next };
        if (prev) revert[entry.venueId] = prev;
        else delete revert[entry.venueId];
        setLocalTried(revert);
        persistUserStorage("wg_tried", revert);
      }
    );
  };

  const quickToggleTried = (venueId: string) => {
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

  const quickUpdateTried = async (args: {
    venueId: string;
    wouldReturn?: WouldReturnChoice;
    companions?: string[];
  }) => {
    const existing = triedMap[args.venueId];
    if (!existing) return;
    await saveTried({
      venueId: args.venueId,
      rating: existing.rating,
      note: existing.note,
      wouldReturn: args.wouldReturn ?? existing.wouldReturn,
      companions: args.companions ?? existing.companions,
      visitSource: existing.visitSource,
      gpsVerified: existing.gpsVerified,
      distanceMeters: existing.distanceMeters
    }).catch(() => {});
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
    isPublic
  }: {
    title: string;
    description: string;
    venueIds: string[];
    isPublic: boolean;
  }): Promise<boolean> => {
    const authorName = user?.displayName || "Sydney Diner";
    const authorHandle = user?.handle || "@diner";
    if (convex?.isLive) {
      if (!convex.user) {
        setAuthOpen(true);
        pushToast("Sign in to publish live to Sydney Table");
        return false;
      }
      try {
        await convex.onCreateList({
          title,
          description,
          authorName,
          authorHandle,
          venueIds,
          isPublic
        });
      } catch (err) {
        pushToast(err instanceof Error ? err.message : "Could not save list");
        return false;
      }
    } else {
      const next: UserListItem = {
        id: `list-${Date.now()}`,
        title,
        description,
        authorName,
        authorHandle,
        venueIds,
        isPublic,
        isOwner: true,
        upvotes: 1,
        upvotedByMe: true,
        createdAtLabel: "Just now"
      };
      const updated = [next, ...localLists];
      setLocalLists(updated);
      persistUserStorage("wg_lists", updated);
    }
    pushToast(isPublic ? `Published "${title}"` : `Saved list "${title}"`);
    return true;
  };

  const handleToggleVenueInList = async (listId: string, venueId: string) => {
    const venueName = venues.find((v) => v.id === venueId)?.name || "spot";
    if (convex?.isLive) {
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
    if (convex?.isLive && convex.user) {
      try {
        await convex.onToggleRsvp(meetupId, status);
        pushToast(`Updated RSVP (${status})`);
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
  };

  const requestGps = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserLocation({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude
        });
        if (!filters.maxDistanceKm) {
          setFilters((f) => ({ ...f, maxDistanceKm: 1.5 }));
        }
        pushToast("Sorting distance from your GPS");
      },
      () => {
        setUserLocation({ lat: -33.8752, lng: 151.1997 });
        pushToast("Centered on ICC Sydney");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const attachMediaToVenue = (
    venueId: string,
    payload: {
      tiktok?: VenueTikTokVideo;
      reel?: VenueInstagramReel;
      youtube?: VenueYouTubeVideo[];
    }
  ) => {
    setVenues((prev) =>
      prev.map((v) => {
        if (v.id !== venueId) return v;
        return {
          ...v,
          youtube_videos: payload.youtube
            ? [...v.youtube_videos, ...payload.youtube].filter(
                (item, index, arr) =>
                  arr.findIndex((x) => x.videoId === item.videoId) === index
              )
            : v.youtube_videos,
          tiktok_videos: payload.tiktok
            ? [
                payload.tiktok,
                ...v.tiktok_videos.filter(
                  (x) => x.videoId !== payload.tiktok?.videoId
                )
              ]
            : v.tiktok_videos,
          instagram_reels: payload.reel
            ? [
                payload.reel,
                ...v.instagram_reels.filter(
                  (x) => x.shortcode !== payload.reel?.shortcode
                )
              ]
            : v.instagram_reels
        };
      })
    );
  };

  const cuisines = useMemo(() => {
    const set = new Set<string>();
    venues.forEach((v) => {
      if (v.cuisine && v.cuisine !== "Conference HQ") set.add(v.cuisine);
    });
    return Array.from(set).sort();
  }, [venues]);

  const topCreators = useMemo(() => {
    const counts = new Map<string, number>();
    venues.forEach((v) =>
      v.handles.forEach((h) =>
        counts.set(h.handle, (counts.get(h.handle) || 0) + 1)
      )
    );
    return Array.from(counts.entries())
      .map(([handle, count]) => ({ handle, count }))
      .sort((a, b) => b.count - a.count);
  }, [venues]);

  const distanceOrigin = userLocation || { lat: -33.8752, lng: 151.1997 };

  const filteredVenues = useMemo(() => {
    const q = filters.search.trim().toLowerCase();
    return venues.filter((v) => {
      if (v.tier === "hq") return tab === "map";
      if (activeListVenueIds && !activeListVenueIds.includes(v.id)) {
        return false;
      }
      if (filters.openOnly && v.business_status === "CLOSED_PERMANENTLY") {
        return false;
      }
      if (filters.openNowOnly && !getSydneyOpenStatus(v).isOpenNow) {
        return false;
      }
      if (filters.cuisine !== "All" && v.cuisine !== filters.cuisine) {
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
      if (filters.source !== "all") {
        if (filters.source === "deal") {
          if (!v.deal) return false;
        } else if (!v.sources.includes(filters.source)) {
          return false;
        }
      }
      if (
        filters.creator !== "all" &&
        !v.handles.some((h) => h.handle === filters.creator)
      ) {
        return false;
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
      if (filters.dealsOnly && !v.deal) {
        return false;
      }
      if (filters.savedOnly && !savedIds.has(v.id)) {
        return false;
      }
      if (filters.triedOnly && !triedMap[v.id]) {
        return false;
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
      if (q) {
        const hay = `${v.name} ${v.cuisine} ${v.neighborhood} ${v.tips} ${v.pros.join(" ")} ${v.handles.map((h) => h.handle).join(" ")}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    venues,
    filters,
    savedIds,
    triedMap,
    activeListVenueIds,
    tab,
    distanceOrigin,
    reviewStatsByVenue
  ]);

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
      triedAt: localEntry.triedAt ?? Date.now(),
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
    user
  ]);

  const nonHqVenues = useMemo(
    () => venues.filter((v) => v.tier !== "hq" && v.tier !== "precinct"),
    [venues]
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
      buildTasteProfile({
        venues,
        triedMap,
        savedIds,
        userLists: allLists,
        intents: allIntents,
        dislikedIds
      }),
    [venues, triedMap, savedIds, allLists, allIntents, dislikedIds]
  );

  const sydneyHourNow = getSydneyClock().hourFloat;
  const sydneyMealWindow = useMemo(
    () => getSydneyMealWindow(sydneyHourNow),
    [sydneyHourNow]
  );

  const forYouRecommendations = useMemo(
    () =>
      recommendVenues({
        venues,
        profile: tasteProfile,
        triedMap,
        savedIds,
        benchScoreFn: (v) => computeBench(v, reviewStatsByVenue[v.id]).score,
        isOpenNowFn: (v) => getSydneyOpenStatus(v).isOpenNow,
        crewKey: forYouCrewKey,
        dislikedIds,
        dietaryLocks: tasteDietaryLocks,
        maxPriceTier: tasteMaxPrice,
        sydneyHour: sydneyHourNow,
        excludeSaved: forYouNewOnly,
        openNowOnly: forYouOpenNow,
        limit: 12
      }),
    [
      venues,
      tasteProfile,
      triedMap,
      savedIds,
      reviewStatsByVenue,
      forYouCrewKey,
      dislikedIds,
      tasteDietaryLocks,
      tasteMaxPrice,
      sydneyHourNow,
      forYouNewOnly,
      forYouOpenNow
    ]
  );

  const handleDislikeVenue = useCallback(
    (venueId: string) => {
      const venueName = venues.find((v) => v.id === venueId)?.name || "spot";
      const epoch = sessionEpochRef.current;
      setDislikedIds((prev) => {
        const next = new Set(prev);
        next.add(venueId);
        persistUserStorage("wg_disliked", Array.from(next));
        pushToast(`Hid ${venueName} from For You`, () => {
          if (epoch !== sessionEpochRef.current) return;
          setDislikedIds((cur) => {
            const reverted = new Set(cur);
            reverted.delete(venueId);
            persistUserStorage("wg_disliked", Array.from(reverted));
            return reverted;
          });
        });
        return next;
      });
    },
    [venues, persistUserStorage, pushToast]
  );

  const handleResetDisliked = useCallback(() => {
    setDislikedIds(new Set());
    persistUserStorage("wg_disliked", []);
    pushToast("Restored hidden venues in For You");
  }, [persistUserStorage, pushToast]);

  const toggleTasteDietaryLock = useCallback(
    (tag: string) => {
      setTasteDietaryLocks((prev) => {
        const next = prev.includes(tag)
          ? prev.filter((t) => t !== tag)
          : [...prev, tag];
        persistUserStorage("wg_taste_prefs", {
          dietaryLocks: next,
          maxPrice: tasteMaxPrice
        });
        return next;
      });
    },
    [persistUserStorage, tasteMaxPrice]
  );

  const selectTasteMaxPrice = useCallback(
    (price: PriceTierLock | null) => {
      setTasteMaxPrice((prev) => {
        const next = prev === price ? null : price;
        persistUserStorage("wg_taste_prefs", {
          dietaryLocks: tasteDietaryLocks,
          maxPrice: next
        });
        return next;
      });
    },
    [persistUserStorage, tasteDietaryLocks]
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
    setVisitPromptStore((prev) => {
      const next = reconcileVisitPrompts(prev, {
        venues: nonHqVenues,
        triedMap,
        intents: allIntents,
        radarCoords,
        radarMatch: nearbyRadarMatch,
        nowMs: Date.now()
      });
      if (
        JSON.stringify(prev.activeDwell) === JSON.stringify(next.activeDwell) &&
        JSON.stringify(prev.prompts) === JSON.stringify(next.prompts)
      ) {
        return prev;
      }
      persistUserStorage("wg_visit_prompts", next);
      return next;
    });
  }, [
    nonHqVenues,
    triedMap,
    allIntents,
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
      setVisitPromptStore((prev) => {
        const next = dismissPrompt(prev, venueId, Date.now());
        persistUserStorage("wg_visit_prompts", next);
        return next;
      });
    },
    [persistUserStorage]
  );

  const handleSnoozePrompt = useCallback(
    (venueId: string) => {
      setVisitPromptStore((prev) => {
        const next = snoozePrompt(prev, venueId, Date.now());
        persistUserStorage("wg_visit_prompts", next);
        return next;
      });
      pushToast("Got it — we'll remind you in 1 hour.");
    },
    [persistUserStorage, pushToast]
  );

  const toggleReviewAlerts = useCallback(async () => {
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

    const vapidKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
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
              userAgentLabel:
                typeof navigator !== "undefined"
                  ? navigator.userAgent.slice(0, 60)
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
    setVisitPromptStore((prev) => {
      const next = enqueueTestPrompt(prev, candidateId, now);
      persistUserStorage("wg_visit_prompts", next);
      return next;
    });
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

    setVisitPromptStore((prev) => {
      const updated = markPromptNotified(prev, venue.id, Date.now());
      persistUserStorage("wg_visit_prompts", updated);
      return updated;
    });

    try {
      const body =
        nextUnnotified.trigger === "gps_departed"
          ? `Looks like you just left ${venue.name}. Tap to rate it & share whether you'd go again.`
          : nextUnnotified.trigger === "post_checkin"
            ? `Finished at ${venue.name}? Add a quick star rating, photo & dining note.`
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
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
    const onSwMessage = (event: MessageEvent) => {
      if (
        event.data &&
        event.data.type === "OPEN_REVIEW_PROMPT" &&
        typeof event.data.venueId === "string"
      ) {
        handleOpenReviewPrompt(event.data.venueId);
      }
    };
    navigator.serviceWorker.addEventListener("message", onSwMessage);
    return () => {
      navigator.serviceWorker.removeEventListener("message", onSwMessage);
    };
  }, [handleOpenReviewPrompt]);

  const openNowTotal = useMemo(
    () =>
      nonHqVenues.filter(
        (v) =>
          v.business_status !== "CLOSED_PERMANENTLY" &&
          getSydneyOpenStatus(v).isOpenNow
      ).length,
    [nonHqVenues]
  );

  const multiCitedTotal = useMemo(
    () => nonHqVenues.filter((v) => v.citations >= 2).length,
    [nonHqVenues]
  );

  const dealsTotal = useMemo(
    () => venues.filter((v) => Boolean(v.deal)).length,
    [venues]
  );

  const spinRoulette = useCallback(
    (overrideMood?: RouletteMood) => {
      const m = overrideMood || rouletteMood;
      let top: Venue[];
      if (m === "for_you" && forYouRecommendations.length > 0) {
        top = forYouRecommendations.slice(0, 8).map((r) => r.venue);
      } else {
        const pool = nonHqVenues.filter(
          (v) => v.business_status !== "CLOSED_PERMANENTLY"
        );
        let candidates = pool;
        if (m === "open_close") {
          const oc = pool.filter(
            (v) => getSydneyOpenStatus(v).isOpenNow && v.walk_min <= 18
          );
          candidates = oc.length ? oc : pool.filter((v) => v.walk_min <= 20);
        } else if (m === "coffee") {
          candidates = pool.filter((v) =>
            ["Coffee & Brunch", "Bakery & Croissants"].includes(v.cuisine)
          );
        } else if (m === "lunch") {
          candidates = pool.filter(
            (v) =>
              v.walk_min <= 18 &&
              ![
                "Coffee & Brunch",
                "Bakery & Croissants",
                "Gelato & Desserts"
              ].includes(v.cuisine)
          );
        } else if (m === "dinner") {
          candidates = pool.filter((v) =>
            [
              "Steakhouse & Grill",
              "French & Italian",
              "Chinese & Cantonese",
              "Korean",
              "Japanese"
            ].includes(v.cuisine)
          );
        } else if (m === "deal") {
          candidates = pool.filter((v) => Boolean(v.deal));
        }
        top = candidates
          .sort(
            (a, b) =>
              computeBench(b, reviewStatsByVenue[b.id]).score -
              computeBench(a, reviewStatsByVenue[a.id]).score
          )
          .slice(0, 12);
      }
      if (top.length === 0) return;

      const finalPick = top[Math.floor(Math.random() * top.length)];
      setSpinning(true);
      let step = 0;
      const timer = setInterval(() => {
        step++;
        setRoulettePickId(top[step % top.length].id);
        if (step >= 3) {
          clearInterval(timer);
          setSpinning(false);
          setRoulettePickId(finalPick.id);
          void recordIntent(finalPick.id, "roulette");
        }
      }, 70);
    },
    [
      nonHqVenues,
      rouletteMood,
      reviewStatsByVenue,
      recordIntent,
      forYouRecommendations
    ]
  );

  const roulettePick = useMemo(
    () => (roulettePickId ? venues.find((v) => v.id === roulettePickId) || null : null),
    [venues, roulettePickId]
  );

  const hasNarrowFilter = Boolean(
    filters.search ||
      filters.creator !== "all" ||
      activeListVenueIds ||
      filters.cuisine !== "All" ||
      filters.savedOnly ||
      filters.triedOnly ||
      filters.dealsOnly
  );

  const timelineBuckets = useMemo(() => {
    const dining = filteredVenues.filter(
      (v) => v.tier !== "hq" && v.tier !== "precinct"
    );
    return [
      {
        id: "morning",
        timeTag: "07:00 – 11:00 AEDT",
        title: "Morning Coffee, Bakeries & Brunch",
        subtitle: "Roasters and flaky croissants before morning keynotes",
        items: dining
          .filter(
            (v) =>
              v.cuisine === "Coffee & Brunch" ||
              v.cuisine === "Bakery & Croissants"
          )
          .slice(0, 6)
      },
      {
        id: "lunch",
        timeTag: "11:30 – 15:00 AEDT",
        title: "Quick Lunch Walk (<18 min from ICC)",
        subtitle: "Fast dumplings, pork rolls, laksa, and fresh seafood",
        items: dining
          .filter(
            (v) =>
              v.walk_min <= 18 &&
              v.cuisine !== "Coffee & Brunch" &&
              v.cuisine !== "Bakery & Croissants" &&
              v.cuisine !== "Gelato & Desserts"
          )
          .slice(0, 6)
      },
      {
        id: "dinner",
        timeTag: "18:00 – 22:30 AEDT",
        title: "Dinner, Steakhouses & Group Banquets",
        subtitle: "Book-ahead icons and First Table 50% off early sittings",
        items: dining
          .filter(
            (v) =>
              v.cuisine === "Steakhouse & Grill" ||
              v.cuisine === "French & Italian" ||
              v.cuisine === "Chinese & Cantonese" ||
              v.cuisine === "Korean" ||
              v.cuisine === "Japanese"
          )
          .slice(0, 6)
      },
      {
        id: "late",
        timeTag: "21:00 – LATE AEDT",
        title: "Gelato, Desserts & Whisky Bars",
        subtitle: "Post-poster sweet runs and basement cocktail dens",
        items: dining
          .filter(
            (v) =>
              v.cuisine === "Gelato & Desserts" ||
              v.cuisine === "Pubs & Wine Bars"
          )
          .slice(0, 6)
      }
    ].filter((b) => b.items.length > 0);
  }, [filteredVenues]);

  const azGroups = useMemo(() => {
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
  }, [filteredVenues, azLetter]);

  const navItems: Array<{ id: TabId; label: string; count?: number }> = [
    {
      id: "timeline",
      label: "Explore",
      count: filteredVenues.filter((v) => v.tier !== "hq").length
    },
    {
      id: "map",
      label: "Map",
      count: filteredVenues.filter((v) => v.tier !== "hq").length
    },
    { id: "bench", label: "Bench" },
    { id: "lists", label: "Lists", count: allLists.length },
    { id: "social", label: "Social", count: meetups.length },
    { id: "deals", label: "Deals", count: dealsTotal }
  ];

  // Update sliding indicator position on tab switch & resize
  const syncIndicator = useCallback(() => {
    const el = navBtnRefs.current[tab];
    if (!el) return;
    setIndicatorStyle({ left: el.offsetLeft, width: el.offsetWidth });
  }, [tab]);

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
  }, [syncIndicator, filteredVenues.length]);

  // Global Cmd+K / / Command Palette shortcut
  const cmdOptions = useMemo(() => {
    const q = cmdQuery.trim().toLowerCase();
    const actions = [
      {
        id: "act-spin",
        title: "Spin a Pick (Quick Decide Roulette)",
        sub: "Instant recommendation for right now",
        kind: "RUN" as const,
        run: () => {
          setTab("timeline");
          spinRoulette();
        }
      },
      {
        id: "act-open",
        title: "Filter: Open Right Now in Sydney",
        sub: "Toggle live open hours filter",
        kind: "RUN" as const,
        run: () => {
          setFilters((f) => ({ ...f, openNowOnly: !f.openNowOnly }));
          setTab("timeline");
        }
      },
      {
        id: "act-map",
        title: "Open Full-Screen Cluster Map",
        sub: "Vector map across CBD, Haymarket & Surry Hills",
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
        id: "act-cal",
        title: "Sync .ics Calendar",
        sub: "Check Free / Conflict against NeurIPS sessions",
        kind: "RUN" as const,
        run: () => setCalendarOpen(true)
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
  }, [cmdQuery, venues, spinRoulette, reviewStatsByVenue]);

  useEffect(() => {
    setCmdIndex(0);
  }, [cmdQuery, cmdOpen]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCmdQuery("");
        setCmdOpen(true);
      } else if (
        e.key === "/" &&
        !["INPUT", "TEXTAREA", "SELECT"].includes(
          (document.activeElement?.tagName || "").toUpperCase()
        )
      ) {
        e.preventDefault();
        setCmdQuery("");
        setCmdOpen(true);
      } else if (e.key === "Escape" && cmdOpen) {
        setCmdOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [cmdOpen]);

  const getDistanceLabel = (v: Venue) => {
    const km = haversineKm(distanceOrigin.lat, distanceOrigin.lng, v.lat, v.lng);
    return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)} km`;
  };

  const handleShareNearMe = async () => {
    const buildAndShare = async (lat: number, lng: number, isGps: boolean) => {
      const dining = venues.filter(
        (v) => v.tier !== "hq" && v.tier !== "precinct"
      );
      let closestArea = "Sydney CBD";
      let bestDist = Infinity;
      for (const v of dining) {
        const d = haversineKm(lat, lng, v.lat, v.lng);
        if (d < bestDist) {
          bestDist = d;
          closestArea = v.neighborhood;
        }
      }
      const qs = new URLSearchParams();
      if (isGps) {
        qs.set("lat", lat.toFixed(4));
        qs.set("lng", lng.toFixed(4));
      }
      qs.set("area", closestArea);
      if (filters.cuisine !== "All") {
        qs.set("cuisine", filters.cuisine);
      }
      const shareUrl = `${window.location.origin}/?${qs.toString()}`;
      try {
        if (navigator.share) {
          await navigator.share({
            title: `Open near ${closestArea} right now | wheresgood.food`,
            text: `Live open spots near ${closestArea} on wheresgood.food`,
            url: shareUrl
          });
          setShareNearMsg(`Shared ${closestArea} radar!`);
        } else {
          await navigator.clipboard.writeText(shareUrl);
          setShareNearMsg(`Copied ${closestArea} live card link!`);
        }
      } catch {
        try {
          await navigator.clipboard.writeText(shareUrl);
          setShareNearMsg(`Copied ${closestArea} live card link!`);
        } catch {
          setShareNearMsg(shareUrl);
        }
      }
      setTimeout(() => setShareNearMsg(null), 3500);
    };

    if (userLocation) {
      await buildAndShare(userLocation.lat, userLocation.lng, true);
      return;
    }

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setUserLocation({ lat, lng });
          void buildAndShare(lat, lng, true);
        },
        () => {
          void buildAndShare(-33.8752, 151.1997, false);
        },
        { timeout: 4500 }
      );
    } else {
      await buildAndShare(-33.8752, 151.1997, false);
    }
  };

  return (
    <div className="min-h-screen bg-mist text-ink pb-20 md:pb-10">
      {/* Sticky Frosted Header */}
      <header className="sticky top-0 z-30 border-b border-line bg-mist/85 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-3.5 sm:px-6 py-2.5 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                setActiveListVenueIds(null);
                setFilters((f) => ({ ...f, cuisine: "All" }));
                setTab("timeline");
              }}
              aria-label="wheresgood.food Home"
              className="flex items-center text-left min-h-[38px] shrink-0"
            >
              <BrandLogo size="md" />
            </button>
            <button
              type="button"
              onClick={() => setCityModalOpen(true)}
              className="hidden md:inline-flex items-center gap-1 rounded-full border border-line bg-surface/85 px-2.5 py-0.5 font-mono text-[10.5px] font-semibold text-muted hover:border-ink hover:text-ink transition shrink-0"
              title="Switch city or vote for the next city edition"
            >
              <span>SYD//26 · {lastSyncedLabel}</span>
              <span aria-hidden="true">▾</span>
            </button>
          </div>

          <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setCmdQuery("");
                setCmdOpen(true);
              }}
              className="btn-press hidden sm:inline-flex items-center gap-1.5 rounded-full border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
            >
              <span>Search</span>
              <span className="font-mono text-[10px] text-muted bg-subtle border border-line rounded px-1">
                /
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              className={`btn-press rounded-full border px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold ${
                calendarEvents.length > 0
                  ? "bg-matcha-soft border-matcha-border text-matcha-ink"
                  : "bg-surface border-line text-ink hover:border-ink"
              }`}
            >
              {calendarEvents.length > 0 ? (
                `Cal (${calendarEvents.length})`
              ) : (
                <>
                  <span className="hidden sm:inline">Sync </span>Cal
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => setSubmitSpotOpen(true)}
              aria-label="Submit a missing Sydney spot"
              className="btn-press hidden md:inline-flex rounded-full border border-accent/35 bg-accent-soft px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-accent-ink hover:border-accent"
            >
              + Spot
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              aria-label="Add TikTok or Instagram Video"
              className="btn-press rounded-full border border-line bg-surface px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-ink hover:border-ink"
            >
              +<span className="hidden sm:inline"> Video</span>
            </button>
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
                  className="btn-press rounded-full border border-honey-border bg-honey-soft px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold text-honey-ink tabular hover:border-honey"
                >
                  🔔 Review ({duePrompts.length})
                </button>
              );
            })()}
            <button
              type="button"
              onClick={() => {
                setActiveListVenueIds(null);
                setTab("lists");
              }}
              title="Places you've been, return picks, & conversion"
              className={`btn-press rounded-full border px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-semibold tabular ${
                tab === "lists"
                  ? "bg-matcha text-white border-matcha"
                  : triedEntriesCount > 0
                    ? "bg-matcha-soft border-matcha-border text-matcha-ink hover:border-matcha"
                    : "bg-surface border-line text-ink hover:border-ink"
              }`}
            >
              Been ({triedEntriesCount})
            </button>
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="btn-press rounded-full bg-ink px-2.5 sm:px-3.5 py-1.5 text-[11px] sm:text-xs font-semibold text-white hover:bg-ink-2 tabular"
            >
              {user
                ? `${user.displayName} (${savedIds.size})`
                : `Saved (${savedIds.size})`}
            </button>
          </div>
        </div>

        {/* 6-Tab Sliding-Indicator Pill Nav */}
        <nav
          aria-label="Primary sections"
          className="mx-auto max-w-7xl px-3.5 sm:px-6 pb-2.5 flex justify-start md:justify-center"
        >
          <div
            ref={navWrapRef}
            className="relative inline-flex items-center gap-1 overflow-x-auto max-w-full rounded-full border border-line bg-surface/85 backdrop-blur-md p-1 shadow-pill no-scrollbar overscroll-x-contain"
          >
            <span
              aria-hidden="true"
              style={{
                width: `${indicatorStyle.width}px`,
                transform: `translate3d(${indicatorStyle.left}px, 0, 0)`
              }}
              className="absolute top-1 bottom-1 left-0 rounded-full bg-ink pointer-events-none transition-[transform,width] duration-200 ease-out"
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
                  onClick={() => {
                    setActiveListVenueIds(null);
                    setTab(item.id);
                  }}
                  className={`relative z-10 inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 sm:px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 ${
                    active ? "text-white" : "text-muted hover:text-ink"
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.count === "number" && (
                    <span
                      className={`font-mono tabular rounded-full px-1.5 text-[10px] border ${
                        active
                          ? "bg-white/20 text-white border-transparent"
                          : "bg-subtle text-muted border-line"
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
      </header>

      <main className="mx-auto max-w-7xl px-3.5 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5">
        {pendingSharedMeal && (() => {
          const mealVenue = venues.find(
            (v) => v.id === pendingSharedMeal.venueId
          );
          if (!mealVenue) return null;
          return (
            <div className="anim-arc-in rounded-2xl border border-matcha-border bg-[#F4FBF6] px-4 py-3.5 shadow-card flex flex-wrap items-center justify-between gap-3">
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
                  }}
                  className="btn-press rounded-xl bg-matcha px-3.5 py-2 text-xs font-bold text-white hover:bg-matcha-hover"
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
                  className="btn-press rounded-xl border border-line bg-surface px-2.5 py-2 text-[11px] font-semibold text-muted hover:text-ink"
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
                : topPrompt.trigger === "manual_test"
                  ? `Review reminder preview for ${pVenue.name}`
                  : `Did you end up visiting ${pVenue.name}?`;
          const subline =
            topPrompt.trigger === "gps_departed"
              ? "Tap a star to rate your visit — your review updates RestaurantBench and sharpens your Taste Profile."
              : topPrompt.trigger === "post_checkin"
                ? "Add a star rating, photo, and whether you'd go again."
                : "If you went, tap a star below to log it and tune future recommendations.";
          return (
            <div className="anim-arc-in rounded-2xl border border-honey-border bg-[#FFFDF6] px-4 py-3.5 shadow-card flex flex-wrap items-center justify-between gap-3">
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
                      className="btn-press rounded-lg px-2 py-1 text-xs font-bold text-honey-ink hover:bg-honey-soft"
                      title={`Rate ${pVenue.name} ${star} star${star > 1 ? "s" : ""}`}
                    >
                      {star}★
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenReviewPrompt(pVenue.id)}
                  className="btn-press rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-ink-2"
                >
                  Write Review &amp; Photo
                </button>
                <button
                  type="button"
                  onClick={() => handleSnoozePrompt(pVenue.id)}
                  className="btn-press rounded-xl border border-line bg-surface px-2.5 py-2 text-[11px] font-semibold text-muted hover:text-ink"
                >
                  Remind in 1h
                </button>
                <button
                  type="button"
                  onClick={() => handleDismissPrompt(pVenue.id)}
                  className="btn-press rounded-xl border border-line bg-surface px-2.5 py-2 text-[11px] font-semibold text-muted hover:text-ink"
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
                  className="font-bold underline"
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
                  className="btn-press rounded-xl bg-matcha px-3 py-1.5 text-xs font-bold text-white"
                >
                  ✓ Yes, I Went Here
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDismissedRadarVenueId(nearbyRadarMatch.venue.id)
                  }
                  className="rounded-xl border border-matcha-border bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-matcha-ink"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

        {activeListVenueIds && (
          <div className="rounded-xl border border-accent/25 bg-accent-soft px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-accent-ink">
            <span>Viewing custom list ({activeListVenueIds.length} spots)</span>
            <button
              type="button"
              onClick={() => setActiveListVenueIds(null)}
              className="underline"
            >
              Show all spots
            </button>
          </div>
        )}

        {(tab === "timeline" || tab === "map") && (
          <CommandFilterBar
            filters={filters}
            onChange={setFilters}
            cuisines={cuisines}
            topCreators={topCreators}
            totalMatching={filteredVenues.filter((v) => v.tier !== "hq").length}
            totalVenues={venues.filter((v) => v.tier !== "hq").length}
            gpsActive={Boolean(userLocation)}
            onRequestGps={requestGps}
            onOpenCommandPalette={() => {
              setCmdQuery("");
              setCmdOpen(true);
            }}
            compact={tab === "map"}
          />
        )}

        {tab === "timeline" && (
          <div className="space-y-5">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-5 rounded-2xl border border-line bg-surface/85 backdrop-blur-md p-4 sm:p-5 shadow-card flex flex-col justify-between gap-3.5">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 rounded-full bg-surface border border-line px-2.5 py-1 font-mono text-[10.5px] font-semibold text-ink">
                    <span className="w-2 h-2 rounded-full bg-matcha" />
                    {nonHqVenues.length} SYDNEY SPOTS · VERIFIED {lastSyncedLabel.toUpperCase()}
                  </div>
                  <h1 className="font-display text-2xl sm:text-[29px] font-bold tracking-[-0.03em] text-ink leading-[1.1]">
                    Find where&apos;s actually good in Sydney right now.
                  </h1>
                  <p className="text-xs leading-relaxed text-muted">
                    Community-cited NeurIPS &amp; local spots, live Sydney opening &amp; busy curves, 5-factor RestaurantBench scoring, on-platform food reels, and 50% off First Table &amp; EatClub deals.
                  </p>
                </div>

                {/* Animated Live Telemetry Strip */}
                <div className="rounded-xl border border-line bg-surface p-3 space-y-2">
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    <div>
                      <div className="font-display tabular text-lg font-bold text-matcha leading-none">
                        {openNowTotal}
                      </div>
                      <div className="font-mono text-[9.5px] font-semibold text-muted uppercase mt-0.5">
                        Open Now
                      </div>
                    </div>
                    <div>
                      <div className="font-display tabular text-lg font-bold text-ink leading-none">
                        {nonHqVenues.length}
                      </div>
                      <div className="font-mono text-[9.5px] font-semibold text-muted uppercase mt-0.5">
                        Venues
                      </div>
                    </div>
                    <div>
                      <div className="font-display tabular text-lg font-bold text-ink leading-none">
                        {multiCitedTotal}
                      </div>
                      <div className="font-mono text-[9.5px] font-semibold text-muted uppercase mt-0.5">
                        2+ Cited
                      </div>
                    </div>
                    <div>
                      <div className="font-display tabular text-lg font-bold text-matcha leading-none">
                        {dealsTotal}
                      </div>
                      <div className="font-mono text-[9.5px] font-semibold text-muted uppercase mt-0.5">
                        Deals
                      </div>
                    </div>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-muted-soft overflow-hidden">
                    <div
                      style={{
                        transform: `scaleX(${Math.max(
                          0.08,
                          openNowTotal / Math.max(1, nonHqVenues.length)
                        ).toFixed(3)})`
                      }}
                      className="h-full w-full bg-matcha origin-left transition-transform duration-300"
                    />
                  </div>
                </div>

                {/* Quick Decide Roulette Micro-App */}
                <div className="rounded-xl border border-line bg-surface p-3 space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div>
                      <div className="font-mono text-[10px] font-bold uppercase text-accent">
                        Quick Decide Roulette
                      </div>
                      <div className="text-xs font-bold text-ink">
                        Zero-friction pick for right now
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <button
                        type="button"
                        onClick={handleShareNearMe}
                        className="btn-press rounded-full border border-matcha-border bg-matcha-soft px-3 py-1.5 text-[11px] font-semibold text-matcha-ink hover:border-matcha transition"
                      >
                        {shareNearMsg || "Share Near Me"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setSubmitSpotOpen(true)}
                        className="btn-press md:hidden rounded-full border border-accent/35 bg-accent-soft px-3 py-1.5 text-[11px] font-semibold text-accent-ink"
                      >
                        + Add Spot
                      </button>
                      <button
                        type="button"
                        onClick={() => spinRoulette()}
                        className={`btn-press rounded-full bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover transition-transform ${
                          spinning ? "scale-[0.95]" : ""
                        }`}
                      >
                        Spin a Pick
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1">
                    {MOODS.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => {
                          setRouletteMood(m.id);
                          spinRoulette(m.id);
                        }}
                        className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                          rouletteMood === m.id
                            ? "bg-ink text-white border-ink"
                            : "bg-subtle text-ink border-line hover:border-ink"
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  {roulettePick && (() => {
                    const rBench = computeBench(
                      roulettePick,
                      reviewStatsByVenue[roulettePick.id]
                    );
                    const rOpen = getSydneyOpenStatus(roulettePick);
                    const rMatch = forYouMap.get(roulettePick.id);
                    return (
                      <div className="anim-arc-in rounded-xl border border-line bg-subtle p-2.5 flex items-center justify-between gap-2 flex-wrap">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span
                              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular border ${
                                rBench.tier === "Must Visit"
                                  ? "bg-honey-soft text-honey-ink border-honey-border"
                                  : rBench.tier === "Need to Try"
                                    ? "bg-accent text-white border-accent"
                                    : "bg-ink text-white border-ink"
                              }`}
                            >
                              {rBench.score} · {rBench.grade}
                            </span>
                            {rMatch && tasteProfile.signalCount > 0 && (
                              <span className="rounded px-1.5 py-0.5 font-mono text-[10px] font-bold tabular border border-accent/25 bg-accent-soft text-accent-ink">
                                ✨ {rMatch.matchPercent}% match
                              </span>
                            )}
                            <strong className="text-xs font-bold text-ink truncate">
                              {roulettePick.name}
                            </strong>
                          </div>
                          <div className="text-[11px] text-muted mt-0.5">
                            {roulettePick.neighborhood} · {roulettePick.walk_min}m from ICC ·{" "}
                            <span
                              className={
                                rOpen.isOpenNow
                                  ? "font-semibold text-matcha-ink"
                                  : "font-medium text-muted"
                              }
                            >
                              {rOpen.label}
                            </span>
                            {rMatch && tasteProfile.signalCount > 0 && rMatch.reasons[0]
                              ? ` · ${rMatch.reasons[0]}`
                              : ""}
                          </div>
                        </div>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setSelectedVenueId(roulettePick.id)}
                            className="btn-press rounded-full bg-ink px-3 py-1 text-[11px] font-semibold text-white"
                          >
                            Inspect
                          </button>
                          <a
                            href={roulettePick.urls.directions_from_here}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={() =>
                              void recordIntent(roulettePick.id, "directions")
                            }
                            className="btn-press rounded-full bg-accent-soft border border-accent/25 px-3 py-1 text-[11px] font-semibold text-accent-ink"
                          >
                            Walk
                          </a>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>

              <div className="lg:col-span-7">
                <VectorClusterMap
                  venues={filteredVenues}
                  selectedVenueId={selectedVenueId}
                  onSelectVenue={(v) => setSelectedVenueId(v.id)}
                  userLocation={userLocation}
                  maxDistanceKm={filters.maxDistanceKm}
                />
              </div>
            </div>

            {filters.cuisine === "All" && !filters.search && (
              <FreshSydneyFeed
                trends={convex?.liveTrends ?? []}
                cronRuns={convex?.liveCronRuns ?? []}
                venues={venues}
                onOpenVenue={(v) => setSelectedVenueId(v.id)}
              />
            )}

            {/* Explore Segmented Switcher: For You | By Time of Day | A-Z Index */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Explore view mode"
                className="inline-flex rounded-full border border-line bg-surface p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={exploreView === "for_you"}
                  onClick={() => setExploreView("for_you")}
                  className={`btn-press rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    exploreView === "for_you"
                      ? "bg-accent text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  ✨ For You
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={exploreView === "time"}
                  onClick={() => setExploreView("time")}
                  className={`btn-press rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    exploreView === "time"
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  By Time of Day
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={exploreView === "az"}
                  onClick={() => setExploreView("az")}
                  className={`btn-press rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    exploreView === "az"
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  A–Z Index
                </button>
              </div>
              <span className="text-xs text-muted">
                {exploreView === "for_you"
                  ? tasteProfile.signalCount > 0
                    ? `Personalized from ${tasteProfile.signalCount} tracked & rated spots (${tasteProfile.confidencePct}% tuned)`
                    : "Save, rate, or visit spots to tune your recommendations"
                  : exploreView === "az"
                    ? `${azGroups.total} spots indexed A–Z`
                    : hasNarrowFilter
                      ? `Showing all ${filteredVenues.filter((v) => v.tier !== "hq").length} matching spots`
                      : "Curated by Sydney dining window"}
              </span>
            </div>

            {exploreView === "for_you" ? (
              <div className="space-y-4">
                <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-card space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10.5px] font-bold uppercase text-accent">
                          ✨ Personalized Taste Engine
                        </span>
                        <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 text-[10px] font-bold text-accent-ink uppercase tabular">
                          {tasteProfile.confidence} · {tasteProfile.confidencePct}%
                        </span>
                        <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10px] font-bold text-matcha-ink">
                          🕒 {sydneyMealWindow.label}
                        </span>
                      </div>
                      <h2 className="font-display text-lg font-bold text-ink">
                        Recommended for Your Palate
                      </h2>
                      <p className="text-xs text-muted">
                        {tasteProfile.summaryLine}
                      </p>
                    </div>
                    {forYouRecommendations.length > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveListVenueIds(
                            forYouRecommendations.map((r) => r.venue.id)
                          );
                          setTab("map");
                        }}
                        className="btn-press rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink-2 shrink-0"
                      >
                        View {forYouRecommendations.length} Picks on Map
                      </button>
                    )}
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
                          Skip: {c}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-line/70">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-mono text-[10px] font-bold uppercase text-muted mr-1">
                        For Crew:
                      </span>
                      <button
                        type="button"
                        onClick={() => setForYouCrewKey(null)}
                        className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                          forYouCrewKey === null
                            ? "bg-ink text-white border-ink"
                            : "bg-subtle text-ink border-line hover:border-ink"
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
                            onClick={() =>
                              setForYouCrewKey((prev) =>
                                prev === crew.key ? null : crew.key
                              )
                            }
                            className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                              forYouCrewKey === crew.key
                                ? "bg-accent text-white border-accent"
                                : "bg-subtle text-ink border-line hover:border-ink"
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
                          onClick={() => selectTasteMaxPrice(tier)}
                          className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                            tasteMaxPrice === tier
                              ? "bg-ink text-white border-ink"
                              : "bg-subtle text-muted border-line hover:text-ink"
                          }`}
                        >
                          ≤ {tier}
                        </button>
                      ))}
                      {(
                        [
                          { id: "vegetarian", label: "Veg" },
                          { id: "halal_friendly", label: "Halal" },
                          { id: "gluten_free", label: "GF" },
                          { id: "walk_in", label: "Walk-in" }
                        ] as const
                      ).map((d) => {
                        const active = tasteDietaryLocks.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            type="button"
                            onClick={() => toggleTasteDietaryLock(d.id)}
                            className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                              active
                                ? "bg-matcha-soft border-matcha text-matcha-ink"
                                : "bg-subtle text-muted border-line hover:text-ink"
                            }`}
                          >
                            {active ? `✓ ${d.label}` : d.label}
                          </button>
                        );
                      })}
                      <button
                        type="button"
                        onClick={() => setForYouNewOnly((v) => !v)}
                        className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                          forYouNewOnly
                            ? "bg-accent-soft border-accent text-accent-ink"
                            : "bg-subtle text-muted border-line hover:text-ink"
                        }`}
                      >
                        {forYouNewOnly ? "✓ New Spots Only" : "New Spots Only"}
                      </button>
                      <button
                        type="button"
                        onClick={() => setForYouOpenNow((v) => !v)}
                        className={`btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border ${
                          forYouOpenNow
                            ? "bg-matcha-soft border-matcha text-matcha-ink"
                            : "bg-subtle text-muted border-line hover:text-ink"
                        }`}
                      >
                        {forYouOpenNow ? "✓ Open Now" : "Open Now"}
                      </button>
                      {dislikedIds.size > 0 && (
                        <button
                          type="button"
                          onClick={handleResetDisliked}
                          className="btn-press rounded-full px-2.5 py-1 text-[11px] font-semibold border border-closed-border bg-closed-soft text-closed-ink"
                        >
                          Reset hidden ({dislikedIds.size})
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {forYouRecommendations.length > 0 ? (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {forYouRecommendations.map((rec, i) => (
                      <VenueCard
                        key={rec.venue.id}
                        venue={rec.venue}
                        index={i}
                        saved={savedIds.has(rec.venue.id)}
                        tried={Boolean(triedMap[rec.venue.id])}
                        reviewStats={reviewStatsByVenue[rec.venue.id]}
                        liveWaitBadge={liveWaitByVenue[rec.venue.id]}
                        matchPercent={
                          tasteProfile.signalCount > 0 ? rec.matchPercent : undefined
                        }
                        matchReason={rec.reasons.join(" · ")}
                        onToggleSave={toggleSave}
                        onToggleTried={quickToggleTried}
                        onDislike={handleDislikeVenue}
                        onOpen={(item) => setSelectedVenueId(item.id)}
                        distanceLabel={getDistanceLabel(rec.venue)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-line bg-surface p-6 text-center text-xs text-muted">
                    No unvisited spots match those For You filters right now. Try turning off &ldquo;Open Now&rdquo; or &ldquo;New Spots Only&rdquo;.
                  </div>
                )}
              </div>
            ) : exploreView === "az" ? (
              <div className="space-y-5">
                <div
                  aria-label="Jump to letter"
                  className="flex items-center gap-1 overflow-x-auto no-scrollbar rounded-2xl border border-line bg-surface p-2"
                >
                  <button
                    type="button"
                    onClick={() => setAzLetter("All")}
                    className={`min-w-[32px] h-8 px-2 rounded-lg font-display text-xs font-bold border ${
                      azLetter === "All"
                        ? "bg-accent-soft text-accent-ink border-accent/30"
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
                        disabled={!enabled}
                        onClick={() => setAzLetter(L)}
                        className={`min-w-[30px] h-8 rounded-lg font-display text-xs font-bold border disabled:opacity-25 ${
                          azLetter === L
                            ? "bg-accent-soft text-accent-ink border-accent/30"
                            : "border-transparent text-ink hover:bg-subtle"
                        }`}
                      >
                        {L}
                      </button>
                    );
                  })}
                </div>

                {azGroups.entries.map(([letter, items]) => (
                  <section key={letter} className="space-y-3">
                    <div className="flex items-baseline gap-3 border-b border-line pb-1.5">
                      <span className="font-display text-3xl font-bold leading-none text-accent tracking-tight">
                        {letter}
                      </span>
                      <span className="font-mono text-[11px] text-muted">
                        {items.length} spot{items.length > 1 ? "s" : ""}
                      </span>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {items.map((v, i) => (
                        <VenueCard
                          key={v.id}
                          venue={v}
                          index={i}
                          saved={savedIds.has(v.id)}
                          tried={Boolean(triedMap[v.id])}
                          reviewStats={reviewStatsByVenue[v.id]}
                          liveWaitBadge={liveWaitByVenue[v.id]}
                          onToggleSave={toggleSave}
                          onToggleTried={quickToggleTried}
                          onOpen={(item) => setSelectedVenueId(item.id)}
                          distanceLabel={getDistanceLabel(v)}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : hasNarrowFilter ? (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {filteredVenues
                  .filter((v) => v.tier !== "hq")
                  .map((v, i) => (
                    <VenueCard
                      key={v.id}
                      venue={v}
                      index={i}
                      saved={savedIds.has(v.id)}
                      tried={Boolean(triedMap[v.id])}
                      reviewStats={reviewStatsByVenue[v.id]}
                      liveWaitBadge={liveWaitByVenue[v.id]}
                      onToggleSave={toggleSave}
                      onToggleTried={quickToggleTried}
                      onOpen={(item) => setSelectedVenueId(item.id)}
                      distanceLabel={getDistanceLabel(v)}
                    />
                  ))}
              </div>
            ) : (
              <div className="space-y-6">
                {tasteProfile.signalCount > 0 && forYouRecommendations.length > 0 && (
                  <section className="rounded-2xl border border-accent/25 bg-[#FFFDFB] p-4 shadow-card space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-mono text-[10.5px] font-bold uppercase text-accent">
                          ✨ Picked For You ({tasteProfile.confidencePct}% tuned)
                        </span>
                        <h2 className="font-display text-base sm:text-lg font-bold text-ink">
                          Top Matches Based on Your Taste
                        </h2>
                      </div>
                      <button
                        type="button"
                        onClick={() => setExploreView("for_you")}
                        className="btn-press rounded-full border border-accent/30 bg-accent-soft px-3 py-1.5 text-xs font-semibold text-accent-ink hover:border-accent"
                      >
                        See All {forYouRecommendations.length} Picks →
                      </button>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
                      {forYouRecommendations.slice(0, 3).map((rec, i) => (
                        <VenueCard
                          key={rec.venue.id}
                          venue={rec.venue}
                          index={i}
                          saved={savedIds.has(rec.venue.id)}
                          tried={Boolean(triedMap[rec.venue.id])}
                          reviewStats={reviewStatsByVenue[rec.venue.id]}
                          liveWaitBadge={liveWaitByVenue[rec.venue.id]}
                          matchPercent={rec.matchPercent}
                          matchReason={rec.reasons.join(" · ")}
                          onToggleSave={toggleSave}
                          onToggleTried={quickToggleTried}
                          onDislike={handleDislikeVenue}
                          onOpen={(item) => setSelectedVenueId(item.id)}
                          distanceLabel={getDistanceLabel(rec.venue)}
                        />
                      ))}
                    </div>
                  </section>
                )}

                {timelineBuckets.map((bucket) => (
                  <section key={bucket.id} className="space-y-3">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
                      <div>
                        <span className="font-mono text-[11px] font-bold text-accent">
                          {bucket.timeTag}
                        </span>
                        <h2 className="font-display text-lg font-bold text-ink">
                          {bucket.title}
                        </h2>
                      </div>
                      <p className="text-xs text-muted">{bucket.subtitle}</p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {bucket.items.map((v, i) => (
                        <VenueCard
                          key={v.id}
                          venue={v}
                          index={i}
                          saved={savedIds.has(v.id)}
                          tried={Boolean(triedMap[v.id])}
                          reviewStats={reviewStatsByVenue[v.id]}
                          liveWaitBadge={liveWaitByVenue[v.id]}
                          onToggleSave={toggleSave}
                          onToggleTried={quickToggleTried}
                          onOpen={(item) => setSelectedVenueId(item.id)}
                          distanceLabel={getDistanceLabel(v)}
                        />
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === "map" && (
          <VectorClusterMap
            venues={filteredVenues}
            selectedVenueId={selectedVenueId}
            onSelectVenue={(v) => setSelectedVenueId(v.id)}
            userLocation={userLocation}
            maxDistanceKm={filters.maxDistanceKm}
            fullHeight
          />
        )}

        {tab === "bench" && (
          <BenchView
            venues={venues}
            triedMap={triedMap}
            reviewStatsMap={reviewStatsByVenue}
            onOpenVenue={(v) => setSelectedVenueId(v.id)}
            onToggleTried={quickToggleTried}
          />
        )}

        {tab === "lists" && (
          <ListsView
            venues={venues}
            savedIds={savedIds}
            triedMap={triedMap}
            lists={allLists}
            intents={allIntents}
            radarActive={radarActive}
            radarStatus={radarStatus}
            nearbyDetected={nearbyRadarMatch}
            nearestCandidates={nearestRadarCandidates}
            tasteProfile={tasteProfile}
            reviewAlertsEnabled={reviewAlertsEnabled}
            notificationPermission={notifPermission}
            duePromptsCount={duePrompts.length}
            onToggleRadar={toggleRadar}
            onToggleReviewAlerts={toggleReviewAlerts}
            onPreviewReviewPrompt={handlePreviewReviewPrompt}
            onExploreForYou={() => {
              setExploreView("for_you");
              setTab("timeline");
            }}
            onQuickCheckIn={quickCheckIn}
            onUpdateTriedQuick={quickUpdateTried}
            onToggleVenueInList={handleToggleVenueInList}
            onCreateList={handleCreateCustomList}
            onUpvoteList={async (listId) => {
              if (convex?.isLive && convex.user && !listId.startsWith("seed-")) {
                await convex.onUpvoteList(listId);
                return;
              }
              const next = new Set(localUpvotedIds);
              if (next.has(listId)) next.delete(listId);
              else next.add(listId);
              setLocalUpvotedIds(next);
              persistUserStorage("wg_votes", Array.from(next));
            }}
            onOpenVenue={(v) => {
              setFocusReviewOnOpen(false);
              setPromptPresetRating(null);
              setSelectedVenueId(v.id);
            }}
            onViewListOnMap={(ids) => {
              setActiveListVenueIds(ids);
              setTab("map");
            }}
            onViewAllVisitedOnMap={(ids) => {
              setActiveListVenueIds(ids);
              setTab("map");
            }}
            userDisplayName={user?.displayName || "Sydney Diner"}
          />
        )}

        {tab === "social" && (
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label="Social sections"
              className="inline-flex flex-wrap rounded-full border border-line bg-surface p-1 gap-1"
            >
              {(
                [
                  ["meetups", `Meetups (${meetups.length})`],
                  ["match", "Table Drops"],
                  ["curators", `Curators (${topCreators.length})`],
                  ["snapshots", `Snapshots (${snapshots.length})`]
                ] as Array<[SocialSubId, string]>
              ).map(([sid, label]) => (
                <button
                  key={sid}
                  type="button"
                  role="tab"
                  aria-selected={socialSub === sid}
                  onClick={() => setSocialSub(sid)}
                  className={`btn-press rounded-full px-3.5 py-1.5 text-xs font-semibold ${
                    socialSub === sid
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {socialSub === "meetups" && (
              <MeetupsView
                meetups={meetups}
                venues={venues}
                rsvpState={rsvpState}
                calendarEvents={calendarEvents}
                referralOverrides={referralOverrides}
                onToggleRsvp={toggleRsvp}
                onCreateMeetup={async (item) => {
                  if (convex?.isLive) {
                    if (!convex.user) {
                      setAuthOpen(true);
                      pushToast("Sign in to publish live to Sydney Table");
                      return false;
                    }
                    try {
                      await convex.onCreateMeetup(item);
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
                  pushToast("Published group table");
                  return true;
                }}
                onOpenCalendarSync={() => setCalendarOpen(true)}
                onOpenGroupMatch={() => setSocialSub("match")}
                defaultVenue={hostTargetVenue}
                userDisplayName={user?.displayName || "Community Host"}
              />
            )}

            {socialSub === "match" && (
              <TableMatchView
                matches={matches}
                cuisines={cuisines}
                venues={venues}
                tasteProfile={tasteProfile}
                triedMap={triedMap}
                dislikedIds={dislikedIds}
                onOpenVenue={(v) => setSelectedVenueId(v.id)}
                onHostMeetupAtVenue={(v) => {
                  setHostTargetVenue(v);
                  setSocialSub("meetups");
                }}
                onJoinMatch={async (m) => {
                  if (convex?.isLive) {
                    if (!convex.user) {
                      setAuthOpen(true);
                      pushToast("Sign in to publish live to Sydney Table");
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
                    setLocalMatches((prev) => [m, ...prev]);
                  }
                  pushToast("Joined NeurIPS Week Table Drop");
                  return true;
                }}
                userDisplayName={user?.displayName || "NeurIPS Diner"}
              />
            )}

            {socialSub === "curators" && (
              <CuratorsView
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
                snapshots={snapshots}
                venues={venues}
                onAddSnapshot={async (s) => {
                  if (convex?.isLive) {
                    if (!convex.user) {
                      setAuthOpen(true);
                      pushToast("Sign in to publish live to Sydney Table");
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
                userDisplayName={user?.displayName || "Sydney Diner"}
              />
            )}
          </div>
        )}

        {tab === "deals" && (
          <DealsView
            key={sessionResetKey}
            venues={venues}
            referralOverrides={referralOverrides}
            onSaveReferrals={(next) => {
              setReferralOverrides(next);
              persistUserStorage("wg_refs", next);
              pushToast("Referral links saved");
            }}
            onOpenVenue={(v) => setSelectedVenueId(v.id)}
            onHostAtVenue={(v) => {
              setHostTargetVenue(v);
              setSocialSub("meetups");
              setTab("social");
            }}
            onSubmitClaim={async (claim) => {
              if (convex?.isLive) {
                if (!convex.user) {
                  setAuthOpen(true);
                  pushToast("Sign in to submit a restaurant claim");
                  return false;
                }
                await convex.onSubmitClaim(claim);
                pushToast("Claim submitted for verification");
                return true;
              }
              pushToast("Saved claim preview locally");
              return true;
            }}
          />
        )}
      </main>

      {/* Editorial Footer + 5-Second UX Pulse */}
      <footer className="border-t border-line bg-surface/85 py-6">
        <div className="mx-auto max-w-7xl px-3.5 sm:px-6 flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-md space-y-1.5">
            <div className="flex items-center gap-2">
              <strong className="font-display text-sm font-bold text-ink">
                wheresgood.food · Sydney Atlas
              </strong>
              <span className="font-mono text-[10.5px] text-muted">
                {nonHqVenues.length} venues · Convex live edition
              </span>
            </div>
            <p className="text-xs text-muted leading-relaxed">
              Open-data Sydney dining atlas built for NeurIPS 2026 attendees around ICC Sydney.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              persistUserStorage("wg_ux_pulse_v1", uxPulse);
              setUxPulseSavedLabel("SAVED");
              pushToast("Saved UX Pulse note locally");
            }}
            className="flex-1 min-w-[290px] max-w-md rounded-2xl border border-line bg-surface p-3.5 shadow-card space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <strong className="text-xs font-bold text-ink">
                5-Second UX Pulse · Help test this atlas
              </strong>
              {uxPulseSavedLabel && (
                <span className="font-mono text-[10px] font-bold text-accent">
                  {uxPulseSavedLabel}
                </span>
              )}
            </div>
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="text-[11px] text-muted">
                Ease of finding a spot (1–5):
              </span>
              <div className="flex gap-1">
                {[1, 2, 3, 4, 5].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      const next = { ...uxPulse, rating: n };
                      setUxPulse(next);
                      persistUserStorage("wg_ux_pulse_v1", next);
                    }}
                    className={`w-7 h-7 rounded-lg font-mono text-xs font-bold border ${
                      uxPulse.rating === n
                        ? "bg-accent border-accent text-white"
                        : "bg-subtle border-line text-ink hover:border-ink"
                    }`}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div className="flex gap-1.5">
              <input
                type="text"
                value={uxPulse.note}
                onChange={(e) =>
                  setUxPulse((p) => ({ ...p, note: e.target.value }))
                }
                placeholder="Optional 1-line friction note or missing spot..."
                className="flex-1 min-w-0 rounded-xl border border-line bg-subtle px-2.5 py-1.5 text-xs text-ink"
              />
              <button
                type="submit"
                className="btn-press rounded-xl bg-ink px-3 py-1.5 text-xs font-semibold text-white"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => {
                  const summary = `wheresgood.food UX Pulse (${uxPulse.rating || "-"}/5): ${uxPulse.note.trim() || "No note"}`;
                  navigator.clipboard?.writeText(summary).catch(() => {});
                  pushToast("Copied UX test summary");
                }}
                className="btn-press rounded-xl border border-line bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
              >
                Copy
              </button>
            </div>
          </form>
        </div>
      </footer>

      {/* MOBILE FIXED BOTTOM TAB BAR (5 Clean 44px+ Thumb Targets) */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line bg-surface/95 backdrop-blur-md px-2 pt-1 pb-[max(0.4rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-1 shadow-float"
      >
        {(
          [
            ["timeline", "Explore"],
            ["map", "Map"],
            ["bench", "Bench"],
            ["lists", "Lists"],
            ["social", "Social"]
          ] as Array<[TabId, string]>
        ).map(([tid, label]) => {
          const active = tab === tid;
          return (
            <button
              key={tid}
              type="button"
              onClick={() => {
                if (tid === "timeline") {
                  setFilters((f) => ({ ...f, savedOnly: false }));
                }
                setTab(tid);
              }}
              className={`min-h-[44px] flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-bold transition ${
                active ? "text-accent bg-accent-soft" : "text-muted"
              }`}
            >
              {tid === "timeline" && (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={2}
                  className="w-5 h-5"
                  aria-hidden="true"
                >
                  <circle cx="12" cy="12" r="8" />
                  <circle cx="12" cy="12" r="2.2" fill="currentColor" stroke="none" />
                </svg>
              )}
              {tid === "map" && <MapPinIcon className="w-5 h-5" />}
              {tid === "bench" && (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.9}
                  className="w-5 h-5"
                  aria-hidden="true"
                >
                  <path
                    d="M4 19h16M7 15V9M12 15V5M17 15v-4"
                    strokeLinecap="round"
                  />
                </svg>
              )}
              {tid === "lists" && <HeartIcon filled={active} className="w-5 h-5" />}
              {tid === "social" && (
                <svg
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth={1.9}
                  className="w-5 h-5"
                  aria-hidden="true"
                >
                  <circle cx="9" cy="9" r="3" />
                  <circle cx="16" cy="10" r="2.5" />
                  <path d="M3.5 19a5.5 5.5 0 0 1 11 0M14 19a4.5 4.5 0 0 1 7 0" />
                </svg>
              )}
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      {/* Instant Command Palette (0ms Open) */}
      {cmdOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-ink/45 p-4 pt-16 sm:pt-20 backdrop-blur-[3px]"
          onClick={() => setCmdOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Command Palette"
        >
          <div
            className="w-full max-w-xl overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-float"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 border-b border-line px-3.5 py-2.5">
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
                type="search"
                autoFocus
                value={cmdQuery}
                onChange={(e) => setCmdQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (!cmdOptions.length) return;
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setCmdIndex((i) => (i + 1) % cmdOptions.length);
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setCmdIndex(
                      (i) => (i - 1 + cmdOptions.length) % cmdOptions.length
                    );
                  } else if (e.key === "Enter") {
                    e.preventDefault();
                    const picked = cmdOptions[cmdIndex];
                    setCmdOpen(false);
                    picked?.run();
                  }
                }}
                placeholder="Jump to any Sydney spot, cuisine, or quick action..."
                className="flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted"
              />
              <span className="font-mono text-[10px] font-semibold text-muted bg-subtle border border-line rounded px-1.5 py-0.5">
                ESC
              </span>
            </div>
            <div className="max-h-80 overflow-y-auto divide-y divide-subtle">
              {cmdOptions.length === 0 ? (
                <div className="p-5 text-center text-xs text-muted">
                  No matching spots or commands.
                </div>
              ) : (
                cmdOptions.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setCmdOpen(false);
                      item.run();
                    }}
                    className={`w-full px-3.5 py-2.5 text-left flex items-center justify-between gap-2 text-xs ${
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
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Sonner-Style Toast Stack */}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-20 md:bottom-5 right-4 left-4 md:left-auto z-50 flex flex-col gap-2 md:max-w-sm pointer-events-none"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className="anim-arc-in pointer-events-auto rounded-xl bg-ink text-white border border-white/10 px-3.5 py-2.5 text-xs font-semibold shadow-float flex items-center justify-between gap-3"
            >
              <span>{t.message}</span>
              {t.undo && (
                <button
                  type="button"
                  onClick={() => {
                    t.undo?.();
                    setToasts((prev) => prev.filter((x) => x.id !== t.id));
                  }}
                  className="rounded-lg border border-white/30 bg-white/10 px-2 py-0.5 text-[11px] font-bold text-white"
                >
                  Undo
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <VenueSheet
        venue={selectedVenue}
        saved={selectedVenue ? savedIds.has(selectedVenue.id) : false}
        triedEntry={selectedVenue ? triedMap[selectedVenue.id] : undefined}
        userReviews={selectedVenueUserReviews}
        reviewStats={
          selectedVenue ? reviewStatsByVenue[selectedVenue.id] : undefined
        }
        isSignedIn={Boolean(user)}
        isConvexLive={Boolean(convex?.isLive)}
        onOpenAuth={() => setAuthOpen(true)}
        verification={selectedVenue ? verifications[selectedVenue.id] : undefined}
        calendarEvents={calendarEvents}
        referralOverrides={referralOverrides}
        myLists={editableLists}
        recentCompanions={recentCompanions}
        focusReview={focusReviewOnOpen}
        initialPromptRating={promptPresetRating}
        liveWaitSummary={
          selectedVenue ? liveWaitByVenue[selectedVenue.id] : undefined
        }
        userDisplayName={user?.displayName || "Sydney Diner"}
        similarVenues={selectedVenueSimilar}
        onSelectSimilarVenue={(v) => {
          setFocusReviewOnOpen(false);
          setPromptPresetRating(null);
          setSelectedVenueId(v.id);
        }}
        onClose={() => {
          setSelectedVenueId(null);
          setFocusReviewOnOpen(false);
          setPromptPresetRating(null);
        }}
        onToggleSave={toggleSave}
        onRecordIntent={recordIntent}
        onToggleVenueInList={handleToggleVenueInList}
        onCreateListWithVenue={({ title, venueId, isPublic }) =>
          handleCreateCustomList({
            title,
            description: "Custom Sydney shortlist.",
            venueIds: [venueId],
            isPublic
          })
        }
        onSaveTried={saveTried}
        onVerifyVenue={(vid, status) => {
          const entry = {
            status,
            at: new Date().toLocaleDateString("en-AU", {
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
          setExploreView("az");
          setTab("timeline");
        }}
        onAttachMedia={attachMediaToVenue}
        onHostMeetupAtVenue={(v) => {
          setSelectedVenueId(null);
          setHostTargetVenue(v);
          setSocialSub("meetups");
          setTab("social");
        }}
      />

      <AuthModal
        key={sessionResetKey}
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        user={user}
        googleAuthEnabled={convex?.googleAuthEnabled}
        onGoogleSignIn={convex?.onGoogleSignIn}
        onPasswordAuth={convex?.onPasswordAuth}
        onLocalSignIn={(profile) => {
          setLocalUser(profile);
          persistUserStorage("wg_user", profile);
          pushToast(`Signed in as ${profile.displayName}`);
        }}
        onSignOut={async () => {
          clearSessionStorageAndState();
          const revoked = convex?.isLive ? await convex.onSignOut() : true;
          pushToast(
            revoked
              ? "Signed out"
              : "Signed out locally — server session revocation could not be verified"
          );
        }}
      />

      <SocialImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onMatchedVenueSave={async (venueId, embed) => {
          if (convex?.isLive && convex.user) {
            if (!savedIds.has(venueId)) await convex.onToggleSave(venueId);
            if (embed) await convex.onAttachMedia(venueId, embed);
          } else {
            const next = new Set(localSavedIds);
            next.add(venueId);
            persistSaved(next);
          }
          if (embed) attachMediaToVenue(venueId, embed);
          pushToast("Pinned social video & saved venue");
        }}
      />

      <CalendarSyncModal
        key={sessionResetKey}
        open={calendarOpen}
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

      <SubmitSpotModal
        open={submitSpotOpen}
        onClose={() => setSubmitSpotOpen(false)}
        user={user}
        onOpenAuth={() => setAuthOpen(true)}
        onSubmitSpot={async (spot) => {
          if (!convex?.isLive) {
            throw new Error(
              "Live cloud sync is currently unavailable — please refresh and try again shortly."
            );
          }
          await convex.onSubmitCommunityVenue({
            city: "sydney",
            ...spot
          });
          try {
            track("submit_community_spot", {
              neighborhood: spot.neighborhood,
              cuisine: spot.cuisine
            });
          } catch {
            // Ignore
          }
          pushToast(
            `Submitted ${spot.name} for review — it will appear on the map once approved.`
          );
        }}
      />

      <CitySwitcherModal
        open={cityModalOpen}
        onClose={() => setCityModalOpen(false)}
        cityVotes={convex?.isLive ? convex.liveCityVotes : localCityVotes}
        onVoteCity={async ({ citySlug, spotSuggestion, socialUrl }) => {
          if (convex?.isLive && convex.user) {
            await convex.onVoteNextCity({
              citySlug,
              spotSuggestion,
              socialUrl
            });
          } else {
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
            if (convex?.isLive) {
              throw new Error("Sign in to sync votes globally");
            }
          }
        }}
      />
    </div>
  );
}
