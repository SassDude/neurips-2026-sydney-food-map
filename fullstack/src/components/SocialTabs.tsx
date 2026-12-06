"use client";

import React, { useMemo, useState } from "react";
import { track } from "@vercel/analytics";
import type {
  SnapshotItem,
  TableMatchProfile,
  TriedEntry,
  Venue
} from "@/lib/types";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
import { isSafeSnapshotImageUrl } from "@/lib/url-safety";
import { computeBench } from "@/lib/bench";
import { getSydneyClock, getSydneyOpenStatus } from "@/lib/hours";
import {
  recommendForGroup,
  tableDropToGroupMember,
  type GroupMemberPreference,
  type TasteProfile
} from "@/lib/taste";
import { CreatorAvatar } from "./CreatorAvatar";
import { CuisineIcon } from "./CuisineIcon";

const SYDNEY_AREAS = [
  "Darling Harbour / ICC Sydney",
  "CBD / Barangaroo / Circular Quay",
  "Haymarket / Chinatown / Ultimo",
  "Surry Hills / Darlinghurst",
  "Pyrmont / Glebe",
  "Newtown / Marrickville / Inner West",
  "Bondi / Coogee / Eastern Suburbs"
];

const LOOKING_FOR_OPTIONS = [
  "Casual research chat (no pitch decks)",
  "Founders, AI infra & engineering",
  "Foodie deep-dive (split the best dishes)",
  "Solo traveller friendly table",
  "Post-poster late-night bite & drinks",
  "Quiet 1-on-1 specialty coffee"
];

const DROP_WINDOWS = [
  "Mon Dec 7 · 8:00 AM Coffee Drop",
  "Mon Dec 7 · 7:00 PM Dinner Drop",
  "Tue Dec 8 · 12:30 PM Lunch Drop",
  "Tue Dec 8 · 7:00 PM Dinner Drop",
  "Wed Dec 9 · 12:30 PM Lunch Drop",
  "Wed Dec 9 · 7:00 PM Dinner Drop",
  "Thu Dec 10 · 7:30 PM Late Dinner Drop",
  "Fri Dec 11 · 5:30 PM First Table 50% Drop",
  "Sat Dec 12 · 10:00 AM Post-NeurIPS Brunch Drop"
];

