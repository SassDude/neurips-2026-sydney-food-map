import { randomBytes } from "node:crypto";
import {
  getAtlasMeta,
  getPublicListDetail,
  getVenueDetail,
  pickVenues,
  planItineraryForAgent,
  queryMeetups,
  queryPlaceRequests,
  queryPublicLists,
  queryTableDrops,
  queryVenues,
  SITE_BASE_URL,
  type CompactVenue,
  type PickedVenueItem
} from "./agent-query";
import type { LiveAtlasSnapshot } from "./agent-live";
import {
  fetchCityTonightAvailability,
  fetchVenueBookingSlots
} from "./booking-availability";
import { CITY_CONFIGS, type CitySlug } from "./cities";
import {
  FEEDBACK_CATEGORY_META,
  sanitizeForPublicPr,
  type FeedbackArtifactInput,
  type FeedbackCategory
} from "./feedback";
import type {
  CreateFeedbackPrResult,
  FeedbackWebhookPayload
} from "./feedback-server";
import type { Venue } from "./types";
import {
  mapToCanonicalDropArea,
  resolveMentionLocation,
  type ResolvedMentionLocation
} from "./twitter-location";
import {
  parseTwitterMention,
  type ParsedMentionIntent
} from "./twitter-parser";
import {
  resolveGooglePlaceFromUrls,
  type GooglePlaceTextFetcher
} from "./twitter-place-link";
import { matchVenuesFromShare } from "./venue-match";
import {
  fitReplyToTweetLimit,
  measureWeightedTweetLength,
  stripUnsafeMentions,
  type XMentionInput
} from "./x-api";

export const X_BOT_AUTHOR_MENTIONS_PER_HOUR = 5;
export const X_BOT_AUTHOR_MENTIONS_PER_DAY = 5;
export const X_BOT_AUTHOR_WRITES_PER_HOUR = 3;
export const X_BOT_AUTHOR_WRITES_PER_DAY = 5;
export const X_BOT_GLOBAL_MENTIONS_PER_DAY = 500;
export const X_BOT_GLOBAL_WRITES_PER_HOUR = 30;
export const X_BOT_GLOBAL_WRITES_PER_DAY = 200;

export interface ClaimMentionResult {
  claimed: boolean;
  reason?: "duplicate" | "rate_limited";
  retryAfterSec?: number;
  mentionRecordId?: string;
}

export interface CompleteMentionArgs {
  mentionRecordId: string;
  status: "replied" | "ignored" | "rate_limited" | "error" | "dry_run";
  replyTweetId?: string;
  replyText?: string;
  createdEntityType?: "meetup" | "table_drop" | "place_request" | "app_feedback";
  createdEntityId?: string;
  errorMessage?: string;
}

export interface CreateAppFeedbackFromXArgs {
  feedbackKey: string;
  category: "bug" | "feature" | "wrong_info" | "ux";
  title: string;
  details: string;
  city: "sydney" | "melbourne";
  xAuthorId: string;
  xHandle: string;
  sourceTweetId: string;
  sourceTweetUrl?: string;
}

export interface AttachAppFeedbackPrArgs {
  feedbackKey: string;
  prNumber: number;
  prUrl: string;
  branchName: string;
}

export interface CreateMeetupFromXArgs {
  xAuthorId: string;
  xHandle: string;
  sourceTweetId: string;
  sourceTweetUrl?: string;
  title: string;
  venueId?: string;
  venueName: string;
  neighborhood: string;
  startsAtIso: string;
  dateGroup: string;
  timeLabel: string;
  seatsTotal: number;
  bookingMode: "standard" | "host_first_table" | "host_eatclub";
  dealNote?: string;
  description?: string;
}

export interface CreateTableDropFromXArgs {
  xAuthorId: string;
  xHandle: string;
  sourceTweetId: string;
  area: string;
  lookingFor: string;
  preferredCuisines: string[];
  timeWindow: string;
  groupSize: number;
  budgetTier: "$" | "$$" | "$$$";
  dietary: string;
  firstTableOptIn: boolean;
  vibeNote: string;
  researchTrack?: string;
}

export interface CreatePlaceRequestFromXArgs {
  city: string;
  name: string;
  neighborhood?: string;
  cuisine?: string;
  address?: string;
  lat?: number;
  lng?: number;
  price?: string;
  note?: string;
  referenceUrls?: string[];
  sourceChannel?: "x" | "cli" | "web";
  sourceTweetId?: string;
  sourceTweetUrl?: string;
  xAuthorId?: string;
  xHandle?: string;
  matchedExistingVenueId?: string;
}

export interface BotPersistenceAdapter {
  claimMention(args: {
    tweetId: string;
    authorId: string;
    authorHandle: string;
    conversationId?: string;
    text: string;
    intent: string;
    isWriteAction: boolean;
  }): Promise<ClaimMentionResult>;
  completeMention(args: CompleteMentionArgs): Promise<void>;
  createMeetup(
    args: CreateMeetupFromXArgs
  ): Promise<{ meetupId: string; alreadyExisted: boolean; url: string }>;
  createTableDrop(
    args: CreateTableDropFromXArgs
  ): Promise<{ dropId: string; updated: boolean; url: string }>;
  createPlaceRequest(
    args: CreatePlaceRequestFromXArgs
  ): Promise<{
    requestId: string;
    alreadyRequested: boolean;
    requestCount: number;
    status: string;
  }>;
  createAppFeedback?: (
    args: CreateAppFeedbackFromXArgs
  ) => Promise<{
    feedbackKey: string;
    status: string;
    alreadyRecorded: boolean;
    prNumber?: number;
    prUrl?: string;
  }>;
  attachAppFeedbackPr?: (args: AttachAppFeedbackPrArgs) => Promise<void>;
}

export interface MentionProcessResult {
  tweetId: string;
  intent: ParsedMentionIntent["type"];
  location?: ResolvedMentionLocation;
  shouldReply: boolean;
  ignoredReason?: string;
  rateLimited?: boolean;
  replyText: string;
  mentionRecordId?: string;
  createdEntityType?: "meetup" | "table_drop" | "place_request" | "app_feedback";
  createdEntityId?: string;
  previewAction?: {
    kind: "meetup" | "table_drop" | "place_request" | "app_feedback";
    payload: unknown;
  };
}

export function createDryRunPersistenceAdapter(): BotPersistenceAdapter {
  return {
    async claimMention() {
      return { claimed: true, mentionRecordId: "dry-run-mention" };
    },
    async completeMention() {},
    async createMeetup() {
      return {
        meetupId: "preview-meetup",
        alreadyExisted: false,
        url: `${SITE_BASE_URL}/?tab=meetups`
      };
    },
    async createTableDrop() {
      return {
        dropId: "preview-drop",
        updated: false,
        url: `${SITE_BASE_URL}/?tab=match`
      };
    },
    async createPlaceRequest() {
      return {
        requestId: "preview-request",
        alreadyRequested: false,
        requestCount: 1,
        status: "pending"
      };
    },
    async createAppFeedback(args) {
      return {
        feedbackKey: args.feedbackKey,
        status: "queued",
        alreadyRecorded: false
      };
    },
    async attachAppFeedbackPr() {}
  };
}

