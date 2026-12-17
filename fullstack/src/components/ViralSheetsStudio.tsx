"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { CitySlug } from "@/lib/cities";
import type { CityAtlasBundle } from "@/lib/venues-data";
import {
  VIRAL_SHEET_PRESETS,
  buildViralSheet,
  buildViralTweetCopy,
  type CustomSheetFilters,
  type ViralSheetPresetId
} from "@/lib/viral-sheets";
import { BrandLogo } from "./BrandLogo";
import { ThemeToggle } from "./ThemeProvider";
import { ViralSheetCard } from "./ViralSheetCard";

function buildSheetQueryString(
  city: CitySlug,
  preset: ViralSheetPresetId,
  custom: CustomSheetFilters
): string {
  const qs = new URLSearchParams();
  if (preset !== "most-cited") qs.set("preset", preset);
  if (city !== "sydney") qs.set("city", city);
  if (preset === "custom") {
    if (custom.category && custom.category !== "all") {
      qs.set("category", custom.category);
    }
    if (custom.neighborhood && custom.neighborhood !== "all") {
      qs.set("area", custom.neighborhood);
    }
    if (custom.maxWalkMin) qs.set("maxWalk", String(custom.maxWalkMin));
    if (custom.dealsOnly) qs.set("deals", "1");
    if (custom.lateOnly) qs.set("late", "1");
    if (custom.titlePrefix) qs.set("titlePrefix", custom.titlePrefix);
    if (custom.titleAccent) qs.set("titleAccent", custom.titleAccent);
    if (custom.titleSuffix) qs.set("titleSuffix", custom.titleSuffix);
    if (custom.titleLine2) qs.set("titleLine2", custom.titleLine2);
    if (custom.venueIds && custom.venueIds.length > 0) {
      qs.set("ids", custom.venueIds.slice(0, 12).join(","));
    }
  }
  return qs.toString();
}

