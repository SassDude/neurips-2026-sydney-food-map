import type { CitySlug } from "./cities";
import type { Venue } from "./types";

export interface CityOpenStatus {
  isOpenNow: boolean;
  label: string;
  sublabel: string;
  currentHour: number;
  dayName: string;
  isVerifiedHours: boolean;
}

export type SydneyOpenStatus = CityOpenStatus;

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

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
      summary: "Open daily · Sunrise to sunset (best 6 AM - 6 PM)",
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
      summary: "Daylight hours · 6:00 AM - 7:00 PM (verify venue hours on Maps)",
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
  const norm = ((h % 24) + 24) % 24;
  const hrs = Math.floor(norm);
  const mins = Math.round((norm - hrs) * 60);
  const ampm = hrs >= 12 ? "PM" : "AM";
  const h12 = hrs % 12 === 0 ? 12 : hrs % 12;
  return mins === 0 ? `${h12}:00 ${ampm}` : `${h12}:${String(mins).padStart(2, "0")} ${ampm}`;
}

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
    const parts = new Intl.DateTimeFormat("en-AU", {
      timeZone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).formatToParts(now);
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

export function getVenueHoursMeta(venue: Venue) {
  if (venue.hours_schedule && venue.hours_summary) {
    return {
      summary: venue.hours_summary,
      schedule: venue.hours_schedule,
      busy_peak: venue.busy_peak || "12:30 PM - 2:00 PM & 6:30 PM - 8:30 PM",
      quiet_window: venue.quiet_window || "Early opening or mid-afternoon",
      busy_bars: venue.busy_bars || fallbackScheduleForCuisine(venue.cuisine).busy_bars,
      verified: Boolean(venue.hours_verified)
    };
  }
  const fb = fallbackScheduleForCuisine(venue.cuisine);
  return { ...fb, verified: false };
}

export function getCityOpenStatus(
  venue: Venue,
  now: Date = new Date()
): CityOpenStatus {
  const clock = getCityClock(venue.city || "sydney", now);
  if (venue.business_status === "CLOSED_PERMANENTLY") {
    return {
      isOpenNow: false,
      label: "Permanently closed",
      sublabel: venue.last_verified_label || "Closed",
      currentHour: clock.hourInt,
      dayName: clock.dayName,
      isVerifiedHours: true
    };
  }

  const meta = getVenueHoursMeta(venue);
  const todayRanges = meta.schedule[String(clock.dayIndex)] || [];
  const prevDayIndex = (clock.dayIndex + 6) % 7;
  const prevRanges = meta.schedule[String(prevDayIndex)] || [];

  // Check spillover past midnight from previous day (e.g. Bistecca open until 2 AM)
  for (const [start, end] of prevRanges) {
    if (end > 24 && clock.hourFloat < end - 24) {
      return {
        isOpenNow: true,
        label: `Open now · until ${formatHourFloat(end)}`,
        sublabel: meta.verified ? "Verified hours" : "Typical hours",
        currentHour: clock.hourInt,
        dayName: clock.dayName,
        isVerifiedHours: meta.verified
      };
    }
  }

  for (const [start, end] of todayRanges) {
    if (clock.hourFloat >= start && clock.hourFloat < end) {
      return {
        isOpenNow: true,
        label: `Open now · until ${formatHourFloat(end)}`,
        sublabel: meta.verified ? "Verified hours" : "Typical hours",
        currentHour: clock.hourInt,
        dayName: clock.dayName,
        isVerifiedHours: meta.verified
      };
    }
  }

  // Find next opening window today
  const nextToday = todayRanges.find(([start]) => start > clock.hourFloat);
  if (nextToday) {
    return {
      isOpenNow: false,
      label: `Closed · Opens ${formatHourFloat(nextToday[0])}`,
      sublabel: meta.verified ? "Verified hours" : "Typical hours",
      currentHour: clock.hourInt,
      dayName: clock.dayName,
      isVerifiedHours: meta.verified
    };
  }

  // Otherwise check tomorrow
  const nextDayIndex = (clock.dayIndex + 1) % 7;
  const tomorrowRanges = meta.schedule[String(nextDayIndex)] || [];
  const nextLbl = tomorrowRanges[0]
    ? `Opens ${DAY_NAMES[nextDayIndex]} ${formatHourFloat(tomorrowRanges[0][0])}`
    : "Closed today";

  return {
    isOpenNow: false,
    label: `Closed · ${nextLbl}`,
    sublabel: meta.verified ? "Verified hours" : "Typical hours",
    currentHour: clock.hourInt,
    dayName: clock.dayName,
    isVerifiedHours: meta.verified
  };
}

export function getSydneyOpenStatus(
  venue: Venue,
  now: Date = new Date()
): SydneyOpenStatus {
  return getCityOpenStatus(venue, now);
}
