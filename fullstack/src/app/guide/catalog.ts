import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { DINING_OCCASIONS, matchesOccasion } from "@/lib/food-finder";
import type { DiningOccasion, Venue } from "@/lib/types";

export function venuePath(city: CitySlug, venue: Venue) {
  return `/guide/${city}/venue/${encodeURIComponent(venue.id)}`;
}

export function guideCatalog(city: CitySlug, venues: Venue[]) {
  const name = CITY_CONFIGS[city].name;
  const dining = venues.filter(v => v.tier !== "hq" && v.tier !== "precinct" &&
    v.business_status !== "CLOSED_PERMANENTLY" && v.business_status !== "CLOSED_TEMPORARILY");
  const collections = new Map<string, { title: string; hint: string; places: Venue[] }>();
  if (dining.length < 3) return { dining, collections };

  function add(kind: string, label: string, title: string, places: Venue[], hint = "") {
    const slug = label.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    if (slug && places.length >= 3) {
      collections.set(`/guide/${city}/${kind}/${slug}`, { title, hint, places });
    }
  }

  for (const area of new Set(dining.map(v => v.neighborhood))) {
    add("suburb", area, `Where to eat in ${area}, ${name}`, dining.filter(v => v.neighborhood === area));
  }
  for (const cuisine of new Set(dining.map(v => v.cuisine))) {
    add("cuisine", cuisine, `${cuisine} in ${name}`, dining.filter(v => v.cuisine === cuisine));
  }
  for (const key of Object.keys(DINING_OCCASIONS) as DiningOccasion[]) {
    const { label, hint } = DINING_OCCASIONS[key];
    add("occasion", label, `${label} in ${name}`,
      dining.filter(v => matchesOccasion(v, key)), key === "date" || key === "business"
        ? hint + " Some evening hours are unconfirmed. Check service times before booking." : hint);
  }
  return { dining, collections };
}
