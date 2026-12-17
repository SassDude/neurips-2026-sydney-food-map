"use client";

import { cloneElement, isValidElement, useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { DinnerInvitation, invitationColours, invitationText, type Invitation } from "./DinnerInvitation";
import type { CitySlug } from "@/lib/cities";
import { pilotEnabled } from "@/lib/pilots";
import { HostTemplates } from "./HostTemplates";
import { dinnerCompromises, planDinner, tablePreferences, type DinnerVote } from "@/lib/group-dinner";
import { sameTable, tableIdentity, type VenueSelection } from "@/lib/dinner-selections";

type Draft = Pick<Invitation, "city" | "event" | "date" | "size">;
type Access = { id: string; token: string; label: string };
type Dinner = Invitation & { id: string; closed: boolean; cuisines: string[]; votes: DinnerVote[] };
type HostDinner = Dinner & { role: "owner" | "cohost"; hasCohost: boolean; cohostGeneration?: string;
  venueSelections: VenueSelection[]; planRevision: number };
type AccessChange = { cohost: "issue" | "revoke"; cohostGeneration: string | null };
type VenueChange = { selection: VenueSelection; planRevision: number };
type Choices = Record<string, string>;

// Bind the planner's controlled DinnerResults to the live ballot only.
function liveResults(results: ReactNode, dinner: HostDinner, plan: ReturnType<typeof planDinner>,
  save: (change: VenueChange) => void) {
  if (!isValidElement<{ choices: Choices; setChoices: (choices: Choices) => void }>(results) ||
      typeof results.props.setChoices !== "function") return results;
  const choices: Choices = {};
  const tables = plan.tables.map(table => {
    const { cuisine, members } = table;
    const key = JSON.stringify([dinner.id, cuisine, tablePreferences(members), ...members.map(v => v.alias)]);
    const identity = tableIdentity(dinner.votes, table);
    const saved = dinner.venueSelections?.find(s => sameTable(s, identity));
    if (saved) choices[key] = saved.venueId;
    return { key, identity };
  });
  return cloneElement(results, { choices, setChoices(next) {
    const table = tables.find(({ key }) => next[key] !== choices[key]);
    if (table) save({ selection: { ...table.identity, venueId: next[table.key] }, planRevision: dinner.planRevision });
  } });
}
const privateCode = /^([a-f0-9]{32}):([a-f0-9]{64})$/i;
class AccessDenied extends Error {}

function readAccess(key: string): Access[] | null {
  try {
    const entries: Access[] = JSON.parse(localStorage.getItem(key) ?? "[]");
    if (Array.isArray(entries) && entries.every(a => a && typeof a.id === "string" &&
      typeof a.token === "string" && typeof a.label === "string")) return entries;
  } catch {
    // Unreadable storage must not be overwritten with a stale snapshot.
  }
  return null;
}
type Props = {
  draft: Draft;
  setup: ReactNode;
  children: ReactNode;
  renderResults: (dinner: Dinner, handoff: (seats: number[]) => void) => ReactNode;
};

const button = "min-h-11 rounded-full border border-line-strong px-4 py-2 font-semibold hover:bg-subtle disabled:opacity-50";
const field = "mt-1 block w-full min-w-0 min-h-11 rounded-xl border border-line-strong bg-surface px-3 text-base";
const primary = "min-h-11 rounded-full bg-ink px-4 py-2 font-semibold text-ink-fg disabled:opacity-50";

async function request(path: string, init: RequestInit) {
  const response = await fetch(path, { cache: "no-store", redirect: "error", ...init });
  if ([401, 403, 404].includes(response.status)) throw new AccessDenied("Host access unavailable. Check your code or ask the owner.");
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "Dinner request failed.");
  return result;
}

