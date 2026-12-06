"use client";

import React, { useEffect, useMemo, useState } from "react";
import type {
  FilterState,
  MeetupItem,
  SnapshotItem,
  TableMatchProfile,
  UserProfile,
  Venue,
  VenueInstagramReel,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "@/lib/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
import { getSydneyOpenStatus } from "@/lib/hours";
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
import { AuthModal, SocialImportModal } from "./Modals";
import { FlameIcon, HeartIcon, MapPinIcon } from "./CuisineIcon";

type TabId =
  | "timeline"
  | "map"
  | "directory"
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

export function SydneyTableApp({
  initialVenues,
  initialMeetups,
  initialSnapshots,
  initialMatches,
  lastSyncedLabel
}: {
  initialVenues: Venue[];
  initialMeetups: MeetupItem[];
  initialSnapshots: SnapshotItem[];
  initialMatches: TableMatchProfile[];
  lastSyncedLabel: string;
}) {
  const [tab, setTab] = useState<TabId>("timeline");
  const [venues, setVenues] = useState<Venue[]>(initialVenues);
  const [meetups, setMeetups] = useState<MeetupItem[]>(initialMeetups);
  const [snapshots, setSnapshots] = useState<SnapshotItem[]>(initialSnapshots);
  const [matches, setMatches] = useState<TableMatchProfile[]>(initialMatches);
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [hostTargetVenue, setHostTargetVenue] = useState<Venue | null>(null);

  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const [rsvpState, setRsvpState] = useState<
    Record<string, "going" | "interested">
  >({});
  const [user, setUser] = useState<UserProfile | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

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
    maxDistanceKm: null,
    minRating: 0,
    minSentiment: 0,
    minRecs: 0,
    hot30dOnly: false,
    dealsOnly: false,
    openOnly: true,
    openNowOnly: false,
    savedOnly: false
  });

  // Hydrate URL ?creator=@handle deep-links, saved places, RSVPs, and local/Supabase session
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const sharedCreator = params.get("creator");
      if (sharedCreator) {
        setFilters((f) => ({ ...f, creator: sharedCreator }));
        setTab("directory");
      }
      const rawSaved = localStorage.getItem("sydney_table_saved");
      if (rawSaved) setSavedIds(new Set(JSON.parse(rawSaved) as string[]));
      const rawRsvp = localStorage.getItem("sydney_table_rsvps");
      if (rawRsvp) setRsvpState(JSON.parse(rawRsvp));
      const rawUser = localStorage.getItem("sydney_table_user");
      if (rawUser) setUser(JSON.parse(rawUser));
    } catch {
      // Ignore storage errors
    }

    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      supabase.auth.getUser().then(({ data }) => {
        if (data.user) {
          setUser({
            id: data.user.id,
            email: data.user.email || "",
            displayName:
              (data.user.user_metadata?.full_name as string) ||
              data.user.email?.split("@")[0] ||
              "Member",
            handle: `@${(
              (data.user.user_metadata?.user_name as string) ||
              data.user.email?.split("@")[0] ||
              "member"
            ).replace(/[^a-z0-9]/gi, "")}`
          });
        }
      });
      fetch("/api/saved")
        .then((r) => r.json())
        .then((d: { mode?: string; items?: Array<{ venue_id: string }> }) => {
          if (d.mode === "supabase" && Array.isArray(d.items)) {
            setSavedIds(new Set(d.items.map((x) => x.venue_id)));
          }
        })
        .catch(() => {});
    }
  }, []);

  const persistSaved = (next: Set<string>) => {
    setSavedIds(next);
    try {
      localStorage.setItem(
        "sydney_table_saved",
        JSON.stringify(Array.from(next))
      );
    } catch {
      // Ignore
    }
  };

  const toggleSave = async (venueId: string) => {
    const next = new Set(savedIds);
    const removing = next.has(venueId);
    if (removing) next.delete(venueId);
    else next.add(venueId);
    persistSaved(next);

    try {
      if (removing) {
        await fetch(`/api/saved?venueId=${encodeURIComponent(venueId)}`, {
          method: "DELETE"
        });
      } else {
        await fetch("/api/saved", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ venueId })
        });
      }
    } catch {
      // Optimistic local state already persisted
    }
  };

  const toggleRsvp = async (
    meetupId: string,
    status: "going" | "interested"
  ) => {
    const next = { ...rsvpState };
    const finalStatus = next[meetupId] === status ? "cancelled" : status;
    if (finalStatus === "cancelled") delete next[meetupId];
    else next[meetupId] = finalStatus;
    setRsvpState(next);
    try {
      localStorage.setItem("sydney_table_rsvps", JSON.stringify(next));
      await fetch("/api/rsvp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ meetupId, status: finalStatus })
      });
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
  }, [venues, filters, savedIds, tab, distanceOrigin]);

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
        subtitle: "Roasters and flaky croissants before the morning keynotes",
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
    { id: "timeline", label: "Timeline", count: filteredVenues.length },
    { id: "map", label: "Full Map", count: filteredVenues.length },
    { id: "directory", label: "Directory" },
    { id: "curators", label: "Curators", count: topCreators.length },
    { id: "meetups", label: "Meetups", count: meetups.length },
    { id: "snapshots", label: "Snapshots", count: snapshots.length },
    { id: "match", label: "Table Drops" },
    {
      id: "deals",
      label: "Deals",
      count: venues.filter((v) => Boolean(v.deal)).length
    }
  ];

  const getDistanceLabel = (v: Venue) => {
    const km = haversineKm(distanceOrigin.lat, distanceOrigin.lng, v.lat, v.lng);
    return km < 1 ? `${Math.round(km * 1000)}m` : `${km.toFixed(1)} km`;
  };

  return (
    <div className="min-h-screen bg-paper text-ink pb-20 md:pb-10">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/92 backdrop-blur">
        <div className="mx-auto max-w-7xl px-3.5 sm:px-6 py-2.5 sm:py-3 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setTab("timeline")}
            className="flex items-baseline gap-2 text-left"
          >
            <span className="font-script text-3xl font-bold leading-none text-rose-maple">
              sydney table
            </span>
            <span className="hidden sm:inline-block rounded-full border border-line bg-white px-2.5 py-0.5 text-[10px] font-semibold text-muted">
              NeurIPS 2026 · Open-Checked {lastSyncedLabel}
            </span>
          </button>

          <div className="flex items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="rounded-full border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink transition"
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

        {/* Floating Pill Nav (always accessible; extra compact scroll on mobile, full centered pill on desktop) */}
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
                  onClick={() => setTab(item.id)}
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

      {/* Main Content */}
      <main className="mx-auto max-w-7xl px-3.5 sm:px-6 py-4 sm:py-5 space-y-4 sm:space-y-5">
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
                    Live Sydney Food Atlas · Open Hours &amp; Auto Video Reviews
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink leading-tight">
                    Where Sydney locals &amp; NeurIPS diners actually eat.
                  </h1>
                  <p className="text-xs leading-relaxed text-muted">
                    Clean clustered vector street map, live Sydney opening &amp; busy hours, auto-pulled on-platform food reviews, verified Google ratings, 15 real NeurIPS Luma side-events, and Timeleft-style conference Table Drops.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setTab("map")}
                    className="rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-white hover:bg-black"
                  >
                    Full-Screen Map
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("match")}
                    className="rounded-xl bg-rose-maple px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95"
                  >
                    Join Table Drops
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("meetups")}
                    className="rounded-xl border border-line bg-paper px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-ink"
                  >
                    15 Real Side-Events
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
                        onToggleSave={toggleSave}
                        onOpen={(item) => setSelectedVenueId(item.id)}
                        distanceLabel={getDistanceLabel(v)}
                      />
                    ))}
                  </div>
                </section>
              ))}
              {timelineBuckets.length === 0 && (
                <div className="rounded-2xl border border-dashed border-line bg-white p-10 text-center text-sm text-muted">
                  No Sydney spots match your active filters. Try turning off Open Now or widening your rating/distance filter.
                </div>
              )}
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

        {tab === "directory" && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredVenues
              .filter((v) => v.tier !== "hq")
              .map((v) => (
                <VenueCard
                  key={v.id}
                  venue={v}
                  saved={savedIds.has(v.id)}
                  onToggleSave={toggleSave}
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
            onToggleRsvp={toggleRsvp}
            onCreateMeetup={(item) => {
              setMeetups((prev) => [item, ...prev]);
              setHostTargetVenue(null);
            }}
            defaultVenue={hostTargetVenue}
            userDisplayName={user?.displayName || "Community Host"}
          />
        )}

        {tab === "snapshots" && (
          <SnapshotsView
            snapshots={snapshots}
            venues={venues}
            onAddSnapshot={(s) => setSnapshots((prev) => [s, ...prev])}
            onOpenVenue={(vid) => setSelectedVenueId(vid)}
            userDisplayName={user?.displayName || "Sydney Diner"}
          />
        )}

        {tab === "match" && (
          <TableMatchView
            matches={matches}
            cuisines={cuisines}
            onJoinMatch={(m) => setMatches((prev) => [m, ...prev])}
            userDisplayName={user?.displayName || "NeurIPS Diner"}
          />
        )}

        {tab === "deals" && (
          <DealsView
            venues={venues}
            onOpenVenue={(v) => setSelectedVenueId(v.id)}
            onHostAtVenue={(v) => {
              setHostTargetVenue(v);
              setTab("meetups");
            }}
          />
        )}
      </main>

      {/* MOBILE FIXED BOTTOM TAB BAR (1-handed native thumb navigation) */}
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
            tab === "timeline" && !filters.savedOnly
              ? "text-rose-maple"
              : "text-muted"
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

        <button
          type="button"
          onClick={() => setTab("meetups")}
          className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-semibold ${
            tab === "meetups" ? "text-rose-maple" : "text-muted"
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
            <rect x="3.5" y="5" width="17" height="15.5" rx="2.5" />
            <path d="M8 3v4M16 3v4M3.5 10h17" />
          </svg>
          <span>Meetups</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setFilters((f) => ({ ...f, savedOnly: true }));
            setTab("directory");
          }}
          className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-semibold ${
            filters.savedOnly ? "text-rose-maple" : "text-muted"
          }`}
        >
          <HeartIcon filled={filters.savedOnly} className="w-5 h-5" />
          <span>Saved ({savedIds.size})</span>
        </button>
      </nav>

      <VenueSheet
        venue={selectedVenue}
        saved={selectedVenue ? savedIds.has(selectedVenue.id) : false}
        onClose={() => setSelectedVenueId(null)}
        onToggleSave={toggleSave}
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
        onLocalSignIn={(profile) => {
          setUser(profile);
          try {
            localStorage.setItem("sydney_table_user", JSON.stringify(profile));
          } catch {
            // Ignore
          }
        }}
        onSignOut={async () => {
          const supabase = getSupabaseBrowserClient();
          if (supabase) await supabase.auth.signOut();
          setUser(null);
          try {
            localStorage.removeItem("sydney_table_user");
          } catch {
            // Ignore
          }
        }}
      />

      <SocialImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onMatchedVenueSave={(venueId, embed) => {
          const next = new Set(savedIds);
          next.add(venueId);
          persistSaved(next);
          if (embed) attachMediaToVenue(venueId, embed);
        }}
      />
    </div>
  );
}
