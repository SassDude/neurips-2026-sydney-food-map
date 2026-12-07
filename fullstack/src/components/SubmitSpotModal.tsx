"use client";

import React, { useEffect, useState } from "react";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import type { UserProfile } from "@/lib/types";
import { ModalShell } from "./ModalShell";

const CUISINE_OPTIONS = [
  "Coffee & Brunch",
  "Bakery & Croissants",
  "Japanese",
  "Chinese & Cantonese",
  "Korean",
  "Malaysian & SE Asian",
  "Vietnamese",
  "Steakhouse & Grill",
  "Seafood & Oysters",
  "French & Italian",
  "Gelato & Desserts",
  "Pubs & Wine Bars",
  "Burgers & Casual",
  "Modern Australian"
];

export interface SubmitSpotPrefill {
  city?: CitySlug;
  name?: string;
  neighborhood?: string;
  address?: string;
  lat?: number;
  lng?: number;
  tips?: string;
  sourceUrl?: string;
}

export function SubmitSpotModal({
  open,
  activeCity = "sydney",
  onClose,
  user,
  onOpenAuth,
  onSubmitSpot,
  prefill
}: {
  open: boolean;
  activeCity?: CitySlug;
  onClose: () => void;
  user: UserProfile | null;
  onOpenAuth: () => void;
  onSubmitSpot: (spot: {
    city: CitySlug;
    name: string;
    neighborhood: string;
    cuisine: string;
    address: string;
    lat: number;
    lng: number;
    price: string;
    tips: string;
    instagramHandle?: string;
    sourceUrl?: string;
  }) => Promise<void>;
  prefill?: SubmitSpotPrefill | null;
}) {
  const [selectedCity, setSelectedCity] = useState<CitySlug>(activeCity);
  const cfg = CITY_CONFIGS[selectedCity];
  const [name, setName] = useState("");
  const [neighborhood, setNeighborhood] = useState(
    activeCity === "melbourne" ? "Fitzroy" : "Surry Hills"
  );
  const [cuisine, setCuisine] = useState("Coffee & Brunch");
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState<number>(CITY_CONFIGS[activeCity].center.lat);
  const [lng, setLng] = useState<number>(CITY_CONFIGS[activeCity].center.lng);
  const [geocoded, setGeocoded] = useState(false);
  const [price, setPrice] = useState("$$");
  const [tips, setTips] = useState("");
  const [ig, setIg] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [geoBusy, setGeoBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      setSelectedCity(activeCity);
      setName("");
      setNeighborhood(activeCity === "melbourne" ? "Fitzroy" : "Surry Hills");
      setCuisine("Coffee & Brunch");
      setAddress("");
      setLat(CITY_CONFIGS[activeCity].center.lat);
      setLng(CITY_CONFIGS[activeCity].center.lng);
      setGeocoded(false);
      setPrice("$$");
      setTips("");
      setIg("");
      setSourceUrl("");
      setBusy(false);
      setGeoBusy(false);
      setMsg(null);
      return;
    }

    const targetCity = prefill?.city || activeCity;
    setSelectedCity(targetCity);
    setLat(CITY_CONFIGS[targetCity].center.lat);
    setLng(CITY_CONFIGS[targetCity].center.lng);
    setNeighborhood(targetCity === "melbourne" ? "Fitzroy" : "Surry Hills");
    setGeocoded(false);
    setMsg(null);

    if (!prefill) return;
    if (prefill.name) setName(prefill.name);
    if (prefill.neighborhood) setNeighborhood(prefill.neighborhood);
    if (prefill.address) setAddress(prefill.address);
    if (prefill.tips) setTips(prefill.tips);
    if (prefill.sourceUrl) setSourceUrl(prefill.sourceUrl);
    if (
      typeof prefill.lat === "number" &&
      typeof prefill.lng === "number" &&
      Number.isFinite(prefill.lat) &&
      Number.isFinite(prefill.lng)
    ) {
      setLat(prefill.lat);
      setLng(prefill.lng);
      setGeocoded(true);
    }
  }, [open, activeCity, prefill]);

  const handleCitySelect = (next: CitySlug) => {
    setSelectedCity(next);
    setLat(CITY_CONFIGS[next].center.lat);
    setLng(CITY_CONFIGS[next].center.lng);
    setNeighborhood(next === "melbourne" ? "Fitzroy" : "Surry Hills");
    setGeocoded(false);
    setMsg(null);
  };

  const inCityBounds = (testLat: unknown, testLng: unknown): testLat is number => {
    if (typeof testLat !== "number" || typeof testLng !== "number") return false;
    if (!Number.isFinite(testLat) || !Number.isFinite(testLng)) return false;
    const b = CITY_CONFIGS[selectedCity].bounds;
    return (
      testLat >= b.minLat - 0.1 &&
      testLat <= b.maxLat + 0.1 &&
      testLng >= b.minLng - 0.1 &&
      testLng <= b.maxLng + 0.1
    );
  };

  const handleGeocode = async () => {
    const query = `${name.trim()} ${address.trim() || neighborhood.trim()} ${cfg.name} Australia`;
    if (query.trim().length < 5) return;
    setGeoBusy(true);
    setMsg(null);
    try {
      const resp = await fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=${cfg.center.lat}&lon=${cfg.center.lng}&limit=1`
      );
      if (resp.ok) {
        const json = (await resp.json()) as {
          features?: Array<{
            geometry: { coordinates: [number, number] };
            properties: {
              street?: string;
              housenumber?: string;
              suburb?: string;
              city?: string;
            };
          }>;
        };
        const feat = json.features?.[0];
        if (feat) {
          const [gLng, gLat] = feat.geometry.coordinates || [];
          if (inCityBounds(gLat, gLng)) {
            setLat(gLat);
            setLng(gLng);
            setGeocoded(true);
            const p = feat.properties || {};
            const addr = [
              [p.housenumber, p.street].filter(Boolean).join(" "),
              p.suburb || p.city || neighborhood
            ]
              .filter(Boolean)
              .join(", ");
            if (addr && !address.trim()) setAddress(addr);
            if (p.suburb) setNeighborhood(p.suburb);
            setMsg(`Pinned exact ${cfg.name} coordinates (${gLat.toFixed(4)}, ${gLng.toFixed(4)}).`);
            setGeoBusy(false);
            return;
          }
        }
      }
      setMsg(`Could not auto-locate exact street; using ${cfg.name} neighborhood pin.`);
    } catch {
      setMsg(`Geocoder unavailable right now; using ${cfg.name} neighborhood pin.`);
    } finally {
      setGeoBusy(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) {
      onClose();
      onOpenAuth();
      return;
    }
    if (name.trim().length < 2) return;
    setBusy(true);
    setMsg(null);
    try {
      let finalLat = lat;
      let finalLng = lng;
      let finalAddress = address.trim() || `${neighborhood.trim()}, ${cfg.defaultAddress}`;

      if (!geocoded) {
        try {
          const q = `${name.trim()} ${neighborhood.trim()} ${cfg.name} Australia`;
          const resp = await fetch(
            `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=${cfg.center.lat}&lon=${cfg.center.lng}&limit=1`
          );
          if (resp.ok) {
            const json = (await resp.json()) as {
              features?: Array<{
                geometry: { coordinates: [number, number] };
                properties: { street?: string; suburb?: string };
              }>;
            };
            const feat = json.features?.[0];
            if (feat) {
              const [gLng, gLat] = feat.geometry.coordinates || [];
              if (inCityBounds(gLat, gLng)) {
                finalLat = gLat;
                finalLng = gLng;
                if (!address.trim() && feat.properties?.street) {
                  finalAddress = `${feat.properties.street}, ${feat.properties.suburb || neighborhood}`;
                }
              }
            }
          }
        } catch {
          // Safe fallback to anchor coords
        }
      }

      await onSubmitSpot({
        city: selectedCity,
        name: name.trim(),
        neighborhood: neighborhood.trim() || cfg.defaultNeighborhood,
        cuisine,
        address: finalAddress,
        lat: finalLat,
        lng: finalLng,
        price,
        tips: tips.trim() || "Added by the wheresgood.food community.",
        instagramHandle: ig.trim() || undefined,
        sourceUrl: sourceUrl.trim() || undefined
      });
      setName("");
      setAddress("");
      setTips("");
      setIg("");
      setSourceUrl("");
      setGeocoded(false);
      onClose();
    } catch (err) {
      setMsg(
        err instanceof Error ? err.message : "Could not submit spot right now."
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      ariaLabel={`Submit a missing ${cfg.name} spot`}
      layer="priority"
      placement="center"
      dismissDisabled={busy}
      backdropClassName="bg-ink/55 dark:bg-black/70 sm:bg-ink/45 sm:dark:bg-black/70 sm:backdrop-blur-[3px]"
    >
      {({ maxCardHeight, handleClose }) => (
        <div
          style={
            maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
          }
          className="anim-modal-fade relative z-10 flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-float"
        >
          <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
            <div>
              <span className="font-display text-lg font-bold tracking-tight text-ink">
                wheresgood<span className="text-accent">.food</span>
              </span>
              <h2 className="font-display text-lg font-bold text-ink mt-0.5">
                Submit a Missing {cfg.name} Spot
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Suggest a restaurant, cafe, or bar for moderator review on the {cfg.name} map.
              </p>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full border border-line bg-surface text-lg leading-none text-ink cursor-pointer touch-manipulation hover:bg-subtle active:scale-95"
            >
              ×
            </button>
          </div>

          <div
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-5 sm:px-6 sm:pb-6 space-y-4 [-webkit-overflow-scrolling:touch]"
          >
        {!user ? (
          <div className="rounded-xl border border-line bg-subtle p-4 space-y-2.5">
            <p className="text-xs text-ink font-medium">
              Sign in to submit a spot for wheresgood.food review (takes 10 seconds and keeps the map spam-free).
            </p>
            <button
              type="button"
              onClick={() => {
                handleClose();
                onOpenAuth();
              }}
              className="btn-press cursor-pointer touch-manipulation rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
            >
              Sign In to Add Spot
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-subtle p-2">
              <span className="text-xs font-semibold text-ink pl-1">City</span>
              <div className="flex gap-1.5">
                {(["sydney", "melbourne"] as CitySlug[]).map((slug) => (
                  <button
                    key={slug}
                    type="button"
                    onClick={() => handleCitySelect(slug)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      selectedCity === slug
                        ? "bg-ink text-white"
                        : "bg-surface text-muted hover:text-ink border border-line"
                    }`}
                  >
                    {CITY_CONFIGS[slug].name}
                  </button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Spot Name *</span>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={90}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    selectedCity === "melbourne"
                      ? "e.g. Gimlet at Cavendish House"
                      : "e.g. Ragazzi Wine and Pasta"
                  }
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Neighborhood *</span>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={neighborhood}
                  onChange={(e) => setNeighborhood(e.target.value)}
                  placeholder={
                    selectedCity === "melbourne"
                      ? "e.g. Melbourne CBD, Fitzroy, Collingwood"
                      : "e.g. Sydney CBD, Surry Hills, Newtown"
                  }
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Cuisine</span>
                <select
                  value={cuisine}
                  onChange={(e) => setCuisine(e.target.value)}
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                >
                  {CUISINE_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Price Tier</span>
                <select
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                >
                  <option value="$">$ (Under $25)</option>
                  <option value="$$">$$ ($25 - $60)</option>
                  <option value="$$$">$$$ ($60 - $120)</option>
                  <option value="$$$$">$$$$ ($120+)</option>
                </select>
              </label>
            </div>

            <div className="space-y-1 text-xs">
              <span className="font-semibold text-ink">Street Address (optional)</span>
              <div className="flex gap-2">
                <input
                  type="text"
                  maxLength={140}
                  value={address}
                  onChange={(e) => {
                    setAddress(e.target.value);
                    setGeocoded(false);
                  }}
                  placeholder={
                    selectedCity === "melbourne"
                      ? "e.g. 33 Russell St, Melbourne VIC"
                      : "e.g. 2-6 Angel Pl, Sydney NSW"
                  }
                  className="flex-1 rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                />
                <button
                  type="button"
                  onClick={handleGeocode}
                  disabled={geoBusy || !name.trim()}
                  className="btn-press rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50 shrink-0"
                >
                  {geoBusy ? "Pinning..." : "Auto-Pin Map"}
                </button>
              </div>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">What to order / Why it&apos;s good *</span>
              <textarea
                required
                rows={2}
                maxLength={260}
                value={tips}
                onChange={(e) => setTips(e.target.value)}
                placeholder="e.g. Hand-rolled cacio e pepe & skin-contact wines. Walk-in bar seats open at 5pm."
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Instagram Handle (optional)</span>
                <input
                  type="text"
                  maxLength={40}
                  value={ig}
                  onChange={(e) => setIg(e.target.value)}
                  placeholder="@ragazziwineandpasta"
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Social / Maps / Review URL</span>
                <input
                  type="url"
                  maxLength={350}
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://www.instagram.com/... or Google Maps link"
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                />
              </label>
            </div>

            {msg && (
              <p className="text-[11px] font-semibold text-matcha-ink bg-matcha-soft border border-matcha-border rounded-xl px-3 py-2">
                {msg}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={handleClose}
                className="btn-press cursor-pointer touch-manipulation rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-press cursor-pointer touch-manipulation rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {busy ? "Submitting..." : "Submit Spot for Review"}
              </button>
            </div>
          </form>
        )}
          </div>
        </div>
      )}
    </ModalShell>
  );
}
