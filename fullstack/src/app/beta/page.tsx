"use client";

import { useRef, useState } from "react";

const tasks = {
  diner: { title: "Everyday diner", text: "In under 30 seconds, pick a Sydney dish you’d order. Find the restaurant, the listed price and the source of that price.", url: "/" },
  business: { title: "Business traveller or assistant", text: "Choose a quiet client dinner for six near Melbourne Town Hall. Allow $150 each. Check the walking route, estimate the total before extras and explain how you’d confirm the noise level.", url: "/melbourne" },
  organiser: { title: "Dinner organiser", text: "Plan a 30-person club dinner. Select 30 guests, find the unmatched guest and try their second choice. Check all five tables have six guests and a proposed venue. Explain what still needs confirming before dinner.", url: "/partners" }
};

const evidence: Record<keyof typeof tasks, string[]> = {
  diner: [
    "Chose a dish",
    "Identified the restaurant and branch",
    "Found the listed price",
    "Checked the price against the source for that branch",
  ],
  business: [
    "Chose a quiet dinner option for six near Melbourne Town Hall",
    "Checked the walking route",
    "Estimated the total before extras against the $900 budget",
    "Explained how to confirm the noise level with the venue",
  ],
  organiser: [
    "Found the unmatched guest in the 30-person demo",
    "Tried the guest’s second choice",
    "Verified five tables of six with nobody unmatched",
    "Checked each table had a proposed venue",
    "Explained what still needs confirming with the venues",
  ],
};

type PracticeResult = {
  task: keyof typeof tasks;
  seconds: number;
  outcome: string;
  rating: number;
  repeatUse7d?: "yes" | "no";
};