export function OrganiserDashboard({ draft, setup, children, renderResults }: Props) {
  const [live, setLive] = useState(false);
  const [host, setHost] = useState("");
  const [theme, setTheme] = useState<keyof typeof invitationColours>("berry");
  const themeGroup = useId();
  const [saved, setSaved] = useState<Access[]>([]);
  const [selected, setSelected] = useState("");
  const [creating, setCreating] = useState(false);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const codeInput = useRef<HTMLInputElement>(null);
  const [error, setError] = useState("");
  const [storageWarning, setStorageWarning] = useState("");
  const key = "wg:dinner-organiser:" + draft.city;
  const active = saved.find(item => item.id === selected);

  useEffect(() => {
    const startNew = new URLSearchParams(window.location.search).get("organise") === "1";
    if (startNew) setLive(true);
    const entries = readAccess(key);
    if (entries) {
      setSaved(entries);
      setSelected(startNew ? "" : entries[0]?.id || "");
    } else {
      setStorageWarning("Could not load organiser access from this browser.");
    }
  }, [key]);

  function save(access: Access, action: "owner" | "cohost" | "forget") {
    const stored = readAccess(key);
    const current = stored ?? saved;
    if (action === "cohost" && current.some(item => item.id === access.id && item.token !== access.token)) {
      setImportError("Access already saved. Back up your existing code and forget this event before replacing it with co-host access.");
      return false;
    }
    const entries = action === "forget"
      ? current.filter(item => item.id !== access.id || item.token !== access.token)
      : [access, ...current.filter(item => item.id !== access.id)];
    setSaved(entries);
    setSelected(entries[0]?.id || "");
    try {
      if (!stored) throw new Error();
      if (entries.length) localStorage.setItem(key, JSON.stringify(entries));
      else localStorage.removeItem(key);
      setStorageWarning("");
    } catch {
      setStorageWarning("Browser storage unavailable. Changes only apply to this view. Copy your private host code before leaving.");
    }
    return true;
  }

  async function importCode() {
    setError("");
    const input = codeInput.current;
    const match = privateCode.exec(input?.value.trim() ?? "");
    if (!match || !input) return setImportError("Paste the complete private host code, including the colon.");
    const [, id, token] = match;
    setImporting(true);
    setImportError("");
    try {
      const data: HostDinner = await request("/api/dinners/" + id, {
        method: "GET", headers: { Authorization: "Bearer " + token }
      });
      if (codeInput.current !== input) return;
      if (data.id !== id || data.city !== draft.city || !Array.isArray(data.votes) ||
          !["owner", "cohost"].includes(data.role) || typeof data.hasCohost !== "boolean" ||
          typeof data.event !== "string" || typeof data.date !== "string") throw new Error();
      if (save({ id, token, label: data.event + " · " + data.date }, data.role)) input.value = "";
    } catch {
      setImportError("Could not verify host access. Check the code and selected city.");
    } finally {
      setImporting(false);
    }
  }

  async function create() {
    setImportError("");
    setCreating(true);
    setError("");
    const event = draft.event.trim();
    try {
      const { id, token } = await request("/api/dinners", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...draft, event, host: host.trim() || undefined,
          theme: theme === "berry" && !host.trim() ? undefined : theme })
      });
      if (!id || !token) throw new Error("Missing organiser access.");
      save({ id, token, label: event + " · " + draft.date }, "owner");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setCreating(false);
    }
  }

  return <div className="min-w-0 space-y-4">
    <div className="flex flex-wrap gap-2">
      <button type="button" className={live ? button : primary} aria-pressed={!live}
        onClick={() => setLive(false)}>Manual planner</button>
      <button type="button" className={live ? primary : button} aria-pressed={live}
        onClick={() => setLive(true)}>Live organiser</button>
      <a className="inline-flex min-h-11 items-center px-2 font-semibold underline underline-offset-4"
        href="/partners">Try the dining club demo →</a>
    </div>
    {live && <>
      <p>Organiser access is saved only in this browser on this device. Anyone with the guest link can see the invitation and vote while voting is open.</p>
      {/^(localhost|.*\.localhost|127(?:\.\d+){3}|\[::1\]|0\.0\.0\.0)$/i.test(window.location.hostname)
        ? <p className="rounded-xl bg-subtle p-3 font-semibold">This local link works only on this device. For other guests, open the planner at a shared address they can reach and create the event there.</p>
        : <p>Send the invitation only to your guests. They’ll need access to this site.</p>}
      {storageWarning && <p role="alert">{storageWarning}</p>}
      {saved.length > 0 && <label className="block">Live event
        <select className={field} value={selected} disabled={creating || importing}
          onChange={e => {
            if (!e.target.value) { setHost(""); setTheme("berry"); }
            setSelected(e.target.value);
            setImportError("");
            setError("");
          }}>
          <option value="">New event</option>
          {saved.map(item => <option key={item.id} value={item.id}>{item.label} · {item.id.slice(0, 6)}</option>)}
        </select>
      </label>}
      {active ? <p>To import a private host code, select New event.</p> :
        <section className="space-y-2 rounded-xl border border-line-strong p-3">
          <label className="block">Private host code
            <input key={key} ref={codeInput} type="password" autoComplete="off" spellCheck={false}
              className={field} disabled={creating || importing} placeholder="Event ID:private token" />
          </label>
          <button type="button" className={button} disabled={creating || importing}
            onClick={importCode}>{importing ? "Checking access…" : "Import host code"}</button>
          {importError && <p role="alert">{importError}</p>}
        </section>}
    </>}
    {(!live || !active) && setup}
    {!live ? children : active ?
      <LiveEvent key={active.id} access={active} city={draft.city} renderResults={renderResults}
        forget={() => save(active, "forget")} /> :
      <>
        <label className="block">Host name (optional)
          <input className={field} maxLength={60} autoComplete="off" value={host}
            disabled={creating} onChange={e => setHost(e.target.value)} />
        </label>
        <fieldset disabled={creating} className="min-w-0">
          <legend className="mb-2 font-semibold">Invitation colour</legend>
          <div className="flex flex-wrap gap-2">
            {(["berry", "forest", "navy"] as const).map(colour =>
              <label key={colour} className="flex min-h-11 cursor-pointer items-center gap-2 rounded-full px-3 font-semibold text-white focus-within:outline focus-within:outline-offset-2 focus-within:outline-ink"
                style={{ backgroundColor: invitationColours[colour] }}>
                <input type="radio" name={themeGroup} value={colour} checked={theme === colour}
                  onChange={() => setTheme(colour)} />
                {colour[0].toUpperCase() + colour.slice(1)}
              </label>)}
          </div>
        </fieldset>
        {pilotEnabled("organisers") && <HostTemplates key={draft.city} city={draft.city}
          host={host} theme={theme} disabled={creating} onApply={template => {
            setHost(template.host);
            setTheme(template.theme);
          }} />}
        <section aria-label="Invitation preview">
          <p className="mb-2 font-semibold">Invitation preview</p>
          <DinnerInvitation dinner={{ ...draft, host: host.trim(), theme }} />
        </section>
        <p>Enter an event name and date to create a guest link. Check the details before creating. Manual votes stay separate.</p>
        <button type="button" className={primary} disabled={creating || importing || !draft.event.trim() || !draft.date}
          onClick={create}>{creating ? "Creating…" : "Create live event"}</button>
        {error && <p role="alert">{error}</p>}
      </>}
  </div>;
}

