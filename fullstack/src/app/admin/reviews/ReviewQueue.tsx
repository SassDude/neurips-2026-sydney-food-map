"use client";

import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { api } from "../../../../convex/_generated/api";
import { isConvexConfigured } from "@/components/ConvexClientProvider";
import { dishList, readQueue } from "./queue";

type Props = { venues: { id: string; city: string; label: string }[] };
type Entry = NonNullable<FunctionReturnType<typeof api.reviewLab.history>>["page"][number];
const states = ["pending", "approved", "archived", "rejected"] as const;
const field = "mt-1 block min-h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-base text-ink";

export function ReviewQueue(props: Props) {
  return isConvexConfigured()
    ? <ConnectedQueue {...props} />
    : <p>Connect Convex to moderate reviews.</p>;
}

function ConnectedQueue({ venues }: Props) {
  const [state, setState] = useState<typeof states[number]>("pending");
  const [cursors, setCursors] = useState<string[]>([]);
  const [filter, setFilter] = useState("");
  const history = useQuery(api.reviewLab.history, { state, cursor: cursors.at(-1) ?? null });
  const search = filter.trim().toLowerCase();
  const rows = history?.page.filter(row => !search || [
    row.author, row.url, row.note, row.city, row.category, row.automatic,
    ...row.venueHints, ...row.candidates, ...(row.reasons ?? [])
  ].join(" ").toLowerCase().includes(search));
  const sydney = useQuery(api.venues.listCommunityVenues, state === "pending" && rows?.length ? { city: "sydney" } : "skip");
  const melbourne = useQuery(api.venues.listCommunityVenues, state === "pending" && rows?.length ? { city: "melbourne" } : "skip");
  const community = [sydney, melbourne].flatMap((list, index) => (list ?? []).map(venue => {
    const city = index ? "melbourne" : "sydney";
    return { id: venue.id, city, label: [venue.name, venue.neighborhood, city].join(" / ") };
  }));
  const ingest = useMutation(api.reviewLab.ingest);
  const [selected, setSelected] = useState<Entry["_id"]>();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");
  if (history === undefined) return <p role="status">Loading reviews…</p>;
  if (!history || !rows) return <p>Sign in on the <a className="underline" href="/">atlas</a> with a moderator account.</p>;

  async function upload(file: File) {
    if (busy) return;
    setBusy(true);
    setStatus("Checking file…");
    let added = 0;
    try {
      if (file.size > 10_000_000) {
        setStatus("Choose a JSON export smaller than 10 MB.");
        return;
      }
      const entries = readQueue(await file.text());
      for (let i = 0; i < entries.length; i += 25) {
        setStatus(`Importing ${i + 1}–${Math.min(i + 25, entries.length)} of ${entries.length}…`);
        added += await ingest({ rows: entries.slice(i, i + 25) });
      }
      setStatus(`Added ${added} of ${entries.length} entries to the queue.`);
    } catch {
      setStatus(`Import stopped after ${added} additions. Check the JSON export, source URLs and moderator access.`);
    } finally {
      setBusy(false);
    }
  }

  const active = rows.find(row => row._id === selected) ?? rows[0];
  return <>
    <section className="space-y-2 rounded-xl border border-line bg-paper p-4 text-sm">
      <label className="block font-bold">Import a review queue
        <input className="mt-2 block w-full font-normal file:mr-3 file:min-h-11 file:rounded-lg file:border-0 file:bg-ink file:px-3 file:text-ink-fg"
          type="file" accept=".json,application/json" disabled={busy} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = "";
            if (file) void upload(file);
          }} />
      </label>
      <p className="text-ink-2">Selecting a file uploads the evidence to Convex for moderator review. Remove private notes first.</p>
      <p role="status">{status}</p>
    </section>
    <nav aria-label="Review status" className="flex flex-wrap gap-1 border-b border-line pb-2">
      {states.map(value => <button key={value} type="button" aria-pressed={state === value}
        className="min-h-11 rounded-lg px-3 text-sm font-semibold capitalize aria-pressed:bg-ink aria-pressed:text-ink-fg"
        onClick={() => { setState(value); setSelected(undefined); setCursors([]); setFilter(""); }}>
        {value}
      </button>)}
    </nav>
    <div className="flex flex-wrap items-end justify-between gap-2 text-sm">
      <label className="min-w-0 flex-auto">Filter this page
        <input type="search" className={field} value={filter} placeholder="Venue, creator, category or reason"
          onChange={event => setFilter(event.target.value)} />
      </label>
      <div className="flex items-center gap-3">
        <button type="button" className="min-h-11 underline disabled:opacity-40" disabled={!cursors.length}
          onClick={() => setCursors(cursors.slice(0, -1))}>Previous</button>
        <span>Page {cursors.length + 1}</span>
        <button type="button" className="min-h-11 underline disabled:opacity-40" disabled={history.isDone}
          onClick={() => setCursors([...cursors, history.continueCursor])}>Next</button>
      </div>
    </div>
    {!active ? <p>{search ? "No matches on this page." : "No reviews on this page."}</p> :
      <div className="grid items-start gap-4 md:grid-cols-[17rem_minmax(0,1fr)]">
        <nav aria-label={state + " reviews"} className="max-h-48 overflow-y-auto rounded-xl border border-line md:max-h-[70dvh]">
          {rows.map(row => (
            <button key={row._id} type="button" aria-current={active._id === row._id}
              onClick={() => setSelected(row._id)}
              className="block w-full border-b border-line p-3 text-left text-sm last:border-0 aria-current:bg-accent-soft aria-current:text-accent-ink">
              <strong className="block truncate">{row.author || new URL(row.url).hostname}</strong>
              <span className="block text-xs">{[row.category, row.score != null && "Score " + row.score].filter(Boolean).join(" · ")}</span>
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{row.note || row.content || row.url}</span>
            </button>
          ))}
        </nav>
        <Decision key={active._id} entry={active} venues={[...venues, ...community]} />
      </div>}
  </>;
}

