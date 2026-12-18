import { v } from "convex/values";

export const reviewFields = {
  url: v.string(),
  author: v.string(),
  note: v.string(),
  content: v.string(),
  candidates: v.array(v.string()),
  dishes: v.array(v.string()),
  recommendedDishes: v.optional(v.array(v.string())),
  venueHints: v.array(v.string()),
  disclosure_signal: v.boolean(),
  publishedAt: v.optional(v.string())
};

export function sourceKey(raw: string) {
  const url = new URL(raw);
  if (url.protocol !== "https:" || url.username || url.password || url.port || raw.length > 2048)
    throw new Error("Invalid review URL");
  const host = url.hostname.replace(/^(www|m)\./, "");
  const path = url.pathname.replace(/\/$/, "");
  if (host === "youtube.com" || host === "youtu.be") {
    const id = host === "youtu.be" ? path.slice(1) : url.searchParams.get("v");
    if (id && /^[\w-]{11}$/.test(id)) return "youtube:" + id;
  }
  if (host === "instagram.com" || host === "instagr.am") {
    const match = path.match(/^\/(?:p|reel|tv)\/([\w-]+)$/);
    if (match) return "instagram:" + match[1];
  }
  if (host === "tiktok.com" && /\/video\/\d+$/.test(path)) return "tiktok:" + path.split("/").pop();
  if (["x.com", "twitter.com"].includes(host) && /\/status\/\d+$/.test(path))
    return "x:" + path.split("/").pop();
  return host + path + (path ? "" : url.search);
}

type Mention = {
  venueId: string; venueName?: string; author: string; dishes: string[]; sponsored: boolean;
  publishedMs: number; url: string;
};

function normalize(label: string) {
  return label.trim().toLowerCase().replace(/^@/, "").replace(/\s+/g, " ");
}

export function consensus(rows: Mention[]) {
  const votes = new Map<string, { name: string; authors: Set<string> }>();
  for (const row of rows) {
    const author = normalize(row.author);
    if (row.sponsored || !author) continue;
    for (const dish of row.dishes) {
      const key = normalize(dish);
      if (!key) continue;
      const item = votes.get(key) ?? { name: dish, authors: new Set<string>() };
      item.authors.add(author);
      votes.set(key, item);
    }
  }
  return [...votes.values()].map(({name, authors}) => ({ name, count: authors.size }))
    .sort((a,b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 6);
}

// Compare distinct credited authors across adjacent seven-day windows.
export function rising(rows: Mention[], now: number) {
  const week = 7 * 86400000;
  const groups = new Map<string, { recent: Set<string>; prior: Set<string>; latest: Mention }>();
  for (const row of rows) {
    const age = now - row.publishedMs;
    const author = normalize(row.author);
    if (!author || row.sponsored || age < 0 || age >= 2 * week) continue;
    const group = groups.get(row.venueId) ?? { recent: new Set<string>(), prior: new Set<string>(), latest: row };
    (age < week ? group.recent : group.prior).add(author);
    if (row.publishedMs > group.latest.publishedMs) group.latest = row;
    groups.set(row.venueId, group);
  }
  return [...groups.values()].map(({recent, prior, latest}) => ({
    latest, count: recent.size, score: recent.size - prior.size
  })).filter(g => g.count >= 2 && g.score > 0).sort((a,b) => b.score - a.score).slice(0, 4);
}


export const reviewState = v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected"), v.literal("archived"));
export const proof = v.object({
  kind: v.string(), url: v.string(), quote: v.string(), asOf: v.optional(v.string())
});
