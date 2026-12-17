"use client";

import { useEffect, useId, useRef, useState } from "react";
import type { Venue } from "@/lib/types";
import { isSafeHttpUrl } from "@/lib/url-safety";
import { menuPrice, reviewMenuText } from "@/lib/menu-import";

const fields = {
  hours_summary: "Opening hours",
  address: "Address",
  name: "Venue name",
  price: "Price range",
  booking_url: "Booking link",
};
type Field = keyof typeof fields;
const input = "mt-1 block min-h-11 w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base font-normal";
const button = "inline-flex min-h-11 items-center rounded-full border border-line-strong px-4 py-2 font-bold hover:bg-subtle";

function publicLink(value: string) {
  if (!isSafeHttpUrl(value) || !/^https?:\/\/[^/\s]/i.test(value) || /[\s\\]/.test(value)) return false;
  const host = new URL(value).hostname;
  return /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(host)
    && !/\.(localhost|local|internal|lan|home|invalid)$/i.test(host);
}

export function VenueCorrection({ venue }: { venue: Venue }) {
  return <CorrectionDraft key={`${venue.city}:${venue.id}`} venue={venue} />;
}

function jsonDownload(value: object) {
  return `data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(value, null, 2))}`;
}

function MenuTextImport({ apply }: { apply: (text: string) => void }) {
  const [preview, setPreview] = useState("");
  const [message, setMessage] = useState("");
  const reader = useRef<FileReader | null>(null);
  useEffect(() => () => reader.current?.abort(), []);

  function load(file?: File) {
    reader.current?.abort();
    setPreview("");
    setMessage("");
    if (!file) return;
    if (!/\.txt$/i.test(file.name) || file.size > 16384) {
      setMessage("Choose a .txt file up to 16 KB.");
      return;
    }
    const next = new FileReader();
    reader.current = next;
    next.onerror = () => setMessage("Could not read this file. Try again or enter prices below.");
    next.onload = () => {
      const text = String(next.result);
      const { items, skipped, conflicts, duplicates } = reviewMenuText(text);
      if (!items.length || skipped.length || conflicts.length || duplicates.length || /[\0\uFFFD]/.test(text)) {
        setMessage("Nothing imported. Remove repeated dishes and check each line has one dish and price.");
        return;
      }
      setPreview(items.map(item => item.name + " " + menuPrice(item.cents)).join("\n"));
    };
    next.readAsText(file);
  }

  return <div className="space-y-2">
    <label className="block font-semibold">Import menu text
      <input className="block min-h-11 w-full" type="file" accept=".txt" onChange={e => {
        load(e.target.files?.[0]);
        e.target.value = "";
      }} />
    </label>
    <p>Use a .txt file up to 16 KB with one dish per line, like Soup $12. The file stays on this device.</p>
    {message && <p role="alert">{message}</p>}
    {preview && <>
      <pre className="max-h-48 overflow-auto whitespace-pre-wrap break-words">{preview}</pre>
      <button type="button" className={button} onClick={() => {
        apply(preview);
        setPreview("");
      }}>Replace menu correction with these prices</button>
    </>}
  </div>;
}

