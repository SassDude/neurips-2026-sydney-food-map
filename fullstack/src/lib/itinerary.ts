import { parseZonedDateTimeToMs } from "./bookings.ts";
import { CITY_CONFIGS } from "./cities.ts";
import { checkCalendarConflict, type CalendarBusyEvent } from "./ics.ts";
import {
  buildGoogleMapsRouteUrl,
  escapeCdata,
  escapeHtml,
  escapeXml,
  type ExportablePlace
} from "./list-export.ts";

export type DayPart = "morning" | "midday" | "evening" | "late";

export const DAY_PART_LABEL: Record<DayPart, string> = {
  morning: "Morning",
  midday: "Midday",
  evening: "Evening",
  late: "Late"
};

const DAY_PART_ORDER: Record<DayPart, number> = {
  morning: 0,
  midday: 1,
  evening: 2,
  late: 3
};

const DAY_PART_SLOTS: Record<
  DayPart,
  { hour: number; minute: number; durationMinutes: number; windowLabel: string }
> = {
  morning: {
    hour: 8,
    minute: 30,
    durationMinutes: 90,
    windowLabel: "8:30–10:00am"
  },
  midday: {
    hour: 12,
    minute: 0,
    durationMinutes: 90,
    windowLabel: "12:00–1:30pm"
  },
  evening: {
    hour: 18,
    minute: 30,
    durationMinutes: 120,
    windowLabel: "6:30–8:30pm"
  },
  late: {
    hour: 21,
    minute: 0,
    durationMinutes: 90,
    windowLabel: "9:00–10:30pm"
  }
};

export interface StopCalendarFit {
  status: "free" | "conflict";
  windowLabel: string;
  conflictTitle?: string;
}

export interface ItineraryStop {
  place: ExportablePlace;
  dayPart: DayPart;
  precinct: string;
  walkFromIccMin?: number;
  walkFromPrevKm?: number;
  hoursSummary?: string;
  calendarFit?: StopCalendarFit;
}

export interface ItineraryDay {
  dayNumber: number;
  precinct: string;
  title: string;
  dateLabel?: string;
  stops: ItineraryStop[];
  estimatedWalkKm: number;
  googleMapsRouteUrl: string | null;
  startArea?: PublicStart;
  routeParts?: string[];
}

function resolveStartZonedDateParts(
  startDateIso: string | undefined,
  calendarEvents: CalendarBusyEvent[] | undefined,
  timeZone: string
): { year: number; month: number; day: number } {
  if (startDateIso) {
    const m = startDateIso.trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) {
      return {
        year: Number(m[1]),
        month: Number(m[2]),
        day: Number(m[3])
      };
    }
  }
  if (calendarEvents && calendarEvents.length > 0) {
    const earliestMs = calendarEvents.reduce(
      (min, ev) => (ev.startMs < min ? ev.startMs : min),
      calendarEvents[0].startMs
    );
    try {
      const parts = new Intl.DateTimeFormat("en-US", {
        timeZone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit"
      }).formatToParts(new Date(earliestMs));
      const y = Number(parts.find((p) => p.type === "year")?.value ?? NaN);
      const mo = Number(parts.find((p) => p.type === "month")?.value ?? NaN);
      const d = Number(parts.find((p) => p.type === "day")?.value ?? NaN);
      if (Number.isFinite(y) && Number.isFinite(mo) && Number.isFinite(d)) {
        return { year: y, month: mo, day: d };
      }
    } catch {
      // Fallback below
    }
    const aedt = new Date(earliestMs + 11 * 60 * 60 * 1000);
    return {
      year: aedt.getUTCFullYear(),
      month: aedt.getUTCMonth() + 1,
      day: aedt.getUTCDate()
    };
  }
  return { year: 2026, month: 12, day: 6 };
}

function formatZonedDayLabel(
  base: { year: number; month: number; day: number },
  dayOffset: number
): string {
  const d = new Date(Date.UTC(base.year, base.month - 1, base.day + dayOffset));
  return d.toLocaleDateString("en-AU", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric"
  });
}

const CITY_HUBS: Record<
  "sydney" | "melbourne",
  {
    name: string;
    shortHub: string;
    center: { lat: number; lng: number };
    defaultTitle: string;
  }
