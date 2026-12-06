"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { track } from "@vercel/analytics";
import type {
  FilterState,
  ListAttachedVideo,
  ListCustomPlace,
  ListExportFormat,
  ListExportLogEntry,
  ListExportStat,
  MeetupItem,
  SnapshotItem,
  TableMatchProfile,
  TriedEntry,
  UserListItem,
  UserProfile,
  Venue,
  VenueInstagramReel,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "@/lib/types";
import { isSafeHttpUrl } from "@/lib/url-safety";
import type { ConvexRuntimeBridge } from "./ConvexBridge";
import {
  buildDirectDirectionsUrl,
  buildExactGoogleMapsUrl,
  buildNativeInstagramUrl,
  buildTikTokDirectTagUrl
} from "@/lib/referrals";
import { getSydneyOpenStatus } from "@/lib/hours";
import { computeBench } from "@/lib/bench";
import { SEED_PUBLIC_LISTS } from "@/lib/seed-lists";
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
type ExploreViewId = "time" | "az";
type RouletteMood = "open_close" | "coffee" | "lunch" | "dinner" | "deal";

const WG_STORAGE_KEYS = [
  "wg_saved",
  "wg_tried",
  "wg_lists",
  "wg_votes",
  "wg_list_exports",
  "wg_export_history",
  "wg_calendar",
  "wg_refs",
  "wg_rsvps",
  "wg_user",
  "wg_verifications_v1",
  "wg_ux_pulse_v1",
  "wg_storage_owner"
] as const;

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

function customPlaceToVenue(
  place: ListCustomPlace,
  index: number,
  authorName: string
): Venue {
  const hasCoords =
    typeof place.lat === "number" &&
    typeof place.lng === "number" &&
    Number.isFinite(place.lat) &&
    Number.isFinite(place.lng);
  const lat = hasCoords ? place.lat! : -33.8752;
  const lng = hasCoords ? place.lng! : 151.1997;
  const distKm = hasCoords
    ? Number(haversineKm(-33.8752, 151.1997, lat, lng).toFixed(2))
    : 0;
  const walkMin = hasCoords ? Math.max(3, Math.round((distKm / 4.8) * 60)) : 0;
  const safeSourceUrl = isSafeHttpUrl(place.sourceUrl)
    ? place.sourceUrl
    : undefined;
  const mapsQuery = `${place.name} ${place.address || place.neighborhood || "Sydney"}`;
  const googleMapsUrl = hasCoords
    ? buildExactGoogleMapsUrl(lat, lng, place.name)
    : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`;

  return {
    id: place.id,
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
    neighborhood: place.neighborhood || "Sydney",
    address:
      place.address ||
      (place.neighborhood ? `${place.neighborhood}, Sydney NSW` : "Sydney NSW"),
    lat,
    lng,
    dist_km: distKm,
    walk_min: walkMin,
    transit_label: hasCoords
      ? `${walkMin}m walk from ICC`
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
      google_maps_exact: googleMapsUrl,
      directions_from_here: buildDirectDirectionsUrl(lat, lng),
      directions_from_icc: buildDirectDirectionsUrl(lat, lng, -33.8752, 151.1997),
      apple_maps: `https://maps.apple.com/?ll=${lat.toFixed(6)},${lng.toFixed(6)}&q=${encodeURIComponent(place.name)}`,
      tiktok_search: buildTikTokDirectTagUrl(place.name),
      instagram_direct: buildNativeInstagramUrl(place.name),
      google_reviews: googleMapsUrl
    }
  };
}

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
  const [localLists, setLocalLists] = useState<UserListItem[]>([]);
  const [localUpvotedIds, setLocalUpvotedIds] = useState<Set<string>>(
    new Set()
  );
  const [localListExportStats, setLocalListExportStats] = useState<
    Record<string, ListExportStat>
  >({});
  const [localExportHistory, setLocalExportHistory] = useState<
    ListExportLogEntry[]
  >([]);
  const sessionExportKeyRef = useRef<string | null>(null);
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
  const [selectedCustomVenue, setSelectedCustomVenue] = useState<Venue | null>(
    null
  );
  const [hostTargetVenue, setHostTargetVenue] = useState<Venue | null>(null);
  const [activeListVenueIds, setActiveListVenueIds] = useState<string[] | null>(
    null
  );
  const [activeListCustomPlaces, setActiveListCustomPlaces] = useState<
    ListCustomPlace[]
  >([]);
  const [activeListAuthorName, setActiveListAuthorName] =
    useState<string>("Sydney Diner");
  const [sharedListId, setSharedListId] = useState<string | null>(null);
  const [autoWatchSharedList, setAutoWatchSharedList] = useState(false);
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
    const base: UserListItem[] = convex?.isLive
      ? [...convex.liveLists, ...SEED_PUBLIC_LISTS]
      : [...localLists, ...SEED_PUBLIC_LISTS];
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

      if (convex?.isLive && !l.id.startsWith("seed-")) {
        return {
          ...l,
          ...exportFields
        };
      }
      const voted = localUpvotedIds.has(l.id);
      return {
        ...l,
        ...exportFields,
        ...(!l.id.startsWith("seed-") ? { isOwner: true } : {}),
        upvotes: l.upvotes + (voted ? 1 : 0),
        upvotedByMe: voted
      };
    });
  }, [convex, localLists, localUpvotedIds, localListExportStats]);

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
      const sharedList = params.get("list");
      if (sharedList) {
        setSharedListId(sharedList);
        setTab("lists");
        if (params.get("watch") === "1") {
          setAutoWatchSharedList(true);
        }
      }
      const rawSaved = safeReadStorageJson<string[]>("wg_saved");
      if (Array.isArray(rawSaved)) setLocalSavedIds(new Set(rawSaved));
      const rawTried = safeReadStorageJson<Record<string, TriedEntry>>("wg_tried");
      if (rawTried && typeof rawTried === "object") setLocalTried(rawTried);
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
    setLocalLists([]);
    setLocalUpvotedIds(new Set());
    setLocalListExportStats({});
    setLocalExportHistory([]);
    setCalendarEvents([]);
    setReferralOverrides({ ft: "", ec: "" });
    setLocalRsvpState({});
    setVerifications({});
    setUxPulse({ rating: 0, note: "" });
    setUxPulseSavedLabel("");
    setActiveListVenueIds(null);
    setActiveListCustomPlaces([]);
    setSharedListId(null);
    setAutoWatchSharedList(false);
    setUserLocation(null);
    setSelectedVenueId(null);
    setSelectedCustomVenue(null);
    setHostTargetVenue(null);
    setLocalMeetups([]);
    setLocalSnapshots([]);
    setLocalMatches(initialMatches);
    setLocalCityVotes({ counts: {}, nominations: {} });
    setToasts([]);
    setSessionResetKey((k) => k + 1);
  }, [initialMatches]);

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

      const now = Date.now();
      const label = new Date(now).toLocaleDateString("en-AU", {
        month: "short",
        day: "numeric"
      });
      const timeLabel = `${new Date(now).toLocaleTimeString("en-AU", {
        hour: "2-digit",
        minute: "2-digit"
      })} · ${label}`;

      setLocalListExportStats((prev) => {
        const currentCount = Math.max(
          list.exportCount ?? 0,
          prev[list.id]?.exportCount ?? 0
        );
        const next: Record<string, ListExportStat> = {
          ...prev,
          [list.id]: {
            exportCount: currentCount + 1,
            lastExportedAt: now,
            lastExportedLabel: label
          }
        };
        persistUserStorage("wg_list_exports", next);
        return next;
      });

      setLocalExportHistory((prev) => {
        const entry: ListExportLogEntry = {
          id: `exp-${now}-${Math.random().toString(36).slice(2, 7)}`,
          listId: list.id,
          listTitle: list.title,
          format,
          spotCount,
          exportedAt: now,
          exportedAtLabel: timeLabel
        };
        const next = [entry, ...prev].slice(0, 50);
        persistUserStorage("wg_export_history", next);
        return next;
      });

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
    [convex, persistUserStorage, pushToast]
  );

  const handleShareList = useCallback(
    async (list: UserListItem) => {
      if (typeof window === "undefined") return;
      const shareUrl = `${window.location.origin}/?list=${encodeURIComponent(list.id)}`;
      const spotCount =
        list.venueIds.length + (list.customPlaces?.length ?? 0);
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
            text: `${list.title} — ${spotCount} curated Sydney dining spots`,
            url: shareUrl
          });
          pushToast("Shared list link");
          return;
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === "AbortError") {
          return;
        }
      }
      try {
        await navigator.clipboard.writeText(shareUrl);
        pushToast("Copied shareable list link");
      } catch {
        pushToast(`Share link: ${shareUrl}`);
      }
    },
    [pushToast]
  );

  const toggleSave = async (venueId: string) => {
    const venueName = venues.find((v) => v.id === venueId)?.name || "venue";
    const wasSaved = savedIds.has(venueId);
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
    remove?: boolean;
  }) => {
    const venueName =
      venues.find((v) => v.id === entry.venueId)?.name || "venue";
    if (convex?.isLive && convex.user) {
      await convex.onUpsertTried(entry);
      pushToast(
        entry.remove ? `Removed ${venueName}` : `Marked ${venueName} tried`
      );
      return;
    }
    const epoch = sessionEpochRef.current;
    const prev = localTried[entry.venueId];
    const next = { ...localTried };
    if (entry.remove) {
      delete next[entry.venueId];
    } else {
      next[entry.venueId] = {
        venueId: entry.venueId,
        rating: entry.rating,
        note: entry.note,
        triedAtLabel: new Date().toLocaleDateString("en-AU", {
          month: "short",
          day: "numeric"
        })
      };
    }
    setLocalTried(next);
    persistUserStorage("wg_tried", next);
    pushToast(
      entry.remove ? `Unmarked ${venueName}` : `Marked ${venueName} tried`,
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
    if (triedMap[venueId]) {
      saveTried({ venueId, rating: 5, note: "", remove: true });
    } else {
      saveTried({ venueId, rating: 5, note: "" });
    }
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

  const attachMediaToVenue = useCallback(
    (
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
    },
    []
  );

  const handleAttachVenueYoutube = useCallback(
    (venueId: string, videos: VenueYouTubeVideo[]) => {
      attachMediaToVenue(venueId, { youtube: videos });
    },
    [attachMediaToVenue]
  );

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
      .map((p, idx) => customPlaceToVenue(p, idx, activeListAuthorName));
  }, [
    activeListVenueIds,
    activeListCustomPlaces,
    activeListAuthorName,
    venues
  ]);

  const filteredVenues = useMemo(() => {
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
        computeBench(v).tier !== filters.benchTier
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
    activeListCustomVenues,
    tab,
    distanceOrigin
  ]);

  const selectedVenue = useMemo(
    () => venues.find((v) => v.id === selectedVenueId) || null,
    [venues, selectedVenueId]
  );

  const nonHqVenues = useMemo(
    () => venues.filter((v) => v.tier !== "hq" && v.tier !== "precinct"),
    [venues]
  );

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
      const top = candidates
        .sort((a, b) => computeBench(b).score - computeBench(a).score)
        .slice(0, 12);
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
        }
      }, 70);
    },
    [nonHqVenues, rouletteMood]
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
        sub: `${v.cuisine} · ${v.neighborhood} · Bench ${computeBench(v).score}`,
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
  }, [cmdQuery, venues, spinRoulette]);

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
                setActiveListCustomPlaces([]);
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
                    setActiveListCustomPlaces([]);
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
        {activeListVenueIds && (
          <div className="rounded-xl border border-accent/25 bg-accent-soft px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-accent-ink">
            <span>
              Viewing custom list (
              {activeListVenueIds.length + activeListCustomPlaces.length} spots
              {activeListCustomPlaces.length > activeListCustomVenues.length
                ? ` · ${activeListCustomPlaces.length - activeListCustomVenues.length} without map pins`
                : ""}
              )
            </span>
            <button
              type="button"
              onClick={() => {
                setActiveListVenueIds(null);
                setActiveListCustomPlaces([]);
              }}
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
                    const rBench = computeBench(roulettePick);
                    const rOpen = getSydneyOpenStatus(roulettePick);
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

            {/* Explore Segmented Switcher: By Time of Day | A-Z Index */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="tablist"
                aria-label="Explore view mode"
                className="inline-flex rounded-full border border-line bg-surface p-1"
              >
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
                {exploreView === "az"
                  ? `${azGroups.total} spots indexed A–Z`
                  : hasNarrowFilter
                    ? `Showing all ${filteredVenues.filter((v) => v.tier !== "hq").length} matching spots`
                    : "Curated by Sydney dining window"}
              </span>
            </div>

            {exploreView === "az" ? (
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
                      onToggleSave={toggleSave}
                      onToggleTried={quickToggleTried}
                      onOpen={(item) => setSelectedVenueId(item.id)}
                      distanceLabel={getDistanceLabel(v)}
                    />
                  ))}
              </div>
            ) : (
              <div className="space-y-6">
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
            userLocation={userLocation}
            maxDistanceKm={filters.maxDistanceKm}
            fullHeight
          />
        )}

        {tab === "bench" && (
          <BenchView
            venues={venues}
            triedMap={triedMap}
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
            exportHistory={localExportHistory}
            sharedListId={sharedListId}
            autoWatchSharedList={autoWatchSharedList}
            onDismissSharedList={() => {
              setSharedListId(null);
              setAutoWatchSharedList(false);
            }}
            onCreateList={async ({
              title,
              description,
              venueIds,
              customPlaces,
              attachedVideos,
              isPublic
            }) => {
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
                    ...(customPlaces.length > 0 ? { customPlaces } : {}),
                    ...(attachedVideos.length > 0 ? { attachedVideos } : {}),
                    isPublic
                  });
                } catch (err) {
                  pushToast(
                    err instanceof Error ? err.message : "Could not publish list"
                  );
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
                  ...(customPlaces.length > 0 ? { customPlaces } : {}),
                  ...(attachedVideos.length > 0 ? { attachedVideos } : {}),
                  isPublic,
                  isOwner: true,
                  upvotes: 1,
                  upvotedByMe: true,
                  createdAt: Date.now(),
                  createdAtLabel: "Just now"
                };
                const updated = [next, ...localLists];
                setLocalLists(updated);
                persistUserStorage("wg_lists", updated);
              }
              pushToast(`Published "${title}"`);
              return true;
            }}
            onUpdateList={async (
              listId,
              {
                title,
                description,
                venueIds,
                customPlaces,
                attachedVideos,
                isPublic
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
                    title,
                    description,
                    venueIds,
                    ...(customPlaces.length > 0 ? { customPlaces } : {}),
                    ...(attachedVideos.length > 0 ? { attachedVideos } : {}),
                    isPublic
                  });
                } catch (err) {
                  pushToast(
                    err instanceof Error ? err.message : "Could not update list"
                  );
                  return false;
                }
              } else {
                const updated = localLists.map((item) =>
                  item.id === listId
                    ? {
                        ...item,
                        title,
                        description,
                        venueIds,
                        customPlaces:
                          customPlaces.length > 0 ? customPlaces : undefined,
                        attachedVideos:
                          attachedVideos.length > 0 ? attachedVideos : undefined,
                        isPublic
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
            onTrackListExport={handleTrackListExport}
            onShareList={handleShareList}
            onAttachVenueYoutube={handleAttachVenueYoutube}
            onOpenVenue={(v) => {
              setSelectedCustomVenue(null);
              setSelectedVenueId(v.id);
            }}
            onOpenCustomPlace={(place, author) => {
              setSelectedVenueId(null);
              setSelectedCustomVenue(customPlaceToVenue(place, 0, author));
            }}
            onViewListOnMap={(ids, custom) => {
              const listCustom = custom ?? [];
              setActiveListVenueIds(ids);
              setActiveListCustomPlaces(listCustom);
              setActiveListAuthorName(user?.displayName || "Sydney Diner");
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
                defaultVenue={hostTargetVenue}
                userDisplayName={user?.displayName || "Community Host"}
              />
            )}

            {socialSub === "match" && (
              <TableMatchView
                matches={matches}
                cuisines={cuisines}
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
        venue={selectedVenue || selectedCustomVenue}
        saved={
          (selectedVenue || selectedCustomVenue)
            ? savedIds.has((selectedVenue || selectedCustomVenue)!.id)
            : false
        }
        triedEntry={
          (selectedVenue || selectedCustomVenue)
            ? triedMap[(selectedVenue || selectedCustomVenue)!.id]
            : undefined
        }
        verification={
          (selectedVenue || selectedCustomVenue)
            ? verifications[(selectedVenue || selectedCustomVenue)!.id]
            : undefined
        }
        calendarEvents={calendarEvents}
        referralOverrides={referralOverrides}
        onClose={() => {
          setSelectedVenueId(null);
          setSelectedCustomVenue(null);
        }}
        onToggleSave={toggleSave}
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
          setSelectedCustomVenue(null);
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
