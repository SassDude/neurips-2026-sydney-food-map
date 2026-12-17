// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { VenueMenu } from "@/components/VenueMenu";
import type { Venue } from "../types";
import { getSetMenu, getVenueMenus, menuEntries, menuFreshness, menuMatches, sampleDish, validMenuDay } from "../venue-menus";
import { loadAtlasData } from "../venues-data";

const hubert = { city: "sydney", id: "restaurant-hubert" } as const;

it("keeps existing and supplemental dishes searchable without repeating priced dishes", () => {
  const branch = { city: "sydney", id: "mecca-bah" } as const;
  expect(menuMatches(branch, "Ispanakli and Feta Boureks")).toBe(true);
  expect(menuMatches(branch, "salmon")).toBe(true);
  for (const [key, editions] of menuEntries()) {
    const seen = new Set<string>();
    for (const menu of editions) {
      if (menu.archived || menu.eventDate || menu.set) continue;
      for (const dish of menu.dishes) {
        if (dish.priceAUD === undefined) continue;
        const name = dish.name.normalize("NFC").toLowerCase().replaceAll("&", "and").replace(/[^\p{L}\p{N}]/gu, "");
        expect(seen.has(name), key + " " + dish.name).toBe(false);
        seen.add(name);
      }
    }
  }
});
const flower = { city: "melbourne", id: "flower-drum" } as const;
const cumulus = { city: "melbourne", id: "cumulus-inc" } as const;

