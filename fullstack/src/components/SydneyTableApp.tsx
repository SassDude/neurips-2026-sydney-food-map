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
  VenueTikTokVideo
} from "@/lib/types";
import { getSupabaseBrowserClient } from "@/lib/supabase/client";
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
import { FlameIcon } from "./CuisineIcon";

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
    maxDistanceKm: null,
    minRating: 0,
    minSentiment: 0,
    minRecs: 0,
    hot30dOnly: false,
    dealsOnly: false,
    openOnly: true,
    savedOnly: false
  });

  // Hydrate saved places, RSVPs, and local/Supabase session
  useEffect(() => {
    try {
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
        // Fallback to ICC Sydney if user declines GPS
        setUserLocation({ lat: -33.8752, lng: 151.1997 });
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  };

  const attachMediaToVenue = (
    venueId: string,
    payload: { tiktok?: VenueTikTokVideo; reel?: VenueInstagramReel }
  ) => {
    setVenues((prev) =>
      prev.map((v) => {
        if (v.id !== venueId) return v;
        return {
          ...v,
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
      if (filters.cuisine !== "All" && v.cuisine !== filters.cuisine) {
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
      if (filters.minRating > 0 && (v.google_rating || 0) < filters.minRating) {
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

  // Luma-style chronological buckets for the Timeline view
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
        title: "Quick Lunch Walk (<15 min from ICC)",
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
    { id: "match", label: "Table Match" },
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
    <div className="min-h-screen bg-paper text-ink">
      {/* Top Bar (Maple Script Brand + Checkmate Minimal Meta + Auth & Sync) */}
      <header className="sticky top-0 z-30 border-b border-line/80 bg-paper/90 backdrop-blur">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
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
          </div>

          {/* Right Action Pills */}
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-semibold text-ink hover:border-ink transition"
            >
              + Sync TikTok / IG
            </button>
            <button
              type="button"
              onClick={() => setAuthOpen(true)}
              className="rounded-full bg-ink px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-black transition"
            >
              {user ? `${user.displayName} (${savedIds.size})` : `Sign In · Saved (${savedIds.size})`}
            </button>
          </div>
        </div>

        {/* Centered Floating Pill Navigation (whosin.town x Luma) */}
        <nav
          aria-label="Primary sections"
          className="mx-auto max-w-7xl px-4 sm:px-6 pb-3 flex justify-center"
        >
          <div className="inline-flex items-center gap-1 overflow-x-auto max-w-full rounded-full border border-line bg-white p-1 shadow-pill no-scrollbar">
            {navItems.map((item) => {
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                    active
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink hover:bg-paper"
                  }`}
                >
                  <span>{item.label}</span>
                  {typeof item.count === "number" && (
                    <span
                      className={`rounded-full px-1.5 py-0.2 text-[10px] ${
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

      {/* Main Content Container */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 py-5 space-y-5">
        {/* Shared Centered Filter Bar for Timeline, Full Map, and Directory */}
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

        {/* TAB 1: LUMA TIMELINE + LIVE VECTOR MAP PREVIEW */}
        {tab === "timeline" && (
          <div className="space-y-6">
            {/* Compact Hero + Embedded Vector Map Preview */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              <div className="lg:col-span-5 rounded-2xl border border-line bg-white p-5 shadow-card flex flex-col justify-between gap-4">
                <div className="space-y-2.5">
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-orange-50 border border-orange-200 px-2.5 py-1 text-[11px] font-semibold text-orange-900">
                    <FlameIcon className="w-3.5 h-3.5 text-flame" />
                    Live Sydney Food Atlas · 63 Venues Open-Checked
                  </div>
                  <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-ink leading-tight">
                    Where Sydney locals &amp; NeurIPS diners actually eat.
                  </h1>
                  <p className="text-xs leading-relaxed text-muted">
                    Clustered vector street map, daily open-status checks (1 closed spot already caught), verified Google ratings &amp; sentiment, native Instagram handles, embedded TikTok/Reel drops, real Luma side-events, and 50% off First Table group bookings.
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setTab("map")}
                    className="rounded-xl bg-ink px-4 py-2.5 text-xs font-semibold text-white hover:bg-black"
                  >
                    Open Full-Screen Map
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab("meetups")}
                    className="rounded-xl border border-line bg-paper px-4 py-2.5 text-xs font-semibold text-ink hover:border-ink"
                  >
                    15 Real Side-Events &amp; Tables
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

            {/* Luma-style Chronological Dining Buckets */}
            <div className="space-y-6">
              {timelineBuckets.map((bucket) => (
                <section key={bucket.id} className="space-y-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-2">
                    <div>
                      <span className="font-mono text-[11px] font-semibold text-rose-maple">
                        {bucket.timeTag}
                      </span>
                      <h2 className="text-lg font-bold text-ink">{bucket.title}</h2>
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
                  No Sydney spots match your active filters. Try widening the distance radius or resetting rating/sentiment thresholds.
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: FULL-SCREEN CLEAN VECTOR MAP (Centered Filters Above, Zero Side-Pushed Clutter) */}
        {tab === "map" && (
          <div className="space-y-4">
            <VectorClusterMap
              venues={filteredVenues}
              selectedVenueId={selectedVenueId}
              onSelectVenue={(v) => setSelectedVenueId(v.id)}
              userLocation={userLocation}
              maxDistanceKm={filters.maxDistanceKm}
              fullHeight
            />
          </div>
        )}

        {/* TAB 3: FULL 3-COL DIRECTORY */}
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

        {/* TAB 4: CURATORS WITH REAL PFPs */}
        {tab === "curators" && (
          <CuratorsView
            venues={venues}
            onSelectCreator={(handle) => {
              setFilters((f) => ({ ...f, creator: handle }));
              setTab("directory");
            }}
          />
        )}

        {/* TAB 5: MEETUPS (REAL NEURIPS EVENTS + HOST FIRST TABLE / EATCLUB) */}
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

        {/* TAB 6: MAPLE SNAPSHOTS */}
        {tab === "snapshots" && (
          <SnapshotsView
            snapshots={snapshots}
            venues={venues}
            onAddSnapshot={(s) => setSnapshots((prev) => [s, ...prev])}
            onOpenVenue={(vid) => setSelectedVenueId(vid)}
            userDisplayName={user?.displayName || "Sydney Diner"}
          />
        )}

        {/* TAB 7: CHECKMATE TABLE MATCH */}
        {tab === "match" && (
          <TableMatchView
            matches={matches}
            cuisines={cuisines}
            onJoinMatch={(m) => setMatches((prev) => [m, ...prev])}
            userDisplayName={user?.displayName || "NeurIPS Diner"}
          />
        )}

        {/* TAB 8: DEALS + RESTAURANT CLAIMS */}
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

      {/* Venue Slide-Over Sheet */}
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

      {/* Auth & Device Sync Modal */}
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

      {/* Drop a TikTok / IG Reel Modal */}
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
