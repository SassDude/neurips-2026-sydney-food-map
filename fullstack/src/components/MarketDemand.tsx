import { EXPANSION_REGIONS } from "@/lib/location";
import type { CityVoteSummary } from "./CityAndTrends";

export function MarketDemand({ votes, shared }: { votes: CityVoteSummary; shared: boolean }) {
  const markets = EXPANSION_REGIONS.map(({ slug, name }) => ({
    slug, name, count: votes.counts[slug] ?? 0,
    pending: votes.pendingCities?.includes(slug),
    leads: new Set((votes.nominations[slug] ?? []).map(n => n.spot.trim().toLowerCase()).filter(Boolean)).size
  })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const pending = markets.some(m => m.pending);
  const top = markets[0];
  const winner = shared && !pending && top?.count > 0 && top.count > markets[1]?.count;
  return <details className="rounded-xl border border-line bg-surface px-3 text-sm">
    <summary className="min-h-11 cursor-pointer py-3 font-semibold">Compare city requests</summary>
    <p>{!shared ? "This browser only. Local requests cannot measure citywide demand."
      : pending ? "Some counts are syncing. Wait for complete results."
      : winner ? `${top.name} has the most requests. Check local venue coverage before considering a trial.`
      : "No single city leads the available requests."}</p>
    <table className="my-3 w-full text-left tabular-nums">
      <thead><tr><th>City</th><th>Requests</th><th>Leads</th></tr></thead>
      <tbody>{markets.map(m => <tr key={m.slug}>
        <th scope="row" className="py-1 font-medium">{m.name}</th>
        <td>{m.pending ? "Syncing" : m.count}</td><td>{m.leads}</td>
      </tr>)}</tbody>
    </table>
    <p className="pb-3 text-muted">Leads count distinct suggestions in the available sample. They are unverified. No new city has launched.</p>
  </details>;
}