function StaffChecklist({ request, fileId, staffOnly = false }: {
  request: { branch: string; source: string };
  fileId: string;
  staffOnly?: boolean;
}) {
  const id = useId();
  const [branchMatches, setBranchMatches] = useState(false);
  const [firstParty, setFirstParty] = useState(false);
  const [sourceDate, setSourceDate] = useState("");
  const [claim, setClaim] = useState("");
  const [proof, setProof] = useState("");
  const [includeMenu, setIncludeMenu] = useState(false);
  const [menuUrl, setMenuUrl] = useState("");
  const [menuDate, setMenuDate] = useState("");
  const [pricing, setPricing] = useState("");
  const [correction, setCorrection] = useState("");
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: "Australia/Sydney" }).format(new Date());
  const dateError = sourceDate.length > 0 && (sourceDate.length !== 10 || sourceDate > today);
  const extended = !!claim || includeMenu;
  const menuUrlError = !!menuUrl && !publicLink(menuUrl.trim());
  const menuDateError = !!menuDate && (menuDate.length !== 10 || menuDate > today);
  const contactError = includeMenu && [menuUrl, pricing, correction].some(value =>
    /@|%40|(?:\+61|0)[23478](?:[ ()-]*\d){8}\b/i.test(value));
  const parsed = reviewMenuText(correction);
  const validItems = parsed.items.length > 0 && !parsed.skipped.length && !parsed.conflicts.length &&
    !parsed.duplicates.length && !/[\0\uFFFD]/.test(correction);
  const menuReady = menuUrl.trim() && !menuUrlError && menuDate && !menuDateError
    && pricing.trim() && validItems && !contactError;
  const pending = [
    !branchMatches && "Confirm the source matches this branch.",
    (!sourceDate || dateError) && "Enter a valid publication or update date.",
    staffOnly && !extended && "Choose a claim or menu review.",
    extended && !proof && "Identify the branch proof on the source.",
    includeMenu && !menuReady && "Complete the menu details. Enter one unique item and price per line, like Soup $12.",
    !firstParty && "Confirm your venue published the source.",
  ].filter(Boolean);
  const review = {
    ...request,
    sourceVerified: false,
    staffChecklist: { branchMatches: true, firstPartySource: true, sourceDate },
    manualReviewRequired: true,
    ...(extended && { branchProof: { branch: request.branch, source: request.source, evidence: proof } }),
    ...(claim && { venueClaim: { requestedRole: claim, status: "unverified", authorityGranted: false } }),
    ...(includeMenu && { menuReview: {
      source: menuUrl.trim(), menuDate, pricingConditions: pricing.trim(),
      correction: correction.trim(), status: "unverified", published: false,
    } }),
  };

  return <fieldset className="min-w-0 space-y-3 rounded-xl border border-line p-3">
    <legend className="px-1 font-bold">Venue staff checklist</legend>
    <p>For manual review, use a dated page your venue published, such as an official menu or announcement.</p>
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" className="size-5 shrink-0" checked={branchMatches}
        onChange={e => setBranchMatches(e.target.checked)} />
      The source identifies the same branch as this listing.
    </label>
    <label className="block font-semibold">Date published or updated on the source
      <input className={input} type="date" max={today} value={sourceDate}
        aria-invalid={dateError} aria-describedby={dateError ? id : undefined}
        onChange={e => {
          setSourceDate(e.target.value);
          setFirstParty(false);
        }} />
    </label>
    {dateError && <p id={id} role="alert">Use a date on or before today.</p>}
    <fieldset className="min-w-0 space-y-3" onChange={() => setFirstParty(false)}>
      <legend className="font-bold">{staffOnly ? "Choose a claim, menu feedback or both" : "Optional staff requests"}</legend>
      <p>Local draft only. No claim grants access and no changes are published. Leave out names and personal contact details.</p>
      <label className="block font-semibold">Venue claim or representative request
        <select className={input} value={claim} onChange={e => setClaim(e.target.value)}>
          <option value="">No claim</option>
          <option value="owner">Request review as owner</option>
          <option value="representative">Request review as venue representative</option>
        </select>
      </label>
      <label className="flex min-h-11 items-center gap-3">
        <input type="checkbox" className="size-5 shrink-0" checked={includeMenu}
          onChange={e => setIncludeMenu(e.target.checked)} />
        Include a menu review
      </label>
      {extended && <label className="block font-semibold">Branch proof on the public source
        <select required className={input} value={proof} onChange={e => setProof(e.target.value)}>
          <option value="">Choose what identifies this branch</option>
          <option value="street_address">Street address</option>
          <option value="branch_name">Branch name</option>
        </select>
      </label>}
      {includeMenu && <>
        <label className="block font-semibold">Official menu URL for this branch
          <input required type="url" className={input} value={menuUrl} aria-invalid={menuUrlError}
            onChange={e => setMenuUrl(e.target.value)} />
        </label>
        {menuUrlError && <p role="alert">Use a public menu link without login details.</p>}
        <label className="block font-semibold">Menu date
          <input required type="date" className={input} max={today} value={menuDate} aria-invalid={menuDateError}
            onChange={e => setMenuDate(e.target.value)} />
        </label>
        {menuDateError && <p role="alert">Use a menu date on or before today.</p>}
        <label className="block font-semibold">Pricing conditions (days, surcharges or none)
          <textarea required className={input} value={pricing} onChange={e => setPricing(e.target.value)} />
        </label>
        <MenuTextImport apply={text => {
          setCorrection(text);
          setFirstParty(false);
        }} />
        <label className="block font-semibold">Menu correction (item and proposed price)
          <textarea required className={input} value={correction} onChange={e => setCorrection(e.target.value)} />
        </label>
        {contactError && <p role="alert">Remove contact details from the menu fields.</p>}
        <p role="status">{menuReady
          ? "Menu details complete. Confirm the branch and source before downloading. Prices remain unverified."
          : "Add a public menu link, menu date, pricing conditions, item and proposed price."}</p>
      </>}
    </fieldset>
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" className="size-5 shrink-0" checked={firstParty}
        onChange={e => setFirstParty(e.target.checked)} />
      Our venue published this source on the date shown and it supports the proposed change.
    </label>
    <div aria-live="polite" className="space-y-2 rounded-xl bg-subtle p-3">
      {extended && <p>Unverified draft. Each request requires manual review.</p>}
      {pending.length ? <>
        <p className="font-bold">Before downloading the local review file</p>
        <ul className="list-disc pl-5">{pending.map(step => <li key={String(step)}>{step}</li>)}</ul>
      </> : <>
        <p className="font-bold">Local preview only · Nothing sent</p>
        <p>{request.branch} · {new URL(request.source).hostname} · {sourceDate}</p>
        <a className={button} download={`correction-${fileId}-review.json`} href={jsonDownload(review)}>
          Download unverified review (JSON)
        </a>
        <p>Share the file separately for manual review. A reviewer still needs to check ownership and the source before any listing change.</p>
      </>}
    </div>
  </fieldset>;
}

