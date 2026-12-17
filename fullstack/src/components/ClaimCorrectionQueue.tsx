"use client";

import { useMutation, useQuery } from "convex/react";
import { useState } from "react";
import { api } from "../../convex/_generated/api";
import { correctionTopics } from "@/lib/claim-correction";

function OwnershipDecision({ unavailable }: { unavailable: boolean }) {
  const [checked, setChecked] = useState(false);
  const [decision, setDecision] = useState("");
  return <>
    {!unavailable && <label className="flex min-h-11 items-center gap-2">
      <input type="checkbox" name="authority" checked={checked} onChange={e => {
        setChecked(e.target.checked);
        if (decision === "verified") setDecision("");
      }} />
      I matched this branch and confirmed the claimant’s authority through an independently sourced venue contact.
    </label>}
    <label className="block">Decision
      <select required name="decision" className="block min-h-11 w-full bg-surface"
        value={decision} onChange={e => setDecision(e.target.value)}>
        <option value="">Select after checking evidence</option>
        {correctionTopics.map(t => <option key={t} value={t}>Reject · {t}</option>)}
        <option value="verified" disabled={unavailable || !checked}>Verify ownership and publish approved details</option>
      </select>
    </label>
  </>;
}

export function ClaimCorrectionQueue() {
  const [cursors, setCursors] = useState<string[]>([]);
  const result = useQuery(api.offers.pendingClaimsForReview, { cursor: cursors.at(-1) ?? null });
  const review = useMutation(api.offers.reviewPendingClaim);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  if (result === null || (!result && !cursors.length)) return null;
  const rows = result?.page ?? [];
  const next = result?.nextCursor;

  return <details className="rounded-xl border border-line p-3 text-sm">
    <summary className="cursor-pointer py-2 font-bold">Review pending claims</summary>
    <div className="flex items-center justify-between gap-2">
      <button type="button" className="min-h-11 underline disabled:opacity-50" disabled={busy || !cursors.length}
        onClick={() => { setError(false); setCursors(cursors.slice(0, -1)); }}>Previous page</button>
      <span aria-live="polite">Page {cursors.length + 1}</span>
      <button type="button" className="min-h-11 underline disabled:opacity-50" disabled={busy || !next}
        onClick={() => { if (next) { setError(false); setCursors([...cursors, next]); } }}>Next page</button>
    </div>
    {!result ? <p role="status">Loading claims…</p> : !rows.length && <p>No pending claims on this page.</p>}
    <p>Check the branch, contact, authority, listing and any queued reward independently. Evidence is unverified.</p>
    {error && <p role="alert">Decision failed. Check access and refresh the queue.</p>}
    {rows.map(row => <form key={`${row.claimId}-${row.revision}-${row.updatedAt}-${row.branchSnapshot}`}
      className="space-y-2 border-t border-line py-4 [overflow-wrap:anywhere]"
      onSubmit={async e => {
        e.preventDefault();
        if (busy) return;
        const data = new FormData(e.currentTarget);
        const decision = data.get("decision");
        if (decision === "verified" && (row.branchUnavailable || !data.has("authority"))) return;
        if (typeof decision !== "string" || !decision) return;
        setBusy(true);
        setError(false);
        try {
          await review({
            claimId: row.claimId, revision: row.revision, updatedAt: row.updatedAt, branchSnapshot: row.branchSnapshot,
            ...(decision === "verified" ? { status: "verified" as const, authorityConfirmed: true }
              : { status: "rejected" as const, reason: decision })
          });
        } catch {
          setError(true);
        } finally {
          setBusy(false);
        }
      }}>
      <h4 className="font-bold">{[row.venueName, row.neighborhood, row.city, row.venueId].filter(Boolean).join(" · ")} · {row.evidence ? `Correction · Revision ${row.revision}` : "First submission"}</h4>
      {row.lat != null && row.lng != null && <p>Branch coordinates ? {row.lat}, {row.lng}</p>}
      {row.branchUnavailable && <p>Branch or claimant unavailable, city changed, or ownership already verified. Verification is disabled.</p>}
      <p>{row.contactName} · {row.ownerEmail}</p>
      {row.previousReason && <p>Previous rejection · {row.previousReason}</p>}
      {row.evidence ? <>
        <p>{row.evidence.topic} · {row.evidence.role} · {row.evidence.address}</p>
        <p>{row.evidence.source} · {row.evidence.date}</p>
      </> : <p>No correction evidence. Confirm authority independently before verification.</p>}
      <p>{[row.venueNotes, row.hours, row.booking, row.instagram].filter(Boolean).join(" · ")}</p>
      {row.couponTitle && <div>
        <p>Verification may publish {row.couponTitle} ({row.couponCode}).</p>
        <p>Reward · {[
          row.rewardType?.replaceAll("_", " ") ?? "custom",
          row.discountPercent != null && row.discountPercent + "%",
          row.discountAmountAud != null && "A$" + row.discountAmountAud,
          row.freeItemName
        ].filter(Boolean).join(" · ")}</p>
        <p>Eligibility · {[
          row.qualifierType?.replaceAll("_", " ") ?? "instant",
          row.requiredMeals != null && row.requiredMeals + " meals",
          row.requiredSpendAud != null && "A$" + row.requiredSpendAud,
          row.spendMode?.replaceAll("_", " "), row.radiusKm + " km radius"
        ].filter(Boolean).join(" · ")}</p>
      </div>}
      <OwnershipDecision key={String(!!row.branchUnavailable)} unavailable={!!row.branchUnavailable} />
      <button disabled={busy} className="min-h-11 font-bold underline">Record decision</button>
    </form>)}
  </details>;
}
