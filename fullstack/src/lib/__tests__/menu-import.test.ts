import { afterEach, expect, it, vi } from "vitest";
import { menuStorageKey, menuToday, parseMenuText, readMenuHistory, updateMenuHistory } from "../menu-import";
import { reviewMenuText } from "../menu-import";

it("merges repeated scan lines and flags conflicting prices without guessing sizes", () => {
  const draft = reviewMenuText("• Iced tea 5.50 AUD\nICED  tea $5.50\nIced tea 7\nIced tea large $9\nCoffee 4 / 6");
  expect(draft.duplicates).toEqual(["ICED  tea $5.50"]);
  expect(draft.conflicts).toEqual(["iced tea"]);
  expect(draft.items.map(item => item.cents)).toEqual([550, 700, 900]);
  expect(draft.skipped).toEqual(["Coffee 4 / 6"]);
});

const key = menuStorageKey({ city: "sydney", id: "one" });
it("does not turn a leading decimal into a whole dollar price", () => {
  expect(parseMenuText("Tea .50\nCoffee ,50\nPie $ .75 AUD\nServes 2\nPage 12").items).toEqual([]);
});

it("compares a backdated observation in date order", () => {
  const observe = (date: string, cents: number) => updateMenuHistory(key, {
    save: { date, attribution: "Mine", items: [{ name: "Tea", cents }] }
  });
  observe("2026-01-02", 500);
  const history = observe("2026-01-01", 450);
  expect(history[0].changes).toEqual(["Tea $4.50 → $5.00"]);
  expect(history[1].changes).toEqual([]);
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

it("reads Australian currency and full-width prices while leaving ambiguous rows for review", () => {
  const skipped = ["Tea 4 6", "Soup 12. 50", "Toast 6 — 9", "Pie £8", "Rice AUD 1O"];
  expect(parseMenuText(["Tea…４．５０", "Pie A$8", "Set 2 AUD $ 15", "麺 ＄１２", ...skipped].join("\n"))).toEqual({
    items: [
      { name: "Tea", cents: 450 }, { name: "Pie", cents: 800 },
      { name: "Set 2", cents: 1500 }, { name: "麺", cents: 1200 }
    ],
    skipped
  });
});

it("uses Sydney midnight and rejects impossible or future observations without changing history", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-01-01T13:00:00Z"));
  expect(menuToday()).toBe("2026-01-02");
  const save = (date: string) => updateMenuHistory(key, {
    save: { date, attribution: "Mine", items: parseMenuText("Tea 4").items }
  });
  const history = save("2026-01-02");
  expect(() => save("2026-01-03")).toThrow();
  expect(() => save("2025-02-29")).toThrow();
  expect(readMenuHistory(key)).toEqual(history);
});

it("only pairs names with prices on the same line and preserves uncertain lines", () => {
  expect(parseMenuText("Lunch\r\nPhở ... $ 12.50\nTea....4\nSoup 5,5\n$9\nPie $1O\nRoll $3 / $5")).toEqual({
    items: [{ name: "Phở", cents: 1250 }, { name: "Tea", cents: 400 }, { name: "Soup", cents: 550 }],
    skipped: ["Lunch", "$9", "Pie $1O", "Roll $3 / $5"]
  });
});

it("keeps snapshots separate by city and venue and removes deleted prices from comparisons", () => {
  const save = (text: string) => updateMenuHistory(key, {
    save: { items: parseMenuText(text).items, attribution: " My photo ", date: "2026-01-01" }
  });
  save("Tea 3\nSoup 5");
  const [middle] = save("Tea 4");
  save("Tea 6\nPie 7");
  expect(readMenuHistory(key)[0].changes).toEqual(["Tea $4.00 → $6.00", "Added Pie $7.00"]);
  expect(readMenuHistory(menuStorageKey({ city: "melbourne", id: "one" }))).toEqual([]);
  expect(readMenuHistory(menuStorageKey({ city: "sydney", id: "two" }))).toEqual([]);
  updateMenuHistory(key, { deleteId: middle.id });
  expect(readMenuHistory(key)[0]).toMatchObject({
    attribution: "My photo",
    changes: ["Tea $3.00 → $6.00", "Added Pie $7.00", "Missing from this snapshot: Soup $5.00"]
  });
});

it("rejects empty snapshots and preserves unreadable storage", () => {
  expect(() => updateMenuHistory(key, { save: { items: [], attribution: "Photo", date: "2026-01-01" } })).toThrow();
  localStorage.setItem(key, "invalid");
  expect(() => updateMenuHistory(key, { deleteId: "x" })).toThrow();
  expect(localStorage.getItem(key)).toBe("invalid");
});
