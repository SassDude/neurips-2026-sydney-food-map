import { fitsBusinessDinner, roomCaution, type BusinessPreferences } from "./business-dining";
import { CITY_CONFIGS, type CitySlug } from "./cities";
import { normalizeBookingDateTime, resolveVenueBooking } from "./bookings";
import { foodHoursFor, recordedFoodHours } from "./hours181";
import { haversineKm } from "./location";
import { privateRoomFor } from "./private-dining";
import type { Venue } from "./types";
import { getSetMenu } from "./venue-menus";
import { z } from "zod";

export type BriefType = "Client" | "Team" | "Confidential";
export const enquiryStatuses = ["Unconfirmed", "Enquiry sent", "Reply received", "Declined"] as const;
export type EnquiryStatus = typeof enquiryStatuses[number];
export interface EnquiryPlan {
  date: string;
  time: string;
  partySize?: number;
  type: BriefType;
}

export { defaultBriefName, briefName, briefKey, savedBriefNames } from "./brief-storage";

const schedule = {
  partySize: z.int().min(2).max(12),
  date: z.union([z.literal(""), z.iso.date()]),
  time: z.union([z.literal(""), z.iso.time({ precision: -1 })]),
};
const choice = z.strictObject({
  id: z.string().min(1).max(160).regex(/^[a-z0-9_-]+$/i),
  status: z.enum(enquiryStatuses),
});
const historyLimit = 30;
const localBrief = z.strictObject({
  city: z.enum(["sydney", "melbourne"]),
  type: z.enum(["Client", "Team", "Confidential"]),
  ...schedule,
  choices: z.array(choice).min(1).max(3),
  displaced: z.array(choice).max(30).optional(),
  history: z.array(choice.extend(schedule)).max(historyLimit).optional(),
});
export type LocalBrief = z.infer<typeof localBrief>;

