"use client";

import React, { useState } from "react";
import type { SnapshotItem, TableMatchProfile, Venue } from "@/lib/types";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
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
  onSelectCreator
}: {
  venues: Venue[];
  onSelectCreator: (handle: string) => void;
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
    setTimeout(() => setCopiedHandle(null), 2000);
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-white p-5 shadow-card">
        <span className="text-[11px] font-bold uppercase tracking-wider text-rose-maple">
          Creator Leaderboard &amp; Shareable Ranked Lists
        </span>
        <h2 className="mt-1 text-xl font-bold text-ink">
          Top NeurIPS &amp; Sydney Food Recommenders ({sorted.length})
        </h2>
        <p className="mt-1 text-xs text-muted">
          Tap any recommender to isolate their exact Sydney picks on the map, or copy a shareable link to their curated list. Profile photos load live from X via Unavatar.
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
            className="text-left rounded-2xl border border-line bg-white p-4 shadow-card hover:border-ink/40 hover:-translate-y-0.5 transition flex flex-col justify-between gap-3 cursor-pointer"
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
                        : "bg-paper text-muted border border-line"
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
                className="shrink-0 rounded-full border border-line bg-paper px-2.5 py-1 text-[10px] font-semibold text-ink hover:border-ink"
              >
                {copiedHandle === c.handle ? "Copied" : "Share List"}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {c.venues.slice(0, 4).map((v) => (
                <span
                  key={v.id}
                  className="rounded-full bg-paper border border-line px-2.5 py-0.5 text-[11px] font-medium text-ink"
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
  onAddSnapshot: (s: SnapshotItem) => void;
  onOpenVenue: (venueId: string) => void;
  userDisplayName: string;
}) {
  const [showDrop, setShowDrop] = useState(false);
  const [venueId, setVenueId] = useState("single-o");
  const [imageUrl, setImageUrl] = useState("");
  const [caption, setCaption] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const v = venues.find((x) => x.id === venueId);
    const item: SnapshotItem = {
      id: `snap-${Date.now()}`,
      authorName: userDisplayName || "Sydney Diner",
      authorHandle: `@${(userDisplayName || "diner").toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      venueId,
      venueName: v?.name || "Sydney Spot",
      neighborhood: v?.neighborhood || "Sydney",
      imageUrl: imageUrl.trim() || v?.thumbnail || "",
      caption: caption.trim(),
      vibeTag: "IRL Drop",
      createdAtLabel: "Just now"
    };
    if (!item.imageUrl) return;
    onAddSnapshot(item);
    setShowDrop(false);
    setCaption("");
    setImageUrl("");
  };

  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-line bg-white p-5 shadow-card flex flex-wrap items-center justify-between gap-4">
        <div>
          <span className="font-script text-xl text-rose-maple">maple style</span>
          <h2 className="text-xl font-bold text-ink">
            IRL Food &amp; Table Snapshots
          </h2>
          <p className="mt-1 text-xs text-muted max-w-xl">
            Candid food photos and table moments dropped by NeurIPS diners across Sydney. Tap any snapshot to open the venue card, opening hours, and walking route.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowDrop((v) => !v)}
          className="rounded-full bg-rose-maple px-4 py-2.5 text-xs font-semibold text-white hover:opacity-95"
        >
          {showDrop ? "Close" : "+ Drop a Snapshot"}
        </button>
      </div>

      {showDrop && (
        <form
          onSubmit={handleSubmit}
          className="rounded-2xl border border-line bg-white p-5 shadow-card grid grid-cols-1 sm:grid-cols-2 gap-3"
        >
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">Venue</span>
            <select
              value={venueId}
              onChange={(e) => setVenueId(e.target.value)}
              className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
            />
          </label>
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              className="rounded-full bg-ink px-5 py-2.5 text-xs font-semibold text-white"
            >
              Post Snapshot
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {snapshots.map((s) => (
          <article
            key={s.id}
            onClick={() => onOpenVenue(s.venueId)}
            className="group cursor-pointer overflow-hidden rounded-2xl border border-line bg-white shadow-card hover:-translate-y-0.5 transition"
          >
            <div className="relative h-56 w-full bg-stone-100 overflow-hidden">
              <img
                src={s.imageUrl}
                alt={s.venueName}
                className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
              />
              <span className="absolute left-3 top-3 rounded-full bg-white/90 backdrop-blur px-2.5 py-0.5 text-[10px] font-semibold text-ink">
                {s.vibeTag}
              </span>
            </div>
            <div className="p-4 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-ink">{s.venueName}</span>
                <span className="text-muted">{s.neighborhood}</span>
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
        ))}
      </div>
    </div>
  );
}

export function TableMatchView({
  matches,
  cuisines,
  onJoinMatch,
  userDisplayName
}: {
  matches: TableMatchProfile[];
  cuisines: string[];
  onJoinMatch: (m: TableMatchProfile) => void;
  userDisplayName: string;
}) {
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
    onJoinMatch(item);
    setJoinedNotice(true);
    setVibeNote("");
  };

  return (
    <div className="space-y-5">
      {/* Timeleft-for-NeurIPS-Week Banner */}
      <div className="rounded-2xl border border-line bg-white p-5 sm:p-6 shadow-card">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold text-rose-maple">
          <span>Timeleft-style Conference Drops</span>
          <span className="text-muted">·</span>
          <span className="text-muted">Mon Dec 7 - Sat Dec 12</span>
          <span className="text-muted">·</span>
          <span className="text-muted">Secret table revealed 2h prior</span>
        </div>
        <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink">
          NeurIPS Week Table Drops
        </h2>
        <p className="mt-1 text-xs text-muted max-w-2xl leading-relaxed">
          Since everyone is only in Sydney for one week, drops run 3 times daily (Coffee, Lunch, Dinner) instead of Wednesdays only. Tell us what area you are staying in and what kind of table you are looking for, and we match you with 3-5 compatible attendees nearby.
        </p>

        <form onSubmit={handleJoin} className="mt-5 space-y-4">
          {/* Row 1: Area + Looking For */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">
                Where are you staying / dining area?
              </span>
              <select
                value={area}
                onChange={(e) => setArea(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-medium"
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
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-medium"
              >
                {LOOKING_FOR_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {/* Row 2: Cuisines */}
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
                    className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-medium border transition ${
                      active
                        ? "bg-ink text-white border-ink"
                        : "bg-paper text-ink border-line hover:border-ink/40"
                    }`}
                  >
                    <CuisineIcon cuisine={c} className="w-3.5 h-3.5" />
                    {c}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 3: Drop Window + Table Size + Budget + Dietary */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Conference Drop Slot</span>
              <select
                value={timeWindow}
                onChange={(e) => setTimeWindow(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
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
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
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
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
              >
                <option value="$">$ Casual ($15-30)</option>
                <option value="$$">$$ Mid-range ($35-70)</option>
                <option value="$$$">$$$ Splurge / Steak ($80+)</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Dietary</span>
              <select
                value={dietary}
                onChange={(e) => setDietary(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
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
              className="rounded border-line accent-sage h-4 w-4"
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
              className="flex-1 rounded-xl border border-line bg-paper px-3.5 py-2.5 text-xs text-ink"
            />
            <button
              type="submit"
              className="rounded-xl bg-ink px-5 py-3 text-xs font-semibold text-white hover:bg-black"
            >
              Join This Drop
            </button>
          </div>

          {joinedNotice && (
            <p className="text-xs font-semibold text-sage">
              Added to the NeurIPS Week Drop pool! Live updates sync across phones automatically via Convex.
            </p>
          )}
        </form>
      </div>

      {/* Active Pool */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-ink">
          Active Drop Requests ({matches.length})
        </h3>
        {matches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-white/60 p-8 text-center text-xs text-muted">
            Zero fake profiles are seeded here. Join a NeurIPS Week Drop above to open the first Sydney table group.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {matches.map((m) => (
              <div
                key={m.id}
                className="rounded-2xl border border-line bg-white p-4 shadow-card space-y-2"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-ink">{m.displayName}</span>
                  <span className="rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 font-bold text-emerald-900">
                    {computeMatchPct(m)}% match
                  </span>
                </div>
                <div className="font-mono text-[11px] font-semibold text-rose-maple">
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
                      className="rounded-full bg-paper border border-line px-2 py-0.5 text-[11px]"
                    >
                      {c}
                    </span>
                  ))}
                  <span className="rounded-full bg-stone-100 px-2 py-0.5 text-[11px] font-semibold">
                    {m.groupSize} seats · {m.budgetTier} · {m.dietary}
                  </span>
                  {m.firstTableOptIn && (
                    <span className="rounded-full bg-emerald-50 text-emerald-900 px-2 py-0.5 text-[11px] font-semibold">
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
  }) => Promise<void>;
}) {
  const dealVenues = venues.filter((v) => Boolean(v.deal));
  const [venueId, setVenueId] = useState(venues[1]?.id || "single-o");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [contactName, setContactName] = useState("");
  const [couponTitle, setCouponTitle] = useState("");
  const [couponCode, setCouponCode] = useState("NEURIPS26");
  const [submitted, setSubmitted] = useState(false);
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
    try {
      if (onSubmitClaim) {
        await onSubmitClaim({
          venueId,
          ownerEmail,
          contactName,
          couponTitle,
          couponCode
        });
      }
    } catch {
      // Safe fallback
    }
    setSubmitted(true);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-card space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
            {dealVenues.length} Verified Sydney EatClub &amp; First Table Partners
          </span>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${
              ftHeader.isReferralActive || ecHeader.isReferralActive
                ? "bg-sage text-white"
                : "bg-amber-100 text-amber-950"
            }`}
          >
            {ftHeader.isReferralActive || ecHeader.isReferralActive
              ? "Host Referral Active"
              : "Paste Your Referral Link Below to Activate"}
          </span>
        </div>
        <h2 className="text-xl font-bold text-ink">
          50% Off First Table &amp; Up to 40% Off EatClub in Sydney
        </h2>
        <p className="text-xs text-emerald-950/90 max-w-2xl leading-relaxed">
          {ftHeader.isReferralActive && ecHeader.isReferralActive
            ? "Use the First Table and EatClub links below to sign up with our host promo and unlock 50% off early-bird bookings or up to 40% off off-peak tables across Sydney."
            : "Without a personal invite link, buttons open the exact Sydney suburb hub (Barangaroo, Haymarket, CBD, Surry Hills). Paste your First Table or EatClub invite URL below so every booking credits your account."}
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
              className="sm:col-span-5 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs text-ink"
            />
            <input
              type="url"
              value={ecInput}
              onChange={(e) => setEcInput(e.target.value)}
              placeholder="Your EatClub referral URL (https://links.eatclub.com.au/...)"
              className="sm:col-span-5 rounded-xl border border-emerald-300 bg-white px-3 py-2 text-xs text-ink"
            />
            <button
              type="submit"
              className="sm:col-span-2 rounded-xl bg-ink px-3 py-2 text-xs font-semibold text-white hover:bg-black"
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
            className="rounded-xl bg-sage px-4 py-2.5 text-xs font-semibold text-white"
          >
            {ftHeader.isReferralActive
              ? `First Table · ${HOST_REFERRAL_LABEL}`
              : "Browse First Table Sydney"}
          </a>
          <a
            href={ecHeader.url}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-emerald-300 bg-white px-4 py-2.5 text-xs font-semibold text-emerald-900"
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
            className="rounded-2xl border border-line bg-white p-4 shadow-card flex flex-col justify-between gap-3"
          >
            <div>
              <span className="inline-block rounded-full bg-emerald-100 text-emerald-900 px-2.5 py-0.5 text-[11px] font-bold">
                {v.deal?.badge}
              </span>
              <h3
                onClick={() => onOpenVenue(v)}
                className="mt-2 text-base font-bold text-ink hover:text-rose-maple cursor-pointer"
              >
                {v.name}
              </h3>
              <p className="text-xs text-muted">
                {v.cuisine} · {v.neighborhood} · {v.walk_min}m from ICC
              </p>
              <p className="mt-2 text-xs text-ink/90 leading-relaxed">
                {v.deal?.detail}
              </p>
            </div>
            <div className="flex flex-wrap gap-2 pt-2 border-t border-line/70">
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
                    className="rounded-xl bg-sage px-3 py-2 text-xs font-semibold text-white"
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
                className="rounded-xl border border-line bg-paper px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                Host Group Table
              </button>
            </div>
          </article>
        ))}
      </div>

      {/* Restaurant Claim & Loyalty Coupon Program */}
      <form
        onSubmit={handleClaim}
        className="rounded-2xl border border-line bg-white p-5 shadow-card space-y-4"
      >
        <div>
          <span className="text-[11px] font-bold uppercase tracking-wider text-rose-maple">
            For Sydney Venues
          </span>
          <h3 className="mt-1 text-lg font-bold text-ink">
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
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
                className="flex-1 rounded-xl border border-line bg-paper px-3 py-2.5 text-xs"
              />
              <input
                type="text"
                required
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                className="w-28 rounded-xl border border-line bg-paper px-3 py-2.5 text-xs font-mono uppercase"
              />
            </div>
          </label>
        </div>

        <div className="flex items-center justify-between gap-2">
          {submitted ? (
            <span className="text-xs font-semibold text-sage">
              Claim submitted for verification.
            </span>
          ) : (
            <span className="text-[11px] text-muted">
              Verified offers appear with a Loyalty Perk badge on the map.
            </span>
          )}
          <button
            type="submit"
            className="rounded-xl bg-ink px-5 py-2.5 text-xs font-semibold text-white hover:bg-black"
          >
            Submit Claim
          </button>
        </div>
      </form>
    </div>
  );
}