export function CuratorsView({
  venues,
  onSelectCreator,
  onShareCreator
}: {
  venues: Venue[];
  onSelectCreator: (handle: string) => void;
  onShareCreator?: (handle: string) => void;
}) {
  const [copiedHandle, setCopiedHandle] = useState<string | null>(null);

  const byCreator = new Map<
    string,
    {
      handle: string;
      platform: "x" | "tiktok" | "instagram";
      venues: Venue[];
      topCuisine: string;
    }
  >();

  venues.forEach((v) => {
    v.handles.forEach((h) => {
      const existing = byCreator.get(h.handle) || {
        handle: h.handle,
        platform: "x" as const,
        venues: [],
        topCuisine: v.cuisine
      };
      if (!existing.venues.some((x) => x.id === v.id)) {
        existing.venues.push(v);
      }
      byCreator.set(h.handle, existing);
    });
  });

  const sorted = Array.from(byCreator.values())
    .map((c) => {
      const counts = new Map<string, number>();
      c.venues.forEach((v) =>
        counts.set(v.cuisine, (counts.get(v.cuisine) || 0) + 1)
      );
      const top = Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0];
      return { ...c, topCuisine: top ? top[0] : "Dining" };
    })
    .sort((a, b) => b.venues.length - a.venues.length);

  const copyListLink = (e: React.MouseEvent, handle: string) => {
    e.stopPropagation();
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    url.searchParams.set("creator", handle);
    navigator.clipboard?.writeText(url.toString()).catch(() => {});
    setCopiedHandle(handle);
    onShareCreator?.(handle);
    setTimeout(() => setCopiedHandle(null), 2000);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
          Creator Leaderboard &amp; Shareable Ranked Lists
        </span>
        <h2 className="font-display mt-1 text-xl font-bold text-ink">
          Top NeurIPS &amp; Sydney Food Recommenders ({sorted.length})
        </h2>
        <p className="mt-1 text-xs text-muted">
          Tap any recommender to filter the atlas to their picks, or copy a shareable link (<code>?creator=@handle</code>).
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {sorted.map((c, idx) => (
          <div
            key={c.handle}
            onClick={() => onSelectCreator(c.handle)}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") onSelectCreator(c.handle);
            }}
            className="hover-lift btn-press text-left rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-3 cursor-pointer"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3 min-w-0">
                <div className="relative">
                  <CreatorAvatar
                    handle={c.handle}
                    platform={c.platform}
                    size="lg"
                  />
                  <span
                    className={`absolute -left-1.5 -top-1.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[10px] font-extrabold ${
                      idx < 3
                        ? "bg-ink text-white"
                        : "bg-surface text-muted border border-line"
                    }`}
                  >
                    #{idx + 1}
                  </span>
                </div>
                <div className="min-w-0">
                  <div className="font-bold text-sm text-ink truncate">
                    {c.handle}
                  </div>
                  <div className="text-xs text-muted">
                    {c.venues.length} pick{c.venues.length > 1 ? "s" : ""} ·{" "}
                    {c.topCuisine}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={(e) => copyListLink(e, c.handle)}
                className="shrink-0 rounded-full border border-line bg-subtle px-2.5 py-1 text-[10.5px] font-semibold text-ink hover:border-ink"
              >
                {copiedHandle === c.handle ? "Copied" : "Share List"}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {c.venues.slice(0, 4).map((v) => (
                <span
                  key={v.id}
                  className="rounded-full bg-subtle border border-line px-2.5 py-0.5 text-[11px] font-medium text-ink"
                >
                  {v.name}
                </span>
              ))}
              {c.venues.length > 4 && (
                <span className="text-[11px] text-muted px-1 py-0.5">
                  +{c.venues.length - 4} more
                </span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function SnapshotsView({
  snapshots,
  venues,
  onAddSnapshot,
  onOpenVenue,
  userDisplayName
}: {
  snapshots: SnapshotItem[];
  venues: Venue[];
  onAddSnapshot: (s: SnapshotItem) => Promise<boolean> | boolean | void;
  onOpenVenue: (venueId: string) => void;
  userDisplayName: string;
}) {
  const [showDrop, setShowDrop] = useState(false);
  const [venueId, setVenueId] = useState("single-o");
  const [imageUrl, setImageUrl] = useState("");
  const [caption, setCaption] = useState("");
  const [photoError, setPhotoError] = useState<string | null>(null);

  const venueThumbById = new Map(venues.map((v) => [v.id, v.thumbnail || ""]));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = venues.find((x) => x.id === venueId);
    const trimmed = imageUrl.trim();
    if (trimmed && !isSafeSnapshotImageUrl(trimmed)) {
      setPhotoError(
        "Use a verified https:// CDN photo URL or leave blank to use the venue's cover photo."
      );
      return;
    }
    setPhotoError(null);
    const resolvedImageUrl = trimmed || v?.thumbnail || "";
    if (!resolvedImageUrl) return;
    const item: SnapshotItem = {
      id: `snap-${Date.now()}`,
      authorName: userDisplayName || "Sydney Diner",
      authorHandle: `@${(userDisplayName || "diner").toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      venueId,
      venueName: v?.name || "Sydney Spot",
      neighborhood: v?.neighborhood || "Sydney",
      imageUrl: resolvedImageUrl,
      caption: caption.trim(),
      vibeTag: "IRL Drop",
      createdAtLabel: "Just now"
    };
    const ok = await onAddSnapshot(item);
    if (ok === false) {
      return;
    }
    setShowDrop(false);
    setCaption("");
    setImageUrl("");
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-line bg-surface p-5 shadow-card flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-mono text-[10.5px] font-bold uppercase text-accent">
            IRL Table Archive
          </span>
          <h2 className="font-display mt-0.5 text-xl font-bold text-ink">
            Sydney Food &amp; Table Snapshots
          </h2>
          <p className="mt-1 text-xs text-muted max-w-xl">
            Candid food photos dropped by NeurIPS diners across Sydney. Tap any snapshot to open the venue card and walking route.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowDrop((v) => !v)}
          className="btn-press rounded-full bg-accent px-4 py-2.5 text-xs font-semibold text-white hover:bg-accent-hover"
        >
          {showDrop ? "Close" : "+ Drop a Snapshot"}
        </button>
      </div>

      {showDrop && (
        <form
          onSubmit={handleSubmit}
          className="anim-arc-in rounded-2xl border border-line bg-surface p-5 shadow-card grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">Venue</span>
            <select
              value={venueId}
              onChange={(e) => setVenueId(e.target.value)}
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
            >
              {venues
                .filter((v) => v.tier !== "hq" && v.tier !== "precinct")
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.neighborhood})
                  </option>
                ))}
            </select>
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">
              Photo URL (optional if venue has cover)
            </span>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
            />
          </label>
          <label className="block space-y-1 text-xs sm:col-span-2">
            <span className="font-semibold text-ink">What did you order?</span>
            <input
              type="text"
              required
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              placeholder="e.g. Char Kway Teow + kopi ice before afternoon workshops"
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
            />
          </label>
          <div className="sm:col-span-2 flex items-center justify-between gap-2">
            {photoError ? (
              <span className="text-xs font-medium text-closed">{photoError}</span>
            ) : (
              <span />
            )}
            <button
              type="submit"
              className="btn-press rounded-full bg-ink px-5 py-2.5 text-xs font-semibold text-white"
            >
              Post Snapshot
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {snapshots.map((s) => {
          const safeImageSrc = isSafeSnapshotImageUrl(s.imageUrl)
            ? s.imageUrl
            : venueThumbById.get(s.venueId) || "";
          return (
          <article
            key={s.id}
            onClick={() => onOpenVenue(s.venueId)}
            className="hover-lift group cursor-pointer overflow-hidden rounded-2xl border border-line bg-surface shadow-card"
          >
            <div className="relative h-56 w-full bg-muted-soft overflow-hidden">
              {safeImageSrc ? (
                <img
                  src={safeImageSrc}
                  alt={s.venueName}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover transition duration-300 ease-out group-hover:scale-[1.03]"
                />
              ) : (
                <div className="flex h-full w-full items-center justify-center text-xs font-medium text-muted">
                  Venue photo
                </div>
              )}
              <span className="absolute left-3 top-3 rounded-full bg-surface/92 backdrop-blur px-2.5 py-0.5 text-[10px] font-bold text-ink">
                {s.vibeTag}
              </span>
            </div>
            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-display font-bold text-ink">
                  {s.venueName}
                </span>
                <span className="font-mono text-[10.5px] text-muted">
                  {s.neighborhood}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-muted">{s.caption}</p>
              <div className="pt-1 flex items-center justify-between text-[11px] text-muted">
                <span className="inline-flex items-center gap-1.5">
                  <CreatorAvatar handle={s.authorHandle} size="xs" />
                  <span className="font-medium text-ink">{s.authorHandle}</span>
                </span>
                <span>{s.createdAtLabel}</span>
              </div>
            </div>
          </article>
          );
        })}
      </div>
    </div>
  );
}

export function TableMatchView({
  matches,
  cuisines,
  onJoinMatch,
  userDisplayName,
  venues = [],
  tasteProfile,
  triedMap = {},
  dislikedIds,
  onOpenVenue,
  onHostMeetupAtVenue
}: {
  matches: TableMatchProfile[];
  cuisines: string[];
  onJoinMatch: (m: TableMatchProfile) => Promise<boolean> | boolean | void;
  userDisplayName: string;
  venues?: Venue[];
  tasteProfile?: TasteProfile;
  triedMap?: Record<string, TriedEntry>;
  dislikedIds?: Set<string>;
  onOpenVenue?: (v: Venue) => void;
  onHostMeetupAtVenue?: (v: Venue) => void;
}) {
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [groupDietaryFilter, setGroupDietaryFilter] = useState<string>("");
  const [groupBudgetCap, setGroupBudgetCap] = useState<string>("");
  const [area, setArea] = useState(SYDNEY_AREAS[0]);
  const [lookingFor, setLookingFor] = useState(LOOKING_FOR_OPTIONS[0]);
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>([
    "Coffee & Brunch",
    "Malaysian & SE Asian"
  ]);
  const [timeWindow, setTimeWindow] = useState(DROP_WINDOWS[3]);
  const [groupSize, setGroupSize] = useState(4);
  const [budgetTier, setBudgetTier] = useState<"$" | "$$" | "$$$">("$$");
  const [dietary, setDietary] = useState("No restrictions");
  const [firstTableOptIn, setFirstTableOptIn] = useState(true);
  const [vibeNote, setVibeNote] = useState("");
  const [joinedNotice, setJoinedNotice] = useState(false);

  const toggleCuisine = (c: string) => {
    setSelectedCuisines((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev.slice(0, 2), c]
    );
  };

  const computeMatchPct = (other: TableMatchProfile): number => {
    let score = 45;
    if (other.area === area) score += 20;
    if (other.lookingFor === lookingFor) score += 15;
    if (other.timeWindow === timeWindow) score += 10;
    if (other.preferredCuisines.some((c) => selectedCuisines.includes(c))) {
      score += 10;
    }
    return Math.min(99, score);
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCuisines.length === 0) return;
    const item: TableMatchProfile = {
      id: `match-${Date.now()}`,
      displayName: userDisplayName || "You",
      handle: `@${(userDisplayName || "researcher").toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      area,
      lookingFor,
      preferredCuisines: selectedCuisines,
      timeWindow,
      groupSize,
      budgetTier,
      dietary,
      firstTableOptIn,
      vibeNote:
        vibeNote.trim() ||
        "In Sydney for NeurIPS week and down for great food.",
      neuripsTrack: "NeurIPS Week Drop"
    };
    const ok = await onJoinMatch(item);
    if (ok === false) {
      return;
    }
    setJoinedNotice(true);
    setVibeNote("");
  };

  const toggleGroupMember = (id: string) => {
    setSelectedGroupIds((prev) =>
      prev.includes(id)
        ? prev.filter((x) => x !== id)
        : prev.length >= 4
          ? [...prev.slice(1), id]
          : [...prev, id]
    );
  };

  const groupCandidateOptions = useMemo<GroupMemberPreference[]>(() => {
    const opts: GroupMemberPreference[] = [];
    if (tasteProfile) {
      for (const crew of Object.values(tasteProfile.crewProfiles)) {
        if (crew.key === "__solo__") continue;
        opts.push({
          id: `crew:${crew.key}`,
          label: `@${crew.name}`,
          crewKey: crew.key,
          cuisines: crew.topCuisines,
          neighborhoods: crew.topNeighborhoods
        });
      }
    }
    for (const drop of matches.slice(0, 8)) {
      opts.push(tableDropToGroupMember(drop));
    }
    if (opts.length === 0) {
      opts.push(
        {
          id: "preset:icc-quick",
          label: "ICC Poster Crew ($–$$)",
          cuisines: ["Malaysian & SE Asian", "Vietnamese", "Japanese"],
          neighborhoods: ["Haymarket", "Darling Harbour"],
          budgetTier: "$$"
        },
        {
          id: "preset:veg-friend",
          label: "Vegetarian Friend",
          dietary: "Vegetarian",
          budgetTier: "$$"
        }
      );
    }
    return opts;
  }, [tasteProfile, matches]);

  const activeGroupMembers = useMemo<GroupMemberPreference[]>(() => {
    const picked = groupCandidateOptions.filter((o) =>
      selectedGroupIds.includes(o.id)
    );
    const base =
      picked.length > 0 ? picked : groupCandidateOptions.slice(0, 1);
    if (!groupDietaryFilter && !groupBudgetCap) return base;
    return [
      ...base,
      {
        id: "group-constraint",
        label: "Group Rule",
        ...(groupDietaryFilter ? { dietary: groupDietaryFilter } : {}),
        ...(groupBudgetCap ? { budgetTier: groupBudgetCap } : {})
      }
    ];
  }, [
    groupCandidateOptions,
    selectedGroupIds,
    groupDietaryFilter,
    groupBudgetCap
  ]);

  const groupRecommendations = useMemo(() => {
    if (!venues.length || !tasteProfile) return [];
    const clk = getSydneyClock();
    return recommendForGroup({
      venues,
      baseProfile: tasteProfile,
      groupMembers: activeGroupMembers,
      triedMap,
      dislikedIds,
      benchScoreFn: (v) => computeBench(v).score,
      isOpenNowFn: (v) => getSydneyOpenStatus(v).isOpenNow,
      sydneyHour: clk.hourFloat,
      limit: 4
    });
  }, [venues, tasteProfile, activeGroupMembers, triedMap, dislikedIds]);

  return (
    <div className="space-y-5">
      {venues.length > 0 && tasteProfile && (
        <div className="rounded-2xl border border-line bg-surface p-5 shadow-card space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="font-mono text-[10.5px] font-bold uppercase text-matcha">
                Group Taste Match
              </div>
              <h2 className="font-display text-xl font-bold text-ink">
                Where Should Our Group Eat?
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Blends your Taste Profile with your dining companions or live Table Drop buddies and filters by group dietary/budget rules.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              {(["$", "$$", "$$$"] as const).map((tier) => (
                <button
                  key={tier}
                  type="button"
                  onClick={() =>
                    setGroupBudgetCap((prev) => (prev === tier ? "" : tier))
                  }
                  className={`btn-press rounded-full border px-2.5 py-1 font-semibold ${
                    groupBudgetCap === tier
                      ? "bg-ink text-white border-ink"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  ≤ {tier}
                </button>
              ))}
              {(
                [
                  { id: "vegetarian", label: "Veg" },
                  { id: "halal_friendly", label: "Halal" },
                  { id: "gluten_free", label: "GF" }
                ] as const
              ).map((d) => (
                <button
                  key={d.id}
                  type="button"
                  onClick={() =>
                    setGroupDietaryFilter((prev) => (prev === d.id ? "" : d.id))
                  }
                  className={`btn-press rounded-full border px-2.5 py-1 font-semibold ${
                    groupDietaryFilter === d.id
                      ? "bg-matcha text-white border-matcha"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  {d.label}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <span className="font-mono text-[10px] font-bold uppercase text-muted mr-1">
              Dining with:
            </span>
            {groupCandidateOptions.map((opt) => {
              const selected = selectedGroupIds.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => toggleGroupMember(opt.id)}
                  className={`btn-press rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                    selected
                      ? "bg-accent text-white border-accent"
                      : "bg-subtle text-ink border-line hover:border-ink"
                  }`}
                >
                  {selected ? "✓ " : "+ "}
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {groupRecommendations.map((rec) => (
              <div
                key={rec.venue.id}
                className="rounded-xl border border-line bg-subtle p-3.5 flex flex-col justify-between gap-2.5"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-sm text-ink truncate">
                      {rec.venue.name}
                    </span>
                    <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10.5px] font-bold text-matcha-ink shrink-0 tabular">
                      {rec.matchPercent}% · {rec.satisfiesCount}/{rec.totalMembers} match
                    </span>
                  </div>
                  <div className="text-[11px] text-muted mt-0.5">
                    {rec.venue.cuisine} · {rec.venue.neighborhood}
                    {rec.venue.price ? ` · ${rec.venue.price}` : ""} ·{" "}
                    {rec.venue.walk_min}m walk
                  </div>
                  <p className="text-[11px] font-medium text-matcha-ink mt-1">
                    {rec.reasons.join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {onOpenVenue && (
                    <button
                      type="button"
                      onClick={() => onOpenVenue(rec.venue)}
                      className="btn-press rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                    >
                      Inspect
                    </button>
                  )}
                  {onHostMeetupAtVenue && (
                    <button
                      type="button"
                      onClick={() => onHostMeetupAtVenue(rec.venue)}
                      className="btn-press rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2"
                    >
                      Host Table Here
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-card">
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] font-bold text-accent">
          <span>TIMELEFT-STYLE DROPS</span>
          <span className="text-muted">·</span>
          <span className="text-muted">MON DEC 7 – SAT DEC 12</span>
          <span className="text-muted">·</span>
          <span className="text-muted">REVEALED 2H PRIOR</span>
        </div>
        <h2 className="font-display mt-2 text-2xl font-bold tracking-tight text-ink">
          NeurIPS Week Table Drops
        </h2>
        <p className="mt-1 text-xs text-muted max-w-2xl leading-relaxed">
          Drops run 3 times daily (Coffee, Lunch, Dinner). Share your dining area and vibe to get matched with 3–5 attendees nearby.
        </p>

        <form onSubmit={handleJoin} className="mt-5 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                Where are you staying / dining area?
              </span>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs font-medium"
              >
                {SYDNEY_AREAS.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                What are you looking for?
              </span>
              <select
                value={lookingFor}
                onChange={(e) => setLookingFor(e.target.value)}
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs font-medium"
              >
                {LOOKING_FOR_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div>
            <span className="block text-xs font-semibold text-ink mb-2">
              Pick up to 3 cuisines
            </span>
            <div className="flex flex-wrap gap-1.5">
              {cuisines.slice(0, 12).map((c) => {
                const active = selectedCuisines.includes(c);
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => toggleCuisine(c)}
                    className={`btn-press inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border ${
                      active
                        ? "bg-ink text-white border-ink"
                        : "bg-subtle text-ink border-line hover:border-ink"
                    }`}
                  >
                    <CuisineIcon cuisine={c} className="w-3.5 h-3.5" />
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Conference Drop Slot</span>
              <select
                value={timeWindow}
                onChange={(e) => setTimeWindow(e.target.value)}
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
              >
                {DROP_WINDOWS.map((w) => (
                  <option key={w} value={w}>
                    {w}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Table Size</span>
              <select
                value={groupSize}
                onChange={(e) => setGroupSize(Number(e.target.value))}
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
              >
                <option value={2}>2 people (1-on-1)</option>
                <option value={4}>4 people (Ideal First Table)</option>
                <option value={6}>6 people (Timeleft style)</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Budget (AUD)</span>
              <select
                value={budgetTier}
                onChange={(e) =>
                  setBudgetTier(e.target.value as "$" | "$$" | "$$$")
                }
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
              >
                <option value="$">$ Casual ($15–30)</option>
                <option value="$$">$$ Mid-range ($35–70)</option>
                <option value="$$$">$$$ Splurge / Steak ($80+)</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Dietary</span>
              <select
                value={dietary}
                onChange={(e) => setDietary(e.target.value)}
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
              >
                <option>No restrictions</option>
                <option>Vegetarian</option>
                <option>Vegan</option>
                <option>Halal-friendly</option>
                <option>Gluten-free</option>
              </select>
            </label>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-medium text-ink cursor-pointer">
            <input
              type="checkbox"
              checked={firstTableOptIn}
              onChange={(e) => setFirstTableOptIn(e.target.checked)}
              className="rounded border-line accent-accent h-4 w-4"
            />
            <span>
              Prefer a 50% off First Table / EatClub group booking when available
            </span>
          </label>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={vibeNote}
              onChange={(e) => setVibeNote(e.target.value)}
              placeholder="Short intro (e.g. PhD student in RL visiting from Toronto, first time in Sydney)"
              className="flex-1 rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-xs text-ink"
            />
            <button
              type="submit"
              className="btn-press rounded-xl bg-ink px-5 py-3 text-xs font-semibold text-white hover:bg-ink-2"
            >
              Join This Drop
            </button>
          </div>

          {joinedNotice && (
            <p className="text-xs font-semibold text-accent-ink">
              Added to the NeurIPS Week Drop pool! Live updates sync across phones automatically via Convex.
            </p>
          )}
        </form>
      </div>

      <div className="space-y-3">
        <h3 className="font-display text-sm font-bold text-ink">
          Active Drop Requests ({matches.length})
        </h3>
        {matches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line-strong bg-surface/70 p-8 text-center text-xs text-muted">
            Zero fake profiles are seeded here. Join a NeurIPS Week Drop above to open the first Sydney table group.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {matches.map((m) => (
              <div
                key={m.id}
                className="rounded-2xl border border-line bg-surface p-4 shadow-card space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-ink">{m.displayName}</span>
                  <span className="rounded-full bg-accent-soft border border-accent/25 px-2 py-0.5 font-bold text-accent-ink tabular">
                    {computeMatchPct(m)}% match
                  </span>
                </div>
                <div className="font-mono text-[11px] font-semibold text-accent">
                  {m.timeWindow}
                </div>
                <div className="text-[11px] text-ink">
                  <span className="font-semibold">Area:</span> {m.area} ·{" "}
                  <span className="font-semibold">Vibe:</span> {m.lookingFor}
                </div>
                <div className="flex flex-wrap gap-1">
                  {m.preferredCuisines.map((c) => (
                    <span
                      key={c}
                      className="rounded-full bg-subtle border border-line px-2 py-0.5 text-[11px]"
                    >
                      {c}
                    </span>
                  ))}
                  <span className="rounded-full bg-muted-soft px-2 py-0.5 text-[11px] font-semibold">
                    {m.groupSize} seats · {m.budgetTier} · {m.dietary}
                  </span>
                  {m.firstTableOptIn && (
                    <span className="rounded-full bg-matcha-soft text-matcha-ink border border-matcha-border px-2 py-0.5 text-[11px] font-semibold">
                      50% First Table OK
                    </span>
                  )}
                </div>
                <p className="text-xs text-muted">{m.vibeNote}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

export function DealsView({
  venues,
  referralOverrides = { ft: "", ec: "" },
  onSaveReferrals,
  onOpenVenue,
  onHostAtVenue,
  onSubmitClaim
}: {
  venues: Venue[];
  referralOverrides?: { ft: string; ec: string };
  onSaveReferrals?: (next: { ft: string; ec: string }) => void;
  onOpenVenue: (v: Venue) => void;
  onHostAtVenue: (v: Venue) => void;
  onSubmitClaim?: (claim: {
    venueId: string;
    ownerEmail: string;
    contactName: string;
    couponTitle: string;
    couponCode: string;
  }) => Promise<boolean>;
}) {
  const dealVenues = venues.filter((v) => Boolean(v.deal));
  const [venueId, setVenueId] = useState(venues[1]?.id || "single-o");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [contactName, setContactName] = useState("");
  const [couponTitle, setCouponTitle] = useState("");
  const [couponCode, setCouponCode] = useState("NEURIPS26");
  const [submitted, setSubmitted] = useState(false);
  const [claimError, setClaimError] = useState<string | null>(null);
  const [claiming, setClaiming] = useState(false);
  const [ftInput, setFtInput] = useState(referralOverrides.ft);
  const [ecInput, setEcInput] = useState(referralOverrides.ec);
  const [refSaved, setRefSaved] = useState(false);

  const ftHeader = getDealReferralUrl(
    "first_table",
    undefined,
    undefined,
    referralOverrides.ft
  );
  const ecHeader = getDealReferralUrl(
    "eatclub",
    undefined,
    undefined,
    referralOverrides.ec
  );

  const handleSaveRefs = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveReferrals?.({ ft: ftInput.trim(), ec: ecInput.trim() });
    setRefSaved(true);
    setTimeout(() => setRefSaved(false), 2500);
  };

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    setClaimError(null);
    setSubmitted(false);
    setClaiming(true);
    try {
      const ok = onSubmitClaim
        ? await onSubmitClaim({
            venueId,
            ownerEmail,
            contactName,
            couponTitle,
            couponCode
          })
        : true;
      if (ok) {
        setSubmitted(true);
      }
    } catch (err) {
      setClaimError(
        err instanceof Error ? err.message : "Could not submit claim right now."
      );
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border-[1.5px] border-matcha bg-surface p-5 shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-matcha">
            {dealVenues.length} Verified Sydney EatClub &amp; First Table Partners
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              ftHeader.isReferralActive || ecHeader.isReferralActive
                ? "bg-matcha text-white"
                : "bg-subtle text-ink border border-line"
            }`}
          >
            {ftHeader.isReferralActive || ecHeader.isReferralActive
              ? "Host Referral Active"
              : "Paste Your Referral Link Below"}
          </span>
        </div>
        <h2 className="font-display text-xl font-bold text-ink">
          50% Off First Table &amp; Up to 40% Off EatClub in Sydney
        </h2>
        <p className="text-xs text-muted max-w-2xl leading-relaxed">
          {ftHeader.isReferralActive && ecHeader.isReferralActive
            ? "Use the First Table and EatClub links below to sign up with our host promo and unlock 50% off early-bird bookings or up to 40% off off-peak tables across Sydney."
            : "Paste your First Table or EatClub invite URL below so every booking credits your account."}
        </p>

        {onSaveReferrals && !(ftHeader.isReferralActive && ecHeader.isReferralActive) && (
          <form
            onSubmit={handleSaveRefs}
            className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-1"
          >
            <input
              type="url"
              value={ftInput}
              onChange={(e) => setFtInput(e.target.value)}
              placeholder="Your First Table invite URL (https://www.firsttable.com.au/sign-up/promo?...)"
              className="sm:col-span-5 rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
            />
            <input
              type="url"
              value={ecInput}
              onChange={(e) => setEcInput(e.target.value)}
              placeholder="Your EatClub referral URL (https://links.eatclub.com.au/...)"
              className="sm:col-span-5 rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
            />
            <button
              type="submit"
              className="btn-press sm:col-span-2 rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-ink-2"
            >
              {refSaved ? "Activated!" : "Save Links"}
            </button>
          </form>
        )}

        <div className="pt-1 flex flex-wrap gap-2">
          <a
            href={ftHeader.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("referral_first_table", { source: "deals_header" })}
            className="btn-press rounded-xl bg-matcha px-4 py-2.5 text-xs font-semibold text-white hover:bg-matcha-hover"
          >
            {ftHeader.isReferralActive
              ? `First Table · ${HOST_REFERRAL_LABEL}`
              : "Browse First Table Sydney"}
          </a>
          <a
            href={ecHeader.url}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => track("referral_eatclub", { source: "deals_header" })}
            className="btn-press rounded-xl border-[1.5px] border-matcha bg-matcha-soft px-4 py-2.5 text-xs font-semibold text-matcha-ink hover:bg-matcha hover:text-white transition"
          >
            {ecHeader.isReferralActive
              ? `EatClub · ${HOST_REFERRAL_LABEL}`
              : "Browse EatClub Sydney"}
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {dealVenues.map((v) => (
          <article
            key={v.id}
            className="hover-lift rounded-2xl border border-line bg-surface p-4 shadow-card flex flex-col justify-between gap-3"
          >
            <div>
              <span className="inline-block rounded-full bg-matcha-soft border-[1.5px] border-matcha text-matcha-ink px-2.5 py-0.5 text-[11px] font-bold">
                {v.deal?.badge}
              </span>
              <h3
                onClick={() => onOpenVenue(v)}
                className="font-display mt-2 text-base font-bold text-ink hover:text-accent cursor-pointer"
              >
                {v.name}
              </h3>
              <p className="text-xs text-muted">
                {v.cuisine} · {v.neighborhood} · {v.walk_min}m from ICC
              </p>
              <p className="mt-2 text-xs text-ink leading-relaxed">
                {v.deal?.detail}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-line">
              {v.deal?.platforms.map((p) => {
                const res = getDealReferralUrl(
                  p,
                  v.name,
                  v.deal?.url,
                  p === "first_table"
                    ? referralOverrides.ft
                    : referralOverrides.ec
                );
                return (
                  <a
                    key={p}
                    href={res.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`btn-press rounded-xl px-3 py-2 text-xs font-semibold ${
                      p === "first_table"
                        ? "bg-matcha text-white hover:bg-matcha-hover"
                        : "bg-matcha-soft text-matcha-ink border-[1.5px] border-matcha"
                    }`}
                  >
                    {p === "first_table"
                      ? res.isReferralActive
                        ? "First Table (Referral)"
                        : "Book First Table"
                      : res.isReferralActive
                        ? "EatClub (Referral)"
                        : "Open EatClub"}
                  </a>
                );
              })}
              <button
                type="button"
                onClick={() => onHostAtVenue(v)}
                className="btn-press rounded-xl border border-line bg-subtle px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                Host Group Table
              </button>
            </div>
          </article>
        ))}
      </div>

      <form
        onSubmit={handleClaim}
        className="rounded-2xl border border-line bg-surface p-5 shadow-card space-y-4"
      >
        <div>
          <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
            For Sydney Venues
          </span>
          <h3 className="font-display mt-1 text-lg font-bold text-ink">
            Claim Your Restaurant &amp; Offer a NeurIPS Loyalty Coupon
          </h3>
          <p className="text-xs text-muted">
            Own or manage a venue on the atlas? Claim your listing to post a conference-week perk (e.g. complimentary welcome drink or 15% off badge holders).
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">Venue</span>
            <select
              value={venueId}
              onChange={(e) => setVenueId(e.target.value)}
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
            >
              {venues
                .filter((v) => v.tier !== "hq" && v.tier !== "precinct")
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name} ({v.neighborhood})
                  </option>
                ))}
            </select>
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">Manager Name</span>
            <input
              type="text"
              required
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Alex Chen"
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">Venue Work Email</span>
            <input
              type="email"
              required
              value={ownerEmail}
              onChange={(e) => setOwnerEmail(e.target.value)}
              placeholder="bookings@yourvenue.com.au"
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">Offer &amp; Coupon Code</span>
            <div className="flex gap-2">
              <input
                type="text"
                required
                value={couponTitle}
                onChange={(e) => setCouponTitle(e.target.value)}
                placeholder="Free pastry with batch brew"
                className="flex-1 rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs"
              />
              <input
                type="text"
                required
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                className="w-28 rounded-xl border border-line bg-subtle px-3 py-2.5 text-xs font-mono uppercase"
              />
            </div>
          </label>
        </div>

        <div className="flex items-center justify-between gap-2">
          {claimError ? (
            <span className="text-xs font-medium text-closed">{claimError}</span>
          ) : submitted ? (
            <span className="text-xs font-semibold text-accent-ink">
              Claim submitted for verification.
            </span>
          ) : (
            <span className="text-[11px] text-muted">
              Verified offers appear with a Loyalty Perk badge on the map.
            </span>
          )}
          <button
            type="submit"
            disabled={claiming}
            className="btn-press rounded-xl bg-ink px-5 py-2.5 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
          >
            {claiming ? "Submitting..." : "Submit Claim"}
          </button>
        </div>
      </form>
    </div>
  );
}
