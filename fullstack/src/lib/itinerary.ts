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

export interface ItineraryStop {
  place: ExportablePlace;
  dayPart: DayPart;
  precinct: string;
  walkFromIccMin?: number;
  walkFromPrevKm?: number;
  hoursSummary?: string;
}

export interface ItineraryDay {
  dayNumber: number;
  precinct: string;
  title: string;
  stops: ItineraryStop[];
  estimatedWalkKm: number;
  googleMapsRouteUrl: string | null;
}

const ICC_SYDNEY = { lat: -33.8752, lng: 151.1997 };

interface PrecinctDef {
  name: string;
  order: number;
  center: { lat: number; lng: number };
  keywords: string[];
}

const PRECINCTS: PrecinctDef[] = [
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
    keywords: ["bondi", "coogee", "bronte", "double bay", "rose bay", "woollahra"]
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
      "parramatta",
      "burwood",
      "eastwood",
      "strathfield"
    ]
  }
];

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

function classifyPrecinct(place: ExportablePlace): PrecinctDef {
  const hay = `${place.neighborhood} ${place.address}`.toLowerCase();
  for (const p of PRECINCTS) {
    if (p.keywords.some((kw) => hay.includes(kw))) {
      return p;
    }
  }
  const coords = getValidCoords(place);
  if (coords) {
    const iccDist = haversineKm(ICC_SYDNEY, coords);
    if (iccDist <= 1.2) return PRECINCTS[0];
    if (iccDist <= 2.3) return PRECINCTS[1];
    let best = PRECINCTS[2];
    let bestDist = Infinity;
    for (const p of PRECINCTS) {
      const d = haversineKm(p.center, coords);
      if (d < bestDist) {
        bestDist = d;
        best = p;
      }
    }
    return best;
  }
  return PRECINCTS[1];
}

export function inferDayPart(categoryOrCuisine: string | undefined): DayPart {
  const c = (categoryOrCuisine || "").toLowerCase();
  if (/(coffee|caf[eé]|brunch|bakery|croissant|pastry|breakfast|matcha)/.test(c)) {
    return "morning";
  }
  if (/(gelato|dessert|bingsu|frozen yogurt|ice cream|\bpub\b|\bwine\b|\bbar\b|cocktail|jazz|speakeasy)/.test(c)) {
    return "late";
  }
  if (/(ramen|\bpho\b|banh mi|pork roll|udon|burger|casual|noodle|lunch|deli|malaysian|vietnamese|thai)/.test(c)) {
    return "midday";
  }
  return "evening";
}

function orderStopsWithinDay(stops: ItineraryStop[]): {
  ordered: ItineraryStop[];
  estimatedWalkKm: number;
} {
  if (stops.length <= 1) {
    return { ordered: stops, estimatedWalkKm: 0 };
  }

  // Group by DayPart, then greedy nearest-neighbor within and across dayParts
  const sorted = [...stops].sort(
    (a, b) => DAY_PART_ORDER[a.dayPart] - DAY_PART_ORDER[b.dayPart]
  );

  const ordered: ItineraryStop[] = [];
  const remaining = [...sorted];

  while (remaining.length > 0) {
    if (ordered.length === 0) {
      ordered.push(remaining.shift()!);
      continue;
    }
    const minPart = DAY_PART_ORDER[remaining[0].dayPart];
    const prev = ordered[ordered.length - 1];
    const prevCoords = getValidCoords(prev.place);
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
  for (let i = 1; i < ordered.length; i += 1) {
    const prevCoords = getValidCoords(ordered[i - 1].place);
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
  options?: { maxDays?: number; maxStopsPerDay?: number }
): ItineraryDay[] {
  if (places.length === 0) return [];

  const maxDays = Math.min(6, Math.max(1, options?.maxDays ?? 4));
  const maxStopsPerDay = Math.min(10, Math.max(2, options?.maxStopsPerDay ?? 5));

  const byPrecinct = new Map<string, { def: PrecinctDef; stops: ItineraryStop[] }>();

  for (const place of places) {
    const def = classifyPrecinct(place);
    const meta = venueMetaMap?.get(place.id);
    const coords = getValidCoords(place);
    const walkFromIccMin =
      typeof meta?.walk_min === "number"
        ? meta.walk_min
        : coords
          ? Math.max(2, Math.round((haversineKm(ICC_SYDNEY, coords) / 4.8) * 60))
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

  return chunks.map((chunk, idx) => {
    const { ordered, estimatedWalkKm } = orderStopsWithinDay(chunk.stops);
    const route = buildGoogleMapsRouteUrl(ordered.map((s) => s.place));
    return {
      dayNumber: idx + 1,
      precinct: chunk.precinct,
      title: `Day ${idx + 1}: ${chunk.precinct}`,
      stops: ordered,
      estimatedWalkKm,
      googleMapsRouteUrl: route.url
    };
  });
}

export function buildItineraryMarkdown(
  listTitle: string,
  days: ItineraryDay[]
): string {
  const lines: string[] = [`# ${listTitle} — Sydney Day-by-Day Food Itinerary`, ""];
  for (const day of days) {
    lines.push(
      `## ${day.title} (${day.stops.length} spots · ~${day.estimatedWalkKm.toFixed(1)} km walk)`
    );
    day.stops.forEach((s, i) => {
      const walkNote =
        s.walkFromIccMin !== undefined ? ` · ~${s.walkFromIccMin}m from ICC` : "";
      lines.push(
        `${i + 1}. [${DAY_PART_LABEL[s.dayPart]}] **${s.place.name}** (${s.place.neighborhood}${walkNote}) — ${s.place.address}`
      );
    });
    if (day.googleMapsRouteUrl) {
      lines.push(`Google Maps Route: ${day.googleMapsRouteUrl}`);
    }
    lines.push("");
  }
  return lines.join("\n").trim();
}

export function buildItineraryKml(
  listTitle: string,
  authorHandle: string,
  days: ItineraryDay[]
): string {
  const docName = escapeXml(`${listTitle.trim() || "Sydney Food List"} — Day-by-Day`);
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
