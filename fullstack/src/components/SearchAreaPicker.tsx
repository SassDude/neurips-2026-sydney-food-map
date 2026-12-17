"use client";

import { useMemo, useState } from "react";
import { areaChoices, matchAreas, type SearchArea } from "@/lib/search-area";
import type { Venue } from "@/lib/types";
import { ModalShell } from "./ModalShell";

type Props = {
  venues: readonly Venue[];
  city: string;
  value: SearchArea | null;
  onChange: (value: SearchArea | null) => void;
};

const pageSize = 40;

export function SearchAreaPicker({ venues, city, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [limit, setLimit] = useState(pageSize);
  const [query, setQuery] = useState("");
  const choices = useMemo(() => open ? areaChoices(venues, city) : [], [open, venues, city]);
  const results = useMemo(() => matchAreas(choices, query), [choices, query]);

  function close() {
    setOpen(false);
    setLimit(pageSize);
    setQuery("");
  }

  function select(area: SearchArea | null) {
    close();
    onChange(area);
  }

  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="inline-flex min-h-11 max-w-full items-center gap-1.5 rounded-full border border-line bg-surface px-3 text-xs font-semibold text-ink hover:bg-subtle"
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/></svg>
        <span className="shrink-0">Search area</span>
        {value && <span className="max-w-32 truncate text-matcha-ink">{value.label}</span>}
        <span aria-hidden="true">▾</span>
      </button>
      <ModalShell open={open} onClose={close} ariaLabel="Search area" layer="modal" placement="bottom-sheet">
        {({ maxCardHeight, handleClose }) => (
          <section
            className="relative z-10 flex h-[75dvh] max-h-full w-full max-w-md flex-col overflow-hidden rounded-t-2xl bg-surface pb-[env(safe-area-inset-bottom)] text-ink shadow-card sm:rounded-2xl"
            style={maxCardHeight ? { maxHeight: maxCardHeight } : undefined}
          >
            <div className="flex items-center justify-between px-4 py-1">
              <h2 className="font-display text-lg font-bold">Search area</h2>
              <button type="button" onClick={handleClose} className="min-h-11 text-sm font-semibold">
                Close
              </button>
            </div>
            <input
              type="search"
              aria-label="Suburb, landmark, venue, address or postcode"
              placeholder="Suburb, landmark, venue, address or postcode"
              autoComplete="off"
              value={query}
              onChange={event => {
                setQuery(event.target.value);
                setLimit(pageSize);
              }}
              className="mx-4 shrink-0 rounded-xl border border-line bg-subtle p-3 text-base"
            />
            <div key={query} data-modal-scroll="true" className="mt-2 min-h-0 overflow-y-auto overscroll-contain px-4">
              {value && (
                <button
                  type="button"
                  onClick={() => select(null)}
                  className="min-h-11 w-full text-left text-sm font-semibold text-matcha-ink"
                >
                  Clear search area · {value.label}
                </button>
              )}
              <p role="status" className="py-2 text-xs text-muted">
                {!results.length ? "No local matches. Try another suburb or venue."
                  : results.length > limit ? "Showing " + limit + " of " + results.length + " matches"
                  : results.length + (results.length === 1 ? " match" : " matches")}
              </p>
              {results.slice(0, limit).map(({ key, area, detail }) => (
                <button
                  type="button"
                  key={key}
                  onClick={() => select(area)}
                  className="block w-full border-t border-line py-3 text-left hover:bg-subtle focus-visible:outline-offset-[-2px]"
                >
                  <span className="block text-sm font-semibold">{area.label}</span>
                  <span className="block text-xs text-muted">{detail}</span>
                </button>
              ))}
              {results.length > limit && (
                <button
                  type="button"
                  onClick={() => setLimit(count => count + pageSize)}
                  className="min-h-11 w-full text-sm font-semibold text-matcha-ink"
                >
                  Show more
                </button>
              )}
            </div>
          </section>
        )}
      </ModalShell>
    </>
  );
}