function Assessment({ entry }: { entry: Entry }) {
  const automatic = entry.automatic && !entry.moderator && entry.state !== "pending";
  return <section className="space-y-2 border-b border-line pb-4" aria-label="Decision details">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-display text-xl font-bold capitalize">{entry.state}</h2>
      {entry.score != null && <strong className="rounded-md bg-subtle px-2 py-1">Score {entry.score}</strong>}
    </div>
    <p className="text-ink-2">{[
      automatic && "Automatic decision", entry.moderator && "Moderator decision",
      entry.category, entry.city, entry.reviewedAt && new Date(entry.reviewedAt).toLocaleString("en-AU")
    ].filter(Boolean).join(" · ")}</p>
    {entry.aiLabel && <p>Model suggestion · {entry.aiLabel}</p>}
    {entry.category === "closure-check" && <p className="rounded-lg bg-honey-soft p-3 text-honey-ink">
      Check whether this branch has closed before relying on this review.
    </p>}
    {entry.parentUrl && URL.canParse(entry.parentUrl) && new URL(entry.parentUrl).protocol === "https:" &&
      <a href={entry.parentUrl} className="block underline" target="_blank" rel="noopener noreferrer">Open full article</a>}
    {entry.reasons?.length ? <ul className="list-disc space-y-1 pl-5">
      {entry.reasons.map((reason, index) => <li key={index}>{reason}</li>)}
    </ul> : automatic && <p>{entry.automatic}</p>}
    {entry.evidence?.map(({ kind, url, quote, asOf }, index) => {
      const source = URL.canParse(url) ? new URL(url) : null;
      return <figure key={index} className="rounded-lg bg-subtle p-3">
        <figcaption className="font-semibold">
          {source?.protocol === "https:" && !source.username && !source.password
            ? <a className="underline" href={url} target="_blank" rel="noopener noreferrer">{kind} · {source.hostname} ↗</a>
            : kind}
        </figcaption>
        <blockquote>{quote}</blockquote>
        {asOf && <p className="text-xs text-ink-2">As of {asOf}</p>}
      </figure>;
    })}
  </section>;
}

