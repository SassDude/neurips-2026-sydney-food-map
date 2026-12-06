"use client";

import React, { useEffect, useMemo, useState } from "react";
import type {
  FilterState,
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
import type { ConvexRuntimeBridge } from "./ConvexBridge";
import { getSydneyOpenStatus } from "@/lib/hours";
import { computeBench } from "@/lib/bench";
import type { CalendarBusyEvent } from "@/lib/ics";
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
import { FlameIcon, HeartIcon, MapPinIcon } from "./CuisineIcon";
import {
  CitySwitcherModal,
  FreshSydneyFeed,
  type CityVoteSummary
} from "./CityAndTrends";

type TabId =
  | "timeline"
  | "map"
  | "bench"
  | "directory"
  | "lists"
  | "curators"
  | "meetups"
  | "snapshots"
  | "match"
  | "deals";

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
  const [venues, setVenues] = useState<Venue[]>(initialVenues);
  const [localMeetups, setLocalMeetups] = useState<MeetupItem[]>([]);
  const [localSnapshots, setLocalSnapshots] = useState<SnapshotItem[]>([]);
  const [localMatches, setLocalMatches] =
    useState<TableMatchProfile[]>(initialMatches);
  const [localTried, setLocalTried] = useState<Record<string, TriedEntry>>({});
  const [localLists, setLocalLists] = useState<UserListItem[]>([]);
  const [localUpvotedIds, setLocalUpvotedIds] = useState<Set<string>>(
    new Set()
  );
  const [calendarEvents, setCalendarEvents] = useState<CalendarBusyEvent[]>([]);
  const [referralOverrides, setReferralOverrides] = useState<{
    ft: string;
    ec: string;
  }>({ ft: "", ec: "" });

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
    const base = convex?.isLive
      ? [...convex.liveLists, ...SEED_PUBLIC_LISTS]
      : [...localLists, ...SEED_PUBLIC_LISTS];
    return base.map((l) => {
      if (convex?.isLive && !l.id.startsWith("seed-")) return l;
      const voted = localUpvotedIds.has(l.id);
      return {
        ...l,
        upvotes: l.upvotes + (voted ? 1 : 0),
        upvotedByMe: voted
      };
    });
  }, [convex, localLists, localUpvotedIds]);

  // Hydrate URL deep-links (?creator=, ?cuisine=, ?tab=, ?city=, PWA ?share_url=) and localStorage
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const sharedCreator = params.get("creator");
      if (sharedCreator) {
        setFilters((f) => ({ ...f, creator: sharedCreator }));
        setTab("directory");
      }
      const sharedCuisine = params.get("cuisine");
      if (sharedCuisine) {
        setFilters((f) => ({ ...f, cuisine: sharedCuisine }));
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
      const sharedTab = params.get("tab") as TabId | null;
      if (
        sharedTab &&
        [
          "timeline",
          "map",
          "bench",
          "directory",
          "lists",
          "curators",
          "meetups",
          "snapshots",
          "match",
          "deals"
        ].includes(sharedTab)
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
      const rawSaved = localStorage.getItem("wg_saved");
      if (rawSaved) setLocalSavedIds(new Set(JSON.parse(rawSaved) as string[]));
      const rawTried = localStorage.getItem("wg_tried");
      if (rawTried) setLocalTried(JSON.parse(rawTried));
      const rawLists = localStorage.getItem("wg_lists");
      if (rawLists) setLocalLists(JSON.parse(rawLists));
      const rawVotes = localStorage.getItem("wg_votes");
      if (rawVotes) setLocalUpvotedIds(new Set(JSON.parse(rawVotes)));
      const rawCal = localStorage.getItem("wg_calendar");
      if (rawCal) setCalendarEvents(JSON.parse(rawCal));
      const rawRefs = localStorage.getItem("wg_refs");
      if (rawRefs) setReferralOverrides(JSON.parse(rawRefs));
      const rawRsvp = localStorage.getItem("wg_rsvps");
      if (rawRsvp) setLocalRsvpState(JSON.parse(rawRsvp));
      const rawUser = localStorage.getItem("wg_user");
      if (rawUser) setLocalUser(JSON.parse(rawUser));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const persistSaved = (next: Set<string>) => {
    setLocalSavedIds(next);
    try {
      localStorage.setItem("wg_saved", JSON.stringify(Array.from(next)));
    } catch {
      // Ignore
    }
  };

  const toggleSave = async (venueId: string) => {
    if (convex?.isLive && convex.user) {
      await convex.onToggleSave(venueId);
      return;
    }
    const next = new Set(localSavedIds);
    if (next.has(venueId)) next.delete(venueId);
    else next.add(venueId);
    persistSaved(next);
  };

  const saveTried = async (entry: {
    venueId: string;
    rating: number;
    note: string;
    remove?: boolean;
  }) => {
    if (convex?.isLive && convex.user) {
      await convex.onUpsertTried(entry);
      return;
    }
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
    try {
      localStorage.setItem("wg_tried", JSON.stringify(next));
    } catch {
      // Ignore
    }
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
      await convex.onToggleRsvp(meetupId, status);
      return;
    }
    const next = { ...localRsvpState };
    if (next[meetupId] === status) delete next[meetupId];
    else next[meetupId] = status;
    setLocalRsvpState(next);
    try {
      localStorage.setItem("wg_rsvps", JSON.stringify(next));
    } catch {
      // Ignore
    }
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
      },
      () => {
        setUserLocation({ lat: -33.8752, lng: 151.1997 });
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
    tab,
    distanceOrigin
  ]);

  const selectedVenue = useMemo(
    () => venues.find((v) => v.id === selectedVenueId) || null,
    [venues, selectedVenueId]
  );

  const timelineBuckets = useMemo(() => {
    const dining = filteredVenues.filter(
      (v) => v.tier !== "hq" && v.tier !== "precinct"
    );
    return [
      {
        id: "morning",
        timeTag: "7:00 AM - 11:00 AM",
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
        timeTag: "11:30 AM - 3:00 PM",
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
        timeTag: "6:00 PM - 10:30 PM",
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
        timeTag: "9:00 PM - Late",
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

  const navItems: Array<{ id: TabId; label: string; count?: number }> = [
    { id: "timeline", label: "Explore", count: filteredVenues.length },
    { id: "map", label: "Map", count: filteredVenues.length },
    { id: "bench", label: "Bench" },
    { id: "lists", label: "Lists", count: allLists.length },
    { id: "match", label: "Drops" },
    { id: "meetups", label: "Meetups", count: meetups.length },
    {
      id: "deals",
      label: "Deals",
      count: venues.filter((v) => Boolean(v.deal)).length
    },
    { id: "curators", label: "Curators", count: topCreators.length },
    { id: "snapshots", label: "Snapshots", count: snapshots.length }
  ];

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
      if (filters.cuisine !== "all") {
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
    <div className="min-h-screen bg-paper text-ink pb-20 md:pb-10">
      {/* Top Bar: wheresgood.food (whosin.town style food discovery wordmark) */}
      <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/92 backdrop-blur">
        <div className="mx-auto max-w-7xl px-3.5 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => {
                setActiveListVenueIds(null);
                setFilters((f) => ({ ...f, cuisine: "all" }));
                setTab("timeline");
              }}
              className="flex items-baseline gap-2 text-left shrink-0"
            >
              <span className="font-script text-3xl font-bold leading-none text-rose-maple">
                wheresgood.food
              </span>
            </button>
            <button
              type="button"
              onClick={() => setCityModalOpen(true)}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2 sm:px-2.5 py-0.5 text-[10px] font-semibold text-muted hover:border-ink hover:text-ink transition shrink-0"
              title="Switch city or vote for the next city edition"
            >
              <span className="sm:hidden">Sydney</span>
              <span className="hidden sm:inline">Sydney · NeurIPS 2026</span>
              <span aria-hidden="true">▾</span>
            </button>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                calendarEvents.length > 0
                  ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                  : "bg-white border-line text-ink hover:border-ink"
              }`}
            >
              {calendarEvents.length > 0
                ? `Cal (${calendarEvents.length})`
                : "Sync Cal"}
            </button>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="hidden sm:inline-flex rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink transition"
            >
              + Sync Video
            </button>
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="rounded-full bg-ink px-3 sm:px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-black transition"
            >
              {user
                ? `${user.displayName} (${savedIds.size})`
                : `Sign In (${savedIds.size})`}
            </button>
          </div>
        </div>

        <nav
          aria-label="Primary sections"
          className="mx-auto max-w-7xl px-3.5 sm:px-6 pb-2.5 flex justify-start md:justify-center"
        >
          <div className="inline-flex items-center gap-1 overflow-x-auto max-w-full rounded-full border border-line bg-white p-1 shadow-pill no-scrollbar">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveListVenueIds(null);
                    setTab(item.id);
                  }}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 sm:px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink hover:bg-paper"
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.count === "number" && (
                    <span
                      className={`rounded-full px-1.5 text-[10px] ${
                        active
                          ? "bg-white/20 text-white"
                          : "bg-paper text-muted"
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
          <div className="rounded-xl border border-rose-200 bg-rose-soft/70 px-4 py-2.5 flex items-center justify-between text-xs font-semibold text-rose-950">
            <span>
              Viewing custom list ({activeListVenueIds.length} spots)
            </span>
            <button
              type="button"
              onClick={() => setActiveListVenueIds(null)}
              className="underline"
            >
              Show all spots
            </button>
          </div>
        )}

        {(tab === "timeline" || tab === "map" || tab === "directory") && (
          <CommandFilterBar
            filters={filters}
            onChange={setFilters}
            cuisines={cuisines}
            topCreators={topCreators}
            totalMatching={filteredVenues.filter((v) => v.tier !== "hq").length}
            totalVenues={venues.filter((v) => v.tier !== "hq").length}
            gpsActive={Boolean(userLocation)}
            onRequestGps={requestGps}
            compact={tab === "map"}
          />
        )}

        {tab === "timeline" && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-5 rounded-2xl border border-line bg-white p-4 sm:p-5 shadow-card flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-1 text-[11px] font-semibold text-orange-900">
                    <FlameIcon className="w-3.5 h-3.5 text-flame" />
                    wheresgood.food · Sydney Bench · Real-Time Convex Sync
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink leading-tight">
                    Find where&apos;s actually good in Sydney right now.
                  </h1>
                  <p className="text-xs leading-relaxed text-muted">
                    Multi-factor RestaurantBench scores, live Sydney opening &amp; busy hours, auto-pulled on-platform food videos, direct table bookings with .ics calendar checks, Tried passport, upvotable custom lists, and 14 First Table &amp; EatClub deals.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setTab("bench")}
                    className="rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-white hover:bg-black"
                  >
                    Open RestaurantBench
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("map")}
                    className="rounded-xl bg-rose-maple px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95"
                  >
                    Full-Screen Map
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("lists")}
                    className="rounded-xl border border-line bg-paper px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink"
                  >
                    Tried ({Object.keys(triedMap).length}) &amp; Lists
                  </button>
                  <button
                    type="button"
                    onClick={handleShareNearMe}
                    className="rounded-xl border border-emerald-300 bg-emerald-50 px-3.5 py-2.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 transition"
                  >
                    {shareNearMsg || "Share Near Me Card"}
                  </button>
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

            {filters.cuisine === "all" && !filters.search && (
              <FreshSydneyFeed
                trends={convex?.liveTrends ?? []}
                cronRuns={convex?.liveCronRuns ?? []}
                venues={venues}
                onOpenVenue={(v) => setSelectedVenueId(v.id)}
              />
            )}

            <div className="space-y-6">
              {timelineBuckets.map((bucket) => (
                <section key={bucket.id} className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
                    <div>
                      <span className="font-mono text-[11px] font-semibold text-rose-maple">
                        {bucket.timeTag}
                      </span>
                      <h2 className="text-lg font-bold text-ink">
                        {bucket.title}
                      </h2>
                    </div>
                    <p className="text-xs text-muted">{bucket.subtitle}</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                    {bucket.items.map((v) => (
                      <VenueCard
                        key={v.id}
                        venue={v}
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
            onCreateList={async ({ title, description, venueIds, isPublic }) => {
              const authorName = user?.displayName || "Sydney Diner";
              const authorHandle = user?.handle || "@diner";
              if (convex?.isLive) {
                await convex.onCreateList({
                  title,
                  description,
                  authorName,
                  authorHandle,
                  venueIds,
                  isPublic
                });
              } else {
                const next: UserListItem = {
                  id: `list-${Date.now()}`,
                  title,
                  description,
                  authorName,
                  authorHandle,
                  venueIds,
                  isPublic,
                  upvotes: 1,
                  upvotedByMe: true,
                  createdAtLabel: "Just now"
                };
                const updated = [next, ...localLists];
                setLocalLists(updated);
                try {
                  localStorage.setItem("wg_lists", JSON.stringify(updated));
                } catch {
                  // Ignore
                }
              }
            }}
            onUpvoteList={async (listId) => {
              if (convex?.isLive && convex.user && !listId.startsWith("seed-")) {
                await convex.onUpvoteList(listId);
                return;
              }
              const next = new Set(localUpvotedIds);
              if (next.has(listId)) next.delete(listId);
              else next.add(listId);
              setLocalUpvotedIds(next);
              try {
                localStorage.setItem(
                  "wg_votes",
                  JSON.stringify(Array.from(next))
                );
              } catch {
                // Ignore
              }
            }}
            onOpenVenue={(v) => setSelectedVenueId(v.id)}
            onViewListOnMap={(ids) => {
              setActiveListVenueIds(ids);
              setTab("map");
            }}
            userDisplayName={user?.displayName || "Sydney Diner"}
          />
        )}

        {tab === "directory" && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredVenues
              .filter((v) => v.tier !== "hq")
              .map((v) => (
                <VenueCard
                  key={v.id}
                  venue={v}
                  saved={savedIds.has(v.id)}
                  tried={Boolean(triedMap[v.id])}
                  onToggleSave={toggleSave}
                  onToggleTried={quickToggleTried}
                  onOpen={(item) => setSelectedVenueId(item.id)}
                  distanceLabel={getDistanceLabel(v)}
                />
              ))}
          </div>
        )}

        {tab === "curators" && (
          <CuratorsView
            venues={venues}
            onSelectCreator={(handle) => {
              setFilters((f) => ({ ...f, creator: handle }));
              setTab("directory");
            }}
          />
        )}

        {tab === "meetups" && (
          <MeetupsView
            meetups={meetups}
            venues={venues}
            rsvpState={rsvpState}
            calendarEvents={calendarEvents}
            referralOverrides={referralOverrides}
            onToggleRsvp={toggleRsvp}
            onCreateMeetup={async (item) => {
              if (convex?.isLive && convex.user) {
                await convex.onCreateMeetup(item);
              } else {
                setLocalMeetups((prev) => [item, ...prev]);
              }
              setHostTargetVenue(null);
            }}
            onOpenCalendarSync={() => setCalendarOpen(true)}
            defaultVenue={hostTargetVenue}
            userDisplayName={user?.displayName || "Community Host"}
          />
        )}

        {tab === "snapshots" && (
          <SnapshotsView
            snapshots={snapshots}
            venues={venues}
            onAddSnapshot={async (s) => {
              if (convex?.isLive && convex.user) {
                await convex.onAddSnapshot(s);
              } else {
                setLocalSnapshots((prev) => [s, ...prev]);
              }
            }}
            onOpenVenue={(vid) => setSelectedVenueId(vid)}
            userDisplayName={user?.displayName || "Sydney Diner"}
          />
        )}

        {tab === "match" && (
          <TableMatchView
            matches={matches}
            cuisines={cuisines}
            onJoinMatch={async (m) => {
              if (convex?.isLive) {
                await convex.onJoinTableDrop(m);
              } else {
                setLocalMatches((prev) => [m, ...prev]);
              }
            }}
            userDisplayName={user?.displayName || "NeurIPS Diner"}
          />
        )}

        {tab === "deals" && (
          <DealsView
            venues={venues}
            referralOverrides={referralOverrides}
            onSaveReferrals={(next) => {
              setReferralOverrides(next);
              try {
                localStorage.setItem("wg_refs", JSON.stringify(next));
              } catch {
                // Ignore
              }
            }}
            onOpenVenue={(v) => setSelectedVenueId(v.id)}
            onHostAtVenue={(v) => {
              setHostTargetVenue(v);
              setTab("meetups");
            }}
            onSubmitClaim={convex?.onSubmitClaim}
          />
        )}
      </main>

      {/* MOBILE FIXED BOTTOM TAB BAR */}
      <nav
        aria-label="Mobile quick navigation"
        className="md:hidden fixed bottom-0 inset-x-0 z-40 border-t border-line bg-white/95 backdrop-blur px-2 pt-1.5 pb-[max(0.5rem,env(safe-area-inset-bottom))] grid grid-cols-5 gap-1 shadow-lg"
      >
        <button
          type="button"
          onClick={() => {
            setFilters((f) => ({ ...f, savedOnly: false }));
            setTab("timeline");
          }}
          className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-semibold ${
            tab === "timeline" ? "text-rose-maple" : "text-muted"
          }`}
        >
          <FlameIcon className="w-5 h-5" />
          <span>Explore</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("map")}
          className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-semibold ${
            tab === "map" ? "text-rose-maple" : "text-muted"
          }`}
        >
          <MapPinIcon className="w-5 h-5" />
          <span>Map</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("bench")}
          className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-semibold ${
            tab === "bench" ? "text-rose-maple" : "text-muted"
          }`}
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={1.9}
            className="w-5 h-5"
            aria-hidden="true"
          >
            <path d="M4 19h16M7 15V9M12 15V5M17 15v-4" strokeLinecap="round" />
          </svg>
          <span>Bench</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("lists")}
          className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-semibold ${
            tab === "lists" ? "text-rose-maple" : "text-muted"
          }`}
        >
          <HeartIcon filled={tab === "lists"} className="w-5 h-5" />
          <span>Lists</span>
        </button>

        <button
          type="button"
          onClick={() => setTab("match")}
          className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-semibold ${
            tab === "match" ? "text-rose-maple" : "text-muted"
          }`}
        >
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
          <span>Drops</span>
        </button>
      </nav>

      <VenueSheet
        venue={selectedVenue}
        saved={selectedVenue ? savedIds.has(selectedVenue.id) : false}
        triedEntry={selectedVenue ? triedMap[selectedVenue.id] : undefined}
        calendarEvents={calendarEvents}
        referralOverrides={referralOverrides}
        onClose={() => setSelectedVenueId(null)}
        onToggleSave={toggleSave}
        onSaveTried={saveTried}
        onOpenCalendarSync={() => setCalendarOpen(true)}
        onFilterByCreator={(handle) => {
          setFilters((f) => ({ ...f, creator: handle }));
          setTab("directory");
        }}
        onAttachMedia={attachMediaToVenue}
        onHostMeetupAtVenue={(v) => {
          setSelectedVenueId(null);
          setHostTargetVenue(v);
          setTab("meetups");
        }}
      />

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        user={user}
        onPasswordAuth={convex?.onPasswordAuth}
        onLocalSignIn={(profile) => {
          setLocalUser(profile);
          try {
            localStorage.setItem("wg_user", JSON.stringify(profile));
          } catch {
            // Ignore
          }
        }}
        onSignOut={async () => {
          if (convex?.isLive) {
            await convex.onSignOut();
          }
          setLocalUser(null);
          try {
            localStorage.removeItem("wg_user");
          } catch {
            // Ignore
          }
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
        }}
      />

      <CalendarSyncModal
        open={calendarOpen}
        onClose={() => setCalendarOpen(false)}
        events={calendarEvents}
        onSetEvents={(next) => {
          setCalendarEvents(next);
          try {
            localStorage.setItem("wg_calendar", JSON.stringify(next));
          } catch {
            // Ignore
          }
        }}
      />

      <CitySwitcherModal
        open={cityModalOpen}
        onClose={() => setCityModalOpen(false)}
        cityVotes={convex?.isLive ? convex.liveCityVotes : localCityVotes}
        onVoteCity={async ({ citySlug, spotSuggestion, socialUrl }) => {
          let voterId = "guest";
          try {
            const existing = localStorage.getItem("wg_voter_id");
            if (existing) {
              voterId = existing;
            } else {
              voterId = `v-${Math.random().toString(36).slice(2, 10)}`;
              localStorage.setItem("wg_voter_id", voterId);
            }
          } catch {
            // Ignore
          }
          if (convex?.isLive) {
            await convex.onVoteNextCity({
              citySlug,
              clientVoterId: voterId,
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
          }
        }}
      />
    </div>
  );
}
