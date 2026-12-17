import type { CitySlug } from "./cities";
import type { Venue } from "./types";
import { dinnerShortlist } from "./business-brief";
import { haversineKm } from "./location";
import { privateRoomFor } from "./private-dining";

const landmarks = {
  sydney: { label: "Martin Place station", lat: -33.8678, lng: 151.2112, zone: "Australia/Sydney" },
  melbourne: { label: "Melbourne Town Hall", lat: -37.8151, lng: 144.9668, zone: "Australia/Melbourne" }
};
const words = ["two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];

// Parse a deliberately limited set of local hints. Never send the prompt to a geocoder.
export function interpretDinner(text: string, city: CitySlug, now = new Date()) {
  const request = text.toLowerCase();
  const count = request.match(/\b(?:for|party of|table of)\s+(\d+|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b(?!\s*[-:]?\s*(?:min|pm|am))/)?.[1]
    ?? request.match(/\b(\d+|[a-z]+)\s+(?:guests?|people|executives?|diners?|clients?)\b/)?.[1];
  const guests = count && words.includes(count) ? words.indexOf(count) + 2 : Number(count);
  if (!Number.isInteger(guests) || guests < 2 || guests > 12) throw Error("Include a party size from 2 to 12, such as “for six”.");
  const amount = request.match(/\$\s*(\d[\d,]*(?:\.\d+)?)/);
  if (amount && (!/^\d{1,4}(?:\.\d{1,2})?$/.test(amount[1]) || Number(amount[1]) <= 0 || /\b(total|altogether|overall)\b/.test(request)))
    throw Error("Give a per-person limit in AUD, such as $150 each.");
  const max = amount ? Number(amount[1]) : undefined;
  const strict = /\b(under|less than|below)\b/.test(request);
  const landmark = landmarks[city];
  const office = (city === "sydney" ? /\bmartin place\b/ : /\b(?:melbourne )?town hall\b/).test(request)
    ? { ...landmark, city } : undefined;
  const walk = request.match(/(\d+)[ -]*(?:min|minute)s?\b/);
  if (!office && (walk || /\b(near|from|martin place|town hall)\b/.test(request)))
    throw Error("Use " + landmark.label + " here, or enter a different landmark under Office & budget.");
  if (walk && Number(walk[1]) !== 10) throw Error("This shortcut supports a 10-minute walk estimate only.");
  const cuisine = request.match(/\b(italian|thai|chinese|french|japanese|korean|indian|greek|vietnamese|mexican|spanish|seafood|steak)\b/)?.[1];
  const hour = request.match(/\b(\d{1,2})(?::([0-5]\d))?\s*(am|pm)\b/);
  if (hour && (+hour[1] > 12 || +hour[1] < 1)) throw Error("Use a time such as 7pm.");
  const time = hour ? String(+hour[1] % 12 + (hour[3] === "pm" ? 12 : 0)).padStart(2, "0") + ":" + (hour[2] ?? "00")
    : request.match(/\b(?:[01]\d|2[0-3]):[0-5]\d\b/)?.[0];
  const today = new Intl.DateTimeFormat("sv-SE", { timeZone: landmark.zone }).format(now);
  const date = /\btomorrow\b/.test(request) ? new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10)
    : /\b(today|tonight)\b/.test(request) ? today : undefined;
  return { guests, max, strict, office, walk: !!walk, cuisine, time, date,
    quiet: /\b(quiet|conversation|talk|low noise)\b/.test(request), privateRoom: /\b(private room|confidential)\b/.test(request) };
}

export function suggestDinner(text: string, city: CitySlug, venues: readonly Venue[]) {
  const parsed = interpretDinner(text, city);
  const { guests, max, strict, cuisine, office, quiet, walk, date, time, privateRoom } = parsed;
  const options = venues.filter(v => {
    if (v.city !== city) return false;
    if (!cuisine) return true;
    const category = v.cuisine?.toLowerCase() ?? "";
    if (!category.includes(cuisine)) return false;
    // A shared category like French & Italian cannot substantiate either alone.
    if (!/[&/]/.test(category)) return true;
    const detail = String(v.tips ?? "").toLowerCase();
    return detail.includes(cuisine) || (cuisine === "italian" && /\b(trattoria|osteria|roman-style)\b/.test(detail));
  });
  if (office) {
    const distance = (v: Venue) => haversineKm(office.lat, office.lng, v.lat, v.lng);
    options.sort((a, b) => distance(a) - distance(b));
  }
  const { selected } = dinnerShortlist(city, options, {
    partySize: guests, maxPerPerson: max === undefined ? undefined : strict ? Number((max - 0.01).toFixed(2)) : max,
    office, avoidNoise: quiet, walk10: walk
  }, privateRoom ? "Confidential" : "Client", undefined, { date, time });
  return { parsed, selected: selected.map(item => {
    const venue = options.find(v => v.id === item.id)!;
    const metres = office && Math.round(haversineKm(office.lat, office.lng, venue.lat, venue.lng) * 1000);
    return { ...item, metres, cuisine: venue.cuisine, room: privateRoomFor(venue) };
  }) };
}
