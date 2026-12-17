"use client";

import { useEffect, useState } from "react";
import { dinnerCsv, planDinner, shortlistDinner, type DinnerVote } from "@/lib/group-dinner";
import type { Venue } from "@/lib/types";
import { DinnerInvitation, invitationColours } from "./DinnerInvitation";

const coreVotes: DinnerVote[] = [
  ...["Ash", "Bea", "Cleo", "Dev", "Emi", "Finn"].map(alias => ({ alias, first: "Thai" })),
  ...["Gia", "Hugo", "Imani", "Jules", "Kit"].map(alias => ({ alias, first: "Japanese" }))
];
const extraGuests = [
  ["Mia", "Noor", "Oli", "Pia", "Quin", "Ravi"],
  ["Sam", "Tess", "Uma", "Vic", "Wren", "Xavi"],
  ["Yuki", "Zoe", "Ari", "Bo", "Cam", "Dara"]
];
const field = "mt-2 block min-h-11 w-full min-w-0 rounded-xl border border-line-strong bg-surface px-3 text-base";
const button = "min-h-11 rounded-full border border-line-strong bg-surface px-4 py-2 text-sm font-bold hover:bg-subtle";
const club = "Juniper Supper Circle";
const event = "Wednesday with strangers";
const trials = [
  { id: "clubs", size: 30, goal: "Seat the last guest", task: "Find a seat for Lou without moving another guest.",
    review: "Check that all five tables have six guests. Open the Japanese host note and find Lou." },
  { id: "companies", size: 12, goal: "Check a team budget", task: "Fill two tables and work out the total budget at A$60 per person.",
    review: "12 guests at A$60 each comes to A$720 before extras. Find minimum spend and deposits in the host checklist." },
  { id: "hotels", size: 12, goal: "Hand over to the next shift", task: "Open the Thai host note and change the venue. Check the new name, address and unconfirmed status.",
    review: "Check the Thai venue change in the host note. Leave both tables marked unconfirmed for the next shift." },
  { id: "conferences", size: 30, goal: "Reconcile the guest list", task: "Export the CSV first. Find the “Needs match” row, then return here to resolve it.",
    review: "Export again. Both files should have 30 guest rows, with “Needs match” dropping from one to zero." }
] as const;
const checks = "Check dietary needs privately. Ask the venue about opening hours, seating together, dietary options, current prices, minimum spend, deposits and cancellation terms.";

function DemoLink({ url }: { url: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setMessage("Demo link copied.");
    } catch {
      setMessage("Select the link and copy it manually.");
    }
  }

  return <div className="mt-4">
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={button} onClick={copy}>Copy demo link</button>
      <span aria-live="polite" className="text-sm">{message}</span>
    </div>
    <p className="mt-2 select-all break-all text-sm">{url}</p>
    <p className="text-sm text-muted">Opens a fresh demo with this size or trial. Host details, votes and venue edits stay private.</p>
  </div>;
}

function CopyText({ label, text }: { label: string; text: string }) {
  const [result, setResult] = useState<"copied" | "manual" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      setResult("manual");
    }
  }

  return <>
    <button type="button" className={button} onClick={copy}>{label}</button>
    <span aria-live="polite" className="ml-2">
      {result === "copied" && "Copied"}
      {result === "manual" && "Select the text above and copy it manually."}
    </span>
  </>;
}