describe("official venue menus", () => {
  it("keeps large group items in the menu without promoting them as everyday samples", () => {
    const cake = { city: "melbourne", id: "pidapipo-degraves" } as const;
    const date = new Date("2026-12-14");
    expect(sampleDish(cake, date)).toBeUndefined();
    expect(getVenueMenus(cake).some(m => m.dishes.some(d => d.name.includes("serves 10")))).toBe(true);
    expect(sampleDish({ city: "sydney", id: "anita-gelato" }, date)).toBeUndefined();
  });
  it("shows a sourced branch example only while its price is recent", () => {
    const branch = { city: "sydney", id: "lilong-darling-square" } as const;
    expect(sampleDish(branch, new Date("2026-12-14"))).toMatchObject({
      priceAUD: 18.8, checked: "2026-12-13", url: expect.stringContaining("LilongDSQ")
    });
    expect(sampleDish(branch, new Date("2027-05-01"))).toBeUndefined();
    expect(sampleDish({ ...branch, city: "melbourne" })).toBeUndefined();
  });
  it("rejects a shared catalogue that would overwrite an inline venue", async () => {
    vi.resetModules();
    vi.doMock("../menu122.ts", () => ({
      menu122: { "sydney:restaurant-hubert": getVenueMenus(hubert) },
    }));
    try {
      await expect(import("../venue-menus")).rejects.toThrow("Duplicate menu venue: sydney:restaurant-hubert");
    } finally {
      vi.doUnmock("../menu122.ts");
      vi.resetModules();
    }
  });

  it("maps every menu to an actual city venue with a source and review date", () => {
    const entries = menuEntries();
    const verified = new Set<string>();
    for (const city of ["sydney", "melbourne"] as const) {
      const venues = loadAtlasData(city).venues;
      const editions = entries.filter(([key]) => key.startsWith(city + ":"));
      expect(editions.length).toBeGreaterThan(0);
      for (const [key, menus] of editions) {
        verified.add(key);
        const venue = venues.find(item => city + ":" + item.id === key);
        expect(venue, key).toBeDefined();
        expect(getVenueMenus(venue!)).toEqual(menus);
        expect(menus.length, key).toBeGreaterThan(0);
        for (const menu of menus) {
          expect(new URL(menu.url).protocol).toBe("https:");
          expect(validMenuDay(menu.checked), key).toBe(true);
          if (menu.set) expect(menu.set.priceAUD).toBeGreaterThan(0);
          if (menuFreshness(menu) === "Past menu") continue;
          for (const dish of menu.dishes) expect(menuMatches(venue!, dish.name)).toBe(true);
        }
      }
    }
    expect(verified.size).toBe(entries.length);
  });
  it("retires preorder prices after the last local ordering day", () => {
    const menu = { label: "Pickup", url: "https://example.org", checked: "2026-12-12", validUntil: "2026-12-21", dishes: [] };
    expect(menuFreshness(menu, new Date("2026-12-21T12:59:59Z"))).toBe("Recently checked");
    expect(menuFreshness(menu, new Date("2026-12-21T13:00:00Z"))).toBe("Past menu");
  });
  it("renders the photo reader independently of official menu coverage", () => {
    const render = (venue: Pick<Venue, "id" | "city">) =>
      renderToStaticMarkup(createElement(VenueMenu, { venue: venue as Venue }));
    const empty = render({ ...hubert, id: "unlisted" });
    expect(empty).toContain("Menu photo reader");
    expect(empty).not.toContain("Menu highlights");
    expect(render(hubert)).toContain("$135 per person");
    expect(render(cumulus)).toContain("Menu history");
  });

  it("returns standard public dinner prices with their own sources", () => {
    const lotus = { city: "sydney", id: "lotus-barangaroo" } as const;
    expect(getSetMenu(lotus, 2)?.priceAUD).toBe(69);
    expect(getSetMenu(lotus, 6)?.priceAUD).toBe(89);
    expect(getSetMenu(lotus, 8)?.priceAUD).toBe(109);
    expect(getSetMenu(hubert)).toEqual({
      label: "Petit Banquet", priceAUD: 135, checked: "2026-12-13",
      url: "https://swillhouse.com/wp-content/uploads/menus/A5-Hubert-Banquets_3.11.26-both.pdf"
    });
    expect(getSetMenu(flower)).toMatchObject({
      priceAUD: 175, url: "https://flowerdrum.melbourne/dinner-banquets/"
    });
    expect(getSetMenu(cumulus)).toBeUndefined();
  });

  it("isolates cities and handles venues without a menu", () => {
    const unknown = { ...flower, id: hubert.id };
    expect(getVenueMenus(unknown)).toEqual([]);
    expect(getSetMenu(unknown)).toBeUndefined();
    expect(menuMatches(unknown, "duck")).toBe(false);
  });

  it("matches words in one dish regardless of accents, punctuation or order", () => {
    expect(menuMatches(hubert, " souffLE  GRUYERE ")).toBe(true);
    expect(menuMatches(cumulus, "O'Connor")).toBe(true);
    expect(menuMatches(flower, "Peking-duck")).toBe(true);
    expect(menuMatches(hubert, "duck tartare")).toBe(false);
    expect(menuMatches(hubert, "   !")).toBe(false);
    expect(menuMatches(cumulus, "Spanner crab")).toBe(false);
  });

  it("distinguishes the document date, publication and review age", () => {
    const [menu] = getVenueMenus(hubert);
    expect(menuFreshness({ ...menu, checked: "invalid" })).toBe("Check for updates");
    expect(menuFreshness(menu, new Date("2026-11-11"))).toBe("Check for updates");
    expect(menu.published).toBeUndefined();
    expect(menu.documentDate).toBe("2026-09-30");
    expect(menuFreshness(menu, new Date("2026-12-13"))).toBe("Recently checked");
    expect(menuFreshness(menu, new Date("2027-03-13"))).toBe("Check for updates");
  });

  it("keeps invalid and contradictory dates out of recently checked prices", () => {
    const now = new Date("2027-03-04T01:00:00Z");
    const menu = { ...getVenueMenus(hubert)[0], checked: "2027-03-01" };
    for (const patch of [{ checked: "2027-02-30" }, { published: "2027-03-02" },
      { documentDate: "2027-03-05" }, { validUntil: "2027-04-31" }, { eventDate: "2027-3-12" }]) {
      expect(menuFreshness({ ...menu, ...patch }, now)).toBe("Check for updates");
    }
    expect(menuFreshness({ ...menu, eventDate: "2027-03-09" }, now)).toBe("Recently checked");
  });

  it("moves special menus into history at local midnight", () => {
    const [, event, past] = getVenueMenus(cumulus);
    expect(event.published).toBe("2026-12-10");
    expect(menuFreshness(event, new Date("2026-12-31T12:59:59Z"))).toBe("Recently checked");
    expect(menuFreshness(event, new Date("2026-12-31T13:00:00Z"))).toBe("Past menu");
    expect(menuFreshness(past, new Date("2026-12-12"))).toBe("Past menu");
  });
});
