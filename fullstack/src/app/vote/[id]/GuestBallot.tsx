"use client";

import { useEffect, useRef, useState } from "react";
import { DinnerInvitation, invitationColours, type Invitation } from "@/components/DinnerInvitation";

type Ballot = Invitation & { cuisines: string[]; closed: boolean };
const field = "block mt-1 min-h-12 w-full rounded-xl border border-line-strong bg-surface px-3 text-base text-ink";

export function GuestBallot({ id }: { id: string }) {
  return <DinnerBallot key={id} id={id} />;
}

function DinnerBallot({ id }: { id: string }) {
  const storageKey = "wg:vote:" + id;
  const receipt = useRef("");
  const [ballot, setBallot] = useState<Ballot>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const url = "/api/dinners/" + encodeURIComponent(id);
  useEffect(() => {
    const controller = new AbortController();
    try {
      const saved = sessionStorage.getItem(storageKey);
      if (saved && /^[0-9a-f]{64}$/.test(saved)) receipt.current = saved;
    } catch { /* In-memory retries still work. */ }
    fetch(url, { signal: controller.signal, cache: "no-store",
      headers: receipt.current ? { "X-Vote-Receipt": receipt.current } : {} }).then(async response => {
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (response.ok) {
        setBallot(data);
        setDone(data.voteReceived === true);
        setFirst(!data.voteReceived && data.cuisines.length === 1 ? data.cuisines[0] : "");
      }
      else setError(data.error);
    }).catch(() => {
      if (!controller.signal.aborted) setError("Couldn’t load the ballot. Refresh to try again.");
    });
    return () => controller.abort();
  }, [url, storageKey]);

  return <main className="mx-auto max-w-md space-y-5 px-5 py-10 text-ink">
    <a href={ballot?.city === "melbourne" ? "/melbourne" : "/"} className="font-bold text-accent-ink">wheresgood.food</a>
    {!ballot && !error && <p>Loading dinner…</p>}
    {ballot && <>
      <DinnerInvitation dinner={ballot} guest />
      {done ? <>
        {ballot.closed && <p>Voting is closed. Contact the organiser for details.</p>}
        <p role="status">{first ? `Vote received for ${first}${second ? " with " + second + " as your backup" : ""}.`
          : "A vote from this tab was received."} No seat is reserved yet. Wait for your organiser to confirm the table and venue.</p>
        {!ballot.closed && <button type="button" className="min-h-12 font-bold" onClick={() => {
          receipt.current = "";
          try { sessionStorage.removeItem(storageKey); } catch { /* Storage unavailable. */ }
          setFirst(ballot.cuisines.length === 1 ? ballot.cuisines[0] : "");
          setSecond("");
          setDone(false);
        }}>Vote for another guest</button>}
      </>
        : ballot.closed ? <p>Voting is closed. Contact the organiser for details.</p>
        : <form className="space-y-4 rounded-2xl border border-line bg-surface p-5" onSubmit={async event => {
          event.preventDefault();
          if (busy) return;
          const form = new FormData(event.currentTarget);
          const alias = form.get("alias");
          const amount = form.get("maxPerPerson");
          const dietary = form.get("dietary");
          setBusy(true);
          setError("");
          try {
            if (!receipt.current) {
              receipt.current = Array.from(crypto.getRandomValues(new Uint8Array(32)), b => b.toString(16).padStart(2, "0")).join("");
              try { sessionStorage.setItem(storageKey, receipt.current); } catch { /* Retry in memory. */ }
            }
            const response = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "X-Vote-Receipt": receipt.current },
              body: JSON.stringify({ alias, first, second: second || undefined,
                maxPerPerson: amount ? Number(amount) : undefined, dietary: dietary || undefined }) });
            if (response.ok && (await response.json()).accepted === true) setDone(true);
            else if (response.ok || response.status >= 500) throw new Error("Unconfirmed vote");
            else setError((await response.json()).error);
          } catch { setError("Couldn’t confirm your vote. Submit the same choices again to check without voting twice."); }
          finally { setBusy(false); }
        }}>
          <section aria-labelledby="vote-privacy" className="space-y-2 text-sm leading-relaxed">
            <h2 id="vote-privacy" className="text-base font-bold">Before you vote</h2>
            {ballot.cuisines.length === 1
              ? <p>Enter a nickname without contact details. We’ve selected the only cuisine. Budget and food preference are optional.</p>
              : <p>Only a nickname and first choice are required. Leave out contact details.
                Your second choice, budget and food preference are optional.</p>}
            <p>Anyone with the guest link can see event details. Other guests cannot see your reply on the public invitation.
              Anyone with organiser (owner) or active co-host access can see your full reply.</p>
            <details>
              <summary className="cursor-pointer py-3 font-semibold">Exports, booking reports and reply expiry</summary>
              <p>The organiser’s CSV export includes your nickname and cuisine choices. It excludes your budget and food preference.</p>
              <p>Booking links omit your reply. With reporting enabled, we may record your seat when a host
                opens the booking link for your table. This does not confirm a reservation.</p>
              <p>Ballot access expires 30 days after dinner. We clear stored replies when the next dinner is created
                after expiry. Downloaded copies can last longer.</p>
            </details>
          </section>
          <p className="text-sm">This tab keeps a random receipt to check your vote after a refresh. It stores no reply details.</p>
          <fieldset disabled={busy} className="space-y-4">
          <label className="block">Nickname<input name="alias" required maxLength={32} autoComplete="off" className={field} /></label>
          <label className="block">First choice<select required disabled={busy} className={field} value={first} onChange={event => {
            setFirst(event.target.value);
            if (second === event.target.value) setSecond("");
          }}>
            <option value="">Choose cuisine</option>
            {ballot.cuisines.map(choice => <option key={choice}>{choice}</option>)}
          </select></label>
          {ballot.cuisines.length > 1 && <label className="block">Second choice (optional)<select disabled={busy} className={field} value={second} onChange={event => setSecond(event.target.value)}>
            <option value="">No second choice</option>
            {ballot.cuisines.filter(choice => choice !== first).map(choice => <option key={choice}>{choice}</option>)}
          </select></label>}
          <label className="block">Maximum per person (AUD, optional)
            <input name="maxPerPerson" inputMode="numeric" pattern="[1-9][0-9]{0,3}" autoComplete="off"
              aria-describedby="budget-hint" className={field} />
          </label>
          <p id="budget-hint" className="text-sm">Enter whole dollars from 1 to 9999.</p>
          <label className="block">Food preference (optional)
            <select name="dietary" className={field} autoComplete="off">
              <option value="">No preference</option>
              <option value="vegetarian">Vegetarian</option>
              <option value="vegan">Vegan</option>
              <option value="gluten-free">Gluten-free</option>
            </select>
          </label>
          </fieldset>
          <p className="text-sm">Voting helps plan tables. Your organiser still needs to confirm the booking with the venue.</p>
          <button disabled={busy} style={{ backgroundColor: invitationColours[ballot.theme ?? "berry"] }}
            className="min-h-12 w-full rounded-full px-4 font-bold text-white disabled:opacity-60">{busy ? "Sending…" : "Submit vote"}</button>
        </form>}
    </>}
    {error && <p role="alert">{error}</p>}
  </main>;
}