> = {
  sydney: {
    name: "Sydney",
    shortHub: "ICC",
    center: { lat: -33.8752, lng: 151.1997 },
    defaultTitle: "Sydney Food List"
  },
  melbourne: {
    name: "Melbourne",
    shortHub: "CBD",
    center: { lat: -37.8183, lng: 144.9671 },
    defaultTitle: "Melbourne Food List"
  }
};

interface PrecinctDef {
  name: string;
  order: number;
  center: { lat: number; lng: number };
  keywords: string[];
}

const SYDNEY_PRECINCTS: PrecinctDef[] = [
  {
    name: "Haymarket & Darling Square",
    order: 0,
    center: { lat: -33.878, lng: 151.202 },
    keywords: [
      "haymarket",
      "darling sq",
      "darling square",
      "darling harbour",
      "darling quarter",
      "chinatown",
      "ultimo",
      "pyrmont"
    ]
  },
  {
    name: "Sydney CBD & Barangaroo",
    order: 1,
    center: { lat: -33.867, lng: 151.207 },
    keywords: [
      "cbd",
      "barangaroo",
      "circular quay",
      "the rocks",
      "wynyard",
      "martin place",
      "town hall",
      "sydney city"
    ]
  },
  {
    name: "Surry Hills & Inner East",
    order: 2,
    center: { lat: -33.885, lng: 151.213 },
    keywords: [
      "surry hills",
      "darlinghurst",
      "potts point",
      "paddington",
      "redfern",
      "chippendale",
      "waterloo",
      "elizabeth bay",
      "woolloomooloo",
      "kings cross"
    ]
  },
  {
    name: "Newtown & Inner West",
    order: 3,
    center: { lat: -33.898, lng: 151.176 },
    keywords: [
      "newtown",
      "marrickville",
      "enmore",
      "glebe",
      "balmain",
      "rozelle",
      "drummoyne",
      "erskineville",
      "petersham",
      "dulwich hill",
      "annandale"
    ]
  },
  {
    name: "Bondi & Coastal East",
    order: 4,
    center: { lat: -33.891, lng: 151.274 },
    keywords: [
      "bondi",
      "coogee",
      "bronte",
      "tamarama",
      "clovelly",
      "gordons bay",
      "gordon's bay",
      "vaucluse",
      "watsons bay",
      "watson's bay",
      "maroubra",
      "malabar",
      "double bay",
      "rose bay",
      "woollahra"
    ]
  },
  {
    name: "North Shore & Greater Sydney",
    order: 5,
    center: { lat: -33.81, lng: 151.19 },
    keywords: [
      "north sydney",
      "chatswood",
      "crows nest",
      "manly",
      "mosman",
      "balmoral",
      "freshwater",
      "palm beach",
      "avalon",
      "kirribilli",
      "ku-ring-gai",
      "bouddi",
      "spit",
      "royal national park",
      "wattamolla",
      "blue mountains",
      "katoomba",
      "parramatta",
      "burwood",
      "eastwood",
      "strathfield"
    ]
  }
];

const MELBOURNE_PRECINCTS: PrecinctDef[] = [
  {
    name: "Melbourne CBD & Flinders Lane",
    order: 0,
    center: { lat: -37.815, lng: 144.966 },
    keywords: [
      "melbourne cbd",
      "flinders",
      "degraves",
      "bourke",
      "collins",
      "hardware lane",
      "laneway",
      "southbank",
      "docklands",
      "cbd"
    ]
  },
  {
    name: "Fitzroy & Collingwood",
    order: 1,
    center: { lat: -37.801, lng: 144.982 },
    keywords: [
      "fitzroy",
      "collingwood",
      "gertrude",
      "smith st",
      "brunswick st",
      "rose st",
      "johnston"
    ]
  },
  {
    name: "Carlton & Parkville",
    order: 2,
    center: { lat: -37.8, lng: 144.967 },
    keywords: [
      "carlton",
      "lygon",
      "parkville",
      "north melbourne",
      "queen victoria market"
    ]
  },
  {
    name: "Richmond & Little Saigon",
    order: 3,
    center: { lat: -37.812, lng: 145.002 },
    keywords: [
      "richmond",
      "victoria st",
      "little saigon",
      "cremorne",
      "abbotsford",
      "burnley",
      "hawthorn",
      "kew"
    ]
  },
  {
    name: "South Yarra, Prahran & South Melbourne",
    order: 4,
    center: { lat: -37.844, lng: 144.991 },
    keywords: [
      "south yarra",
      "prahran",
      "south melbourne",
      "windsor",
      "chapel st",
      "st kilda",
      "albert park",
      "middle park",
      "port melbourne"
    ]
  },
  {
    name: "Footscray & Inner West",
    order: 5,
    center: { lat: -37.8, lng: 144.9 },
    keywords: [
      "footscray",
      "yarraville",
      "seddon",
      "west melbourne",
      "kensington",
      "maribyrnong"
    ]
  }
];

