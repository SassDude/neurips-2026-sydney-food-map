"use client";

import { useEffect, useMemo, useState } from "react";
import type { CitySlug } from "@/lib/cities";
import type { Venue } from "@/lib/types";

type Snapshot = {
  id: string;
  price: string;
  status: string;
  expires: Record<string, number>;
};

function snapshot(venue: Venue, now: number): Snapshot {
  return {
    id: venue.id,
    price: venue.price?.trim() || "Not listed",
    status: venue.business_status.toLowerCase().replaceAll("_", " "),
    expires: Object.fromEntries(
      (venue.ownerOffers ?? []).flatMap(offer =>
        offer.active && offer.expiresAt && offer.expiresAt > now
          ? [[offer.id, offer.expiresAt]]
          : []
      )
    )
  };
}

function validSnapshot(row: Snapshot) {
  return row && typeof row.id === "string" && typeof row.price === "string" &&
    typeof row.status === "string" && row.expires && typeof row.expires === "object" &&
    !Array.isArray(row.expires) && Object.values(row.expires).every(Number.isFinite);
}

export function SavedPlaceUpdates({ city, cityName, venues, now, onOpenVenue }: {
  city: CitySlug;
  cityName: string;
  venues: Venue[];
  now: number;
  onOpenVenue: (venue: Venue) => void;
}) {
  const key = `wg:saved-updates:v1:${city}`;
  const current = useMemo(() => venues.map(v => snapshot(v, now)), [venues, now]);
  const [baseline, setBaseline] = useState<Snapshot[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    function refresh() {
      try {
        const raw = localStorage.getItem(key);
        if (raw === null) {
          setBaseline(null);
          setError(false);
          return;
        }
        const rows: Snapshot[] = JSON.parse(raw);
        if (!Array.isArray(rows) || !rows.every(validSnapshot)) throw new Error();
        const previous = new Map(rows.map(row => [row.id, row]));
        // The parent waits for saves to load before mounting this comparison.
        const next = current.map(row => {
          const old = previous.get(row.id);
          // Live offers disappear from the venue at expiry. Keep observed deadlines
          // until acknowledged, but honour extensions to the same offer.
          return old ? { ...old, expires: { ...old.expires, ...row.expires } } : row;
        });
        const encoded = JSON.stringify(next);
        if (encoded !== raw) localStorage.setItem(key, encoded);
        setBaseline(next);
        setError(false);
      } catch {
        setBaseline(null);
        setError(true);
      }
    }
    refresh();
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) refresh();
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, [current, key]);

  function save(next: Snapshot[] | null) {
    try {
      if (next) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      setBaseline(next);
      setError(false);
    } catch {
      setError(true);
    }
  }

  const previous = new Map(baseline?.map(row => [row.id, row]));
  const updates = current.flatMap((row, index) => {
    const old = previous.get(row.id);
    if (!old) return [];
    const changes = [];
    if (old.price !== row.price) changes.push(`Price: ${old.price} → ${row.price}`);
    if (old.status !== row.status) changes.push(`Status: ${old.status} → ${row.status}`);
    const expired = Object.values(old.expires).filter(time => time <= now).length;
    if (expired) changes.push(expired === 1 ? "Offer expired" : `${expired} offers expired`);
    return changes.length ? [{ venue: venues[index], changes }] : [];
  });

  const action = "min-h-11 text-xs font-semibold text-accent underline underline-offset-2";
  return (
    <section aria-label="Saved-place updates" className="order-1 lg:order-none rounded-2xl border border-line bg-surface p-3.5 text-xs text-ink">
      <h2 className="font-display text-sm font-bold">Saved-place updates · {cityName}</h2>
      <p className="mt-1 text-muted">
        Compare prices, offer expiries and business status when you visit Passport.
        Only place and offer IDs, prices, expiry times and status stay in this browser. No push notifications.
      </p>
      {error ? (
        <p role="alert">Couldn’t access saved updates. Check browser storage or try resetting.</p>
      ) : baseline ? (
        updates.length ? (
          <ul className="mt-2 divide-y divide-line">
            {updates.map(({ venue, changes }) => (
              <li key={venue.id}>
                <button type="button" className="min-h-11 py-2 text-left" onClick={() => onOpenVenue(venue)}>
                  <strong className="block underline">{venue.name}</strong>
                  {changes.join(" · ")}
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="mt-2">Updates on · No changes to show.</p>
      ) : null}
      <div className="flex flex-wrap gap-x-4">
        {!baseline && !error && <button type="button" className={action} onClick={() => save(current)}>Enable updates</button>}
        {!!updates.length && <button type="button" className={action} onClick={() => save(current)}>Mark all as read</button>}
        {(baseline || error) && <button type="button" className={action} onClick={() => save(null)}>Turn off and reset</button>}
      </div>
    </section>
  );
}
