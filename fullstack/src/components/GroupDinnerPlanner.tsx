"use client";

import { revealDinnerFocus } from "./dinner-focus";
import { useEffect, useMemo, useState } from "react";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import type { Venue } from "@/lib/types";
import { OrganiserDashboard } from "./OrganiserDashboard";
import { countLiveVotes } from "@/lib/dining-metrics";
import {
  ballotCuisines, dinnerBallot, dinnerCsv, dinnerVenues, parseDinnerVotes, planDinner, shortlistDinner,
  tablePreferences, type DinnerVote
} from "@/lib/group-dinner";

type Props = { venues: Venue[]; city: CitySlug; onOpenVenue: (venue: Venue) => void };
const field = "mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 py-2 text-base text-ink";
const button = "min-h-11 rounded-full border border-line-strong px-4 py-2 font-semibold hover:bg-subtle disabled:opacity-50";

export function GroupDinnerPlanner(props: Props) {
  return <Planner key={props.city} {...props} />;
}

function Planner({ venues, city, onOpenVenue }: Props) {
  const [startLive] = useState(() => typeof window !== "undefined" && new URLSearchParams(window.location.search).get("organise") === "1");
  const [event, setEvent] = useState("");
  const [date, setDate] = useState("");
  const [size, setSize] = useState(6);
  const [votes, setVotes] = useState<DinnerVote[]>([]);
  const [alias, setAlias] = useState("");
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [replies, setReplies] = useState("");
  const [message, setMessage] = useState("");
  const [choices, setChoices] = useState<Record<string, string>>({});
  const results = { choices, setChoices, onOpenVenue };
  const name = CITY_CONFIGS[city].name;
  const options = useMemo(() => dinnerVenues(venues, city), [venues, city]);
  const cuisines = [...new Set(options.flatMap(ballotCuisines))].sort();
  const ballot = dinnerBallot(event, name, date, size, cuisines);

  function add(batch: boolean) {
    try {
      const added = parseDinnerVotes(batch ? replies : [alias, first, second].join("|"), cuisines, votes);
      setVotes([...votes, ...added]);
      if (batch) setReplies("");
      else {
        setAlias("");
        setFirst("");
        setSecond("");
      }
      setMessage("Votes added — " + added.length);
    } catch (error) {
      setMessage((error as Error).message);
    }
  }

  const setup = (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="sm:col-span-2">Partner or event name
            <input className={field} maxLength={80} value={event} onChange={e => setEvent(e.target.value)} />
          </label>
          <label className="min-w-0">Dinner date
            <input type="date" className={field} value={date} onChange={e => setDate(e.target.value)} />
          </label>
          <label>Maximum group size
            <select className={field} value={size} onChange={e => setSize(Number(e.target.value))}>
              {Array.from({ length: 11 }, (_, i) => <option key={i} value={i + 2}>{i + 2}</option>)}
            </select>
          </label>
        </div>
  );
  return (
    <details onFocusCapture={revealDinnerFocus} open={startLive || undefined} className="min-w-0 rounded-2xl border border-line bg-surface p-4 text-sm text-ink">
      <summary className="cursor-pointer py-2 font-display text-xl font-bold">Plan a group dinner</summary>
      <p className="my-3">{name} · 7 pm local time. Collect votes by guest link or enter replies manually.</p>
      <OrganiserDashboard draft={{ city, event, date, size }} setup={setup}
        renderResults={(live, handoff) => <DinnerResults {...live} {...results} onHandoff={handoff} venues={options} />}>
        <p>Use nicknames only. Manual votes stay in this view until you leave or switch cities. Export before leaving.</p>
        {!cuisines.length && <p>No dinner venues available in this selection.</p>}
        <fieldset className="min-w-0 space-y-3" disabled={!cuisines.length}>
          <legend className="font-bold">Collect cuisine votes</legend>
          <details>
            <summary className="cursor-pointer py-3 font-semibold">Share a ballot and import replies</summary>
            <textarea aria-label="Ballot" className={field} rows={6} readOnly value={ballot} onFocus={e => e.target.select()} />
            <button type="button" className={button} onClick={async () => {
              try {
                await navigator.clipboard.writeText(ballot);
                setMessage("Ballot copied. Share it manually with your group.");
              } catch {
                setMessage("Select the ballot text and copy it manually.");
              }
            }}>Copy ballot</button>
            <label className="mt-3 block">Paste replies, one per line
              <textarea className={field} rows={3} placeholder="Nickname | First choice | Second choice" value={replies} onChange={e => setReplies(e.target.value)} />
            </label>
            <button type="button" className={button} onClick={() => add(true)}>Import votes</button>
          </details>
          <div className="grid gap-2 sm:grid-cols-3">
            <label>Nickname
              <input className={field} maxLength={32} autoComplete="off" value={alias} onChange={e => setAlias(e.target.value)} />
            </label>
            <label>First choice
              <select className={field} value={first} onChange={e => {
                setFirst(e.target.value);
                if (second === e.target.value) setSecond("");
              }}>
                <option value="">Choose cuisine</option>
                {cuisines.map(c => <option key={c}>{c}</option>)}
              </select>
            </label>
            <label>Second choice
              <select className={field} value={second} onChange={e => setSecond(e.target.value)}>
                <option value="">None</option>
                {cuisines.filter(c => c !== first).map(c => <option key={c}>{c}</option>)}
              </select>
            </label>
          </div>
          <button type="button" className={button} onClick={() => add(false)}>Add vote</button>
        </fieldset>
        <p role="status">{message}</p>
        <DinnerResults {...results} venues={options} city={city} event={event} date={date} size={size} votes={votes}
          onRemove={vote => {
            setVotes(votes.filter(item => item !== vote));
            setMessage("Vote removed.");
          }} />
      </OrganiserDashboard>
    </details>
  );
}