export function createInMemoryPersistenceAdapter(opts?: {
  nowFn?: () => number;
}): BotPersistenceAdapter & {
  mentions: Map<string, Record<string, unknown>>;
  meetups: Array<CreateMeetupFromXArgs & { id: string; createdAt: number }>;
  tableDrops: Array<CreateTableDropFromXArgs & { id: string; createdAt: number }>;
  placeRequests: Array<
    CreatePlaceRequestFromXArgs & {
      id: string;
      normalizedName: string;
      requestCount: number;
      status: string;
      createdAt: number;
    }
  >;
  appFeedback: Array<
    CreateAppFeedbackFromXArgs & {
      status: string;
      prNumber?: number;
      prUrl?: string;
      branchName?: string;
      createdAt: number;
    }
  >;
} {
  const nowFn = opts?.nowFn ?? (() => Date.now());
  const mentions = new Map<string, Record<string, unknown>>();
  const meetups: Array<CreateMeetupFromXArgs & { id: string; createdAt: number }> = [];
  const tableDrops: Array<CreateTableDropFromXArgs & { id: string; createdAt: number }> = [];
  const placeRequests: Array<
    CreatePlaceRequestFromXArgs & {
      id: string;
      normalizedName: string;
      requestCount: number;
      status: string;
      createdAt: number;
    }
  > = [];
  const appFeedback: Array<
    CreateAppFeedbackFromXArgs & {
      status: string;
      prNumber?: number;
      prUrl?: string;
      branchName?: string;
      createdAt: number;
    }
  > = [];
  let seq = 1;

  return {
    mentions,
    meetups,
    tableDrops,
    placeRequests,
    appFeedback,
    async claimMention(args) {
      if (mentions.has(args.tweetId)) {
        return { claimed: false, reason: "duplicate" };
      }
      const now = nowFn();
      const hourAgo = now - 3_600_000;
      const dayAgo = now - 86_400_000;
      const acceptedDay = Array.from(mentions.values()).filter(
        (m) => m.status !== "rate_limited" && Number(m.createdAt) > dayAgo
      );
      const authorDay = acceptedDay.filter((m) => m.authorId === args.authorId);
      const authorHour = authorDay.filter((m) => Number(m.createdAt) > hourAgo);
      const authorWritesHour = authorHour.filter((m) => m.isWriteAction === true);
      const authorWritesDay = authorDay.filter((m) => m.isWriteAction === true);
      const globalWritesHour = acceptedDay.filter(
        (m) => m.isWriteAction === true && Number(m.createdAt) > hourAgo
      );
      const globalWritesDay = acceptedDay.filter((m) => m.isWriteAction === true);

      let limitRetrySec: number | null = null;
      if (authorDay.length >= X_BOT_AUTHOR_MENTIONS_PER_DAY) {
        limitRetrySec = 3600;
      } else if (authorHour.length >= X_BOT_AUTHOR_MENTIONS_PER_HOUR) {
        limitRetrySec = 300;
      } else if (acceptedDay.length >= X_BOT_GLOBAL_MENTIONS_PER_DAY) {
        limitRetrySec = 1800;
      } else if (args.isWriteAction) {
        if (authorWritesDay.length >= X_BOT_AUTHOR_WRITES_PER_DAY) {
          limitRetrySec = 3600;
        } else if (authorWritesHour.length >= X_BOT_AUTHOR_WRITES_PER_HOUR) {
          limitRetrySec = 900;
        } else if (globalWritesHour.length >= X_BOT_GLOBAL_WRITES_PER_HOUR) {
          limitRetrySec = 600;
        } else if (globalWritesDay.length >= X_BOT_GLOBAL_WRITES_PER_DAY) {
          limitRetrySec = 1800;
        }
      }

      if (limitRetrySec !== null) {
        mentions.set(args.tweetId, {
          ...args,
          isWriteAction: false,
          status: "rate_limited",
          createdAt: now
        });
        return {
          claimed: false,
          reason: "rate_limited",
          retryAfterSec: limitRetrySec
        };
      }
      const id = `m_${seq++}`;
      mentions.set(args.tweetId, {
        ...args,
        id,
        status: "processing",
        createdAt: now
      });
      return { claimed: true, mentionRecordId: id };
    },
    async completeMention(args) {
      for (const [, row] of mentions) {
        if (row.id === args.mentionRecordId) {
          Object.assign(row, {
            status: args.status,
            replyTweetId: args.replyTweetId,
            replyText: args.replyText,
            createdEntityType: args.createdEntityType,
            createdEntityId: args.createdEntityId,
            errorMessage: args.errorMessage
          });
          break;
        }
      }
    },
    async createMeetup(args) {
      const existing = meetups.find((m) => m.sourceTweetId === args.sourceTweetId);
      if (existing) {
        return {
          meetupId: existing.id,
          alreadyExisted: true,
          url: `${SITE_BASE_URL}/?tab=meetups&table=${encodeURIComponent(existing.id)}`
        };
      }
      const id = `meetup_${seq++}`;
      meetups.push({ ...args, id, createdAt: nowFn() });
      return {
        meetupId: id,
        alreadyExisted: false,
        url: `${SITE_BASE_URL}/?tab=meetups&table=${encodeURIComponent(id)}`
      };
    },
    async createTableDrop(args) {
      const existing = tableDrops.find(
        (d) =>
          d.xAuthorId === args.xAuthorId && d.timeWindow === args.timeWindow
      );
      if (existing) {
        Object.assign(existing, args);
        return {
          dropId: existing.id,
          updated: true,
          url: `${SITE_BASE_URL}/?tab=match`
        };
      }
      const id = `drop_${seq++}`;
      tableDrops.push({ ...args, id, createdAt: nowFn() });
      return {
        dropId: id,
        updated: false,
        url: `${SITE_BASE_URL}/?tab=match`
      };
    },
    async createPlaceRequest(args) {
      const normalizedName = args.name
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, " ")
        .trim();
      const existing = placeRequests.find(
        (r) =>
          r.city === args.city &&
          r.normalizedName === normalizedName &&
          (r.status === "pending" || r.status === "approved")
      );
      if (existing) {
        existing.requestCount += 1;
        return {
          requestId: existing.id,
          alreadyRequested: true,
          requestCount: existing.requestCount,
          status: existing.status
        };
      }
      const id = `req_${seq++}`;
      placeRequests.push({
        ...args,
        id,
        normalizedName,
        requestCount: 1,
        status: "pending",
        createdAt: nowFn()
      });
      return {
        requestId: id,
        alreadyRequested: false,
        requestCount: 1,
        status: "pending"
      };
    },
    async createAppFeedback(args) {
      const existing = appFeedback.find(
        (f) => f.sourceTweetId === args.sourceTweetId
      );
      if (existing) {
        return {
          feedbackKey: existing.feedbackKey,
          status: existing.status,
          alreadyRecorded: true,
          ...(existing.prNumber ? { prNumber: existing.prNumber } : {}),
          ...(existing.prUrl ? { prUrl: existing.prUrl } : {})
        };
      }
      appFeedback.push({
        ...args,
        status: "queued",
        createdAt: nowFn()
      });
      return {
        feedbackKey: args.feedbackKey,
        status: "queued",
        alreadyRecorded: false
      };
    },
    async attachAppFeedbackPr(args) {
      const row = appFeedback.find((f) => f.feedbackKey === args.feedbackKey);
      if (row) {
        row.status = "pr_opened";
        row.prNumber = args.prNumber;
        row.prUrl = args.prUrl;
        row.branchName = args.branchName;
      }
    }
  };
}

function getLocalClockParts(city: CitySlug, date: Date): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  weekdayShort: string;
} {
  const timeZone =
    city === "melbourne" ? "Australia/Melbourne" : "Australia/Sydney";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    weekday: "short",
    hourCycle: "h23"
  }).formatToParts(date);
  return {
    year: Number(parts.find((p) => p.type === "year")?.value ?? 2026),
    month: Number(parts.find((p) => p.type === "month")?.value ?? 12),
    day: Number(parts.find((p) => p.type === "day")?.value ?? 7),
    hour: Number(parts.find((p) => p.type === "hour")?.value ?? 19) % 24,
    minute: Number(parts.find((p) => p.type === "minute")?.value ?? 0),
    weekdayShort: parts.find((p) => p.type === "weekday")?.value ?? "Mon"
  };
}

const WEEKDAY_INDEX: Record<string, number> = {
  sun: 0,
  mon: 1,
  tue: 2,
  wed: 3,
  thu: 4,
  fri: 5,
  sat: 6
};