export function PartnerDemo({ venues, date, extraCuisines }: {
  venues: Venue[];
  date: string;
  extraCuisines: readonly [string, string, string];
}) {
  const [size, setSize] = useState<12 | 30>(30);
  const [host, setHost] = useState(club);
  const [ready, setReady] = useState(false);
  const [trial, setTrial] = useState<(typeof trials)[number]>();
  function restorePreset() {
    const params = new URLSearchParams(window.location.search);
    const ids = params.getAll("trial");
    const sizes = params.getAll("size");
    const selected = ids.length === 1 && trials.find(item => item.id === ids[0]);
    setTrial(selected || undefined);
    setSize(selected ? selected.size : !ids.length && sizes.length === 1 && sizes[0] === "12" ? 12 : 30);
  }
  useEffect(() => {
    restorePreset();
    setReady(true);
  }, []);
  const [theme, setTheme] = useState<keyof typeof invitationColours>("forest");
  const [second, setSecond] = useState<string>();
  const [candidate, setCandidate] = useState("");
  const [consent, setConsent] = useState(false);
  const [error, setError] = useState("");
  const [showHint, setShowHint] = useState(false);
  function resetLou() {
    setSecond(undefined);
    setCandidate("");
    setConsent(false);
    setError("");
    setShowHint(false);
  }
  const [choices, setChoices] = useState<Record<string, string>>({});
  const preset = trial ? `?trial=${trial.id}` : size === 12 ? "?size=12" : "";
  const demoUrl = `https://wheresgood.food/partners${preset}#demo`;
  const votes = [
    ...coreVotes,
    { alias: "Lou", first: "Korean", second },
    ...(size === 30 ? extraCuisines.flatMap((first, i) => extraGuests[i].map(alias => ({ alias, first }))) : [])
  ];
  const plan = planDinner(votes, 6);
  const lists = plan.tables.map(t => shortlistDinner(venues, t.cuisine, date, t.members.length));
  const picks = lists.map((list, i) => list.find(p => p.venue.id === choices[plan.tables[i].cuisine]) ?? list[0]);
  const csv = dinnerCsv(event, "Sydney", date, plan, picks);
  const louTable = plan.tables.findIndex(table => table.members.some(v => v.alias === "Lou"));
  const louVenue = picks[louTable]?.venue;
  const matched = votes.length - plan.unmatched.length;
  const seated = matched === votes.length;
  const groupUpdate = [
    `Demo dinner · ${date} · 7 pm Sydney time`,
    `${matched} of ${votes.length} guests matched across ${plan.tables.length} tables.`,
    seated ? "Everyone has a seat in the plan." : "One guest still needs a seat. Please send any changes privately to the organiser.",
    "All venues are unconfirmed. Please wait for booking details before travelling."
  ].join("\n");

  function seatLou() {
    const table = plan.tables.find(t => t.cuisine === candidate);
    if (!table) return setError("Choose a host table first.");
    if (table.members.length >= 6) return setError("That table is full. Check the guest counts and try again.");
    if (!consent) return setError("Confirm Lou’s agreement before seating.");
    setSecond(table.cuisine);
    setError("");
    setShowHint(false);
  }

  return <section id="demo" aria-label="Dining club demo" className="rounded-3xl border border-line bg-surface p-4 sm:p-8">
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-display text-xl font-bold sm:text-2xl">{club}</h2>
      <button type="button" className="min-h-11 shrink-0 text-sm font-semibold underline" onClick={() => {
        restorePreset();
        setHost(club);
        setTheme("forest");
        resetLou();
        setChoices({});
      }}>Reset demo</button>
    </div>
    <p className="mt-1 text-sm text-muted">Free Sydney demo · Fictional guests · All venues unconfirmed. Nothing is sent or booked.</p>
    {trial && <aside aria-label="Trial goal" className="mt-4 rounded-xl border-l-4 border-accent-ink bg-subtle p-4">
      <h3 className="font-bold text-accent-ink">{trial.goal}</h3>
      <p className="mt-1 text-sm">{seated ? trial.review : trial.task}</p>
    </aside>}
    <div className={`my-4 rounded-2xl p-4 ${seated ? "bg-matcha-soft" : "bg-accent-soft"}`}>
      <div role="status" aria-atomic="true">
        <h3 className="font-display text-xl font-bold">{seated ? "Everyone has a seat" : "Lou needs a seat"}</h3>
        <p className="mt-1 text-sm font-bold">{matched} matched · {plan.tables.length} tables · {plan.unmatched.length} unmatched</p>
        <progress aria-label="Guests matched" className="my-2 block h-2 w-full accent-ink" value={matched} max={votes.length} />
        <p className="max-w-2xl text-sm">{seated
          ? `Seating complete. Lou joins table ${louTable + 1} for ${second}. No venues are confirmed. Check Lou’s host note and CSV row.`
          : "Lou chose Korean. Find a table with a spare seat without moving anyone."}</p>
      </div>
      {!seated && <>
        <p id="lou-steps" className="mt-2 max-w-2xl text-sm">Choose a table first to unlock the checkbox. Ask Lou privately about that cuisine. Tick the box only if Lou agrees, then select Seat Lou.</p>
        <button type="button" className="min-h-11 text-sm font-bold underline" aria-expanded={showHint}
          aria-controls={showHint ? "lou-hint" : undefined} onClick={() => setShowHint(!showHint)}>
          {showHint ? "Hide seating hint" : "Show seating hint"}
        </button>
        {showHint && <p id="lou-hint" className="mb-2 text-sm">Only Lou chose Korean, so there’s no Korean table. Look for 5/6 beside a table name. That leaves one seat.</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          <select aria-label="Lou’s host table" aria-describedby="lou-steps" className={field + " max-w-full sm:w-auto"} value={candidate} disabled={!ready}
            onChange={e => {
              setCandidate(e.target.value);
              setConsent(false);
              setError("");
            }}>
            <option value="">Choose Lou’s host table</option>
            {plan.tables.map((table, i) => <option key={table.cuisine} value={table.cuisine} disabled={table.members.length >= 6}>Table {i + 1} · {table.cuisine} · {table.members.length}/6</option>)}
          </select>
          <label className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={consent} disabled={!candidate}
              onChange={e => { setConsent(e.target.checked); setError(""); }} />
            Lou agreed to this cuisine as a second choice
          </label>
        </div>
        {error && <p role="alert" className="text-sm font-bold">{error}</p>}
      </>}
      <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-bold">
        <button type="button" className={seated ? button : "min-h-11 rounded-full bg-ink px-4 py-2 text-ink-fg"}
          onClick={seated ? resetLou : seatLou}>
          {seated ? "Remove Lou’s second choice" : "Seat Lou"}
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-x-5 text-sm">
        <a className="inline-flex min-h-11 items-center underline" href="#demo-tables">Review host notes ↓</a>
        <a className="inline-flex min-h-11 items-center underline" href="#demo-csv">Check the CSV ↓</a>
        <a className="inline-flex min-h-11 items-center underline" href="#demo-handoff">Prepare group update ↓</a>
      </div>
    </div>
    <h3 className="font-bold">Try another scenario</h3>
    <p className="text-sm text-muted">Try a club seating challenge, a company budget, a hotel shift handover or a conference guest list. Each scenario starts fresh.</p>
    <nav aria-label="Partner trials" className="mt-2 flex flex-wrap gap-x-5">
      {trials.map(item => <a key={item.id} href={`/partners?trial=${item.id}#demo`}
        aria-current={trial === item ? "page" : undefined}
        className="inline-flex min-h-11 items-center text-sm font-bold text-accent-ink underline underline-offset-4">
        {item.id[0].toUpperCase() + item.id.slice(1)} · {item.size}
      </a>)}
    </nav>
    <fieldset className="mt-5">
      <legend className="mb-2 text-sm font-semibold">Demo dinner size</legend>
      <div className="inline-flex rounded-full bg-subtle p-1">
        {([12, 30] as const).map(count =>
          <button key={count} type="button" disabled={!ready} aria-pressed={size === count}
            className="min-h-11 rounded-full px-4 text-sm font-bold hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 aria-pressed:bg-ink aria-pressed:text-ink-fg"
            onClick={() => {
              if (count === size) return;
              setSize(count);
              setTrial(undefined);
              resetLou();
            }}>{count} guests</button>)}
      </div>
    </fieldset>
    <h3 id="demo-tables" className="mt-5 font-display text-xl font-bold">Review proposed tables</h3>
    <p className="mt-2 max-w-2xl text-muted">All venues are unconfirmed. Choose a venue, then open the host note to copy that table’s private guest list and restaurant checklist.</p>
    <div className="my-4 grid items-start gap-4 md:grid-cols-2">
      {plan.tables.map(({ cuisine, members }, i) => {
        const pick = picks[i];
        const guests = members.map(v => v.alias).join(", ");
        const note = [
          `Demo · ${host.trim() || event} · Table ${i + 1} · ${cuisine}`,
          `${date} · 7 pm Sydney time · ${members.length} guests`,
          `Private guest list — ${guests}`,
          pick ? `Proposed venue (unconfirmed) — ${pick.venue.name}, ${pick.venue.address}` : "Find a venue for this table.",
          checks,
          "Wait for the restaurant to confirm before sharing final details with guests."
        ].join("\n");
        return <section key={cuisine} className="min-w-0 rounded-2xl border border-line p-4">
          <h4 className="flex items-center justify-between gap-2 font-bold">
            Table {i + 1} · {cuisine}<span className="font-mono text-sm">{members.length}/6</span>
          </h4>
          <p className="mb-4 mt-1 text-sm">{guests}</p>
          {pick ? <>
            <label className="block text-sm font-semibold">Proposed venue for {cuisine}
              <select className={field} value={pick.venue.id}
                onChange={e => setChoices({ ...choices, [cuisine]: e.target.value })}>
                {lists[i].map(({ venue }) => <option key={venue.id} value={venue.id}>{venue.name}</option>)}
              </select>
            </label>
            <p className="mt-2 text-sm text-muted">{pick.venue.address}</p>
          </> : <p>Find a venue manually for this table.</p>}
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer py-3 font-bold text-accent-ink">
              Host note<span className="sr-only"> for table {i + 1}</span>
            </summary>
            <p className="mb-3 select-all whitespace-pre-line break-words rounded-xl bg-subtle p-3 leading-relaxed">{note}</p>
            <CopyText key={note} label={`Copy table ${i + 1} note`} text={note} />
          </details>
        </section>;
      })}
    </div>
    <h3 id="demo-csv" className="mt-7 border-t border-line pt-6 font-display text-xl font-bold">Optional CSV export</h3>
    <p className="mt-2 text-sm text-muted" id="demo-export">Download {votes.length} rows, one per guest. Filter by <strong>Next step</strong> to find unmatched guests.</p>
    <section aria-label="Lou’s CSV preview" className="my-4 rounded-2xl bg-subtle p-4">
      <h4 className="font-bold">Lou’s row in the CSV</h4>
      <dl className="mt-3 grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-5">
        {[
          ["First", "Korean"],
          ["Second", second ?? "—"],
          ["Table", louTable >= 0 ? String(louTable + 1) : "—"],
          ["Proposed venue", louVenue?.name ?? "—"],
          ["Next step", louTable < 0 ? "Needs match" : louVenue ? "Confirm with venue" : "Find venue"]
        ].map(([label, value]) => <div key={label} className="min-w-0">
          <dt className="text-muted">{label}</dt>
          <dd className="break-words font-semibold">{value}</dd>
        </div>)}
      </dl>
    </section>
    <div className="flex flex-wrap items-center justify-between gap-4">
      <p className="max-w-lg text-sm text-muted"><strong className="text-ink">Exporting does not book tables.</strong> Keep the file private.</p>
      <a download="sample-sydney-dinner.csv" href={"data:text/csv;charset=utf-8," + encodeURIComponent(csv)}
        aria-describedby="demo-export"
        className="inline-flex min-h-11 items-center rounded-full bg-ink px-5 py-3 text-sm font-bold text-ink-fg">Export demo CSV ↓</a>
    </div>
    <aside id="demo-handoff" aria-label="Host handoff" className="mt-6 rounded-2xl border border-line p-4">
      <h3 className="font-display text-xl font-bold">Prepare the host handoff</h3>
      <ol className="mt-2 list-decimal space-y-2 pl-5 text-sm">
        <li>{seated ? "Check that Lou appears once in the Japanese host note and once in the CSV." : "Keep Lou on the follow-up list until you have an agreed second choice."}</li>
        <li>Give each host only their table’s note. Keep the full CSV with the organiser.</li>
        <li>For a real dinner, confirm seating, dietary needs, costs and cancellation terms with each venue before announcing plans.</li>
      </ol>
      <div className="mt-2 flex flex-wrap gap-x-5 text-sm font-bold underline">
        <a href="#demo" className="inline-flex min-h-11 items-center">Return to Lou’s choice ↑</a>
        <a href="#demo-tables" className="inline-flex min-h-11 items-center">Go to table notes ↑</a>
      </div>
      <h4 className="mt-3 font-bold">Group chat update</h4>
      <p className="my-3 select-all whitespace-pre-line rounded-xl bg-subtle p-3 text-sm leading-relaxed">{groupUpdate}</p>
      <CopyText key={groupUpdate} label="Copy group update" text={groupUpdate} />
      {ready && <DemoLink key={demoUrl} url={demoUrl} />}
    </aside>
    <div className="mt-7 border-t border-line pt-6 grid items-center gap-6 md:grid-cols-2">
      <div className="min-w-0 space-y-4">
        <h3 className="font-display text-xl font-bold">Preview your invitation</h3>
        <label className="block text-sm font-semibold">Host name
          <input disabled={!ready} className={field} maxLength={60} value={host} onChange={e => setHost(e.target.value)} />
        </label>
        <fieldset>
          <legend className="mb-2 text-sm font-semibold">Invitation colour</legend>
          <div className="flex flex-wrap gap-2">
            {(["berry", "forest", "navy"] as const).map(colour =>
              <button key={colour} type="button" aria-pressed={theme === colour}
                onClick={() => setTheme(colour)} style={{ backgroundColor: invitationColours[colour] }}
                className="min-h-11 rounded-full px-4 text-sm font-bold text-white aria-pressed:ring-2 aria-pressed:ring-ink aria-pressed:ring-offset-2">
                {colour[0].toUpperCase() + colour.slice(1)}
              </button>)}
          </div>
        </fieldset>
      </div>
      <section aria-label="Invitation preview" className="min-w-0">
        <DinnerInvitation dinner={{ host: host.trim(), event, city: "sydney", date, size: 6, theme }} />
      </section>
    </div>
  </section>;
}