export default function BetaPanel() {
  const [task, setTask] = useState<keyof typeof tasks>("diner");
  const chosenRole = useRef<HTMLButtonElement>(null);
  const [startTime, setStartTime] = useState<number | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const started = startTime !== null;
  const finished = seconds !== null;
  const [busy, setBusy] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const [result, setResult] = useState<PracticeResult | null>(null);
  const [failed, setFailed] = useState(false);
  const enabled = process.env.NEXT_PUBLIC_DINING_ANALYTICS === "1";
  const current = tasks[task];
  const revision = process.env.PILOT_MANIFEST_SHA256 ?? "";
  return <main data-panel-mode={enabled ? "reporting" : "practice"}
    data-pilot-revision={/^[a-f0-9]{64}$/.test(revision) ? revision : undefined}
    className="mx-auto max-w-3xl space-y-3 px-4 py-2 text-ink sm:space-y-4 sm:px-5 sm:py-5">
    <a href="/" className="inline-flex min-h-11 items-center font-bold text-accent-ink">wheresgood.food</a>
    <h1 className="font-display text-3xl font-bold sm:text-4xl">Try a dinner task</h1>
    <p>The task opens in a new tab. Use fictional details and skip real bookings.</p>
    <fieldset className="min-w-0" disabled={started}>
      <legend className="mb-2 font-bold">Choose a role</legend>
      <div className="grid gap-2 sm:grid-cols-[1fr_1.5fr_1fr]">
        {(Object.keys(tasks) as (keyof typeof tasks)[]).map(key =>
          <button key={key} ref={task === key ? chosenRole : null} aria-pressed={task === key} onClick={() => setTask(key)}
            className="min-h-11 rounded-full border border-line-strong px-3 py-2 font-semibold aria-pressed:bg-ink aria-pressed:text-ink-fg">
            {tasks[key].title}
          </button>)}
      </div>
    </fieldset>
    <div id="trial-disclosure" className="space-y-2 rounded-xl bg-subtle p-3 text-sm leading-5">
      {enabled ? <>
        <p><strong>Live trial.</strong> Taking part is optional. The guide may report result counts and decision times as you browse, even if you skip feedback.</p>
        <p>You choose whether to send your role, elapsed time, outcome and rating for aggregate analysis. Reset cannot undo a submission.</p>
      </> : <p><strong>Practice mode.</strong> Reset clears your answers here but keeps any downloaded copy. Sharing it is optional.</p>}
      <p>Only start a supervised session if you agree to be observed. Stop anytime. If your facilitator or private support is unavailable, close any trial tabs without sharing results.</p>
      <p>Get help privately with your facilitator. Feedback reports may be public on GitHub. Leave out personal details and guest links.</p>
    </div>
    <section className="space-y-4 rounded-2xl border border-line bg-surface p-5">
      <h2 aria-live="polite" className="text-lg font-bold">{current.text}</h2>
      {!started && <p>The timer includes switching tabs. Return here and stop it as soon as you finish or get stuck.</p>}
      <span className="sr-only" id="trial-summary">{enabled ? "Live trial. Activity may be reported." : "Practice mode. Answers stay here."} Supervised sessions require your agreement. Feedback may be public on GitHub.</span>
      {!finished && <a href={current.url} aria-describedby="trial-summary" target="_blank" rel="noopener noreferrer" onClick={() => { if (!started) setStartTime(performance.now()); }}
        className="inline-flex min-h-12 items-center rounded-full bg-ink px-5 font-bold text-ink-fg">{started ? "Reopen task ↗" : "Start task ↗"}</a>}
      {started && !finished && <button className="block min-h-11 underline" onClick={() => setSeconds(Math.ceil(performance.now() - startTime) / 1000)}>Stop timer and rate task</button>}
      {finished && <p>{seconds} seconds elapsed</p>}
      {finished && !result && <form className="space-y-4" onSubmit={async event => {
        event.preventDefault();
        if (busy) return;
        const fields = new FormData(event.currentTarget);
        const responseData = { task, seconds, outcome: String(fields.get("outcome")), rating: Number(fields.get("rating")) };
        if (!enabled) {
          const repeatUse7d = fields.get("repeatUse7d");
          setResult(repeatUse7d === "yes" || repeatUse7d === "no" ? { ...responseData, repeatUse7d } : responseData);
          return;
        }
        // Classify before rounding to whole seconds for the existing time totals.
        const signal = { kind: "panel", ...responseData, seconds: Math.min(7200, Math.round(seconds)),
          ...(task === "diner" && responseData.outcome === "completed" ? { within30s: seconds < 30 } : {}) };
        setFailed(false);
        setBusy(true);
        const controller = new AbortController();
        pending.current = controller;
        const timer = setTimeout(() => controller.abort(), 12000);
        try {
          const response = await fetch("/api/dining-metrics", { method: "POST", headers: { "Content-Type": "application/json" },
            signal: controller.signal, credentials: "omit", body: JSON.stringify(signal) });
          if (response.ok) setResult(responseData);
          else setFailed(true);
        } catch { setFailed(true); }
        finally { clearTimeout(timer); pending.current = null; setBusy(false); }
      }}>
        <label className="block">How far did you get?
          <select autoFocus required name="outcome" defaultValue="" className="block min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3">
            <option value="">Select one</option><option value="completed">Finished</option><option value="partial">Partly finished</option><option value="blocked">Got stuck</option>
          </select>
        </label>
        <fieldset><legend>How useful was the recommendation? 1 low, 5 high</legend>
          <div className="flex flex-wrap gap-1 sm:gap-2">{[1,2,3,4,5].map(score => <label key={score} className="flex min-h-11 min-w-11 items-center gap-1">
            <input required type="radio" name="rating" value={score} />{score}</label>)}</div>
        </fieldset>
        {!enabled && <fieldset>
          <legend>In the seven days before today, did you use this guide on at least two different days to plan real meals? (Optional)</legend>
          <p className="text-sm">Exclude practice tasks. Your answer goes in the local download only.</p>
          <div className="flex flex-wrap gap-4">
            {(["yes", "no", "skip"] as const).map(value => <label key={value} className="flex min-h-11 items-center gap-2">
              <input type="radio" name="repeatUse7d" value={value} defaultChecked={value === "skip"} autoComplete="off" />
              {{ yes: "Yes", no: "No", skip: "Skip" }[value]}
            </label>)}
          </div>
        </fieldset>}
        {enabled && <label className="block"><input type="checkbox" required autoComplete="off" disabled={busy} /> I agree to share the role, elapsed time, outcome and rating for aggregate analysis.</label>}
        {failed && <p role="alert">We could not confirm receipt. Your answers are still here. Trying again may count this attempt twice. Reset clears this page only.</p>}
        <button disabled={busy} className="min-h-11 rounded-full bg-ink px-5 font-bold text-ink-fg">{busy ? "Sending…" : failed ? "Try again" : enabled ? "Send feedback" : "Finish practice"}</button>
      </form>}
      {result && <div className="space-y-2">
        <p role="status">{enabled ? "Feedback recorded. Reset clears this page only. Thank you." : "Practice complete. No feedback sent."}</p>
        <p>{current.title} · {result.outcome} · Rating {result.rating}/5</p>
        {result.task === "diner" && <p>{result.outcome === "completed" && result.seconds < 30
          ? "30-second target met." : "30-second target missed."}</p>}
        {!enabled && <a className="inline-flex min-h-11 items-center font-bold underline"
          download="wheresgood-practice.json"
          href={`data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(result, null, 2))}`}>
          Download anonymous result (JSON)
        </a>}
      </div>}
      {finished && !enabled && <fieldset className="min-w-0">
        <legend className="font-bold">Facilitator checklist (optional)</legend>
        <p className="mb-2 text-sm">Tick only what you observed. Checks stay on this screen, are excluded from the download and clear on reset.</p>
        {evidence[task].map(step => <label key={step} className="flex min-h-11 items-center gap-3 py-1">
          <input type="checkbox" autoComplete="off" className="size-5 shrink-0" />
          {step}
        </label>)}
      </fieldset>}
      {busy && <button type="button" className="min-h-11 underline" onClick={() => pending.current?.abort()}>Stop waiting for confirmation</button>}
      {started && <button disabled={busy} className="min-h-11 underline" onClick={() => {
        setStartTime(null); setSeconds(null); setFailed(false); setResult(null);
        requestAnimationFrame(() => chosenRole.current?.focus());
      }}>
        {failed ? "Reset task without retrying" : enabled && !result && !busy ? "End without sending feedback" : "Reset task"}
      </button>}
    </section>
  </main>;
}
