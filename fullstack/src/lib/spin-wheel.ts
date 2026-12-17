import type { CitySlug } from "./cities";
import { getCityOpenStatus } from "./hours";
import { haversineKm } from "./location";
import type { Venue } from "./types";

export type SpinWheelMode = "nearby" | "friends";
export type SpinWheelMood =
  | "all"
  | "open_close"
  | "coffee"
  | "lunch"
  | "dinner"
  | "deal"
  | "saved";

export interface SpinWheelEntry {
  id: string;
  label: string;
  addedBy?: string;
  venueId?: string;
  neighborhood?: string;
  cuisine?: string;
  distKm?: number;
  color: string;
  textColor: string;
}

export interface SpinWheelSharePayload {
  mode: SpinWheelMode;
  city?: CitySlug;
  radiusKm?: number | null;
  entries: Array<{
    label: string;
    addedBy?: string;
    venueId?: string;
  }>;
}

export const WHEEL_SLICE_COLORS: ReadonlyArray<{
  bg: string;
  text: string;
}> = [
  { bg: "#63233D", text: "#FFFFFF" },
  { bg: "#157347", text: "#FFFFFF" },
  { bg: "#24312A", text: "#FFFFFF" },
  { bg: "#B45309", text: "#FFFFFF" },
  { bg: "#0F766E", text: "#FFFFFF" },
  { bg: "#7C3AED", text: "#FFFFFF" },
  { bg: "#C2410C", text: "#FFFFFF" },
  { bg: "#2563EB", text: "#FFFFFF" },
  { bg: "#9D174D", text: "#FFFFFF" },
  { bg: "#3F6212", text: "#FFFFFF" }
];

export function sliceColorAt(index: number): { bg: string; text: string } {
  return WHEEL_SLICE_COLORS[
    ((index % WHEEL_SLICE_COLORS.length) + WHEEL_SLICE_COLORS.length) %
      WHEEL_SLICE_COLORS.length
  ];
}