function Reopen({ entry }: { entry: Entry }) {
  const reopen = useMutation(api.reviewLab.reopen);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  if (entry.moderator || !entry.automatic || entry.state === "rejected") return null;

  async function restore() {
    setBusy(true);
    setFailed(false);
    try {
      await reopen({ id: entry._id });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-3 border-t border-line pt-3">
    {entry.state === "approved" && <p>Reopening removes this mention from published reviews.</p>}
    {entry.createdVenue && <p>The restaurant will also return to pending if it has no other approved mentions.</p>}
    <button type="button" disabled={busy} className="min-h-11 rounded-lg bg-ink px-4 font-bold text-ink-fg disabled:opacity-50"
      onClick={() => void restore()}>Return to pending</button>
    {failed && <p role="alert">Could not reopen this review. Check your access and refresh the queue.</p>}
  </div>;
}

function Decision({ entry, venues }: Props & { entry: Entry }) {
  const decide = useMutation(api.reviewLab.decide);
  const [venueId, setVenueId] = useState(entry.venueDraft ? "new" : "");
  const [details, setDetails] = useState({
    name: entry.venueDraft?.name ?? entry.venueHints[0] ?? "", city: entry.city ?? "",
    neighborhood: "", address: "", cuisine: "", price: "", lat: "", lng: ""
  });
  const [verified, setVerified] = useState(false);
  const lat = Number(details.lat);
  const lng = Number(details.lng);
  const complete = Object.values(details).every(s => s.trim()) &&
    Number.isFinite(lat) && Number.isFinite(lng) && verified;
  const creating = venueId === "new";
  function edit(key: keyof typeof details, value: string) {
    setDetails(prev => ({ ...prev, [key]: value }));
    setVerified(false);
  }
  const [author, setAuthor] = useState(entry.author);
  const [draft, setDraft] = useState((entry.recommendedDishes ?? []).join(", "));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const dishes = dishList(draft);
  const suggestions = venues.filter(v => entry.candidates.includes(v.id) || entry.candidates.includes(v.city + ":" + v.id));
  const invalid = dishes.length > 30 || dishes.some(d => d.length > 160);

  const canApprove = !!venueId && !!author.trim() && !invalid && (!creating || complete);

  async function save(reject: boolean) {
    if (busy || (!reject && !canApprove)) return;
    setBusy(true);
    setError(false);
    try {
      await decide({
        id: entry._id, reject, dishes: reject ? [] : dishes,
        ...(!reject && { author: author.trim(), ...(creating ? {newVenue: {
          ...details, lat, lng, verified: true as const,
          city: details.city as "sydney" | "melbourne",
          price: details.price as "$" | "$$" | "$$$" | "$$$$"
        }} : {venueId}) })
      });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return <article className="min-w-0 space-y-4 rounded-xl border border-line bg-paper p-4 text-sm [overflow-wrap:anywhere] sm:p-6">
    <Assessment entry={entry} />
    <a className="font-bold text-accent-ink underline" href={entry.url} target="_blank" rel="noopener noreferrer">
      Open original on {new URL(entry.url).hostname} ↗
    </a>
    {entry.publishedAt && <p>Published {entry.publishedAt}</p>}
    {entry.disclosure_signal && <p className="bg-honey-soft p-3 font-bold text-honey-ink">Possible paid or gifted review. Check the disclosure before publishing.</p>}
    {entry.note && <p className="font-semibold">{entry.note}</p>}
    {entry.content && <blockquote className="max-h-64 overflow-y-auto whitespace-pre-wrap border-l-2 border-line-strong pl-3 text-ink-2">{entry.content}</blockquote>}
    {!!entry.venueHints.length && <p>Possible venues · {entry.venueHints.join(" · ")}</p>}
    {entry.state !== "pending" ? <>
      {entry.author && <p>Source · {entry.author}</p>}
      {!!entry.recommendedDishes?.length && <p>Suggested dishes · {entry.recommendedDishes.join(" · ")}</p>}
      <Reopen entry={entry} />
    </> : <>
    <label className="block">Creator or publisher (required)
      <input value={author} maxLength={160} onChange={e => setAuthor(e.target.value)} className={field} />
    </label>
    <label className="block">Verified restaurant and branch
      <select value={venueId} onChange={e => setVenueId(e.target.value)} className={field}>
        <option value="">Select a venue</option>
        <option value="new">Create a restaurant</option>
        {!!suggestions.length && <optgroup label="Suggested matches">
          {suggestions.map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
        </optgroup>}
        <optgroup label="Other venues">
          {venues.filter(v => !suggestions.includes(v)).map(v => <option key={v.id} value={v.id}>{v.label}</option>)}
        </optgroup>
      </select>
    </label>
    {creating && <fieldset className="space-y-3 rounded-lg border border-line p-3">
      <legend className="font-semibold">New restaurant</legend>
      <p>Check the original source and branch. A matching nearby restaurant may already exist.</p>
      <label className="block">City
        <select value={details.city} className={field} onChange={e => edit("city", e.target.value)}>
          <option value="">Choose city</option>
          <option value="sydney">Sydney</option>
          <option value="melbourne">Melbourne</option>
        </select>
      </label>
      {([["name", "Restaurant name", 90], ["neighborhood", "Suburb", 60], ["address", "Street address", 140],
        ["cuisine", "Cuisine", 50], ["lat", "Latitude", 20], ["lng", "Longitude", 20]] as const)
        .map(([key, label, max]) => <label key={key} className="block">{label}
          <input value={details[key]} maxLength={max} className={field} onChange={e => edit(key, e.target.value)} />
        </label>)}
      <label className="block">Price range
        <select value={details.price} className={field} onChange={e => edit("price", e.target.value)}>
          <option value="">Choose range</option>
          {["$", "$$", "$$$", "$$$$"].map(price => <option key={price}>{price}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={verified} onChange={e => setVerified(e.target.checked)} />
        I checked the restaurant, address and map coordinates.
      </label>
    </fieldset>}
    <label className="block">Recommended dishes, separated by commas
      <input value={draft} onChange={e => setDraft(e.target.value)} className={field} />
    </label>
    {!!entry.dishes.length && <p className="text-ink-2">Mentioned in the source · {entry.dishes.join(" · ")}</p>}
    {invalid && <p role="alert">Use up to 30 dishes, each at most 160 characters.</p>}
    <p>Check the source and branch. Include only dishes the creator recommends.</p>
    <div className="flex flex-wrap gap-4">
      <button disabled={busy || !canApprove} onClick={() => void save(false)}
        className="min-h-11 rounded-lg bg-ink px-4 font-bold text-ink-fg disabled:opacity-50">Approve and publish</button>
      <button disabled={busy} onClick={() => void save(true)} className="min-h-11 px-2 font-semibold underline">Reject</button>
    </div>
    {error && <p role="alert">Decision failed. Check the details and your access, then try again.</p>}
    </>}
  </article>;
}
