export type ListExportFormat =
  | "kml"
  | "csv"
  | "google_maps_route"
  | "google_maps_links";

export interface ExportablePlace {
  id: string;
  name: string;
  category: string;
  neighborhood: string;
  address: string;
  lat?: number;
  lng?: number;
  note: string;
  googleMapsUrl: string;
  directionsUrl: string;
  sourceUrl?: string;
}

export interface ExportableAtlasVenue {
  id: string;
  name: string;
  cuisine: string;
  category: string;
  neighborhood: string;
  address: string;
  lat: number;
  lng: number;
  tips: string;
  urls: {
    google_maps_exact: string;
    directions_from_here: string;
  };
}

export interface ExportableCustomPlace {
  id: string;
  name: string;
  neighborhood?: string;
  cuisine?: string;
  address?: string;
  lat?: number;
  lng?: number;
  note?: string;
  sourceUrl?: string;
}

const FORMULA_PREFIXES = new Set(["=", "+", "-", "@", "\t", "\r", "\n"]);

function isValidPin(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

export function resolveListExportPlaces(
  venueIds: string[],
  customPlaces: ExportableCustomPlace[] | undefined,
  venueMap: Map<string, ExportableAtlasVenue>
): {
  places: ExportablePlace[];
  pinnedCount: number;
  unpinnedCount: number;
} {
  const places: ExportablePlace[] = [];
  const seenIds = new Set<string>();
  let pinnedCount = 0;
  let unpinnedCount = 0;

  for (const vid of venueIds) {
    if (seenIds.has(vid)) continue;
    const v = venueMap.get(vid);
    if (!v) continue;
    seenIds.add(vid);
    const hasCoords = isValidPin(v.lat, v.lng);
    if (hasCoords) pinnedCount += 1;
    else unpinnedCount += 1;

    places.push({
      id: v.id,
      name: v.name,
      category: v.cuisine || v.category || "Dining",
      neighborhood: v.neighborhood || "Sydney",
      address: v.address || "Sydney NSW",
      ...(hasCoords ? { lat: v.lat, lng: v.lng } : {}),
      note: v.tips || "",
      googleMapsUrl: v.urls.google_maps_exact,
      directionsUrl: v.urls.directions_from_here
    });
  }

  for (const cp of customPlaces ?? []) {
    if (!cp || !cp.name || seenIds.has(cp.id)) continue;
    seenIds.add(cp.id);
    const hasCoords = isValidPin(cp.lat, cp.lng);
    if (hasCoords) pinnedCount += 1;
    else unpinnedCount += 1;

    const neighborhood = cp.neighborhood || "Sydney";
    const address = cp.address || `${neighborhood}, Sydney NSW`;
    const query = [cp.name, cp.address || cp.neighborhood || "Sydney"]
      .filter(Boolean)
      .join(" ");

    const googleMapsUrl = hasCoords
      ? `https://www.google.com/maps/search/?api=1&query=${cp.lat!.toFixed(6)},${cp.lng!.toFixed(6)}`
      : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
    const directionsUrl = hasCoords
      ? `https://www.google.com/maps/dir/?api=1&destination=${cp.lat!.toFixed(6)},${cp.lng!.toFixed(6)}&travelmode=walking`
      : `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(query)}&travelmode=walking`;

    places.push({
      id: cp.id,
      name: cp.name,
      category: cp.cuisine || "Custom Spot",
      neighborhood,
      address,
      ...(hasCoords ? { lat: cp.lat, lng: cp.lng } : {}),
      note: cp.note || "",
      googleMapsUrl,
      directionsUrl,
      ...(cp.sourceUrl ? { sourceUrl: cp.sourceUrl } : {})
    });
  }

  return { places, pinnedCount, unpinnedCount };
}

export function sanitizeExportFilename(
  title: string,
  ext: "kml" | "csv"
): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 64);
  return `${slug || "wheresgood-list"}.${ext}`;
}

export function escapeXml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function escapeCdata(raw: string): string {
  return raw.replace(/\]\]>/g, "]]]]><![CDATA[>");
}

