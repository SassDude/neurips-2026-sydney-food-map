"use client";

import { useEffect, useState } from "react";
import { readMetrics, resetMetrics, summarise } from "@/lib/dining-metrics";

export default function Insights() {
  const [summary, setSummary] = useState<ReturnType<typeof summarise>>();
  useEffect(() => {
    const refresh = () => setSummary(summarise(readMetrics()));
    refresh();
    window.addEventListener("storage", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("storage", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, []);
  return <main className="mx-auto max-w-2xl space-y-6 p-6 text-ink">
    <a href="/" className="font-semibold text-accent-ink">← Explore</a>
    <h1 className="font-display text-4xl">Dining insights</h1>
    <p>This view shows activity in this browser. Opening a booking link does not confirm a reservation.</p>
    {process.env.NEXT_PUBLIC_DINING_ANALYTICS === "1" && <p>Shared reporting is enabled. Clearing local metrics leaves aggregate totals unchanged.</p>}
    {summary && [
      ["Repeat use in this browser", summary.activeDays, "Days with a save, directions or booking action after results appeared, counting today and the previous six local days. Practice and shared devices can inflate this count. New or cleared storage can miss days. This cannot measure individual retention."],
      ["Time to first action", summary.decision, "Average from first results to a save, directions or booking action. Last 100 completed visits."],
      ["Recently checked prices", summary.coverage, "Share of the first four matching results with a dish or set price checked in the last 90 days. Each venue counts once per page visit."],
      ["Votes reaching booking links", summary.handoff, "Share of live votes on this device assigned to a table whose booking link the organiser opened. Each vote counts once."]
    ].map(([label, value, detail]) => <section key={label} className="space-y-2 border-t border-line pt-4">
      <h2 className="font-semibold">{label}</h2>
      <p className="text-2xl font-bold">{value}</p><p className="text-ink-2">{detail}</p>
    </section>)}
    <button className="min-h-11 underline" onClick={() => { resetMetrics(); setSummary(summarise(readMetrics())); }}>Clear local metrics</button>
    <p><a href="/beta" className="underline">Try a beta task</a> · <a href="/partners" className="underline">Explore the partner demo</a></p>
  </main>;
}