function formatTime12(hour24: number, minute: number): string {
  const ampm = hour24 >= 12 ? "PM" : "AM";
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${h12}:${String(minute).padStart(2, "0")} ${ampm} AEDT`;
}

export function resolveGroupSchedule(
  timeText: string | undefined,
  city: CitySlug,
  now: Date
): { startsAtIso: string; dateGroup: string; timeLabel: string } {
  const localNow = getLocalClockParts(city, now);
  const pad = (n: number) => String(n).padStart(2, "0");

  let targetYear = localNow.year;
  let targetMonth = localNow.month;
  let targetDay = localNow.day;
  let hour24 = localNow.hour >= 19 ? Math.min(22, localNow.hour + 1) : 19;
  let minute = 0;

  const clean = (timeText ?? "").trim();
  const isoMatch = clean.match(
    /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{1,2}):(\d{2}))?/
  );
  if (isoMatch) {
    targetYear = Number(isoMatch[1]);
    targetMonth = Number(isoMatch[2]);
    targetDay = Number(isoMatch[3]);
    if (isoMatch[4] !== undefined) {
      hour24 = Math.min(23, Math.max(0, Number(isoMatch[4])));
      minute = Math.min(59, Math.max(0, Number(isoMatch[5] ?? 0)));
    }
  } else {
    const low = clean.toLowerCase();
    let dayDelta = 0;
    if (/\btomorrow\b/.test(low)) {
      dayDelta = 1;
    } else {
      const wdMatch = low.match(
        /\b(sun|mon|tue|wed|thu|fri|sat)(?:day|sday|nesday|rsday|urday)?\b/
      );
      if (wdMatch) {
        const wanted = WEEKDAY_INDEX[wdMatch[1]];
        const currentWd =
          WEEKDAY_INDEX[localNow.weekdayShort.slice(0, 3).toLowerCase()] ?? 1;
        if (wanted !== undefined) {
          dayDelta = (wanted - currentWd + 7) % 7;
        }
      }
    }

    const baseUtc = new Date(
      Date.UTC(localNow.year, localNow.month - 1, localNow.day + dayDelta)
    );
    targetYear = baseUtc.getUTCFullYear();
    targetMonth = baseUtc.getUTCMonth() + 1;
    targetDay = baseUtc.getUTCDate();

    const timeMatch = low.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/);
    if (timeMatch) {
      let h = Number(timeMatch[1]);
      const m = Number(timeMatch[2] ?? 0);
      const mer = timeMatch[3];
      if (mer === "pm" && h < 12) h += 12;
      else if (mer === "am" && h === 12) h = 0;
      else if (!mer && h >= 1 && h <= 11 && !/\b(morning|breakfast|coffee)\b/.test(low)) {
        // Assume evening for dining times without am/pm when <= 11
        if (h < 10) h += 12;
      }
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        hour24 = h;
        minute = m;
      }
    }
  }

  const localIsoWithTz = `${targetYear}-${pad(targetMonth)}-${pad(targetDay)}T${pad(hour24)}:${pad(minute)}:00+11:00`;
  const ms = Date.parse(localIsoWithTz);
  const resolvedMs = Number.isFinite(ms) ? ms : now.getTime() + 3_600_000;
  const startsAtIso = new Date(resolvedMs).toISOString();

  const dateGroup = new Intl.DateTimeFormat("en-US", {
    timeZone: city === "melbourne" ? "Australia/Melbourne" : "Australia/Sydney",
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric"
  }).format(new Date(resolvedMs));

  return {
    startsAtIso,
    dateGroup,
    timeLabel: formatTime12(hour24, minute)
  };
}

function matchWindowByMeal(wLow: string, meal: string): boolean {
  if (meal === "coffee") {
    return (
      wLow.includes("coffee") ||
      wLow.includes("brunch") ||
      wLow.includes("espresso")
    );
  }
  return wLow.includes(meal);
}

export function resolveDropWindow(
  windowText: string | undefined,
  city: CitySlug,
  now: Date,
  opts?: { firstTableOptIn?: boolean }
): string {
  const windows = CITY_CONFIGS[city].dropWindows;
  const clean = (windowText ?? "").trim();
  const low = clean.toLowerCase();

  if (/\b(first table|50%)\b/.test(low)) {
    const ftWin = windows.find((w) => w.toLowerCase().includes("first table"));
    if (ftWin) return ftWin;
  }

  const todayWd = getLocalClockParts(city, now)
    .weekdayShort.slice(0, 3)
    .toLowerCase();

  if (clean) {
    const wdMatch = low.match(
      /\b(mon|tue|wed|thu|fri|sat|sun)(?:day|sday|nesday|rsday|urday)?\b/
    );
    const tomorrowWd = getLocalClockParts(
      city,
      new Date(now.getTime() + 86_400_000)
    )
      .weekdayShort.slice(0, 3)
      .toLowerCase();
    const targetWd = wdMatch
      ? wdMatch[1]
      : /\btomorrow\b/.test(low)
        ? tomorrowWd
        : /\b(tonight|today)\b/.test(low)
          ? todayWd
          : undefined;

    const mealMatch = low.match(/\b(coffee|brunch|lunch|dinner)\b/);
    let inferredMeal = mealMatch?.[1];
    if (!inferredMeal) {
      const clockMatch = low.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/);
      if (clockMatch) {
        let hour = Number(clockMatch[1]);
        const mer = clockMatch[3];
        if (mer === "pm" && hour < 12) hour += 12;
        else if (mer === "am" && hour === 12) hour = 0;
        if (hour >= 17) inferredMeal = "dinner";
        else if (hour >= 11 && hour < 15) inferredMeal = "lunch";
        else if (hour < 11) inferredMeal = "coffee";
      } else if (/\btonight\b/.test(low)) {
        inferredMeal = "dinner";
      }
    }

    if (targetWd && inferredMeal) {
      const exact = windows.find((w) => {
        const wLow = w.toLowerCase();
        return wLow.startsWith(targetWd) && matchWindowByMeal(wLow, inferredMeal);
      });
      if (exact) return exact;
    }

    if (targetWd) {
      const byDay =
        windows.find(
          (w) =>
            w.toLowerCase().startsWith(targetWd) &&
            w.toLowerCase().includes("dinner")
        ) ?? windows.find((w) => w.toLowerCase().startsWith(targetWd));
      if (byDay) return byDay;
    }

    if (inferredMeal) {
      const byMealToday = windows.find((w) => {
        const wLow = w.toLowerCase();
        return wLow.startsWith(todayWd) && matchWindowByMeal(wLow, inferredMeal);
      });
      if (byMealToday) return byMealToday;
      const byMealAny = windows.find((w) =>
        matchWindowByMeal(w.toLowerCase(), inferredMeal)
      );
      if (byMealAny) return byMealAny;
    }
  } else if (opts?.firstTableOptIn) {
    const ftWin = windows.find((w) => w.toLowerCase().includes("first table"));
    if (ftWin) return ftWin;
  }

  // Default to today's evening/active drop or first configured drop window
  return (
    windows.find(
      (w) =>
        w.toLowerCase().startsWith(todayWd) &&
        w.toLowerCase().includes("dinner")
    ) ??
    windows.find((w) => w.toLowerCase().startsWith(todayWd)) ??
    windows[0]
  );
}

function formatCompactPickLine(
  v: CompactVenue | PickedVenueItem,
  idx: number
): string {
  const name = stripUnsafeMentions(v.name);
  const openTag = v.openNow ? "Open" : "Closed";
  const dealTag = v.deal?.badge ? ` · ${stripUnsafeMentions(v.deal.badge)}` : "";
  const ratingTag = v.googleRating ? ` · ${v.googleRating}★` : "";
  return `${idx + 1}. ${name} (${v.neighborhood}, ${v.walkMin}m, ${v.benchGrade} ${v.benchScore}${ratingTag}, ${openTag}${dealTag}) ${v.url}`;
}

function formatShortPickLine(
  v: CompactVenue | PickedVenueItem,
  idx: number
): string {
  const name = stripUnsafeMentions(v.name);
  const dealTag = v.deal?.badge ? ` · ${stripUnsafeMentions(v.deal.badge)}` : "";
  return `${idx + 1}. ${name} (${v.walkMin}m, ${v.benchGrade}${dealTag}) ${v.url}`;
}

function formatVenueListReply(
  header: string,
  items: Array<CompactVenue | PickedVenueItem>,
  footerUrl?: string
): string {
  if (items.length === 0) {
    return fitReplyToTweetLimit([header, footerUrl ?? SITE_BASE_URL]);
  }
  for (let count = Math.min(3, items.length); count >= 1; count -= 1) {
    const slice = items.slice(0, count);
    const fullAttempt = [
      header,
      ...slice.map((v, i) => formatCompactPickLine(v, i)),
      ...(footerUrl ? [footerUrl] : [])
    ];
    const fullText = fullAttempt.join("\n");
    if (
      fitReplyToTweetLimit(fullAttempt, 278) === fullText
    ) {
      return fullText;
    }

    const shortAttempt = [
      header,
      ...slice.map((v, i) => formatShortPickLine(v, i)),
      ...(footerUrl ? [footerUrl] : [])
    ];
    const shortText = shortAttempt.join("\n");
    if (fitReplyToTweetLimit(shortAttempt, 278) === shortText) {
      return shortText;
    }
  }

  return fitReplyToTweetLimit([
    header,
    formatShortPickLine(items[0], 0),
    ...(footerUrl ? [footerUrl] : [])
  ]);
}

function formatCityPickLine(
  tag: "SYD" | "MEL",
  v: CompactVenue | PickedVenueItem,
  includeArea: boolean
): string {
  const name = stripUnsafeMentions(v.name);
  const area = includeArea ? `${stripUnsafeMentions(v.neighborhood)}, ` : "";
  return `${tag}: ${name} (${area}${v.benchGrade}) ${v.url}`;
}

function formatDualCityVenueListReply(
  header: string,
  sydneyItems: Array<CompactVenue | PickedVenueItem>,
  melbourneItems: Array<CompactVenue | PickedVenueItem>
): string {
  if (sydneyItems.length === 0 && melbourneItems.length === 0) {
    return fitReplyToTweetLimit([
      header,
      SITE_BASE_URL,
      `${SITE_BASE_URL}/melbourne`
    ]);
  }
  for (const perCity of [2, 1] as const) {
    for (const includeArea of [true, false] as const) {
      const sydSlice = sydneyItems.slice(0, perCity);
      const melSlice = melbourneItems.slice(0, perCity);
      const lines = [
        header,
        ...sydSlice.map((v) => formatCityPickLine("SYD", v, includeArea)),
        ...melSlice.map((v) => formatCityPickLine("MEL", v, includeArea))
      ];
      const candidate = lines.join("\n");
      if (measureWeightedTweetLength(candidate) <= 278) {
        return candidate;
      }
    }
  }
  const fallback = [
    header,
    ...(sydneyItems[0] ? [formatCityPickLine("SYD", sydneyItems[0], false)] : []),
    ...(melbourneItems[0]
      ? [formatCityPickLine("MEL", melbourneItems[0], false)]
      : [])
  ];
  return fitReplyToTweetLimit(fallback, 278);
}

function unsupportedLocationReply(loc: ResolvedMentionLocation): string {
  const label = stripUnsafeMentions(loc.detectedLabel || "that area");
  const lines = [
    `wheresgood currently covers Sydney & Melbourne — ${label} isn't live yet.`,
    `Explore Sydney & Melbourne: ${SITE_BASE_URL}`
  ];
  if (loc.expansionCitySlug) {
    lines[0] = `wheresgood currently covers Sydney & Melbourne — ${label} isn't live yet (vote for ${loc.expansionCitySlug} expansion on the site!).`;
  }
  return fitReplyToTweetLimit(lines);
}

function parseBoolString(raw?: string): boolean | undefined {
  if (raw === undefined) return undefined;
  const low = raw.trim().toLowerCase();
  if (low === "true" || low === "1" || low === "yes") return true;
  if (low === "false" || low === "0" || low === "no") return false;
  return undefined;
}

