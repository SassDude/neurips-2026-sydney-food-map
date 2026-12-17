"use client";

import { revealDinnerFocus } from "./dinner-focus";
import { useContext, useEffect, useId, useRef, useState } from "react";
import { SavedBriefContext } from "./CommandFilterBar";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { forwardGeocodePlace } from "@/lib/location";
import { nearbyOffice, type BusinessPreferences, type Office } from "@/lib/business-dining";
import { briefScheduleExpired, dinnerShortlist, enquiryRecord, enquiryStatuses, localBriefSnapshot, validateLocalBrief,
  briefKey, briefName, defaultBriefName, savedBriefNames,
  type BriefType, type EnquiryStatus, type LocalBrief } from "@/lib/business-brief";
import type { Venue } from "@/lib/types";
import { DinnerRequest, type Suggestion } from "./DinnerRequest";

const control = "min-h-11 rounded-xl border border-line-strong bg-surface px-3 text-ink disabled:cursor-not-allowed disabled:border-dashed disabled:bg-subtle disabled:text-ink-2";

type Preset = Pick<BusinessPreferences, "partySize" | "maxPerPerson"> & {
  city: CitySlug;
  name: string;
  avoidNoise: boolean;
  useSavedOffice: boolean;
  walk10: boolean;
};

function validPreset(item: unknown, city: CitySlug): item is Preset {
  if (!item || typeof item !== "object") return false;
  const p = item as Preset;
  return p.city === city && typeof p.name === "string" && !!p.name.trim() && p.name.length <= 40
    && (p.partySize === undefined || (Number.isInteger(p.partySize) && p.partySize >= 2 && p.partySize <= 12))
    && (p.maxPerPerson === undefined || (typeof p.maxPerPerson === "number" && p.maxPerPerson >= 0.01 &&
      p.maxPerPerson <= 9999 && Number(p.maxPerPerson.toFixed(2)) === p.maxPerPerson))
    && typeof p.avoidNoise === "boolean" && typeof p.useSavedOffice === "boolean"
    && typeof p.walk10 === "boolean" && (!p.walk10 || p.useSavedOffice)
    && Object.keys(p).every(k => ["city", "name", "partySize", "maxPerPerson", "avoidNoise", "useSavedOffice", "walk10"].includes(k));
}

function sameOffice(saved?: Office, office?: Office) {
  return !!saved && !!office && saved.city === office.city && saved.lat === office.lat && saved.lng === office.lng;
}

function readOffice(city: CitySlug): Office | undefined {
  const stored = JSON.parse(localStorage.getItem("wg-office-" + city) || "null");
  return nearbyOffice(stored, CITY_CONFIGS[city].center) && stored.city === city ? stored : undefined;
}

