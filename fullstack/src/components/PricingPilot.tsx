"use client";

import { useState } from "react";

const clubEventRate = 15;
const clubMonthlyRate = 39;
const options = [
  { id: "club", title: "Club organiser", rate: clubEventRate, unit: "per event", quantity: "Dinners per month",
    detail: "The club would pay for co-host access and scheduled voting reminders." },
  { id: "club-monthly", title: "Club subscription", rate: clubMonthlyRate, unit: "per club per month", quantity: "Dinners per month",
    detail: "The club would get the same co-host access and scheduled reminders for a flat monthly fee." },
  { id: "office", title: "Office team", rate: 49, unit: "per team per month", quantity: "Dinners per month",
    detail: "A company would pay one flat monthly fee per team to reuse team preferences and track client dinner budgets." },
  { id: "restaurant", title: "Restaurant subscription", rate: 29, unit: "per location per month", quantity: "Restaurant locations",
    detail: "Restaurants would pay for group enquiry management. Listing corrections stay free and subscribers get no ranking boost." },
  { id: "referral", title: "Booking referral", rate: 2, unit: "per completed booking", quantity: "Completed bookings per month",
    detail: "A booking partner would pay. Diners pay $0 in referral fees. We would label the link and keep rankings independent." },
  { id: "white-label", title: "White-label invitations", rate: 99, unit: "per event", quantity: "Events per month",
    detail: "A hotel or conference would pay to use its own logo and colours on invitations and host notes." }
] as const;

export function PricingPilot() {
  const [participating, setParticipating] = useState(false);
  return <section id="pricing" aria-label="Pricing research" className="mt-8 space-y-4 rounded-2xl border border-line bg-surface p-5">
    <h2 className="font-editorial text-3xl">Compare dinner planning costs</h2>
    <p>Compare sample AUD fees with the free demo. These hypothetical plans exclude meals, drinks and venue deposits.</p>
    <p id="pricing-consent" className="text-sm text-muted">Practice only. These answers never count as demand or permission to contact you. No contact details required. Nothing is submitted, booked or charged. Skip or stop at any time. Uncheck to erase your answers here. This won’t erase copies or downloads.</p>
    <label className="flex min-h-11 cursor-pointer items-center gap-3 font-bold">
      <input type="checkbox" aria-describedby="pricing-consent" checked={participating} onChange={e => setParticipating(e.target.checked)} />
      Try the optional pricing exercise
    </label>
    {participating && <PricingExercise />}
  </section>;
}

function CopyDraft({ draft }: { draft: string }) {
  const [message, setMessage] = useState("");
  async function copy() {
    try {
      await navigator.clipboard.writeText(draft);
      setMessage("Draft copied.");
    } catch {
      setMessage("Select the draft above and copy it manually.");
    }
  }
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" className="min-h-11 rounded-full border border-line-strong px-4 font-bold" onClick={copy}>Copy draft</button>
    <span aria-live="polite">{message}</span>
  </div>;
}

