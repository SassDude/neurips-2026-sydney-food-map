import { MELBOURNE_LANDMARKS, SYDNEY_LANDMARKS } from "./agent-query";
import type { Venue } from "./types";

export type SearchArea = { lat: number; lng: number; label: string };

type Choice = {
  key: string;
  area: SearchArea;
  detail: string;
  title: string;
  keywords: string;
};

function normalize(text: string) {
  return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/['’]/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

export function areaChoices(venues: readonly Venue[], city: string) {
  const slug = city.trim().toLowerCase();
  const landmarks = slug === "sydney" ? SYDNEY_LANDMARKS
    : slug === "melbourne" ? MELBOURNE_LANDMARKS : {};
  const places = new Map<string, Choice>();
  const groups = new Map<string, { label: string; points: Venue[] }>();
  const businesses: Choice[] = [];

  for (const [alias, point] of Object.entries<SearchArea>(landmarks)) {
    const title = normalize(point.label);
    const existing = places.get(title);
    if (existing) {
      existing.keywords += " " + normalize(alias);
    } else {
      places.set(title, {
        key: "place-" + title, area: { ...point }, title,
        detail: "Landmark", keywords: normalize(point.label + " " + alias)
      });
    }
  }

  for (const venue of venues) {
    const { lat, lng, address, neighborhood, name } = venue;
    if (venue.city !== slug || !Number.isFinite(lat) || !Number.isFinite(lng) ||
        Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) continue;

    // Only use trailing postcodes, avoiding street and unit numbers.
    const postcode = address.match(/\b(\d{4})(?:[,\s]+Australia)?[,\s]*$/i)?.[1];
    for (const label of [neighborhood.trim(), postcode]) {
      if (!label) continue;
      const title = normalize(label);
      if (!title) continue;
      const known = places.get(title);
      if (known) {
        known.detail = "Suburb";
        continue;
      }
      const group = groups.get(title) ?? { label, points: [] as Venue[] };
      group.points.push(venue);
      groups.set(title, group);
    }

    businesses.push({
      key: "venue-" + venue.id, area: { lat, lng, label: name },
      detail: address || neighborhood, title: normalize(name),
      keywords: normalize([name, venue.canonical_name, address, neighborhood].join(" "))
    });
  }

  for (const [title, { label, points }] of groups) {
    const lat = points.reduce((sum, p) => sum + p.lat, 0) / points.length;
    const lng = points.reduce((sum, p) => sum + p.lng, 0) / points.length;
    const kind = /^\d{4}$/.test(label) ? "Postcode" : "Suburb";
    places.set(title, {
      key: "place-" + title, area: { label, lat, lng }, title,
      detail: kind + " · approximate centre of listed venues", keywords: title
    });
  }
  return [...places.values(), ...businesses];
}

export function matchAreas(choices: readonly Choice[], query: string) {
  const text = normalize(query);
  if (!text) return choices;
  const words = text.split(" ");
  const score = (choice: Choice) =>
    choice.title === text ? 0 : choice.title.startsWith(text) ? 1 : 2;
  return choices.filter(choice => words.every(word => choice.keywords.includes(word)))
    .sort((a, b) => score(a) - score(b));
}
