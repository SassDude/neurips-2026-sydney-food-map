import { z } from "zod";
import { menuIdentity } from "./menu-identity";
import type { Venue } from "./types";

const itemSchema = z.object({
  name: z.string().trim().min(1),
  cents: z.number().int().nonnegative()
});
type MenuItem = z.infer<typeof itemSchema>;

const snapshotSchema = z.object({
  id: z.string().min(1),
  date: z.iso.date(),
  attribution: z.string().trim().min(1),
  items: z.array(itemSchema).min(1),
  changes: z.array(z.string())
});
export type MenuSnapshot = z.infer<typeof snapshotSchema>;

export function menuStorageKey(venue: Pick<Venue, "city" | "id">) {
  return `wg:menu:v1:${venue.city}:${venue.id}`;
}

const localDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit"
});

export function menuToday() {
  return localDay.format(new Date());
}

// Apply this on new saves only so older snapshots stay readable and deletable.
export function validMenuDate(date: string) {
  return z.iso.date().safeParse(date).success && date >= "0001-01-01" && date <= menuToday();
}

export function parseMenuText(text: string) {
  const { items, skipped } = reviewMenuText(text);
  return { items, skipped };
}

export function reviewMenuText(text: string) {
  const items: MenuItem[] = [];
  const skipped: string[] = [];
  const duplicates: string[] = [];
  const prices = new Map<string, Set<number>>();
  for (const raw of text.split(/\r\n?|\n/)) {
    const line = raw.trim();
    if (!line) continue;
    // Only accept a terminal price. Never guess digits or pair adjacent lines.
    const normalized = line.replace(/[０-９＄．，]/g, char => char.normalize("NFKC"))
      .replace(/(\d)\s*AUD$/i, "$1").replace(/^[•●▪]\s*/, "");
    if (/^(?:serves?|servings?|people|guests?|table|page)\s*:?\s*\d+$/i.test(normalized) ||
        /(?:^|[\s$]|AUD)[.,]\d{1,2}$/i.test(normalized)) {
      skipped.push(line);
      continue;
    }
    const match = /^(.+?)(\s+|\.{2,}\s*|…+\s*|\s*(?:\bAUD\s*\$?|\bA\$|\$)\s*)(\d{1,3})(?:[.,](\d{1,2}))?$/i.exec(normalized);
    const name = match?.[1].replace(/[.…\s]+$/, "") ?? "";
    // Reject split decimals, ranges and columns of bare prices instead of
    // silently treating the first number as part of the dish.
    if (!match || !/\p{L}/u.test(name) || /[$€£¥]|\d\s*[-–—/,]$|\bAUD$/i.test(name)
      || (/\d$/.test(name) && !/[$A]/i.test(match[2]))) {
      skipped.push(line);
      continue;
    }
    const cents = Number(match[3]) * 100 + Number((match[4] ?? "").padEnd(2, "0"));
    const key = menuIdentity(name.normalize("NFC"));
    const seen = prices.get(key) ?? new Set<number>();
    if (seen.has(cents)) {
      duplicates.push(line);
      continue;
    }
    seen.add(cents);
    prices.set(key, seen);
    items.push({ name, cents });
  }
  const conflicts = [...prices].filter(([, values]) => values.size > 1).map(([name]) => name);
  return { items, skipped, duplicates, conflicts };
}

export const menuPrice = (cents: number) => `$${(cents / 100).toFixed(2)}`;

// An absent dish may simply be on another page.
function compareMenus(previous: MenuItem[], current: MenuItem[]) {
  const remaining = [...previous];
  const changes: string[] = [];
  const unmatched = current.filter(item => {
    const index = remaining.findIndex(old => menuIdentity(old.name) === menuIdentity(item.name) && old.cents === item.cents);
    if (index < 0) return true;
    remaining.splice(index, 1);
    return false;
  });
  for (const item of unmatched) {
    const index = remaining.findIndex(old => menuIdentity(old.name) === menuIdentity(item.name));
    if (index < 0) changes.push(`Added ${item.name} ${menuPrice(item.cents)}`);
    else {
      const [old] = remaining.splice(index, 1);
      changes.push(`${item.name} ${menuPrice(old.cents)} → ${menuPrice(item.cents)}`);
    }
  }
  return changes.concat(remaining.map(item => `Missing from this snapshot: ${item.name} ${menuPrice(item.cents)}`));
}

export function readMenuHistory(key: string): MenuSnapshot[] {
  const raw = window.localStorage.getItem(key);
  return raw === null ? [] : snapshotSchema.array().parse(JSON.parse(raw));
}

export function updateMenuHistory(key: string, action:
  | { save: Pick<MenuSnapshot, "date" | "attribution" | "items"> }
  | { deleteId: string }
) {
  const history = readMenuHistory(key);
  if ("save" in action) {
    if (!validMenuDate(action.save.date)) throw new Error("Invalid menu observation date");
    const entry = snapshotSchema.parse({ ...action.save, id: crypto.randomUUID(), changes: [] });
    history.unshift(entry);
  } else {
    const index = history.findIndex(entry => entry.id === action.deleteId);
    if (index < 0) return history;
    history.splice(index, 1);
  }
  // Stable sort preserves newest-save-first for observations on the same day.
  history.sort((a, b) => b.date.localeCompare(a.date));
  history.forEach((entry, index) => {
    const previous = history[index + 1];
    entry.changes = previous ? compareMenus(previous.items, entry.items) : [];
  });
  if (history.length) window.localStorage.setItem(key, JSON.stringify(history));
  else window.localStorage.removeItem(key);
  return history;
}