function DinnerPresets({ city, value, saved, onChange }: {
  city: CitySlug;
  value: BusinessPreferences;
  saved?: Office;
  onChange: (value: BusinessPreferences) => void;
}) {
  const key = "wg-business-presets-v1-" + city;
  const [presets, setPresets] = useState<Preset[]>([]);
  const [readFailed, setReadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const lastRead = useRef<string | null>(null);
  const [name, setName] = useState("");
  const [includeOffice, setIncludeOffice] = useState(false);
  const [status, setStatus] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const office = value.office;
  const matches = saved?.city === city && sameOffice(saved, office);
  useEffect(() => { setIncludeOffice(false); }, [saved, office]);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(key);
      const data: unknown = JSON.parse(raw ?? "[]");
      if (!Array.isArray(data)) throw new Error();
      const seen = new Set<string>();
      setPresets(data.filter((p): p is Preset => {
        if (!validPreset(p, city) || seen.has(p.name.toLowerCase())) return false;
        seen.add(p.name.toLowerCase());
        return true;
      }));
      lastRead.current = raw;
      setReadFailed(false);
      setStatus("");
    } catch { setReadFailed(true); setStatus("Couldn’t read presets on this device."); }
  }, [city, key, retry]);

  function persist(next: Preset[], message: string) {
    try {
      if (readFailed || localStorage.getItem(key) !== lastRead.current) {
        setReadFailed(true);
        setStatus("Presets have changed. Reload them before editing.");
        return false;
      }
      if (next.length) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
      lastRead.current = next.length ? JSON.stringify(next) : null;
      setPresets(next);
      setStatus(message);
      input.current?.focus();
      return true;
    } catch {
      setStatus("Couldn’t change presets on this device.");
      return false;
    }
  }

  function save() {
    const useSavedOffice = matches && includeOffice;
    const preset = {
      city, name: name.trim(), partySize: value.partySize, maxPerPerson: value.maxPerPerson,
      avoidNoise: !!value.avoidNoise, useSavedOffice, walk10: useSavedOffice && !!value.walk10,
    };
    if (!validPreset(preset, city)) return setStatus("Check the guest count and enter $0.01 to $9999 with at most two decimal places or leave it blank.");
    if (presets.some(p => p.name.toLowerCase() === preset.name.toLowerCase())) {
      return setStatus("Choose a different preset name.");
    }
    if (persist([...presets, preset], preset.name + " saved on this device.")) {
      setName("");
      setIncludeOffice(false);
    }
  }

  function apply(p: Preset) {
    let location: Office | undefined;
    if (p.useSavedOffice) {
      try { location = readOffice(city); } catch {}
      if (!location) return setStatus("Save an office in " + CITY_CONFIGS[city].name + " before applying this preset.");
    }
    onChange({ partySize: p.partySize, maxPerPerson: p.maxPerPerson, avoidNoise: p.avoidNoise,
      office: location, walk10: location && p.walk10 });
    setStatus(p.name + " applied.");
  }

  return <fieldset className="min-w-0 space-y-2 md:col-span-2">
    <legend className="font-semibold">Dinner presets for {CITY_CONFIGS[city].name}</legend>
    <p className="text-ink-2">Save guests, budget and noise preferences on this device. Applying a preset replaces these filters and clears the office unless included.</p>
    {matches ? <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" checked={includeOffice} onChange={e => setIncludeOffice(e.target.checked)} />
      Use this city’s saved office at apply time{value.walk10 && " and the 10-minute walk limit"}
    </label> : office && <p>Save this office on device first to include it in a preset.</p>}
    <form className="flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); save(); }}>
      <input ref={input} className={control + " min-w-0 max-w-full text-base"} aria-label="Preset name"
        placeholder="Preset name" maxLength={40} required value={name} onChange={e => setName(e.target.value)} />
      <button className={control} disabled={readFailed || !name.trim()}>Save preset</button>
    </form>
    <p role="status">{status}</p>
    {readFailed && <button type="button" className={control} onClick={() => setRetry(n => n + 1)}>Reload presets</button>}
    <ul>{presets.map(p => <li key={p.name} className="flex flex-wrap items-center gap-2 py-1">
      <span className="min-w-0 flex-1 basis-52 break-words"><strong>{p.name}</strong>
        {p.partySize && " · " + p.partySize + " guests"}
        {p.maxPerPerson && " · Up to $" + p.maxPerPerson + " pp"}
        {p.avoidNoise && " · Room warnings excluded"}
        {p.useSavedOffice && " · Saved office"}{p.walk10 && " · ~10 min walk"}
      </span>
      <button type="button" className={control} aria-label={"Apply preset " + p.name} onClick={() => apply(p)}>Apply</button>
      <button type="button" className={control} aria-label={"Delete preset " + p.name}
        onClick={() => persist(presets.filter(other => other !== p), p.name + " deleted.")}>Delete</button>
    </li>)}</ul>
  </fieldset>;
}

function CopyBrief({ text, guest = false, canCopy }: { text: string; guest?: boolean; canCopy: () => boolean }) {
  const preview = useRef<HTMLTextAreaElement>(null);
  const [status, setStatus] = useState("");
  async function copy() {
    if (!canCopy()) return;
    try {
      await navigator.clipboard.writeText(text);
      setStatus(guest ? "Guest shortlist copied." : "Shortlist copied.");
    } catch {
      if (!canCopy()) return;
      preview.current?.focus();
      preview.current?.select();
      setStatus("Select Copy on your device to copy the highlighted shortlist.");
    }
  }
  return <>
    <button type="button" className={control} onClick={copy}>{guest ? "Copy guest shortlist" : "Copy shortlist"}</button>
    <textarea ref={preview} aria-label={guest ? "Guest shortlist" : "Dinner shortlist"} readOnly rows={4}
      className={control + " w-full py-2 text-base"} value={text} />
    <p role="status">{status}</p>
  </>;
}

function draftSignature(record: ReturnType<typeof enquiryRecord>, ids: string[], order?: string[]) {
  return JSON.stringify([record.plan, ids, order, [...record.entries], record.history]);
}

