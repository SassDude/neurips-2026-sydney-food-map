"use client";

import React, { useEffect, useState } from "react";
import type { UserProfile } from "@/lib/types";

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
  onClose,
  user,
  onOpenAuth,
  onSubmitSpot,
  prefill
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onOpenAuth: () => void;
  onSubmitSpot: (spot: {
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
  const [name, setName] = useState("");
  const [neighborhood, setNeighborhood] = useState("Surry Hills");
  const [cuisine, setCuisine] = useState("Coffee & Brunch");
  const [address, setAddress] = useState("");
  const [lat, setLat] = useState<number>(-33.8752);
  const [lng, setLng] = useState<number>(151.1997);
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
      setName("");
      setNeighborhood("Surry Hills");
      setCuisine("Coffee & Brunch");
      setAddress("");
      setLat(-33.8752);
      setLng(151.1997);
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
    setMsg(null);
  }, [open, prefill]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const handleGeocode = async () => {
    const query = `${name.trim()} ${address.trim() || neighborhood.trim()} Sydney NSW Australia`;
    if (query.trim().length < 5) return;
    setGeoBusy(true);
    setMsg(null);
    try {
      const resp = await fetch(
        `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&lat=-33.8752&lon=151.1997&limit=1`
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
          const [gLng, gLat] = feat.geometry.coordinates;
          if (gLat >= -34.2 && gLat <= -33.55 && gLng >= 150.75 && gLng <= 151.4) {
            setLat(gLat);
            setLng(gLng);
            setGeocoded(true);
            const p = feat.properties;
            const addr = [
              [p.housenumber, p.street].filter(Boolean).join(" "),
              p.suburb || p.city || neighborhood
            ]
              .filter(Boolean)
              .join(", ");
            if (addr && !address.trim()) setAddress(addr);
            if (p.suburb) setNeighborhood(p.suburb);
            setMsg(`Pinned exact Sydney coordinates (${gLat.toFixed(4)}, ${gLng.toFixed(4)}).`);
            setGeoBusy(false);
            return;
          }
        }
      }
      setMsg("Could not auto-locate exact street; using Sydney neighborhood pin.");
    } catch {
      setMsg("Geocoder unavailable right now; using Sydney neighborhood pin.");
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
      let finalAddress = address.trim() || `${neighborhood.trim()}, Sydney NSW`;

      if (!geocoded) {
        try {
          const q = `${name.trim()} ${neighborhood.trim()} Sydney NSW Australia`;
          const resp = await fetch(
            `https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&lat=-33.8752&lon=151.1997&limit=1`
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
              const [gLng, gLat] = feat.geometry.coordinates;
              if (gLat >= -34.2 && gLat <= -33.55 && gLng >= 150.75 && gLng <= 151.4) {
                finalLat = gLat;
                finalLng = gLng;
                if (!address.trim() && feat.properties.street) {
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
        name: name.trim(),
        neighborhood: neighborhood.trim() || "Sydney CBD",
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
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Submit a missing Sydney spot"
    >
      <div
        className="anim-arc-in w-full max-w-lg rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-float space-y-4 max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="font-display text-lg font-bold tracking-tight text-ink">
              wheresgood<span className="text-accent">.food</span>
            </span>
            <h2 className="font-display text-lg font-bold text-ink mt-0.5">
              Submit a Missing Sydney Spot
            </h2>
            <p className="text-xs text-muted mt-0.5">
              Suggest a restaurant, cafe, or bar for moderator review on the live map.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-full border border-line text-ink hover:bg-subtle"
          >
            ×
          </button>
        </div>

        {!user ? (
          <div className="rounded-xl border border-line bg-subtle p-4 space-y-2.5">
            <p className="text-xs text-ink font-medium">
              Sign in to submit a spot for wheresgood.food review (takes 10 seconds and keeps the map spam-free).
            </p>
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenAuth();
              }}
              className="btn-press rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
            >
              Sign In to Add Spot
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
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
                  placeholder="e.g. Ragazzi Wine and Pasta"
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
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
                  placeholder="e.g. Sydney CBD, Surry Hills, Newtown"
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Cuisine</span>
                <select
                  value={cuisine}
                  onChange={(e) => setCuisine(e.target.value)}
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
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
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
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
                  placeholder="e.g. 2-6 Angel Pl, Sydney NSW"
                  className="flex-1 rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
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
                className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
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
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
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
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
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
                onClick={onClose}
                className="btn-press rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={busy}
                className="btn-press rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {busy ? "Submitting..." : "Submit Spot for Review"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
