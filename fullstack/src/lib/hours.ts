import type { CitySlug } from "./cities";
import { foodHoursFor, recordedFoodHours } from "./hours181";
import type { Venue } from "./types";

export interface CityOpenStatus {
  isOpenNow: boolean;
  label: string;
  sublabel: string;
  currentHour: number;
  dayName: string;
  isVerifiedHours: boolean;
  sourceUrl?: string;
}

export type SydneyOpenStatus = CityOpenStatus;

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function listedDinnerDays(venue: Venue, at?: string): string[] | null {
  return listedMealDays(venue, 18, 21, at);
}

export function listedMealDays(venue: Venue, from: number, to: number, at?: string): string[] | null {
  const schedule = recordedFoodHours(venue) ? foodHoursFor(venue, at)?.schedule : venue.hours_schedule;
  if (!schedule || !Object.values(schedule).some((ranges) => ranges.length)) return null;
  return DAY_NAMES.filter((_, day) =>
    schedule[day]?.some(([start, end]) => start < to && end > from)
  );
}

// Cuisine fallback hours when a venue hasn't been individually synced via Google Places yet
function fallbackScheduleForCuisine(cuisine: string): {
  summary: string;
  schedule: Record<string, Array<[number, number]>>;
  busy_peak: string;
  quiet_window: string;
  busy_bars: number[];
} {
  const c = cuisine.toLowerCase();
  if (c.includes("beach") || c.includes("ocean pool") || c.includes("swim")) {
    return {
      summary: "Open daily Ã‚Â· Sunrise to sunset (best 6 AM - 6 PM)",
      schedule: {
        "0": [[5.5, 20]], "1": [[5.5, 20]], "2": [[5.5, 20]], "3": [[5.5, 20]],
        "4": [[5.5, 20]], "5": [[5.5, 20]], "6": [[5.5, 20]]
      },
      busy_peak: "8:00 AM - 12:00 PM & 3:00 PM - 5:30 PM",
      quiet_window: "6:00 AM - 7:30 AM sunrise or late afternoon",
      busy_bars: [70, 80, 90, 95, 85, 75, 75, 80, 85, 90, 85, 75, 55, 35, 15, 0, 0]
    };
  }
  if (c.includes("walk") || c.includes("sight") || c.includes("hike")) {
    return {
      summary: "Daylight hours Ã‚Â· 6:00 AM - 7:00 PM (verify venue hours on Maps)",
      schedule: {
        "0": [[6, 19]], "1": [[6, 19]], "2": [[6, 19]], "3": [[6, 19]],
        "4": [[6, 19]], "5": [[6, 19]], "6": [[6, 19]]
      },
      busy_peak: "9:30 AM - 2:30 PM",
      quiet_window: "Early morning or golden hour",
      busy_bars: [20, 45, 65, 80, 90, 90, 85, 80, 75, 70, 60, 50, 35, 15, 0, 0, 0]
    };
  }
  if (c.includes("coffee") || c.includes("brunch") || c.includes("bakery")) {
    return {
      summary: "Typical cafe hours: 7:00 AM - 3:00 PM (verify on Maps)",
      schedule: {
        "0": [[7.5, 15]], "1": [[7, 15]], "2": [[7, 15]], "3": [[7, 15]],
        "4": [[7, 15]], "5": [[7, 15]], "6": [[7.5, 15]]
      },
      busy_peak: "8:30 AM - 11:30 AM",
      quiet_window: "7:00 AM - 8:00 AM or after 1:30 PM",
      busy_bars: [0, 35, 75, 95, 90, 75, 60, 45, 20, 0, 0, 0, 0, 0, 0, 0, 0]
    };
  }
  if (c.includes("pub") || c.includes("wine") || c.includes("bar")) {
    return {
      summary: "Typical bar hours: 4:00 PM - 12:00 AM (verify on Maps)",
      schedule: {
        "0": [[14, 22]], "1": [[16, 24]], "2": [[16, 24]], "3": [[16, 24]],
        "4": [[16, 24]], "5": [[15, 25]], "6": [[15, 25]]
      },
      busy_peak: "7:30 PM - 11:00 PM",
      quiet_window: "4:30 PM - 6:30 PM",
      busy_bars: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 35, 60, 75, 90, 100, 95, 80]
    };
  }
  if (c.includes("gelato") || c.includes("dessert")) {
    return {
      summary: "Typical dessert hours: 12:00 PM - 10:30 PM (verify on Maps)",
      schedule: {
        "0": [[12, 22.5]], "1": [[12, 22.5]], "2": [[12, 22.5]], "3": [[12, 22.5]],
        "4": [[12, 22.5]], "5": [[12, 23]], "6": [[12, 23]]
      },
      busy_peak: "8:00 PM - 10:00 PM",
      quiet_window: "2:00 PM - 5:00 PM",
      busy_bars: [0, 0, 0, 0, 0, 0, 35, 45, 45, 45, 50, 60, 70, 85, 100, 90, 55]
    };
  }
  if (c.includes("steak") || c.includes("french") || c.includes("italian")) {
    return {
      summary: "Typical dinner hours: 12-3 PM & 5:30-10:30 PM (verify on Maps)",
      schedule: {
        "0": [[12, 15], [17.5, 22]], "1": [[12, 15], [17.5, 22.5]], "2": [[12, 15], [17.5, 22.5]],
        "3": [[12, 15], [17.5, 22.5]], "4": [[12, 15], [17.5, 22.5]], "5": [[12, 15], [17.5, 23]],
        "6": [[12, 15], [17.5, 23]]
      },
      busy_peak: "6:30 PM - 9:00 PM",
      quiet_window: "5:30 PM early sitting",
      busy_bars: [0, 0, 0, 0, 0, 0, 65, 70, 40, 0, 0, 55, 90, 100, 85, 55, 25]
    };
  }
  return {
    summary: "Typical dining hours: 11:30 AM - 9:30 PM (verify on Maps)",
    schedule: {
      "0": [[11.5, 21.5]], "1": [[11.5, 21.5]], "2": [[11.5, 21.5]], "3": [[11.5, 21.5]],
      "4": [[11.5, 21.5]], "5": [[11.5, 22]], "6": [[11.5, 22]]
    },
    busy_peak: "12:15 PM - 1:45 PM & 6:30 PM - 8:30 PM",
    quiet_window: "2:30 PM - 5:30 PM",
    busy_bars: [0, 0, 0, 0, 0, 45, 85, 80, 40, 25, 35, 65, 95, 90, 65, 35, 0]
  };
}