function CorrectionDraft({ venue }: { venue: Venue }) {
  const id = useId();
  const [field, setField] = useState<Field>("hours_summary");
  const [branch, setBranch] = useState("");
  const [proposed, setProposed] = useState("");
  const [source, setSource] = useState("");
  const [reason, setReason] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [staffOnly, setStaffOnly] = useState(false);
  const branchInput = useRef<HTMLInputElement>(null);
  const reviewHeading = useRef<HTMLHeadingElement>(null);
  const wasReviewing = useRef(false);
  useEffect(() => {
    if (reviewing) reviewHeading.current?.focus();
    else if (wasReviewing.current) branchInput.current?.focus();
    wasReviewing.current = reviewing;
  }, [reviewing]);

  const staffIdentity = {
    status: "draft", ownershipVerified: false,
    venueId: venue.id, city: venue.city, venueName: venue.name,
  };
  const request = {
    ...staffIdentity, branch: branch.trim(),
    field, current: venue[field] ?? null, proposed: proposed.trim(),
    source: source.trim(), reason: reason.trim(),
  };
  const sourceError = source && !publicLink(request.source);
  const changeError = proposed && (field === "booking_url" && !publicLink(request.proposed)
    ? "Enter a public booking URL."
    : request.proposed === request.current?.trim() ? "Enter a different value." : "");
  const ready = request.branch && request.proposed && request.reason && request.source && !sourceError && !changeError;
  const fileId = venue.id.replace(/[^a-z0-9_-]/gi, "-");

  return <details className="rounded-2xl border border-line bg-surface p-4 text-sm [overflow-wrap:anywhere]">
    <summary className="cursor-pointer py-2 font-bold">Own this venue or work here? Prepare a correction, claim or menu feedback for {venue.name}</summary>
    <p className="font-semibold">{venue.name} · {venue.address || venue.neighborhood}</p>
    <p className="my-3 text-muted">Unverified draft. Review and download a local copy. Nothing is sent and the listing stays unchanged.</p>
    {!reviewing && <label className="flex min-h-11 items-center gap-3 font-semibold">
      <input type="checkbox" className="size-5 shrink-0" checked={staffOnly}
        onChange={e => setStaffOnly(e.target.checked)} />
      Prepare a claim or menu feedback without changing listing details
    </label>}
    {staffOnly ? <div className="space-y-3">
      <p>Identify the branch and link to a dated public page from your venue. For menu feedback, you can use the official menu.</p>
      <label className="block font-semibold">Branch or street address
        <input required className={input} value={branch} onChange={e => setBranch(e.target.value)} />
      </label>
      <label className="block font-semibold">Public source URL
        <input required type="url" className={input} value={source} aria-invalid={!!sourceError} onChange={e => setSource(e.target.value)} />
      </label>
      {sourceError && <p role="alert">Enter a public HTTP or HTTPS link without login details.</p>}
      {request.branch && request.source && !sourceError && <StaffChecklist
        key={JSON.stringify([request.branch, request.source])} staffOnly fileId={fileId}
        request={{ branch: request.branch, source: request.source, ...staffIdentity }} />}
    </div> : reviewing ? <section aria-label="Correction review" className="space-y-3">
      <h3 tabIndex={-1} ref={reviewHeading} className="font-bold">Review correction</h3>
      <dl className="grid grid-cols-2 gap-3 whitespace-pre-wrap">
        <div className="col-span-2"><dt className="font-semibold">Branch</dt><dd>{request.branch}</dd></div>
        <div><dt className="font-semibold">Current {fields[field].toLowerCase()}</dt><dd>{request.current || "Not listed"}</dd></div>
        <div><dt className="font-semibold">Proposed {fields[field].toLowerCase()}</dt><dd>{request.proposed}</dd></div>
        <div className="col-span-2"><dt className="font-semibold">Public source</dt><dd>{request.source}</dd></div>
        <div className="col-span-2"><dt className="font-semibold">Reason</dt><dd>{request.reason}</dd></div>
      </dl>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} onClick={() => setReviewing(false)}>Edit correction</button>
        <a className={button} download={`correction-${fileId}.json`} href={jsonDownload(request)}>
          Download change request (draft only, JSON)
        </a>
      </div>
      <StaffChecklist fileId={fileId} request={request} />
    </section> : <div className="space-y-3 font-semibold">
      <p className="font-normal">All fields are required. Link to a dated page from your venue that shows the change for this branch and opens without signing in. Leave out personal details.</p>
      <label className="block">Branch or street address
        <input ref={branchInput} required className={input} value={branch} onChange={e => setBranch(e.target.value)} />
      </label>
      <label className="block">Detail to correct
        <select className={input} value={field} onChange={e => {
          setField(e.target.value as Field);
          setProposed("");
        }}>
          {Object.entries(fields).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select>
      </label>
      <p aria-live="polite" className="font-normal">Currently listed: {request.current || "Not listed"}</p>
      <label className="block">Proposed value
        <textarea required className={input} value={proposed} aria-invalid={!!changeError} aria-describedby={changeError ? id + "-change" : undefined} onChange={e => setProposed(e.target.value)} />
      </label>
      {changeError && <p id={id + "-change"} role="alert">{changeError}</p>}
      <label className="block">Public source URL
        <input required type="url" className={input} value={source} aria-invalid={!!sourceError} aria-describedby={sourceError ? id + "-source" : undefined} onChange={e => setSource(e.target.value)} />
      </label>
      {sourceError && <p id={id + "-source"} role="alert">Enter a public HTTP or HTTPS link without login details.</p>}
      <label className="block">Reason for correction
        <textarea required className={input} value={reason} onChange={e => setReason(e.target.value)} />
      </label>
      <button type="button" className={button + " disabled:opacity-50"} disabled={!ready}
        onClick={() => setReviewing(true)}>Review correction</button>
    </div>}
  </details>;
}
