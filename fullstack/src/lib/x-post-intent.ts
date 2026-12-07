import type { CitySlug } from "./cities";
import type { MeetupItem } from "./types";

export const X_INTENT_POST_BASE = "https://x.com/intent/post";
export const X_MAX_POST_CHARS = 280;
export const X_TCO_URL_WEIGHT = 23;
export const X_MAX_TEXT_WITH_URL_CHARS = 255;
export const X_DEFAULT_VIA_HANDLE = "wheresgoodfood";
const X_VIA_HANDLE_RE = /^[A-Za-z0-9_]{1,15}$/;

export function sanitizeXViaHandle(raw?: string | null): string | null {
  if (!raw) return null;
  const cleaned = String(raw).trim().replace(/^@+/, "");
  if (!cleaned || !X_VIA_HANDLE_RE.test(cleaned)) return null;
  return cleaned;
}

export const BLUESKY_INTENT_COMPOSE_BASE = "https://bsky.app/intent/compose";
export const BLUESKY_MAX_POST_CHARS = 300;
const SHORT_MEETUP_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

export interface MeetupXPostDraft {
  text: string;
  url: string;
  intentUrl: string;
  blueskyIntentUrl: string;
  charCount: number;
  seatsLeft: number;
}

export interface TableMatchXPostDraft {
  text: string;
  url: string;
  intentUrl: string;
  blueskyIntentUrl: string;
  charCount: number;
}

export function sanitizeSafeHttpUrl(raw?: string | null): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 800) return null;
  if (/[\x00-\x1F\x7F]/.test(trimmed)) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return parsed.toString().slice(0, 800);
  } catch {
    return null;
  }
}

