import { resolveVenueBooking } from "./bookings";
import type { CitySlug } from "./cities";
import { venueMatchesCraving } from "./food-finder";
import { foodHoursFor, recordedFoodHours } from "./hours181";
import { neutralizeCsvCell } from "./list-export";
import { venueMatchesDietaryLock } from "./taste";
import type { Venue } from "./types";
import { getSetMenu } from "./venue-menus";

export interface DinnerVote {
  alias: string;
  first: string;
  second?: string;
  maxPerPerson?: number;
  dietary?: "vegetarian" | "vegan" | "gluten-free";
}

export function tablePreferences(members: DinnerVote[]) {
  const limits = members.flatMap(v => v.maxPerPerson === undefined ? [] : [v.maxPerPerson]);
  const dietary = [...new Set(members.flatMap(v => v.dietary ? [v.dietary] : []))].sort();
  return { maxPerPerson: limits.length ? Math.min(...limits) : undefined, dietary };
}

const thaiVenues = new Set([
  "sydney:porkfat-haymarket",
  "sydney:nok-nok-thai", "sydney:chat-thai-haymarket", "sydney:yok-yor-thai-food-factory", "melbourne:yang-thai"
]);

export function ballotCuisines(venue: Venue) {
  return thaiVenues.has(venue.city + ":" + venue.id) ? [venue.cuisine, "Thai"] : [venue.cuisine];
}

export function dinnerVenues(venues: Venue[], city: CitySlug) {
  return venues.filter(v => v.city === city && v.cuisine?.trim() &&
    !v.business_status?.startsWith("CLOSED") && venueMatchesCraving(v, "dinner"))
    .sort((a, b) => a.rank - b.rank || a.id.localeCompare(b.id));
}

export function dinnerBallot(event: string, city: string, date: string, size: number, cuisines: string[]) {
  return [
    [event.trim() || "Group dinner", city, date || "Date pending", "Tables up to " + size].join(" · "),
    "Pick from " + cuisines.join(" / "),
    "Reply privately with one line. Use a unique nickname and no contact details.",
    "Nickname | First choice | Second choice (optional)",
    "Example — " + ["Fern", ...cuisines.slice(0, 2)].join(" | ")
  ].join("\n");
}

export function parseDinnerVotes(text: string, cuisines: string[], existing: DinnerVote[]) {
  const seen = new Set(existing.map(v => v.alias.toLowerCase()));
  const choices = new Map(cuisines.map(c => [c.toLowerCase(), c]));
  const votes: DinnerVote[] = [];
  for (const [index, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim()) continue;
    const [alias, a, b, extra] = line.split("|").map(s => s.trim());
    const first = choices.get(a?.toLowerCase());
    const second = choices.get(b?.toLowerCase());
    const prefix = "Line " + (index + 1) + " — ";
    if (!alias || alias.length > 32 || extra !== undefined)
      throw new Error(prefix + "Use a nickname up to 32 characters and separate choices with |.");
    if (seen.has(alias.toLowerCase())) throw new Error(prefix + "Nickname already used.");
    if (!first || (b && !second) || first === second)
      throw new Error(prefix + "Use distinct cuisines from the ballot, first choice required.");
    seen.add(alias.toLowerCase());
    votes.push({ alias, first, second });
  }
  if (!votes.length) throw new Error("Enter at least one vote.");
  return votes;
}

export function planDinner(votes: DinnerVote[], size: number) {
  if (!Number.isInteger(size) || size < 2 || size > 12) throw new Error("Choose 2–12 seats.");
  const remaining = new Set([...votes].sort((a, b) => a.alias.localeCompare(b.alias, "en")));
  const tables: { cuisine: string; members: DinnerVote[] }[] = [];
  // Prefer full tables, then first choices. Seat people without a fallback first.
  while (remaining.size >= 2) {
    const pools = new Map<string, DinnerVote[]>();
    for (const vote of remaining) {
      for (const cuisine of new Set([vote.first, vote.second])) {
        if (!cuisine) continue;
        const pool = pools.get(cuisine) ?? [];
        pool.push(vote);
        pools.set(cuisine, pool);
      }
    }
    const best = Array.from(pools, ([cuisine, pool]) => ({
      cuisine, pool, count: Math.min(size, pool.length),
      first: Math.min(size, pool.filter(v => v.first === cuisine).length)
    })).sort((a, b) => b.count - a.count || b.first - a.first || a.cuisine.localeCompare(b.cuisine, "en"))[0];
    if (!best || best.count < 2) break;
    const { cuisine, pool, count } = best;
    const priority = (v: DinnerVote) => v.first !== cuisine ? 2 : v.second ? 1 : 0;
    pool.sort((a, b) => priority(a) - priority(b));
    // Leave a pair instead of a singleton when splitting an oversized pool.
    const seats = size > 2 && pool.length === size + 1 ? size - 1 : count;
    const members = pool.slice(0, seats);
    members.forEach(v => remaining.delete(v));
    tables.push({ cuisine, members });
  }
  // Recover a pair when a flexible diner can move without breaking a table.
  for (const guest of remaining) {
    const shared = [guest.first, guest.second].find(c => c && tables.some(t =>
      t.members.length > 2 && t.members.some(v => v.first === c || v.second === c)));
    if (!shared) continue;
    const donor = tables.find(t => t.members.length > 2 &&
      t.members.some(v => v.first === shared || v.second === shared));
    if (!donor) continue;
    const index = donor.members.findIndex(v => v.first === shared || v.second === shared);
    const [partner] = donor.members.splice(index, 1);
    tables.push({ cuisine: shared, members: [guest, partner] });
    remaining.delete(guest);
  }
  return { tables, unmatched: [...remaining] };
}

