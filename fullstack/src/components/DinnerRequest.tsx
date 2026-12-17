"use client";

import { revealDinnerFocus } from "./dinner-focus";
import { useMemo, useState } from "react";
import { suggestDinner } from "@/lib/dinner-request";
import { roomCaution } from "@/lib/business-dining";
import type { CitySlug } from "@/lib/cities";
import type { Venue } from "@/lib/types";

export type Suggestion = ReturnType<typeof suggestDinner>;

export function DinnerRequest({ city, venues, onCreate }: {
  city: CitySlug; venues: readonly Venue[]; onCreate: (suggestion: Suggestion) => void;
}) {
  const [query, setQuery] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const example = "Quiet dinner for six near " + (city === "sydney" ? "Martin Place" : "Town Hall") + " under $150 each tomorrow at 7pm";
  const { result, error } = useMemo(() => {
    if (!submitted) return {};
    try { return { result: suggestDinner(query, city, venues) }; }
    catch (e) { return { error: e instanceof Error ? e.message : "Check your request." }; }
  }, [submitted, query, city, venues]);
  const input = result?.parsed;
  return <details onFocusCapture={revealDinnerFocus} className="min-w-0 text-sm">
    <summary className="cursor-pointer py-3 font-semibold text-accent-ink">Describe your dinner</summary>
    <div className="grid min-w-0 gap-2 pb-3">
      <label htmlFor="dinner-request">Try “{example}”</label>
      <textarea id="dinner-request" rows={3} maxLength={350} value={query} aria-describedby="dinner-request-help"
        onChange={event => { setQuery(event.target.value); setSubmitted(false); }}
        className="min-w-0 rounded-xl border border-line-strong bg-surface p-3 text-base" />
      <p id="dinner-request-help">Include 2–12 guests. Your text stays on this device. Only the criteria shown below apply to current results.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" disabled={!query.trim()} onClick={() => setSubmitted(true)}
          className="min-h-11 rounded-full bg-ink px-4 font-semibold text-ink-fg disabled:opacity-60">Suggest up to three venues</button>
        <button type="button" onClick={() => { setQuery(example); setSubmitted(true); }}
          className="min-h-11 rounded-full border border-line-strong px-4 font-semibold">Use example</button>
      </div>
      {error && <p role="alert">{error}</p>}
      <p role="status" aria-atomic="true" className="empty:sr-only">
        {result && input && <>{result.selected.length} suggestions · {[
          input.guests + " guests", input.cuisine, input.max && (input.strict ? "under $" : "up to $") + input.max + " each",
          input.office?.label, input.walk && "approx. 10-minute radius", input.quiet && "known noise warnings excluded",
          input.privateRoom && "listed private room"
        ].filter(Boolean).join(" · ")}</>}
      </p>
      {result && input && <>
        {result.selected.length > 0 && <>
          <p>{(input.date || input.time) && "Proposed " + [input.date, input.time].filter(Boolean).join(" ") + ". "}Confirm table or private room availability, minimum spend and dietary needs with the venue. Estimates exclude drinks, surcharges and room hire.</p>
          {input.quiet && <p>“Quiet” skips known noise and crowding warnings. Acoustics are unverified. Ask if everyone can hear each other at dinner.</p>}
        </>}
        {!result.selected.length && <p>No matching set menus. Try a wider area or change the budget.</p>}
        {result.selected.map(item => {
          const venue = venues.find(v => v.id === item.id && v.city === city);
          const caution = venue && roomCaution(venue);
          return <div key={item.id} className="border-t border-line pt-2">
            <h3 className="font-bold">{item.name}</h3>
            <p>{item.cuisine}{item.metres !== undefined && Number.isFinite(item.metres) && ` · ${item.metres} m straight-line distance`}</p>
            {!input.quiet && <p>{caution || "Acoustics unverified. Ask about quieter seating."}</p>}
            {item.room ? <>
              <a className="block py-2 underline" href={item.room.url} target="_blank" rel="noopener noreferrer">{item.room.description} · Checked {item.room.checked}<span className="sr-only"> for {item.name} (opens in a new tab)</span></a>
              <p>{item.room.minGuests && input.guests < item.room.minGuests
                ? "Below the private room minimum. Ask for a standard table."
                : "Private room listed. Availability unconfirmed."}</p>
            </> : <p>Private room unverified.</p>}
            <p>${item.price} each · ${item.total} for {input.guests}</p>
            <a className="inline-flex min-h-11 items-center underline" href={item.source} target="_blank" rel="noopener noreferrer">Menu checked {item.checked}<span className="sr-only"> for {item.name}</span> ↗</a>
            {item.bookingUrl && <a className="ml-3 inline-flex min-h-11 items-center underline" href={item.bookingUrl} target="_blank" rel="noopener noreferrer">{item.bookingLabel}<span className="sr-only"> for {item.name}</span> ↗</a>}
          </div>;
        })}
        {result.selected.length > 0 && <>
          <p>Creates a new plan. You can cancel before replacing unsaved enquiry updates. Saved briefs stay on this device.</p>
          <button type="button" className="min-h-11 rounded-full bg-ink px-4 font-semibold text-ink-fg"
            onClick={() => { onCreate(result); setSubmitted(false); }}>Create brief from suggestions</button>
        </>}
      </>}
    </div>
  </details>;
}
