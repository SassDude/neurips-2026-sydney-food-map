import type { FilterState, Venue } from "./types";
import { getSetMenu } from "./venue-menus";
import { haversineKm } from "./location";
import { distanceIdToKm } from "./food-finder";
import { privateRoomFor } from "./private-dining";

export type BusinessPreferences = NonNullable<FilterState["business"]>;
export type Office = NonNullable<BusinessPreferences["office"]>;

export function nearbyOffice(point: unknown, center: { lat: number; lng: number }): point is Office {
  if (!point || typeof point !== "object") return false;
  const office = point as Office;
  return (office.city === "sydney" || office.city === "melbourne")
    && typeof office.label === "string" && Number.isFinite(office.lat) && Number.isFinite(office.lng)
    && Math.abs(office.lat) <= 90 && Math.abs(office.lng) <= 180
    && haversineKm(center.lat, center.lng, office.lat, office.lng) <= 80;
}

export function roomCaution(venue: Pick<Venue, "watch_out">) {
  const note = venue.watch_out?.trim();
  if (!note) return null;
  const noise = /\b(loud|nois[ey]|live music|deafening|(?:hard|difficult) to (?:hear|talk|converse))\b/i;
  const crowding = /\b(cramped|crowded|overcrowded|(?:tight|compact) seating|tightly[- ](?:spaced|packed)|shoulder[- ]to[- ]shoulder|tables (?:are )?(?:very )?close together)\b/i;
  return noise.test(note) || crowding.test(note) ? note : null;
}

// Warnings come last even for nearby venues with a private room.
export function businessRank(venue: Venue, partySize?: number, officeKm?: number): number {
  const room = privateRoomFor(venue);
  const roomOption = room && (!partySize || !room.minGuests || partySize >= room.minGuests);
  const nearby = officeKm !== undefined && withinOfficeRadius(officeKm);
  return (nearby ? 2 : 0) + (roomOption ? 1 : 0) - (roomCaution(venue) ? 4 : 0);
}

export function conversationNote(venue: Venue): string | null {
  const room = privateRoomFor(venue);
  const warning = roomCaution(venue);
  const notes = [];
  if (warning) notes.push(`Watch out: ${warning}`);
  if (room) notes.push(room.description);
  return notes.join(" · ") || null;
}

const officeWalkKm = distanceIdToKm("walk_10");
function withinOfficeRadius(km: number) {
  return officeWalkKm !== null && Number.isFinite(km) && km >= 0 && km <= officeWalkKm;
}
type BusinessVenue = Pick<Venue, "watch_out" | "city" | "id"> & Partial<Pick<Venue, "lat" | "lng">>;

export function fitsBusinessDinner(venue: BusinessVenue, prefs: BusinessPreferences) {
  if (prefs.avoidNoise && roomCaution(venue)) return false;
  const { office } = prefs;
  if (prefs.walk10 && office && office.city === venue.city) {
    const { lat, lng } = venue;
    if (typeof lat !== "number" || typeof lng !== "number") return false;
    const km = haversineKm(office.lat, office.lng, lat, lng);
    if (!withinOfficeRadius(km)) return false;
  }
  if (!prefs.partySize && prefs.maxPerPerson === undefined) return true;
  const menu = getSetMenu(venue, prefs.partySize);
  return !!menu && menu.priceAUD <= (prefs.maxPerPerson ?? Infinity);
}