export function formatHourFloat(h: number): string {
  const totalMins = Math.round((((h % 24) + 24) % 24) * 60) % (24 * 60);
  const hrs = Math.floor(totalMins / 60);
  const mins = totalMins % 60;
  const ampm = hrs >= 12 ? "PM" : "AM";
  const h12 = hrs % 12 === 0 ? 12 : hrs % 12;
  return mins === 0 ? `${h12}:00 ${ampm}` : `${h12}:${String(mins).padStart(2, "0")} ${ampm}`;
}

// Explore checks many venues per render. Reuse the formatter, never the time.
const clockFormatters = new Map<string, Intl.DateTimeFormat>();

export function getCityClock(
  city: CitySlug = "sydney",
  now: Date = new Date()
): {
  dayIndex: number;
  hourFloat: number;
  hourInt: number;
  formattedTime: string;
  dayName: string;
} {
  const timeZone = city === "melbourne" ? "Australia/Melbourne" : "Australia/Sydney";
  const cityLabel = city === "melbourne" ? "Melbourne" : "Sydney";
  try {
    let formatter = clockFormatters.get(timeZone);
    if (!formatter) {
      formatter = new Intl.DateTimeFormat("en-AU", {
        timeZone,
        weekday: "short",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false
      });
      clockFormatters.set(timeZone, formatter);
    }
    const parts = formatter.formatToParts(now);
    const wd = parts.find((p) => p.type === "weekday")?.value || "Sun";
    const hr = Number(parts.find((p) => p.type === "hour")?.value || 12) % 24;
    const min = Number(parts.find((p) => p.type === "minute")?.value || 0);
    const dayIndex = Math.max(0, DAY_NAMES.findIndex((d) => wd.startsWith(d)));
    return {
      dayIndex,
      hourFloat: hr + min / 60,
      hourInt: hr,
      formattedTime: `${formatHourFloat(hr + min / 60)} ${cityLabel}`,
      dayName: DAY_NAMES[dayIndex]
    };
  } catch {
    const hr = now.getHours();
    const min = now.getMinutes();
    return {
      dayIndex: now.getDay(),
      hourFloat: hr + min / 60,
      hourInt: hr,
      formattedTime: `${formatHourFloat(hr + min / 60)} ${cityLabel}`,
      dayName: DAY_NAMES[now.getDay()]
    };
  }
}

export function getSydneyClock(now: Date = new Date()) {
  return getCityClock("sydney", now);
}

