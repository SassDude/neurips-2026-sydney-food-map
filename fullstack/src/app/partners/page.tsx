import type { Metadata } from "next";
import { BrandLogo } from "@/components/BrandLogo";
import { PartnerDemo } from "@/components/PartnerDemo";
import { PricingPilot } from "@/components/PricingPilot";
import { pilotEnabled } from "@/lib/pilots";
import { dinnerVenues, shortlistDinner } from "@/lib/group-dinner";
import { loadAtlasData } from "@/lib/venues-data";

const title = "Sydney dinners for 12 or 30 | Clubs, offices and hotels";
const preview = {
  url: "https://wheresgood.food/partners/opengraph-image",
  width: 1200,
  height: 630,
  alt: "Sydney club dinner demo for 12 or 30 guests at tables of six"
};
const description = "Seat a social club, check a team dinner budget or prepare a hotel shift handover. Try the free Sydney demo with 12 or 30 fictional guests.";
const journeys = [
  { trial: "clubs", role: "Social dinner organisers", action: "Club · Seat 30 guests",
    task: "Find a place for the last guest without moving anyone else. Check the guest appears once in the CSV and give each host only their table’s note." },
  { trial: "companies", role: "Corporate assistants", action: "Office · Budget for 12",
    task: "Prepare a budget for two tables at A$60 per person. Show the meal total separately from drinks, deposits and any minimum spend to check with the venue." },
  { trial: "hotels", role: "Hotel teams", action: "Hotel · Hand over 12 guests",
    task: "Change the Thai table’s venue. Ask the next shift to find the new branch and address in the host note and identify which tables still need confirmation." }
];
export const metadata: Metadata = {
  title,
  description,
  openGraph: { title, description, url: "https://wheresgood.food/partners", type: "website", locale: "en_AU", siteName: "Where’s Good", images: [preview] },
  twitter: { card: "summary_large_image", site: "@wheresgoodfood", title, description, images: [preview] },
  alternates: { canonical: "https://wheresgood.food/partners" }
};

export default function PartnersPage() {
  const showPricing = pilotEnabled("pricing");
  const date = "2027-03-17";
  const venues = dinnerVenues(loadAtlasData("sydney").venues, "sydney");
  const extraCuisines = ["Chinese & Cantonese", "French & Italian", "Steakhouse & Grill"] as const;
  // Only Japanese can have either five or six guests.
  const candidates = new Set([
    ...["Thai", "Japanese", ...extraCuisines].flatMap(cuisine => shortlistDinner(venues, cuisine, date, 6)),
    ...shortlistDinner(venues, "Japanese", date, 5)
  ].map(pick => pick.venue));

  return <main className="mx-auto max-w-6xl px-4 pb-16 text-ink sm:px-8">
    <nav aria-label="Partner navigation" className="flex flex-wrap items-center justify-between gap-3 border-b border-line py-5">
      <a href="/" aria-label="Where’s Good home"><BrandLogo size="sm" /></a>
      <a href="/partner-brief.html" className="inline-flex min-h-11 items-center text-sm font-bold underline">Read the partner brief</a>
    </nav>
    <header className="pt-4 sm:pt-6">
      <h1 className="font-editorial text-4xl leading-tight sm:text-5xl">Plan a Sydney dinner for 12 or 30</h1>
      <p className="mt-2 text-muted">Turn cuisine votes into tables of six. All venues are unconfirmed.</p>
      <p className="mt-3 text-sm">Each link starts a fresh free demo with fictional guests. No bookings or messages are sent.</p>
      <nav aria-label="Choose a dinner demo" className="mt-3 grid gap-2 sm:grid-cols-3">
        {journeys.map(({ trial, role, action }) => (
          <a key={trial} href={`/partners?trial=${trial}#demo`}
            className="flex min-h-11 flex-wrap items-center justify-between gap-x-3 rounded-xl border border-line-strong bg-surface px-4 py-2 hover:bg-subtle sm:flex-col sm:items-start">
            <span className="text-sm text-muted">{role}</span>
            <span className="font-bold text-accent-ink">{action} →</span>
          </a>
        ))}
      </nav>
    </header>
    <a href="#partner-scope" className="mb-2 inline-flex min-h-11 items-center font-bold underline">For budget holders ↓</a>
    <PartnerDemo venues={venues.filter(v => candidates.has(v))} date={date} extraCuisines={extraCuisines} />
    <a href="#live-setup" className="inline-flex min-h-11 items-center font-bold text-accent-ink underline">How live setup works ↓</a>
    <section aria-labelledby="partner-scope" className="mt-8">
      <h2 id="partner-scope" className="font-editorial text-3xl">What a partner pilot could cover</h2>
      <p className="mt-2">Discovery, demo seating plans and exports are free. Use fictional details only.</p>
      <div className="my-5 grid gap-5 sm:grid-cols-3">
        {journeys.map(({ trial, role, task }) => <div key={trial} className="border-t border-line pt-3">
          <h3 className="font-bold">{role}</h3>
          <p className="mt-1 text-sm leading-relaxed text-muted">{task}</p>
        </div>)}
      </div>
      <p className="max-w-3xl">Time the same task with your usual tools and the demo. Count missed details and follow-up questions. Agree how many minutes per dinner you need to save without adding mistakes.</p>
      <p className="mt-3 max-w-3xl">A one-month pilot would need separate approval of scope, fees and cancellation terms. Review the results after a month before deciding whether to continue.</p>
      {showPricing && <a href="#pricing" className="mt-2 inline-flex min-h-11 items-center font-bold underline">Compare hypothetical fees ↓</a>}
    </section>
    {showPricing && <PricingPilot />}
    <footer id="live-setup" className="mt-12 border-t border-line pt-8">
      <h2 className="font-editorial text-4xl">Host your own dinner</h2>
      <p id="live-setup-note" className="mt-3 max-w-2xl">Choose an event name, a date from today through the next year and a maximum of 2–12 guests per table. Have a private way to reach guests. Live setup opens a fresh Sydney planner. Demo details and votes stay behind. Your event starts when you select <strong>Create live event</strong>.</p>
      <p className="mt-2 max-w-2xl text-sm text-muted">Live voting needs an internet connection and storage on the server. If voting is unavailable, collect replies privately and enter them in the manual planner.</p>
      <ol className="my-6 grid gap-6 sm:grid-cols-3">
        {[
          ["Check the invitation", "Enter an event name, date and table size. Check the 7 pm start, host name and colour in the preview. Use the same browser and device to manage your event."],
          ["Share the guest link privately", "Copy the link into your group chat with a voting deadline. Anyone with the link can vote. Ask for a recognisable nickname and an optional second cuisine."],
          ["Close voting and review", "Refresh votes and close voting. Follow up privately with unmatched guests. Confirm each table directly with the restaurant before sending guests the details."]
        ].map(([title, detail], index) => <li key={title}>
          <h3 className="mb-2 font-bold"><span className="mr-2 font-mono text-accent-ink">0{index + 1}</span>{title}</h3>
          <p className="text-sm leading-relaxed text-muted">{detail}</p>
        </li>)}
      </ol>
      <a href="/?organise=1" aria-describedby="live-setup-note"
        className="inline-flex min-h-11 items-center rounded-full border border-line-strong px-5 py-3 text-sm font-bold">
        Start live setup →
      </a>
      {pilotEnabled("venues") && <a href="/?tab=deals#restaurant-owner" className="flex min-h-11 items-center font-bold underline">List or claim your restaurant</a>}
    </footer>
  </main>;
}