function nextStep(dinner: Dinner, unmatched: number) {
  if (!dinner.votes.length) return dinner.closed
    ? "Reopen voting to collect responses."
    : "Share the invitation to collect your first vote.";
  if (!dinner.closed) return "Close voting before exporting the final seating plan.";
  if (unmatched) return "Follow up with unmatched guests before confirming venues.";
  return "Review the seating plan before confirming venues.";
}

function LiveEvent({ access, city, renderResults, forget }: {
  access: Access; city: CitySlug; renderResults: Props["renderResults"]; forget: () => void;
}) {
  const [dinner, setDinner] = useState<HostDinner>();
  const [denied, setDenied] = useState(false);
  const [handoff, setHandoff] = useState<{ generation?: string; token?: string; status?: string; manual?: string }>({});
  const [error, setError] = useState("");
  const [copyStatus, setCopyStatus] = useState("");
  const [manualCopy, setManualCopy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [changing, setChanging] = useState(false);
  const [venueStatus, setVenueStatus] = useState("");
  const [confirm, setConfirm] = useState(false);
  const pending = useRef<AbortController | null>(null);
  const id = encodeURIComponent(access.id);
  const link = window.location.origin + "/vote/" + id;
  const invitation = dinner && invitationText(dinner, link);
  const plan = useMemo(() => dinner && planDinner(dinner.votes, dinner.size), [dinner]);
  const [protectedTables, setProtectedTables] = useState<string[]>([]);
  const tableKeys = useMemo(() => plan?.tables.map(t =>
    JSON.stringify([dinner?.id, t.cuisine, t.members.map(m => m.alias).sort()])) ?? [], [plan, dinner?.id]);
  const suggestions = useMemo(() => dinner && plan ? dinnerCompromises(plan, dinner.size,
    new Set(tableKeys.flatMap((key, i) => protectedTables.includes(key) ? [i + 1] : []))) : [],
    [dinner, plan, tableKeys, protectedTables]);

  async function copy(value: string, isInvitation: boolean) {
    setManualCopy(false);
    try {
      await navigator.clipboard.writeText(value);
      setCopyStatus(isInvitation ? "Invitation copied." : "Guest link copied.");
    } catch {
      setManualCopy(isInvitation);
      setCopyStatus(isInvitation ? "Select the invitation and copy it manually." : "Select the guest link and copy it manually.");
    }
  }

  async function copyPrivate(token: string) {
    let status: string;
    try {
      await navigator.clipboard.writeText(access.id + ":" + token);
      status = token === access.token ? "Private host code copied." : "Co-host code copied.";
    } catch {
      setHandoff(current => current === handoff ? { ...current, manual: token, status: "Select and save this private code before leaving." } : current);
      return;
    }
    setHandoff(current => current === handoff ? { ...current, status, manual: undefined } : current);
  }

  const sync = useCallback(async (change?: { closed: boolean } | AccessChange | VenueChange) => {
    pending.current?.abort();
    const controller = new AbortController();
    pending.current = controller;
    const writing = change !== undefined;
    const picking = change && "selection" in change;
    if (picking) setVenueStatus("Saving proposed venue…");
    const action = change && "cohost" in change ? change.cohost : undefined;
    if (action) setHandoff({});
    setRefreshing(!writing);
    if (writing) setChanging(true);
    try {
      const { cohostToken, ...data }: HostDinner & { cohostToken?: string } = await request("/api/dinners/" + id, {
        signal: controller.signal,
        method: writing ? "PATCH" : "GET",
        headers: { Authorization: "Bearer " + access.token, ...(writing && { "Content-Type": "application/json" }) },
        body: writing ? JSON.stringify(change) : undefined
      });
      if (controller.signal.aborted) return;
      if (data.id !== access.id || data.city !== city) throw new Error("Unexpected dinner returned.");
      if (!Array.isArray(data.votes)) throw new AccessDenied("Host access unavailable.");
      const generation = data.role === "owner" ? data.cohostGeneration : undefined;
      if (data.role === "owner" && (data.hasCohost || generation !== undefined) &&
          (typeof generation !== "string" || !/^[a-f0-9]{64}$/.test(generation)))
        throw new Error("Could not verify co-host access. Refresh votes.");
      if (change && "cohost" in change && (!generation || generation === change.cohostGeneration ||
          data.hasCohost !== (action === "issue")))
        throw new Error("Co-host change unconfirmed. Refresh votes.");
      if (action === "issue") {
        if (!generation || !cohostToken || !privateCode.test(access.id + ":" + cohostToken)) throw new Error("Could not verify the co-host code.");
        setHandoff({ generation, token: cohostToken });
      } else if (action === "revoke") {
        setHandoff({ generation, status: "Co-host access revoked." });
      } else {
        setHandoff(current => current.generation === generation ? current : {
          generation,
          status: current.token ? (data.hasCohost ? "Co-host code changed elsewhere. Discard the old code." : "Co-host access revoked.") : undefined
        });
      }
      setVenueStatus(picking ? "Proposed venue saved for both hosts." : "");
      setDinner(data);
      setDenied(false);
      setError("");
    } catch (err) {
      if (controller.signal.aborted) return;
      if (err instanceof AccessDenied) {
        setDenied(true);
        setHandoff({});
        setVenueStatus("");
        setDinner(undefined);
      } else if (picking) setVenueStatus("Venue save unconfirmed. Check the latest plan before trying again.");
      setError((err as Error).message);
    } finally {
      if (pending.current === controller) {
        pending.current = null;
        setRefreshing(false);
        setChanging(false);
      }
    }
  }, [id, access, city]);

  useEffect(() => {
    void sync();
    const refresh = () => {
      if (!pending.current && !document.hidden) void sync();
    };
    const timer = window.setInterval(refresh, 5000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
      pending.current?.abort();
      pending.current = null;
    };
  }, [sync]);

  const accessBusy = changing || refreshing || !!error;
  return <>
    {dinner && <>
      <DinnerInvitation dinner={dinner} />
      {pilotEnabled("organisers") && dinner.host && <HostTemplates city={city}
        host={dinner.host} theme={dinner.theme ?? "berry"} />}
      <div className="space-y-2 rounded-xl bg-subtle p-3">
        <p role="status" className="font-bold">Voting {dinner.closed ? "closed" : "open"} · {dinner.votes.length} {dinner.votes.length === 1 ? "vote" : "votes"}</p>
        {plan && <dl className="grid grid-cols-3 gap-2 border-y border-line-strong py-3 text-center">
          {([["Matched", dinner.votes.length - plan.unmatched.length],
            ["Tables", plan.tables.length], ["Unmatched", plan.unmatched.length]] as const).map(([label, value]) =>
            <div key={label} className="flex flex-col-reverse">
              <dt className="text-xs font-semibold">{label}</dt>
              <dd className="font-display text-2xl font-bold tabular-nums">{value}</dd>
            </div>)}
        </dl>}
        <p>Updates every 5 seconds. {nextStep(dinner, plan?.unmatched.length ?? 0)}</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={button} disabled={changing} onClick={() => void sync()}>Refresh votes</button>
          <a href="/insights" target="_blank" rel="noopener noreferrer" className={button}>Local insights ↗</a>
          <button type="button" className={button} disabled={changing}
            onClick={() => void sync({ closed: !dinner.closed })}>{dinner.closed ? "Reopen voting" : "Close voting"}</button>
        </div>
      </div>
    </>}
    {error && <p role="alert">{error} {dinner && "Showing the last successful update."}</p>}
    {!dinner && !error && <p role="status">Loading votes…</p>}
    {!dinner && error && <button type="button" className={button} onClick={() => void sync()}>Refresh votes</button>}
    <label className="block">Guest link
      <input className={field} readOnly value={link} onFocus={e => e.target.select()} />
    </label>
    <div className="flex flex-wrap gap-2">
      {dinner && !dinner.closed && invitation && <>
        <button type="button" className={primary} onClick={() => copy(invitation, true)}>Copy invitation</button>
        {typeof navigator.share === "function" ?
          <button type="button" className={button} onClick={async () => {
            setCopyStatus("");
            try {
              await navigator.share({ title: dinner.event, text: invitation });
            } catch (err) {
              if ((err as Error).name !== "AbortError") setCopyStatus("Sharing unavailable. Copy the invitation instead.");
            }
          }}>Share invitation</button> :
          <a className={button} href={`mailto:?subject=${encodeURIComponent(dinner.event)}&body=${encodeURIComponent(invitation)}`}>Email invitation</a>}
      </>}
      <button type="button" className={button} onClick={() => copy(link, false)}>Copy guest link</button>
    </div>
    {manualCopy && !dinner?.closed && <textarea aria-label="Invitation text" readOnly rows={7}
      className={field} value={invitation} onFocus={e => e.target.select()} />}
    {copyStatus && <p role="status">{copyStatus}</p>}
    {!denied && privateCode.test(access.id + ":" + access.token) &&
      <section aria-label="Private host access" className="space-y-2 rounded-xl border border-line-strong p-3">
        <h3 className="font-bold">Private host access{dinner && (dinner.role === "owner" ? " · Owner" : " · Co-host")}</h3>
        <p>Save your own code in a password manager to restore access on another device. Keep it private.</p>
        <button type="button" className={button} onClick={() => copyPrivate(access.token)}>Copy private host code</button>
        {dinner?.role === "owner" && <>
          <p>A co-host can view votes, change proposed venues, close or reopen voting and refer tables.
            {dinner.hasCohost && " Replacing or revoking the code ends access on every device using it."}</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={button} disabled={accessBusy}
              onClick={() => void sync({ cohost: "issue", cohostGeneration: dinner.cohostGeneration ?? null })}>
              {dinner.hasCohost ? "Replace co-host code" : "Issue co-host code"}
            </button>
            {dinner.hasCohost && <button type="button" className={button} disabled={accessBusy}
              onClick={() => void sync({ cohost: "revoke", cohostGeneration: dinner.cohostGeneration ?? null })}>Revoke co-host access</button>}
          </div>
          {handoff.token && !error && <>
            <p>Copy the co-host code before leaving and send it privately. Keep your owner code and the guest invitation separate.</p>
            <p>Ask your co-host to open Live organiser in the same city, select New event if needed, paste into Private host code and choose Import host code.</p>
            <button type="button" className={primary} disabled={accessBusy} onClick={() => handoff.token && copyPrivate(handoff.token)}>Copy co-host code</button>
          </>}
        </>}
        {handoff.status && <p role="status">{handoff.status}</p>}
        {handoff.manual && (handoff.manual === access.token || !error) && <div>
          <input readOnly autoComplete="off" aria-label="Private code for manual copy" className={field}
            value={access.id + ":" + handoff.manual} onFocus={event => event.target.select()} />
          <button type="button" className={button} onClick={() => setHandoff(current =>
            ({ ...current, manual: undefined, status: undefined }))}>Hide private code</button>
        </div>}
      </section>}
    {!error && suggestions.length > 0 && <section aria-label="Compromise suggestions"
      className="space-y-2 rounded-xl border border-line-strong p-3">
      <h3 className="font-bold">Compromise suggestions</h3>
      {plan && plan.tables.length > 0 && <fieldset>
        <legend>Exclude confirmed tables from suggestions for this view</legend>
        <div className="flex flex-wrap gap-x-4">
          {plan.tables.map((table, i) => <label key={tableKeys[i]} className="flex min-h-11 items-center gap-2">
            <input type="checkbox" checked={protectedTables.includes(tableKeys[i])}
              onChange={event => {
                const checked = event.target.checked;
                setProtectedTables(keys => checked ? [...keys, tableKeys[i]] : keys.filter(k => k !== tableKeys[i]));
              }} />
            Table {i + 1} · {table.cuisine}
          </label>)}
        </div>
      </fieldset>}
      <p>Consider one option at a time. Skip confirmed tables. Ask everyone affected privately
        and only proceed if they all agree. These ideas leave votes, seating and exports unchanged.</p>
      <ul className="max-h-72 space-y-3 overflow-y-auto break-words" data-modal-scroll="true">
        {suggestions.map(({ guest, prompt }) => <li key={guest.alias}>
          <strong>{guest.alias}</strong> · First choice {guest.first}{guest.second && ` · Second choice ${guest.second}`}
          <p>{prompt}</p>
        </li>)}
      </ul>
    </section>}
    {dinner && venueStatus && <p role="status">{venueStatus}</p>}
    {dinner && plan && <fieldset disabled={changing} className="min-w-0 space-y-3">
      {liveResults(renderResults(dinner, seats => {
        if (process.env.NEXT_PUBLIC_DINING_ANALYTICS !== "1" || navigator.doNotTrack === "1") return;
        void fetch("/api/dinners/" + id, {
          method: "PATCH", keepalive: true,
          headers: { Authorization: "Bearer " + access.token, "Content-Type": "application/json" },
          body: JSON.stringify({ seats })
        }).catch(() => {});
      }), dinner, plan, sync)}
    </fieldset>}
    {confirm ? <div className="space-y-2">
      <p>This removes your organiser access from this browser. The event and votes remain on the server.</p>
      <button type="button" className={button} onClick={forget}>Confirm forget</button>
      <button type="button" className={button} onClick={() => setConfirm(false)}>Cancel</button>
    </div> : <button type="button" className="min-h-11 underline" onClick={() => setConfirm(true)}>Forget event</button>}
  </>;
}
