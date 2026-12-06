import type { Venue } from "./types";

function normalizeKey(raw: string | undefined | null): string {
  return (raw || "").trim().replace(/\s+/g, " ").toLowerCase();
}

export function resolveCatalogVenue(
  venues: Venue[],
  venueParam: string | undefined | null
): Venue | undefined {
  const clean = (venueParam || "").trim();
  if (!clean) return undefined;
  return venues.find((v) => v.id === clean);
}

export function resolveCatalogCreator(
  venues: Venue[],
  creatorParam: string | undefined | null
): string | undefined {
  const clean = normalizeKey(creatorParam).replace(/^@+/, "");
  if (!clean) return undefined;

  for (const v of venues) {
    for (const h of v.handles) {
      if (normalizeKey(h.handle).replace(/^@+/, "") === clean) {
        return h.handle;
      }
    }
    for (const c of v.creators) {
      if (normalizeKey(c.handle).replace(/^@+/, "") === clean) {
        return c.handle;
      }
    }
  }
  return undefined;
}

export function resolveCatalogArea(
  venues: Venue[],
  areaParam: string | undefined | null
): string | undefined {
  const clean = normalizeKey(areaParam);
  if (!clean) return undefined;

  for (const v of venues) {
    if (v.tier === "hq" || v.tier === "precinct") continue;
    if (normalizeKey(v.neighborhood) === clean) {
      return v.neighborhood;
    }
  }
  return undefined;
}

const BAR_CUISINE_ALIASES = new Set([
  "bar",
  "bars",
  "wine bar",
  "wine bars",
  "pub",
  "pubs",
  "pubs & wine bars",
  "pubs and wine bars"
]);

export function resolveCatalogCuisine(
  venues: Venue[],
  cuisineParam: string | undefined | null
): { label: string; isBarFilter: boolean } | undefined {
  const clean = normalizeKey(cuisineParam);
  if (!clean || clean === "all") return undefined;
  if (BAR_CUISINE_ALIASES.has(clean)) {
    const barMatch = venues.find(
      (v) =>
        v.tier !== "hq" &&
        v.tier !== "precinct" &&
        (v.cuisine.toLowerCase().includes("bar") ||
          v.category.toLowerCase().includes("bar"))
    );
    if (!barMatch) return undefined;
    return {
      label: barMatch.cuisine,
      isBarFilter: true
    };
  }
  for (const v of venues) {
    if (normalizeKey(v.cuisine) === clean) {
      return { label: v.cuisine, isBarFilter: false };
    }
    if (normalizeKey(v.category) === clean) {
      return { label: v.category, isBarFilter: false };
    }
  }
  return undefined;
}