function cleanIntentText(raw: string): string {
  return String(raw ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    .replace(/[ \t]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function cleanInlineField(raw: string | undefined | null, maxLen: number): string {
  if (!raw) return "";
  return String(raw)
    .replace(/[\x00-\x1F\x7F]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maxLen);
}

function truncateWithEllipsis(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  if (maxChars <= 1) return "…".slice(0, Math.max(0, maxChars));
  return `${text.slice(0, maxChars - 1).trimEnd()}…`;
}

function fitTextWithTrailingTag(
  body: string,
  tag: string,
  maxChars: number
): string {
  const cleanBody = cleanIntentText(body);
  const cleanTag = cleanInlineField(tag, 40);
  if (!cleanTag) {
    return truncateWithEllipsis(cleanBody, maxChars);
  }
  const combined = cleanBody ? `${cleanBody} ${cleanTag}` : cleanTag;
  if (combined.length <= maxChars) {
    return combined;
  }
  const reserve = cleanTag.length + 1;
  if (maxChars > reserve + 12) {
    const shortenedBody = truncateWithEllipsis(cleanBody, maxChars - reserve);
    return `${shortenedBody} ${cleanTag}`;
  }
  return truncateWithEllipsis(combined, maxChars);
}

function resolveBaseOrigin(rawOrigin?: string): string {
  const cleanOrigin = sanitizeSafeHttpUrl(rawOrigin);
  if (cleanOrigin) {
    try {
      const parsed = new URL(cleanOrigin);
      if (parsed.origin && parsed.origin !== "null") {
        return parsed.origin;
      }
    } catch {
      return "https://wheresgood.food";
    }
  }
  return "https://wheresgood.food";
}

export function buildMeetupInviteUrl(args: {
  meetupId: string;
  venueId?: string;
  city?: CitySlug;
  origin?: string;
}): string {
  const baseOrigin = resolveBaseOrigin(args.origin);
  const qs = new URLSearchParams({ tab: "meetups" });
  const cleanMeetupId = cleanInlineField(args.meetupId, 120);
  if (cleanMeetupId) {
    qs.set("table", cleanMeetupId);
  }
  const cleanVenueId = cleanInlineField(args.venueId, 100);
  if (cleanVenueId) {
    qs.set("venue", cleanVenueId);
  }
  if (args.city && args.city !== "sydney") {
    qs.set("city", args.city);
  }
  return `${baseOrigin}/?${qs.toString()}`;
}

export function buildMeetupShortUrl(args: {
  meetupId: string;
  city?: CitySlug;
  origin?: string;
}): string {
  const baseOrigin = resolveBaseOrigin(args.origin);
  const cleanMeetupId = cleanInlineField(args.meetupId, 120);
  const citySuffix =
    args.city && args.city !== "sydney" ? `?city=${args.city}` : "";
  if (cleanMeetupId && SHORT_MEETUP_ID_RE.test(cleanMeetupId)) {
    return `${baseOrigin}/t/${cleanMeetupId}${citySuffix}`;
  }
  return `${baseOrigin}/?tab=meetups${
    args.city && args.city !== "sydney" ? `&city=${args.city}` : ""
  }`;
}

export function buildBlueskyPostIntentUrl(
  text: string,
  url?: string | null
): string {
  const safeUrl = sanitizeSafeHttpUrl(url);
  const cleanText = cleanIntentText(text);
  let composed = "";
  if (safeUrl) {
    if (safeUrl.length >= BLUESKY_MAX_POST_CHARS) {
      composed = safeUrl.slice(0, BLUESKY_MAX_POST_CHARS);
    } else if (cleanText) {
      const maxBodyChars = BLUESKY_MAX_POST_CHARS - safeUrl.length - 1;
      const fittedBody = truncateWithEllipsis(cleanText, maxBodyChars);
      composed = fittedBody ? `${fittedBody}\n${safeUrl}` : safeUrl;
    } else {
      composed = safeUrl;
    }
  } else {
    composed = truncateWithEllipsis(cleanText, BLUESKY_MAX_POST_CHARS);
  }
  const params = new URLSearchParams();
  if (composed) {
    params.set("text", composed);
  }
  const query = params.toString();
  return query
    ? `${BLUESKY_INTENT_COMPOSE_BASE}?${query}`
    : BLUESKY_INTENT_COMPOSE_BASE;
}

export function estimateXPostLength(
  text: string,
  url?: string | null,
  via?: string | null
): number {
  const cleanText = cleanIntentText(text);
  const safeUrl = sanitizeSafeHttpUrl(url);
  const cleanVia = sanitizeXViaHandle(via);
  const baseLen =
    cleanText.length +
    (safeUrl ? (cleanText.length > 0 ? 1 : 0) + X_TCO_URL_WEIGHT : 0);
  return cleanVia ? baseLen + 6 + cleanVia.length : baseLen;
}

export function buildXPostIntentUrl(
  text: string,
  url?: string | null,
  options?: { via?: string | null }
): string {
  const safeUrl = sanitizeSafeHttpUrl(url);
  const cleanVia = sanitizeXViaHandle(options?.via);
  const viaOverhead = cleanVia ? cleanVia.length + 6 : 0;
  const maxTextChars = Math.max(
    0,
    (safeUrl ? X_MAX_TEXT_WITH_URL_CHARS : X_MAX_POST_CHARS) - viaOverhead
  );
  const cleanText = truncateWithEllipsis(cleanIntentText(text), maxTextChars);
  const params = new URLSearchParams();
  if (cleanText) {
    params.set("text", cleanText);
  }
  if (safeUrl) {
    params.set("url", safeUrl);
  }
  if (cleanVia) {
    params.set("via", cleanVia);
  }
  const query = params.toString();
  return query ? `${X_INTENT_POST_BASE}?${query}` : X_INTENT_POST_BASE;
}

export function buildMeetupXPostDraft(args: {
  title: string;
  venueName: string;
  neighborhood: string;
  dateGroup: string;
  timeLabel: string;
  seatsTotal: number;
  goingCount: number;
  bookingMode: MeetupItem["bookingMode"];
  isOfficialSideEvent?: boolean;
  city?: CitySlug;
  inviteUrl: string;
  customNote?: string;
  via?: string | null;
}): MeetupXPostDraft {
  const totalSeats = Number.isFinite(args.seatsTotal)
    ? Math.max(0, Math.round(args.seatsTotal))
    : 0;
  const going = Number.isFinite(args.goingCount)
    ? Math.max(0, Math.round(args.goingCount))
    : 0;
  const seatsLeft = Math.max(0, totalSeats - going);

  const cleanTitle = cleanInlineField(args.title, 140) || "Group Table";
  const cleanVenue = cleanInlineField(args.venueName, 100);
  const cleanNeighborhood = cleanInlineField(args.neighborhood, 60);
  const cleanDate = cleanInlineField(args.dateGroup, 40) || "This week";
  const cleanTime = cleanInlineField(args.timeLabel, 30) || "soon";
  const cleanNote = cleanInlineField(args.customNote, 120);
  const effectiveVia =
    args.via === undefined ? X_DEFAULT_VIA_HANDLE : args.via;
  const cleanVia = sanitizeXViaHandle(effectiveVia);
  const maxTextChars = Math.max(
    40,
    X_MAX_TEXT_WITH_URL_CHARS - (cleanVia ? cleanVia.length + 6 : 0)
  );

  let titleWithPlace = cleanTitle;
  if (cleanVenue) {
    const titleLower = cleanTitle.toLowerCase();
    const venueLower = cleanVenue.toLowerCase();
    const hasVenue = titleLower.includes(venueLower);
    const includeHood =
      Boolean(cleanNeighborhood) &&
      !titleLower.includes(cleanNeighborhood.toLowerCase()) &&
      !venueLower.includes(cleanNeighborhood.toLowerCase());

    if (hasVenue) {
      titleWithPlace = includeHood
        ? `${cleanTitle} (${cleanNeighborhood})`
        : cleanTitle;
    } else {
      const placeLabel = includeHood
        ? `${cleanVenue} (${cleanNeighborhood})`
        : cleanVenue;
      titleWithPlace = `${cleanTitle} at ${placeLabel}`;
    }
  }

  const dealTag =
    args.bookingMode === "host_first_table"
      ? " (50% off First Table)"
      : args.bookingMode === "host_eatclub"
        ? " (EatClub deal)"
        : "";
  const hashtag = args.city === "melbourne" ? "#MelbourneFood" : "#NeurIPS2026";
  const safeInviteUrl =
    sanitizeSafeHttpUrl(args.inviteUrl) ?? "https://wheresgood.food/?tab=meetups";

  let body: string;
  if (args.isOfficialSideEvent) {
    body = `Going to ${titleWithPlace} — ${cleanDate} at ${cleanTime}. Anyone else from ${hashtag} heading there? 👇`;
  } else if (seatsLeft > 0) {
    const personWord = seatsLeft === 1 ? "person" : "people";
    body = `Looking for ${seatsLeft} ${personWord} to join ${titleWithPlace} — ${cleanDate} at ${cleanTime}${dealTag}! RSVP & grab a seat 👇`;
  } else {
    body = `Hosting ${titleWithPlace} — ${cleanDate} at ${cleanTime}${dealTag}. Table's full right now — check details & RSVP updates 👇`;
  }

  if (cleanNote && !body.toLowerCase().includes(cleanNote.toLowerCase())) {
    const withNote = `${body} ${cleanNote}`;
    if (
      withNote.length + (args.isOfficialSideEvent ? 0 : hashtag.length + 1) <=
      maxTextChars
    ) {
      body = withNote;
    }
  }

  const text = args.isOfficialSideEvent
    ? truncateWithEllipsis(cleanIntentText(body), maxTextChars)
    : fitTextWithTrailingTag(body, hashtag, maxTextChars);

  const intentUrl = buildXPostIntentUrl(text, safeInviteUrl, { via: cleanVia });
  const blueskyIntentUrl = buildBlueskyPostIntentUrl(text, safeInviteUrl);
  const charCount = estimateXPostLength(text, safeInviteUrl, cleanVia);

  return {
    text,
    url: safeInviteUrl,
    intentUrl,
    blueskyIntentUrl,
    charCount,
    seatsLeft
  };
}

export function buildTableMatchXPostDraft(args: {
  timeWindow: string;
  area: string;
  openSeats: number;
  targetSeats: number;
  cuisines: string[];
  revealedVenueName?: string;
  firstTableEligible?: boolean;
  city?: CitySlug;
  inviteUrl: string;
  via?: string | null;
}): TableMatchXPostDraft {
  const openSeats = Number.isFinite(args.openSeats)
    ? Math.max(0, Math.round(args.openSeats))
    : 0;
  const cleanWindow = cleanInlineField(args.timeWindow, 70) || "dinner drop";
  const cleanArea = cleanInlineField(args.area, 60) || "Sydney";
  const cleanVenue = cleanInlineField(args.revealedVenueName, 90);
  const topCuisines = (args.cuisines || [])
    .map((c) => cleanInlineField(c, 32))
    .filter(Boolean)
    .slice(0, 2);
  const effectiveVia =
    args.via === undefined ? X_DEFAULT_VIA_HANDLE : args.via;
  const cleanVia = sanitizeXViaHandle(effectiveVia);
  const maxTextChars = Math.max(
    40,
    X_MAX_TEXT_WITH_URL_CHARS - (cleanVia ? cleanVia.length + 6 : 0)
  );

  const ftTag = args.firstTableEligible ? " (50% off First Table)" : "";
  const hashtag = args.city === "melbourne" ? "#MelbourneFood" : "#NeurIPS2026";
  const safeInviteUrl =
    sanitizeSafeHttpUrl(args.inviteUrl) ?? "https://wheresgood.food/?tab=match";

  let body: string;
  if (openSeats > 0) {
    const personWord = openSeats === 1 ? "person" : "people";
    if (cleanVenue) {
      body = `Looking for ${openSeats} more ${personWord} for our ${cleanWindow} table at ${cleanVenue} (${cleanArea})${ftTag}! Join us 👇`;
    } else {
      const cuisineDetail =
        topCuisines.length > 0 ? ` · ${topCuisines.join(" / ")}` : "";
      body = `Looking for ${openSeats} more ${personWord} for our ${cleanWindow} (${cleanArea}${cuisineDetail})${ftTag}! Secret spot reveals 2h prior — join the drop 👇`;
    }
  } else {
    const venuePart = cleanVenue ? ` at ${cleanVenue}` : "";
    body = `Our ${cleanWindow} table in ${cleanArea} is locked in${venuePart}! Join another dinner drop 👇`;
  }

  const text = fitTextWithTrailingTag(body, hashtag, maxTextChars);
  const intentUrl = buildXPostIntentUrl(text, safeInviteUrl, { via: cleanVia });
  const blueskyIntentUrl = buildBlueskyPostIntentUrl(text, safeInviteUrl);
  const charCount = estimateXPostLength(text, safeInviteUrl, cleanVia);

  return {
    text,
    url: safeInviteUrl,
    intentUrl,
    blueskyIntentUrl,
    charCount
  };
}