export function cleanWheelLabel(raw: string, maxLen = 60): string {
  return String(raw || "")
    .replace(/[\u0000-\u001F\u007F<>]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

export function buildNearbyWheelEntries({
  venues,
  origin,
  radiusKm,
  openNowOnly = false,
  dealsOnly = false,
  mood = "all",
  savedIds,
  maxSlices = 8,
  excludeIds,
  shuffleOffset = 0,
  benchScoreFn,
  nowDate
}: {
  venues: Venue[];
  origin: { lat: number; lng: number };
  radiusKm: number | null;
  openNowOnly?: boolean;
  dealsOnly?: boolean;
  mood?: SpinWheelMood;
  savedIds?: Set<string>;
  maxSlices?: number;
  excludeIds?: Set<string>;
  shuffleOffset?: number;
  benchScoreFn?: (v: Venue) => number;
  nowDate?: Date;
}): { entries: SpinWheelEntry[]; totalMatching: number } {
  const pool = venues.filter((v) => {
    if (v.tier === "hq" || v.tier === "precinct") return false;
    if (v.business_status === "CLOSED_PERMANENTLY") return false;
    if (
      mood !== "saved" &&
      (v.category === "Beaches & Ocean Pools" ||
        v.category === "Walks & Sights" ||
        v.cuisine === "Beaches & Ocean Pools" ||
        v.cuisine === "Walks & Sights")
    ) {
      return false;
    }
    if (excludeIds?.has(v.id)) return false;
    if (openNowOnly && !getCityOpenStatus(v, nowDate).isOpenNow) return false;
    if (dealsOnly && !v.deal) return false;
    if (mood === "open_close" && !getCityOpenStatus(v, nowDate).isOpenNow) return false;
    if (
      mood === "coffee" &&
      !["Coffee & Brunch", "Bakery & Croissants"].includes(v.cuisine)
    ) {
      return false;
    }
    if (
      mood === "lunch" &&
      ["Coffee & Brunch", "Bakery & Croissants", "Gelato & Desserts"].includes(
        v.cuisine
      )
    ) {
      return false;
    }
    if (
      mood === "dinner" &&
      ![
        "Steakhouse & Grill",
        "French & Italian",
        "Chinese & Cantonese",
        "Korean",
        "Japanese",
        "Malaysian & SE Asian",
        "Vietnamese",
        "Modern Australian"
      ].includes(v.cuisine)
    ) {
      return false;
    }
    if (mood === "deal" && !v.deal) return false;
    if (mood === "saved" && (!savedIds || !savedIds.has(v.id))) return false;
    return true;
  });

  const withDist = pool
    .map((v) => ({
      venue: v,
      distKm: haversineKm(origin.lat, origin.lng, v.lat, v.lng)
    }))
    .filter((item) => radiusKm === null || item.distKm <= radiusKm);

  withDist.sort((a, b) => {
    const scoreA = benchScoreFn ? benchScoreFn(a.venue) : a.venue.citations;
    const scoreB = benchScoreFn ? benchScoreFn(b.venue) : b.venue.citations;
    if (Math.abs(scoreB - scoreA) > 4) return scoreB - scoreA;
    return a.distKm - b.distKm;
  });

  const totalMatching = withDist.length;
  if (totalMatching === 0) {
    return { entries: [], totalMatching: 0 };
  }

  const limit = Math.max(1, Math.min(16, maxSlices));
  let selected = withDist;
  if (totalMatching > limit) {
    const safeOffset = ((shuffleOffset % totalMatching) + totalMatching) % totalMatching;
    selected = [];
    for (let i = 0; i < limit; i += 1) {
      selected.push(withDist[(safeOffset + i) % totalMatching]);
    }
  }

  const entries: SpinWheelEntry[] = selected.map((item, idx) => {
    const palette = sliceColorAt(idx);
    return {
      id: `v-${item.venue.id}`,
      label: item.venue.name,
      venueId: item.venue.id,
      neighborhood: item.venue.neighborhood,
      cuisine: item.venue.cuisine,
      distKm: Number(item.distKm.toFixed(2)),
      color: palette.bg,
      textColor: palette.text
    };
  });

  return { entries, totalMatching };
}

export function getSliceIndexAtPointer(
  rotationDeg: number,
  sliceCount: number
): number {
  if (sliceCount <= 0) return 0;
  const sliceAngle = 360 / sliceCount;
  const norm = ((rotationDeg % 360) + 360) % 360;
  const pointerLocalAngle = (360 - norm) % 360;
  return Math.floor(pointerLocalAngle / sliceAngle) % sliceCount;
}

export function computeSpinTarget({
  currentRotationDeg,
  sliceCount,
  randomUnit,
  extraTurns
}: {
  currentRotationDeg: number;
  sliceCount: number;
  randomUnit?: number;
  extraTurns?: number;
}): { winnerIndex: number; nextRotationDeg: number } {
  if (sliceCount <= 1) {
    const turns = extraTurns ?? 5;
    return {
      winnerIndex: 0,
      nextRotationDeg: currentRotationDeg + turns * 360
    };
  }

  const r1 =
    typeof randomUnit === "number" && Number.isFinite(randomUnit)
      ? Math.min(0.999999, Math.max(0, randomUnit))
      : Math.random();
  const winnerIndex = Math.floor(r1 * sliceCount) % sliceCount;
  const sliceAngle = 360 / sliceCount;
  const frac = (r1 * sliceCount) % 1;
  const jitter = typeof randomUnit === "number" ? frac : Math.random();
  const offsetInSlice = (0.18 + 0.64 * jitter) * sliceAngle;
  const targetLocalAngle = winnerIndex * sliceAngle + offsetInSlice;
  const normTarget = (360 - (targetLocalAngle % 360) + 360) % 360;
  const currentNorm = ((currentRotationDeg % 360) + 360) % 360;
  const deltaMod = (normTarget - currentNorm + 360) % 360;
  const turns = extraTurns ?? 5 + Math.floor(Math.random() * 3);

  return {
    winnerIndex,
    nextRotationDeg: currentRotationDeg + turns * 360 + deltaMod
  };
}

export function formatSpinCode(label: string, seedNum: number): string {
  const clean = cleanWheelLabel(label, 40);
  let hash = Math.abs(Math.floor(seedNum)) >>> 0;
  for (let i = 0; i < clean.length; i += 1) {
    hash = ((hash * 31) ^ clean.charCodeAt(i)) >>> 0;
  }
  const alphabet = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ";
  let code = "";
  let val = hash || 1337;
  for (let i = 0; i < 4; i += 1) {
    code += alphabet[val % alphabet.length];
    val = Math.floor(val / alphabet.length) || hash + i + 7;
  }
  return `WG-${code}`;
}

function toBase64Url(str: string): string {
  if (typeof TextEncoder !== "undefined" && typeof btoa === "function") {
    const bytes = new TextEncoder().encode(str);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 1) {
      bin += String.fromCharCode(bytes[i]);
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
  }
  if (typeof Buffer !== "undefined") {
    return Buffer.from(str, "utf8")
      .toString("base64")
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/g, "");
  }
  return encodeURIComponent(str);
}

function fromBase64Url(token: string): string {
  const padded =
    token.replace(/-/g, "+").replace(/_/g, "/") +
    "=".repeat((4 - (token.length % 4)) % 4);
  if (typeof TextDecoder !== "undefined" && typeof atob === "function") {
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
  }
  if (typeof Buffer !== "undefined") {
    return Buffer.from(padded, "base64").toString("utf8");
  }
  return decodeURIComponent(token);
}

export function encodeWheelShareParam(payload: SpinWheelSharePayload): string {
  const sanitizedEntries = (payload.entries || [])
    .map((e) => {
      const label = cleanWheelLabel(e.label, 60);
      if (!label) return null;
      const addedBy = e.addedBy ? cleanWheelLabel(e.addedBy, 24) : undefined;
      const venueId =
        typeof e.venueId === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(e.venueId)
          ? e.venueId
          : undefined;
      return {
        l: label,
        ...(addedBy ? { b: addedBy } : {}),
        ...(venueId ? { v: venueId } : {})
      };
    })
    .filter((x): x is NonNullable<typeof x> => x !== null)
    .slice(0, 16);

  const compact = {
    m: payload.mode === "friends" ? "f" : "n",
    ...(payload.city === "melbourne" ? { c: "m" } : {}),
    ...(payload.radiusKm === 1 ||
    payload.radiusKm === 2 ||
    payload.radiusKm === 5 ||
    payload.radiusKm === 10
      ? { r: payload.radiusKm }
      : {}),
    e: sanitizedEntries
  };

  return toBase64Url(JSON.stringify(compact));
}

export function decodeWheelShareParam(
  raw: string | null | undefined
): SpinWheelSharePayload | null {
  if (!raw || typeof raw !== "string" || raw.length > 4000) return null;
  try {
    const decoded = fromBase64Url(raw.trim());
    const parsed = JSON.parse(decoded) as {
      m?: unknown;
      c?: unknown;
      r?: unknown;
      e?: unknown;
    };
    if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.e)) {
      return null;
    }

    const entries: SpinWheelSharePayload["entries"] = [];
    for (const item of parsed.e.slice(0, 16)) {
      if (!item || typeof item !== "object") continue;
      const rec = item as { l?: unknown; b?: unknown; v?: unknown };
      const label = cleanWheelLabel(typeof rec.l === "string" ? rec.l : "", 60);
      if (!label) continue;
      const addedBy =
        typeof rec.b === "string" ? cleanWheelLabel(rec.b, 24) : undefined;
      const venueId =
        typeof rec.v === "string" && /^[A-Za-z0-9_-]{1,80}$/.test(rec.v)
          ? rec.v
          : undefined;
      entries.push({
        label,
        ...(addedBy ? { addedBy } : {}),
        ...(venueId ? { venueId } : {})
      });
    }

    if (entries.length === 0) return null;

    const radiusKm =
      parsed.r === 1 || parsed.r === 2 || parsed.r === 5 || parsed.r === 10
        ? parsed.r
        : null;

    return {
      mode: parsed.m === "f" ? "friends" : "nearby",
      city: parsed.c === "m" ? "melbourne" : "sydney",
      radiusKm,
      entries
    };
  } catch {
    return null;
  }
}