function BriefComparison({ city, venues, value, type, onResume, initial, onRiskChange }: {
  onRiskChange: (atRisk: boolean) => void;
  initial?: Suggestion;
  city: CitySlug;
  venues: readonly Venue[];
  value: BusinessPreferences;
  type: BriefType;
  onResume: (type: BriefType, partySize: number) => void;
}) {
  const [label, setLabel] = useState("");
  const [names, setNames] = useState<string[]>([]);
  const savedControls = useRef<HTMLDetailsElement>(null);
  const { open, refresh } = useContext(SavedBriefContext) ?? {};
  useEffect(() => {
    if (savedControls.current) open?.(savedControls.current);
  }, [open]);
  const [pending, setPending] = useState<{ key: string; before: string; after: string }>();
  const saveButton = useRef<HTMLButtonElement>(null);
  const resumeButton = useRef<HTMLButtonElement>(null);
  const resumePromptId = useId();
  const [resumeCheck, setResumeCheck] = useState<{ key: string; raw: string; draft: string }>();
  const name = briefName(label);
  const existing = names.find(item => item.toLowerCase() === name?.toLowerCase());
  const [notice, setNotice] = useState("");
  const [resuming, setResuming] = useState<{ brief: LocalBrief; key: string }>();
  const [savedRecords, setSavedRecords] = useState(new Map<string, ReturnType<typeof enquiryRecord>>());
  const [custom, setCustom] = useState<string[] | undefined>(() => initial?.selected.map(item => item.id));
  const addVenue = useRef<HTMLSelectElement>(null);
  const lastStatus = useRef<HTMLSelectElement>(null);
  const resetRequested = useRef(false);
  const resultSummary = useRef<HTMLParagraphElement>(null);
  const added = useRef(false);
  const removed = useRef(false);
  const movedButton = useRef<HTMLButtonElement | null>(null);
  const [movement, setMovement] = useState<{ order: string[]; message: string }>();
  useEffect(() => {
    const button = movedButton.current;
    if (button) {
      // At either end the opposite arrow is the first enabled control in this group.
      const target = button.disabled ? button.parentElement?.querySelector<HTMLButtonElement>("button:enabled") : button;
      target?.focus();
      movedButton.current = null;
    }
    if (resetRequested.current) {
      resetRequested.current = false;
      const summary = resultSummary.current;
      summary?.focus();
      const legend = summary?.closest("fieldset")?.querySelector("legend");
      if (summary && legend && window.innerWidth < 768 &&
          summary.getBoundingClientRect().bottom - legend.getBoundingClientRect().top < window.innerHeight - 170) {
        legend.scrollIntoView?.({ block: "start", behavior: "instant" });
      }
    }
    if (removed.current) addVenue.current?.focus();
    if (added.current && !addVenue.current) lastStatus.current?.focus();
    added.current = false;
    removed.current = false;
  }, [custom]);
  const [date, setDate] = useState(initial?.parsed.date ?? "");
  const [time, setTime] = useState(initial?.parsed.time ?? "");
  const plan = { date, time, partySize: value.partySize, type };
  const [records, setRecords] = useState<Partial<Record<BriefType, ReturnType<typeof enquiryRecord>>>>({});
  // Creating a suggestion remounts every brief type. Immutable records let us
  // recognise the exact updates saved under each name, even after a type switch.
  const atRisk = Object.values(records).some(item =>
    (item.history.length || [...item.entries.values()].some(entry => entry.status !== "Unconfirmed")) &&
    ![...savedRecords.values()].includes(item));
  const record = records[type] ?? enquiryRecord(plan);
  function setRecord(next: ReturnType<typeof enquiryRecord>) {
    setRecords(previous => ({ ...previous, [type]: next }));
  }
  const changed = record.plan.date !== date || record.plan.time !== time ||
    record.plan.partySize !== value.partySize || record.plan.type !== type;
  const enquiries = new Map([...record.entries].map(([id, entry]) => [id, entry.status] as const));
  const { matches, selected, estimate, text, guestText, expired } = dinnerShortlist(city, venues, value, type, custom, { date, time, enquiries });
  const [, refreshClock] = useState(0);
  // Background tabs can delay timers, so also check on return and at copy time.
  function canCopy() {
    if (!briefScheduleExpired(city, plan)) return true;
    refreshClock(n => n + 1);
    return false;
  }
  useEffect(() => {
    if (!date || expired) return;
    let timer: number;
    function check() {
      window.clearTimeout(timer);
      if (briefScheduleExpired(city, { date, time })) refreshClock(n => n + 1);
      else timer = window.setTimeout(check, 60_000 - Date.now() % 60_000);
    }
    check();
    window.addEventListener("focus", check);
    document.addEventListener("visibilitychange", check);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("focus", check);
      document.removeEventListener("visibilitychange", check);
    };
  }, [city, date, time, expired]);
  const ids = selected.map(option => option.id);
  // Compare the editable plan, including explicit order and manual status resets.
  const draft = draftSignature(record, ids, custom);
  const [baseline, setBaseline] = useState<{ draft: string; key?: string } | null>(initial ? null : { draft });
  const unsaved = atRisk || draft !== baseline?.draft;
  useEffect(() => { onRiskChange(unsaved); }, [unsaved, onRiskChange]);
  let saveStatus = ids.length ? "Draft only. Changes aren’t saved automatically." : "";
  if (draft !== baseline?.draft) saveStatus = "Unsaved changes. Save this brief to keep them on this device.";
  else if (atRisk) saveStatus = "Some enquiry updates or history remain unsaved across brief types.";
  else if (baseline?.key) saveStatus = "Brief saved on this device.";
  // Only restore enquiry details for venues still matching this plan.
  if (resuming && (resuming.brief.partySize !== plan.partySize || resuming.brief.type !== type)) {
    // Never attach manual updates to a different plan if a controlled change was rejected.
    setResuming(undefined);
    setRecord(enquiryRecord(plan));
    setNotice("The saved guest count or brief type could not be applied. Enquiry statuses were reset.");
  } else if (resuming) {
    // The parent has now applied the saved guest count to the filtered catalogue.
    const next = enquiryRecord(plan);
    for (const entry of resuming.brief.history ?? []) {
      const match = matches.get(entry.id);
      if (match) next.history.push({ ...entry, type, name: match.venueLabel });
    }
    for (const { id, status } of [...resuming.brief.choices, ...(resuming.brief.displaced ?? [])]) {
      const match = matches.get(id);
      if (match && status !== "Unconfirmed") next.entries.set(id, { name: match.venueLabel, status });
    }
    const savedIds = resuming.brief.choices.map(choice => choice.id);
    setBaseline({ draft: draftSignature(next, savedIds, savedIds), key: resuming.key });
    setRecord(next);
    setSavedRecords(previous => new Map(previous).set(resuming.key, next));
    setCustom(ids);
    setResuming(undefined);
    setNotice(ids.length === resuming.brief.choices.length
      ? "Brief resumed. Check availability directly with each venue."
      : "Brief resumed. Some venues no longer match and were left out.");
  } else if (changed) {
    setRecord(enquiryRecord(plan, record));
  } else if ([...record.entries.keys()].some(id => !matches.has(id))) {
    setRecord({ ...record, entries: new Map([...record.entries].filter(([id]) => matches.has(id))) });
  }
  const remaining = [...matches.values()].filter(option => !ids.includes(option.id));

  function chooseName(value: string) {
    setLabel(value);
    setPending(undefined);
    setResumeCheck(undefined);
    setNotice("");
  }

  function storageTarget(input: string) {
    const available = savedBriefNames(city, localStorage);
    const target = available.find(item => item.toLowerCase() === input.toLowerCase()) ?? input;
    return { key: briefKey(city, target), target, available };
  }

  function saveBrief(confirm = false) {
    setPending(undefined);
    setResumeCheck(undefined);
    if (!name) return setNotice("Use letters, numbers, spaces, hyphens or underscores for the brief name.");
    const snapshot = localBriefSnapshot(city, plan, selected, record.history, enquiries);
    if (!snapshot) return setNotice("Check the proposed date, time, guests and venues before saving.");
    try {
      const { key, target, available } = storageTarget(name);
      const before = localStorage.getItem(key);
      const after = JSON.stringify(snapshot);
      if (before !== null && (!confirm || pending?.key !== key || pending.before !== before || pending.after !== after)) {
        setPending({ key, before, after });
        return setNotice(`Overwrite “${target}” in ${CITY_CONFIGS[city].name}? This replaces its saved plan and enquiry history.`);
      }
      localStorage.setItem(key, after);
      setBaseline({ draft, key });
      refresh?.();
      setSavedRecords(previous => {
        const next = new Map(previous);
        // Snapshots omit history for removed venues and cap prior updates.
        if ((snapshot.history?.length ?? 0) === record.history.length) next.set(key, record);
        else next.delete(key);
        return next;
      });
      setNames(before === null ? [...available, target].sort() : available);
      setLabel(target);
      setNotice("");
    } catch { setNotice("Couldn’t save this brief on this device."); }
  }

  function resumeBrief(confirm = false) {
    setPending(undefined);
    setResumeCheck(undefined);
    if (!name) return setNotice("Choose a valid brief name.");
    let raw: string | null;
    let savedKey: string;
    try {
      const { key, available } = storageTarget(name);
      savedKey = key;
      setNames(available);
      raw = localStorage.getItem(key);
      if (raw === null && available.length) return setNotice("Choose a saved brief for this city.");
    }
    catch { return setNotice("Couldn’t read this device’s storage."); }
    if (raw === null) return setNotice("No saved brief for this city.");
    let saved: LocalBrief | undefined;
    try { saved = validateLocalBrief(city, JSON.parse(raw)); } catch {}
    if (!saved) return setNotice("This saved brief is invalid or has expired. Clear it or save a new one.");
    if (unsaved &&
      (!confirm || resumeCheck?.key !== savedKey || resumeCheck.raw !== raw || resumeCheck.draft !== draft)) {
      setResumeCheck({ key: savedKey, raw, draft });
      return setNotice("Resume this brief and discard unsaved changes to the open plan?");
    }
    onResume(saved.type, saved.partySize);
    setDate(saved.date);
    setTime(saved.time);
    setCustom(saved.choices.map(choice => choice.id));
    setResuming({ brief: saved, key: savedKey });
  }

  function clearBrief() {
    setPending(undefined);
    setResumeCheck(undefined);
    if (!name) return setNotice("Choose a valid brief name.");
    try {
      const { key, target, available } = storageTarget(name);
      if (!available.includes(target)) return setNotice("No saved brief with this name.");
      localStorage.removeItem(key);
      if (baseline?.key === key) setBaseline(null);
      refresh?.();
      setSavedRecords(previous => {
        const next = new Map(previous);
        next.delete(key);
        return next;
      });
      setNames(available.filter(item => item !== target));
      setNotice("Saved brief cleared. The open plan is unchanged.");
    } catch { setNotice("Couldn’t clear the saved brief on this device."); }
  }

  function move(index: number, offset: number, button: HTMLButtonElement) {
    const next = [...ids];
    const target = index + offset;
    [next[index], next[target]] = [next[target], next[index]];
    movedButton.current = button;
    setMovement({ order: next, message: `Moved ${selected[index].name} to position ${target + 1} of ${ids.length}.` });
    setCustom(next);
  }

  return <>
    <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] gap-2 sm:max-w-md">
      <label className="grid min-w-0 gap-1">Dinner date (optional)
        <input type="date" aria-invalid={expired} className={control + " min-w-0 text-base"} value={date} onChange={e => setDate(e.target.value)} />
      </label>
      <label className="grid min-w-0 gap-1">Dinner time (optional)
        <input type="time" className={control + " min-w-0 text-base"} value={time} onChange={e => setTime(e.target.value)} />
      </label>
    </div>
    <p className="text-ink-2">{CITY_CONFIGS[city].name} local time. Track enquiries manually. Nothing is sent or booked here.</p>
    {expired && <p role="alert" className="font-semibold text-closed-ink">This dinner is in the past in {CITY_CONFIGS[city].name}. Update the date or time, or clear the date before saving or sharing.</p>}
    <p role="status" className="font-semibold">{saveStatus}</p>
    <details ref={savedControls} onToggle={event => {
      if (!event.currentTarget.open) {
        setPending(undefined);
        setResumeCheck(undefined);
        setNotice("");
        return;
      }
      try { setNames(savedBriefNames(city, localStorage)); }
      catch { setNotice("Couldn’t read this device’s storage."); }
    }}>
      <summary className="min-h-11 cursor-pointer py-3 font-semibold text-accent-ink">Save or resume a brief on this device</summary>
      <p className="text-ink-2">Leave out client and office details. This browser stores the name, type, venues, guests, date, time, statuses and up to 30 past updates for these venues. Resume replaces the plan and reapplies filters.</p>
      <div className="flex flex-wrap gap-2 pt-2">
        {names.length > 0 && <label className="grid min-w-0 gap-1">Saved briefs
          <select className={control + " min-w-0 max-w-full text-base"}
            value={existing ?? ""}
            onChange={e => chooseName(e.target.value)}>
            <option value="" disabled>Choose a brief</option>
            {names.map(item => <option key={item}>{item}</option>)}
          </select>
        </label>}
        <label className="grid min-w-0 gap-1">Brief name
          <input className={control + " min-w-0 text-base"} autoComplete="off" maxLength={40}
            placeholder={defaultBriefName} value={label} onChange={e => chooseName(e.target.value)} />
        </label>
      </div>
      {existing && <p className="pt-2 text-ink-2">Update “{existing}” with the open plan after confirmation, or enter a new name to save a copy.</p>}
      <div className="flex flex-wrap gap-2 py-2">
        <button type="button" ref={saveButton} className={control} disabled={!ids.length || expired} onClick={() => saveBrief()}>{existing ? "Update brief" : "Save brief"}</button>
        <button type="button" className={names.length ? "min-h-11 rounded-xl bg-ink px-4 font-semibold text-ink-fg" : control} ref={resumeButton} onClick={() => resumeBrief()}>Resume brief</button>
        {names.length > 0 && <button type="button" className="min-h-11 basis-full text-left text-sm text-closed-ink underline underline-offset-4" onClick={clearBrief}>Clear saved brief</button>}
      </div>
      <p role="status" id={resumePromptId}>{notice}</p>
      {resumeCheck && <div className="flex flex-wrap gap-2">
        <button type="button" autoFocus aria-describedby={resumePromptId} className={control} onClick={() => {
          chooseName(label);
          resumeButton.current?.focus();
        }}>Cancel</button>
        <button type="button" className={control} onClick={() => {
          resumeButton.current?.focus();
          resumeBrief(true);
        }}>Confirm resume</button>
      </div>}
      {pending && <div className="flex flex-wrap gap-2">
        <button type="button" autoFocus aria-describedby={resumePromptId} className={control} onClick={() => {
          chooseName(label);
          saveButton.current?.focus();
        }}>Cancel</button>
        <button type="button" className={control} onClick={() => {
          saveButton.current?.focus();
          saveBrief(true);
        }}>Confirm overwrite</button>
      </div>}
    </details>
    {custom ? <div className="flex flex-wrap items-center gap-2">
      <button type="button" className={control} onClick={() => {
        resetRequested.current = true;
        setCustom(undefined);
      }}>Use first 3 matches</button>
      {ids.length < custom.length && <p role="status">Some choices no longer match and are excluded from the brief.</p>}
    </div> : remaining.length > 0 && ids.length === 3 && <p>First three matches. Remove one to swap.</p>}
    {!value.partySize ? <p ref={resultSummary} tabIndex={-1}>Choose a guest count above to estimate the group cost.</p>
      : !matches.size ? <p ref={resultSummary} tabIndex={-1}>No matching set menus for this brief. {type === "Confidential"
        ? "A listed private room must meet any published guest minimum. Choose Client to include standard tables."
        : "Try changing the filters or brief type."}</p>
      : <>
        <p className="font-semibold" aria-live="polite">{estimate}</p>
        <p ref={resultSummary} tabIndex={-1} className="text-ink-2">
          Set menu estimates for {value.partySize} guests exclude drinks, surcharges and room costs. Availability unconfirmed.
        </p>
        {text && <details hidden={!guestText}>
          <summary className="min-h-11 cursor-pointer py-3 font-semibold text-accent-ink">Preview and copy for guests</summary>
          <p className="pb-2 text-ink-2">Includes prices and sources. Leaves out declined venues, hours conflicts, brief type, enquiry statuses and starting point.</p>
          {guestText && <CopyBrief key={guestText} text={guestText} guest canCopy={canCopy} />}
        </details>}
        <p className="sr-only" role="status" aria-atomic="true">
          {movement && movement.order === custom && ids.length === custom.length
            ? movement.message : `${selected.length} shortlisted. ${selected.map(option => option.name).join(", ")}`}
        </p>
        <ol className="divide-y divide-line">
          {selected.map((option, index) => <li key={option.id} className="flex flex-wrap items-center gap-2 py-1">
            <div className="min-w-0 flex-1 basis-48 break-words">
              <strong>{index + 1}. {option.name}</strong>
              <p className="tabular-nums">${option.price} pp{option.excluded
                ? " · Excluded from guest options and estimates." : ` · $${option.total} total`}</p>
              {option.walk && <p className="text-ink-2">{option.walk}</p>}
              <p>{option.roomNote}</p>
              <p className="text-ink-2">{option.seating}</p>
              {option.roomSource && <a href={option.roomSource} target="_blank" rel="noopener noreferrer"
                className="flex min-h-11 w-fit items-center underline">
                Room details checked {option.roomChecked} ↗<span className="sr-only"> for {option.name} (opens in new tab)</span>
              </a>}
              {option.bookingUrl ? <a href={option.bookingUrl} target="_blank" rel="noopener noreferrer"
                className="flex min-h-11 w-fit items-center font-semibold text-accent-ink underline">
                {option.bookingLabel} ↗<span className="sr-only"> for {option.name} (opens in new tab)</span>
              </a> : !expired && !option.excluded && <p>Contact the venue directly for bookings.</p>}
              <a href={option.source} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center underline">
                Menu checked {option.checked} ↗<span className="sr-only"> for {option.name} (opens in new tab)</span>
              </a>
            </div>
            <label className="grid gap-1">Enquiry status<span className="sr-only"> for {option.name}</span>
              <select ref={index === ids.length - 1 ? lastStatus : undefined} className={control + " text-base"} value={option.status}
                onChange={e => setRecord({ ...record, entries: new Map(record.entries).set(option.id,
                  { name: option.venueLabel, status: e.target.value as EnquiryStatus }) })}>
                {enquiryStatuses.map(status => <option key={status}>{status}</option>)}
              </select>
            </label>
            <div className="flex gap-1">
              <button type="button" className={control} aria-label={`Move ${option.name} up`}
                disabled={!index} onClick={e => move(index, -1, e.currentTarget)}>↑</button>
              <button type="button" className={control} aria-label={`Move ${option.name} down`}
                disabled={index === ids.length - 1} onClick={e => move(index, 1, e.currentTarget)}>↓</button>
              <button type="button" className={control} aria-label={"Remove " + option.name}
                onClick={() => {
                  removed.current = true;
                  // Explicit removal clears the status. Automatic replacement preserves it.
                  if (record.entries.has(option.id)) {
                    const entries = new Map(record.entries);
                    entries.delete(option.id);
                    setRecord({ ...record, entries });
                  }
                  setCustom(ids.filter(id => id !== option.id));
                }}>Remove</button>
            </div>
          </li>)}
        </ol>
        {ids.length < 3 && remaining.length > 0 && <select className={control + " w-full text-base"}
          ref={addVenue} aria-label="Add venue to shortlist" value="" onChange={e => {
            const option = matches.get(e.target.value);
            if (!option) return;
            const order = [...ids, option.id];
            added.current = true;
            setMovement({ order, message: `Added ${option.name} to position ${order.length} of 3.` });
            setCustom(order);
          }}>
          <option value="" disabled>Add venue to shortlist</option>
          {remaining.map(option => <option key={option.id} value={option.id}>{option.name} · ${option.price} pp{!option.excluded && ` · $${option.total} total`}</option>)}
        </select>}
      </>}
    {value.partySize && <p className="text-ink-2">Each brief type tracks enquiries separately. Changing guests, date or time moves updates to history.</p>}
    {record.history.length > 0 && <div className="text-ink-2">
      <p className="font-semibold">Enquiry history · Reconfirm with the venue for the new plan</p>
      <ul>{record.history.map((entry, index) => <li key={index}>
        {entry.name} · {entry.status} · {entry.partySize} guests · {entry.date || "Date unset"} · {entry.time || "Time unset"}
      </li>)}</ul>
    </div>}
    {text && <>
      <p className="font-semibold">Organiser copy · includes enquiry statuses and available booking links</p>
      <CopyBrief key={text} text={text} canCopy={canCopy} />
    </>}
  </>;
}