export function resolveItineraryCityFromPlaces(
  places: ExportablePlace[],
  explicitCity?: "sydney" | "melbourne"
): "sydney" | "melbourne" {
  if (explicitCity === "melbourne" || explicitCity === "sydney") {
    return explicitCity;
  }
  let melbVotes = 0;
  let sydVotes = 0;
  for (const p of places) {
    const coords = getValidCoords(p);
    if (coords) {
      if (
        coords.lat < -36 &&
        coords.lat > -39 &&
        coords.lng > 144 &&
        coords.lng < 146.5
      ) {
        melbVotes += 2;
      } else if (
        coords.lat < -32.5 &&
        coords.lat > -35 &&
        coords.lng > 150 &&
        coords.lng < 152.5
      ) {
        sydVotes += 2;
      }
    }
    const hay = `${p.neighborhood} ${p.address}`.toLowerCase();
    if (
      /(melbourne|fitzroy|collingwood|carlton|richmond|south yarra|prahran|footscray|vic\b)/.test(
        hay
      )
    ) {
      melbVotes += 1;
    } else if (/(sydney|haymarket|surry hills|newtown|barangaroo|nsw\b)/.test(hay)) {
      sydVotes += 1;
    }
  }
  return melbVotes > sydVotes ? "melbourne" : "sydney";
}

function getValidCoords(
  place: ExportablePlace
): { lat: number; lng: number } | null {
  const { lat, lng } = place;
  if (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  ) {
    return { lat, lng };
  }
  return null;
}

