"use client";

import { useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";

export function ApprovedMentions({venueId}: {venueId: string}) {
  const data = useQuery(api.reviewLab.published, {venueId});
  if (!data?.sources.length) return null;
  return (
    <section className="space-y-3 rounded-xl border border-line p-3">
      {data.dishes.length > 0 && <>
        <h3 className="text-sm font-bold">What to order</h3>
        <ul className="space-y-1 text-sm">
          {data.dishes.map(({name, count}) => (
            <li key={name} className="flex justify-between gap-2">
              <span>{name}</span>
              <span className="text-muted">{count} {count === 1 ? "author" : "authors"}</span>
            </li>
          ))}
        </ul>
      </>}
      <h3 className="text-xs font-semibold text-muted">Reviewed sources</h3>
      <ul className="divide-y divide-line text-sm">
        {data.sources.map(source => (
          <li key={source._id}>
            <a className="block py-3 underline underline-offset-4" href={source.url}
               target="_blank" rel="noopener noreferrer">
              {source.author} · {new URL(source.url).hostname.replace(/^www\./, "")}
              {source.sponsored && " · Possible promotion"}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