export function BusinessDinnerTools({ city, value, venues, onChange }: {
  city: CitySlug;
  value: BusinessPreferences;
  venues?: readonly Venue[];
  onChange: (value: BusinessPreferences) => void;
}) {
  const [briefType, setBriefType] = useState<BriefType>("Client");
  const [draft, setDraft] = useState<{ revision: number; initial?: Suggestion }>({ revision: 0 });
  const planner = useRef<HTMLDetailsElement>(null);
  const [atRisk, setAtRisk] = useState(false);
  const [replacement, setReplacement] = useState<Suggestion>();
  const requestContainer = useRef<HTMLDivElement>(null);
  const [keptBrief, setKeptBrief] = useState(false);
  useEffect(() => { setReplacement(undefined); }, [city]);
  const typePicker = useRef<HTMLSelectElement>(null);
  function createBrief(initial: Suggestion) {
    setReplacement(undefined);
    const { privateRoom, guests, office, quiet, walk, max, strict } = initial.parsed;
    setBriefType(privateRoom ? "Confidential" : "Client");
    setDraft(previous => ({ revision: previous.revision + 1, initial }));
    onChange({ ...value, partySize: guests, office: office ?? value.office,
      walk10: office ? walk : value.walk10, avoidNoise: quiet || value.avoidNoise,
      maxPerPerson: max === undefined ? value.maxPerPerson : strict ? Number((max - 0.01).toFixed(2)) : max });
    if (planner.current) planner.current.open = true;
    requestAnimationFrame(() => {
      typePicker.current?.focus({ preventScroll: true });
      typePicker.current?.scrollIntoView({ block: "center" });
    });
  }
  const config = CITY_CONFIGS[city];
  const key = "wg-office-" + city;
  const [query, setQuery] = useState("");
  const officeInput = useRef<HTMLInputElement>(null);
  const [candidate, setCandidate] = useState<Office>();
  const [saved, setSaved] = useState<Office>();
  const [message, setMessage] = useState("");
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    try {
      setSaved(readOffice(city));
    } catch { setSaved(undefined); }
    return () => request.current?.abort();
  }, [city, config, key]);

  async function lookup() {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setCandidate(undefined);
    setMessage("Looking up location…");
    const coords = query.trim().match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/);
    const result = coords
      ? { lat: Number(coords[1]), lng: Number(coords[2]), label: config.name }
      : await forwardGeocodePlace(query.trim() + ", " + config.name, config.center, controller.signal);
    if (controller.signal.aborted) return;
    const point = result && { ...result, city };
    if (!nearbyOffice(point, config.center)) {
      setMessage("No nearby match. Try a landmark or enter latitude, longitude.");
      return;
    }
    setCandidate(point);
    setMessage("");
  }

  function applyOffice(office?: Office) {
    onChange({ ...value, office, walk10: office && value.walk10 });
    setMessage(office ? "Office applied." : "Office cleared.");
    officeInput.current?.focus();
  }

  function remember(office?: Office) {
    try {
      if (office) localStorage.setItem(key, JSON.stringify(office));
      else localStorage.removeItem(key);
      setSaved(office);
      setMessage(office ? "Saved on this device." : "Saved location removed.");
      officeInput.current?.focus();
    } catch { setMessage("Couldn’t change device storage."); }
  }

  return <>
  {venues && <div ref={requestContainer} onChange={() => { setReplacement(undefined); setKeptBrief(false); }}>
    <DinnerRequest city={city} venues={venues} onCreate={atRisk ? setReplacement : createBrief} />
    <span className="sr-only" role="status">{keptBrief && !replacement && "Existing brief kept."}</span>
  </div>}
  {venues && replacement && <div onFocusCapture={revealDinnerFocus} className="flex flex-wrap gap-2 text-sm">
    <p role="alert" className="w-full">Replace the open brief with suggestions for {replacement.parsed.guests} guests?
      This discards unsaved enquiry updates, shortlist edits and history across all brief types. Saved briefs stay on this device.</p>
    <button type="button" autoFocus className={control} onClick={() => {
      setReplacement(undefined);
      setKeptBrief(true);
      const request = requestContainer.current?.querySelector("details");
      if (request) request.open = true;
      request?.querySelector("textarea")?.focus();
    }}>Cancel</button>
    <button type="button" className={control} onClick={() => createBrief(replacement)}>Replace brief</button>
  </div>}
  <details onFocusCapture={revealDinnerFocus} ref={planner} className="w-full min-w-0 text-sm text-ink">
    <summary className="min-h-11 cursor-pointer break-words py-3 pr-28 font-semibold text-accent-ink">
      Office &amp; budget{value.office && " · From " + value.office.label}
      {value.office && value.walk10 && " · ~10 min walk"}
      {value.partySize && " · " + value.partySize + " guests"}
      {!value.office && !value.maxPerPerson && !value.avoidNoise && <span className="font-normal text-ink-2"> · $$$+</span>}
      {value.maxPerPerson && " · Up to $" + value.maxPerPerson + " pp"}
      {value.avoidNoise && " · Room warnings excluded"}
    </summary>
    <div className="grid gap-4 pb-4 md:grid-cols-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 md:col-span-2">
        <label className="flex flex-wrap items-center gap-2">Set menu guests
          <select className={control} value={value.partySize ?? ""}
            onChange={event => onChange({ ...value, partySize: Number(event.target.value) || undefined })}>
            <option value="">Any</option>
            {Array.from({ length: 11 }, (_, index) => <option key={index} value={index + 2}>{index + 2}</option>)}
          </select>
        </label>
        <label className="flex flex-wrap items-center gap-2">Set menu per person (AUD)
          <input type="number" min="0.01" step="0.01" max="9999" className={control + " w-28 text-base"} placeholder="Any" value={value.maxPerPerson ?? ""}
            onChange={event => onChange({ ...value, maxPerPerson: event.target.valueAsNumber > 0 ? event.target.valueAsNumber : undefined })} />
        </label>
      </div>
      <div className="md:col-span-2">
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" checked={!!value.avoidNoise}
          onChange={event => onChange({ ...value, avoidNoise: event.target.checked })} />Exclude noise and tight seating warnings</label>
        <p className="text-ink-2">For conversation, ask for a table away from speakers and busy service areas. A venue without a warning may still be loud.</p>
      </div>
      {venues && <fieldset className="min-w-0 space-y-2 md:col-span-2">
        <legend className="scroll-mt-20 font-semibold">Dinner shortlist</legend>
        <label className="flex flex-wrap items-center gap-2">Brief type
          <select ref={typePicker} className={control} value={briefType} onChange={e => setBriefType(e.target.value as BriefType)}>
            <option>Client</option><option>Team</option><option>Confidential</option>
          </select>
        </label>
        <p className="text-ink-2">Up to three menus checked within 90 days. Known group limits apply. Your starting point and walk estimates stay out of both copies. {briefType === "Confidential"
          ? "Only listed private rooms that meet known guest minimums are included. Confirm exclusive use, sound privacy and minimum spend."
          : "Choose Confidential to require a listed private room."}</p>
        <BriefComparison key={city + draft.revision} initial={draft.initial} city={city} venues={venues} value={value} type={briefType}
          onRiskChange={setAtRisk}
          onResume={(type, partySize) => {
            setBriefType(type);
            onChange({ ...value, partySize });
          }} />
      </fieldset>}
      <div className="space-y-2">
        <p className="font-semibold">Start from an office, hotel or landmark</p>
        <form className="flex gap-2" onSubmit={event => { event.preventDefault(); void lookup(); }}>
          <input ref={officeInput} className={control + " min-w-0 flex-1 text-base"} aria-label="Office or landmark" placeholder="Office, hotel or landmark" value={query}
            maxLength={60} onChange={event => {
              request.current?.abort();
              setQuery(event.target.value);
              setCandidate(undefined);
              setMessage("");
            }} />
          <button className={control} disabled={query.trim().length < 2}>Look up</button>
        </form>
        <p className="text-ink-2">The office controls use this starting point. Address searches go to Photon. Latitude, longitude lookups stay on this device.</p>
        {candidate && <button className={control} onClick={() => {
          applyOffice(candidate);
          setCandidate(undefined);
          setQuery("");
        }}>Use {candidate.label} ({candidate.lat.toFixed(4)}, {candidate.lng.toFixed(4)})</button>}
        <div className="flex flex-wrap gap-2">
          {value.office && <button className={control} onClick={() => applyOffice()}>Clear office</button>}
          {value.office?.city === city && nearbyOffice(value.office, config.center) && !sameOffice(saved, value.office) && <button className={control} onClick={() => remember(value.office)}>Save on device</button>}
          {saved && !sameOffice(saved, value.office) && <button className={control} onClick={() => applyOffice(saved)}>Use saved office</button>}
          {saved && <button className={control} onClick={() => remember()}>Forget saved office</button>}
        </div>
        <p role="status">{message}</p>
        <label className="flex min-h-11 items-center gap-2">
          <input type="checkbox" disabled={!value.office} checked={!!value.office && !!value.walk10}
            onChange={event => onChange({ ...value, walk10: event.target.checked })} />
          Within a 10-minute walk of the office (estimate)
        </label>
        <p className="text-ink-2">{!value.office && "Choose a starting point first. "}The limit uses an 800 m straight-line radius at 4.8 km/h. Actual walking routes may take longer.</p>
      </div>
      <DinnerPresets key={city} city={city} value={value} saved={saved} onChange={onChange} />
    </div>
  </details></>;
}
