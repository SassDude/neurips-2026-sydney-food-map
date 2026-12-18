import { z } from "zod";

const items = z.array(z.string().max(160)).max(30);
const labels = {
  dishes: items.optional(),
  recommendedDishes: items.optional(),
  venueHints: items.optional()
};

const row = z.object({
  url: z.string().max(2048).url().refine(value => {
    if (!URL.canParse(value)) return false;
    const url = new URL(value);
    return url.protocol === "https:" && !url.port && !url.username && !url.password;
  }),
  city: z.string().max(32).optional(),
  publishedAt: z.string().max(64).optional(),
  author: z.string().max(160).default(""),
  note: z.string().max(6000).default(""),
  content: z.string().max(6000).default(""),
  candidates: items.default([]),
  disclosure_signal: z.boolean().default(false),
  extraction: z.object(labels).optional(),
  ...labels
}).transform(({ extraction, ...entry }) => ({
  ...entry,
  dishes: extraction?.dishes ?? entry.dishes ?? [],
  recommendedDishes: extraction?.recommendedDishes ?? entry.recommendedDishes ?? [],
  venueHints: extraction?.venueHints ?? entry.venueHints ?? []
}));

export function readQueue(text: string) {
  const source = JSON.parse(text);
  const entries = Array.isArray(source) ? source : Object.values(source ?? {});
  return z.array(row).min(1).parse(entries);
}

export function dishList(text: string) {
  return Array.from(new Set(text.split(/[,，\n]/).map(item => item.trim()).filter(Boolean)));
}
