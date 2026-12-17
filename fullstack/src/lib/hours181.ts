import type { Venue } from "./types";

const holidayClosures = ["2026-12-25", "2026-12-26", "2027-01-01"];
const checked = "2026-12-13";

interface FoodHours {
  url: string;
  checked: string;
  summary: string;
  schedule: NonNullable<Venue["hours_schedule"]>;
  closed: string[];
}

function splitService(sundayEnd: number): FoodHours["schedule"] {
  const schedule: FoodHours["schedule"] = {};
  for (let day = 0; day < 7; day++) {
    schedule[day] = [[12, 15], [17.5, day === 0 ? sundayEnd : 22]];
  }
  return schedule;
}

// Food ordering windows, not bar trading hours. Sunday is day zero.
const sources = new Map<string, FoodHours>([
  ["the-gidley", {
    url: "https://www.liquidandlarder.com.au/venues/the-gidley/",
    checked,
    summary: "Kitchen daily noon–3pm and 5:30–10pm (Sunday until 9pm)",
    schedule: splitService(21),
    closed: [...holidayClosures, "2026-12-31"]
  }],
  ["bistecca", {
    url: "https://www.liquidandlarder.com.au/venues/bistecca/",
    checked,
    summary: "Dining room daily noon–3pm and 5:30–10pm",
    schedule: splitService(22),
    closed: holidayClosures
  }],
  ["alfie-s", {
    url: "https://www.liquidandlarder.com.au/venues/alfies/",
    checked,
    summary: "Kitchen Mon–Fri 11:30am–3pm, Sat noon–3pm. Dinner Mon–Sat 5–10pm (Monday until 9pm)",
    schedule: {
      0: [], 1: [[11.5, 15], [17, 21]], 2: [[11.5, 15], [17, 22]],
      3: [[11.5, 15], [17, 22]], 4: [[11.5, 15], [17, 22]],
      5: [[11.5, 15], [17, 22]], 6: [[12, 15], [17, 22]]
    },
    closed: holidayClosures
  }],
  ["the-apollo", {
    url: "https://www.orkhestra.com.au/venues/the-apollo-sydney",
    checked,
    summary: "Kitchen Mon–Tue 5:30–9:30pm, Wed–Sun noon–9:30pm (Fri–Sat until 10:30pm)",
    schedule: {
      0: [[12, 21.5]], 1: [[17.5, 21.5]], 2: [[17.5, 21.5]],
      3: [[12, 21.5]], 4: [[12, 21.5]], 5: [[12, 22.5]], 6: [[12, 22.5]]
    },
    closed: []
  }]
]);

const calendar = new Intl.DateTimeFormat("en-GB", { timeZone: "Australia/Sydney" });

export function recordedFoodHours(venue: Pick<Venue, "city" | "id">) {
  return venue.city === "sydney" ? sources.get(venue.id) : undefined;
}

// Apply the same 90-day review horizon as the menu shortlist.
export function foodHoursFor(venue: Pick<Venue, "city" | "id">, at?: string | Date) {
  const entry = recordedFoodHours(venue);
  if (!entry) return undefined;
  const date = typeof at === "string" ? at : calendar.format(at ?? new Date()).split("/").reverse().join("-");
  const age = Date.parse(date) - Date.parse(entry.checked);
  return age >= 0 && age < 90 * 86400000 ? entry : undefined;
}
