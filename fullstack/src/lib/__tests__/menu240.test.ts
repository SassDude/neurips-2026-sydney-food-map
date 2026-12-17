// @vitest-environment node
import { expect, it } from "vitest";
import { menuEntries, matchedDish } from "../venue-menus";

it("prefers tea over steamed dishes while retaining partial matching", () => {
  const branch = { city: "melbourne", id: "laksa-king" } as const;
  expect(matchedDish(branch, "tea")).toMatchObject({ name: expect.stringMatching(/\btea\b/i), priceAUD: 2 });
  expect(matchedDish(branch, "steame")?.name).toMatch(/steamed/i);
});

it("keeps new branch prices attached to their source and checked day", () => {
  const additions = menuEntries().flatMap(([key, menus]) =>
    menus.filter(m => m.checked === "2026-12-14").map(menu => ({ key, menu })));
  expect(new Set(additions.map(a => a.key)).size).toBeGreaterThanOrEqual(30);
  for (const { menu } of additions) {
    expect(new URL(menu.url).protocol).toBe("https:");
    for (const dish of menu.dishes) {
      if (dish.priceAUD !== undefined) expect(dish.priceAUD).toBeGreaterThan(0);
    }
  }
  expect(matchedDish({ city: "sydney", id: "chat-thai-haymarket" }, "todt mun bpla"))
    .toMatchObject({ priceAUD: 12, url: "https://chatthai.com.au/ct_branches/thaitown/" });
  expect(matchedDish({ city: "melbourne", id: "laksa-king" }, "lobak (6 pcs)"))
    .toMatchObject({ priceAUD: 10.8, checked: "2026-12-14" });
});