// Independent discussion prompts. Never feed these into the seating or booking plan.
export function dinnerCompromises({ tables, unmatched }: ReturnType<typeof planDinner>, size: number,
  excluded: ReadonlySet<number> = new Set()) {
  const openings = tables.map(({ cuisine, members }, index) => ({
    cuisine, number: index + 1, free: size - members.length
  })).filter(t => t.free > 0 && !excluded.has(t.number)).sort((a, b) => b.free - a.free || a.number - b.number);
  const accepts = (v: DinnerVote, cuisine: string) => v.first === cuisine || v.second === cuisine;

  return unmatched.map((guest, index) => {
    const choices = guest.second ? [guest.first, guest.second] : [guest.first];
    for (const cuisine of choices) {
      const seat = openings.find(t => t.cuisine === cuisine);
      if (seat) return { guest, prompt: `Ask about joining Table ${seat.number} for ${cuisine}, one of their choices.` };
    }

    // planDinner already splits larger tables. A pair can split only if the
    // other member also has a seat that matches their ballot.
    for (const cuisine of choices) {
      for (const [i, table] of tables.entries()) {
        if (excluded.has(i + 1) || table.members.length !== 2) continue;
        for (const [j, partner] of table.members.entries()) {
          if (!accepts(partner, cuisine)) continue;
          const other = table.members[1 - j];
          const seat = openings.find(t => t.number !== i + 1 && accepts(other, t.cuisine));
          if (seat) return {
            guest,
            prompt: `${guest.alias} and ${partner.alias} both chose ${cuisine}. Would ${partner.alias} leave Table ${i + 1} ` +
              `to form a pair with ${guest.alias} if ${other.alias} agrees to join Table ${seat.number} ` +
              `for ${seat.cuisine}, one of their choices?`
          };
        }
      }
    }

    const partner = unmatched[index % 2 ? index - 1 : index + 1] ?? unmatched[index - 1];
    if (partner) return { guest, prompt: `Would they try ${partner.first} with ${partner.alias}? It was ${partner.alias}’s first choice, outside ${guest.alias}’s vote.` };
    const seat = openings[0];
    if (seat) return { guest, prompt: `Would they consider ${seat.cuisine} at Table ${seat.number}? It’s outside their vote. The plan has ${seat.free} spare ${seat.free === 1 ? "seat" : "seats"}.` };
    return { guest, prompt: `Look for another guest who wants ${choices.join(" or ")} to start a new pair.` };
  });
}

export function shortlistDinner(venues: Venue[], cuisine: string, date: string, guests: number,
  { maxPerPerson, dietary } = tablePreferences([])) {
  const day = date ? new Date(date + "T12:00:00Z").getUTCDay() : null;
  return venues.filter(v => {
    if (v.business_status?.startsWith("CLOSED") || !ballotCuisines(v).includes(cuisine)) return false;
    const food = date ? foodHoursFor(v, date) : undefined;
    if (date && !food && recordedFoodHours(v)) return false;
    if (food?.closed.includes(date)) return false;
    const hours = food?.schedule ?? v.hours_schedule;
    return day === null || !hours || !Object.values(hours).some(r => r.length) ||
      hours[day]?.some(([start, end]) => start <= 19 && end > 19);
  }).flatMap(venue => {
    const menu = getSetMenu(venue, guests);
    const price = menu?.priceAUD;
    if (maxPerPerson !== undefined && price !== undefined && price > maxPerPerson) return [];
    const unconfirmed = dietary.filter(tag => !venueMatchesDietaryLock(venue, tag));
    const booking = date && resolveVenueBooking(venue, { dateTimeLocal: date + "T19:00", guests });
    const direct = booking ? (booking.embedType === "nowbookit" && booking.embedUrl)
      || booking.externalUrl || booking.embedUrl : null;
    const enquiry = date && venue.city === "sydney" && venue.id === "chat-thai-haymarket"
      ? "https://chatthai.com.au/contact/" : null;
    return [{ venue, url: direct || enquiry, direct: Boolean(direct), menu, price, unconfirmed }];
  }).sort((left, right) => left.unconfirmed.length - right.unconfirmed.length
    || (maxPerPerson === undefined ? 0 : Number(left.price === undefined) - Number(right.price === undefined))
    || Number(right.direct) - Number(left.direct)
    || Number(Boolean(right.url)) - Number(Boolean(left.url))).slice(0, 3);
}

export function dinnerCsv(event: string, city: string, date: string, plan: ReturnType<typeof planDinner>,
  picks: ReturnType<typeof shortlistDinner>[number][]) {
  const rows = [["Event", "City", "Date", "Local time", "Table", "Guests", "Nickname", "First", "Second", "Cuisine", "Proposed venue", "Address", "Booking link", "Next step"]];
  plan.tables.forEach(({ members, cuisine }, i) => {
    const pick = picks[i];
    for (const v of members) rows.push([event.trim(), city, date, "19:00", String(i + 1), String(members.length),
      v.alias, v.first, v.second || "", cuisine, pick?.venue.name || "", pick?.venue.address || "",
      pick?.url || "", pick ? "Confirm with venue" : "Find venue"]);
  });
  for (const v of plan.unmatched) rows.push([event.trim(), city, date, "19:00", "", "", v.alias,
    v.first, v.second || "", "", "", "", "", "Needs match"]);
  return rows.map(row => row.map(neutralizeCsvCell).join(",")).join("\r\n");
}