export function ViralSheetsStudio({
  bundles,
  initialCity,
  initialPreset,
  initialCustomFilters
}: {
  bundles: Record<CitySlug, CityAtlasBundle>;
  initialCity: CitySlug;
  initialPreset: ViralSheetPresetId;
  initialCustomFilters: CustomSheetFilters;
}) {
  const [city, setCity] = useState<CitySlug>(initialCity);
  const [preset, setPreset] = useState<ViralSheetPresetId>(initialPreset);
  const [custom, setCustom] = useState<CustomSheetFilters>(initialCustomFilters);
  const [animateKey, setAnimateKey] = useState(0);
  const [copiedKey, setCopiedKey] = useState<"link" | "copy" | null>(null);
  const [playbookOpen, setPlaybookOpen] = useState(false);

  const activeBundle = bundles[city] || bundles.sydney;

  const diningVenues = useMemo(
    () =>
      activeBundle.venues
        .filter(
          (v) =>
            v.tier !== "hq" &&
            v.tier !== "precinct" &&
            v.business_status !== "CLOSED_PERMANENTLY"
        )
        .sort((a, b) => b.citations - a.citations || a.walk_min - b.walk_min),
    [activeBundle.venues]
  );

  const categories = useMemo(
    () =>
      Array.from(
        new Set(diningVenues.map((v) => v.category).filter(Boolean))
      ).sort(),
    [diningVenues]
  );

  const neighborhoods = useMemo(
    () =>
      Array.from(
        new Set(diningVenues.map((v) => v.neighborhood).filter(Boolean))
      ).sort(),
    [diningVenues]
  );

  const spec = useMemo(
    () => buildViralSheet(preset, activeBundle, custom),
    [preset, activeBundle, custom]
  );

  const queryString = useMemo(
    () => buildSheetQueryString(city, preset, custom),
    [city, preset, custom]
  );

  const shareUrl = useMemo(
    () =>
      `https://wheresgood.food/sheets${queryString ? `?${queryString}` : ""}`,
    [queryString]
  );

  const imageBaseParams = useMemo(() => {
    const qs = new URLSearchParams(queryString);
    qs.set("preset", preset);
    qs.set("city", city);
    return qs.toString();
  }, [queryString, preset, city]);

  const pngDownloadUrl = `/api/sheet-image?${imageBaseParams}&download=1`;
  const pngPreviewUrl = `/api/sheet-image?${imageBaseParams}`;

  const defaultCopy = useMemo(
    () => buildViralTweetCopy(spec, shareUrl),
    [spec, shareUrl]
  );

  const [mainPostDraft, setMainPostDraft] = useState(defaultCopy.mainPost);
  const [selfReplyDraft, setSelfReplyDraft] = useState(defaultCopy.selfReply);

  useEffect(() => {
    setMainPostDraft(defaultCopy.mainPost);
    setSelfReplyDraft(defaultCopy.selfReply);
  }, [defaultCopy.mainPost, defaultCopy.selfReply]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const nextUrl = `/sheets${queryString ? `?${queryString}` : ""}`;
    window.history.replaceState(null, "", nextUrl);
  }, [queryString]);

  const visiblePresets = useMemo(
    () =>
      VIRAL_SHEET_PRESETS.filter(
        (p) => !(city === "melbourne" && p.sydneyOnly)
      ),
    [city]
  );

  const customMatchedCandidates = useMemo(() => {
    if (preset !== "custom") return [];
    const catF = (custom.category || "").toLowerCase();
    const areaF = (custom.neighborhood || "").toLowerCase();
    return diningVenues.filter((v) => {
      if (catF && catF !== "all") {
        const cLow = (v.category || "").toLowerCase();
        const cuLow = (v.cuisine || "").toLowerCase();
        if (cLow !== catF && cuLow !== catF && !cLow.includes(catF)) {
          return false;
        }
      }
      if (areaF && areaF !== "all") {
        if (!(v.neighborhood || "").toLowerCase().includes(areaF)) return false;
      }
      if (custom.maxWalkMin && v.walk_min > custom.maxWalkMin) return false;
      if (custom.dealsOnly && !v.deal) return false;
      if (custom.lateOnly) {
        const hasLateHours = Object.values(v.hours_schedule || {}).some((ranges) =>
          ranges.some((pair) => pair.length >= 2 && pair[1] >= 22)
        );
        if (!hasLateHours && v.category !== "Pubs & Wine Bars") return false;
      }
      return true;
    });
  }, [preset, diningVenues, custom]);

  const handleSelectCity = (nextCity: CitySlug) => {
    setCity(nextCity);
    if (nextCity === "melbourne" && preset === "events") {
      setPreset("most-cited");
    }
    setCustom((prev) => ({ ...prev, venueIds: undefined }));
    setAnimateKey((k) => k + 1);
  };

  const handleSelectPreset = (nextPreset: ViralSheetPresetId) => {
    setPreset(nextPreset);
    setAnimateKey((k) => k + 1);
  };

  const copiedTimerRef = React.useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

  const handleCopyShareLink = async () => {
    try {
      const origin =
        typeof window !== "undefined" && window.location.origin
          ? window.location.origin
          : "https://wheresgood.food";
      const liveUrl = `${origin}/sheets${queryString ? `?${queryString}` : ""}`;
      await navigator.clipboard.writeText(
        origin.includes("localhost") ? shareUrl : liveUrl
      );
      setCopiedKey("link");
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedKey((c) => (c === "link" ? null : c));
      }, 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleCopyXPost = async () => {
    try {
      const combined = `${mainPostDraft.trim()}\n\n--- Self-reply ---\n${selfReplyDraft.trim()}`;
      await navigator.clipboard.writeText(combined);
      setCopiedKey("copy");
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
      copiedTimerRef.current = window.setTimeout(() => {
        copiedTimerRef.current = null;
        setCopiedKey((c) => (c === "copy" ? null : c));
      }, 1800);
    } catch {
      // Ignore clipboard failure
    }
  };

  const xIntentUrl = `https://x.com/intent/tweet?text=${encodeURIComponent(
    mainPostDraft.trim()
  )}`;

  const toggleCustomVenueId = (id: string) => {
    setCustom((prev) => {
      const baseIds =
        prev.venueIds && prev.venueIds.length > 0
          ? prev.venueIds
          : customMatchedCandidates.slice(0, 11).map((v) => v.id);
      const has = baseIds.includes(id);
      const nextIds = has
        ? baseIds.filter((x) => x !== id)
        : [...baseIds, id].slice(0, 12);
      return { ...prev, venueIds: nextIds };
    });
  };

  const selectedIdSet = useMemo(() => {
    if (custom.venueIds && custom.venueIds.length > 0) {
      return new Set(custom.venueIds);
    }
    return new Set(customMatchedCandidates.slice(0, 11).map((v) => v.id));
  }, [custom.venueIds, customMatchedCandidates]);

  return (
    <div className="min-h-screen text-ink pb-14">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-xl focus:bg-surface focus:px-3.5 focus:py-2 focus:text-xs focus:font-semibold focus:text-ink focus:shadow-card focus:ring-2 focus:ring-accent"
      >
        Skip to main content
      </a>
      {/* Top Studio Bar */}
      <header className="sticky top-0 z-30 border-b border-line bg-mist/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-3.5 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex items-center gap-3">
            <Link
              href={city === "melbourne" ? "/melbourne" : "/"}
              className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1.5 rounded-full border border-line-strong bg-surface px-3 py-1.5 text-xs font-semibold text-ink hover:border-ink transition"
            >
              <span aria-hidden="true">←</span>
              <span>Back to Live Atlas</span>
            </Link>
            <BrandLogo size="sm" />
          </div>

          <div className="flex items-center gap-2">
            <div
              role="group"
              aria-label="Select city for cheat sheet"
              className="inline-flex items-center rounded-full border border-line-strong bg-surface p-0.5 shadow-pill"
            >
              {(["sydney", "melbourne"] as CitySlug[]).map((c) => {
                const active = city === c;
                return (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectCity(c)}
                    className={`min-h-[44px] sm:min-h-[32px] rounded-full px-3 py-1 text-xs font-bold transition ${
                      active
                        ? "bg-ink text-white"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    {c === "sydney" ? "Sydney" : "Melbourne"}
                  </button>
                );
              })}
            </div>
            <ThemeToggle />
            <span className="hidden sm:inline-flex items-center rounded-full border border-matcha-border bg-matcha-soft px-2.5 py-1 text-[11px] font-bold text-matcha-ink">
              Viral Cheat-Sheet Studio
            </span>
          </div>
        </div>

        {/* Preset Switcher Pill Bar */}
        <div className="mx-auto max-w-7xl px-3.5 sm:px-6 pb-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {visiblePresets.map((p) => {
            const active = preset === p.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectPreset(p.id)}
                className={`btn-press min-h-[44px] sm:min-h-[32px] shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-ink text-white border-ink shadow-sm"
                    : "bg-surface text-muted border-line-strong hover:border-ink hover:text-ink"
                }`}
              >
                {p.shortLabel}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={preset === "custom"}
            onClick={() => handleSelectPreset("custom")}
            className={`btn-press min-h-[44px] sm:min-h-[32px] shrink-0 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition ${
              preset === "custom"
                ? "bg-accent text-white border-accent shadow-sm"
                : "bg-accent-soft text-accent-ink border-accent/35 hover:border-accent"
            }`}
          >
            + Custom Builder
          </button>
        </div>
      </header>

      {/* Main Two-Column Studio */}
      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto max-w-7xl px-3.5 sm:px-6 py-5 sm:py-7 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start focus:outline-none"
      >
        <h1 className="sr-only">
          wheresgood.food Viral Cheat-Sheets Studio
        </h1>
        {/* Left: Live Editorial Card Preview Stage */}
        <section className="lg:col-span-7 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-surface border border-line px-2.5 py-1 font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
                4:5 X Card · 1080×1350 PNG
              </span>
              <span className="text-xs text-muted">
                {spec.rowCount} curated picks · click any row to inspect
              </span>
            </div>
            <button
              type="button"
              onClick={() => setAnimateKey((k) => k + 1)}
              className="btn-press min-h-[44px] sm:min-h-[32px] rounded-full border border-line-strong bg-surface px-3 py-1 text-xs font-semibold text-ink hover:border-ink"
            >
              <span aria-hidden="true">↻</span> Replay Animation
            </button>
          </div>

          <div className="rounded-[32px] bg-[#E5EAE6]/65 dark:bg-subtle/80 border border-line/80 p-3 sm:p-6">
            <ViralSheetCard
              spec={spec}
              interactive={true}
              animateKey={animateKey}
            />
          </div>
        </section>

        {/* Right: Controls, Export & X Copy Rail */}
        <aside aria-label="Viral sheet controls" className="lg:col-span-5 space-y-4">
          {/* Export & Share Card */}
          <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-card space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="font-display font-bold text-lg text-ink leading-tight">
                  Share &amp; Export Pack
                </h2>
                <p className="text-xs text-muted mt-0.5">
                  Server-rendered 1080×1350 PNG + link-free X hook &amp; self-reply.
                </p>
              </div>
              <a
                href={pngPreviewUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[44px] sm:min-h-[34px] items-center gap-1 text-[11px] font-semibold text-accent-ink hover:underline shrink-0"
              >
                <span>Open PNG</span>
                <span aria-hidden="true">↗</span>
              </a>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <a
                href={pngDownloadUrl}
                download={`wheresgood-${spec.id}-${city}.png`}
                className="btn-press min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-ink px-4 py-2.5 text-xs font-bold text-white hover:bg-ink-2"
              >
                <span aria-hidden="true">↓</span>
                <span>Download PNG (1080×1350)</span>
              </a>
              <button
                type="button"
                onClick={handleCopyShareLink}
                className="btn-press min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-line-strong bg-subtle px-4 py-2.5 text-xs font-bold text-ink hover:border-ink"
              >
                {copiedKey === "link" ? (
                  <>
                    <span aria-hidden="true">✓</span>
                    <span>Share Link Copied</span>
                  </>
                ) : (
                  "Copy Share Link"
                )}
              </button>
              <button
                type="button"
                onClick={handleCopyXPost}
                className="btn-press min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-matcha-border bg-matcha-soft px-4 py-2.5 text-xs font-bold text-matcha-ink hover:border-matcha"
              >
                {copiedKey === "copy" ? (
                  <>
                    <span aria-hidden="true">✓</span>
                    <span>Post + Reply Copied</span>
                  </>
                ) : (
                  "Copy X Post + Self-Reply"
                )}
              </button>
              <a
                href={xIntentUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-press min-h-[44px] sm:min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-accent/35 bg-accent-soft px-4 py-2.5 text-xs font-bold text-accent-ink hover:border-accent"
              >
                <span>Post on X</span>
                <span aria-hidden="true">↗</span>
              </a>
            </div>
            <span role="status" aria-live="polite" className="sr-only">
              {copiedKey === "link"
                ? "Share link copied to clipboard."
                : copiedKey === "copy"
                  ? "X post and self-reply copied to clipboard."
                  : ""}
            </span>

            {/* Editable X Copy Preview */}
            <div className="space-y-2.5 pt-1 border-t border-line/70">
              <div>
                <label
                  htmlFor="sheet-x-main"
                  className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1"
                >
                  Main Post (keep link-free for X reach)
                </label>
                <textarea
                  id="sheet-x-main"
                  rows={3}
                  value={mainPostDraft}
                  onChange={(e) => setMainPostDraft(e.target.value)}
                  className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink leading-relaxed focus:outline-none focus:border-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                />
              </div>

              <div>
                <label
                  htmlFor="sheet-x-reply"
                  className="block text-[11px] font-bold uppercase tracking-wider text-muted mb-1"
                >
                  Immediate Self-Reply (interactive atlas link)
                </label>
                <textarea
                  id="sheet-x-reply"
                  rows={2}
                  value={selfReplyDraft}
                  onChange={(e) => setSelfReplyDraft(e.target.value)}
                  className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink leading-relaxed focus:outline-none focus:border-ink focus-visible:ring-2 focus-visible:ring-accent focus-visible:ring-offset-2"
                />
              </div>

              <div className="rounded-xl bg-subtle border border-line/80 px-3 py-2">
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted">
                  Alt Debate Hook:
                </span>
                <p className="text-[11.5px] text-ink mt-0.5 leading-snug">
                  {defaultCopy.altHook}
                </p>
              </div>
            </div>
          </div>

          {/* Custom Builder Panel */}
          {preset === "custom" && (
            <div className="rounded-2xl border border-line bg-surface p-4 sm:p-5 shadow-card space-y-3.5">
              <div>
                <h2 className="font-display font-bold text-base text-ink">
                  Custom Cheat-Sheet Builder
                </h2>
                <p className="text-xs text-muted">
                  Filter spots and customize your headline — URL updates live.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="sheet-custom-prefix"
                    className="block text-[10.5px] font-bold uppercase text-muted mb-1"
                  >
                    Prefix
                  </label>
                  <input
                    id="sheet-custom-prefix"
                    type="text"
                    maxLength={24}
                    placeholder="Every "
                    value={custom.titlePrefix ?? ""}
                    onChange={(e) =>
                      setCustom((p) => ({ ...p, titlePrefix: e.target.value }))
                    }
                    className="w-full rounded-lg border border-line-strong bg-subtle px-2.5 py-1.5 text-base sm:text-xs text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sheet-custom-accent"
                    className="block text-[10.5px] font-bold uppercase text-muted mb-1"
                  >
                    *Italic Accent*
                  </label>
                  <input
                    id="sheet-custom-accent"
                    type="text"
                    maxLength={24}
                    placeholder="Ramen"
                    value={custom.titleAccent ?? ""}
                    onChange={(e) =>
                      setCustom((p) => ({ ...p, titleAccent: e.target.value }))
                    }
                    className="w-full rounded-lg border border-line-strong bg-subtle px-2.5 py-1.5 text-base sm:text-xs text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sheet-custom-suffix"
                    className="block text-[10.5px] font-bold uppercase text-muted mb-1"
                  >
                    Suffix
                  </label>
                  <input
                    id="sheet-custom-suffix"
                    type="text"
                    maxLength={24}
                    placeholder=" Spot"
                    value={custom.titleSuffix ?? ""}
                    onChange={(e) =>
                      setCustom((p) => ({ ...p, titleSuffix: e.target.value }))
                    }
                    className="w-full rounded-lg border border-line-strong bg-subtle px-2.5 py-1.5 text-base sm:text-xs text-ink"
                  />
                </div>
                <div>
                  <label
                    htmlFor="sheet-custom-line2"
                    className="block text-[10.5px] font-bold uppercase text-muted mb-1"
                  >
                    Line 2
                  </label>
                  <input
                    id="sheet-custom-line2"
                    type="text"
                    maxLength={34}
                    placeholder="Near ICC Sydney"
                    value={custom.titleLine2 ?? ""}
                    onChange={(e) =>
                      setCustom((p) => ({ ...p, titleLine2: e.target.value }))
                    }
                    className="w-full rounded-lg border border-line-strong bg-subtle px-2.5 py-1.5 text-base sm:text-xs text-ink"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label
                    htmlFor="sheet-custom-category"
                    className="block text-[10.5px] font-bold uppercase text-muted mb-1"
                  >
                    Category
                  </label>
                  <select
                    id="sheet-custom-category"
                    value={custom.category || "all"}
                    onChange={(e) =>
                      setCustom((p) => ({
                        ...p,
                        category:
                          e.target.value === "all" ? undefined : e.target.value,
                        venueIds: undefined
                      }))
                    }
                    className="w-full rounded-lg border border-line-strong bg-subtle px-2.5 py-1.5 text-base sm:text-xs text-ink"
                  >
                    <option value="all">All categories</option>
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="sheet-custom-neighborhood"
                    className="block text-[10.5px] font-bold uppercase text-muted mb-1"
                  >
                    Neighborhood
                  </label>
                  <select
                    id="sheet-custom-neighborhood"
                    value={custom.neighborhood || "all"}
                    onChange={(e) =>
                      setCustom((p) => ({
                        ...p,
                        neighborhood:
                          e.target.value === "all" ? undefined : e.target.value,
                        venueIds: undefined
                      }))
                    }
                    className="w-full rounded-lg border border-line-strong bg-subtle px-2.5 py-1.5 text-base sm:text-xs text-ink"
                  >
                    <option value="all">All areas</option>
                    {neighborhoods.map((area) => (
                      <option key={area} value={area}>
                        {area}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <span className="block text-[10.5px] font-bold uppercase text-muted mb-1.5">
                  Max Walk from {city === "melbourne" ? "CBD Hub" : "ICC Sydney"}
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    { label: "≤ 10m", value: 10 },
                    { label: "≤ 15m", value: 15 },
                    { label: "≤ 25m", value: 25 },
                    { label: "Any walk", value: null }
                  ].map((opt) => {
                    const active = (custom.maxWalkMin ?? null) === opt.value;
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          setCustom((p) => ({
                            ...p,
                            maxWalkMin: opt.value,
                            venueIds: undefined
                          }))
                        }
                        className={`min-h-[44px] sm:min-h-[34px] rounded-full border px-3 py-1 text-xs font-semibold transition ${
                          active
                            ? "bg-ink text-white border-ink"
                            : "bg-subtle text-muted border-line hover:text-ink"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="flex flex-wrap gap-3 pt-1">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(custom.dealsOnly)}
                    onChange={(e) =>
                      setCustom((p) => ({
                        ...p,
                        dealsOnly: e.target.checked,
                        venueIds: undefined
                      }))
                    }
                    className="rounded border-line"
                  />
                  <span>50% Off / Deals only</span>
                </label>

                <label className="inline-flex items-center gap-2 text-xs font-semibold text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(custom.lateOnly)}
                    onChange={(e) =>
                      setCustom((p) => ({
                        ...p,
                        lateOnly: e.target.checked,
                        venueIds: undefined
                      }))
                    }
                    className="rounded border-line"
                  />
                  <span>Late-night only</span>
                </label>
              </div>

              {/* Spot picker list */}
              <div className="pt-2 border-t border-line/70">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-[10.5px] font-bold uppercase text-muted">
                    Included Spots ({selectedIdSet.size}/12 max)
                  </span>
                  {custom.venueIds && (
                    <button
                      type="button"
                      onClick={() =>
                        setCustom((p) => ({ ...p, venueIds: undefined }))
                      }
                      className="text-[11px] font-semibold text-accent-ink hover:underline"
                    >
                      Reset auto-picks
                    </button>
                  )}
                </div>
                <div className="max-h-48 overflow-y-auto space-y-1 pr-1">
                  {customMatchedCandidates.slice(0, 24).map((v) => {
                    const checked = selectedIdSet.has(v.id);
                    return (
                      <label
                        key={v.id}
                        className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-xs hover:bg-subtle cursor-pointer"
                      >
                        <span className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleCustomVenueId(v.id)}
                          />
                          <span className="font-semibold text-ink truncate">
                            {v.name}
                          </span>
                        </span>
                        <span className="text-[11px] text-muted tabular shrink-0">
                          {v.walk_min}m · {v.citations}×
                        </span>
                      </label>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Collapsible NeurIPS Week Drop Playbook */}
          <div className="rounded-2xl border border-line bg-surface overflow-hidden shadow-card">
            <h2 className="font-display font-bold text-sm text-ink">
              <button
                type="button"
                aria-expanded={playbookOpen}
                onClick={() => setPlaybookOpen((o) => !o)}
                className="w-full min-h-[44px] px-4 sm:px-5 py-3.5 flex items-center justify-between text-left hover:bg-subtle/60 transition"
              >
                <span className="block">
                  <span className="block font-display font-bold text-sm text-ink">
                    NeurIPS Week 5-Drop Playbook
                  </span>
                  <span className="block font-sans font-normal text-[11.5px] text-muted">
                    Switch between all 5 viral angles + posting timing formula
                  </span>
                </span>
                <span className="font-sans text-xs font-bold text-muted shrink-0">
                  {playbookOpen ? "Hide ▲" : "Show ▼"}
                </span>
              </button>
            </h2>

            {playbookOpen && (
              <div className="px-4 sm:px-5 pb-4 pt-1 space-y-2 border-t border-line/70">
                {visiblePresets.map((item, idx) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectPreset(item.id)}
                    className={`w-full text-left rounded-xl border px-3 py-2 transition ${
                      preset === item.id
                        ? "border-ink bg-subtle"
                        : "border-line/80 bg-surface hover:border-ink/60"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-ink">
                        0{idx + 1}. {item.hookLabel}
                      </span>
                      <span className="text-[10.5px] font-semibold text-accent-ink">
                        Load →
                      </span>
                    </div>
                    <p className="text-[11px] text-muted mt-0.5 leading-snug">
                      {item.description}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </div>
        </aside>
      </main>
    </div>
  );
}