function PricingExercise() {
  const [role, setRole] = useState("");
  const [choice, setChoice] = useState("");
  const [quantity, setQuantity] = useState("");
  const [minutes, setMinutes] = useState("");
  const [interest, setInterest] = useState("");
  const [review, setReview] = useState(false);
  const [nextStep, setNextStep] = useState("");
  function resetReview() {
    setReview(false);
    setNextStep("");
  }
  const selected = options.find(o => o.id === choice);
  const count = Number(quantity);
  const valid = Number.isInteger(count) && count >= 1 && count <= 100;
  const subscription = choice === "office" || choice === "club-monthly";
  const organiser = subscription || choice === "club";
  const monthly = selected && valid ? selected.rate * (subscription ? 1 : count) : null;
  const hourlyValue = 30;
  const timeValue = organiser && monthly !== null && minutes !== "" ? {
    minutesSavedPerDinner: Number(minutes),
    assumedHourlyValue: hourlyValue,
    monthlyValueLessFee: Number(minutes) * count * hourlyValue / 60 - monthly
  } : undefined;
  const ready = choice === "none" || (monthly !== null && !!interest);
  const trialStep = role === "approver"
    ? "Draft a one-month trial proposal for review"
    : choice === "club"
      ? "Ask for approval for a one-month trial at A$15 per event"
      : "Propose a one-month trial for approval";
  const draft = selected && interest === "Yes" && monthly !== null && nextStep === trialStep ? [
    "Practice only. No request is submitted. This does not count as demand.",
    `Where’s Good · ${selected.title} · Nonbinding pilot enquiry`,
    `Proposed scope: ${selected.detail}`,
    `Sample rate: AUD $${selected.rate} ${selected.unit}. ${selected.quantity}: ${count}.`,
    choice === "referral"
      ? `Estimated monthly partner fee: AUD $${monthly}. Diner referral fee: AUD $0.`
      : `Estimated monthly cost: AUD $${monthly}, excluding meals, drinks and venue deposits.`,
    timeValue && `Illustration only: ${minutes} minutes saved per dinner at AUD $${hourlyValue}/hour. Monthly time value less fee: AUD ${timeValue.monthlyValueLessFee.toFixed(2)}.`,
    organiser && "Compare planning minutes and unmatched guests with the free option before considering another month.",
    nextStep && `Possible next step: ${nextStep}.`,
    "Could we review a one-month trial and agree on dates, included features, total fees including tax, cancellation terms and how to measure success?",
    "This draft authorises no charges or automatic renewal. Any pilot would need separate approval."
  ].filter(Boolean).join("\n") : undefined;
  const answer = {
    researchOnly: true, mode: "practice", countsAsDemand: false, currency: "AUD", proposal: choice,
    interest: interest === "Skip this question" ? null : interest || "declined",
    spendingRole: role || undefined,
    sampleRate: selected?.rate, unit: selected?.unit, quantityLabel: selected?.quantity,
    quantity: selected ? count : null,
    dinnersPerMonth: organiser ? count : null,
    timeValue,
    estimatedMonthlyFee: choice === "referral" ? 0 : monthly,
    estimatedMonthlyPartnerFee: choice === "referral" ? monthly : undefined,
    nextStep: nextStep || undefined,
    draft
  };

  function choose(id: string) {
    const next = options.find(o => o.id === id);
    if (!next || next.quantity !== selected?.quantity) setQuantity("");
    setMinutes("");
    setChoice(id);
    setInterest("");
    resetReview();
  }

  return <>
    <label className="block font-bold">Your role in this decision (optional)
      <select value={role} onChange={e => { setRole(e.target.value); setInterest(""); resetReview(); }}
        className="mt-2 block min-h-11 w-full rounded-lg border border-line-strong bg-surface px-2 font-normal">
        <option value="">Skip this question</option>
        <option value="approver">I can approve spending</option>
        <option value="recommender">I recommend it to someone else</option>
        <option value="observer">I’m just exploring</option>
      </select>
    </label>
    <fieldset className="grid gap-2 sm:grid-cols-2">
      <legend className="mb-2 font-bold">Choose one proposal to test</legend>
      {options.map(o => <label key={o.id} className="flex cursor-pointer items-center gap-3 rounded-xl border border-line-strong p-3 has-[:checked]:bg-accent-soft">
        <input type="radio" name="proposal" checked={choice === o.id} onChange={() => choose(o.id)} />
        <span><strong>{o.title}</strong> · A${o.rate} {o.unit}</span>
      </label>)}
      <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-line-strong p-3 has-[:checked]:bg-accent-soft">
        <input type="radio" name="proposal" checked={choice === "none"} onChange={() => choose("none")} />
        <strong>None of these</strong>
      </label>
    </fieldset>
    {selected && <p>{selected.detail}</p>}
    {choice === "club" && <p>Before calculating, explain in your own words who pays, what’s included and what three events would cost. Then check your estimate below.</p>}
    {selected && <label className="block">{selected.quantity} (1–100)
      <input type="number" min="1" max="100" step="1" value={quantity}
        onChange={e => { setQuantity(e.target.value); setInterest(""); resetReview(); }}
        className="ml-2 min-h-11 w-24 rounded-lg border border-line-strong bg-surface px-2" />
    </label>}
    <p role="status">{choice === "none" ? "Keep current arrangements" : monthly !== null ?
      (choice === "club" ? `A$15 per event × ${count} = A$${monthly} for one month. Meals, drinks and venue deposits are separate.` :
        choice === "referral" ? `Booking partner would pay $${monthly} per month. Diner referral fee $0.` :
        `Estimated monthly fee A$${monthly}. Food and drinks excluded.`) :
      quantity && "Enter a whole number from 1 to 100."}</p>
    {organiser && monthly !== null && <div className="space-y-2 rounded-xl bg-subtle p-4">
      <p><strong>A${(Math.round(monthly * 100 / count) / 100).toFixed(2)} per dinner</strong> on average. Free demo tools cost A$0.</p>
      {choice !== "office" && <p>For the same club tools, paying per event would cost A${clubEventRate * count} this month. The A${clubMonthlyRate} subscription costs less from three dinners a month.</p>}
      {subscription && <p>The monthly fee would still apply in a month with no dinners.</p>}
      <label className="block">Minutes saved per dinner compared with free tools (optional)
        <select value={minutes} onChange={e => { setMinutes(e.target.value); setInterest(""); resetReview(); }}
          className="mt-2 block min-h-11 w-full rounded-lg border border-line-strong bg-surface px-2">
          <option value="">Skip the time comparison</option>
          {[0, 10, 15, 30, 60, 90].map(n => <option key={n} value={n}>{n} minutes</option>)}
        </select>
      </label>
      <p aria-live="polite">At a hypothetical A${hourlyValue}/hour, you’d need to save {Math.ceil(monthly * 60 / hourlyValue)} minutes a month to cover the fee.
        {timeValue && (timeValue.monthlyValueLessFee === 0
          ? " The example breaks even."
          : ` The value of that time is A$${Math.abs(timeValue.monthlyValueLessFee).toFixed(2)} ${timeValue.monthlyValueLessFee > 0 ? "above" : "below"} break-even.`)}</p>
    </div>}
    {monthly !== null && <fieldset>
      <legend className="font-bold">{role === "approver"
        ? `Would you budget A$${monthly} for one month of this proposal?`
        : role === "recommender" ? `Would you recommend spending A$${monthly} for one month?`
        : subscription ? `Would your ${choice === "office" ? "team" : "club"} choose A$${monthly} a month over the free tools?`
        : choice === "club"
        ? "Would your club pay A$15 per event for these tools? (optional)"
        : choice === "referral" ? "Would the booking partner pay this amount?" : "Would your organisation pay this amount?"}</legend>
      <div className="flex flex-wrap gap-x-6">
        {["Yes", "Unsure", "No", "Skip this question"].map(value => <label key={value} className="flex min-h-11 cursor-pointer items-center gap-2">
          <input type="radio" name="interest" checked={interest === value}
            onChange={() => { setInterest(value); resetReview(); }} />{value}
        </label>)}
      </div>
    </fieldset>}
    <button type="button" className="min-h-11 rounded-full bg-ink px-4 font-bold text-ink-fg disabled:opacity-50"
      disabled={!ready} onClick={() => setReview(true)}>Review my answer</button>
    <button type="button" className="ml-4 min-h-11 underline" onClick={() => { setRole(""); choose(""); }}>Clear</button>
    {review && ready && <div className="space-y-2">
      <p><strong>{selected ? `${selected.title} · ${interest}` : "None of these"}</strong> · What would make you change your choice?</p>
      {interest === "Yes" && <p>Yes shows interest only in this hypothetical exercise. Choosing a next step sends no request and gives no permission to contact you.</p>}
      {selected && interest === "Yes" && <div className="space-y-2">
        <label className="block font-bold" htmlFor="pilot-step">What would you do next? (optional)</label>
        <select id="pilot-step" value={nextStep} onChange={e => setNextStep(e.target.value)}
          className="min-h-11 w-full rounded-lg border border-line-strong bg-surface px-2">
          <option value="">Leave undecided</option>
          <option>Review costs with the budget holder</option>
          <option>Discuss a 15-minute walkthrough</option>
          <option>{trialStep}</option>
          <option>Take no further action</option>
        </select>
      </div>}
      {draft && <div className="space-y-2">
        <label className="block font-bold" htmlFor="pilot-enquiry">Pilot enquiry draft</label>
        <p id="pilot-explanation">Review the scope and sample cost with your budget holder. Copy or download the draft for your records. Nothing is sent or billed here.</p>
        <textarea id="pilot-enquiry" readOnly aria-describedby="pilot-explanation" rows={9}
          className="w-full rounded-lg border border-line-strong bg-surface p-3 text-base"
          value={draft} />
        <CopyDraft key={draft} draft={draft} />
      </div>}
      <a className="inline-flex min-h-11 items-center underline" download="dinner-pricing-research.json"
        href={"data:application/json;charset=utf-8," + encodeURIComponent(JSON.stringify(answer))}>Download my answer</a>
    </div>}
  </>;
}