function DinnerResults({ venues, city, onOpenVenue, id, event, date, size, votes, onRemove, choices, setChoices, onHandoff }: Props & {
  onHandoff?: (seats: number[]) => void;
  id?: string; choices: Record<string, string>; setChoices: (choices: Record<string, string>) => void;
  event: string; date: string; size: number; votes: DinnerVote[]; onRemove?: (vote: DinnerVote) => void;
}) {
  const plan = useMemo(() => planDinner(votes, size), [votes, size]);
  useEffect(() => {
    if (id && votes.length) countLiveVotes(id, votes.length);
  }, [id, votes.length]);
  const tables = plan.tables.map(({ cuisine, members }) => {
    const preferences = tablePreferences(members);
    const key = JSON.stringify([id, cuisine, preferences, ...members.map(v => v.alias)]);
    const list = shortlistDinner(venues, cuisine, date, members.length, preferences);
    const pick = list.find(p => p.venue.id === choices[key]) ?? list[0];
    return { cuisine, members, key, list, pick, ...preferences };
  });

  function download() {
    const csv = dinnerCsv(event, CITY_CONFIGS[city].name, date, plan, tables.map(t => t.pick));
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "dinner-" + city + "-" + date + ".csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  if (!votes.length) return null;
  return (
      <>
          <details>
            <summary className="cursor-pointer py-3 font-bold">Review votes ({votes.length})</summary>
            {votes.map(v => <div key={v.alias} className="flex items-center justify-between gap-2 border-t border-line">
              <span className="min-w-0 break-words">{[v.alias, v.first, v.second].filter(Boolean).join(" · ")}</span>
              {onRemove && <button type="button" className="min-h-11 underline" aria-label={"Remove " + v.alias}
                onClick={() => onRemove(v)}>Remove</button>}
            </div>)}
          </details>
          <h3 className="font-display text-xl font-bold">{tables.length} {tables.length === 1 ? "table" : "tables"} · {plan.unmatched.length} unmatched</h3>
          <p>These are proposed tables. Opening a booking link or exporting the plan does not reserve seats.
            Confirm the time, headcount, final cost and dietary needs with each venue before telling guests.</p>
          {plan.unmatched.length > 0 && <p className="rounded-xl bg-subtle p-3 break-words">
            Needs a match — {plan.unmatched.map(v => v.alias).join(", ")}. {onRemove ? "Add votes or adjust the group size." : "Arrange seating separately if needed."}
          </p>}
          {tables.map(({ cuisine, members, key, list, pick, maxPerPerson, dietary }, index) => (
            <section key={key} className="space-y-2 border-t border-line pt-4">
              <h4 className="font-bold">Table {index + 1} · {cuisine} · {members.length}/{size}</h4>
              <p className="break-words">{members.map(v => v.alias + (v.first === cuisine ? "" : " (second choice)")).join(", ")}</p>
              {maxPerPerson !== undefined && <p>Table budget · up to ${maxPerPerson} AUD per person (lowest guest limit)</p>}
              {dietary.length > 0 && <p>Requested options · {dietary.join(", ")}</p>}
              {pick ? <>
                <label className="block">Proposed venue for table {index + 1}
                  <select className={field} value={pick.venue.id} onChange={e => setChoices({ ...choices, [key]: e.target.value })}>
                    {list.map(({ venue }) => <option key={venue.id} value={venue.id}>{venue.name} · {venue.neighborhood} {venue.price}</option>)}
                  </select>
                </label>
                <p>{pick.venue.address}</p>
                {pick.menu ? <div className="rounded-xl bg-subtle p-3">
                  <p>Set menu estimate · ${pick.menu.priceAUD} AUD per person ·
                    {" "}${Number((pick.menu.priceAUD * members.length).toFixed(2))} AUD for {members.length} before drinks and surcharges.</p>
                  <a className="inline-flex min-h-11 items-center underline" href={pick.menu.url} target="_blank" rel="noopener noreferrer">
                    {pick.menu.label} · Menu checked {pick.menu.checked} ↗
                    <span className="sr-only"> for {pick.venue.name} (opens in new tab)</span>
                  </a>
                </div> : maxPerPerson !== undefined && <p>Set menu price unknown. Check the cost with the venue.</p>}
                {pick.unconfirmed.length > 0 && <p>Unconfirmed options · {pick.unconfirmed.join(", ")}. Ask the venue before booking.</p>}
                {pick.venue.id === "porkfat-haymarket" && members.length >= 5 && (
                  <a className="block underline" href="https://www.porkfat.com.au/menu" target="_blank" rel="noopener noreferrer">
                    Set menu required for 5 or more{members.length >= 8 && " · 10% gratuity for 8 or more"}
                  </a>
                )}
                <div className="flex flex-wrap items-center gap-2">
                  <button type="button" className={button} onClick={() => onOpenVenue(pick.venue)}>View {pick.venue.name}</button>
                  {pick.url && <a className={button} href={pick.url} target="_blank" rel="noopener noreferrer"
                    onClick={() => {
                      if (!id) return;
                      const seats = members.map(member => votes.findIndex(vote => vote.alias === member.alias));
                      countLiveVotes(id, votes.length, seats);
                      onHandoff?.(seats);
                    }}>Check booking options ↗</a>}
                </div>
                {date && !pick.url && <p>Contact the venue directly to arrange seating.</p>}
              </> : <p>{maxPerPerson === undefined ? "No matching venue listed for this evening."
                : "No matching venue listed for this evening within the table budget."} Arrange a venue manually.</p>}
            </section>
          ))}
          {!date && <p>Choose a date to check booking options and export.</p>}
          <button type="button" disabled={!date} className={button} onClick={download}>Export organiser CSV</button>
      </>
  );
}