export function getVenueHoursMeta(venue: Venue, at?: Date) {
  const food = foodHoursFor(venue, at);
  if (food) {
    return {
      summary: food.summary,
      schedule: food.schedule,
      verified: true,
      busy_peak: venue.busy_peak || "Unknown",
      quiet_window: venue.quiet_window || "",
      busy_bars: venue.busy_bars || fallbackScheduleForCuisine(venue.cuisine).busy_bars
    };
  }
  if (recordedFoodHours(venue)) {
    return { ...fallbackScheduleForCuisine(venue.cuisine), verified: false, summary: "Check food service hours with the venue" };
  }
  if (venue.hours_schedule && venue.hours_summary) {
    return {
      summary: venue.hours_summary,
      schedule: venue.hours_schedule,
      busy_peak: venue.busy_peak || "12:30 PM - 2:00 PM & 6:30 PM - 8:30 PM",
      quiet_window: venue.quiet_window || "Early opening or mid-afternoon",
      busy_bars: venue.busy_bars || fallbackScheduleForCuisine(venue.cuisine).busy_bars,
      verified: venue.hours_verified === true && Object.values(venue.hours_schedule).some(ranges => ranges.length > 0)
    };
  }
  const fb = fallbackScheduleForCuisine(venue.cuisine);
  return { ...fb, verified: false };
}

const sydneyDate = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Australia/Sydney", year: "numeric", month: "2-digit", day: "2-digit"
});

export function getCityOpenStatus(
  venue: Venue,
  now: Date = new Date()
): CityOpenStatus {
  const clock = getCityClock(venue.city || "sydney", now);
  const base = { currentHour: clock.hourInt, dayName: clock.dayName, isOpenNow: false };
  if (venue.business_status === "CLOSED_PERMANENTLY" || venue.business_status === "CLOSED_TEMPORARILY") {
    return {
      ...base,
      label: venue.business_status === "CLOSED_PERMANENTLY" ? "Permanently closed" : "Temporarily closed",
      sublabel: "Closed",
      isVerifiedHours: false
    };
  }

  // Venue verification dates do not establish when the hours were checked.
  const meta = getVenueHoursMeta(venue, now);
  if (!meta.verified) {
    const old = recordedFoodHours(venue);
    if (old) return { ...base, label: "Check hours", sourceUrl: old.url,
      sublabel: "Confirm food service · Last checked " + old.checked, isVerifiedHours: false };
    return {
      ...base,
      label: "Check hours",
      sublabel: "Hours unverified · Last check unknown",
      isVerifiedHours: false
    };
  }
  const food = foodHoursFor(venue, now);
  const localDate = food?.closed.length ? sydneyDate.format(now).split("/").reverse().join("-") : "";
  const estimated = {
    ...base,
    ...(food && { sourceUrl: food.url }),
    sublabel: food ? `Food service · Checked ${food.checked}` : "Estimated hours · Last check unknown",
    isVerifiedHours: true
  };
  // Suppress weekly time filters on published full-day closures.
  if (localDate && food?.closed.includes(localDate)) {
    return { ...estimated, label: "Closed today", isVerifiedHours: false };
  }
  const todayRanges = meta.schedule[String(clock.dayIndex)] || [];
  const prevDayIndex = (clock.dayIndex + 6) % 7;
  const prevRanges = meta.schedule[String(prevDayIndex)] || [];

  const spillover = prevRanges.find(([, end]) => clock.hourFloat < end - 24);
  const current = spillover ?? todayRanges.find(([start, end]) => start <= clock.hourFloat && clock.hourFloat < end);
  if (current) {
    return { ...estimated, isOpenNow: true, label: `Likely open · until ${formatHourFloat(current[1])}` };
  }

  const nextToday = todayRanges.find(([start]) => start > clock.hourFloat);
  if (nextToday) {
    return { ...estimated, label: `Likely closed · Opens ${formatHourFloat(nextToday[0])}` };
  }
  for (let offset = 1; offset <= 7; offset += 1) {
    if (localDate && food?.closed.includes(new Date(Date.parse(localDate) + offset * 86400000).toISOString().slice(0, 10))) continue;
    const day = (clock.dayIndex + offset) % 7;
    const next = meta.schedule[String(day)]?.[0];
    if (next) {
      return { ...estimated, label: `Likely closed · Opens ${DAY_NAMES[day]} ${formatHourFloat(next[0])}` };
    }
  }
  return { ...estimated, label: "Likely closed" };
}

export function getSydneyOpenStatus(
  venue: Venue,
  now: Date = new Date()
): SydneyOpenStatus {
  return getCityOpenStatus(venue, now);
}
