"use client";

import React, { useState } from "react";
import type { SnapshotItem, TableMatchProfile, Venue } from "@/lib/types";
import { HOST_REFERRAL_LABEL, getDealReferralUrl } from "@/lib/referrals";
import { CreatorAvatar } from "./CreatorAvatar";
import { CuisineIcon } from "./CuisineIcon";

export function CuratorsView({
  venues,
  onSelectCreator
}: {
  venues: Venue[];
  onSelectCreator: (handle: string) => void;
}) {
  const byCreator = new Map<
    string,
    {
      handle: string;
      platform: "x" | "tiktok" | "instagram";
      venues: Venue[];
    }
  >();

  venues.forEach((v) => {
    v.handles.forEach((h) => {
      const existing = byCreator.get(h.handle) || {
        handle: h.handle,
        platform: "x" as const,
        venues: []
      };
      if (!existing.venues.some((x) => x.id === v.id)) {
        existing.venues.push(v);
      }
      byCreator.set(h.handle, existing);
    });
  });

  const sorted = Array.from(byCreator.values()).sort(
    (a, b) => b.venues.length - a.venues.length
  );

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-line bg-white p-5 shadow-card">
        <span className="text-[11px] font-bold uppercase tracking-wider text-rose-maple">
          Filter By Person
        </span>
        <h2 className="mt-1 text-xl font-bold text-ink">
          NeurIPS &amp; Sydney Food Recommenders ({sorted.length})
        </h2>
        <p className="mt-1 text-xs text-muted">
          Click any recommender below to isolate their exact Sydney picks on the map and directory. Profile photos resolve live from X via Unavatar with clean fallbacks.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {sorted.map((c) => (
          <button
            key={c.handle}
            type="button"
            onClick={() => onSelectCreator(c.handle)}
            className="text-left rounded-2xl border border-line bg-white p-4 shadow-card hover:border-ink/40 hover:-translate-y-0.5 transition flex flex-col justify-between gap-3"
          >
            <div className="flex items-center gap-3">
              <CreatorAvatar handle={c.handle} platform={c.platform} size="lg" />
              <div className="min-w-0">
                <div className="font-bold text-sm text-ink truncate">{c.handle}</div>
                <div className="text-xs text-muted">
                  {c.venues.length} Sydney recommendation{c.venues.length > 1 ? "s" : ""}
                </div>
              </div>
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
          </button>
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
    try {
      await fetch("/api/snapshots", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item)
      });
    } catch {
      // Optimistic local state
    }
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
            Candid food photos and table moments dropped by NeurIPS diners across Sydney. Tap any snapshot to open the exact venue card, reviews, and walking route.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowDrop((v) => !v)}
          className="rounded-full bg-rose-maple px-4 py-2 text-xs font-semibold text-white hover:opacity-95"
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs"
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
            <span className="font-semibold text-ink">Photo URL (optional if venue has cover)</span>
            <input
              type="url"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs"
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs"
            />
          </label>
          <div className="sm:col-span-2 flex justify-end">
            <button
              type="submit"
              className="rounded-full bg-ink px-5 py-2 text-xs font-semibold text-white"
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
  const [selectedCuisines, setSelectedCuisines] = useState<string[]>([
    "Coffee & Brunch",
    "Malaysian & SE Asian"
  ]);
  const [timeWindow, setTimeWindow] = useState("Tue Dec 8 · 6:30 PM Dinner");
  const [groupSize, setGroupSize] = useState(4);
  const [budgetTier, setBudgetTier] = useState<"$" | "$$" | "$$$">("$$");
  const [vibeNote, setVibeNote] = useState("");
  const [joinedNotice, setJoinedNotice] = useState(false);

  const toggleCuisine = (c: string) => {
    setSelectedCuisines((prev) =>
      prev.includes(c) ? prev.filter((x) => x !== c) : [...prev.slice(0, 2), c]
    );
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selectedCuisines.length === 0) return;
    const item: TableMatchProfile = {
      id: `match-${Date.now()}`,
      displayName: userDisplayName || "You",
      handle: `@${(userDisplayName || "researcher").toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      preferredCuisines: selectedCuisines,
      timeWindow,
      groupSize,
      budgetTier,
      vibeNote:
        vibeNote.trim() || "Down for great food and relaxed NeurIPS conversation.",
      neuripsTrack: "Verified Attendee"
    };
    try {
      await fetch("/api/matches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(item)
      });
    } catch {
      // Local optimistic update
    }
    onJoinMatch(item);
    setJoinedNotice(true);
    setVibeNote("");
  };

  return (
    <div className="space-y-5">
      {/* Checkmate-inspired Quiet Minimalist Banner */}
      <div className="rounded-2xl border border-line bg-white p-6 shadow-card">
        <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium text-muted">
          <span>Quiet by design</span>
          <span>·</span>
          <span>Activity first</span>
          <span>·</span>
          <span>Small 4-person tables</span>
        </div>
        <h2 className="mt-2 text-2xl font-bold tracking-tight text-ink">
          Table Match
        </h2>
        <p className="mt-1 text-xs text-muted max-w-xl leading-relaxed">
          Inspired by LA Chess Club &amp; Checkmate: skip awkward networking mixers. Pick the cuisines and dinner window you actually want, and get grouped with 3 other NeurIPS attendees heading to the same neighbourhood.
        </p>

        <form onSubmit={handleJoin} className="mt-5 space-y-4">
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

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Time Window</span>
              <select
                value={timeWindow}
                onChange={(e) => setTimeWindow(e.target.value)}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs"
              >
                <option>Mon Dec 7 · 8:00 AM Coffee Walk</option>
                <option>Mon Dec 7 · 7:00 PM Dinner</option>
                <option>Tue Dec 8 · 6:30 PM Dinner</option>
                <option>Wed Dec 9 · 12:30 PM Lunch Walk</option>
                <option>Thu Dec 10 · 7:30 PM Late Dinner</option>
                <option>Fri Dec 11 · 5:30 PM Early First Table</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Table Size</span>
              <select
                value={groupSize}
                onChange={(e) => setGroupSize(Number(e.target.value))}
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs"
              >
                <option value={2}>2 people (1-on-1)</option>
                <option value={4}>4 people (Ideal First Table)</option>
                <option value={6}>6 people (Banquet)</option>
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Budget</span>
              <select
                value={budgetTier}
                onChange={(e) =>
                  setBudgetTier(e.target.value as "$" | "$$" | "$$$")
                }
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs"
              >
                <option value="$">$ Casual ($15-30)</option>
                <option value="$$">$$ Mid-range ($35-70)</option>
                <option value="$$$">$$$ Splurge / Steak ($80+)</option>
              </select>
            </label>
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={vibeNote}
              onChange={(e) => setVibeNote(e.target.value)}
              placeholder="Optional note (e.g. Working on post-training, down for spicy laksa or Bistecca)"
              className="flex-1 rounded-xl border border-line bg-paper px-3.5 py-2.5 text-xs text-ink"
            />
            <button
              type="submit"
              className="rounded-xl bg-ink px-5 py-2.5 text-xs font-semibold text-white hover:bg-black"
            >
              Join Table Match Pool
            </button>
          </div>

          {joinedNotice && (
            <p className="text-xs font-semibold text-sage">
              You are in the Table Match pool. Once Supabase Auth is connected, matching diners see your card live across devices.
            </p>
          )}
        </form>
      </div>

      {/* Active Pool */}
      <div className="space-y-3">
        <h3 className="text-sm font-bold text-ink">
          Active Table Match Requests ({matches.length})
        </h3>
        {matches.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-line bg-white/60 p-8 text-center text-xs text-muted">
            No live match cards yet. Zero fake profiles are seeded here. Submit your dining window above to open the first match pool.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {matches.map((m) => (
              <div
                key={m.id}
                className="rounded-2xl border border-line bg-white p-4 shadow-card space-y-2"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-ink">{m.displayName}</span>
                  <span className="font-mono text-rose-maple">{m.timeWindow}</span>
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
                    {m.groupSize} seats · {m.budgetTier}
                  </span>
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
  onOpenVenue,
  onHostAtVenue
}: {
  venues: Venue[];
  onOpenVenue: (v: Venue) => void;
  onHostAtVenue: (v: Venue) => void;
}) {
  const dealVenues = venues.filter((v) => Boolean(v.deal));
  const [venueId, setVenueId] = useState(venues[1]?.id || "single-o");
  const [ownerEmail, setOwnerEmail] = useState("");
  const [contactName, setContactName] = useState("");
  const [couponTitle, setCouponTitle] = useState("");
  const [couponCode, setCouponCode] = useState("NEURIPS26");
  const [submitted, setSubmitted] = useState(false);

  const handleClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await fetch("/api/claims", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          venueId,
          ownerEmail,
          contactName,
          couponTitle,
          couponCode
        })
      });
    } catch {
      // Safe fallback
    }
    setSubmitted(true);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-5 shadow-card space-y-2">
        <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-900">
          Verified EatClub &amp; First Table Partners
        </span>
        <h2 className="text-xl font-bold text-ink">
          50% Off First Table &amp; Off-Peak EatClub Deals in Sydney
        </h2>
        <p className="text-xs text-emerald-950/90 max-w-2xl leading-relaxed">
          All deal links below route through the platform&apos;s configurable EatClub &amp; First Table referral URLs. Hosts can also reserve a 2-to-4-person First Table under their own account and invite NeurIPS diners to join the table in Meetups.
        </p>
        <div className="pt-2 flex flex-wrap gap-2">
          <a
            href={getDealReferralUrl("first_table")}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl bg-sage px-4 py-2 text-xs font-semibold text-white"
          >
            Open First Table Sydney · {HOST_REFERRAL_LABEL}
          </a>
          <a
            href={getDealReferralUrl("eatclub")}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-xl border border-emerald-300 bg-white px-4 py-2 text-xs font-semibold text-emerald-900"
          >
            Open EatClub Sydney · {HOST_REFERRAL_LABEL}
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
              {v.deal?.platforms.map((p) => (
                <a
                  key={p}
                  href={getDealReferralUrl(p, v.name)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="rounded-xl bg-sage px-3 py-1.5 text-xs font-semibold text-white"
                >
                  {p === "first_table" ? "Book First Table" : "Book EatClub"}
                </a>
              ))}
              <button
                type="button"
                onClick={() => onHostAtVenue(v)}
                className="rounded-xl border border-line bg-paper px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink"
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs"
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs"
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs"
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
                className="flex-1 rounded-xl border border-line bg-paper px-3 py-2 text-xs"
              />
              <input
                type="text"
                required
                value={couponCode}
                onChange={(e) => setCouponCode(e.target.value)}
                className="w-28 rounded-xl border border-line bg-paper px-3 py-2 text-xs font-mono uppercase"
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
            className="rounded-xl bg-ink px-5 py-2 text-xs font-semibold text-white hover:bg-black"
          >
            Submit Claim
          </button>
        </div>
      </form>
    </div>
  );
}