export function briefScheduleExpired(city: CitySlug, { date, time }: DinnerPlan) {
  if (!date) return false;
  const now = new Intl.DateTimeFormat("sv-SE", {
    timeZone: CITY_CONFIGS[city].timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date());
  return date + " " + (time || "23:59") < now;
}

export function validateLocalBrief(city: CitySlug, input: unknown): LocalBrief | undefined {
  const result = localBrief.safeParse(input);
  if (!result.success || result.data.city !== city) return;
  const { choices, date, time } = result.data;
  const venues = [...choices, ...(result.data.displaced ?? [])];
  const ids = new Set(venues.map(choice => choice.id));
  if (ids.size !== venues.length) return;
  if (result.data.history?.some(entry => !ids.has(entry.id))) return;
  if (briefScheduleExpired(city, { date, time })) return;
  return result.data;
}

// Project only the current plan and ordered catalogue IDs. Never serialize preferences or venue objects.
export function localBriefSnapshot(city: CitySlug, { date, time, type, partySize }: EnquiryPlan,
  selected: readonly { id: string; status: EnquiryStatus }[], previous: EnquiryRecord["history"] = [],
  enquiries: ReadonlyMap<string, EnquiryStatus> = new Map()) {
  const ids = new Set(selected.map(item => item.id));
  const displaced = [...enquiries].filter(([id, status]) => !ids.has(id) && status !== "Unconfirmed")
    .map(([id, status]) => ({ id, status }));
  for (const item of displaced) ids.add(item.id);
  const history = previous.filter(entry => entry.type === type && ids.has(entry.id))
    .slice(0, historyLimit).map(({ id, status, date, time, partySize }) => ({ id, status, date, time, partySize }));
  return validateLocalBrief(city, {
    city, date, time, type, partySize, choices: selected.map(({ id, status }) => ({ id, status })),
    ...(displaced.length ? { displaced } : {}),
    ...(history.length ? { history } : {}),
  });
}

// Keep previous plans separate from the current statuses used to build the brief.
export function enquiryRecord(plan: EnquiryPlan, previous?: EnquiryRecord): EnquiryRecord {
  const history = previous && previous.plan.type === plan.type
    ? [...previous.entries].filter(([, entry]) => entry.status !== "Unconfirmed")
      .map(([id, entry]) => ({ id, ...entry, ...previous.plan })).concat(previous.history)
    : [];
  return { plan, entries: new Map(), history };
}

interface ManualEnquiry { name: string; status: EnquiryStatus }
interface EnquiryRecord {
  plan: EnquiryPlan;
  entries: Map<string, ManualEnquiry>;
  history: (ManualEnquiry & EnquiryPlan & { id: string })[];
}

interface DinnerPlan {
  date?: string;
  time?: string;
  enquiries?: ReadonlyMap<string, EnquiryStatus>;
}

function hoursConflict(venue: Venue, { date, time }: DinnerPlan) {
  if (!date || !schedule.date.safeParse(date).success) return;
  const food = foodHoursFor(venue, date);
  if (!food && recordedFoodHours(venue)) {
    return { message: "Confirm food service hours for " + date, food: recordedFoodHours(venue) };
  }
  const hours = food?.schedule ?? venue.hours_schedule;
  const day = new Date(date + "T12:00:00Z").getUTCDay();
  const windows = hours?.[day];
  let message: string;
  if (food?.closed.includes(date)) {
    message = "Holiday closure on " + date;
  } else if (windows?.length === 0 && hours && Object.values(hours).some(day => day.length)) {
    message = "Listed as closed on " + date;
  } else {
    if (!windows || !time || !schedule.time.safeParse(time).success) return;
    const [hour, minute] = time.split(":").map(Number);
    const value = hour + minute / 60;
    if (windows.some(([start, end]) => start <= value && value < end)) return;
    message = time + (food ? " is outside food service hours" : " is outside listed hours");
  }
  return { message, food };
}

// Keep origin-derived estimates on screen only, outside both copy formats.
function walkEstimate(venue: Venue, { office }: BusinessPreferences) {
  if (!office || office.city !== venue.city) return;
  const { lat, lng } = venue;
  if (![lat, lng, office.lat, office.lng].every(Number.isFinite)) return "Distance unavailable";
  const metres = haversineKm(office.lat, office.lng, lat, lng) * 1000;
  const distance = metres < 1000 ? Math.ceil(metres) + " m" : (metres / 1000).toFixed(1) + " km";
  return distance + " straight line · ~" + Math.max(1, Math.ceil(metres / 80)) + " min walk from start (estimate)";
}

// Preserve the order of the filtered results.
export function dinnerShortlist(city: CitySlug, venues: readonly Venue[], prefs: BusinessPreferences, type: BriefType,
  selectedIds?: readonly string[], plan: DinnerPlan = {}) {
  const guests = prefs.partySize;
  const matches = new Map<string, {
    id: string; name: string; venueLabel: string; price: number; total: number; details: string; source: string; checked: string;
    roomNote: string; roomSource?: string; roomChecked?: string; seating: string; walk?: string;
    guestDetails: string; bookingUrl: string | null; bookingLabel: string; status: EnquiryStatus; hoursConflict: boolean; excluded: boolean;
  }>();
  const expired = briefScheduleExpired(city, plan);
  if (!guests) return { matches, selected: [], text: "", guestText: "", estimate: "", expired };
  const when = [plan.date, plan.time].filter(Boolean).join(" ");
  const local = plan.date && plan.time ? plan.date + "T" + plan.time : undefined;
  const dateTimeLocal = local && normalizeBookingDateTime(local).iso === local ? local : undefined;
  for (const venue of venues) {
    if (venue.city !== city || matches.has(venue.id) || venue.tier === "hq" ||
      venue.business_status?.startsWith("CLOSED") || !fitsBusinessDinner(venue, prefs)) continue;
    const menu = getSetMenu(venue, guests);
    if (!menu) continue;
    const room = privateRoomFor(venue);
    const belowMinimum = room?.minGuests && guests < room.minGuests;
    if (type === "Confidential" && (!room || belowMinimum)) continue;
    const warning = roomCaution(venue);
    const link = venue.urls?.directions_from_here || venue.urls?.google_maps_exact;
    // Embedded providers inject a fallback date unless both fields are supplied.
    const conflict = hoursConflict(venue, plan);
    const status = plan.enquiries?.get(venue.id) ?? "Unconfirmed";
    const excluded = !!conflict || status === "Declined";
    const bookingUrl = expired || excluded ? null : type === "Confidential" && room ? room.url
      : dateTimeLocal
        ? resolveVenueBooking(venue, { dateTimeLocal, guests }).externalUrl
        : resolveVenueBooking({
          business_status: venue.business_status,
          booking_url: venue.booking_url,
          booking_mode: venue.booking_mode === "walk_in" ? "walk_in" : "external",
        }).externalUrl;
    const bookingLabel = type === "Confidential" ? "Private room enquiry" : "Table booking";
    const venueLabel = [venue.name, venue.neighborhood].filter(Boolean).join(" · ");
    const name = [venueLabel, conflict?.message].filter(Boolean).join(" · ");
    const total = Number((menu.priceAUD * guests).toFixed(2));
    const roomNote = room ? [
      room.description,
      room.minGuests ? `Minimum ${room.minGuests} guests` : "Confirm room minimum",
      belowMinimum && "Below minimum for this room."
    ].filter(Boolean).join(" · ") : "Private room and minimum unverified.";
    const seating = warning ? "Seating caution — " + warning : "Noise level unverified. Ask about quieter seating.";
    const heading = [
      name,
      conflict?.food && `Food hours checked ${conflict.food.checked} — ${conflict.food.url}`,
    ];
    const evidence = [
      `${menu.label} — $${menu.priceAUD} per person` + (excluded ? "" : ` · $${total} estimated for ${guests}`),
      roomNote,
      seating,
      `Menu checked ${menu.checked} — ${menu.url}`,
      room && `Room details checked ${room.checked} — ${room.url}`,
      link && (venue.urls?.directions_from_here ? "Directions — " : "Venue — ") + link,
    ];
    const guestDetails = [...heading, ...evidence].filter(Boolean).join("\n");
    const details = [
      ...heading,
      "Enquiry status — " + status,
      excluded ? "Excluded from guest options and estimates." :
        bookingUrl ? bookingLabel + " — " + bookingUrl : "Contact the venue directly for bookings.",
      ...evidence,
    ].filter(Boolean).join("\n");
    matches.set(venue.id, { id: venue.id, name, venueLabel, price: menu.priceAUD, total, details, source: menu.url, checked: menu.checked,
      roomNote, roomSource: room?.url, roomChecked: room?.checked, seating, walk: walkEstimate(venue, prefs),
      guestDetails, bookingUrl, bookingLabel, status, hoursConflict: Boolean(conflict), excluded });
  }
  // Stable sorting keeps result order within each group. Only fill spare slots with warnings.
  const selected = selectedIds === undefined
    ? [...matches.values()].sort((a, b) => Number(a.excluded) - Number(b.excluded)).slice(0, 3)
    : [...new Set(selectedIds)].flatMap(id => matches.get(id) ?? []).slice(0, 3);
  const active = selected.filter(option => !option.excluded);
  const totals = active.map(option => option.total);
  const low = Math.min(...totals);
  const high = Math.max(...totals);
  const estimate = active.length
    ? `${active.length} ${active.length === 1 ? "option" : "options"} · Estimated group cost AUD $${low}${low === high ? "" : "–$" + high}`
    : selected.length && selected.every(option => option.status === "Declined")
      ? "All shortlisted venues declined. Add another option to share."
      : "No options to share. Change the date or time, or add another venue.";
  function formatBrief(forGuests: boolean) {
    const options = forGuests ? active : selected;
    if (expired || !options.length) return "";
    const header = [
      `${forGuests ? "Dinner options" : type + " dinner shortlist"} · ${CITY_CONFIGS[city].name} · ${guests} guests`,
      when ? `Proposed for ${when} (${CITY_CONFIGS[city].name} local time)` : "Date and time to be agreed.",
      when && (!plan.date ? "Date to be agreed." : !plan.time && "Time to be agreed."),
      !forGuests && active.length && active.length < selected.length
        ? estimate + " (excludes declined venues and hours conflicts)" : estimate,
      forGuests ? "Availability unconfirmed." : "Availability unconfirmed. Enquiry statuses are manually recorded.",
      "Set menu estimates in AUD exclude drinks, surcharges and room costs. Confirm prices, minimum spend and availability directly with each venue.",
      !forGuests && type === "Confidential" && "Confirm exclusive use and sound privacy before booking.",
    ].filter(Boolean).join("\n");
    return [header, ...options.map((option, index) =>
      `${index + 1}. ${forGuests ? option.guestDetails : option.details}`)].join("\n\n");
  }
  return { matches, selected, expired, estimate: expired || !selected.length ? "" : estimate,
    text: formatBrief(false), guestText: formatBrief(true) };
}

export function businessBrief(city: CitySlug, venues: readonly Venue[], prefs: BusinessPreferences, type: BriefType, plan?: DinnerPlan) {
  return dinnerShortlist(city, venues, prefs, type, undefined, plan).text;
}