function haversineKm(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s1 = Math.sin(dLat / 2);
  const s2 = Math.sin(dLng / 2);
  const h =
    s1 * s1 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * s2 * s2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function classifyPrecinct(
  place: ExportablePlace,
  city: "sydney" | "melbourne"
): PrecinctDef {
  const precincts =
    city === "melbourne" ? MELBOURNE_PRECINCTS : SYDNEY_PRECINCTS;
  const hubCenter = CITY_HUBS[city].center;
  const hay = (place.neighborhood ?? "").toLowerCase();
  for (const p of precincts) {
    if (p.keywords.some((kw) => hay.includes(kw))) {
      return p;
    }
  }
  const coords = getValidCoords(place);
  if (coords) {
    const hubDist = haversineKm(hubCenter, coords);
    if (hubDist <= 1.2) return precincts[0];
    if (hubDist <= 2.3) return precincts[city === "melbourne" ? 1 : 1];
    let best = precincts[2] || precincts[0];
    let bestDist = Infinity;
    for (const p of precincts) {
      const d = haversineKm(p.center, coords);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }
  const address = (place.address ?? "").toLowerCase();
  for (const p of precincts) {
    if (p.keywords.some(kw => address.includes(kw))) return p;
  }
  return city === "melbourne" ? precincts[0] : precincts[1];
}

export function inferDayPart(categoryOrCuisine: string | undefined): DayPart {
  const c = (categoryOrCuisine || "").toLowerCase();
  if (/(coffee|caf[eé]|brunch|bakery|croissant|pastry|breakfast|matcha|beach|ocean pool|swim)/.test(c)) {
    return "morning";
  }
  if (/(gelato|dessert|bingsu|frozen yogurt|ice cream|\bpub\b|\bwine\b|\bbar\b|cocktail|jazz|speakeasy)/.test(c)) {
    return "late";
  }
  if (/(ramen|\bpho\b|banh mi|pork roll|udon|burger|casual|noodle|lunch|deli|malaysian|vietnamese|thai|walk|sight|hike|museum|gallery|garden)/.test(c)) {
    return "midday";
  }
  return "evening";
}

export function itineraryStarts(city: "sydney" | "melbourne") {
  const hub = CITY_HUBS[city];
  const areas = city === "melbourne" ? MELBOURNE_PRECINCTS : SYDNEY_PRECINCTS;
  return [
    { name: city === "melbourne" ? "Melbourne CBD" : "ICC Sydney", center: hub.center },
    ...areas.map(({ name, center }) => ({ name, center }))
  ];
}

type PublicStart = ReturnType<typeof itineraryStarts>[number];

// Keep the itinerary order even for unpinned stops. Three intermediate
// waypoints per link, with the last destination repeated as the next origin.
export function itineraryRouteParts(
  stops: ItineraryStop[],
  city: "sydney" | "melbourne",
  origin?: string
): string[] {
  const points = stops.map(({ place }) => {
    const coords = getValidCoords(place);
    return coords
      ? `${coords.lat.toFixed(6)},${coords.lng.toFixed(6)}`
      : [place.name, place.address || place.neighborhood, CITY_HUBS[city].name]
          .filter(Boolean).join(", ").replaceAll("|", " ");
  });
  if (origin?.trim()) points.unshift(origin.trim().replaceAll("|", " "));
  if (points.length < 2) return stops.length ? [stops[0].place.googleMapsUrl] : [];

  const links: string[] = [];
  for (let i = 0; i < points.length - 1; i += 4) {
    const leg = points.slice(i, i + 5);
    const params = new URLSearchParams({
      api: "1",
      origin: leg[0],
      destination: leg[leg.length - 1],
      travelmode: "walking"
    });
    if (leg.length > 2) params.set("waypoints", leg.slice(1, -1).join("|"));
    links.push(`https://www.google.com/maps/dir/?${params}`);
  }
  return links;
}

function orderStopsWithinDay(stops: ItineraryStop[], start?: PublicStart): {
  ordered: ItineraryStop[];
  estimatedWalkKm: number;
} {
  if (!start && stops.length <= 1) {
    return { ordered: stops, estimatedWalkKm: 0 };
  }

  // Group by DayPart, then greedy nearest-neighbor within and across dayParts
  const sorted = [...stops].sort(
    (a, b) => DAY_PART_ORDER[a.dayPart] - DAY_PART_ORDER[b.dayPart]
  );

  const ordered: ItineraryStop[] = [];
  const remaining = [...sorted];

  while (remaining.length > 0) {
    if (!start && ordered.length === 0) {
      ordered.push(remaining.shift()!);
      continue;
    }
    const minPart = DAY_PART_ORDER[remaining[0].dayPart];
    const prev = ordered[ordered.length - 1];
    const prevCoords = prev ? getValidCoords(prev.place) : start?.center;
    let bestIdx = 0;

    if (prevCoords) {
      let bestScore = Infinity;
      for (let i = 0; i < remaining.length; i += 1) {
        const cand = remaining[i];
        const partDiff = DAY_PART_ORDER[cand.dayPart] - minPart;
        if (partDiff > 0) break;
        const candCoords = getValidCoords(cand.place);
        if (candCoords) {
          const dist = haversineKm(prevCoords, candCoords);
          if (dist < bestScore) {
            bestScore = dist;
            bestIdx = i;
          }
        }
      }
    }

    ordered.push(remaining.splice(bestIdx, 1)[0]);
  }

  let totalWalkKm = 0;
  for (let i = 0; i < ordered.length; i += 1) {
    const prevCoords = i ? getValidCoords(ordered[i - 1].place) : start?.center;
    const currCoords = getValidCoords(ordered[i].place);
    if (prevCoords && currCoords) {
      const seg = haversineKm(prevCoords, currCoords);
      const rounded = Math.round(seg * 100) / 100;
      ordered[i] = { ...ordered[i], walkFromPrevKm: rounded };
      totalWalkKm += rounded;
    }
  }

  return {
    ordered,
    estimatedWalkKm: Math.round(totalWalkKm * 10) / 10
  };
}

export function buildDayByDayItinerary(
  places: ExportablePlace[],
  venueMetaMap?: Map<
    string,
    { cuisine?: string; walk_min?: number; hours_summary?: string }
  >,
  options?: {
    city?: "sydney" | "melbourne";
    maxDays?: number;
    maxStopsPerDay?: number;
    calendarEvents?: CalendarBusyEvent[];
    startDateIso?: string;
    startArea?: string;
  }
): ItineraryDay[] {
  if (places.length === 0) return [];

  const city = resolveItineraryCityFromPlaces(places, options?.city);
  const hubCenter = CITY_HUBS[city].center;
  const start = itineraryStarts(city).find(area => area.name === options?.startArea);
  const maxDays = Math.min(6, Math.max(1, options?.maxDays ?? 4));
  const maxStopsPerDay = Math.min(10, Math.max(2, options?.maxStopsPerDay ?? 5));

  const byPrecinct = new Map<string, { def: PrecinctDef; stops: ItineraryStop[] }>();

  for (const place of places) {
    const def = classifyPrecinct(place, city);
    const meta = venueMetaMap?.get(place.id);
    const coords = getValidCoords(place);
    const walkFromIccMin =
      typeof meta?.walk_min === "number"
        ? meta.walk_min
        : coords
          ? Math.max(2, Math.round((haversineKm(hubCenter, coords) / 4.8) * 60))
          : undefined;
    const dayPart = inferDayPart(meta?.cuisine || place.category);
    const stop: ItineraryStop = {
      place,
      dayPart,
      precinct: def.name,
      ...(walkFromIccMin !== undefined ? { walkFromIccMin } : {}),
      ...(meta?.hours_summary ? { hoursSummary: meta.hours_summary } : {})
    };
    const bucket = byPrecinct.get(def.name) ?? { def, stops: [] };
    bucket.stops.push(stop);
    byPrecinct.set(def.name, bucket);
  }

  const orderedBuckets = Array.from(byPrecinct.values()).sort(
    (a, b) => a.def.order - b.def.order
  );

  const chunks: Array<{ precinct: string; order: number; stops: ItineraryStop[] }> =
    [];
  for (const bucket of orderedBuckets) {
    const sortedBucketStops = [...bucket.stops].sort(
      (a, b) => DAY_PART_ORDER[a.dayPart] - DAY_PART_ORDER[b.dayPart]
    );
    for (let i = 0; i < sortedBucketStops.length; i += maxStopsPerDay) {
      chunks.push({
        precinct: bucket.def.name,
        order: bucket.def.order,
        stops: sortedBucketStops.slice(i, i + maxStopsPerDay)
      });
    }
  }

  // Merge excess chunks down into maxDays starting from smallest chunk into closest neighbor
  while (chunks.length > maxDays) {
    let minIdx = 0;
    for (let i = 1; i < chunks.length; i += 1) {
      if (chunks[i].stops.length < chunks[minIdx].stops.length) {
        minIdx = i;
      }
    }
    const targetIdx = minIdx > 0 ? minIdx - 1 : 1;
    const mergedLabel =
      chunks[targetIdx].precinct === chunks[minIdx].precinct
        ? chunks[targetIdx].precinct
        : `${chunks[targetIdx].precinct.split("&")[0].trim()} & ${chunks[minIdx].precinct.split("&")[0].trim()}`;
    chunks[targetIdx] = {
      ...chunks[targetIdx],
      precinct: mergedLabel,
      stops: [...chunks[targetIdx].stops, ...chunks[minIdx].stops]
    };
    chunks.splice(minIdx, 1);
  }

  const calEvents = options?.calendarEvents ?? [];
  const hasCal = calEvents.length > 0;
  const timeZone = CITY_CONFIGS[city].timezone;
  const startDateParts = resolveStartZonedDateParts(
    options?.startDateIso,
    calEvents,
    timeZone
  );
  const pad2 = (n: number) => String(n).padStart(2, "0");

  return chunks.map((chunk, idx) => {
    const { ordered, estimatedWalkKm } = orderStopsWithinDay(chunk.stops, start);
    const dayDate = new Date(
      Date.UTC(startDateParts.year, startDateParts.month - 1, startDateParts.day + idx)
    );
    const dayIsoPrefix = `${dayDate.getUTCFullYear()}-${pad2(dayDate.getUTCMonth() + 1)}-${pad2(dayDate.getUTCDate())}`;
    const stopsWithCal = hasCal
      ? ordered.map((stop) => {
          const slot = DAY_PART_SLOTS[stop.dayPart];
          const parsedSlotMs = parseZonedDateTimeToMs(
            `${dayIsoPrefix}T${pad2(slot.hour)}:${pad2(slot.minute)}:00`,
            timeZone
          );
          const slotStartMs = Number.isFinite(parsedSlotMs)
            ? parsedSlotMs
            : Date.UTC(
                startDateParts.year,
                startDateParts.month - 1,
                startDateParts.day + idx,
                slot.hour - 11,
                slot.minute
              );
          const check = checkCalendarConflict(
            calEvents,
            slotStartMs,
            slot.durationMinutes
          );
          const calendarFit: StopCalendarFit = check.free
            ? { status: "free", windowLabel: slot.windowLabel }
            : {
                status: "conflict",
                windowLabel: slot.windowLabel,
                ...(check.conflictTitle ? { conflictTitle: check.conflictTitle } : {})
              };
          return { ...stop, calendarFit };
        })
      : ordered;
    const routeParts = itineraryRouteParts(
      stopsWithCal, city, start && `${start.center.lat},${start.center.lng}`
    );
    return {
      dayNumber: idx + 1,
      precinct: chunk.precinct,
      title: `Day ${idx + 1}: ${chunk.precinct}`,
      ...(hasCal
        ? { dateLabel: formatZonedDayLabel(startDateParts, idx) }
        : {}),
      stops: stopsWithCal,
      estimatedWalkKm,
      ...(start ? { startArea: start } : {}),
      routeParts,
      googleMapsRouteUrl: start
        ? routeParts[0]
        : buildGoogleMapsRouteUrl(stopsWithCal.map((s) => s.place)).url
    };
  });
}

function inferCityFromDays(
  days: ItineraryDay[],
  explicitCity?: "sydney" | "melbourne"
): "sydney" | "melbourne" {
  if (explicitCity === "melbourne" || explicitCity === "sydney") {
    return explicitCity;
  }
  const allPlaces = days.flatMap((d) => d.stops.map((s) => s.place));
  if (allPlaces.length > 0) {
    return resolveItineraryCityFromPlaces(allPlaces);
  }
  const melbNameHit = days.some((d) =>
    /(melbourne|fitzroy|collingwood|carlton|richmond|south yarra|footscray)/i.test(
      d.precinct
    )
  );
  return melbNameHit ? "melbourne" : "sydney";
}

export function itineraryDistanceLabel(day: ItineraryDay): string {
  const legs = day.startArea ? day.stops : day.stops.slice(1);
  if (!legs.length) return "Single stop";
  const known = legs.filter(stop => stop.walkFromPrevKm !== undefined).length;
  if (!known) return "Distance unavailable";
  return `~${day.estimatedWalkKm.toFixed(1)} km straight-line${known < legs.length ? " (partial)" : ""}`;
}

export function buildItineraryMarkdown(
  listTitle: string,
  days: ItineraryDay[],
  city?: "sydney" | "melbourne"
): string {
  const resolvedCity = inferCityFromDays(days, city);
  const hubInfo = CITY_HUBS[resolvedCity];
  const lines: string[] = [
    `# ${listTitle} — ${hubInfo.name} Day-by-Day Food Itinerary`,
    ""
  ];
  for (const day of days) {
    const dateSuffix = day.dateLabel ? ` · ${day.dateLabel}` : "";
    lines.push(
      `## ${day.title}${dateSuffix} (${day.stops.length} spots · ${itineraryDistanceLabel(day)})`
    );
    if (day.startArea) lines.push(`Start near ${day.startArea.name} (approximate)`);
    day.stops.forEach((s, i) => {
      const walkNote =
        day.startArea
          ? s.walkFromPrevKm === undefined ? "" : ` · ~${s.walkFromPrevKm} km from ${i ? "previous stop" : "start"}`
          : s.walkFromIccMin !== undefined
          ? ` · ~${s.walkFromIccMin}m from ${hubInfo.shortHub}`
          : "";
      const calNote = s.calendarFit
        ? s.calendarFit.status === "free"
          ? ` [Free ${s.calendarFit.windowLabel}]`
          : ` [Busy: ${s.calendarFit.conflictTitle || s.calendarFit.windowLabel}]`
        : "";
      lines.push(
        `${i + 1}. [${DAY_PART_LABEL[s.dayPart]}] **${s.place.name}** (${s.place.neighborhood}${walkNote})${calNote} — ${s.place.address}`
      );
    });
    const links = day.routeParts ?? (day.googleMapsRouteUrl ? [day.googleMapsRouteUrl] : []);
    links.forEach((link, i) => {
      const part = links.length > 1 ? ` (part ${i + 1}/${links.length})` : "";
      lines.push(`Google Maps Route${part}: ${link}`);
    });
    lines.push("");
  }
  return lines.join("\n").trim();
}

export function buildItineraryKml(
  listTitle: string,
  authorHandle: string,
  days: ItineraryDay[],
  city?: "sydney" | "melbourne"
): string {
  const resolvedCity = inferCityFromDays(days, city);
  const hubInfo = CITY_HUBS[resolvedCity];
  const docName = escapeXml(`${listTitle.trim() || hubInfo.defaultTitle} — Day-by-Day`);
  const docDesc = escapeXml(
    `Day-by-day proximity itinerary by ${authorHandle || "@wheresgood"} on wheresgood.food`
  );

  const folders = days
    .map((day) => {
      const placemarks = day.stops
        .map((stop, idx) => {
          const p = stop.place;
          const coords = getValidCoords(p);
          const descHtml = [
            `<b>${escapeHtml(day.title)} · Stop #${idx + 1} (${escapeHtml(DAY_PART_LABEL[stop.dayPart])})</b>`,
            `<br/>${escapeHtml(p.category)} · ${escapeHtml(p.neighborhood)}`,
            p.address ? `<br/><b>Address:</b> ${escapeHtml(p.address)}` : "",
            stop.hoursSummary ? `<br/><b>Hours:</b> ${escapeHtml(stop.hoursSummary)}` : "",
            p.note ? `<br/><br/>${escapeHtml(p.note)}` : "",
            `<br/><br/><a href="${escapeHtml(p.googleMapsUrl)}">Open in Google Maps</a> | <a href="${escapeHtml(p.directionsUrl)}">Walking Directions</a>`
          ]
            .filter(Boolean)
            .join("");

          const geometryXml = coords
            ? `        <Point>\n          <coordinates>${coords.lng.toFixed(6)},${coords.lat.toFixed(6)},0</coordinates>\n        </Point>`
            : `        <address>${escapeXml(p.address || `${p.name}, ${p.neighborhood}`)}</address>`;

          return [
            "      <Placemark>",
            `        <name>${escapeXml(`${idx + 1}. ${p.name}`)}</name>`,
            `        <description><![CDATA[${escapeCdata(descHtml)}]]></description>`,
            "        <styleUrl>#wg_pin</styleUrl>",
            geometryXml,
            "      </Placemark>"
          ].join("\n");
        })
        .join("\n");

      return [
        "    <Folder>",
        `      <name>${escapeXml(day.title)}</name>`,
        ...(day.startArea ? [
          `      <Placemark><name>Start near ${escapeXml(day.startArea.name)}</name><Point><coordinates>${day.startArea.center.lng},${day.startArea.center.lat},0</coordinates></Point></Placemark>`
        ] : []),
        placemarks,
        "    </Folder>"
      ].join("\n");
    })
    .join("\n");

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<kml xmlns="http://www.opengis.net/kml/2.2">',
    "  <Document>",
    `    <name>${docName}</name>`,
    `    <description>${docDesc}</description>`,
    '    <Style id="wg_pin">',
    "      <IconStyle>",
    "        <color>ff6b28c8</color>",
    "        <scale>1.15</scale>",
    "        <Icon><href>https://maps.google.com/mapfiles/kml/shapes/dining.png</href></Icon>",
    "      </IconStyle>",
    "    </Style>",
    folders,
    "  </Document>",
    "</kml>",
    ""
  ].join("\n");
}