export function neutralizeCsvCell(val: unknown): string {
  if (typeof val === "number") {
    return Number.isFinite(val) ? String(val) : "";
  }
  if (val === null || val === undefined) return "";
  let text = String(val);
  if (text.length > 0 && FORMULA_PREFIXES.has(text[0])) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function buildListKml(
  listTitle: string,
  listDescription: string,
  authorHandle: string,
  places: ExportablePlace[]
): string {
  const docName = escapeXml(listTitle.trim() || "wheresgood.food List");
  const docDesc = escapeXml(
    [
      listDescription.trim(),
      `Curated by ${authorHandle || "wheresgood.food"} on wheresgood.food`
    ]
      .filter(Boolean)
      .join(" · ")
  );

  const placemarks = places
    .map((p) => {
      const hasCoords = isValidPin(p.lat, p.lng);
      const descParts = [
        `<b>${escapeHtml(p.category)} · ${escapeHtml(p.neighborhood)}</b>`,
        p.address ? `<br/><b>Address:</b> ${escapeHtml(p.address)}` : "",
        p.note ? `<br/><br/>${escapeHtml(p.note)}` : "",
        `<br/><br/><a href="${escapeHtml(p.googleMapsUrl)}">Open in Google Maps</a> | <a href="${escapeHtml(p.directionsUrl)}">Walking Directions</a>`
      ]
        .filter(Boolean)
        .join("");

      const geometryXml = hasCoords
        ? `        <Point>\n          <coordinates>${p.lng!.toFixed(6)},${p.lat!.toFixed(6)},0</coordinates>\n        </Point>`
        : `        <address>${escapeXml(p.address || `${p.name}, ${p.neighborhood}`)}</address>`;

      return [
        "      <Placemark>",
        `        <name>${escapeXml(p.name)}</name>`,
        `        <description><![CDATA[${escapeCdata(descParts)}]]></description>`,
        "        <styleUrl>#wg_pin</styleUrl>",
        geometryXml,
        "      </Placemark>"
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
    "    <Folder>",
    `      <name>${docName}</name>`,
    placemarks,
    "    </Folder>",
    "  </Document>",
    "</kml>",
    ""
  ].join("\n");
}

export function buildListCsv(places: ExportablePlace[]): string {
  const header = [
    "Name",
    "Category",
    "Neighborhood",
    "Address",
    "Latitude",
    "Longitude",
    "Note",
    "Google Maps Link",
    "Directions Link"
  ].join(",");

  const rows = places.map((p) => {
    const hasCoords = isValidPin(p.lat, p.lng);
    return [
      neutralizeCsvCell(p.name),
      neutralizeCsvCell(p.category),
      neutralizeCsvCell(p.neighborhood),
      neutralizeCsvCell(p.address),
      hasCoords ? neutralizeCsvCell(Number(p.lat!.toFixed(6))) : "",
      hasCoords ? neutralizeCsvCell(Number(p.lng!.toFixed(6))) : "",
      neutralizeCsvCell(p.note),
      neutralizeCsvCell(p.googleMapsUrl),
      neutralizeCsvCell(p.directionsUrl)
    ].join(",");
  });

  return `\uFEFF${[header, ...rows].join("\n")}\n`;
}

function toMapsWaypointParam(p: ExportablePlace): string {
  if (isValidPin(p.lat, p.lng)) {
    return `${p.lat!.toFixed(6)},${p.lng!.toFixed(6)}`;
  }
  return [p.name, p.address || p.neighborhood || "Sydney"]
    .filter(Boolean)
    .join(", ");
}

export function buildGoogleMapsRouteUrl(places: ExportablePlace[]): {
  url: string | null;
  includedCount: number;
  totalCount: number;
} {
  const totalCount = places.length;
  if (totalCount === 0) {
    return { url: null, includedCount: 0, totalCount: 0 };
  }
  if (totalCount === 1) {
    return {
      url: places[0].googleMapsUrl,
      includedCount: 1,
      totalCount: 1
    };
  }

  const ordered = [
    ...places.filter((p) => isValidPin(p.lat, p.lng)),
    ...places.filter((p) => !isValidPin(p.lat, p.lng))
  ];
  const slice = ordered.slice(0, 11);
  const origin = toMapsWaypointParam(slice[0]);
  const destination = toMapsWaypointParam(slice[slice.length - 1]);
  const mids = slice.slice(1, -1).map(toMapsWaypointParam);

  const params = new URLSearchParams({
    api: "1",
    origin,
    destination,
    travelmode: "walking"
  });
  if (mids.length > 0) {
    params.set("waypoints", mids.join("|"));
  }

  return {
    url: `https://www.google.com/maps/dir/?${params.toString()}`,
    includedCount: slice.length,
    totalCount
  };
}

export function buildGoogleMapsLinksText(
  listTitle: string,
  authorHandle: string,
  places: ExportablePlace[]
): string {
  const header = `${listTitle} (${authorHandle || "@wheresgood"}) — ${places.length} Sydney spots`;
  const lines = places.map(
    (p, idx) =>
      `${idx + 1}. ${p.name} (${p.neighborhood}) — ${p.googleMapsUrl}`
  );
  return [header, ...lines].join("\n");
}