function buildQueryInputFromFlags(
  flags: Record<string, string>,
  queryText: string | undefined,
  loc: ResolvedMentionLocation
): Record<string, unknown> {
  const input: Record<string, unknown> = {
    city: loc.city
  };
  if (queryText) input.q = queryText;
  if (flags.cuisine) input.cuisine = flags.cuisine;
  if (flags.area) input.area = flags.area;
  if (flags.dietary) {
    input.dietary = flags.dietary
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (flags.price) {
    input.price = flags.price
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
  }
  if (flags.maxPrice) input.maxPrice = flags.maxPrice;
  if (flags.creator) input.creator = flags.creator;
  if (flags.tier) input.tier = flags.tier;
  if (flags.grade) input.grade = flags.grade;
  if (flags.mood) input.mood = flags.mood;
  if (flags.sort) input.sort = flags.sort;

  for (const bKey of [
    "openNow",
    "deals",
    "hot",
    "bookable",
    "inAppBookable",
    "includeClosed",
    "includeNonDining"
  ] as const) {
    const parsed = parseBoolString(flags[bKey]);
    if (parsed !== undefined) input[bKey] = parsed;
  }

  for (const nKey of [
    "minScore",
    "minRating",
    "minCitations",
    "maxDistanceKm",
    "maxWalkMin",
    "limit",
    "offset",
    "groupSize",
    "count"
  ] as const) {
    if (flags[nKey] !== undefined && flags[nKey] !== "") {
      const n = Number(flags[nKey]);
      if (Number.isFinite(n)) input[nKey] = n;
    }
  }

  if (flags.lat && flags.lng) {
    input.lat = Number(flags.lat);
    input.lng = Number(flags.lng);
  } else if (flags.near) {
    input.near = flags.near;
  } else if (typeof loc.lat === "number" && typeof loc.lng === "number") {
    input.lat = loc.lat;
    input.lng = loc.lng;
  } else if (loc.near) {
    input.near = loc.near;
  }

  return input;
}

export async function processXMention(
  mention: XMentionInput,
  deps: {
    snapshot: LiveAtlasSnapshot;
    persistence?: BotPersistenceAdapter;
    now?: Date;
    dryRun?: boolean;
    botHandle?: string;
    botUserId?: string;
    fetchImpl?: typeof fetch;
    fetchGooglePlaceText?: GooglePlaceTextFetcher;
    bypassBookingCache?: boolean;
    createFeedbackPr?: (
      input: FeedbackArtifactInput
    ) => Promise<CreateFeedbackPrResult>;
    notifyFeedbackWebhook?: (
      payload: FeedbackWebhookPayload
    ) => Promise<boolean>;
  }
): Promise<MentionProcessResult> {
  const now = deps.now ?? new Date();
  const botHandle = (deps.botHandle ?? "wheresgoodfood")
    .trim()
    .replace(/^@+/, "");
  const cleanAuthorHandle = mention.authorHandle.startsWith("@")
    ? mention.authorHandle
    : `@${mention.authorHandle}`;

  // Never reply to self or retweets
  if (
    mention.isRetweet ||
    (deps.botUserId && mention.authorId === deps.botUserId) ||
    cleanAuthorHandle.slice(1).toLowerCase() === botHandle.toLowerCase()
  ) {
    return {
      tweetId: mention.id,
      intent: "help",
      shouldReply: false,
      ignoredReason: mention.isRetweet ? "retweet" : "self_mention",
      replyText: ""
    };
  }

  const parsed = parseTwitterMention(mention, {
    botHandle,
    botUserId: deps.botUserId
  });
  if (parsed.type === "ignore") {
    return {
      tweetId: mention.id,
      intent: "ignore",
      shouldReply: false,
      ignoredReason: parsed.reason,
      replyText: ""
    };
  }

  const dryRun = Boolean(deps.dryRun);
  const persistence =
    dryRun || !deps.persistence
      ? createDryRunPersistenceAdapter()
      : deps.persistence;

  // Claim mention idempotently before doing any writes
  let mentionRecordId: string | undefined;
  if (!dryRun && deps.persistence) {
    const claim = await persistence.claimMention({
      tweetId: mention.id,
      authorId: mention.authorId,
      authorHandle: cleanAuthorHandle,
      conversationId: mention.conversationId,
      text: mention.text,
      intent: parsed.type,
      isWriteAction: parsed.isWriteAction
    });
    if (!claim.claimed) {
      if (claim.reason === "rate_limited") {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          shouldReply: false,
          rateLimited: true,
          ignoredReason: "rate_limited",
          replyText: ""
        };
      }
      return {
        tweetId: mention.id,
        intent: parsed.type,
        shouldReply: false,
        ignoredReason: "duplicate",
        replyText: ""
      };
    }
    mentionRecordId = claim.mentionRecordId;
  }

  const allVenues = [
    ...deps.snapshot.venues,
    ...(deps.snapshot.melbourneVenues ?? [])
  ];

  // Resolve location context for intents that use flags or text location
  const flagBag =
    "flags" in parsed ? (parsed.flags as Record<string, string>) : {};
  const explicitCity = "city" in parsed ? (parsed.city as CitySlug | undefined) : undefined;
  const explicitLat =
    flagBag.lat !== undefined && Number.isFinite(Number(flagBag.lat))
      ? Number(flagBag.lat)
      : undefined;
  const explicitLng =
    flagBag.lng !== undefined && Number.isFinite(Number(flagBag.lng))
      ? Number(flagBag.lng)
      : undefined;

  const locationText =
    parsed.type === "recommend"
      ? parsed.rawCleanText
      : parsed.type === "create_drop"
        ? parsed.area ?? ""
        : parsed.type === "group_create"
          ? parsed.area ?? ""
          : parsed.type === "add_place"
            ? `${parsed.area ?? ""} ${parsed.city ?? ""}`.trim()
            : parsed.type === "app_feedback"
              ? `${parsed.city ?? ""} ${parsed.details}`.trim()
              : "";

  const loc = resolveMentionLocation({
    mention,
    explicitNear: flagBag.near,
    explicitArea:
      flagBag.area ??
      (parsed.type === "create_drop" ||
      parsed.type === "group_create" ||
      parsed.type === "add_place"
        ? parsed.area
        : undefined),
    explicitCity,
    explicitLat,
    explicitLng,
    text: locationText,
    sydneyVenues: deps.snapshot.venues,
    melbourneVenues: deps.snapshot.melbourneVenues ?? []
  });

  const cityVenues =
    loc.city === "melbourne"
      ? (deps.snapshot.melbourneVenues ?? [])
      : deps.snapshot.venues;

  try {
    if (parsed.type === "cli_error") {
      const replyText = fitReplyToTweetLimit([
        `CLI error: ${stripUnsafeMentions(parsed.error)}`,
        `Try: @${botHandle} open --near icc --cuisine ramen`,
        `${SITE_BASE_URL}/skill.md`
      ]);
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText,
        mentionRecordId
      };
    }

    if (parsed.type === "help") {
      const replyText = fitReplyToTweetLimit([
        `@${botHandle} commands:`,
        `• Recs: "ramen near Surry Hills" / "open --near icc"`,
        `• CLI: open, search, pick, venue, slots, lists, itinerary, meetups, drops`,
        `• Group: group create "Title" --venue bistecca --seats 6`,
        `• Drop: drop --area haymarket --cuisine ramen`,
        `• Add: add "Name" --area "Potts Point"`,
        `${SITE_BASE_URL}/skill.md`
      ]);
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText,
        mentionRecordId
      };
    }

    if (parsed.type === "meta") {
      const meta = getAtlasMeta(
        deps.snapshot.venues,
        deps.snapshot.meetups,
        deps.snapshot.lastSyncedLabel,
        deps.snapshot.liveOverlay,
        now,
        { publicListsCount: deps.snapshot.publicLists.length }
      );
      const melbCount = (deps.snapshot.melbourneVenues ?? []).filter(
        (v) => v.tier !== "hq" && v.tier !== "precinct"
      ).length;
      const replyText = fitReplyToTweetLimit([
        `wheresgood.food live (${meta.sydneyTime}):`,
        `Sydney: ${meta.counts.totalDiningVenues} spots (${meta.counts.openNowCount} open now, ${meta.counts.dealsCount} deals) · ${meta.counts.meetupsCount} meetups`,
        `Melbourne: ${melbCount} spots · ${meta.counts.publicListsCount ?? 0} public lists`,
        SITE_BASE_URL
      ]);
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText,
        mentionRecordId
      };
    }

    // Location check for venue recommendation / search commands
    if (
      !loc.supported &&
      (parsed.type === "recommend" ||
        parsed.type === "open" ||
        parsed.type === "search" ||
        parsed.type === "pick")
    ) {
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: unsupportedLocationReply(loc),
        mentionRecordId
      };
    }

    if (parsed.type === "open" || parsed.type === "search") {
      const qInput = buildQueryInputFromFlags(
        parsed.flags,
        parsed.queryText,
        loc
      );
      const res = queryVenues(cityVenues, qInput, now);
      if (!res.ok) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `Query error: ${stripUnsafeMentions(res.error)}`,
            SITE_BASE_URL
          ]),
          mentionRecordId
        };
      }
      if (res.data.venues.length === 0) {
        const retryRes =
          qInput.openNow === true
            ? queryVenues(cityVenues, { ...qInput, openNow: false }, now)
            : null;
        if (retryRes && retryRes.ok && retryRes.data.venues.length > 0) {
          const header = `Closed right now near ${loc.origin.label} — top picks:`;
          return {
            tweetId: mention.id,
            intent: parsed.type,
            location: loc,
            shouldReply: true,
            replyText: formatVenueListReply(header, retryRes.data.venues),
            mentionRecordId
          };
        }
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `No spots matched near ${loc.origin.label}. Try dropping a filter or explore:`,
            loc.city === "melbourne"
              ? `${SITE_BASE_URL}/melbourne`
              : SITE_BASE_URL
          ]),
          mentionRecordId
        };
      }
      const prefix =
        parsed.type === "open" ? "Open now near" : "Top spots near";
      const header = `${prefix} ${loc.origin.label} (${res.data.meta.total} total):`;
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: formatVenueListReply(header, res.data.venues),
        mentionRecordId
      };
    }

    if (parsed.type === "pick") {
      const qInput = buildQueryInputFromFlags(
        parsed.flags,
        parsed.queryText,
        loc
      );
      const res = pickVenues(cityVenues, qInput, now);
      if (!res.ok) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `Pick error: ${stripUnsafeMentions(res.error)}`,
            SITE_BASE_URL
          ]),
          mentionRecordId
        };
      }
      if (res.data.picks.length === 0) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `No picks matched near ${loc.origin.label}. Try broader filters:`,
            loc.city === "melbourne"
              ? `${SITE_BASE_URL}/melbourne`
              : SITE_BASE_URL
          ]),
          mentionRecordId
        };
      }
      const groupNote = res.data.meta.groupSize
        ? ` (group ${res.data.meta.groupSize})`
        : "";
      const header = `Top picks near ${loc.origin.label}${groupNote}:`;
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: formatVenueListReply(header, res.data.picks),
        mentionRecordId
      };
    }

    if (parsed.type === "recommend") {
      const runCityPick = (
        venues: Venue[],
        citySlug: CitySlug,
        count: number,
        customOrigin: boolean,
        originCoords?: { lat?: number; lng?: number; near?: string }
      ): { picks: PickedVenueItem[]; usedClosedFallback: boolean } => {
        const pickInput: Record<string, unknown> = {
          city: citySlug,
          count,
          ...(parsed.q ? { q: parsed.q } : {}),
          ...(parsed.cuisine ? { cuisine: parsed.cuisine } : {}),
          ...(parsed.mood ? { mood: parsed.mood } : {}),
          ...(parsed.dietary ? { dietary: parsed.dietary } : {}),
          ...(parsed.price ? { price: parsed.price } : {}),
          ...(parsed.maxPrice ? { maxPrice: parsed.maxPrice } : {}),
          ...(parsed.deals ? { deals: true } : {}),
          ...(parsed.bookable ? { bookable: true } : {}),
          ...(parsed.openNow ? { openNow: true } : {}),
          ...(parsed.groupSize ? { groupSize: parsed.groupSize } : {}),
          ...(parsed.maxWalkMin ? { maxWalkMin: parsed.maxWalkMin } : {}),
          ...(customOrigin ? { sort: "distance" } : {}),
          ...(typeof originCoords?.lat === "number" &&
          typeof originCoords?.lng === "number"
            ? { lat: originCoords.lat, lng: originCoords.lng }
            : originCoords?.near
              ? { near: originCoords.near }
              : {})
        };
        // If user only tweeted `@wheresgoodfood` or `@wheresgoodfood where to eat near me`, default openNow + distance sort
        if (!parsed.cuisine && !parsed.mood && !parsed.deals && parsed.openNow === undefined) {
          pickInput.openNow = true;
        }
        let res = pickVenues(venues, pickInput, now);
        let usedClosedFallback = false;
        if (res.ok && res.data.picks.length === 0 && pickInput.openNow) {
          const retry = pickVenues(venues, { ...pickInput, openNow: false }, now);
          if (retry.ok && retry.data.picks.length > 0) {
            res = retry;
            usedClosedFallback = true;
          }
        }
        return {
          picks: res.ok ? res.data.picks : [],
          usedClosedFallback
        };
      };

      if (loc.cities && loc.cities.length > 1 && loc.multiCityOrigins) {
        const sydRes = runCityPick(
          deps.snapshot.venues,
          "sydney",
          2,
          loc.multiCityOrigins.sydney.customOrigin,
          {
            lat: loc.multiCityOrigins.sydney.origin.lat,
            lng: loc.multiCityOrigins.sydney.origin.lng,
            near: loc.multiCityOrigins.sydney.near
          }
        );
        const melRes = runCityPick(
          deps.snapshot.melbourneVenues ?? [],
          "melbourne",
          2,
          loc.multiCityOrigins.melbourne.customOrigin,
          {
            lat: loc.multiCityOrigins.melbourne.origin.lat,
            lng: loc.multiCityOrigins.melbourne.origin.lng,
            near: loc.multiCityOrigins.melbourne.near
          }
        );

        const sydCustom = loc.multiCityOrigins.sydney.customOrigin;
        const melCustom = loc.multiCityOrigins.melbourne.customOrigin;
        const header =
          sydCustom || melCustom
            ? `Picks (${stripUnsafeMentions(loc.multiCityOrigins.sydney.origin.label)} + ${stripUnsafeMentions(loc.multiCityOrigins.melbourne.origin.label)}):`
            : "Sydney + Melbourne picks:";

        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: formatDualCityVenueListReply(
            header,
            sydRes.picks,
            melRes.picks
          ),
          mentionRecordId
        };
      }

      const { picks, usedClosedFallback } = runCityPick(
        cityVenues,
        loc.city,
        3,
        loc.customOrigin,
        {
          lat: loc.lat,
          lng: loc.lng,
          near: loc.near
        }
      );

      if (picks.length === 0) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `No exact match near ${loc.origin.label}. Browse all spots:`,
            loc.city === "melbourne"
              ? `${SITE_BASE_URL}/melbourne`
              : SITE_BASE_URL
          ]),
          mentionRecordId
        };
      }

      const cityTag = loc.city === "melbourne" ? "Melbourne · " : "";
      const prefix = usedClosedFallback
        ? `Closed right now · top picks near ${loc.origin.label}`
        : loc.usedDefaultOrigin && loc.askedNearMe
          ? `Defaulting to ICC Sydney (add a suburb or geotag!)`
          : `${cityTag}Picks near ${loc.origin.label}`;
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: formatVenueListReply(`${prefix}:`, picks),
        mentionRecordId
      };
    }

    if (parsed.type === "venue") {
      const pool = parsed.city
        ? parsed.city === "melbourne"
          ? (deps.snapshot.melbourneVenues ?? [])
          : deps.snapshot.venues
        : allVenues;
      const detail = getVenueDetail(pool, parsed.target, now);
      if (!detail.found) {
        const sug = detail.suggestions
          .slice(0, 3)
          .map((s) => `${stripUnsafeMentions(s.name)} (${s.id})`)
          .join(", ");
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `Venue "${stripUnsafeMentions(parsed.target)}" not found.`,
            sug ? `Did you mean: ${sug}?` : `Browse: ${SITE_BASE_URL}`
          ]),
          mentionRecordId
        };
      }
      const v = detail.venue;
      const ratingStr = v.googleRating ? ` · ${v.googleRating}★` : "";
      const dealStr = v.deal?.badge
        ? ` · ${stripUnsafeMentions(v.deal.badge)}`
        : "";
      const cleanTip = v.tips ? stripUnsafeMentions(v.tips) : "";
      const tipStr = cleanTip
        ? `Tip: ${cleanTip.length > 90 ? `${cleanTip.slice(0, 87)}...` : cleanTip}`
        : "";
      const lines = [
        `${stripUnsafeMentions(v.name)} (${v.cuisine} · ${v.neighborhood})`,
        `Bench ${v.benchScore}/100 (${v.benchGrade})${ratingStr}${v.price ? ` · ${v.price}` : ""} · ${v.openLabel}${dealStr}`,
        v.url,
        ...(tipStr ? [tipStr] : []),
        v.bookingUrl ? `Book: ${v.bookingUrl}` : ""
      ].filter(Boolean);

      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: fitReplyToTweetLimit(lines),
        mentionRecordId
      };
    }

    if (parsed.type === "slots") {
      const targetCity: CitySlug =
        parsed.city ??
        (parsed.flags.city === "melbourne" ? "melbourne" : loc.city);
      const date = parsed.flags.date;
      const time = parsed.flags.time;
      const guests = parsed.flags.guests ? Number(parsed.flags.guests) : 2;
      const safeGuests =
        Number.isInteger(guests) && guests >= 1 && guests <= 12 ? guests : 2;

      if (parsed.venueTarget && parsed.flags.tonight !== "true") {
        const detail = getVenueDetail(allVenues, parsed.venueTarget, now);
        if (!detail.found) {
          const sug = detail.suggestions
            .slice(0, 3)
            .map((s) => `${stripUnsafeMentions(s.name)} (${s.id})`)
            .join(", ");
          return {
            tweetId: mention.id,
            intent: parsed.type,
            location: loc,
            shouldReply: true,
            replyText: fitReplyToTweetLimit([
              `Venue "${stripUnsafeMentions(parsed.venueTarget)}" not found for slots.`,
              sug ? `Try: ${sug}` : SITE_BASE_URL
            ]),
            mentionRecordId
          };
        }
        const matchedVenue = allVenues.find((v) => v.id === detail.venue.id);
        if (!matchedVenue) {
          return {
            tweetId: mention.id,
            intent: parsed.type,
            location: loc,
            shouldReply: true,
            replyText: fitReplyToTweetLimit([
              `Venue not found.`,
              SITE_BASE_URL
            ]),
            mentionRecordId
          };
        }
        const booking = await fetchVenueBookingSlots(matchedVenue, {
          date,
          time,
          guests: safeGuests,
          now,
          fetchImpl: deps.fetchImpl,
          bypassCache: deps.bypassBookingCache
        });
        const slotLabels = booking.slots
          .slice(0, 5)
          .map((s) => s.label)
          .join(", ");
        const replyText = fitReplyToTweetLimit([
          `${stripUnsafeMentions(matchedVenue.name)} · ${booking.date} (${safeGuests}p):`,
          slotLabels
            ? `Open slots: ${slotLabels}`
            : booking.liveSlotsSupported
              ? `No live SevenRooms openings near ${booking.time}.`
              : `Book directly via ${booking.bookingProvider || "venue"}:`,
          booking.bookingUrl ?? detail.venue.url
        ]);
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText,
          mentionRecordId
        };
      }

      const sweepVenues =
        targetCity === "melbourne"
          ? (deps.snapshot.melbourneVenues ?? [])
          : deps.snapshot.venues;
      const batch = await fetchCityTonightAvailability(
        sweepVenues,
        targetCity,
        {
          date,
          time,
          guests: safeGuests,
          now,
          fetchImpl: deps.fetchImpl,
          bypassCache: deps.bypassBookingCache
        }
      );
      if (batch.venues.length === 0) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `No live SevenRooms tables found for ${batch.date} ${batch.time} (${safeGuests}p) in ${targetCity}.`,
            targetCity === "melbourne"
              ? `${SITE_BASE_URL}/melbourne`
              : SITE_BASE_URL
          ]),
          mentionRecordId
        };
      }
      const lines = [
        `${targetCity === "melbourne" ? "Melbourne" : "Sydney"} tables ${batch.date} (${safeGuests}p):`,
        ...batch.venues.slice(0, 3).map((v) => {
          const times = v.slots
            .slice(0, 3)
            .map((s) => s.label)
            .join(", ");
          return `• ${stripUnsafeMentions(v.name)}: ${times}`;
        }),
        batch.venues[0].url
      ];
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: fitReplyToTweetLimit(lines),
        mentionRecordId
      };
    }

    if (parsed.type === "lists") {
      const cityFilter =
        parsed.flags.city === "sydney" ||
        parsed.flags.city === "melbourne" ||
        parsed.flags.city === "all"
          ? parsed.flags.city
          : "all";
      const res = queryPublicLists(
        deps.snapshot.publicLists,
        {
          city: cityFilter,
          ...(parsed.queryText ? { q: parsed.queryText } : {}),
          ...(parsed.flags.sort === "most_exported" ||
          parsed.flags.sort === "newest" ||
          parsed.flags.sort === "upvotes"
            ? { sort: parsed.flags.sort }
            : {}),
          ...(parseBoolString(parsed.flags.collaborative) !== undefined
            ? { collaborative: parseBoolString(parsed.flags.collaborative) }
            : {}),
          limit: 3
        },
        now
      );
      if (!res.ok || res.data.lists.length === 0) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `No public lists matched. Browse all lists:`,
            `${SITE_BASE_URL}/?tab=lists`
          ]),
          mentionRecordId
        };
      }
      const lines = [
        `Public lists (${res.data.meta.total}):`,
        ...res.data.lists.map(
          (l) =>
            `• ${stripUnsafeMentions(l.title)} (${l.spotCount} spots, ▲${l.upvotes}) ${l.url}`
        )
      ];
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: fitReplyToTweetLimit(lines),
        mentionRecordId
      };
    }

    if (parsed.type === "list") {
      const detail = getPublicListDetail(
        deps.snapshot.publicLists,
        allVenues,
        parsed.target,
        now
      );
      if (!detail.found) {
        const sug = detail.suggestions
          .slice(0, 2)
          .map((s) => s.id)
          .join(", ");
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `Public list "${stripUnsafeMentions(parsed.target)}" not found.`,
            sug ? `Try: ${sug}` : `${SITE_BASE_URL}/?tab=lists`
          ]),
          mentionRecordId
        };
      }
      const l = detail.list;
      const topSpots = l.venues
        .slice(0, 4)
        .map((v) => stripUnsafeMentions(v.name))
        .join(", ");
      const replyText = fitReplyToTweetLimit([
        `${stripUnsafeMentions(l.title)} (${l.spotCount} spots · ▲${l.upvotes})`,
        topSpots ? `Includes: ${topSpots}` : "",
        l.url
      ].filter(Boolean));
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText,
        mentionRecordId
      };
    }

    if (parsed.type === "itinerary") {
      const plan = planItineraryForAgent(
        deps.snapshot.publicLists,
        allVenues,
        {
          ...(parsed.list ? { list: parsed.list } : {}),
          ...(parsed.venues ? { venues: parsed.venues } : {}),
          ...(parsed.city ? { city: parsed.city } : {}),
          ...(parsed.flags.days ? { days: Number(parsed.flags.days) } : {}),
          ...(parsed.flags.maxStops
            ? { maxStops: Number(parsed.flags.maxStops) }
            : {}),
          ...(parsed.flags.start ? { start: parsed.flags.start } : {})
        },
        now
      );
      if (!plan.ok) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `Itinerary error: ${stripUnsafeMentions(plan.error)}`,
            `Try: @${botHandle} itinerary --list seed-icc-walk --days 2`
          ]),
          mentionRecordId
        };
      }
      const lines = [
        `${stripUnsafeMentions(plan.data.meta.title)} (${plan.data.meta.daysCount}d · ${plan.data.meta.totalSpots} spots):`,
        ...plan.data.days.slice(0, 3).map((d) => {
          const stops = d.stops
            .slice(0, 3)
            .map((s) => stripUnsafeMentions(s.place.name))
            .join(" -> ");
          return `D${d.dayNumber}: ${stops} (~${d.estimatedWalkKm.toFixed(1)}km)`;
        }),
        parsed.list
          ? `${SITE_BASE_URL}/?list=${encodeURIComponent(parsed.list)}`
          : plan.data.meta.city === "melbourne"
            ? `${SITE_BASE_URL}/melbourne`
            : SITE_BASE_URL
      ];
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: fitReplyToTweetLimit(lines),
        mentionRecordId
      };
    }

    if (parsed.type === "meetups") {
      const res = queryMeetups(
        deps.snapshot.meetups,
        {
          ...(parsed.queryText ? { q: parsed.queryText } : {}),
          ...(parsed.flags.date ? { date: parsed.flags.date } : {}),
          ...(parsed.flags.area ? { area: parsed.flags.area } : {}),
          ...(parseBoolString(parsed.flags.officialOnly) !== undefined
            ? { officialOnly: parseBoolString(parsed.flags.officialOnly) }
            : {}),
          ...(parseBoolString(parsed.flags.hasOpenSeats) !== undefined
            ? { hasOpenSeats: parseBoolString(parsed.flags.hasOpenSeats) }
            : {}),
          ...(parseBoolString(parsed.flags.includePast) !== undefined
            ? { includePast: parseBoolString(parsed.flags.includePast) }
            : {}),
          limit: 3
        },
        now
      );
      if (!res.ok || res.data.meetups.length === 0) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `No upcoming group tables matched. Host one via X: @${botHandle} group create "Ramen" --venue gumshara-ramen --seats 6`,
            `${SITE_BASE_URL}/?tab=meetups`
          ]),
          mentionRecordId
        };
      }
      const lines = [
        `Meetups (${res.data.meta.totalMatched}):`,
        ...res.data.meetups.map(
          (m) =>
            `• ${stripUnsafeMentions(m.title)} @ ${stripUnsafeMentions(m.venueName)} (${m.timeLabel}, ${m.seatsRemaining}/${m.seatsTotal} left)`
        ),
        `${SITE_BASE_URL}/?tab=meetups`
      ];
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: fitReplyToTweetLimit(lines),
        mentionRecordId
      };
    }

    if (parsed.type === "group_join") {
      const res = queryMeetups(
        deps.snapshot.meetups,
        {
          ...(parsed.target ? { q: parsed.target } : {}),
          hasOpenSeats: true,
          limit: 2
        },
        now
      );
      const top = res.ok ? res.data.meetups[0] : undefined;
      if (!top) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `No open seats matched that table. Browse or host a group table:`,
            `${SITE_BASE_URL}/?tab=meetups`
          ]),
          mentionRecordId
        };
      }
      const tableUrl = `${SITE_BASE_URL}/?tab=meetups&table=${encodeURIComponent(top.id)}`;
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: fitReplyToTweetLimit([
          `Open seats at ${stripUnsafeMentions(top.venueName)}: "${stripUnsafeMentions(top.title)}" (${top.dateGroup} ${top.timeLabel}, ${top.seatsRemaining}/${top.seatsTotal} left).`,
          `RSVP in 1 tap:`,
          tableUrl
        ]),
        mentionRecordId
      };
    }

    if (parsed.type === "group_create") {
      const venueQuery = parsed.venueQuery?.trim();
      let matchedVenue: Venue | undefined;
      if (venueQuery) {
        const detail = getVenueDetail(allVenues, venueQuery, now);
        if (detail.found) {
          matchedVenue = allVenues.find((v) => v.id === detail.venue.id);
        } else {
          const fuzzy = matchVenuesFromShare({
            venues: allVenues,
            text: venueQuery
          });
          if (fuzzy.matchedVenue) {
            matchedVenue = allVenues.find(
              (v) => v.id === fuzzy.matchedVenue!.id
            );
          }
        }
      }

      const venueName = stripUnsafeMentions(
        matchedVenue?.name ?? venueQuery ?? `Table near ${loc.origin.label}`
      ).slice(0, 120);
      const neighborhood = stripUnsafeMentions(
        matchedVenue?.neighborhood ?? parsed.area ?? loc.origin.label
      ).slice(0, 80);
      const targetCity: CitySlug = matchedVenue
        ? matchedVenue.city === "melbourne"
          ? "melbourne"
          : "sydney"
        : loc.city;

      const schedule = resolveGroupSchedule(parsed.timeText, targetCity, now);
      const seatsTotal =
        parsed.seats && parsed.seats >= 2 && parsed.seats <= 30
          ? parsed.seats
          : 6;
      const bookingMode = parsed.bookingMode ?? "standard";
      const safeTitle = stripUnsafeMentions(
        parsed.title || `Group Table at ${venueName}`
      ).slice(0, 100);
      const sourceTweetUrl = `https://x.com/${cleanAuthorHandle.slice(1)}/status/${mention.id}`;

      const payload: CreateMeetupFromXArgs = {
        xAuthorId: mention.authorId,
        xHandle: cleanAuthorHandle,
        sourceTweetId: mention.id,
        sourceTweetUrl,
        title: safeTitle,
        ...(matchedVenue ? { venueId: matchedVenue.id } : {}),
        venueName,
        neighborhood,
        startsAtIso: schedule.startsAtIso,
        dateGroup: schedule.dateGroup,
        timeLabel: schedule.timeLabel,
        seatsTotal,
        bookingMode,
        ...(parsed.note
          ? { description: stripUnsafeMentions(parsed.note).slice(0, 380) }
          : {})
      };

      const created = await persistence.createMeetup(payload);
      const modeTag =
        bookingMode === "host_first_table"
          ? " (First Table 50%)"
          : bookingMode === "host_eatclub"
            ? " (EatClub)"
            : "";

      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: fitReplyToTweetLimit([
          `Group table live${modeTag}: ${venueName} (${neighborhood}) · ${schedule.dateGroup} ${schedule.timeLabel} · ${seatsTotal} seats.`,
          `RSVP & table chat:`,
          created.url
        ]),
        mentionRecordId,
        createdEntityType: "meetup",
        createdEntityId: created.meetupId,
        previewAction: { kind: "meetup", payload }
      };
    }

    if (parsed.type === "drops") {
      const res = queryTableDrops(
        deps.snapshot.tableDrops,
        {
          city:
            parsed.flags.city === "melbourne" || parsed.flags.city === "sydney"
              ? parsed.flags.city
              : "all",
          ...(parsed.flags.area ? { area: parsed.flags.area } : {}),
          ...(parsed.flags.window ? { window: parsed.flags.window } : {}),
          limit: 3
        },
        now
      );
      if (!res.ok || res.data.drops.length === 0) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `No active Table Drops yet. Start one via X: @${botHandle} drop --area haymarket --cuisine ramen --group 4`,
            `${SITE_BASE_URL}/?tab=match`
          ]),
          mentionRecordId
        };
      }
      const lines = [
        `Active Table Drops (${res.data.meta.total}):`,
        ...res.data.drops.map(
          (d) =>
            `• ${stripUnsafeMentions(d.area)} · ${stripUnsafeMentions(d.timeWindow)} (${d.preferredCuisines.slice(0, 2).join("/")}, ${d.groupSize}p)`
        ),
        `${SITE_BASE_URL}/?tab=match`
      ];
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: fitReplyToTweetLimit(lines),
        mentionRecordId
      };
    }

    if (parsed.type === "create_drop") {
      const area = mapToCanonicalDropArea(
        loc.city,
        parsed.area ?? (loc.customOrigin ? loc.origin.label : undefined)
      );
      const preferredCuisines =
        parsed.cuisines.length > 0
          ? parsed.cuisines.slice(0, 6)
          : ["Japanese", "Malaysian & SE Asian"];
      const timeWindow = resolveDropWindow(parsed.windowText, loc.city, now, {
        firstTableOptIn: Boolean(parsed.firstTableOptIn)
      });
      const groupSize =
        parsed.groupSize && parsed.groupSize >= 2 && parsed.groupSize <= 12
          ? parsed.groupSize
          : 4;
      const budgetTier = parsed.budgetTier ?? "$$";
      const payload: CreateTableDropFromXArgs = {
        xAuthorId: mention.authorId,
        xHandle: cleanAuthorHandle,
        sourceTweetId: mention.id,
        area,
        lookingFor: stripUnsafeMentions(
          parsed.lookingFor || "Casual research chat (no pitch decks)"
        ).slice(0, 100),
        preferredCuisines,
        timeWindow,
        groupSize,
        budgetTier,
        dietary: stripUnsafeMentions(parsed.dietary || "None").slice(0, 80),
        firstTableOptIn: Boolean(parsed.firstTableOptIn),
        vibeNote: stripUnsafeMentions(
          parsed.vibeNote || "Dropped in via @wheresgoodfood on X."
        ).slice(0, 220),
        ...(parsed.researchTrack
          ? { researchTrack: stripUnsafeMentions(parsed.researchTrack) }
          : {})
      };

      const created = await persistence.createTableDrop(payload);
      const verb = created.updated ? "Updated Table Drop" : "Table Drop live";
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: fitReplyToTweetLimit([
          `${verb}: ${area} · ${timeWindow} (${preferredCuisines.slice(0, 2).join(", ")}, ${groupSize}p, ${budgetTier}).`,
          `View matches:`,
          created.url
        ]),
        mentionRecordId,
        createdEntityType: "table_drop",
        createdEntityId: created.dropId,
        previewAction: { kind: "table_drop", payload }
      };
    }

    if (parsed.type === "requests") {
      const res = queryPlaceRequests(
        deps.snapshot.placeRequests,
        {
          ...(parsed.city ? { city: parsed.city as "sydney" | "melbourne" | "all" } : {}),
          limit: 3
        },
        now
      );
      if (!res.ok || res.data.requests.length === 0) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `No pending place requests yet! Tag me to request a spot: @${botHandle} add "Place Name" --area "Suburb"`,
            `${SITE_BASE_URL}/api/v1/place-requests`
          ]),
          mentionRecordId
        };
      }
      const lines = [
        `Top place requests (${res.data.meta.total}):`,
        ...res.data.requests.map(
          (r) =>
            `• ${stripUnsafeMentions(r.name)} (${r.city}${r.neighborhood ? ` · ${stripUnsafeMentions(r.neighborhood)}` : ""}) — ${r.requestCount}x`
        ),
        `${SITE_BASE_URL}/api/v1/place-requests`
      ];
      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText: fitReplyToTweetLimit(lines),
        mentionRecordId
      };
    }

    if (parsed.type === "add_place") {
      const resolvedLink =
        parsed.referenceUrls.length > 0
          ? await resolveGooglePlaceFromUrls(
              parsed.referenceUrls,
              deps.fetchGooglePlaceText
                ? { fetchText: deps.fetchGooglePlaceText }
                : undefined
            )
          : null;

      let rawCandidateName: string | undefined;
      if (parsed.hasExplicitName && parsed.name) {
        rawCandidateName = parsed.name;
      } else if (resolvedLink?.name) {
        if (
          resolvedLink.sourceKind === "query_param" &&
          parsed.name &&
          resolvedLink.name.toLowerCase().includes(parsed.name.toLowerCase())
        ) {
          rawCandidateName = parsed.name;
        } else {
          rawCandidateName = resolvedLink.name;
        }
      } else {
        rawCandidateName = parsed.name;
      }

      const candidateName = rawCandidateName
        ? stripUnsafeMentions(rawCandidateName).slice(0, 90)
        : undefined;

      if (!candidateName || candidateName.length < 2) {
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `Include the spot name to request adding it to wheresgood.food:`,
            `@${botHandle} add "Pina" --area "Potts Point" --cuisine coffee`,
            SITE_BASE_URL
          ]),
          mentionRecordId
        };
      }

      // Check if spot already exists in Sydney or Melbourne catalog
      const exactExisting = getVenueDetail(allVenues, candidateName, now);
      if (exactExisting.found) {
        const v = exactExisting.venue;
        return {
          tweetId: mention.id,
          intent: parsed.type,
          location: loc,
          shouldReply: true,
          replyText: fitReplyToTweetLimit([
            `${stripUnsafeMentions(v.name)} is already on wheresgood.food! Bench ${v.benchScore}/100 (${v.benchGrade}) · ${v.neighborhood} · ${v.openLabel}.`,
            v.url
          ]),
          mentionRecordId
        };
      }

      const matchLat =
        resolvedLink?.lat ?? (typeof loc.lat === "number" ? loc.lat : undefined);
      const matchLng =
        resolvedLink?.lng ?? (typeof loc.lng === "number" ? loc.lng : undefined);

      const fuzzyText = `${candidateName} ${parsed.area ?? resolvedLink?.neighborhood ?? ""}`;
      const fuzzyUrl = resolvedLink?.resolvedUrl ?? parsed.referenceUrls[0];
      const fuzzyWithCoords =
        matchLat !== undefined && matchLng !== undefined
          ? matchVenuesFromShare({
              venues: allVenues,
              text: fuzzyText,
              url: fuzzyUrl,
              lat: matchLat,
              lng: matchLng
            })
          : null;
      const fuzzyTextOnly = matchVenuesFromShare({
        venues: allVenues,
        text: fuzzyText,
        url: fuzzyUrl
      });
      const matchedExistingId =
        fuzzyWithCoords?.matchedVenue &&
        fuzzyWithCoords.matchedVenue.score >= 135
          ? fuzzyWithCoords.matchedVenue.id
          : fuzzyTextOnly.matchedVenue &&
              fuzzyTextOnly.matchedVenue.score >= 85
            ? fuzzyTextOnly.matchedVenue.id
            : undefined;
      if (matchedExistingId) {
        const existingDetail = getVenueDetail(
          allVenues,
          matchedExistingId,
          now
        );
        if (existingDetail.found) {
          const v = existingDetail.venue;
          return {
            tweetId: mention.id,
            intent: parsed.type,
            location: loc,
            shouldReply: true,
            replyText: fitReplyToTweetLimit([
              `${stripUnsafeMentions(v.name)} is already on wheresgood.food! Bench ${v.benchScore}/100 (${v.benchGrade}) · ${v.neighborhood}.`,
              v.url
            ]),
            mentionRecordId
          };
        }
      }

      const reqCity =
        parsed.city &&
        ["sydney", "melbourne", "tokyo", "sf", "london", "nyc", "other"].includes(
          parsed.city
        )
          ? parsed.city
          : resolvedLink?.city
            ? resolvedLink.city
            : !loc.supported && loc.expansionCitySlug
              ? loc.expansionCitySlug
              : loc.city;

      const neighborhood = parsed.area
        ? stripUnsafeMentions(parsed.area).slice(0, 60)
        : resolvedLink?.neighborhood
          ? stripUnsafeMentions(resolvedLink.neighborhood).slice(0, 60)
          : loc.customOrigin
            ? loc.origin.label
            : undefined;
      const resolvedAddress = parsed.address ?? resolvedLink?.address;
      const payloadLat =
        resolvedLink?.lat ?? (typeof loc.lat === "number" ? loc.lat : undefined);
      const payloadLng =
        resolvedLink?.lng ?? (typeof loc.lng === "number" ? loc.lng : undefined);
      const sourceTweetUrl = `https://x.com/${cleanAuthorHandle.slice(1)}/status/${mention.id}`;

      const payload: CreatePlaceRequestFromXArgs = {
        city: reqCity,
        name: candidateName,
        ...(neighborhood ? { neighborhood } : {}),
        ...(parsed.cuisine
          ? { cuisine: stripUnsafeMentions(parsed.cuisine).slice(0, 50) }
          : {}),
        ...(resolvedAddress
          ? { address: stripUnsafeMentions(resolvedAddress).slice(0, 140) }
          : {}),
        ...(payloadLat !== undefined && payloadLng !== undefined
          ? { lat: payloadLat, lng: payloadLng }
          : {}),
        ...(parsed.price ? { price: parsed.price } : {}),
        ...(parsed.note
          ? { note: stripUnsafeMentions(parsed.note).slice(0, 240) }
          : {}),
        ...(parsed.referenceUrls.length > 0
          ? { referenceUrls: parsed.referenceUrls }
          : {}),
        sourceChannel: "x",
        sourceTweetId: mention.id,
        sourceTweetUrl,
        xAuthorId: mention.authorId,
        xHandle: cleanAuthorHandle
      };

      const created = await persistence.createPlaceRequest(payload);
      const locLabel = neighborhood ? `${reqCity} · ${neighborhood}` : reqCity;
      const shortRef = created.requestId.slice(-6);

      const replyText = created.alreadyRequested
        ? fitReplyToTweetLimit([
            `Added your vote (${created.requestCount}x) for ${candidateName} (${locLabel}) — already queued for review [ref ${shortRef}].`,
            `${SITE_BASE_URL}/api/v1/place-requests`
          ])
        : fitReplyToTweetLimit([
            `Queued ${candidateName} (${locLabel}) for Atlas review [ref ${shortRef}]. Thanks for tagging us!`,
            `${SITE_BASE_URL}/api/v1/place-requests`
          ]);

      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText,
        mentionRecordId,
        createdEntityType: "place_request",
        createdEntityId: created.requestId,
        previewAction: { kind: "place_request", payload }
      };
    }

    if (parsed.type === "app_feedback") {
      if (!persistence.createAppFeedback) {
        throw new Error("App feedback persistence is not configured.");
      }

      const safeTitleRaw = sanitizeForPublicPr(parsed.title, 120);
      const safeTitle =
        safeTitleRaw.length >= 4 ? safeTitleRaw : "App change request from X";
      const sourceTweetUrl = `https://x.com/${cleanAuthorHandle.slice(1)}/status/${mention.id}`;
      const refBlock =
        parsed.referenceUrls.length > 0
          ? `\n\nReference links:\n${parsed.referenceUrls.map((u) => `- ${u}`).join("\n")}`
          : "";
      const rawBody = sanitizeForPublicPr(parsed.details, 1600);
      const composedDetails = `${rawBody}${refBlock}\n\nSubmitted via X by ${stripUnsafeMentions(cleanAuthorHandle)}\nSource X post: ${sourceTweetUrl}`;
      const safeDetails = composedDetails.slice(0, 2000);
      const city: "sydney" | "melbourne" =
        parsed.city === "melbourne" || loc.city === "melbourne"
          ? "melbourne"
          : "sydney";
      const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
      const feedbackKey = dryRun
        ? `fb-${ymd}-preview1`
        : `fb-${ymd}-${randomBytes(4).toString("hex")}`;

      const payload: CreateAppFeedbackFromXArgs = {
        feedbackKey,
        category: parsed.category,
        title: safeTitle,
        details: safeDetails,
        city,
        xAuthorId: mention.authorId,
        xHandle: cleanAuthorHandle,
        sourceTweetId: mention.id,
        sourceTweetUrl
      };

      const created = await persistence.createAppFeedback(payload);
      let prNumber = created.prNumber;
      let prUrl = created.prUrl;

      if (!dryRun && !created.alreadyRecorded && deps.createFeedbackPr) {
        try {
          const artifactInput: FeedbackArtifactInput = {
            feedbackKey: created.feedbackKey,
            category: parsed.category as FeedbackCategory,
            title: safeTitle,
            details: safeDetails,
            city,
            activeTab: "x-mention",
            pagePath: "/x-mention",
            authorHandle: cleanAuthorHandle,
            submittedAtIso: now.toISOString()
          };
          const prResult = await deps.createFeedbackPr(artifactInput);
          prNumber = prResult.prNumber;
          prUrl = prResult.prUrl;
          if (persistence.attachAppFeedbackPr) {
            await persistence.attachAppFeedbackPr({
              feedbackKey: created.feedbackKey,
              prNumber: prResult.prNumber,
              prUrl: prResult.prUrl,
              branchName: prResult.branchName
            });
          }
        } catch {
          // Keep feedback queued in Convex so the scheduled T3 Auto-PR task picks it up
        }
      }

      if (!dryRun && !created.alreadyRecorded && deps.notifyFeedbackWebhook) {
        try {
          await deps.notifyFeedbackWebhook({
            feedbackKey: created.feedbackKey,
            category: parsed.category,
            title: safeTitle,
            city,
            ...(prNumber ? { prNumber } : {}),
            ...(prUrl ? { prUrl } : {}),
            mode: prUrl ? "pr_opened" : "queued",
            submittedAt: now.toISOString()
          });
        } catch {
          // Best-effort webhook alert
        }
      }

      const categoryLabel = FEEDBACK_CATEGORY_META[parsed.category].shortLabel;
      const shortTitle = stripUnsafeMentions(safeTitle).slice(0, 72);
      const replyText =
        prUrl && prNumber
          ? fitReplyToTweetLimit([
              `Opened PR #${prNumber} for team review (${categoryLabel}): "${shortTitle}"`,
              prUrl
            ])
          : fitReplyToTweetLimit([
              `Logged your ${categoryLabel} request for team review [ref ${created.feedbackKey}]: "${shortTitle}" — a PR will be opened shortly!`,
              SITE_BASE_URL
            ]);

      return {
        tweetId: mention.id,
        intent: parsed.type,
        location: loc,
        shouldReply: true,
        replyText,
        mentionRecordId,
        createdEntityType: "app_feedback",
        createdEntityId: created.feedbackKey,
        previewAction: { kind: "app_feedback", payload }
      };
    }

    return {
      tweetId: mention.id,
      intent: "help",
      location: loc,
      shouldReply: true,
      replyText: fitReplyToTweetLimit([
        `Tag @${botHandle} with a craving + suburb, or CLI command. Guide:`,
        `${SITE_BASE_URL}/skill.md`
      ]),
      mentionRecordId
    };
  } catch (err) {
    const errMsg =
      err instanceof Error ? err.message : "Unable to process request.";
    if (mentionRecordId && !dryRun && deps.persistence) {
      await deps.persistence.completeMention({
        mentionRecordId,
        status: "error",
        errorMessage: errMsg.slice(0, 240)
      });
    }
    const publicErr = /https?:\/\/|convex/i.test(errMsg)
      ? "Sorry, temporary service hiccup — please try again shortly."
      : `Sorry, hit an error: ${stripUnsafeMentions(errMsg)}`;
    return {
      tweetId: mention.id,
      intent: parsed.type,
      location: loc,
      shouldReply: true,
      replyText: fitReplyToTweetLimit([publicErr, SITE_BASE_URL]),
      mentionRecordId
    };
  }
}
