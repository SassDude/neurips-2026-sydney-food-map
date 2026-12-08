import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { EventEmitter } from "node:events";
import fs from "node:fs";
import https from "node:https";
import { createRequire } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { ConvexError } from "convex/values";

import { normalizeCitySlug, parseCitySlug } from "../src/lib/cities.ts";
import {
  isPrivateOrReservedIp,
  readStreamTextBounded,
  resolvePublicRedirectLocation,
  safeFetchPublicText,
  safeFetchPublicBuffer,
  SsrfBlockedError,
  validatePublicHttpTarget
} from "../src/lib/ssrf.ts";
import {
  detectAllowedImageMime,
  extractInstagramOgImage,
  extractTikTokEmbedAvatar,
  getCreatorAvatarUrl,
  isAllowedInstagramAvatarHost,
  isAllowedTikTokAvatarHost,
  isValidInstagramHandle,
  isValidTikTokHandle
} from "../src/lib/creator-avatars.ts";
import { IcsBudgetError, MAX_PARSED_EVENTS, parseIcsText } from "../src/lib/ics.ts";
import {
  checkRateLimit,
  checkRateLimitDistributed,
  getClientIp,
  resetRateLimitBucketsForTests
} from "../src/lib/rate-limit.ts";
import { extractSharePayload } from "../src/lib/share-intent.ts";
import {
  BLUESKY_MAX_POST_CHARS,
  buildBlueskyPostIntentUrl,
  buildMeetupInviteUrl,
  buildMeetupShortUrl,
  buildMeetupXPostDraft,
  buildXPostIntentUrl,
  estimateXPostLength,
  sanitizeXViaHandle,
  X_DEFAULT_VIA_HANDLE,
  X_MAX_POST_CHARS
} from "../src/lib/x-post-intent.ts";
import {
  buildShortlistShareUrl,
  MAX_SHARED_SHORTLIST_SPOTS,
  MAX_SHARED_SHORTLIST_TITLE,
  parseShortlistShareParams,
  sanitizeShortlistTitle
} from "../src/lib/shortlist-share.ts";
import { matchVenuesFromShare } from "../src/lib/venue-match.ts";
import {
  extractTikTokAuthorHandle,
  isAllowedGoogleMapsRedirectHost,
  isAllowedInstagramRedirectHost,
  isAllowedTikTokRedirectHost,
  isAllowedTikTokThumbnailUrl,
  isSafeEmbedUrl,
  isSafeHttpUrl,
  isSafeEditorialUrl,
  isSafeProviderUrl,
  isSafeReviewPhotoUrl,
  isSafeSnapshotImageUrl,
  isSafeXCitationUrl,
  normalizeConvexUrl,
  parseDiningPlatformUrl,
  parseSharedMapsUrl,
  parseSocialUrl,
  parseSupportedSocialPost,
  parseTikTokCollectionUrl,
  resolveTikTokSourceUrl,
  sanitizePhoneHref,
  sanitizeTikTokThumbnailUrl,
  toSafeXCitationUrl
} from "../src/lib/url-safety.ts";
import { computeBench, summarizeTriedEntries } from "../src/lib/bench.ts";
import {
  aggregateLiveWaitReports,
  buildSharedMealUrl,
  computeConversionSummary,
  detectNearbyVenue,
  filterAndSortVisitedEntries,
  findNearestVenues,
  formatWaitTierLabel,
  haversineMeters,
  parseSharedMealParams,
  resolveVisitConversion,
  sanitizeCompanionsClient,
  sanitizeDishesClient,
  SWITCH_DETOUR_WINDOW_MS
} from "../src/lib/visits.ts";
import {
  buildTasteProfile,
  findSimilarVenues,
  getSydneyMealWindow,
  recommendForGroup,
  recommendVenues
} from "../src/lib/taste.ts";
import {
  BOOKING_MEAL_DURATION_MS,
  CHECKIN_FOLLOWUP_MIN_MS,
  dismissPrompt,
  EMPTY_VISIT_PROMPT_STORE,
  enqueueTestPrompt,
  getDueReviewPrompts,
  GPS_DEPARTURE_METERS,
  GPS_DWELL_MIN_MS,
  INTENT_FOLLOWUP_MAX_MS,
  INTENT_FOLLOWUP_MIN_MS,
  parseBookingDateTimeLocalMs,
  reconcileVisitPrompts,
  snoozePrompt,
  SNOOZE_DURATION_MS
} from "../src/lib/visit-prompts.ts";
import {
  buildBroadsheetSydneyUrl,
  buildBroadsheetUrl,
  buildConcretePlaygroundUrl,
  buildDoorDashAuUrl,
  buildFoursquareUrl,
  buildGourmetTravellerUrl,
  buildOpenTableUrl,
  buildResyUrl,
  buildSevenRoomsBookingUrl,
  buildSitchuUrl,
  buildTripAdvisorAuUrl,
  buildUberEatsAuUrl,
  buildUberRideUrl,
  buildUrbanListUrl,
  buildYelpAuUrl,
  buildZomatoUrl,
  formatOpenTableDateTime,
  isLikelyVenueMatch,
  parseOsmOverpassElements
} from "../src/lib/integrations.ts";
import {
  resolveCatalogArea,
  resolveCatalogCreator,
  resolveCatalogCuisine
} from "../src/lib/catalog-filters.ts";
import * as externalLinks from "../src/lib/external-links.ts";
import {
  CITY_HUB_PLACE_QUERIES,
  ICC_SYDNEY_PLACE_QUERY,
  buildDirectDirectionsUrl,
  buildExactGoogleMapsUrl,
  buildGoogleMapsPlaceQuery,
  buildTikTokPlaceUrl,
  sanitizeTikTokPlaceUrl
} from "../src/lib/external-links.ts";
import {
  MAX_GOOGLE_SYNC_FILES,
  MAX_IMPORT_ITEMS,
  extractAtlasMentionsFromText,
  extractCoordsFromGoogleMapsUrl,
  fixMetaMojibake,
  matchPlaceToAtlas,
  parseCsvImport,
  parseCsvRows,
  parseGoogleMapsUrl,
  parseImportedFileContent,
  parseInstagramBatchText,
  parseInstagramHtmlImport,
  parseJsonImport,
  parseKmlImport,
  parseMultiFileGoogleImport,
  parseTikTokBatchText,
  parseTikTokImportUrl,
  parseYouTubeBatchText,
  parseYouTubeImportUrl,
  stripPersonalGoogleInfo,
  extractListVideoFromUrl
} from "../src/lib/list-import.ts";
import { SEED_PUBLIC_LISTS, getSeedPublicList } from "../src/lib/seed-lists.ts";
import {
  buildDiningKnowledgeGraph,
  computeGraphLayout,
  normalizePlaceType,
  queryKnowledgeGraph
} from "../src/lib/knowledge-graph.ts";
import {
  buildGoogleMapsLinksText,
  buildGoogleMapsRouteUrl,
  buildListCsv,
  buildListKml,
  escapeCdata,
  neutralizeCsvCell,
  resolveListExportPlaces,
  sanitizeExportFilename
} from "../src/lib/list-export.ts";
import {
  buildDayByDayItinerary,
  buildItineraryKml,
  buildItineraryMarkdown
} from "../src/lib/itinerary.ts";
import { isRelevantVenueVideoTitle } from "../src/lib/media-relevance.ts";
import {
  buildBookingIcsContent,
  isSafeBookingEmbedUrl,
  normalizeBookingDateTime,
  parseSevenRoomsTimeTo24h,
  resolveVenueBooking,
  selectNearestBookingSlots
} from "../src/lib/bookings.ts";
import {
  VIRAL_SHEET_PRESETS,
  buildCustomViralSheet,
  buildViralSheet,
  buildViralTweetCopy,
  parseViralPresetParam,
  sanitizeSheetQueryParams
} from "../src/lib/viral-sheets.ts";
import {
  applyOfferProgressUpdate,
  buildCanonicalVenueMedia,
  CLAIMABLE_VENUE_IDS,
  cleanInstagramHandle,
  computeMeetupDeltaForTransition,
  computeNextTableMatchState,
  computeSpotConsensusScore,
  constantTimeStringEqual,
  createOrUpdateIsolatedUser,
  deriveIdentityFromUserRecord,
  doesSubscriberMatchOffer,
  escapeHtmlBasic,
  formatOfferReachBucket,
  formatOfferRuleSummaryServer,
  generateNumericOtp,
  generateUnsubscribeTokenHex,
  haversineKmServer,
  isBackfillRowAccountedFor,
  isDropCompatibleWithSeed,
  isValidCommunityCoords,
  isValidResendApiKey,
  isValidSnapshotImageUrl,
  KNOWN_SEED_LIST_KEYS,
  KNOWN_STATIC_MEETUP_KEYS,
  mapGoogleOAuthProfile,
  MAX_COLLABORATORS_PER_LIST,
  MAX_REVIEW_PHOTO_BYTES,
  NEURIPS_RESEARCH_TRACKS,
  normalizeOtpCode,
  OFFER_RADIUS_MAX_KM,
  OFFER_RADIUS_MIN_KM,
  OFFER_SELF_LOG_COOLDOWN_MS,
  parseCityLocalDateTimeMs,
  projectTableMatchForViewer,
  quantizeCoarseCoord,
  resolveResendFromAddress,
  sanitizeClientExportKey,
  sanitizeCommunitySourceUrl,
  sanitizeListInviteCode,
  sanitizeListPlaceSourceUrl,
  sanitizeOwnerBookingUrl,
  sanitizePasswordFlowParams,
  sanitizeProfileSocials,
  sanitizeSpotVoteNote,
  sanitizeUnsubscribeToken,
  selectDueBookingReminderWindow,
  shouldIncrementCityVoteLiveDelta,
  STATIC_MEETUP_CAPACITIES,
  validateBookingGuests,
  validateCustomPlaces,
  validateCompanions,
  validateDishes,
  validateDistanceMeters,
  validateEmail,
  validateFeedbackBranchName,
  validateFeedbackKey,
  validateFeedbackPrUrl,
  validateListAttachedVideos,
  validateListCity,
  validateListExportFormat,
  validateOfferCouponCode,
  validateOfferCouponConfig,
  validateOfferNotifyMode,
  validateOfferRadiusKm,
  validateOfferStaffPin,
  validateOfferTargetMode,
  validateOptionalHttpsBookingUrl,
  validatePushSubscription,
  validateResearchTrack,
  validateReviewPhotoMetadata,
  validateReviewRating,
  validateReviewVenueId,
  validateSeatsTotal,
  validateSnapshotImageUrl,
  validateVenueMediaThumbnail,
  validateSpotKey,
  validateSpotVote,
  validateStartsAtIso,
  validateVenueIds,
  validateWaitTier,
  verifyCredentialsSafely,
  wrapUniformResetAuthorize
} from "../convex/validation.ts";
import {
  getCanonicalVenueGeo,
  MELBOURNE_CLAIMABLE_VENUE_IDS,
  VENUE_GEO_INDEX
} from "../convex/venueGeoIndex.ts";
import {
  applyOfferProgressLocal,
  findNearbyOffers,
  formatOfferRuleSummary,
  matchOfferSubscriberLocal,
  pickUnnotifiedNearbyOffer
} from "../src/lib/offers.ts";
import { formatAuthError } from "../src/lib/auth-errors.ts";
import {
  isAuthSignInAction,
  isAuthSignOutAction,
  resolveResilientAuthStorage,
  shouldUseHttpAuthSignIn
} from "../src/lib/convex-auth-transport.ts";
import { formatCommunityVenueError } from "../src/lib/convex-errors.ts";
import {
  clearStoredConvexAuthTokens,
  detachBrowserPushSubscription,
  getConvexAuthStorageKeys,
  hasStoredConvexAuthTokens,
  inspectStoredConvexAuthTokens,
  performConvexSignOut
} from "../src/lib/convex-signout.ts";
import {
  ACCOUNT_SCOPED_STORAGE_KEYS,
  evaluateStorageOwnership,
  planStorageOwnershipTransition,
  purgeAccountScopedStorage,
  writeAccountScopedStorage
} from "../src/lib/storage-ownership.ts";
import {
  buildFeedbackMarkdown,
  detectInAppBrowser,
  isValidFeedbackBranchName,
  isValidFeedbackKey,
  isValidFeedbackPrUrl,
  sanitizeForPublicPr
} from "../src/lib/feedback.ts";
import { signWebhookPayload } from "../src/lib/feedback-server.ts";
import {
  classifyExitOutcome,
  classifyReturnGapBucket,
  normalizeReferrerHost,
  readOrAdvanceVisitHistory
} from "../src/lib/telemetry.ts";
import { Email } from "../node_modules/@convex-dev/auth/dist/providers/Email.js";
import { Password } from "../node_modules/@convex-dev/auth/dist/providers/Password.js";
import {
  configDefaults,
  materializeProvider
} from "../node_modules/@convex-dev/auth/dist/server/provider_utils.js";

test("ssrf.ts blocks private, loopback, metadata, NAT64, and IPv4-mapped IPv6 addresses", async () => {
  const blockedIps = [
    "127.0.0.1",
    "10.1.2.3",
    "172.16.0.1",
    "192.168.1.10",
    "169.254.169.254",
    "100.64.0.1",
    "0.0.0.0",
    "224.0.0.1",
    "::1",
    "::",
    "fe80::1",
    "fc00::1",
    "fd12:3456::1",
    "::ffff:127.0.0.1",
    "::ffff:169.254.169.254",
    "::ffff:7f00:1",
    "::ffff:a9fe:a9fe",
    "64:ff9b::10.0.0.1",
    "2002:7f00:1::1",
    "not-an-ip"
  ];
  for (const ip of blockedIps) {
    assert.equal(isPrivateOrReservedIp(ip), true, `Expected ${ip} to be blocked`);
  }

  for (const ip of ["1.1.1.1", "8.8.8.8", "93.184.216.34", "2606:4700:4700::1111"]) {
    assert.equal(isPrivateOrReservedIp(ip), false, `Expected ${ip} to be public`);
  }

  await assert.rejects(
    () => validatePublicHttpTarget("file:///etc/passwd"),
    SsrfBlockedError
  );
  await assert.rejects(
    () => validatePublicHttpTarget("https://user:pass@example.com/cal.ics"),
    SsrfBlockedError
  );
  await assert.rejects(
    () => validatePublicHttpTarget("http://localhost:3000/cal.ics"),
    SsrfBlockedError
  );
  await assert.rejects(
    () => validatePublicHttpTarget("http://localhost./cal.ics"),
    SsrfBlockedError
  );
  await assert.rejects(
    () => validatePublicHttpTarget("http://metadata.google.internal./cal.ics"),
    SsrfBlockedError
  );
  await assert.rejects(
    () => validatePublicHttpTarget("http://169.254.169.254/latest/meta-data/"),
    SsrfBlockedError
  );
  await assert.rejects(
    () =>
      validatePublicHttpTarget("https://rebind.example/cal.ics", async () => [
        { address: "169.254.169.254", family: 4 }
      ]),
    SsrfBlockedError
  );

  const ok = await validatePublicHttpTarget("https://calendar.example/cal.ics", async () => [
    { address: "93.184.216.34", family: 4 }
  ]);
  assert.equal(ok.resolved.address, "93.184.216.34");

  await assert.rejects(
    () =>
      validatePublicHttpTarget(
        "https://slow-dns.example/cal.ics",
        () => new Promise(() => {}),
        40
      ),
    /timed out/i
  );
});

test("rate-limit.ts gates proxy headers by environment and enforces sliding-window LRU + KV fixed-window pipeline", async () => {
  resetRateLimitBucketsForTests();

  const vercelReq = new Request("https://wheresgood.food/api/parse-ics", {
    headers: {
      "x-forwarded-for": "1.2.3.4",
      "x-vercel-forwarded-for": "203.0.113.9, 10.0.0.1"
    }
  });
  assert.equal(getClientIp(vercelReq, { vercel: true, trustProxy: false }), "203.0.113.9");

  const proxyReq = new Request("https://wheresgood.food/api/parse-ics", {
    headers: {
      "cf-connecting-ip": "198.51.100.7",
      "x-forwarded-for": "1.2.3.4"
    }
  });
  assert.equal(getClientIp(proxyReq, { vercel: false, trustProxy: true }), "198.51.100.7");
  assert.equal(getClientIp(proxyReq, { vercel: false, trustProxy: false }), "anonymous");
  assert.equal(getClientIp(vercelReq, { vercel: false, trustProxy: false }), "anonymous");

  const key = `sliding-${Date.now()}`;
  assert.equal(checkRateLimit(key, 2, 1000, 100).allowed, true);
  assert.equal(checkRateLimit(key, 2, 1000, 900).allowed, true);
  // Window boundary at 1050 should still reject because t=900 and t=100 are within 1000ms
  assert.equal(checkRateLimit(key, 2, 1000, 1050).allowed, false);
  // After t=1100 (1000ms past t=100), one slot opens
  assert.equal(checkRateLimit(key, 2, 1000, 1101).allowed, true);

  // Verify LRU eviction refreshes recently accessed keys
  resetRateLimitBucketsForTests();
  const base = Date.now();
  const kA = `lru-a-${base}`;
  const kB = `lru-b-${base}`;
  const kC = `lru-c-${base}`;
  assert.equal(checkRateLimit(kA, 2, 1000, 10, 2).allowed, true);
  // Saturate kB (2/2) so eviction is distinguishable from retaining its hits
  assert.equal(checkRateLimit(kB, 2, 1000, 20, 2).allowed, true);
  assert.equal(checkRateLimit(kB, 2, 1000, 25, 2).allowed, true);
  // Touch kA again (2/2) so kB becomes least recently used
  assert.equal(checkRateLimit(kA, 2, 1000, 30, 2).allowed, true);
  // Adding kC with maxKeys=2 evicts kB while kA stays blocked
  assert.equal(checkRateLimit(kC, 2, 1000, 40, 2).allowed, true);
  assert.equal(checkRateLimit(kA, 2, 1000, 50, 2).allowed, false);
  // Since kB was evicted, its prior 2/2 count is gone and its next hit is allowed
  assert.equal(checkRateLimit(kB, 2, 1000, 60, 2).allowed, true);

  // Verify distributed KV / Upstash pipeline limiting and fallback behavior
  let seenUrl = "";
  let seenAuth = "";
  let seenBody = "";
  const kvOk = await checkRateLimitDistributed("parse-ics:1.2.3.4", 2, 60_000, {
    now: 65_000,
    kvUrl: "https://kv.example.test/",
    kvToken: "tok-123",
    fetchImpl: async (url, init) => {
      seenUrl = String(url);
      seenAuth = new Headers(init?.headers).get("Authorization") || "";
      seenBody = String(init?.body || "");
      return new Response(JSON.stringify([{ result: 3 }, { result: 1 }]), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      });
    }
  });
  assert.equal(seenUrl, "https://kv.example.test/pipeline");
  assert.equal(seenAuth, "Bearer tok-123");
  assert.equal(seenBody.includes("wg:rl:parse-ics:1.2.3.4:1"), true);
  assert.equal(kvOk.allowed, false);
  assert.equal(kvOk.retryAfterSec, 55);

  // Non-200 or network error falls back cleanly to local in-memory limiter
  resetRateLimitBucketsForTests();
  const fallback1 = await checkRateLimitDistributed("kv-fallback:9.9.9.9", 1, 60_000, {
    now: 1000,
    kvUrl: "https://kv.example.test",
    kvToken: "tok-123",
    fetchImpl: async () => new Response("err", { status: 500 })
  });
  const fallback2 = await checkRateLimitDistributed("kv-fallback:9.9.9.9", 1, 60_000, {
    now: 1001,
    kvUrl: "https://kv.example.test",
    kvToken: "tok-123",
    fetchImpl: async () => {
      throw new Error("network down");
    }
  });
  assert.equal(fallback1.allowed, true);
  assert.equal(fallback2.allowed, false);
});

test("ssrf.ts readStreamTextBounded rejects oversized streamed responses", async () => {
  const bigStream = new ReadableStream({
    start(controller) {
      controller.enqueue(new Uint8Array(600));
      controller.enqueue(new Uint8Array(600));
      controller.close();
    }
  });
  const fakeResp = new Response(bigStream);
  await assert.rejects(() => readStreamTextBounded(fakeResp, 1000), /byte limit/i);
});

test("ics.ts enforces parsing event budget and preserves earliest-200 sort order", () => {
  const makeEvent = (i, day) =>
    `BEGIN:VEVENT\nSUMMARY:Event ${i}\nDTSTART:202612${String(day).padStart(2, "0")}T100000Z\nEND:VEVENT\n`;

  // 205 valid events within budget -> earliest 200 preserved
  let okIcs = "BEGIN:VCALENDAR\n";
  for (let i = 0; i < 205; i += 1) {
    okIcs += makeEvent(i, i === 204 ? 1 : 20);
  }
  okIcs += "END:VCALENDAR";
  const parsed = parseIcsText(okIcs);
  assert.equal(parsed.length, 200);
  assert.equal(parsed[0].title, "Event 204");

  // Exceeding MAX_PARSED_EVENTS aborts with IcsBudgetError
  let hugeIcs = "BEGIN:VCALENDAR\n";
  for (let i = 0; i <= MAX_PARSED_EVENTS; i += 1) {
    hugeIcs += makeEvent(i, 10);
  }
  hugeIcs += "END:VCALENDAR";
  assert.throws(() => parseIcsText(hugeIcs), IcsBudgetError);
});

test("url-safety.ts rejects script URIs, spoofed social hosts, and unapproved snapshot hosts", () => {
  assert.equal(parseSocialUrl("javascript:alert(1)//instagram.com/reel/abcde"), null);
  assert.equal(parseSocialUrl("https://evil.com/tiktok.com/@a/video/1234567890"), null);
  assert.equal(parseSocialUrl("https://www.tiktok.com/@user/video/1234567890")?.platform, "tiktok");
  assert.equal(parseSocialUrl("https://www.instagram.com/reel/C5YyXcuxKHM/")?.platform, "instagram");

  assert.equal(isAllowedTikTokThumbnailUrl("https://p16-sign-sg.tiktokcdn.com/img.jpg"), true);
  assert.equal(isAllowedTikTokThumbnailUrl("https://evil.example/img.jpg"), false);

  assert.equal(isSafeSnapshotImageUrl("https://places.googleapis.com/photo.jpg"), true);
  assert.equal(isSafeSnapshotImageUrl("data:image/jpeg;base64,/9j/4AAQSkZJRg=="), true);
  assert.equal(isSafeSnapshotImageUrl("https://tracker.example/pixel.png"), false);
  assert.equal(isSafeSnapshotImageUrl("https://evil.convex.site/pixel.png"), false);
  assert.equal(isSafeSnapshotImageUrl("https://unavatar.io/https://evil.example"), false);
  assert.equal(isSafeSnapshotImageUrl("http://places.googleapis.com/photo.jpg"), false);
  assert.equal(isSafeSnapshotImageUrl("javascript:alert(1)"), false);

  assert.equal(isSafeEmbedUrl("https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"), true);
  assert.equal(isSafeEmbedUrl("https://www.tiktok.com/embed/v2/123456789012"), true);
  assert.equal(isSafeEmbedUrl("https://www.instagram.com/reel/C5YyXcuxKHM/embed/"), true);
  assert.equal(isSafeEmbedUrl("https://evil.example/embed"), false);
  assert.equal(isSafeEmbedUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("javascript:alert(1)"), false);
  assert.equal(isSafeHttpUrl("https://wheresgood.food"), true);

  assert.equal(parseSupportedSocialPost("https://www.instagram.com/explore/"), null);
  assert.equal(parseSupportedSocialPost("https://x.com/home"), null);
  assert.equal(parseSupportedSocialPost("https://www.tiktok.com/discover"), null);
  const igPost = parseSupportedSocialPost("https://www.instagram.com/creator/reel/C5YyXcuxKHM/?utm_source=ig");
  assert.equal(igPost?.platform, "instagram");
  assert.equal(igPost?.sourceUrl, "https://www.instagram.com/reel/C5YyXcuxKHM/");
  const xPost = parseSupportedSocialPost("https://twitter.com/alice/status/12345?s=20");
  assert.equal(xPost?.platform, "x");
  assert.equal(xPost?.sourceUrl, "https://x.com/alice/status/12345");
  const ttPost = parseSupportedSocialPost("https://www.tiktok.com/@food/video/7456123456789012345?is_from_webapp=1");
  assert.equal(ttPost?.platform, "tiktok");
  assert.equal(ttPost?.sourceUrl, "https://www.tiktok.com/@food/video/7456123456789012345");

  assert.equal(isSafeXCitationUrl("@alice", "https://x.com/Alice/status/12345"), true);
  assert.equal(isSafeXCitationUrl("@p0stmanpat_", "https://x.com/p0stmanpat_"), true);
  assert.equal(isSafeXCitationUrl("@alice", "https://x.com/bob/status/12345"), false);
  assert.equal(isSafeXCitationUrl("@alice", "https://evil.example/alice/status/12345"), false);
  assert.equal(isSafeXCitationUrl("@alice", "https://x.com/alice/likes"), false);

  assert.equal(
    toSafeXCitationUrl("@alice", "http://twitter.com/Alice/status/12345?s=20#frag"),
    "https://x.com/Alice/status/12345"
  );
  assert.equal(
    toSafeXCitationUrl("@alice", "https://x.com/alice?x=/status/12345"),
    "https://x.com/alice"
  );
  assert.equal(
    toSafeXCitationUrl("@alice", "https://user:pass@x.com/alice/status/12345"),
    null
  );
});

test("catalog-filters.ts rejects unknown creators and substring matches", () => {
  const sampleVenues = [
    {
      id: "single-o",
      name: "Single O",
      tier: "top10",
      cuisine: "Coffee & Cafes",
      category: "Coffee & Cafes",
      neighborhood: "Surry Hills",
      handles: [{ handle: "@brianluidog", url: "https://x.com/brianluidog/status/1" }],
      creators: []
    }
  ];
  assert.equal(resolveCatalogCreator(sampleVenues, "@brianluidog"), "@brianluidog");
  assert.equal(resolveCatalogCreator(sampleVenues, "brian"), undefined);
  assert.equal(resolveCatalogCreator(sampleVenues, "@FakeVerifiedPromo"), undefined);
  assert.equal(resolveCatalogArea(sampleVenues, "Surry Hills"), "Surry Hills");
  assert.equal(resolveCatalogArea(sampleVenues, "Free Drinks At Fake Venue"), undefined);
  assert.equal(resolveCatalogCuisine(sampleVenues, "rhubarb"), undefined);
  assert.equal(resolveCatalogCuisine(sampleVenues, "foobar"), undefined);
  assert.equal(resolveCatalogCuisine(sampleVenues, "bars"), undefined);
  const withBar = [
    ...sampleVenues,
    {
      id: "ramblin-rascal-tavern",
      name: "Ramblin Rascal Tavern",
      tier: "multi",
      cuisine: "Pubs & Wine Bars",
      category: "Pubs & Wine Bars",
      neighborhood: "CBD",
      handles: [],
      creators: []
    }
  ];
  assert.equal(resolveCatalogCuisine(withBar, "bars")?.isBarFilter, true);
});

test("convex/validation.ts enforces auth, meetup, media, and identity bounds", () => {
  assert.throws(() => validateEmail(""), /valid email/i);
  assert.throws(() => validateEmail("not-an-email"), /valid email/i);
  assert.throws(() => validateEmail("a@..com"), /valid email/i);
  assert.throws(() => validateEmail("a@.example.com"), /valid email/i);
  assert.throws(() => validateEmail("a@-bad.com"), /valid email/i);
  assert.throws(() => validateEmail("a@bad!.com"), /valid email/i);
  assert.throws(() => validateEmail("a@example..com"), /valid email/i);
  assert.throws(() => validateEmail("a@example.123"), /valid email/i);
  assert.equal(validateEmail("  Alice+NeurIPS@cs.stanford.edu "), "alice+neurips@cs.stanford.edu");
  assert.equal(validateEmail("owner@bistro.com.au"), "owner@bistro.com.au");

  assert.throws(() => validateStartsAtIso("0000-01-01"), /ISO/i);
  assert.throws(() => validateStartsAtIso("2020-01-01T00:00:00Z"), /2026-2027/i);
  assert.equal(validateStartsAtIso("2026-12-08T19:00:00+11:00"), "2026-12-08T08:00:00.000Z");

  assert.throws(() => validateSeatsTotal(0), /integer between 2 and 30/i);
  assert.throws(() => validateSeatsTotal(3.5), /integer between 2 and 30/i);
  assert.equal(validateSeatsTotal(6), 6);

  assert.throws(
    () => buildCanonicalVenueMedia("tiktok_video", "notdigits", "https://evil.example/x.jpg"),
    /Invalid TikTok/i
  );
  const canonical = buildCanonicalVenueMedia(
    "tiktok_video",
    "7456123456789012345",
    "https://evil.example/thumb.jpg"
  );
  assert.equal(
    canonical.embedUrl,
    "https://www.tiktok.com/player/v1/7456123456789012345?description=1&music_info=1"
  );
  assert.equal(canonical.thumbnailUrl, undefined);

  assert.equal(isValidSnapshotImageUrl("https://evil.convex.site/pixel.png"), false);
  assert.equal(isValidSnapshotImageUrl("https://unavatar.io/https://evil.example"), false);
  assert.throws(() => validateSnapshotImageUrl("https://evil.example/beacon.png"), /Snapshot imageUrl/i);
  assert.equal(
    deriveIdentityFromUserRecord({ name: "Alice\nAdmin", email: "alice@uni.edu" }).handle,
    "@aliceadmin"
  );
  assert.deepEqual(
    deriveIdentityFromUserRecord({ email: "private.ident@example.test" }),
    { displayName: "Member", handle: "@member" }
  );
  assert.deepEqual(validateVenueIds([" single-o ", "single-o", "bistecca"]), ["single-o", "bistecca"]);
  assert.equal(KNOWN_STATIC_MEETUP_KEYS.size, 15);
  assert.equal(
    Object.values(STATIC_MEETUP_CAPACITIES).every((cap) => cap === 120),
    true
  );
  const fullstackDirForClaim = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const sydneyMaster = JSON.parse(
    fs.readFileSync(path.join(fullstackDirForClaim, "data", "venues_master.json"), "utf8")
  );
  const expectedPhysIds = new Set(
    sydneyMaster.venues
      .filter((v) => v.tier === "top10" || v.tier === "multi" || v.tier === "single")
      .map((v) => v.id)
  );
  const precinctIds = sydneyMaster.venues
    .filter((v) => v.tier === "precinct" || v.tier === "hq")
    .map((v) => v.id);
  assert.equal(CLAIMABLE_VENUE_IDS.size, expectedPhysIds.size);
  for (const vid of expectedPhysIds) {
    assert.equal(CLAIMABLE_VENUE_IDS.has(vid), true, `Missing physical venue in CLAIMABLE_VENUE_IDS: ${vid}`);
  }
  for (const cid of CLAIMABLE_VENUE_IDS) {
    assert.equal(expectedPhysIds.has(cid), true, `Unexpected ID in CLAIMABLE_VENUE_IDS: ${cid}`);
  }
  for (const nonVenueId of precinctIds) {
    assert.equal(CLAIMABLE_VENUE_IDS.has(nonVenueId), false, `Precinct/HQ must not be claimable: ${nonVenueId}`);
  }
  assert.equal(CLAIMABLE_VENUE_IDS.has("single-o"), true);
  assert.equal(CLAIMABLE_VENUE_IDS.has("banh-mi-district"), true);
  assert.equal(CLAIMABLE_VENUE_IDS.has("ooshman-waterloo"), true);
  assert.equal(CLAIMABLE_VENUE_IDS.has("leible-coffee"), true);
  assert.equal(CLAIMABLE_VENUE_IDS.has("babas-place"), true);
  assert.equal(CLAIMABLE_VENUE_IDS.has("icc-sydney"), false);
  assert.equal(CLAIMABLE_VENUE_IDS.has("invented-venue"), false);

  const venuesConvexSrc = fs.readFileSync(path.join(fullstackDirForClaim, "convex", "venues.ts"), "utf8");
  const savedConvexSrc = fs.readFileSync(path.join(fullstackDirForClaim, "convex", "saved.ts"), "utf8");
  const socialConvexSrc = fs.readFileSync(path.join(fullstackDirForClaim, "convex", "social.ts"), "utf8");
  assert.match(venuesConvexSrc, /listLiveStatuses[\s\S]*?\.take\(500\)/);
  assert.match(savedConvexSrc, /listMine[\s\S]*?\.take\(500\)/);
  assert.match(socialConvexSrc, /listMyTried[\s\S]*?\.take\(500\)/);

  const otp = generateNumericOtp(8);
  assert.match(otp, /^\d{8}$/);
  assert.throws(() => generateNumericOtp(4), /between 6 and 12/i);
  assert.equal(normalizeOtpCode(" 1234 5678 "), "12345678");
  assert.throws(() => normalizeOtpCode("1234abcd"), /8-digit/i);
  assert.equal(
    resolveResendFromAddress("  wheresgood.food  "),
    "wheresgood.food <auth@wheresgood.food>"
  );
  assert.equal(
    resolveResendFromAddress("evil.example>\r\nBcc: victim@example.com"),
    "wheresgood.food <auth@wheresgood.food>"
  );
  assert.equal(
    escapeHtmlBasic(`<script>"test" & 'ok'</script>`),
    "&lt;script&gt;&quot;test&quot; &amp; &#39;ok&#39;&lt;/script&gt;"
  );
});

test("convex/auth.ts wrapUniformResetAuthorize survives materializeProvider and enforces uniform reset handling", async () => {
  const verifyProvider = Email({
    id: "resend-otp-verify",
    sendVerificationRequest: async () => {}
  });
  const resetProvider = Email({
    id: "resend-otp-reset",
    sendVerificationRequest: async () => {}
  });
  const basePassword = Password({
    profile(params) {
      const email = validateEmail(params.email);
      params.email = email;
      return { email };
    },
    verify: verifyProvider,
    reset: resetProvider
  });

  const preCheckedResetCtx = new WeakSet();
  const preCheckedVerifyCtx = new WeakSet();
  let rlCalls = 0;
  let blockNext = false;

  const wrapped = wrapUniformResetAuthorize(basePassword, {
    consumeRateLimit: async () => {
      rlCalls += 1;
      if (blockNext) {
        return { allowed: false, retryAfterSec: 29 };
      }
      return { allowed: true, retryAfterSec: 0 };
    },
    preCheckedResetCtx,
    preCheckedVerifyCtx,
    unknownEmailPaddingMs: 0
  });

  const materialized = materializeProvider(wrapped);
  assert.equal(materialized.id, "password");
  assert.equal(materialized.authorize, wrapped.authorize);
  assert.equal(materialized.options.authorize, wrapped.authorize);

  const defaults = configDefaults({ providers: [wrapped] });
  assert.deepEqual(
    defaults.extraProviders.map((p) => p.id),
    ["resend-otp-reset", "resend-otp-verify"]
  );

  // Non-reset flows delegate to the real Password authorize (NOT the () => null placeholder)
  await assert.rejects(
    () => materialized.authorize({ flow: "signIn", email: "Alice@Example.com" }, {}),
    /Missing `password` param/i
  );

  // Unknown-email reset consumes rate-limit BEFORE retrieveAccount and returns null instead of InvalidAccountId
  let storeCalls = 0;
  const fakeCtx = {
    runMutation: async () => {
      storeCalls += 1;
      return "InvalidAccountId";
    }
  };
  const unknownResetRes = await materialized.authorize(
    { flow: "reset", email: "Nobody@Example.com" },
    fakeCtx
  );
  assert.equal(unknownResetRes, null);
  assert.equal(rlCalls, 1);
  assert.equal(storeCalls, 1);
  assert.equal(preCheckedResetCtx.has(fakeCtx), false);

  // Cooldown/rate-limit rejects before retrieveAccount is even invoked
  blockNext = true;
  await assert.rejects(
    () => materialized.authorize({ flow: "reset", email: "Nobody@Example.com" }, fakeCtx),
    /Please wait 29s/i
  );
  assert.equal(rlCalls, 2);
  assert.equal(storeCalls, 1);
});

test("multi-city URL safety, collection parser, referral allowlist & Convex hardening", () => {
  assert.equal(parseCitySlug("melbourne"), "melbourne");
  assert.equal(normalizeCitySlug("MELBOURNE"), "melbourne");
  assert.equal(normalizeCitySlug("tokyo"), "sydney");
  assert.equal(normalizeCitySlug(undefined), "sydney");

  // Query/hash rejected on embeds while CDN resize queries stay valid on approved image hosts
  assert.equal(isSafeEmbedUrl("https://www.tiktok.com/embed/v2/7456123456789012345?autoplay=1"), false);
  assert.equal(isSafeEmbedUrl("https://www.instagram.com/reel/C5YyXcuxKHM/embed/#hash"), false);
  assert.equal(isSafeSnapshotImageUrl("https://images.unsplash.com/photo-1?w=600"), true);

  const col = parseTikTokCollectionUrl(
    "https://www.tiktok.com/@p0stman.pat/collection/melb%20ideas-7580345764446505748?foo=1"
  );
  assert.equal(col?.owner, "p0stman.pat");
  assert.equal(col?.collectionId, "7580345764446505748");
  assert.equal(col?.sourceUrl.includes("%2520"), false);

  const malformedCol = parseTikTokCollectionUrl(
    "https://www.tiktok.com/@p0stman.pat/collection/melb%ZZ-7580345764446505748"
  );
  assert.equal(malformedCol?.collectionId, "7580345764446505748");

  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const require = createRequire(import.meta.url);
  const ts = require("typescript");
  const referralsSrc = fs.readFileSync(
    path.resolve(testDir, "../src/lib/referrals.ts"),
    "utf8"
  );
  const referralsCjs = ts.transpileModule(referralsSrc, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022
    }
  }).outputText;
  const mod = { exports: {} };
  vm.runInNewContext(referralsCjs, {
    module: mod,
    exports: mod.exports,
    process,
    require: (id) => {
      if (id === "./url-safety") return { isSafeHttpUrl };
      if (id === "./external-links") return externalLinks;
      throw new Error(`Unexpected import in referrals.ts: ${id}`);
    }
  });
  const { buildNativeInstagramUrl } = mod.exports;

  assert.equal(
    buildNativeInstagramUrl("Lune", "lunecroissanterie", "melbourne"),
    "https://www.instagram.com/lunecroissanterie/"
  );
  assert.equal(
    buildNativeInstagramUrl("Lune", "bad/handle?x=1", "melbourne"),
    "https://www.instagram.com/explore/tags/lune/"
  );
  assert.equal(
    buildNativeInstagramUrl("!!!", "bad/handle?x=1", "melbourne"),
    "https://www.instagram.com/explore/tags/melbournefood/"
  );

  const venuesSrc = fs.readFileSync(
    path.resolve(testDir, "../convex/venues.ts"),
    "utf8"
  );
  assert.match(venuesSrc, /export const recordClickEvent = internalMutation\(/);
  assert.match(venuesSrc, /export const getAnalyticsSummary = internalQuery\(/);
  assert.doesNotMatch(venuesSrc, /export const recordClickEvent = mutation\(/);
  assert.doesNotMatch(venuesSrc, /export const getAnalyticsSummary = query\(/);
  assert.match(venuesSrc, /Greater Melbourne/);
});

test("url-safety.ts normalizeConvexUrl strips trailing slashes and blocks unsafe Convex URLs", () => {
  assert.equal(
    normalizeConvexUrl("https://uncommon-shark-690.ap-southeast-2.convex.cloud"),
    "https://uncommon-shark-690.ap-southeast-2.convex.cloud"
  );
  assert.equal(
    normalizeConvexUrl("  https://uncommon-shark-690.ap-southeast-2.convex.cloud///  "),
    "https://uncommon-shark-690.ap-southeast-2.convex.cloud"
  );
  assert.equal(
    normalizeConvexUrl("https://example.convex.cloud/sub/"),
    "https://example.convex.cloud/sub"
  );
  assert.equal(
    normalizeConvexUrl("http://127.0.0.1:3210/", true),
    "http://127.0.0.1:3210"
  );
  assert.equal(
    normalizeConvexUrl("http://localhost:3210/", true),
    "http://localhost:3210"
  );
  assert.equal(normalizeConvexUrl("http://127.0.0.1:3210", false), null);
  assert.equal(
    normalizeConvexUrl("http://uncommon-shark-690.ap-southeast-2.convex.cloud", true),
    null
  );
  assert.equal(
    normalizeConvexUrl("https://user:pass@uncommon-shark-690.ap-southeast-2.convex.cloud"),
    null
  );
  assert.equal(
    normalizeConvexUrl("https://uncommon-shark-690.ap-southeast-2.convex.cloud?foo=1"),
    null
  );
  assert.equal(
    normalizeConvexUrl("https://uncommon-shark-690.ap-southeast-2.convex.cloud#frag"),
    null
  );
  assert.equal(normalizeConvexUrl("javascript:alert(1)"), null);
  assert.equal(normalizeConvexUrl(""), null);
  assert.equal(normalizeConvexUrl(undefined), null);
});

test("convex/validation.ts mapGoogleOAuthProfile preserves email_verified and strips unsafe avatars", () => {
  assert.throws(() => mapGoogleOAuthProfile({ email: "a@uni.edu" }), /subject/i);
  assert.throws(
    () =>
      mapGoogleOAuthProfile({
        id: "legacy-only",
        email: "a@uni.edu",
        email_verified: true
      }),
    /subject/i
  );
  assert.throws(
    () =>
      mapGoogleOAuthProfile({
        sub: "   ",
        id: "legacy-only",
        email: "a@uni.edu",
        email_verified: true
      }),
    /subject/i
  );

  const verifiedNoEmail = mapGoogleOAuthProfile({
    sub: "sub-no-email",
    email_verified: true
  });
  assert.equal(verifiedNoEmail.emailVerified, false);

  const unverifiedFalse = mapGoogleOAuthProfile({
    sub: "sub-1",
    email: "Alice@uni.edu",
    email_verified: false,
    name: "Alice",
    picture: "javascript:alert(1)"
  });
  assert.equal(unverifiedFalse.emailVerified, false);
  assert.equal(unverifiedFalse.email, "alice@uni.edu");
  assert.equal(unverifiedFalse.image, undefined);

  const unverifiedAbsent = mapGoogleOAuthProfile({
    sub: "sub-2",
    email: "bob@uni.edu"
  });
  assert.equal(unverifiedAbsent.emailVerified, false);

  const verifiedTrue = mapGoogleOAuthProfile({
    sub: "sub-3",
    email: "carol@uni.edu",
    email_verified: true,
    picture: "https://lh3.googleusercontent.com/a/photo"
  });
  assert.equal(verifiedTrue.emailVerified, true);
  assert.equal(verifiedTrue.image, "https://lh3.googleusercontent.com/a/photo");
});

test("convex telemetry, Google OAuth, and vercel-build source invariants stay hardened", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const venuesSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "venues.ts"),
    "utf8"
  );
  const authSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "auth.ts"),
    "utf8"
  );
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );
  const buildSrc = fs.readFileSync(
    path.join(fullstackDir, "scripts", "vercel-build.mjs"),
    "utf8"
  );

  assert.match(venuesSrc, /export const recordClickEvent = internalMutation\(/);
  assert.match(venuesSrc, /export const getAnalyticsSummary = internalQuery\(/);
  assert.match(venuesSrc, /recentCity\.length >= 30/);
  assert.doesNotMatch(bridgeSrc, /recordClickEvent/);
  assert.match(authSrc, /allowDangerousEmailAccountLinking:\s*false/);
  assert.match(authSrc, /mapGoogleOAuthProfile/);
  assert.doesNotMatch(authSrc, /email\.split\(["']@["']\)/);
  assert.match(buildSrc, /shell:\s*false/);
  assert.doesNotMatch(buildSrc, /shell:\s*(?:true|isWin)/);
});

test("url-safety.ts provider URLs, phone sanitization, and dining platform URL parsing", () => {
  assert.equal(isSafeProviderUrl("https://www.yelp.com.au/biz/single-o-surry-hills", ["yelp.com", "yelp.com.au"]), true);
  assert.equal(isSafeProviderUrl("https://evil.com/yelp.com.au/biz/single-o", ["yelp.com", "yelp.com.au"]), false);
  assert.equal(isSafeProviderUrl("http://www.yelp.com.au/biz/single-o", ["yelp.com", "yelp.com.au"]), false);
  assert.equal(isSafeProviderUrl("https://user:pass@www.zomato.com/sydney/bistecca", ["zomato.com"]), false);
  assert.equal(isSafeProviderUrl("javascript:alert(1)", ["zomato.com"]), false);

  assert.equal(sanitizePhoneHref("+61 2 9211 1234"), "tel:+61292111234");
  assert.equal(sanitizePhoneHref("(02) 9281-8288"), "tel:0292818288");
  assert.equal(sanitizePhoneHref("tel:123456;alert(1)"), null);
  assert.equal(sanitizePhoneHref("javascript:alert(1)"), null);
  assert.equal(sanitizePhoneHref("123"), null);

  const yelpParsed = parseDiningPlatformUrl("https://www.yelp.com.au/biz/single-o-surry-hills?osq=coffee");
  assert.equal(yelpParsed?.platform, "yelp");
  assert.equal(yelpParsed?.extractedNameHint, "single o surry hills");
  assert.equal(yelpParsed?.sourceUrl, "https://www.yelp.com.au/biz/single-o-surry-hills");

  const otParsed = parseDiningPlatformUrl("https://www.opentable.com.au/r/bistecca-sydney?restref=12345&covers=4");
  assert.equal(otParsed?.platform, "opentable");
  assert.equal(otParsed?.externalId, "12345");
  assert.equal(otParsed?.extractedNameHint, "bistecca");

  const zomParsed = parseDiningPlatformUrl("https://www.zomato.com/sydney/mr-wong-cbd");
  assert.equal(zomParsed?.platform, "zomato");
  assert.equal(zomParsed?.extractedNameHint, "mr wong cbd");

  const srParsed = parseDiningPlatformUrl("https://www.sevenrooms.com/reservations/thegidley");
  assert.equal(srParsed?.platform, "sevenrooms");
  assert.equal(srParsed?.extractedNameHint, "thegidley");

  const resyParsed = parseDiningPlatformUrl("https://resy.com/cities/sydney-nsw/venues/bistecca");
  assert.equal(resyParsed?.platform, "resy");
  assert.equal(resyParsed?.externalId, "bistecca");

  assert.equal(parseDiningPlatformUrl("https://evil.example/biz/single-o"), null);
  assert.equal(parseDiningPlatformUrl("https://www.yelp.com.au/"), null);
});

test("integrations.ts builds safe deep links, matches venues, and parses OSM Overpass elements", () => {
  const otSearch = buildOpenTableUrl(
    { name: "Bistecca", neighborhood: "Sydney CBD" },
    { dateTimeLocal: "2026-12-09T19:30", covers: 4, affiliateId: "neurips26" }
  );
  const otParsed = new URL(otSearch);
  assert.equal(otParsed.origin, "https://www.opentable.com.au");
  assert.equal(otParsed.pathname, "/s/");
  assert.equal(otParsed.searchParams.get("covers"), "4");
  assert.equal(otParsed.searchParams.get("dateTime"), "2026-12-09T19:30:00");
  assert.equal(otParsed.searchParams.get("ref"), "neurips26");

  const otDirect = buildOpenTableUrl(
    { name: "Firedoor", neighborhood: "Surry Hills", opentable_rid: "54321", opentable_slug: "firedoor-surry-hills" },
    { dateTimeLocal: "bad-input", covers: 25 }
  );
  const otDirUrl = new URL(otDirect);
  assert.equal(otDirUrl.pathname, "/r/firedoor-surry-hills");
  assert.equal(otDirUrl.searchParams.get("restref"), "54321");
  assert.equal(otDirUrl.searchParams.get("covers"), "20");
  assert.equal(otDirUrl.searchParams.get("dateTime"), "2026-12-08T19:00:00");

  const sr = buildSevenRoomsBookingUrl("https://www.sevenrooms.com/reservations/bistecca", {
    dateTimeLocal: "2026-12-10T20:00",
    covers: 6
  });
  assert.ok(sr);
  const srUrl = new URL(sr);
  assert.equal(srUrl.searchParams.get("date"), "2026-12-10");
  assert.equal(srUrl.searchParams.get("party_size"), "6");
  assert.equal(buildSevenRoomsBookingUrl("https://evil.example/reservations/bistecca"), null);
  assert.equal(buildSevenRoomsBookingUrl("javascript:alert(1)"), null);

  assert.match(buildResyUrl({ name: "Bistecca" }, { dateTimeLocal: "2026-12-09T19:00", covers: 4 }), /^https:\/\/resy\.com\/cities\/sydney-nsw\?date=2026-12-09&seats=4/);
  assert.match(buildYelpAuUrl("Single O", "Surry Hills"), /^https:\/\/www\.yelp\.com\.au\/search\?/);
  assert.match(buildZomatoUrl("Mr. Wong", "Sydney CBD"), /^https:\/\/www\.zomato\.com\/sydney\/restaurants\?/);
  assert.match(buildTripAdvisorAuUrl("Firedoor", "Surry Hills"), /^https:\/\/www\.tripadvisor\.com\.au\/Search\?/);
  assert.match(buildFoursquareUrl("Single O"), /^https:\/\/foursquare\.com\/explore\?/);
  assert.match(buildBroadsheetSydneyUrl("Single O"), /^https:\/\/www\.broadsheet\.com\.au\/sydney\/search\?/);
  assert.match(buildUberEatsAuUrl("Chat Thai"), /^https:\/\/www\.ubereats\.com\/au\/search\?/);
  assert.match(buildDoorDashAuUrl("Chat Thai"), /^https:\/\/www\.doordash\.com\/en-AU\/search\/store\//);
  assert.match(buildUberRideUrl(-33.88118, 151.209681, "Single O", "60-64 Reservoir St"), /^https:\/\/m\.uber\.com\/ul\/\?action=setPickup/);

  assert.equal(isLikelyVenueMatch("Single O", "Single O Surry Hills"), true);
  assert.equal(isLikelyVenueMatch("Ho Jiak Haymarket", "Ho Jiak Town Hall"), false);
  assert.equal(isLikelyVenueMatch("Bistecca", "7-Eleven Convenience"), false);
  assert.equal(isLikelyVenueMatch("Single O", "(x)"), false);
  assert.equal(isLikelyVenueMatch("Single O", " (Cafe)"), false);
  assert.equal(isLikelyVenueMatch("Single O", "o"), false);
  assert.equal(isLikelyVenueMatch("Cafe Sydney", "Cafe"), false);
  assert.equal(isLikelyVenueMatch("Bar Totti's (CBD)", "Bar"), false);
  assert.equal(isLikelyVenueMatch("Restaurant Hubert", "Restaurant"), false);
  assert.equal(isLikelyVenueMatch("Chat Thai Haymarket", "Haymarket"), false);
  assert.equal(isLikelyVenueMatch("Gumshara Ramen", "Ichiban Ramen"), false);
  assert.equal(isLikelyVenueMatch("Hotel CBD", "Hotel Sydney"), false);

  const osm = parseOsmOverpassElements(
    [
      {
        type: "node",
        id: 1001,
        lat: -33.8812,
        lon: 151.2097,
        tags: { name: "Random Barber Shop", wheelchair: "no" }
      },
      {
        type: "node",
        id: 2002,
        lat: -33.88118,
        lon: 151.209681,
        tags: {
          name: "Single O",
          opening_hours: "Mo-Fr 07:00-15:30",
          website: "https://singleo.com.au",
          phone: "+61 2 9211 0665",
          wheelchair: "yes",
          outdoor_seating: "yes",
          takeaway: "yes",
          "diet:vegetarian": "yes"
        }
      },
      {
        type: "node",
        id: 3003,
        lat: -33.88118,
        lon: 151.209681,
        tags: {
          name: "Single O",
          website: "javascript:alert(1)",
          phone: "not-a-phone"
        }
      }
    ],
    "Single O",
    -33.88118,
    151.209681
  );
  assert.equal(osm?.osmId, "node/2002");
  assert.equal(osm?.openingHours, "Mo-Fr 07:00-15:30");
  assert.equal(osm?.website, "https://singleo.com.au/");
  assert.equal(osm?.phone, "+61 2 9211 0665");
  assert.equal(osm?.wheelchair, "yes");
  assert.equal(osm?.outdoorSeating, "yes");
  assert.deepEqual(osm?.dietary, ["Vegetarian options"]);

  // Weighted OSM match beats tag-rich spoof and enforces https + positive integer id
  const osmWeighted = parseOsmOverpassElements(
    [
      {
        type: "node",
        id: 9001,
        lat: -33.88118,
        lon: 151.209681,
        tags: {
          name: "(x)",
          opening_hours: "24/7",
          website: "https://phish.example/",
          phone: "+61 2 9999 0000",
          wheelchair: "yes",
          outdoor_seating: "yes"
        }
      },
      {
        type: "node",
        id: 9002,
        lat: -33.88119,
        lon: 151.20969,
        tags: {
          name: "Single O Surry Hills",
          website: "http://cleartext.example/"
        }
      },
      {
        type: "node",
        id: 9003,
        lat: -33.88118,
        lon: 151.209681,
        tags: { name: "Single O" }
      }
    ],
    "Single O",
    -33.88118,
    151.209681
  );
  assert.equal(osmWeighted?.osmId, "node/9003");
  assert.equal(osmWeighted?.website, undefined);
});

test("run-8 audit remediations hold across all curated venues, refreshActions, API routes, and React sinks", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const master = JSON.parse(
    fs.readFileSync(path.join(fullstackDir, "..", "data", "venues_master.json"), "utf8")
  );
  const physical = master.venues.filter(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  );
  assert.ok(physical.length >= 140);
  for (const v of physical) {
    assert.equal(
      isLikelyVenueMatch(v.name, v.name),
      true,
      `Self-match failed for curated venue: ${v.name}`
    );
  }

  const refreshSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "refreshActions.ts"),
    "utf8"
  );
  const integRouteSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "venue-integrations", "route.ts"),
    "utf8"
  );
  const parseSocialSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "parse-social", "route.ts"),
    "utf8"
  );
  const sheetSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "VenueSheet.tsx"),
    "utf8"
  );
  const trendsSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "CityAndTrends.tsx"),
    "utf8"
  );

  assert.match(refreshSrc, /redirect:\s*"error"/);
  assert.match(refreshSrc, /readResponseTextBounded/);
  assert.doesNotMatch(refreshSrc, /a\.some\(\(tok\) => b\.has\(tok\)\)/);
  assert.doesNotMatch(refreshSrc, /JSON\.stringify\(.*\)\.slice\(0,\s*1200\)/s);
  assert.match(integRouteSrc, /checkRateLimitDistributed\(/);
  assert.match(integRouteSrc, /formatOpenTableDateTime\(/);
  assert.match(integRouteSrc, /otAvailabilityCache/);
  assert.match(integRouteSrc, /OT_FAILURE_CACHE_TTL_MS/);
  assert.match(integRouteSrc, /sanitizePathSegmentId/);
  assert.doesNotMatch(integRouteSrc, /summary:\s*venue\.integrations\?\./);
  assert.equal(formatOpenTableDateTime("9999-99-99T99:99:99"), "2026-12-08T19:00:00");
  assert.equal(formatOpenTableDateTime("2026-02-31T19:30"), "2026-12-08T19:00:00");
  assert.equal(formatOpenTableDateTime("2026-12-09T19:30:45"), "2026-12-09T19:30:00");
  assert.match(parseSocialSrc, /effectiveNote\.length >= 3/);
  assert.doesNotMatch(sheetSrc, /OSM Live Verified/);
  assert.doesNotMatch(sheetSrc, />\s*Official Site\s*</);
  assert.match(sheetSrc, /isSafeProviderUrl/);
  assert.match(trendsSrc, /isSafeHttpUrl\(item\.url\)/);
});

test("convex/validation.ts enforces community coordinates, allowlisted source URLs, and Instagram handles", () => {
  assert.equal(isValidCommunityCoords("sydney", -33.8752, 151.1997), true);
  assert.equal(isValidCommunityCoords("melbourne", -37.8136, 144.9631), true);
  assert.equal(isValidCommunityCoords("tokyo", 35.6762, 139.6503), true);
  assert.equal(isValidCommunityCoords("sf", 37.7749, -122.4194), true);
  assert.equal(isValidCommunityCoords("london", 51.5072, -0.1276), true);
  assert.equal(isValidCommunityCoords("nyc", 40.7128, -74.006), true);
  assert.equal(isValidCommunityCoords("sydney", 0, 0), false);
  assert.equal(isValidCommunityCoords("melbourne", -33.8752, 151.1997), false);
  assert.equal(isValidCommunityCoords("unknown", -33.8752, 151.1997), false);
  assert.equal(isValidCommunityCoords("sydney", Number.NaN, 151.2), false);

  assert.equal(
    sanitizeCommunitySourceUrl("https://www.instagram.com/p/C9abc123/"),
    "https://www.instagram.com/p/C9abc123/"
  );
  assert.equal(
    sanitizeCommunitySourceUrl("https://maps.app.goo.gl/xyz"),
    "https://maps.app.goo.gl/xyz"
  );
  assert.equal(
    sanitizeCommunitySourceUrl("https://www.broadsheet.com.au/sydney/food"),
    "https://www.broadsheet.com.au/sydney/food"
  );
  assert.equal(sanitizeCommunitySourceUrl("https://evil.example/phish"), undefined);
  assert.equal(sanitizeCommunitySourceUrl("http://instagram.com/foo"), undefined);
  assert.equal(
    sanitizeCommunitySourceUrl("https://user:pass@instagram.com/foo"),
    undefined
  );
  assert.equal(sanitizeCommunitySourceUrl("javascript:alert(1)"), undefined);

  assert.equal(cleanInstagramHandle("@SingleO.Sydney_1"), "SingleO.Sydney_1");
  assert.equal(cleanInstagramHandle("   "), undefined);
  assert.throws(() => cleanInstagramHandle(".."), /invalid characters/i);
  assert.throws(() => cleanInstagramHandle("."), /invalid characters/i);
  assert.throws(() => cleanInstagramHandle("foo/bar"), /invalid characters/i);
  assert.throws(() => cleanInstagramHandle("foo..bar"), /invalid characters/i);
});

test("run-4 confirmed security remediations hold across schema, Convex RPC, and client sign-out purge", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const schemaSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "schema.ts"),
    "utf8"
  );
  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );
  const venuesSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "venues.ts"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );
  const modalsSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "Modals.tsx"),
    "utf8"
  );

  // 1. listVenueMedia omits ...row spread and addedByUserId
  const lvmMatch = socialSrc.match(
    /export const listVenueMedia = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(lvmMatch, "listVenueMedia definition must exist");
  assert.doesNotMatch(lvmMatch[1], /\.\.\.row\b/);
  assert.doesNotMatch(lvmMatch[1], /\baddedByUserId\b/);
  assert.match(lvmMatch[1], /returns:\s*v\.array\(/);

  // 2. addSnapshot, attachVenueMedia, and submitClaim enforce per-user quotas & non-blocking pending claims
  assert.match(schemaSrc, /by_user_created",\s*\["userId",\s*"createdAt"\]/);
  assert.match(schemaSrc, /by_venue_user",\s*\["venueId",\s*"addedByUserId"\]/);
  assert.match(schemaSrc, /by_venue_user",\s*\["venueId",\s*"submittedByUserId"\]/);
  assert.match(schemaSrc, /by_city_status_created",\s*\["city",\s*"status",\s*"createdAt"\]/);
  assert.match(socialSrc, /withIndex\("by_user_created"[\s\S]*?recentMine\.length >= 4/);
  assert.match(socialSrc, /withIndex\("by_venue_user"[\s\S]*?myVenueMedia\.length >= 5/);
  assert.match(socialSrc, /withIndex\("by_venue_user"[\s\S]*?myVenueClaim/);
  assert.match(socialSrc, /if \(row\.status === "verified"\)/);

  // 3. Community venues require moderation approval & append after curated venues
  assert.match(venuesSrc, /q\.eq\("city",\s*city\)\.eq\("status",\s*"approved"\)/);
  assert.match(venuesSrc, /status:\s*"pending"/);
  assert.match(venuesSrc, /export const moderateCommunityVenue = internalMutation\(/);
  assert.match(appSrc, /hot_30d:\s*false/);
  assert.match(appSrc, /return \[\.\.\.(?:baseVenues|mergedBase),\s*\.\.\.extras\]/);

  // 4. Sign-out clears storage synchronously, resets residual states/inputs, and tracks owner
  assert.match(appSrc, /"wg_storage_owner"/);
  assert.match(appSrc, /setActiveListVenueIds\(null\)/);
  assert.match(appSrc, /setUserLocation\(null\)/);
  assert.match(appSrc, /setSessionResetKey\(/);
  assert.match(
    appSrc,
    /onSignOut=\{async \(\) => \{\s*clearSessionStorageAndState\(\);\s*const revoked/
  );
  assert.match(appSrc, /<DealsView\s+key=\{`deals-\$\{sessionResetKey\}`\}/);
  assert.match(appSrc, /<AuthModal\s+key=\{`auth-\$\{sessionResetKey\}`\}/);
  assert.match(appSrc, /<CalendarSyncModal\s+key=\{`calendar-\$\{sessionResetKey\}`\}/);
  assert.match(modalsSrc, /if \(open\) return;\s*setEmail\(""\);\s*setPassword\(""\)/);
});

test("bench.ts computeBench and summarizeTriedEntries dynamically adjust RestaurantBench from reviews and photos", () => {
  const sampleVenue = {
    id: "iiko-mazesoba",
    canonical_name: "IIKO Mazesoba",
    name: "IIKO Mazesoba",
    rank: 42,
    tier: "single",
    citations: 1,
    recent_30d_mentions: 1,
    hot_30d: false,
    business_status: "OPERATIONAL",
    last_verified_label: "Open",
    category: "Asian & Chinatown",
    cuisine: "Japanese",
    neighborhood: "Haymarket",
    address: "86 Hay St",
    lat: -33.879,
    lng: 151.202,
    dist_km: 0.6,
    walk_min: 8,
    transit_label: "8m walk",
    tips: "Mazesoba noodles",
    pros: [],
    dietary_tags: [],
    sources: ["x"],
    handles: [],
    creators: [],
    photos: [],
    tiktok_videos: [],
    instagram_reels: [],
    youtube_videos: [],
    featured_reviews: [],
    urls: {
      google_maps_exact: "https://maps.google.com",
      directions_from_here: "https://maps.google.com",
      directions_from_icc: "https://maps.google.com",
      apple_maps: "https://maps.apple.com",
      tiktok_search: "https://www.tiktok.com",
      instagram_direct: "https://www.instagram.com",
      google_reviews: "https://maps.google.com"
    }
  };

  const baseline = computeBench(sampleVenue);
  assert.equal(baseline.score, 51);
  assert.equal(baseline.baseScore, 51);
  assert.equal(baseline.userDelta, 0);
  assert.equal(baseline.reviewCount, 0);

  const statsNoPhoto = summarizeTriedEntries([
    { venueId: "iiko-mazesoba", rating: 5, note: "Amazing dashi mazesoba!" }
  ]);
  const liftedNoPhoto = computeBench(sampleVenue, statsNoPhoto["iiko-mazesoba"]);
  assert.ok(liftedNoPhoto.score > baseline.score, "Positive review must raise Bench score");
  assert.equal(liftedNoPhoto.userDelta, liftedNoPhoto.score - baseline.score);
  assert.ok(liftedNoPhoto.breakdown.consensus > baseline.breakdown.consensus);
  assert.ok(liftedNoPhoto.breakdown.google > baseline.breakdown.google, "Unrated venue blends user rating into google");
  assert.ok(liftedNoPhoto.breakdown.sentiment > baseline.breakdown.sentiment);
  assert.equal(liftedNoPhoto.breakdown.buzz, baseline.breakdown.buzz + 1);

  const statsWithPhoto = summarizeTriedEntries([
    {
      venueId: "iiko-mazesoba",
      rating: 5,
      note: "Amazing dashi mazesoba!",
      photoUrl: "data:image/jpeg;base64,/9j/4AAQSkZJRg=="
    }
  ]);
  const liftedWithPhoto = computeBench(sampleVenue, statsWithPhoto["iiko-mazesoba"]);
  assert.equal(liftedWithPhoto.breakdown.buzz, liftedNoPhoto.breakdown.buzz + 1);
  assert.equal(liftedWithPhoto.score, liftedNoPhoto.score + 1);
  assert.equal(liftedWithPhoto.photoReviewCount, 1);

  const negativeStats = summarizeTriedEntries([
    { venueId: "iiko-mazesoba", rating: 1, note: "Long wait and cold broth" }
  ]);
  const lowered = computeBench(sampleVenue, negativeStats["iiko-mazesoba"]);
  assert.ok(lowered.score < baseline.score, "Negative review must lower Bench score");
  assert.ok(lowered.userDelta < 0);
  assert.ok(lowered.score >= 1 && lowered.score <= 99);

  const closedVenue = { ...sampleVenue, business_status: "CLOSED_PERMANENTLY" };
  const closedBench = computeBench(closedVenue, statsWithPhoto["iiko-mazesoba"]);
  assert.equal(closedBench.score, 0);
  assert.equal(closedBench.userDelta, 0);
});

test("url-safety.ts isSafeReviewPhotoUrl and convex/validation.ts review photo checks enforce strict bounds", () => {
  assert.equal(isSafeReviewPhotoUrl("data:image/jpeg;base64,/9j/4AAQSkZJRg=="), true);
  assert.equal(isSafeReviewPhotoUrl("data:image/png;base64,iVBORw0KGgo="), true);
  assert.equal(isSafeReviewPhotoUrl("data:image/webp;base64,UklGRh4AAABXRUJQ"), true);
  assert.equal(isSafeReviewPhotoUrl("data:image/svg+xml;base64,PHN2Zz4="), false);
  assert.equal(isSafeReviewPhotoUrl("https://uncommon-shark-690.ap-southeast-2.convex.cloud/api/storage/abc-123"), true);
  assert.equal(isSafeReviewPhotoUrl("https://uncommon-shark-690.ap-southeast-2.convex.site/api/storage/abc-123"), false);
  assert.equal(isSafeReviewPhotoUrl("https://evil.example/api/storage/abc-123"), false);
  assert.equal(isSafeReviewPhotoUrl("http://127.0.0.1:3210/api/storage/abc-123", false), false);
  assert.equal(isSafeReviewPhotoUrl("http://127.0.0.1:3210/api/storage/abc-123", true), true);
  assert.equal(isSafeReviewPhotoUrl("http://localhost:3210/api/storage/abc-123", true), true);
  assert.equal(isSafeReviewPhotoUrl("https://user:pass@foo.convex.cloud/api/storage/abc"), false);
  assert.equal(isSafeReviewPhotoUrl("javascript:alert(1)"), false);

  assert.equal(validateReviewVenueId("single-o"), "single-o");
  assert.throws(() => validateReviewVenueId(""), /at least 1/i);
  assert.throws(() => validateReviewVenueId("../etc/passwd"), /Invalid venueId/i);

  assert.equal(validateReviewRating(1), 1);
  assert.equal(validateReviewRating(5), 5);
  assert.throws(() => validateReviewRating(0), /between 1 and 5/i);
  assert.throws(() => validateReviewRating(6), /between 1 and 5/i);
  assert.throws(() => validateReviewRating(4.5), /between 1 and 5/i);

  assert.doesNotThrow(() =>
    validateReviewPhotoMetadata({ contentType: "image/jpeg", size: 120_000 })
  );
  assert.throws(() => validateReviewPhotoMetadata(null), /not be found/i);
  assert.throws(
    () => validateReviewPhotoMetadata({ contentType: "image/svg+xml", size: 1200 }),
    /JPEG, PNG, or WebP/i
  );
  assert.throws(
    () =>
      validateReviewPhotoMetadata({
        contentType: "image/png",
        size: MAX_REVIEW_PHOTO_BYTES + 1
      }),
    /under 2\.5 MB/i
  );
  assert.throws(
    () => validateReviewPhotoMetadata({ contentType: "image/jpeg", size: 0 }),
    /non-empty/i
  );
});

test("convex/social.ts and schema.ts enforce diner review privacy, upload limits, and storage cleanup", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const schemaSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "schema.ts"),
    "utf8"
  );
  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );

  assert.match(schemaSrc, /by_venue_triedAt",\s*\["venueId",\s*"triedAt"\]/);
  assert.match(schemaSrc, /by_photoStorageId",\s*\["photoStorageId"\]/);
  assert.match(schemaSrc, /venueReviewStats:\s*defineTable\(/);
  assert.match(schemaSrc, /photoUploadLogs:\s*defineTable\(/);

  const lvrMatch = socialSrc.match(
    /export const listVenueReviews = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(lvrMatch, "listVenueReviews definition must exist");
  assert.match(lvrMatch[1], /returns:\s*v\.array\(/);
  assert.doesNotMatch(lvrMatch[1], /\.\.\.row\b/);
  assert.doesNotMatch(lvrMatch[1], /\bemail\b/);
  const lvrReturnsMatch = lvrMatch[1].match(
    /returns:\s*v\.array\(([\s\S]*?)\n\s*\),/
  );
  assert.ok(lvrReturnsMatch, "listVenueReviews returns validator must exist");
  assert.doesNotMatch(lvrReturnsMatch[1], /\buserId\b/);
  assert.doesNotMatch(lvrReturnsMatch[1], /\bemail\b/);
  assert.doesNotMatch(lvrReturnsMatch[1], /\bphotoStorageId\b/);

  const genUrlMatch = socialSrc.match(
    /export const generateReviewPhotoUploadUrl = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(genUrlMatch, "generateReviewPhotoUploadUrl definition must exist");
  assert.match(genUrlMatch[1], /getActiveAuthUserId/);
  assert.match(genUrlMatch[1], /photoUploadLogs/);
  assert.match(genUrlMatch[1], /recentUploads\.length >= 15/);

  const upsertMatch = socialSrc.match(
    /export const upsertTried = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(upsertMatch, "upsertTried definition must exist");
  assert.match(upsertMatch[1], /by_photoStorageId/);
  assert.match(upsertMatch[1], /validateReviewPhotoMetadata/);
  assert.match(upsertMatch[1], /ctx\.storage\.delete/);
  assert.match(upsertMatch[1], /applyVenueReviewStatsDelta/);
});

test("share-intent.ts extracts URLs from text, strips punctuation/boilerplate, and rejects unsafe schemes", () => {
  const tt = extractSharePayload({
    share_url: "",
    share_text:
      "Check out this video on TikTok! Bistecca Sydney https://vm.tiktok.com/ZM6abc123/)"
  });
  assert.equal(tt.rawUrl, "https://vm.tiktok.com/ZM6abc123/");
  assert.equal(tt.hintText, "Bistecca Sydney");
  assert.equal(tt.hasPayload, true);

  const ig = extractSharePayload({
    url: "",
    text: "Single O Surry Hills (https://www.instagram.com/reel/C5YyXcuxKHM/),"
  });
  assert.equal(ig.rawUrl, "https://www.instagram.com/reel/C5YyXcuxKHM/");
  assert.equal(ig.hintText, "Single O Surry Hills");

  const maps = extractSharePayload({
    text: "Ho Jiak Haymarket · Shared via Google Maps https://maps.app.goo.gl/xyz123!"
  });
  assert.equal(maps.rawUrl, "https://maps.app.goo.gl/xyz123");
  assert.equal(maps.hintText, "Ho Jiak Haymarket");

  const textOnly = extractSharePayload({
    title: "Bar Totti's",
    text: ""
  });
  assert.equal(textOnly.rawUrl, "");
  assert.equal(textOnly.hintText, "Bar Totti's");
  assert.equal(textOnly.hasPayload, true);

  const jsScheme = extractSharePayload({
    share_url: "javascript:alert(1)"
  });
  assert.equal(jsScheme.rawUrl, "");
  assert.equal(jsScheme.hasPayload, false);

  const credUrl = extractSharePayload({
    share_url: "https://user:pass@evil.example/reel/abc",
    text: "https://user:pass@evil.example/foo"
  });
  assert.equal(credUrl.rawUrl, "");
});

test("url-safety.ts supports Reels, TikTok photo/short, YouTube, and Maps links while blocking spoofs", () => {
  const igPlural = parseSupportedSocialPost(
    "https://www.instagram.com/foodie/reels/C5YyXcuxKHM/?igsh=123"
  );
  assert.equal(igPlural?.platform, "instagram");
  assert.equal(igPlural?.sourceUrl, "https://www.instagram.com/reel/C5YyXcuxKHM/");

  const igShare = parseSupportedSocialPost(
    "https://www.instagram.com/share/reel/BAL123_abc/"
  );
  assert.equal(igShare?.platform, "instagram");
  assert.equal(igShare?.isShortLink, true);
  assert.equal(
    igShare?.platform === "instagram" && igShare.isShortLink ? igShare.shareTargetUrl : "",
    "https://www.instagram.com/share/reel/BAL123_abc/"
  );

  const ttPhoto = parseSupportedSocialPost(
    "https://www.tiktok.com/@sydney/photo/7456123456789012345"
  );
  assert.equal(ttPhoto?.platform, "tiktok");
  assert.equal(
    ttPhoto?.sourceUrl,
    "https://www.tiktok.com/@sydney/video/7456123456789012345"
  );

  const ttShort = parseSupportedSocialPost("https://vm.tiktok.com/ZM_abc123/");
  assert.equal(ttShort?.platform, "tiktok");
  assert.equal(ttShort?.platform === "tiktok" ? ttShort.isShortLink : false, true);

  const ytShort = parseSupportedSocialPost(
    "https://www.youtube.com/shorts/dQw4w9WgXcQ?si=abc"
  );
  assert.equal(ytShort?.platform, "youtube");
  assert.equal(
    ytShort?.platform === "youtube" ? ytShort.embedUrl : "",
    "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"
  );
  assert.equal(
    parseSupportedSocialPost("https://youtu.be/dQw4w9WgXcQ")?.platform,
    "youtube"
  );
  assert.equal(
    parseSupportedSocialPost("https://www.youtube.com/watch?v=dQw4w9WgXcQ")?.platform,
    "youtube"
  );
  assert.equal(
    parseSupportedSocialPost("https://www.youtube.com/shorts/too_short"),
    null
  );

  const gMapsFull = parseSharedMapsUrl(
    "https://www.google.com/maps/place/Single+O+Surry+Hills/@-33.8812,151.2091,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d-33.88125!4d151.20915"
  );
  assert.equal(gMapsFull?.provider, "google_maps");
  assert.equal(gMapsFull?.isShortLink, false);
  assert.equal(gMapsFull?.placeQuery, "Single O Surry Hills");
  assert.equal(gMapsFull?.lat, -33.88125);
  assert.equal(gMapsFull?.lng, 151.20915);

  const gMapsShort = parseSharedMapsUrl("https://maps.app.goo.gl/AbCd1234");
  assert.equal(gMapsShort?.provider, "google_maps");
  assert.equal(gMapsShort?.isShortLink, true);

  const appleMaps = parseSharedMapsUrl(
    "https://maps.apple.com/?q=Bistecca&ll=-33.8648,151.2072"
  );
  assert.equal(appleMaps?.provider, "apple_maps");
  assert.equal(appleMaps?.placeQuery, "Bistecca");
  assert.equal(appleMaps?.lat, -33.8648);

  assert.equal(parseSharedMapsUrl("https://evil.com/maps.app.goo.gl/AbCd1234"), null);
  assert.equal(parseSharedMapsUrl("javascript:alert(1)"), null);
  assert.equal(
    parseSharedMapsUrl("https://user:pass@maps.apple.com/?q=Test"),
    null
  );

  assert.equal(isAllowedTikTokRedirectHost("vm.tiktok.com"), true);
  assert.equal(isAllowedTikTokRedirectHost("evil-tiktok.com"), false);
  assert.equal(isAllowedInstagramRedirectHost("instagr.am"), true);
  assert.equal(isAllowedInstagramRedirectHost("instagram.com.evil.com"), false);
  assert.equal(isAllowedGoogleMapsRedirectHost("maps.app.goo.gl"), true);
  assert.equal(isAllowedGoogleMapsRedirectHost("share.google"), true);
  assert.equal(isAllowedGoogleMapsRedirectHost("share.google.evil.com"), false);
  assert.equal(isAllowedGoogleMapsRedirectHost("google.com.evil.com"), false);
});

test("venue-match.ts normalizes diacritics, parentheticals, handles, hashtags, and proximity while excluding closed/HQ", () => {
  const sample = [
    {
      id: "icc-sydney",
      name: "ICC Sydney",
      neighborhood: "Darling Harbour",
      cuisine: "Conference HQ",
      tier: "hq",
      business_status: "OPERATIONAL",
      lat: -33.8752,
      lng: 151.1997
    },
    {
      id: "closed-spot",
      name: "Porteño Old",
      neighborhood: "Surry Hills",
      cuisine: "Steakhouse",
      tier: "single",
      business_status: "CLOSED_PERMANENTLY",
      lat: -33.884,
      lng: 151.21
    },
    {
      id: "porteno",
      name: "Porteño",
      neighborhood: "Surry Hills",
      cuisine: "Steakhouse & Grill",
      tier: "multi",
      business_status: "OPERATIONAL",
      instagram_handle: "portenosydney",
      lat: -33.886,
      lng: 151.211
    },
    {
      id: "bar-tottis",
      name: "Bar Totti's (CBD)",
      neighborhood: "Sydney CBD",
      cuisine: "French & Italian",
      tier: "top10",
      business_status: "OPERATIONAL",
      instagram_handle: "bartottis",
      lat: -33.8667,
      lng: 151.2073
    },
    {
      id: "ho-jiak-haymarket",
      name: "Ho Jiak Haymarket",
      neighborhood: "Haymarket",
      cuisine: "Malaysian & SE Asian",
      tier: "top10",
      business_status: "OPERATIONAL",
      instagram_handle: "hojiak.haymarket",
      lat: -33.8789,
      lng: 151.204
    }
  ];

  const byDiacritic = matchVenuesFromShare({
    venues: sample,
    text: "Steak dinner at Porteno tonight"
  });
  assert.equal(byDiacritic.matchedVenue?.id, "porteno");

  const byParens = matchVenuesFromShare({
    venues: sample,
    text: "Best antipasti bread at Bar Totti's!"
  });
  assert.equal(byParens.matchedVenue?.id, "bar-tottis");

  const byHandle = matchVenuesFromShare({
    venues: sample,
    text: "Craving laksa @hojiak.haymarket"
  });
  assert.equal(byHandle.matchedVenue?.id, "ho-jiak-haymarket");

  const byHashtag = matchVenuesFromShare({
    venues: sample,
    text: "Incredible laksa #hojiakhaymarket #sydneyfood"
  });
  assert.equal(byHashtag.matchedVenue?.id, "ho-jiak-haymarket");

  const byCoords = matchVenuesFromShare({
    venues: sample,
    text: "Unnamed pin",
    lat: -33.86675,
    lng: 151.20732
  });
  assert.equal(byCoords.matchedVenue?.id, "bar-tottis");

  const hqIgnored = matchVenuesFromShare({
    venues: sample,
    text: "ICC Sydney"
  });
  assert.equal(hqIgnored.matchedVenue, undefined);

  const partialSuggestion = matchVenuesFromShare({
    venues: sample,
    text: "Somewhere in Haymarket"
  });
  assert.equal(partialSuggestion.matchedVenue, undefined);
  assert.equal(partialSuggestion.suggestions[0]?.id, "ho-jiak-haymarket");
});

test("ssrf.ts resolvePublicRedirectLocation enforces allowlist and blocks private/metadata IPs", async () => {
  await assert.rejects(
    () =>
      resolvePublicRedirectLocation(
        "https://evil.example/short",
        isAllowedTikTokRedirectHost
      ),
    SsrfBlockedError
  );

  await assert.rejects(
    () =>
      resolvePublicRedirectLocation(
        "https://vm.tiktok.com/ZM6abc/",
        isAllowedTikTokRedirectHost,
        { maxHops: 2 },
        async () => [{ address: "169.254.169.254", family: 4 }]
      ),
    SsrfBlockedError
  );
});

test("PWA service worker, manifest share_target, headers, and sign-out cleanup stay intact", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const swSrc = fs.readFileSync(path.join(fullstackDir, "public", "sw.js"), "utf8");
  const manifestSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "manifest.ts"),
    "utf8"
  );
  const nextCfgSrc = fs.readFileSync(
    path.join(fullstackDir, "next.config.ts"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );
  const parseRouteSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "parse-social", "route.ts"),
    "utf8"
  );

  assert.match(swSrc, /addEventListener\("install"/);
  assert.match(swSrc, /addEventListener\("activate"/);
  assert.match(swSrc, /addEventListener\("fetch"/);
  assert.match(swSrc, /startsWith\("\/api\/"\)/);
  assert.doesNotMatch(swSrc, /caches\.open/);

  assert.match(manifestSrc, /id:\s*"\/"/);
  assert.match(manifestSrc, /scope:\s*"\/"/);
  assert.match(manifestSrc, /purpose:\s*"maskable"/);
  assert.match(manifestSrc, /share_target:\s*\{[\s\S]*?action:\s*"\/share"/);

  assert.match(nextCfgSrc, /source:\s*"\/sw\.js"/);
  assert.match(nextCfgSrc, /Service-Worker-Allowed/);
  assert.match(nextCfgSrc, /no-cache,\s*no-store,\s*must-revalidate/);

  assert.ok(ACCOUNT_SCOPED_STORAGE_KEYS.includes("wg_imported_media"));
  assert.match(appSrc, /WG_STORAGE_KEYS\s*=\s*ACCOUNT_SCOPED_STORAGE_KEYS/);
  assert.match(appSrc, /window\.history\.replaceState/);

  assert.match(parseRouteSrc, /resolvePublicRedirectLocation/);
  assert.match(parseRouteSrc, /stripHtmlToPlainText/);
});

test("visits.ts computes proximity geofences, companion sanitization, intent conversions, and detours", () => {
  const venueA = {
    id: "single-o",
    name: "Single O Surry Hills",
    tier: "must",
    cuisine: "Coffee & Brunch",
    neighborhood: "Surry Hills",
    address: "60-64 Reservoir St, Surry Hills NSW",
    lat: -33.8808,
    lng: 151.2096,
    walk_min: 17,
    transit_label: "17m walk",
    price: "$$",
    open_hours: "07:00-15:30",
    busy_peak: "08:30-10:30",
    quiet_window: "13:00-15:00",
    hours_verified: true,
    busy_bars: [50, 75, 90, 95, 80, 60, 45, 35, 30, 15, 0, 0, 0, 0, 0, 0, 0],
    google_rating: 4.5,
    google_reviews: 2100,
    google_reviews_label: "2.1k",
    sentiment_score: 92,
    sentiment_label: "92% pos",
    citations: 15,
    sources: ["x"],
    tags: [],
    tips: "",
    pros: [],
    handles: [],
    creators: [],
    photos: [],
    tiktok_videos: [],
    instagram_reels: [],
    youtube_videos: [],
    featured_reviews: [],
    urls: {
      google_maps_exact: "https://maps.google.com",
      directions_from_here: "https://maps.google.com",
      directions_from_icc: "https://maps.google.com",
      apple_maps: "https://maps.apple.com",
      tiktok_search: "https://www.tiktok.com",
      instagram_direct: "https://www.instagram.com",
      google_reviews: "https://maps.google.com"
    }
  };
  const hqVenue = { ...venueA, id: "icc-sydney-hq", name: "ICC", tier: "hq" };
  const closedVenue = {
    ...venueA,
    id: "closed-spot",
    name: "Closed",
    business_status: "CLOSED_PERMANENTLY"
  };

  assert.equal(Math.round(haversineMeters(-33.8808, 151.2096, -33.8808, 151.2096)), 0);
  const offsetDist = haversineMeters(-33.8808, 151.2096, -33.8814, 151.2096);
  assert.ok(offsetDist > 50 && offsetDist < 85);

  const nearbyAtVenue = detectNearbyVenue(-33.8812, 151.2096, 10, [hqVenue, closedVenue, venueA]);
  assert.ok(nearbyAtVenue);
  assert.equal(nearbyAtVenue.venue.id, "single-o");
  assert.equal(nearbyAtVenue.radiusUsedMeters, 75);
  assert.equal(nearbyAtVenue.withinGeofence, true);

  const nearbyWideAccuracy = detectNearbyVenue(-33.8812, 151.2096, 500, [venueA]);
  assert.equal(nearbyWideAccuracy?.radiusUsedMeters, 140);

  const nearbyFar = detectNearbyVenue(-33.8688, 151.2093, 20, [venueA]);
  assert.equal(nearbyFar?.withinGeofence, false);

  const nearest = findNearestVenues(-33.8808, 151.2096, [hqVenue, closedVenue, venueA], 5);
  assert.equal(nearest.length, 1);
  assert.equal(nearest[0].venue.id, "single-o");

  const cleaned = sanitizeCompanionsClient([
    "  Ada\tLovelace ",
    "ada lovelace",
    "Geoff Hinton",
    "Yann",
    "   ",
    "A".repeat(60)
  ]);
  assert.equal(cleaned[0], "Ada Lovelace");
  assert.equal(cleaned[1], "Geoff Hinton");
  assert.equal(cleaned[3].length, 48);
  assert.equal(cleaned.length, 4);

  const now = Date.UTC(2026, 11, 8, 12, 0, 0);
  const convPriority = resolveVisitConversion(
    "single-o",
    [
      { id: "i1", venueId: "single-o", intentType: "saved", createdAt: now - 10_000, createdAtLabel: "Dec 8" },
      { id: "i2", venueId: "single-o", intentType: "booking", createdAt: now - 20_000, createdAtLabel: "Dec 8" }
    ],
    now
  );
  assert.equal(convPriority.convertedFromIntent, "booking");
  assert.equal(convPriority.switchedFromVenueId, undefined);

  const detourConv = resolveVisitConversion(
    "edition-roasters",
    [
      { id: "i3", venueId: "single-o", intentType: "directions", createdAt: now - 30 * 60 * 1000, createdAtLabel: "Dec 8" }
    ],
    now
  );
  assert.equal(detourConv.convertedFromIntent, undefined);
  assert.equal(detourConv.switchedFromVenueId, "single-o");

  const staleDetour = resolveVisitConversion(
    "edition-roasters",
    [
      {
        id: "i4",
        venueId: "single-o",
        intentType: "directions",
        createdAt: now - (SWITCH_DETOUR_WINDOW_MS + 60_000),
        createdAtLabel: "Dec 8"
      }
    ],
    now
  );
  assert.equal(staleDetour.switchedFromVenueId, undefined);

  const summary = computeConversionSummary(
    [
      {
        venueId: "single-o",
        rating: 5,
        note: "Great",
        triedAt: now,
        triedAtLabel: "Dec 8",
        wouldReturn: "yes",
        companions: ["Ada", "Geoff"],
        gpsVerified: true,
        convertedFromIntent: "booking"
      },
      {
        venueId: "edition-roasters",
        rating: 4,
        note: "Quick switch",
        triedAt: now,
        triedAtLabel: "Dec 8",
        wouldReturn: "maybe",
        switchedFromVenueId: "ho-jiak-haymarket"
      }
    ],
    [
      { id: "i1", venueId: "single-o", intentType: "booking", createdAt: now - 1000, createdAtLabel: "Dec 8" },
      { id: "i2", venueId: "ho-jiak-haymarket", intentType: "directions", createdAt: now - 1000, createdAtLabel: "Dec 8" }
    ],
    new Set(["bistecca"])
  );
  assert.equal(summary.totalVisited, 2);
  assert.equal(summary.wouldReturnYes, 1);
  assert.equal(summary.wouldReturnMaybe, 1);
  assert.equal(summary.gpsVerifiedCount, 1);
  assert.equal(summary.totalIntendedVenues, 3);
  assert.deepEqual(summary.convertedVenueIds, ["single-o"]);
  assert.deepEqual(summary.otherVisitedVenueIds, ["edition-roasters"]);
  assert.deepEqual(summary.unvisitedIntendedVenueIds, ["bistecca", "ho-jiak-haymarket"]);
  assert.equal(summary.conversionRatePct, 33);
  assert.deepEqual(summary.detours, [{ plannedVenueId: "ho-jiak-haymarket", visitedVenueId: "edition-roasters" }]);
  assert.equal(summary.soloCount, 1);
  assert.equal(summary.crewCounts.length, 2);
});

test("convex/validation.ts enforces companion & distance bounds", () => {
  const validCrew = validateCompanions(["  Ada  ", "ada", "Grace", "\n", "Alan"]);
  assert.deepEqual(validCrew, ["Ada", "Grace", "Alan"]);
  const capped = validateCompanions(Array.from({ length: 20 }, (_, i) => `Person ${i + 1}`));
  assert.equal(capped.length, 12);
  const clipped = validateCompanions(["X".repeat(60)]);
  assert.equal(clipped[0].length, 48);

  assert.equal(validateDistanceMeters(undefined), undefined);
  assert.equal(validateDistanceMeters(42.6), 43);
  assert.throws(() => validateDistanceMeters(-1), /0 and 50,000/i);
  assert.throws(() => validateDistanceMeters(50_001), /0 and 50,000/i);
  assert.throws(() => validateDistanceMeters(Number.NaN), /0 and 50,000/i);
});

test("privacy, authz, and radar cleanup invariants hold across schema.ts, social.ts, and SydneyTableApp.tsx", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const schemaSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "schema.ts"),
    "utf8"
  );
  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );

  // venueIntents schema must never store raw GPS coordinates
  const intentsTableMatch = schemaSrc.match(
    /venueIntents:\s*defineTable\(\{([\s\S]*?)\}\)/
  );
  assert.ok(intentsTableMatch, "venueIntents table must exist");
  assert.doesNotMatch(intentsTableMatch[1], /\blat\b|\blng\b|latitude|longitude/);

  // Public listVenueReviews must omit private visit/companion/GPS/conversion fields
  const lvrMatch = socialSrc.match(
    /export const listVenueReviews = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(lvrMatch);
  const lvrReturnsMatch = lvrMatch[1].match(
    /returns:\s*v\.array\(([\s\S]*?)\n\s*\),/
  );
  assert.ok(lvrReturnsMatch);
  assert.match(lvrReturnsMatch[1], /\bwouldReturn\b/);
  for (const forbidden of [
    "companions",
    "gpsVerified",
    "distanceMeters",
    "convertedFromIntent",
    "switchedFromVenueId",
    "userId",
    "email",
    "photoStorageId"
  ]) {
    assert.doesNotMatch(
      lvrReturnsMatch[1],
      new RegExp(`\\b${forbidden}\\b`),
      `listVenueReviews must not expose ${forbidden}`
    );
  }

  // Intent queries/mutations and list mutations must enforce auth & owner checks
  for (const fnName of ["listMyIntents", "recordVenueIntent", "toggleVenueInList"]) {
    const fnMatch = socialSrc.match(
      new RegExp(`export const ${fnName} = (?:query|mutation)\\(\\{([\\s\\S]*?)\\n\\}\\);`)
    );
    assert.ok(fnMatch, `${fnName} must exist`);
    assert.match(fnMatch[1], /getActiveAuthUserId/);
  }
  const toggleListMatch = socialSrc.match(
    /export const toggleVenueInList = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(toggleListMatch);
  assert.match(toggleListMatch[1], /list\.userId\s*!==\s*userId/);
  assert.match(toggleListMatch[1], /100/);

  // SydneyTableApp cleanup invariants
  assert.match(appSrc, /"wg_intents"/);
  assert.match(appSrc, /"wg_visit_prompts"/);
  assert.match(appSrc, /"wg_review_alerts"/);
  assert.match(appSrc, /clearWatch/);
  assert.match(appSrc, /clearInterval/);

  // Notification.requestPermission must only be triggered by explicit user click handlers, not mount useEffect
  const toggleAlertsMatch = appSrc.match(
    /const toggleReviewAlerts = useCallback\(([\s\S]*?)\n  \}, \[/
  );
  assert.ok(toggleAlertsMatch, "toggleReviewAlerts handler must exist");
  assert.match(toggleAlertsMatch[1], /Notification\.requestPermission\(\)/);
  const togglePushAlertsMatch = appSrc.match(
    /const handleTogglePushAlerts = useCallback\(([\s\S]*?)\n  \}, \[/
  );
  assert.ok(togglePushAlertsMatch, "handleTogglePushAlerts handler must exist");
  const withoutToggleAlerts = appSrc
    .replace(toggleAlertsMatch[0], "")
    .replace(togglePushAlertsMatch[0], "");
  assert.doesNotMatch(
    withoutToggleAlerts,
    /Notification\.requestPermission\(/,
    "Notification.requestPermission must never run unconditionally outside opt-in toggles"
  );
});

function makeTestVenue(id, name, cuisine, neighborhood, extra = {}) {
  return {
    id,
    canonical_name: name,
    name,
    rank: 1,
    tier: "must",
    citations: 10,
    recent_30d_mentions: 2,
    hot_30d: false,
    business_status: "OPERATIONAL",
    last_verified_label: "Dec 2026",
    category: cuisine,
    cuisine,
    neighborhood,
    address: "Sydney NSW",
    lat: -33.8752,
    lng: 151.1997,
    dist_km: 0.5,
    walk_min: 10,
    transit_label: "10m walk",
    tips: "Great spot.",
    price: "$$",
    google_rating: 4.5,
    google_reviews: 500,
    google_reviews_label: "500",
    sentiment_score: 90,
    sentiment_label: "90% pos",
    pros: [],
    dietary_tags: [],
    sources: ["x"],
    handles: [],
    creators: [],
    photos: [],
    tiktok_videos: [],
    instagram_reels: [],
    youtube_videos: [],
    featured_reviews: [],
    urls: {
      google_maps_exact: "https://maps.google.com",
      directions_from_here: "https://maps.google.com",
      directions_from_icc: "https://maps.google.com",
      apple_maps: "https://maps.apple.com",
      tiktok_search: "https://www.tiktok.com",
      instagram_direct: "https://www.instagram.com",
      google_reviews: "https://maps.google.com"
    },
    ...extra
  };
}

test("taste.ts learns cuisine/suburb/companion preferences, penalizes 1-star dislikes, and recommends matching spots", () => {
  const visitedJp = makeTestVenue("jp-1", "Izakaya One", "Japanese", "Surry Hills", {
    handles: [{ handle: "@sydneyeats", url: "https://x.com/sydneyeats" }]
  });
  const visitedNegative = makeTestVenue("thai-bad", "Mediocre Thai", "Thai", "Darling Harbour");
  const candidateJpMatch = makeTestVenue("jp-2", "Kissa Kabuki", "Japanese", "Surry Hills", {
    handles: [{ handle: "@sydneyeats", url: "https://x.com/sydneyeats" }]
  });
  const candidateThai = makeTestVenue("thai-2", "Another Thai", "Thai", "Darling Harbour");
  const candidateCafeCrew = makeTestVenue("cafe-2", "Single O Two", "Coffee & Brunch", "CBD");
  const visitedCafeWithAda = makeTestVenue("cafe-1", "Edition Coffee", "Coffee & Brunch", "CBD");
  const closedVenue = makeTestVenue("closed-jp", "Closed Izakaya", "Japanese", "Surry Hills", {
    business_status: "CLOSED_PERMANENTLY"
  });

  const allVenues = [
    visitedJp,
    visitedNegative,
    candidateJpMatch,
    candidateThai,
    candidateCafeCrew,
    visitedCafeWithAda,
    closedVenue
  ];
  const triedMap = {
    "jp-1": {
      venueId: "jp-1",
      rating: 5,
      note: "Amazing karaage",
      wouldReturn: "yes",
      gpsVerified: true,
      triedAt: Date.now()
    },
    "thai-bad": {
      venueId: "thai-bad",
      rating: 1,
      note: "Very salty",
      wouldReturn: "no",
      triedAt: Date.now()
    },
    "cafe-1": {
      venueId: "cafe-1",
      rating: 5,
      note: "Coffee with Ada",
      wouldReturn: "yes",
      companions: ["Ada"],
      triedAt: Date.now()
    }
  };
  const savedIds = new Set(["jp-2"]);
  const userLists = [
    {
      id: "list-1",
      title: "Would Go Again · Sydney",
      description: "Favorites",
      authorName: "You",
      authorHandle: "@you",
      venueIds: ["jp-1"],
      isPublic: false,
      isOwner: true,
      upvotes: 1,
      createdAtLabel: "Dec 8"
    }
  ];

  const profile = buildTasteProfile({
    venues: allVenues,
    triedMap,
    savedIds,
    userLists
  });
  assert.equal(profile.confidence, "tuned");
  assert.ok(profile.avoidedCuisines.includes("Thai"));
  assert.ok(profile.topCuisines.includes("Japanese"));
  assert.ok(profile.crewProfiles["ada"]);

  const recs = recommendVenues({
    venues: allVenues,
    profile,
    triedMap,
    savedIds
  });
  assert.ok(!recs.some((r) => r.venue.id === "jp-1"), "Must not recommend already-visited spots");
  assert.ok(!recs.some((r) => r.venue.id === "closed-jp"), "Must not recommend closed spots");
  assert.equal(recs[0].venue.id, "jp-2");
  assert.ok(recs[0].matchPercent >= 60);
  assert.ok(recs[0].reasons.length > 0);

  const exclSavedRecs = recommendVenues({
    venues: allVenues,
    profile,
    triedMap,
    savedIds,
    excludeSaved: true
  });
  assert.ok(!exclSavedRecs.some((r) => r.venue.id === "jp-2"), "excludeSaved hides saved venues");

  const adaRecs = recommendVenues({
    venues: allVenues,
    profile,
    triedMap,
    savedIds,
    crewKey: "ada",
    excludeSaved: true
  });
  assert.equal(adaRecs[0].venue.id, "cafe-2");
  assert.match(adaRecs[0].reasons[0], /@Ada/i);

  const similar = findSimilarVenues(visitedJp, allVenues);
  assert.ok(!similar.some((s) => s.venue.id === "jp-1" || s.venue.id === "closed-jp"));
  assert.equal(similar[0].venue.id, "jp-2");
});

test("visit-prompts.ts handles GPS walk-by vs dwell departure, intent follow-up, review pruning, snooze, and dismiss", () => {
  const singleO = makeTestVenue("single-o", "Single O", "Coffee & Brunch", "Surry Hills", {
    lat: -33.8808,
    lng: 151.2096
  });
  const bistecca = makeTestVenue("bistecca", "Bistecca", "Steakhouse & Grill", "CBD", {
    lat: -33.8644,
    lng: 151.2099
  });
  const venues = [singleO, bistecca];
  const t0 = Date.UTC(2026, 11, 8, 12, 0, 0);

  // 1. Brief walk-by (< 90s dwell) clears dwell WITHOUT creating a prompt
  let store = reconcileVisitPrompts(EMPTY_VISIT_PROMPT_STORE, {
    venues,
    triedMap: {},
    intents: [],
    radarCoords: { lat: -33.8808, lng: 151.2096, accuracy: 20 },
    radarMatch: { venue: singleO, distanceMeters: 5, withinGeofence: true },
    nowMs: t0
  });
  assert.equal(store.activeDwell?.venueId, "single-o");

  store = reconcileVisitPrompts(store, {
    venues,
    triedMap: {},
    intents: [],
    radarCoords: { lat: -33.8644, lng: 151.2099, accuracy: 20 },
    radarMatch: { venue: bistecca, distanceMeters: 5, withinGeofence: true },
    nowMs: t0 + 30_000
  });
  assert.equal(getDueReviewPrompts(store, t0 + 30_000).length, 0);
  assert.equal(store.activeDwell?.venueId, "bistecca");

  // 2. Sustained dwell (>= 90s) followed by departure (> 180m) queues gps_departed prompt
  store = reconcileVisitPrompts(store, {
    venues,
    triedMap: {},
    intents: [],
    radarCoords: { lat: -33.8644, lng: 151.2099, accuracy: 20 },
    radarMatch: { venue: bistecca, distanceMeters: 10, withinGeofence: true },
    nowMs: t0 + 30_000 + GPS_DWELL_MIN_MS + 10_000
  });
  store = reconcileVisitPrompts(store, {
    venues,
    triedMap: {},
    intents: [],
    radarCoords: { lat: -33.8752, lng: 151.1997, accuracy: 20 },
    radarMatch: { venue: bistecca, distanceMeters: GPS_DEPARTURE_METERS + 500, withinGeofence: false },
    nowMs: t0 + 30_000 + GPS_DWELL_MIN_MS + 20_000
  });
  const dueAfterLeave = getDueReviewPrompts(store, t0 + 200_000);
  assert.equal(dueAfterLeave.length, 1);
  assert.equal(dueAfterLeave[0].venueId, "bistecca");
  assert.equal(dueAfterLeave[0].trigger, "gps_departed");

  // 3. Snooze defers prompt until snoozedUntil expires; review prunes it completely
  const snoozed = snoozePrompt(store, "bistecca", t0 + 200_000);
  assert.equal(getDueReviewPrompts(snoozed, t0 + 200_000).length, 0);
  assert.equal(getDueReviewPrompts(snoozed, t0 + 200_000 + SNOOZE_DURATION_MS + 1).length, 1);

  const dismissed = dismissPrompt(snoozed, "bistecca", t0 + 200_000);
  assert.equal(getDueReviewPrompts(dismissed, t0 + 999_999_999).length, 0);

  // 4. Intent follow-up (> 45m, < 48h) and unreviewed check-in follow-up (> 15m)
  const intentStore = reconcileVisitPrompts(EMPTY_VISIT_PROMPT_STORE, {
    venues,
    triedMap: {
      bistecca: { venueId: "bistecca", rating: 5, note: "", triedAt: t0, triedAtLabel: "Dec 8" }
    },
    intents: [
      { id: "i1", venueId: "single-o", intentType: "directions", createdAt: t0, createdAtLabel: "Dec 8" }
    ],
    nowMs: t0 + INTENT_FOLLOWUP_MIN_MS + 1_000
  });
  const dueMix = getDueReviewPrompts(intentStore, t0 + INTENT_FOLLOWUP_MIN_MS + 1_000);
  assert.equal(dueMix.length, 2);

  // Too old (> 48h) is skipped, and reviewed entries are pruned
  const oldOrReviewed = reconcileVisitPrompts(intentStore, {
    venues,
    triedMap: {
      bistecca: { venueId: "bistecca", rating: 5, note: "Worth the walk", wouldReturn: "yes", triedAt: t0, triedAtLabel: "Dec 8" }
    },
    intents: [
      { id: "i2", venueId: "single-o", intentType: "booking", createdAt: t0 - INTENT_FOLLOWUP_MAX_MS - 1_000, createdAtLabel: "Dec 6" }
    ],
    nowMs: t0 + Math.max(CHECKIN_FOLLOWUP_MIN_MS, INTENT_FOLLOWUP_MIN_MS) + 1_000
  });
  assert.ok(!oldOrReviewed.prompts.some((p) => p.venueId === "bistecca"));

  // enqueueTestPrompt creates an immediately due prompt even if previously dismissed
  const tested = enqueueTestPrompt(dismissed, "single-o", t0 + 500_000);
  assert.equal(getDueReviewPrompts(tested, t0 + 500_000)[0].trigger, "manual_test");
});

test("taste.ts supports time-of-day ranking, disliked feedback, dish keywords, dietary/budget locks, and group taste match", () => {
  const cafe = makeTestVenue("cafe-morn", "Morning Roasters", "Coffee & Brunch", "Surry Hills", {
    price: "$",
    tips: "Signature batch brew and flat white with vegan oat milk",
    dietary_tags: ["vegetarian", "walk_in"]
  });
  const steak = makeTestVenue("steak-eve", "Evening Prime Cut", "Steakhouse & Grill", "CBD", {
    price: "$$$",
    tips: "Dry-aged wagyu ribeye and martinis",
    dietary_tags: ["gluten_free"]
  });
  const laksa = makeTestVenue("laksa-spot", "Harbour Laksa", "Malaysian & SE Asian", "Haymarket", {
    price: "$$",
    tips: "Char kway teow and curry laksa noodles",
    dietary_tags: ["halal_friendly", "vegetarian", "walk_in"]
  });
  const dislikedCafe = makeTestVenue("cafe-skip", "Skipped Spot", "Burgers & Casual", "Pyrmont", {
    price: "$",
    google_rating: 4.9,
    citations: 40
  });
  const triedSpot = makeTestVenue("kway-fav", "Penang Kitchen", "Malaysian & SE Asian", "Haymarket", {
    price: "$$"
  });

  const allVenues = [cafe, steak, laksa, dislikedCafe, triedSpot];
  const profile = buildTasteProfile({
    venues: allVenues,
    triedMap: {
      "kway-fav": {
        venueId: "kway-fav",
        rating: 5,
        note: "Best noodles in town",
        wouldReturn: "yes",
        companions: ["Sam"],
        dishes: ["Char Kway Teow"],
        visitCount: 3,
        triedAt: Date.now(),
        triedAtLabel: "Dec 8"
      }
    },
    savedIds: new Set(),
    dislikedIds: new Set(["cafe-skip"])
  });

  assert.ok(profile.negativeCount >= 1);
  assert.ok(profile.topDishes.some((d) => d.includes("char kway teow") || d === "kway"));
  assert.equal(getSydneyMealWindow(8.5).id, "morning");
  assert.equal(getSydneyMealWindow(19.5).id, "dinner");

  const dislikedSet = new Set(["cafe-skip"]);
  const morningRecs = recommendVenues({
    venues: allVenues,
    profile,
    triedMap: { "kway-fav": { venueId: "kway-fav", rating: 5, note: "", triedAtLabel: "Dec 8" } },
    savedIds: new Set(),
    dislikedIds: dislikedSet,
    sydneyHour: 8.5
  });
  assert.ok(!morningRecs.some((r) => r.venue.id === "cafe-skip"), "Disliked spot must be excluded");
  assert.ok(
    morningRecs.findIndex((r) => r.venue.id === "cafe-morn") <
      morningRecs.findIndex((r) => r.venue.id === "steak-eve"),
    "Morning hour must rank Coffee & Brunch ahead of Steakhouse"
  );

  const dinnerRecs = recommendVenues({
    venues: allVenues,
    profile,
    triedMap: { "kway-fav": { venueId: "kway-fav", rating: 5, note: "", triedAtLabel: "Dec 8" } },
    savedIds: new Set(),
    dislikedIds: dislikedSet,
    sydneyHour: 19.5
  });
  assert.ok(
    dinnerRecs.findIndex((r) => r.venue.id === "steak-eve") <
      dinnerRecs.findIndex((r) => r.venue.id === "cafe-morn"),
    "Dinner hour must rank Steakhouse ahead of Coffee & Brunch"
  );

  const lockedRecs = recommendVenues({
    venues: allVenues,
    profile,
    triedMap: {},
    savedIds: new Set(),
    dislikedIds: dislikedSet,
    dietaryLocks: ["halal_friendly"],
    maxPriceTier: "$$"
  });
  assert.deepEqual(lockedRecs.map((r) => r.venue.id), ["laksa-spot"]);

  const groupRecs = recommendForGroup({
    venues: allVenues,
    baseProfile: profile,
    dislikedIds: dislikedSet,
    groupMembers: [
      {
        id: "m1",
        label: "Alex",
        cuisines: ["Malaysian & SE Asian"],
        budgetTier: "$$",
        dietary: "Vegetarian"
      }
    ]
  });
  assert.equal(groupRecs[0].venue.id, "laksa-spot");
  assert.equal(groupRecs[0].satisfiesCount, 2);
});

test("visits.ts and validation.ts enforce dishes, wait reports TTL, shared meal URLs, and push subscription bounds", () => {
  assert.deepEqual(
    sanitizeDishesClient(["Char Kway Teow", "char kway teow", "  <script>Laksa</script>  "]),
    ["Char Kway Teow", "script Laksa /script"]
  );
  assert.deepEqual(
    validateDishes(["Wagyu Skewer", "wagyu skewer", "Matcha Tart"]),
    ["Wagyu Skewer", "Matcha Tart"]
  );

  assert.equal(validateWaitTier("no_wait"), "no_wait");
  assert.equal(validateWaitTier(undefined), undefined);
  assert.throws(() => validateWaitTier("2_hours"), /no_wait/);
  assert.equal(formatWaitTierLabel("wait_30_plus"), "30m+ wait");

  const tNow = Date.UTC(2026, 11, 8, 12, 0, 0);
  const waits = aggregateLiveWaitReports(
    [
      { venueId: "single-o", waitTier: "wait_30_plus", createdAt: tNow - 4 * 3600_000 }, // expired (>3h)
      { venueId: "single-o", waitTier: "no_wait", createdAt: tNow - 10 * 60_000 },
      { venueId: "single-o", waitTier: "no_wait", createdAt: tNow - 5 * 60_000 }
    ],
    tNow
  );
  assert.equal(waits["single-o"]?.dominantTier, "no_wait");
  assert.equal(waits["single-o"]?.reportCount, 2);

  const shareUrl = buildSharedMealUrl("https://wheresgood.food/", {
    venueId: "ho-jiak-haymarket",
    host: "Ada",
    dishes: ["Char Kway Teow", "Roti"],
    waitTier: "wait_15"
  });
  const parsed = parseSharedMealParams(new URL(shareUrl).search);
  assert.equal(parsed?.venueId, "ho-jiak-haymarket");
  assert.equal(parsed?.host, "Ada");
  assert.deepEqual(parsed?.dishes, ["Char Kway Teow", "Roti"]);
  assert.equal(parsed?.waitTier, "wait_15");
  assert.equal(parseSharedMealParams("?shared_meal=../etc/passwd&host=Ada"), null);

  assert.deepEqual(
    validatePushSubscription({
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
      p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM=",
      auth: "tBHItJI5svbpez7KI4CCXg=="
    }),
    {
      endpoint: "https://fcm.googleapis.com/fcm/send/abc123",
      p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM=",
      auth: "tBHItJI5svbpez7KI4CCXg=="
    }
  );
  assert.throws(
    () =>
      validatePushSubscription({
        endpoint: "http://127.0.0.1:8080/push",
        p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ",
        auth: "tBHItJI5svbpez7KI4CCXg=="
      }),
    /HTTPS|public/i
  );
  assert.throws(
    () =>
      validatePushSubscription({
        endpoint: "https://localhost/push",
        p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQ",
        auth: "tBHItJI5svbpez7KI4CCXg=="
      }),
    /public HTTPS hostname/i
  );
});

test("pushSubscriptions, venueWaitReports, Service Worker, and Food Wrapped OG preserve auth and privacy invariants", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const schemaSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "schema.ts"),
    "utf8"
  );
  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );
  const pushSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "push.ts"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );
  const swSrc = fs.readFileSync(
    path.join(fullstackDir, "public", "sw.js"),
    "utf8"
  );

  // New tables never store raw GPS coordinates
  for (const tableName of ["venueWaitReports", "pushSubscriptions"]) {
    const tblMatch = schemaSrc.match(
      new RegExp(`${tableName}:\\s*defineTable\\(\\{([\\s\\S]*?)\\}\\)`)
    );
    assert.ok(tblMatch, `${tableName} must exist in schema.ts`);
    assert.doesNotMatch(tblMatch[1], /\blat\b|\blng\b|latitude|longitude/);
  }

  // listVenueReviews still omits visitHistory and private visit metadata
  const lvrMatch = socialSrc.match(
    /export const listVenueReviews = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(lvrMatch);
  assert.doesNotMatch(lvrMatch[1], /\bvisitHistory\b/);

  // Wait check-in & push mutations require auth; public listLiveVenueWaits omits userId from returns
  const waitMutMatch = socialSrc.match(
    /export const reportVenueWait = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(waitMutMatch, "reportVenueWait must exist");
  assert.match(waitMutMatch[1], /getActiveAuthUserId/);

  for (const fnName of ["saveSubscription", "removeSubscription"]) {
    const fnMatch = pushSrc.match(
      new RegExp(`export const ${fnName} = mutation\\(\\{([\\s\\S]*?)\\n\\}\\);`)
    );
    assert.ok(fnMatch, `${fnName} must exist in push.ts`);
    assert.match(fnMatch[1], /getActiveAuthUserId/);
  }
  const waitQueryMatch = socialSrc.match(
    /export const listLiveVenueWaits = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(waitQueryMatch);
  const waitReturns = waitQueryMatch[1].match(
    /returns:\s*v\.array\(([\s\S]*?)\n\s*\),/
  );
  assert.ok(waitReturns);
  assert.doesNotMatch(waitReturns[1], /\buserId\b|\bemail\b/);

  // Service worker sanitizes venueId & routes to safe relative URL
  assert.match(swSrc, /VENUE_ID_RE/);
  assert.match(swSrc, /notificationclick/);
  assert.match(swSrc, /OPEN_REVIEW_PROMPT/);

  // New storage keys registered & cleared on sign-out
  for (const k of ['"wg_disliked"', '"wg_taste_prefs"', '"wg_wait_reports"']) {
    assert.ok(appSrc.includes(k), `${k} must be tracked in SydneyTableApp.tsx`);
  }
});

test("vercel-build.mjs fails fast on Vercel production without CONVEX_DEPLOY_KEY", () => {
  const buildScript = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    "vercel-build.mjs"
  );
  for (const keyVal of [undefined, "", "   "]) {
    const env = { PATH: process.env.PATH ?? "", VERCEL_ENV: "production" };
    if (keyVal !== undefined) env.CONVEX_DEPLOY_KEY = keyVal;
    const result = spawnSync(process.execPath, [buildScript], {
      env,
      encoding: "utf8",
      shell: false
    });
    assert.notEqual(result.status, 0);
    assert.match(
      result.stderr,
      /Refusing Vercel production build without CONVEX_DEPLOY_KEY/
    );
  }
});

test("list-import.ts parses CSV/TSV, Google Takeout, neurips CSV, headerless lines, and enforces MAX_IMPORT_ITEMS", () => {
  // RFC-4180 quotes, commas, escaped quotes, newlines inside quotes, UTF-8 BOM
  const bomCsv =
    '\uFEFFName,Neighborhood,Note\n"Cafe ""Uno"", CBD",Sydney CBD,"Great coffee,\nand flaky ""croissants"""\n';
  const rfcRows = parseCsvRows(bomCsv);
  assert.equal(rfcRows.length, 2);
  assert.equal(rfcRows[1][0], 'Cafe "Uno", CBD');
  assert.match(rfcRows[1][2], /Great coffee,\nand flaky "croissants"/);

  // TSV support
  const tsvBundle = parseCsvImport(
    "Name\tSuburb\tCuisine\nSingle O\tSurry Hills\tCoffee & Brunch\n"
  );
  assert.equal(tsvBundle.items.length, 1);
  assert.equal(tsvBundle.items[0].name, "Single O");
  assert.equal(tsvBundle.items[0].neighborhood, "Surry Hills");

  // Google Takeout Saved CSV (with http://maps.google.com upgrade and Note + Comment)
  const takeoutCsv = [
    "Title,Note,URL,Tags,Comment",
    'Bistecca,Book early,"http://maps.google.com/maps/place/Bistecca/@-33.86415,151.2078,17z",Steak,Must try T-bone'
  ].join("\n");
  const takeout = parseCsvImport(takeoutCsv);
  assert.equal(takeout.detectedFormat, "google_takeout_csv");
  assert.equal(takeout.items.length, 1);
  assert.equal(takeout.items[0].sourcePlatform, "google_maps");
  assert.equal(
    takeout.items[0].sourceUrl,
    "https://maps.google.com/maps/place/Bistecca/@-33.86415,151.2078,17z"
  );
  assert.equal(takeout.items[0].lat, -33.86415);
  assert.equal(takeout.items[0].lng, 151.2078);
  assert.match(takeout.items[0].note || "", /Book early.*Must try T-bone/);

  // neurips_2026_sydney_food.csv format
  const atlasCsv = [
    "Name,Tier,Top 10 Rank,Citations,Category,Neighborhood,Address,Latitude,Longitude,Distance from ICC (km),Transit from ICC,Must-Order & Tips,Cited By (X),Google Maps Link,Directions from ICC (Google Maps)",
    'Edition Roasters,Top 10 (#03),3,5,Coffee & Cafes,Haymarket,"60 Darling Dr, Haymarket",-33.877916,151.200466,0.31,5m walk,Opens 8am,@odyzhou,https://www.google.com/maps/search/?api=1&query=-33.877916,151.200466,https://www.google.com/maps/dir/'
  ].join("\n");
  const atlasParsed = parseCsvImport(atlasCsv);
  assert.equal(atlasParsed.items.length, 1);
  assert.equal(atlasParsed.items[0].name, "Edition Roasters");
  assert.equal(atlasParsed.items[0].lat, -33.877916);
  assert.equal(atlasParsed.items[0].note, "Opens 8am");

  // Headerless paste lines
  const loose = parseCsvImport(
    "https://www.google.com/maps/place/Firedoor/@-33.881561,151.209892 - Firedoor\nCairo Takeaway, Newtown, Falafel\n"
  );
  assert.equal(loose.items.length, 2);
  assert.equal(loose.items[0].name, "Firedoor");
  assert.equal(loose.items[0].sourcePlatform, "google_maps");
  assert.equal(loose.items[1].name, "Cairo Takeaway");
  assert.equal(loose.items[1].neighborhood, "Newtown");

  // Enforce MAX_IMPORT_ITEMS truncation
  const bigLines = ["Name"];
  for (let i = 0; i < MAX_IMPORT_ITEMS + 25; i += 1) {
    bigLines.push(`Spot ${i}`);
  }
  const truncated = parseCsvImport(bigLines.join("\n"));
  assert.equal(truncated.items.length, MAX_IMPORT_ITEMS);
  assert.equal(truncated.truncatedCount, 25);
});

test("list-import.ts parses KML, GeoJSON/Takeout JSON, Instagram exports, and TikTok exports", () => {
  // KML with CDATA HTML and ExtendedData
  const kml = `<?xml version="1.0" encoding="UTF-8"?>
  <kml><Document><name>Sydney Bites</name>
    <Placemark>
      <name><![CDATA[Ho Jiak & Co]]></name>
      <description><![CDATA[<p>Char koay teow<br/>Must order</p>]]></description>
      <ExtendedData><Data name="neighborhood"><value>Haymarket</value></Data></ExtendedData>
      <Point><coordinates>151.203676,-33.879300,0</coordinates></Point>
    </Placemark>
  </Document></kml>`;
  const kmlBundle = parseKmlImport(kml);
  assert.equal(kmlBundle.suggestedTitle, "Sydney Bites");
  assert.equal(kmlBundle.items.length, 1);
  assert.equal(kmlBundle.items[0].name, "Ho Jiak & Co");
  assert.equal(kmlBundle.items[0].lat, -33.8793);
  assert.equal(kmlBundle.items[0].lng, 151.203676);
  assert.equal(kmlBundle.items[0].neighborhood, "Haymarket");
  assert.equal(kmlBundle.items[0].note, "Char koay teow Must order");

  // Google Takeout GeoJSON Saved Places.json (ignores [0,0] geometry, uses Location fallback)
  const takeoutJson = JSON.stringify({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [0, 0] },
        properties: {
          Title: "Ragazzi Wine and Pasta",
          "Google Maps URL": "http://maps.google.com/?cid=123",
          Location: {
            Address: "2-6 Angel Pl, Sydney NSW",
            "Geo Coordinates": { Latitude: -33.86695, Longitude: 151.20842 }
          },
          Comment: "Hand-rolled pasta"
        }
      }
    ]
  });
  const gj = parseJsonImport(takeoutJson);
  assert.equal(gj.detectedFormat, "google_takeout_json");
  assert.equal(gj.items.length, 1);
  assert.equal(gj.items[0].lat, -33.86695);
  assert.equal(gj.items[0].lng, 151.20842);
  assert.equal(gj.items[0].sourceUrl, "https://maps.google.com/?cid=123");

  // Instagram saved_collections.json + saved_posts.json + HTML
  const igCollections = JSON.stringify({
    saved_saved_collections: [
      { string_map_data: { Name: { value: "Sydney Eats" } } },
      {
        title: "ragazziwineandpasta",
        string_map_data: {
          "Saved on": { href: "https://www.instagram.com/reel/C5YyXcuxKHM/" }
        }
      }
    ]
  });
  const igColParsed = parseJsonImport(igCollections);
  assert.equal(igColParsed.detectedFormat, "instagram_saved_collections");
  assert.deepEqual(igColParsed.collections, ["Sydney Eats"]);
  assert.equal(igColParsed.suggestedTitle, "Sydney Eats");
  assert.equal(igColParsed.items[0].instagramHandle, "ragazziwineandpasta");
  assert.equal(igColParsed.items[0].collectionName, "Sydney Eats");

  const igPosts = JSON.stringify({
    saved_saved_media: [
      {
        title: "singleosydney",
        string_map_data: {
          "Saved on": { href: "https://www.instagram.com/p/AbCdEf123/" }
        }
      }
    ]
  });
  assert.equal(parseJsonImport(igPosts).items[0].instagramHandle, "singleosydney");

  const igHtml = `<a href="https://www.instagram.com/reel/C5YyXcuxKHM/">Bistecca</a>`;
  const igHtmlParsed = parseInstagramHtmlImport(igHtml);
  assert.equal(igHtmlParsed.items.length, 1);
  assert.equal(igHtmlParsed.items[0].name, "Bistecca");
  assert.equal(
    igHtmlParsed.items[0].sourceUrl,
    "https://www.instagram.com/reel/C5YyXcuxKHM/"
  );

  // TikTok user_data_tiktok.json + Favorite Videos.txt + batch text
  const ttJson = JSON.stringify({
    Activity: {
      "Favorite Videos": {
        FavoriteVideoList: [
          {
            Date: "2026-11-20",
            Link: "https://www.tiktokv.com/share/video/7456123456789012345/"
          }
        ]
      }
    }
  });
  const ttJsonParsed = parseJsonImport(ttJson);
  assert.equal(ttJsonParsed.detectedFormat, "tiktok_export_json");
  assert.equal(ttJsonParsed.items.length, 1);
  assert.equal(
    ttJsonParsed.items[0].sourceUrl,
    "https://www.tiktok.com/@tiktok/video/7456123456789012345"
  );

  const ttTxt =
    "Date: 2026-11-20 12:00:00\nLink: https://www.tiktok.com/@food/video/7456123456789012345\n";
  const ttTxtParsed = parseImportedFileContent("Favorite Videos.txt", ttTxt);
  assert.equal(ttTxtParsed.detectedFormat, "tiktok_export_txt");
  assert.equal(ttTxtParsed.items.length, 1);

  const ttBatch = parseTikTokBatchText(
    "https://www.tiktok.com/@creator/video/7456123456789012345 - Ho Jiak Haymarket\nhttps://evil.example/video/123"
  );
  assert.equal(ttBatch.entries.length, 1);
  assert.equal(ttBatch.entries[0].hint, "Ho Jiak Haymarket");
  assert.equal(ttBatch.warnings.length, 1);

  const igBatch = parseInstagramBatchText(
    "@ragazziwineandpasta - Ragazzi Wine and Pasta\nhttps://www.instagram.com/reel/C5YyXcuxKHM/ - Bistecca"
  );
  assert.equal(igBatch.items.length, 2);
});

test("list-import.ts validates Google Maps & TikTok URLs and rejects unsafe schemes/hosts", () => {
  // Exact !3d!4d prioritized over viewport /@
  const exactUrl =
    "https://www.google.com/maps/place/Single+O/@-33.870000,151.200000,15z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d-33.88118!4d151.209681";
  const coords = extractCoordsFromGoogleMapsUrl(exactUrl);
  assert.deepEqual(coords, { lat: -33.88118, lng: 151.209681 });

  const placeParsed = parseGoogleMapsUrl(exactUrl);
  assert.equal(placeParsed?.kind, "place");
  assert.equal(placeParsed?.placeName, "Single O");

  const myMaps = parseGoogleMapsUrl(
    "https://www.google.com/maps/d/edit?mid=1AbCdEfGhIjKlMnOpQr&usp=sharing"
  );
  assert.equal(myMaps?.kind, "mymaps");
  assert.equal(
    myMaps?.kmlUrl,
    "https://www.google.com/maps/d/kml?mid=1AbCdEfGhIjKlMnOpQr&forcekml=1"
  );

  const sharedList = parseGoogleMapsUrl(
    "https://www.google.com/maps/placelists/list/AbCdEf123456"
  );
  assert.equal(sharedList?.kind, "shared_list");

  assert.equal(parseGoogleMapsUrl("javascript:alert(1)//google.com/maps"), null);
  assert.equal(parseGoogleMapsUrl("https://evil.example/maps/place/Test"), null);
  assert.equal(parseGoogleMapsUrl("https://user:pass@www.google.com/maps/place/Test"), null);
  assert.equal(parseGoogleMapsUrl("https://goo.gl/not-maps"), null);

  const ttCol = parseTikTokImportUrl(
    "https://www.tiktok.com/@foodie/collection/sydney-coffee-7400000000000000000"
  );
  assert.equal(ttCol?.kind, "collection");
  assert.equal(ttCol?.collectionTitle, "sydney coffee");

  assert.equal(parseTikTokImportUrl("https://evil.example/@a/video/123456789012"), null);
  assert.equal(parseTikTokImportUrl("javascript:alert(1)//tiktok.com"), null);
  assert.equal(parseTikTokImportUrl("https://user:pass@www.tiktok.com/@a/video/123456789012"), null);
});

test("list-import.ts matches Sydney Atlas venues accurately without short-name false positives", () => {
  const sampleVenues = [
    {
      id: "single-o",
      name: "Single O",
      canonical_name: "Single O",
      neighborhood: "Surry Hills",
      tier: "top10",
      lat: -33.88118,
      lng: 151.209681,
      instagram_handle: "singleo"
    },
    {
      id: "cafe-sydney",
      name: "Cafe Sydney",
      canonical_name: "Cafe Sydney",
      neighborhood: "Circular Quay",
      tier: "curated",
      lat: -33.8617,
      lng: 151.2108,
      instagram_handle: "cafesydney"
    },
    {
      id: "ho-jiak-haymarket",
      name: "Ho Jiak Haymarket",
      canonical_name: "Ho Jiak Haymarket",
      neighborhood: "Haymarket",
      tier: "top10",
      lat: -33.8793,
      lng: 151.203676,
      instagram_handle: "hojiak.haymarket"
    },
    {
      id: "icc-sydney",
      name: "ICC Sydney",
      canonical_name: "ICC Sydney",
      neighborhood: "Darling Harbour",
      tier: "hq",
      lat: -33.8752,
      lng: 151.1997
    }
  ];

  // Exact, handle, fuzzy, and GPS proximity matches
  assert.equal(
    matchPlaceToAtlas({ name: "single o" }, sampleVenues)?.venue.id,
    "single-o"
  );
  assert.equal(
    matchPlaceToAtlas({ name: "Random Caption", instagramHandle: "@singleo" }, sampleVenues)?.venue.id,
    "single-o"
  );
  assert.equal(
    matchPlaceToAtlas({ name: "Single O Surry Hills" }, sampleVenues)?.venue.id,
    "single-o"
  );
  assert.equal(
    matchPlaceToAtlas(
      { name: "Pin near Haymarket", lat: -33.87931, lng: 151.20368 },
      sampleVenues
    )?.venue.id,
    "ho-jiak-haymarket"
  );

  // Short generic strings & HQ must never match
  assert.equal(matchPlaceToAtlas({ name: "Cafe" }, sampleVenues), null);
  assert.equal(matchPlaceToAtlas({ name: "ICC Sydney" }, sampleVenues), null);

  // Multi-venue TikTok roundup extraction
  const hits = extractAtlasMentionsFromText(
    "Sydney food day: started at @singleo then dinner at Ho Jiak Haymarket!",
    sampleVenues
  );
  assert.deepEqual(
    hits.map((h) => h.id),
    ["single-o", "ho-jiak-haymarket"]
  );
});

test("convex/validation.ts validates customPlaces, sanitizes list source URLs, and supports allowEmpty on validateVenueIds", () => {
  assert.deepEqual(validateVenueIds([], 100, true), []);
  assert.throws(() => validateVenueIds([], 100, false), /at least one venue/i);

  assert.equal(
    sanitizeListPlaceSourceUrl("http://maps.google.com/?cid=999"),
    "https://maps.google.com/?cid=999"
  );
  assert.equal(
    sanitizeListPlaceSourceUrl("http://www.google.com/maps/place/Single+O"),
    "https://www.google.com/maps/place/Single+O"
  );
  assert.equal(sanitizeListPlaceSourceUrl("javascript:alert(1)"), undefined);
  assert.equal(sanitizeListPlaceSourceUrl("https://evil.example/track"), undefined);
  assert.equal(
    sanitizeListPlaceSourceUrl("https://user:pass@www.google.com/maps"),
    undefined
  );

  const places = validateCustomPlaces([
    {
      id: "p1",
      name: "Ragazzi Wine and Pasta",
      lat: -33.86695,
      lng: 151.20842,
      sourceUrl: "http://maps.google.com/maps/place/Ragazzi",
      sourcePlatform: "google_maps"
    },
    {
      id: "p2",
      name: "  ragazzi wine and pasta ",
      lat: 0,
      lng: 0
    },
    {
      id: "p3",
      name: "Cairo Takeaway",
      lat: Number.NaN,
      lng: 151.17,
      sourceUrl: "javascript:alert(1)",
      sourcePlatform: "tiktok"
    },
    {
      id: "p4",
      name: "ZeroIsland",
      lat: 0,
      lng: 0,
      sourcePlatform: "csv"
    }
  ]);

  assert.equal(places.length, 3);
  assert.equal(places[0].sourceUrl, "https://maps.google.com/maps/place/Ragazzi");
  assert.equal(places[1].name, "Cairo Takeaway");
  assert.equal(places[1].lat, undefined);
  assert.equal(places[1].lng, undefined);
  assert.equal(places[1].sourceUrl, undefined);
  assert.equal(places[2].lat, undefined);
  assert.equal(places[2].lng, undefined);
});

test("src/app/api/import-list/route.ts maintains SSRF, rate-limit, and bounded-input invariants", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const routeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "import-list", "route.ts"),
    "utf8"
  );

  assert.match(routeSrc, /checkRateLimitDistributed\(/);
  assert.match(routeSrc, /requestDeadline/);
  assert.match(routeSrc, /allowedHostCheck:\s*isAllowedGoogleMapsRedirectHost/);
  assert.match(routeSrc, /allowedHostCheck:\s*isAllowedTikTokRedirectHost/);
  assert.match(routeSrc, /sanitizeTikTokThumbnailUrl\(/);
  assert.match(routeSrc, /redirect:\s*"error"/);
  assert.match(routeSrc, /readRequestTextBounded\(/);
  assert.match(routeSrc, /safeFetchPublicText\(/);
  assert.match(routeSrc, /parseGoogleMapsUrl\(resp\.finalUrl\)/);
  assert.match(routeSrc, /parseTikTokImportUrl\(colResp\.finalUrl\)/);

  // Every direct fetch() call must target only hardcoded Photon / TikTok / YouTube oEmbed API hosts
  const directFetches = Array.from(routeSrc.matchAll(/\bfetch\(\s*([^,\n]+)/g)).map(
    (m) => m[1]
  );
  assert.ok(directFetches.length >= 2);
  for (const arg of directFetches) {
    assert.ok(
      arg.includes("https://photon.komoot.io/api/") ||
        arg.includes("https://www.tiktok.com/oembed?") ||
        arg.includes("https://www.youtube.com/oembed?"),
      `Unexpected direct fetch target in import-list route: ${arg}`
    );
  }
});

test("list-export.ts builds escaped KML, formula-safe CSV, multi-stop Google Maps routes, and safe filenames", () => {
  const venueMap = new Map([
    [
      "single-o",
      {
        id: "single-o",
        name: "Single O",
        cuisine: "Coffee & Brunch",
        category: "Coffee & Brunch",
        neighborhood: "Surry Hills",
        address: "60-64 Reservoir St, Surry Hills NSW 2010",
        lat: -33.88118,
        lng: 151.209681,
        tips: "Banana bread espresso",
        urls: {
          google_maps_exact:
            "https://www.google.com/maps/search/?api=1&query=-33.881180,151.209681",
          directions_from_here:
            "https://www.google.com/maps/dir/?api=1&destination=-33.881180,151.209681&travelmode=walking"
        }
      }
    ]
  ]);

  const resolved = resolveListExportPlaces(
    ["single-o", "single-o", "missing-id"],
    [
      {
        id: "custom-xss",
        name: "Evil <script>Bistro</script> ]]>",
        neighborhood: "CBD",
        address: "100 George St, Sydney",
        note: '=HYPERLINK("http://evil.example","Click")'
      },
      {
        id: "custom-pinned",
        name: "Ragazzi Wine and Pasta",
        neighborhood: "CBD",
        address: "2-6 Angel Pl, Sydney",
        lat: -33.86695,
        lng: 151.20842,
        note: "+1 must try pasta"
      }
    ],
    venueMap
  );
  assert.equal(resolved.places.length, 3);
  assert.equal(resolved.pinnedCount, 2);
  assert.equal(resolved.unpinnedCount, 1);

  const kml = buildListKml(
    "Sydney <Top> Picks",
    "Desc ]]> break",
    "@tester",
    resolved.places
  );
  assert.match(kml, /<kml xmlns="http:\/\/www\.opengis\.net\/kml\/2\.2">/);
  assert.match(kml, /&lt;script&gt;Bistro&lt;\/script&gt;/);
  assert.doesNotMatch(kml, /<script>Bistro<\/script>/);
  assert.equal(escapeCdata("foo ]]> bar"), "foo ]]]]><![CDATA[> bar");
  assert.match(kml, /\]\]&gt;/);
  assert.match(kml, /<coordinates>151\.209681,-33\.881180,0<\/coordinates>/);
  assert.match(kml, /<address>100 George St, Sydney<\/address>/);

  // Formula-injection neutralization while keeping negative numeric coordinates raw
  assert.equal(neutralizeCsvCell(-33.88118), "-33.88118");
  assert.equal(neutralizeCsvCell("=SUM(A1)"), "'=SUM(A1)");
  assert.equal(neutralizeCsvCell("+cmd"), "'+cmd");
  assert.equal(neutralizeCsvCell("@import"), "'@import");
  assert.equal(neutralizeCsvCell("-1+1"), "'-1+1");

  const csv = buildListCsv(resolved.places);
  assert.ok(csv.startsWith("\uFEFFName,Category,Neighborhood,Address,Latitude,Longitude,Note"));
  assert.match(csv, /,-33\.88118,151\.209681,/);
  assert.match(csv, /"'=HYPERLINK\(""http:\/\/evil\.example"",""Click""\)"/);
  assert.match(csv, /'\+1 must try pasta/);

  // Route URL generation (0, 1, 2..11, >11 places)
  assert.equal(buildGoogleMapsRouteUrl([]).url, null);
  const oneRoute = buildGoogleMapsRouteUrl([resolved.places[0]]);
  assert.equal(oneRoute.includedCount, 1);
  assert.equal(oneRoute.url, resolved.places[0].googleMapsUrl);

  const manyPlaces = Array.from({ length: 14 }, (_, idx) => ({
    ...resolved.places[0],
    id: `p-${idx}`,
    name: `Spot ${idx}`,
    lat: -33.88 - idx * 0.001,
    lng: 151.2 + idx * 0.001
  }));
  const multiRoute = buildGoogleMapsRouteUrl(manyPlaces);
  assert.equal(multiRoute.includedCount, 11);
  assert.equal(multiRoute.totalCount, 14);
  assert.ok(multiRoute.url?.includes("waypoints="));

  assert.equal(sanitizeExportFilename("  My Top 10! (CBD) ", "kml"), "my-top-10-cbd.kml");
  assert.equal(sanitizeExportFilename("!!!", "csv"), "wheresgood-list.csv");
  assert.match(
    buildGoogleMapsLinksText("My List", "@pat", resolved.places),
    /1\. Single O \(Surry Hills\) — https:\/\/www\.google\.com\/maps/
  );
});

test("convex/validation.ts & convex/social.ts enforce Google Maps export tracking invariants", () => {
  assert.equal(KNOWN_SEED_LIST_KEYS.has("seed-icc-walk"), true);
  assert.equal(KNOWN_SEED_LIST_KEYS.has("seed-steak-jazz"), true);
  assert.equal(validateListExportFormat("kml"), "kml");
  assert.equal(validateListExportFormat("google_maps_route"), "google_maps_route");
  assert.throws(() => validateListExportFormat("exe"), /Unsupported list export format/i);

  assert.equal(sanitizeClientExportKey("sess_12345678"), "sess_12345678");
  assert.equal(sanitizeClientExportKey("short"), "global");
  assert.equal(sanitizeClientExportKey("bad\nkey!!"), "global");

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );
  const venuesSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "venues.ts"),
    "utf8"
  );
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );

  // Server-derived title & spot count, private list ownership/collaborator guard, rate limits, zero PII stats
  assert.match(socialSrc, /export const recordListExport = mutation\(/);
  assert.match(
    socialSrc,
    /!doc\.isPublic && doc\.userId !== authUserId[\s\S]*?listCollaborators[\s\S]*?if \(!collabRow\)/
  );
  assert.match(socialSrc, /serverTitle = doc\.title/);
  assert.match(socialSrc, /by_exporter_exportedAt/);
  assert.match(socialSrc, /by_listKey_exportedAt/);
  assert.match(socialSrc, /by_exportedAt/);

  const statsMatch = socialSrc.match(
    /export const listExportStats = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(statsMatch, "listExportStats query must exist");
  assert.doesNotMatch(statsMatch[1], /\bexportedByUserId\b/);
  assert.doesNotMatch(statsMatch[1], /\bexporterKey\b/);

  // Existing venues click-telemetry must remain internal-only
  assert.match(venuesSrc, /export const recordClickEvent = internalMutation\(/);
  assert.doesNotMatch(bridgeSrc, /recordClickEvent/);

  // Export tracking storage keys purged on sign-out
  assert.match(appSrc, /"wg_list_exports"/);
  assert.match(appSrc, /"wg_export_history"/);
  assert.match(appSrc, /setLocalListExportStats\(\{\}\)/);
  assert.match(appSrc, /setLocalExportHistory\(\[\]\)/);
});

test("convex/validation.ts & convex/social.ts harden profile socials, researchTrack, leaveTableDrop, and upsertTableMatchState", () => {
  assert.ok(NEURIPS_RESEARCH_TRACKS.includes("RL & Agents"));
  assert.equal(validateResearchTrack("RL & Agents"), "RL & Agents");
  assert.equal(validateResearchTrack("javascript:alert(1)"), undefined);
  assert.equal(validateResearchTrack("Untrusted Custom Track"), undefined);

  const sanitized = sanitizeProfileSocials({
    affiliation: "  Mila\nMontreal  ",
    researchTrack: "LLM Safety & Alignment",
    xHandle: "https://x.com/alice_ai?s=20",
    scholarUrl: "https://scholar.google.com/citations?user=alice",
    githubUrl: "@alice-ml",
    linkedinUrl: "/in/alice-ml",
    websiteUrl: "https://alice.ai"
  });
  assert.deepEqual(sanitized, {
    affiliation: "Mila Montreal",
    researchTrack: "LLM Safety & Alignment",
    xHandle: "@alice_ai",
    scholarUrl: "https://scholar.google.com/citations?user=alice",
    githubUrl: "https://github.com/alice-ml",
    linkedinUrl: "https://www.linkedin.com/in/alice-ml",
    websiteUrl: "https://alice.ai/"
  });

  // Block dangerous schemes, credentials, loopback/metadata/private IPs, and host spoofing
  assert.equal(
    sanitizeProfileSocials({
      scholarUrl: "javascript:alert(1)",
      websiteUrl: "http://169.254.169.254/latest/meta-data/",
      githubUrl: "https://evil.com/octocat",
      linkedinUrl: "https://user:pass@linkedin.com/in/alice",
      xHandle: "https://evil.com/alice"
    }),
    undefined
  );
  assert.equal(
    sanitizeProfileSocials({ websiteUrl: "http://127.0.0.1:8080/admin" }),
    undefined
  );
  assert.equal(
    sanitizeProfileSocials({ websiteUrl: "https://localhost./profile" }),
    undefined
  );

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );

  const extractExport = (name) =>
    socialSrc.match(
      new RegExp(`export const ${name} = mutation\\(\\{[\\s\\S]*?\\n\\}\\);`)
    )?.[0] ?? "";

  // leaveTableDrop must require authenticated user and exact creator ownership
  const leaveBlock = extractExport("leaveTableDrop");
  assert.match(
    leaveBlock,
    /getActiveAuthUserId\(ctx\)[\s\S]*?if \(!userId\)[\s\S]*?if \(!existing\.userId \|\| existing\.userId !== userId\)/
  );

  // joinTableDrop must derive savedVenueIds/triedVenueIds server-side from savedPlaces/triedPlaces
  const joinBlock = extractExport("joinTableDrop");
  assert.match(
    joinBlock,
    /getActiveAuthUserId\(ctx\)[\s\S]*?sanitizeProfileSocials\([\s\S]*?\.query\("savedPlaces"\)[\s\S]*?\.query\("triedPlaces"\)[\s\S]*?CLAIMABLE_VENUE_IDS\.has\(id\)/
  );

  // upsertTableMatchState must require auth, by_timeWindow lookup, and delegate to computeNextTableMatchState
  const matchStateBlock = extractExport("upsertTableMatchState");
  assert.match(
    matchStateBlock,
    /getActiveAuthUserId\(ctx\)[\s\S]*?\.withIndex\("by_timeWindow"[\s\S]*?computeNextTableMatchState\(/
  );

  // Also verify schema has tableMatches.captainUserId and by_timeWindow index
  const schemaSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "schema.ts"),
    "utf8"
  );
  assert.match(
    schemaSrc,
    /tableMatches:\s*defineTable\(\{[\s\S]*?captainUserId:\s*v\.optional\(v\.id\("users"\)\)[\s\S]*?\.index\("by_timeWindow",\s*\["timeWindow"\]\)/
  );

  // Multi-user execution checks on computeNextTableMatchState & isDropCompatibleWithSeed
  const slot = "Tue Dec 8 · 7:00 PM Dinner Drop";
  const seedDrop = {
    _id: "drop-seed",
    timeWindow: slot,
    area: "Haymarket / Chinatown / Ultimo",
    lookingFor: "Casual research chat (no pitch decks)",
    preferredCuisines: ["Malaysian & SE Asian", "Chinese & Cantonese"],
    groupSize: 4,
    budgetTier: "$$",
    dietary: "No restrictions",
    firstTableOptIn: true,
    researchTrack: "RL & Agents"
  };
  const compatBobDrop = {
    ...seedDrop,
    _id: "drop-bob"
  };
  const compatCaraDrop = { ...seedDrop, _id: "drop-cara" };
  const compatDanDrop = { ...seedDrop, _id: "drop-dan" };
  const compatEveDrop = { ...seedDrop, _id: "drop-eve" };
  const incompatBudgetDrop = {
    ...seedDrop,
    _id: "drop-waitlist",
    budgetTier: "$"
  };
  const incompatLuxDrop = {
    ...seedDrop,
    _id: "drop-lux",
    area: "Bondi / Coogee / Eastern Suburbs",
    preferredCuisines: ["Modern Australian"],
    lookingFor: "Quiet 1-on-1 specialty coffee",
    budgetTier: "$$$",
    dietary: "Halal",
    firstTableOptIn: false
  };
  assert.equal(isDropCompatibleWithSeed(compatBobDrop, seedDrop), true);
  assert.equal(isDropCompatibleWithSeed(incompatLuxDrop, seedDrop), false);
  // $ vs $$$ hard budget mismatch
  assert.equal(
    isDropCompatibleWithSeed(incompatBudgetDrop, {
      ...seedDrop,
      budgetTier: "$$$"
    }),
    false
  );

  const matchKey = `${slot}::drop-seed`;
  // 1. Seed user claims captaincy and books venue
  const tableV1 = computeNextTableMatchState({
    userId: "user_alice",
    callerName: "Alice",
    callerHandle: "@alice",
    myDrop: seedDrop,
    seedRow: seedDrop,
    matchKey,
    timeWindow: slot,
    sameWindowMatches: [],
    existing: null,
    args: {
      venueId: "chat-thai-haymarket",
      captainHandle: "@alice",
      bookingStatus: "booked",
      bookingNote: "Table under Alice",
      revealedEarly: true,
      confirmations: [
        { profileId: "drop-seed", status: "confirmed", updatedAt: 1000 }
      ],
      messages: [
        {
          id: "client-1",
          authorName: "Spoof",
          authorHandle: "@spoof",
          text: "See you at 7pm!",
          createdAt: 1000
        }
      ]
    },
    now: 2000
  });
  assert.equal(tableV1.captainUserId, "user_alice");
  assert.equal(tableV1.captainHandle, "@alice");
  assert.equal(tableV1.bookingStatus, "booked");
  assert.equal(tableV1.messages[0].authorHandle, "@alice");

  // (a) Incompatible waiting-pool user rejected
  assert.throws(
    () =>
      computeNextTableMatchState({
        userId: "user_mallory",
        callerName: "Mallory",
        callerHandle: "@mallory",
        myDrop: incompatLuxDrop,
        seedRow: seedDrop,
        matchKey,
        timeWindow: slot,
        sameWindowMatches: [tableV1],
        existing: tableV1,
        args: {
          venueId: "mr-wong",
          captainHandle: "@mallory",
          bookingStatus: "unbooked",
          revealedEarly: true,
          confirmations: [
            { profileId: "drop-lux", status: "confirmed", updatedAt: 2100 }
          ],
          messages: []
        },
        now: 2100
      }),
    /not compatible/i
  );

  // (b) Compatible user already active on another table in the same slot rejected
  assert.throws(
    () =>
      computeNextTableMatchState({
        userId: "user_bob",
        callerName: "Bob",
        callerHandle: "@bob",
        myDrop: compatBobDrop,
        seedRow: seedDrop,
        matchKey,
        timeWindow: slot,
        sameWindowMatches: [
          tableV1,
          {
            matchKey: `${slot}::drop-other`,
            timeWindow: slot,
            bookingStatus: "unbooked",
            revealedEarly: false,
            confirmations: [
              { profileId: "drop-bob", status: "confirmed", updatedAt: 1500 }
            ],
            messages: []
          }
        ],
        existing: tableV1,
        args: {
          bookingStatus: "unbooked",
          revealedEarly: false,
          confirmations: [
            { profileId: "drop-bob", status: "confirmed", updatedAt: 2200 }
          ],
          messages: []
        },
        now: 2200
      }),
    /already active on another matched table/i
  );

  // (f) Non-captain user with colliding @alice callerHandle cannot revoke captaincy or alter booking
  const tableV2 = computeNextTableMatchState({
    userId: "user_bob",
    callerName: "Alice",
    callerHandle: "@alice",
    myDrop: compatBobDrop,
    seedRow: seedDrop,
    matchKey,
    timeWindow: slot,
    sameWindowMatches: [tableV1],
    existing: tableV1,
    args: {
      venueId: "chat-thai-haymarket",
      captainHandle: undefined,
      bookingStatus: "unbooked",
      bookingNote: "HIJACKED",
      revealedEarly: true,
      confirmations: [
        { profileId: "drop-bob", status: "confirmed", updatedAt: 2300 }
      ],
      messages: []
    },
    now: 2300
  });
  assert.equal(tableV2.captainUserId, "user_alice");
  assert.equal(tableV2.captainHandle, "@alice");
  assert.equal(tableV2.bookingStatus, "booked");
  assert.equal(tableV2.bookingNote, "Table under Alice");

  // (c) Full table (4 seats filled: seed + bob + cara + dan) rejects compatible 5th newcomer eve
  const fullTable = {
    ...tableV2,
    confirmations: [
      { profileId: "drop-seed", status: "confirmed", updatedAt: 1000 },
      { profileId: "drop-bob", status: "confirmed", updatedAt: 2300 },
      { profileId: "drop-cara", status: "confirmed", updatedAt: 2400 },
      { profileId: "drop-dan", status: "pending", updatedAt: 2500 }
    ]
  };
  assert.throws(
    () =>
      computeNextTableMatchState({
        userId: "user_eve",
        callerName: "Eve",
        callerHandle: "@eve",
        myDrop: compatEveDrop,
        seedRow: seedDrop,
        matchKey,
        timeWindow: slot,
        sameWindowMatches: [fullTable],
        existing: fullTable,
        args: {
          bookingStatus: "unbooked",
          revealedEarly: false,
          confirmations: [
            { profileId: "drop-eve", status: "confirmed", updatedAt: 2600 }
          ],
          messages: []
        },
        now: 2600
      }),
    /already full/i
  );

  // (e) Declining call cannot post chat and preserves existing venueId/booking/reveal verbatim
  assert.throws(
    () =>
      computeNextTableMatchState({
        userId: "user_bob",
        callerName: "Bob",
        callerHandle: "@bob",
        myDrop: compatBobDrop,
        seedRow: seedDrop,
        matchKey,
        timeWindow: slot,
        sameWindowMatches: [fullTable],
        existing: fullTable,
        args: {
          bookingStatus: "unbooked",
          revealedEarly: false,
          confirmations: [
            { profileId: "drop-bob", status: "declined", updatedAt: 2700 }
          ],
          messages: [
            {
              id: "msg-bad",
              authorName: "Bob",
              authorHandle: "@bob",
              text: "Leaving now!",
              createdAt: 2700
            }
          ]
        },
        now: 2700
      }),
    /declined.*chat/i
  );

  const afterBobDecline = computeNextTableMatchState({
    userId: "user_bob",
    callerName: "Bob",
    callerHandle: "@bob",
    myDrop: compatBobDrop,
    seedRow: seedDrop,
    matchKey,
    timeWindow: slot,
    sameWindowMatches: [
      { ...tableV2, revealedEarly: false, venueId: "chat-thai-haymarket" }
    ],
    existing: { ...tableV2, revealedEarly: false, venueId: "chat-thai-haymarket" },
    args: {
      venueId: "auvers-haymarket",
      bookingStatus: "unbooked",
      bookingNote: "tampered",
      revealedEarly: true,
      confirmations: [
        { profileId: "drop-bob", status: "declined", updatedAt: 2750 }
      ],
      messages: []
    },
    now: 2750
  });
  assert.equal(afterBobDecline.venueId, "chat-thai-haymarket");
  assert.equal(afterBobDecline.revealedEarly, false);
  assert.equal(afterBobDecline.bookingStatus, "booked");
  assert.equal(afterBobDecline.bookingNote, "Table under Alice");
  assert.equal(afterBobDecline.captainUserId, "user_alice");

  // (d) Previously declined user cannot un-decline, mutate venue/reveal/booking, or post chat
  assert.throws(
    () =>
      computeNextTableMatchState({
        userId: "user_bob",
        callerName: "Bob",
        callerHandle: "@bob",
        myDrop: compatBobDrop,
        seedRow: seedDrop,
        matchKey,
        timeWindow: slot,
        sameWindowMatches: [afterBobDecline],
        existing: afterBobDecline,
        args: {
          bookingStatus: "booked",
          revealedEarly: true,
          confirmations: [
            { profileId: "drop-bob", status: "confirmed", updatedAt: 2800 }
          ],
          messages: [
            {
              id: "msg-ndecline",
              authorName: "Bob",
              authorHandle: "@bob",
              text: "I am back",
              createdAt: 2800
            }
          ]
        },
        now: 2800
      }),
    /declined this table/i
  );

  // (g) Newcomer omitting myDropId in args.confirmations still gets persisted as pending and counts toward targetCap
  const threeSeatTable = {
    ...tableV2,
    confirmations: [
      { profileId: "drop-seed", status: "confirmed", updatedAt: 1000 },
      { profileId: "drop-bob", status: "confirmed", updatedAt: 2300 },
      { profileId: "drop-cara", status: "confirmed", updatedAt: 2400 }
    ]
  };
  const fourSeatAfterEmptyArgs = computeNextTableMatchState({
    userId: "user_dan",
    callerName: "Dan",
    callerHandle: "@dan",
    myDrop: compatDanDrop,
    seedRow: seedDrop,
    matchKey,
    timeWindow: slot,
    sameWindowMatches: [threeSeatTable],
    existing: threeSeatTable,
    args: {
      bookingStatus: "unbooked",
      revealedEarly: false,
      confirmations: [],
      messages: []
    },
    now: 2900
  });
  assert.equal(
    fourSeatAfterEmptyArgs.confirmations.find((c) => c.profileId === "drop-dan")?.status,
    "pending"
  );
  assert.throws(
    () =>
      computeNextTableMatchState({
        userId: "user_eve",
        callerName: "Eve",
        callerHandle: "@eve",
        myDrop: compatEveDrop,
        seedRow: seedDrop,
        matchKey,
        timeWindow: slot,
        sameWindowMatches: [fourSeatAfterEmptyArgs],
        existing: fourSeatAfterEmptyArgs,
        args: {
          bookingStatus: "unbooked",
          revealedEarly: false,
          confirmations: [],
          messages: []
        },
        now: 2950
      }),
    /already full/i
  );

  // (h) Cross-table captainUserId blocks caller on another table even if confirmations omitted their dropId
  assert.throws(
    () =>
      computeNextTableMatchState({
        userId: "user_alice",
        callerName: "Alice",
        callerHandle: "@alice",
        myDrop: seedDrop,
        seedRow: compatEveDrop,
        matchKey: `${slot}::drop-eve`,
        timeWindow: slot,
        sameWindowMatches: [
          {
            ...tableV1,
            confirmations: []
          }
        ],
        existing: null,
        args: {
          bookingStatus: "unbooked",
          revealedEarly: false,
          confirmations: [],
          messages: []
        },
        now: 3000
      }),
    /already active on another matched table/i
  );
});

test("convex/validation.ts createOrUpdateIsolatedUser isolates credentials signUp from verified OAuth users", async () => {
  const patched = [];
  const inserted = [];
  const fakeCtx = {
    db: {
      patch: async (id, value) => {
        patched.push({ id, value });
      },
      insert: async (table, value) => {
        inserted.push({ table, value });
        return `user-${inserted.length}`;
      }
    }
  };

  // Unverified credentials signUp must always insert a new user without emailVerificationTime
  // and must never patch or link into an existing verified Google user by email.
  const credUserId = await createOrUpdateIsolatedUser(fakeCtx, {
    existingUserId: null,
    type: "credentials",
    profile: {
      id: "spoof-id",
      email: "victim@google.com",
      name: "Attacker",
      emailVerified: true,
      phoneVerified: true
    }
  });
  assert.equal(credUserId, "user-1");
  assert.equal(patched.length, 0);
  assert.deepEqual(inserted[0], {
    table: "users",
    value: { email: "victim@google.com", name: "Attacker" }
  });

  // New OAuth user sets emailVerificationTime when verified and isolates from existing password users.
  const oauthUserId = await createOrUpdateIsolatedUser(fakeCtx, {
    existingUserId: null,
    type: "oauth",
    profile: {
      email: "victim@google.com",
      name: "Real Victim",
      emailVerified: true
    }
  });
  assert.equal(oauthUserId, "user-2");
  assert.equal(inserted[1].value.email, "victim@google.com");
  assert.equal(typeof inserted[1].value.emailVerificationTime, "number");

  // OTP verification updates ONLY the password account's own existingUserId.
  const verifiedId = await createOrUpdateIsolatedUser(fakeCtx, {
    existingUserId: "u_pw",
    type: "verification",
    profile: {
      email: "member@uni.edu",
      emailVerified: true
    }
  });
  assert.equal(verifiedId, "u_pw");
  assert.equal(patched.length, 1);
  assert.equal(patched[0].id, "u_pw");
  assert.equal(patched[0].value.email, "member@uni.edu");
  assert.equal(patched[0].value.name, undefined);
  assert.equal(typeof patched[0].value.emailVerificationTime, "number");

  // Email/verification lifecycle guards in createOrUpdateIsolatedUser
  await assert.rejects(
    () =>
      createOrUpdateIsolatedUser(fakeCtx, {
        existingUserId: null,
        type: "email",
        profile: { email: "orphan@uni.edu" }
      }),
    /InvalidAccountId/
  );
  await assert.rejects(
    () =>
      createOrUpdateIsolatedUser(fakeCtx, {
        existingUserId: null,
        type: "verification",
        profile: { email: "orphan@uni.edu", emailVerified: true }
      }),
    /InvalidAccountId/
  );
  assert.equal(
    await createOrUpdateIsolatedUser(fakeCtx, {
      existingUserId: "u_pw",
      type: "email",
      profile: { email: "member@uni.edu", name: "ShouldNotPatch" }
    }),
    "u_pw"
  );
  assert.equal(patched.length, 1);

  // Returning OAuth subject with changed unverified email (or omitted emailVerified)
  // must explicitly clear stale emailVerificationTime so the unverified email never inherits it.
  const docsById = new Map([
    [
      "u_google",
      { _id: "u_google", email: "old@uni.edu", emailVerificationTime: 12345 }
    ],
    [
      "u_cred",
      { _id: "u_cred", email: "cred-old@uni.edu", emailVerificationTime: 22222 }
    ]
  ]);
  const scopedCtx = {
    db: {
      get: async (id) => docsById.get(id) ?? null,
      patch: async (id, value) => {
        patched.push({ id, value });
      },
      insert: async (table, value) => {
        inserted.push({ table, value });
        return `user-${inserted.length}`;
      }
    }
  };

  await createOrUpdateIsolatedUser(scopedCtx, {
    existingUserId: "u_google",
    type: "oauth",
    profile: {
      email: "unverified-new@uni.edu",
      emailVerified: false
    }
  });
  const unverifiedPatch = patched[patched.length - 1].value;
  assert.equal(unverifiedPatch.email, "unverified-new@uni.edu");
  assert.equal("emailVerificationTime" in unverifiedPatch, true);
  assert.equal(unverifiedPatch.emailVerificationTime, undefined);

  await createOrUpdateIsolatedUser(scopedCtx, {
    existingUserId: "u_google",
    type: "oauth",
    profile: {
      email: "omitted-flag@uni.edu"
    }
  });
  const omittedFlagPatch = patched[patched.length - 1].value;
  assert.equal(omittedFlagPatch.email, "omitted-flag@uni.edu");
  assert.equal("emailVerificationTime" in omittedFlagPatch, true);
  assert.equal(omittedFlagPatch.emailVerificationTime, undefined);

  await createOrUpdateIsolatedUser(scopedCtx, {
    existingUserId: "u_google",
    type: "oauth",
    profile: {
      email: "verified-new@uni.edu",
      emailVerified: true
    }
  });
  const verifiedOAuthPatch = patched[patched.length - 1].value;
  assert.equal(verifiedOAuthPatch.email, "verified-new@uni.edu");
  assert.equal(typeof verifiedOAuthPatch.emailVerificationTime, "number");

  await createOrUpdateIsolatedUser(scopedCtx, {
    existingUserId: "u_cred",
    type: "credentials",
    profile: {
      email: "cred-new@uni.edu",
      emailVerified: true
    }
  });
  const credChangePatch = patched[patched.length - 1].value;
  assert.equal(credChangePatch.email, "cred-new@uni.edu");
  assert.equal("emailVerificationTime" in credChangePatch, true);
  assert.equal(credChangePatch.emailVerificationTime, undefined);

  await createOrUpdateIsolatedUser(scopedCtx, {
    existingUserId: null,
    type: "oauth",
    profile: {
      id: "sub-new",
      email: "new@uni.edu",
      name: "Member",
      phone: undefined,
      image: undefined,
      emailVerified: true
    }
  });
  const insertedRow = inserted[inserted.length - 1];
  assert.equal(insertedRow.table, "users");
  assert.equal(
    Object.entries(insertedRow.value).every(([, v]) => v !== undefined),
    true
  );
  assert.equal("phone" in insertedRow.value, false);
  assert.equal("image" in insertedRow.value, false);
  assert.equal("id" in insertedRow.value, false);

  // Explicit undefined optional contact fields on existing OAuth user updates
  // must be stripped rather than deleting stored phone/email while keeping verification timestamps.
  await createOrUpdateIsolatedUser(scopedCtx, {
    existingUserId: "u_google",
    type: "oauth",
    profile: {
      email: "same@uni.edu",
      emailVerified: true,
      phone: undefined
    }
  });
  const keepPhonePatch = patched[patched.length - 1].value;
  assert.equal("phone" in keepPhonePatch, false);
  assert.equal("phoneVerificationTime" in keepPhonePatch, false);

  await createOrUpdateIsolatedUser(scopedCtx, {
    existingUserId: "u_google",
    type: "oauth",
    profile: {
      email: undefined,
      phone: "+61400000000",
      phoneVerified: false
    }
  });
  const unverifiedPhonePatch = patched[patched.length - 1].value;
  assert.equal("email" in unverifiedPhonePatch, false);
  assert.equal("emailVerificationTime" in unverifiedPhonePatch, false);
  assert.equal(unverifiedPhonePatch.phone, "+61400000000");
  assert.equal("phoneVerificationTime" in unverifiedPhonePatch, true);
  assert.equal(unverifiedPhonePatch.phoneVerificationTime, undefined);

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const authSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "auth.ts"),
    "utf8"
  );
  assert.match(authSrc, /createOrUpdateUser\s*\(/);
  assert.match(authSrc, /createOrUpdateIsolatedUser\s*\(/);
});

test("convex/validation.ts wrapUniformResetAuthorize closes code-bearing, status-oracle, redirectTo, and OTP-004/005 gaps", async () => {
  const seenParams = [];
  let accountState = { accountExists: true, emailVerified: false };
  let globalAllowed = true;
  let bothAllowed = true;
  let resendConfigured = true;
  let credOk = true;
  let deliveryError = null;
  const quotaCalls = [];

  const fakeProvider = {
    authorize: async (params, ctx) => {
      seenParams.push({ ...params });
      if (ctx.throwInvalidCode) {
        throw new Error("Could not verify code");
      }
      if (deliveryError) {
        throw deliveryError;
      }
      if (ctx.unknownAccount) {
        throw new Error("InvalidAccountId");
      }
      return { userId: "u_1" };
    },
    options: {}
  };
  fakeProvider.options.authorize = fakeProvider.authorize;

  const preCheckedResetCtx = new WeakSet();
  const preCheckedVerifyCtx = new WeakSet();
  const wrapped = wrapUniformResetAuthorize(fakeProvider, {
    consumeRateLimit: async (email, purpose) => {
      quotaCalls.push({ scope: "recipient", email, purpose });
      return { allowed: true, retryAfterSec: 0 };
    },
    consumeGlobalRateLimit: async (email, purpose) => {
      quotaCalls.push({ scope: "global", email, purpose });
      return { allowed: globalAllowed, retryAfterSec: 60 };
    },
    consumeBothRateLimit: async (email, purpose) => {
      quotaCalls.push({ scope: "both", email, purpose });
      return { allowed: bothAllowed, retryAfterSec: 60 };
    },
    inspectAccount: async () => accountState,
    verifyPasswordCredentials: async () => credOk,
    isResendConfigured: () => resendConfigured,
    validatePassword: (pw) => {
      if (typeof pw !== "string" || pw.length < 10) {
        throw new Error("Password must be between 10 and 128 characters.");
      }
    },
    preCheckedResetCtx,
    preCheckedVerifyCtx,
    unknownEmailPaddingMs: 0
  });

  // 1. EMAIL-VERIFY-UNAUTH-RESEND: blank/missing/malformed code on email-verification ALWAYS rejects before precheck/realAuthorize
  const ctxBlank = {};
  for (const blank of [undefined, null, "", "   ", "1234", "1234abcd"]) {
    const callsBefore = seenParams.length;
    await assert.rejects(
      () =>
        wrapped.authorize(
          { flow: "email-verification", email: "Nobody@Example.com", code: blank },
          ctxBlank
        ),
      /^ConvexError: Could not verify code$/
    );
    assert.equal(seenParams.length, callsBefore);
  }
  assert.equal(quotaCalls.length, 0);

  // 2. EMAIL-VERIFY-STATUS-ORACLE: missing account, verified account, AND unverified wrong-code all reject identically with "Could not verify code"
  accountState = { accountExists: false, emailVerified: false };
  await assert.rejects(
    () => wrapped.authorize({ flow: "email-verification", email: "nobody@example.com", code: "00000000" }, {}),
    /^ConvexError: Could not verify code$/
  );
  accountState = { accountExists: true, emailVerified: true };
  await assert.rejects(
    () => wrapped.authorize({ flow: "email-verification", email: "verified@example.com", code: "00000000" }, {}),
    /^ConvexError: Could not verify code$/
  );
  accountState = { accountExists: true, emailVerified: false };
  await assert.rejects(
    () =>
      wrapped.authorize(
        { flow: "email-verification", email: "unverified@example.com", code: "00000000" },
        { throwInvalidCode: true }
      ),
    /^ConvexError: Could not verify code$/
  );

  // 3. flow: "reset" strips code + redirectTo, skips global charge for unknown accounts, and suppresses global cap + delivery failures (including ConvexError) BEFORE/AFTER realAuthorize
  accountState = { accountExists: false, emailVerified: false };
  quotaCalls.length = 0;
  const resetUnknown = await wrapped.authorize(
    { flow: "reset", email: "Nobody@Example.com", code: "00000000", redirectTo: "https://evil.example" },
    {}
  );
  assert.equal(resetUnknown, null);
  assert.equal(quotaCalls.some((c) => c.scope === "global"), false);

  accountState = { accountExists: true, emailVerified: true };
  globalAllowed = false;
  const callsBeforeCap = seenParams.length;
  assert.equal(
    await wrapped.authorize(
      { flow: "reset", email: "user@example.com", redirectTo: "https://evil.example" },
      {}
    ),
    null
  );
  assert.equal(seenParams.length, callsBeforeCap);
  globalAllowed = true;

  for (const deliveryErr of [
    new Error("Unable to send verification email right now. Please try again shortly."),
    new ConvexError("Unable to send verification email right now. Please try again shortly.")
  ]) {
    deliveryError = deliveryErr;
    const resetCtx = {};
    assert.equal(
      await wrapped.authorize(
        { flow: "reset", email: "User@Example.com", redirectTo: "https://evil.example", phone: "+61400" },
        resetCtx
      ),
      null
    );
    assert.equal(preCheckedResetCtx.has(resetCtx), false);
    assert.deepEqual(seenParams[seenParams.length - 1], { flow: "reset", email: "user@example.com" });
  }
  deliveryError = null;

  // 4. OTP-005 + OTP-004 + SIGNUP-QUOTA: code rejected on signIn/signUp; missing signIn rejected early; wrong password cannot burn quota; 1-token concurrent unverified signIn race prevented
  for (const flow of ["signIn", "signUp"]) {
    await assert.rejects(
      () =>
        wrapped.authorize(
          { flow, email: "user@example.com", password: "ValidPassword10!", code: "12345678" },
          {}
        ),
      /^ConvexError: Invalid code$/
    );
  }

  quotaCalls.length = 0;
  accountState = { accountExists: false, emailVerified: false };
  await assert.rejects(
    () => wrapped.authorize({ flow: "signIn", email: "missing@example.com", password: "ValidPassword10!" }, {}),
    /^ConvexError: Invalid credentials$/
  );
  assert.equal(quotaCalls.length, 0);

  accountState = { accountExists: true, emailVerified: false };
  credOk = false;
  const baseCountBeforeBadCred = seenParams.length;
  await assert.rejects(
    () => wrapped.authorize({ flow: "signUp", email: "victim@example.com", password: "WrongPassword10!" }, {}),
    /^ConvexError: Account already exists$/
  );
  await assert.rejects(
    () => wrapped.authorize({ flow: "signIn", email: "victim@example.com", password: "WrongPassword10!" }, {}),
    /^ConvexError: Invalid credentials$/
  );
  assert.equal(quotaCalls.length, 0);
  assert.equal(seenParams.length, baseCountBeforeBadCred);
  credOk = true;

  // Overlapping concurrent unverified sign-ins sharing 1 token
  let tokensLeft = 1;
  const raceWrapped = wrapUniformResetAuthorize(fakeProvider, {
    consumeRateLimit: async () => ({ allowed: true, retryAfterSec: 0 }),
    consumeBothRateLimit: async () => {
      if (tokensLeft < 1) return { allowed: false, retryAfterSec: 60 };
      tokensLeft -= 1;
      return { allowed: true, retryAfterSec: 0 };
    },
    inspectAccount: async () => ({ accountExists: true, emailVerified: false }),
    verifyPasswordCredentials: async () => {
      await new Promise((r) => setTimeout(r, 15));
      return true;
    },
    isResendConfigured: () => true,
    preCheckedResetCtx,
    preCheckedVerifyCtx,
    unknownEmailPaddingMs: 0
  });
  const [r1, r2] = await Promise.allSettled([
    raceWrapped.authorize({ flow: "signIn", email: "victim@example.com", password: "ValidPassword10!" }, {}),
    raceWrapped.authorize({ flow: "signIn", email: "victim@example.com", password: "ValidPassword10!" }, {})
  ]);
  assert.equal([r1, r2].filter((r) => r.status === "fulfilled").length, 1);
  assert.equal([r1, r2].filter((r) => r.status === "rejected").length, 1);

  // 5. AUTH-PARAM-REDIRECTTO: sanitizePasswordFlowParams strips redirectTo/phone/extra keys across all 5 flows
  assert.deepEqual(
    sanitizePasswordFlowParams(
      { flow: "signUp", password: "ValidPassword10!", name: "Alice", redirectTo: "https://evil.example", phone: "123" },
      "alice@example.com"
    ),
    { flow: "signUp", email: "alice@example.com", password: "ValidPassword10!", name: "Alice" }
  );
  assert.deepEqual(
    sanitizePasswordFlowParams(
      { flow: "reset-verification", code: " 1234 5678 ", newPassword: "NewStrongPassword10!", redirectTo: "https://evil.example" },
      "alice@example.com"
    ),
    { flow: "reset-verification", email: "alice@example.com", code: "12345678", newPassword: "NewStrongPassword10!" }
  );

  // 6. Code verification normalizes InvalidAccountId on reset-verification into ConvexError("Could not verify code")
  accountState = { accountExists: false, emailVerified: false };
  await assert.rejects(
    () =>
      wrapped.authorize(
        { flow: "reset-verification", email: "Nobody@Example.com", code: "00000000", newPassword: "ValidPassword10!" },
        { unknownAccount: true }
      ),
    (err) => err instanceof ConvexError && err.data === "Could not verify code"
  );
  await assert.rejects(
    () =>
      wrapped.authorize(
        { flow: "reset-verification", email: "Nobody@Example.com", code: 12345678, newPassword: "ValidPassword10!" },
        { unknownAccount: false }
      ),
    (err) => err instanceof ConvexError && err.data === "Could not verify code"
  );
});

test("wrapUniformResetAuthorize closes OTP-VERIFY-TIMING-ORACLE and AUTH-FLOW-STATUS-ORACLE across all account states", async () => {
  let state = { accountExists: false, emailVerified: false };
  let authorizeMode = "invalid_code";
  let resetQuotaCalls = 0;

  const mockProvider = {
    authorize: async (params) => {
      if (authorizeMode === "too_many") {
        throw new Error("TooManyFailedAttempts");
      }
      if (authorizeMode === "create_account_too_many") {
        throw new Error(
          `Sign-up refused for existing account ${params.email}: too many failed attempts`
        );
      }
      if (authorizeMode === "missing_env") {
        throw new Error("Missing environment variable `SITE_URL`");
      }
      if (params.flow === "signIn") {
        throw new Error("InvalidSecret");
      }
      if (params.flow === "signUp") {
        throw new Error(`Account ${params.email} already exists`);
      }
      if (authorizeMode === "null") {
        return null;
      }
      throw new Error("Could not verify code");
    },
    options: {}
  };
  mockProvider.options.authorize = mockProvider.authorize;

  const wrappedPadded = wrapUniformResetAuthorize(mockProvider, {
    consumeRateLimit: async () => {
      resetQuotaCalls += 1;
      return { allowed: true, retryAfterSec: 0 };
    },
    consumeBothRateLimit: async () => {
      resetQuotaCalls += 1;
      return { allowed: true, retryAfterSec: 0 };
    },
    inspectAccount: async () => state,
    verifyPasswordCredentials: async () => false,
    isResendConfigured: () => true,
    validatePassword: (pw) => {
      if (typeof pw !== "string" || pw.length < 10) {
        throw new Error("Password must be between 10 and 128 characters.");
      }
    },
    preCheckedResetCtx: new WeakSet(),
    preCheckedVerifyCtx: new WeakSet(),
    unknownEmailPaddingMs: 60
  });

  // OTP-VERIFY-TIMING-ORACLE: missing, verified, and unverified wrong-code all wait >= 45ms and reject with "Could not verify code"
  for (const flow of ["email-verification", "reset-verification"]) {
    const cases =
      flow === "email-verification"
        ? [
            { accountExists: false, emailVerified: false, mode: "invalid_code" },
            { accountExists: true, emailVerified: true, mode: "invalid_code" },
            { accountExists: true, emailVerified: false, mode: "invalid_code" },
            { accountExists: true, emailVerified: false, mode: "null" }
          ]
        : [
            { accountExists: false, emailVerified: false, mode: "invalid_code" },
            { accountExists: true, emailVerified: false, mode: "invalid_code" },
            { accountExists: true, emailVerified: true, mode: "invalid_code" }
          ];
    for (const c of cases) {
      state = { accountExists: c.accountExists, emailVerified: c.emailVerified };
      authorizeMode = c.mode;
      const start = Date.now();
      await assert.rejects(
        () =>
          wrappedPadded.authorize(
            {
              flow,
              email: "probe@example.com",
              code: "12345678",
              ...(flow === "reset-verification" ? { newPassword: "StrongPassword10!" } : {})
            },
            {}
          ),
        (err) => err instanceof ConvexError && err.data === "Could not verify code"
      );
      const elapsed = Date.now() - start;
      assert.ok(elapsed >= 45, `Expected ${flow} timing floor >=45ms, saw ${elapsed}ms`);
    }
  }

  // AUTH-FLOW-STATUS-ORACLE (signIn): omitted/non-string or wrong password yields exact ConvexError("Invalid credentials") across missing, unverified, and verified accounts
  authorizeMode = "invalid_secret";
  for (const s of [
    { accountExists: false, emailVerified: false },
    { accountExists: true, emailVerified: false },
    { accountExists: true, emailVerified: true }
  ]) {
    state = s;
    await assert.rejects(
      () => wrappedPadded.authorize({ flow: "signIn", email: "user@example.com" }, {}),
      (err) => err instanceof ConvexError && err.data === "Invalid credentials"
    );
    await assert.rejects(
      () => wrappedPadded.authorize({ flow: "signIn", email: "user@example.com", password: "WrongPassword10!" }, {}),
      (err) => err instanceof ConvexError && err.data === "Invalid credentials"
    );
  }
  state = { accountExists: true, emailVerified: true };
  authorizeMode = "too_many";
  await assert.rejects(
    () => wrappedPadded.authorize({ flow: "signIn", email: "user@example.com", password: "WrongPassword10!" }, {}),
    (err) => err instanceof ConvexError && err.data === "TooManyFailedAttempts"
  );

  // AUTH-FLOW-STATUS-ORACLE (signUp): wrong password yields exact ConvexError("Account already exists") for both unverified and verified accounts without burning quota
  resetQuotaCalls = 0;
  authorizeMode = "already_exists";
  for (const verified of [false, true]) {
    state = { accountExists: true, emailVerified: verified };
    await assert.rejects(
      () => wrappedPadded.authorize({ flow: "signUp", email: "victim@example.com", password: "WrongPassword10!" }, {}),
      (err) => err instanceof ConvexError && err.data === "Account already exists"
    );
  }
  assert.equal(resetQuotaCalls, 0);

  // AUTH-FLOW-SIGNUP-LOCKOUT-ORACLE: createAccount's verbose lockout string on verified / concurrent signUp normalizes to exact ConvexError("TooManyFailedAttempts") (no email echo, identical formatAuthError)
  for (const accState of [
    { accountExists: true, emailVerified: true },
    { accountExists: false, emailVerified: false }
  ]) {
    state = accState;
    authorizeMode = "create_account_too_many";
    let caughtCreateLockout = null;
    await assert.rejects(
      async () => {
        try {
          await wrappedPadded.authorize(
            { flow: "signUp", email: "victim@example.com", password: "WrongPassword10!" },
            {}
          );
        } catch (err) {
          caughtCreateLockout = err;
          throw err;
        }
      },
      (err) => err instanceof ConvexError && err.data === "TooManyFailedAttempts"
    );
    assert.equal(caughtCreateLockout.message.includes("victim@example.com"), false);
    assert.equal(
      formatAuthError(caughtCreateLockout, "signUp"),
      "Too many failed attempts. Please wait a few minutes or reset your password."
    );
  }

  // Unverified signUp hitting retrieveAccount("TooManyFailedAttempts") inside verifyPasswordCredentials matches identically
  const unverifiedLockoutWrapped = wrapUniformResetAuthorize(mockProvider, {
    consumeRateLimit: async () => ({ allowed: true, retryAfterSec: 0 }),
    consumeBothRateLimit: async () => ({ allowed: true, retryAfterSec: 0 }),
    inspectAccount: async () => ({ accountExists: true, emailVerified: false }),
    verifyPasswordCredentials: async () => {
      throw new ConvexError("TooManyFailedAttempts");
    },
    isResendConfigured: () => true,
    validatePassword: () => {},
    preCheckedResetCtx: new WeakSet(),
    preCheckedVerifyCtx: new WeakSet(),
    unknownEmailPaddingMs: 0
  });
  let caughtRetrieveLockout = null;
  await assert.rejects(
    async () => {
      try {
        await unverifiedLockoutWrapped.authorize(
          { flow: "signUp", email: "victim@example.com", password: "WrongPassword10!" },
          {}
        );
      } catch (err) {
        caughtRetrieveLockout = err;
        throw err;
      }
    },
    (err) => err instanceof ConvexError && err.data === "TooManyFailedAttempts"
  );
  assert.equal(
    formatAuthError(caughtRetrieveLockout, "signUp"),
    "Too many failed attempts. Please wait a few minutes or reset your password."
  );

  // reset config_error (Missing environment variable) and null return honor >= 45ms padding and return null
  state = { accountExists: true, emailVerified: true };
  for (const mode of ["missing_env", "null"]) {
    authorizeMode = mode;
    const start = Date.now();
    const res = await wrappedPadded.authorize({ flow: "reset", email: "user@example.com" }, {});
    const elapsed = Date.now() - start;
    assert.equal(res, null);
    assert.ok(elapsed >= 45, `Expected reset(${mode}) timing floor >=45ms, saw ${elapsed}ms`);
  }
});

test("convex/auth.ts, authHelpers.ts, and Modals.tsx enforce purpose-split quotas, fail-closed checks, and key/credential hygiene", async () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const helpersSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "authHelpers.ts"),
    "utf8"
  );
  const authSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "auth.ts"),
    "utf8"
  );
  const modalsSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "Modals.tsx"),
    "utf8"
  );
  assert.match(helpersSrc, /v\.literal\("recipient"\)[\s\S]*v\.literal\("global"\)[\s\S]*v\.literal\("both"\)/);
  assert.match(helpersSrc, /email:\$\{args\.purpose\}:\$\{email\}/);
  assert.match(helpersSrc, /export const inspectPasswordAccount = internalQuery\(/);
  assert.match(authSrc, /scope:\s*"recipient"/);
  assert.match(authSrc, /scope:\s*"global"/);
  assert.match(authSrc, /scope:\s*"both"/);
  assert.match(authSrc, /inspectPasswordAccount/);
  assert.match(authSrc, /verifyCredentialsSafely/);
  assert.match(authSrc, /isValidResendApiKey/);
  assert.match(modalsSrc, /mode !== "reset-verification"/);
  assert.doesNotMatch(modalsSrc, /handleResend\([\s\S]*"email-verification"/);

  assert.equal(isValidResendApiKey("re_valid"), true);
  assert.equal(isValidResendApiKey(""), false);
  assert.equal(isValidResendApiKey("re_abc\r\n"), false);

  // RETRIEVE-ACCOUNT-THROW: map InvalidSecret/InvalidAccountId to false, rethrow TooManyFailedAttempts
  assert.equal(await verifyCredentialsSafely(async () => ({ account: { _id: "a" } })), true);
  assert.equal(await verifyCredentialsSafely(async () => null), false);
  assert.equal(
    await verifyCredentialsSafely(async () => {
      throw new Error("InvalidSecret");
    }),
    false
  );
  assert.equal(
    await verifyCredentialsSafely(async () => {
      throw new Error("InvalidAccountId");
    }),
    false
  );
  await assert.rejects(
    () =>
      verifyCredentialsSafely(async () => {
        throw new Error("TooManyFailedAttempts");
      }),
    /TooManyFailedAttempts/
  );
});

test("rate-limit.ts rejects invalid IP headers, VERCEL='0', untrusted Redis origins, empty env shadowing, and PEXPIRE errors", async () => {
  const badReq = new Request("https://wheresgood.food/api/parse-ics", {
    headers: {
      "x-vercel-forwarded-for": "not-an-ip-spoof/value",
      "x-forwarded-for": "198.51.100.42"
    }
  });
  assert.equal(getClientIp(badReq, { vercel: true, trustProxy: false }), "198.51.100.42");

  const savedVercel = process.env.VERCEL;
  try {
    process.env.VERCEL = "0";
    assert.equal(
      getClientIp(
        new Request("https://wheresgood.food/api/parse-ics", {
          headers: { "x-vercel-forwarded-for": "203.0.113.55" }
        })
      ),
      "anonymous"
    );
  } finally {
    if (savedVercel === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = savedVercel;
  }

  let evilFetchCalled = false;
  for (const badUrl of ["http://insecure.local", "https://user:pass@evil.local", ""]) {
    const fb = await checkRateLimitDistributed(`bad-url:${badUrl}:${Date.now()}`, 2, 60_000, {
      kvUrl: badUrl,
      kvToken: "tok",
      fetchImpl: async () => {
        evilFetchCalled = true;
        throw new Error("must not call fetch");
      }
    });
    assert.equal(fb.backend, "memory");
    assert.equal(fb.allowed, true);
  }
  assert.equal(evilFetchCalled, false);

  const pexpireErr = await checkRateLimitDistributed(`pexpire-err:${Date.now()}`, 1, 60_000, {
    kvUrl: "https://kv.example.test",
    kvToken: "tok",
    fetchImpl: async () =>
      new Response(JSON.stringify([{ result: 1 }, { error: "ERR syntax" }]), {
        status: 200,
        headers: { "Content-Type": "application/json" }
      })
  });
  assert.equal(pexpireErr.backend, "memory");

  const savedEnv = {
    KV_REST_API_URL: process.env.KV_REST_API_URL,
    KV_REST_API_TOKEN: process.env.KV_REST_API_TOKEN,
    UPSTASH_REDIS_REST_URL: process.env.UPSTASH_REDIS_REST_URL,
    UPSTASH_REDIS_REST_TOKEN: process.env.UPSTASH_REDIS_REST_TOKEN
  };
  try {
    process.env.KV_REST_API_URL = "";
    process.env.KV_REST_API_TOKEN = "";
    process.env.UPSTASH_REDIS_REST_URL = "https://upstash-fallback.example.test";
    process.env.UPSTASH_REDIS_REST_TOKEN = "upstash_tok";
    let calledUrl = "";
    const fbRes = await checkRateLimitDistributed(`upstash-env:${Date.now()}`, 5, 60_000, {
      fetchImpl: async (url) => {
        calledUrl = String(url);
        return new Response(JSON.stringify([{ result: 1 }, { result: 1 }]), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      }
    });
    assert.equal(fbRes.backend, "redis");
    assert.equal(calledUrl, "https://upstash-fallback.example.test/pipeline");
  } finally {
    for (const [k, v] of Object.entries(savedEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});

test("auth-errors.ts unwraps ConvexError messages and prevents InvalidAccountId enumeration across modes", () => {
  assert.equal(
    formatAuthError({ data: "Password must be between 10 and 128 characters." }, "signUp"),
    "Password must be between 10 and 128 characters."
  );
  assert.equal(
    formatAuthError(
      new Error(
        '[CONVEX A(auth:signIn)] [Request ID: req123] Server Error\nUncaught ConvexError: "Password must be between 10 and 128 characters." Called by client\n    at handler (convex/auth.ts:175:13)'
      ),
      "reset-verification"
    ),
    "Password must be between 10 and 128 characters."
  );

  const invalidAccErr = new Error("Uncaught Error: InvalidAccountId Called by client");
  assert.match(formatAuthError(invalidAccErr, "verify-email"), /verification code is invalid or expired/i);
  assert.match(formatAuthError(invalidAccErr, "reset-verification"), /reset code is invalid or expired/i);
  assert.match(formatAuthError(invalidAccErr, "forgot-password"), /Unable to send a reset code right now/i);
  assert.equal(formatAuthError(invalidAccErr, "signIn"), "Incorrect email or password.");
  assert.equal(formatAuthError(invalidAccErr, "signUp"), "Incorrect email or password.");

  assert.equal(
    formatAuthError(new ConvexError("Account already exists"), "signUp"),
    "An account with that email already exists. Try Sign In or Forgot password."
  );
  assert.equal(
    formatAuthError(new ConvexError("Invalid credentials"), "signIn"),
    "Incorrect email or password."
  );
  assert.equal(
    formatAuthError(new ConvexError("TooManyFailedAttempts"), "signIn"),
    "Too many failed attempts. Please wait a few minutes or reset your password."
  );
  assert.match(
    formatAuthError(new ConvexError("Could not verify code"), "verify-email"),
    /verification code is invalid or expired/i
  );
  assert.match(
    formatAuthError(new ConvexError("Could not verify code"), "reset-verification"),
    /reset code is invalid or expired/i
  );
  assert.equal(
    formatAuthError(new ConvexError("Please wait 28s before requesting another code."), "forgot-password"),
    "Please wait 28s before requesting another code."
  );
  assert.equal(
    formatAuthError(new Error("Request timed out"), "verify-email"),
    "Connection timed out. Please check your connection and try again."
  );
  assert.equal(
    formatAuthError(new Error("Connection lost while action was in flight"), "verify-email"),
    "Connection was interrupted. Please try again."
  );
  assert.equal(
    formatAuthError(new ConvexError("Invalid auth flow"), "signIn"),
    "Invalid sign-in request. Please refresh and try again."
  );
});

test("url-safety.ts and parse-social avoid @tiktok fabrication and resolve provider-confirmed TikTok attribution", () => {
  assert.equal(
    extractTikTokAuthorHandle("https://www.tiktok.com/@sydneyfoodie/", "ignored_fallback"),
    "sydneyfoodie"
  );
  assert.equal(extractTikTokAuthorHandle("https://evil.example/@spoof", "real_creator"), "real_creator");
  assert.equal(extractTikTokAuthorHandle("https://www.tiktok.com/@bad/extra/path", "@ok_user.1"), "ok_user.1");
  assert.equal(extractTikTokAuthorHandle("javascript:alert(1)", "bad/handle"), undefined);

  // Short links retain validated provider short link when author handle is unavailable
  assert.equal(
    resolveTikTokSourceUrl({
      videoId: "7456123456789012345",
      isShortLink: true,
      oembedTargetUrl: "https://vt.tiktok.com/ZSY12345/",
      providerAuthorHandle: undefined
    }),
    "https://vt.tiktok.com/ZSY12345/"
  );
  // Short links or direct links with provider-confirmed handle use canonical @handle URL
  assert.equal(
    resolveTikTokSourceUrl({
      videoId: "7456123456789012345",
      isShortLink: false,
      oembedTargetUrl: "https://www.tiktok.com/@spoofed/video/7456123456789012345",
      providerAuthorHandle: "realcreator"
    }),
    "https://www.tiktok.com/@realcreator/video/7456123456789012345"
  );
  // Direct links without provider confirmation omit unverified author URL (never fabricate @tiktok)
  assert.equal(
    resolveTikTokSourceUrl({
      videoId: "7456123456789012345",
      isShortLink: false,
      oembedTargetUrl: "https://www.tiktok.com/@unverified/video/7456123456789012345",
      providerAuthorHandle: undefined
    }),
    undefined
  );

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const parseSocialSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "parse-social", "route.ts"),
    "utf8"
  );
  assert.doesNotMatch(parseSocialSrc, /@tiktok/);
  assert.match(parseSocialSrc, /resolveTikTokSourceUrl/);
});

test("convex/validation.ts backfill watermarks, deltas, and live UI counter invariants hold", () => {
  const watermark = {
    cutoffCreationTime: 1000,
    scannedUpTo: 500,
    scannedLastId: "rsvp_100"
  };

  // Pre-cursor & same-timestamp <= scannedLastId already scanned -> accounted for
  assert.equal(
    isBackfillRowAccountedFor({ _creationTime: 400, _id: "rsvp_999" }, watermark),
    true
  );
  assert.equal(
    isBackfillRowAccountedFor({ _creationTime: 500, _id: "rsvp_099" }, watermark),
    true
  );
  assert.equal(
    isBackfillRowAccountedFor({ _creationTime: 500, _id: "rsvp_100" }, watermark),
    true
  );
  // Ahead of cursor at same or later <= cutoff creationTime -> future page will read directly
  assert.equal(
    isBackfillRowAccountedFor({ _creationTime: 500, _id: "rsvp_101" }, watermark),
    false
  );
  assert.equal(
    isBackfillRowAccountedFor({ _creationTime: 750, _id: "rsvp_001" }, watermark),
    false
  );
  // Postdates snapshot cutoff -> future pages stop at cutoff -> accounted via live delta
  assert.equal(
    isBackfillRowAccountedFor({ _creationTime: 1001, _id: "rsvp_000" }, watermark),
    true
  );

  assert.deepEqual(computeMeetupDeltaForTransition(null, "going"), { going: 1, interested: 0 });
  assert.deepEqual(computeMeetupDeltaForTransition("going", null), { going: -1, interested: 0 });
  assert.deepEqual(computeMeetupDeltaForTransition("going", "interested"), { going: -1, interested: 1 });
  assert.deepEqual(computeMeetupDeltaForTransition("interested", "going"), { going: 1, interested: -1 });
  assert.deepEqual(computeMeetupDeltaForTransition(null, "interested"), { going: 0, interested: 1 });

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const venuesSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "venues.ts"),
    "utf8"
  );
  const meetupsSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "meetups.ts"),
    "utf8"
  );
  const meetupsViewSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "MeetupsView.tsx"),
    "utf8"
  );
  const citySrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "CityAndTrends.tsx"),
    "utf8"
  );

  assert.doesNotMatch(venuesSrc, /\.collect\s*\(/);
  assert.doesNotMatch(meetupsSrc, /\.collect\s*\(/);
  assert.match(venuesSrc, /export const startCityVoteBackfill = internalMutation/);
  assert.match(venuesSrc, /internal\.venues\.startCityVoteBackfill/);
  assert.match(venuesSrc, /continueCityVoteBackfill/);
  assert.match(meetupsSrc, /continueMeetupCountBackfill/);
  assert.match(meetupsSrc, /LIST_LIVE_FALLBACK_READ_BUDGET/);
  assert.match(meetupsViewSrc, /!rsvpsIncludedInCounts && myStatus === "going"/);
  assert.match(meetupsViewSrc, /!rsvpsIncludedInCounts && myStatus === "interested"/);
  assert.match(citySrc, /pendingCities/);

  const venueSheetSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "VenueSheet.tsx"),
    "utf8"
  );
  assert.match(venueSheetSrc, /url:\s*data\.sourceUrl \|\| data\.embedUrl/);

  // Verify city-vote backfill liveDelta reconciliation handles post-cutoff and cursor boundaries
  assert.equal(
    shouldIncrementCityVoteLiveDelta(
      { voterKey: "user:z", _creationTime: 1001 },
      { cutoffCreationTime: 1000, scannedLastVoterKey: "user:m" }
    ),
    true
  );
  assert.equal(
    shouldIncrementCityVoteLiveDelta(
      { voterKey: "user:a", _creationTime: 1000 },
      { cutoffCreationTime: 1000, scannedLastVoterKey: "user:m" }
    ),
    true
  );
  assert.equal(
    shouldIncrementCityVoteLiveDelta(
      { voterKey: "user:z", _creationTime: 1000 },
      { cutoffCreationTime: 1000, scannedLastVoterKey: "user:m" }
    ),
    false
  );
  assert.equal(
    shouldIncrementCityVoteLiveDelta(
      { voterKey: "user:z", _creationTime: 1000 },
      { cutoffCreationTime: 1000, scannedLastVoterKey: undefined }
    ),
    false
  );
});

test("convex-errors.ts and submitCommunityVenue preserve ConvexError validation messages and production logging guard", () => {
  assert.equal(
    formatCommunityVenueError({
      data: "Rate limit reached. You can submit up to 3 spots per hour.",
      message:
        '[CONVEX M(venues:submitCommunityVenue)] [Request ID: req1] Server Error\nUncaught ConvexError: "Rate limit reached. You can submit up to 3 spots per hour." Called by client'
    }),
    "Rate limit reached. You can submit up to 3 spots per hour."
  );

  assert.equal(
    formatCommunityVenueError(
      new Error(
        '[CONVEX M(venues:submitCommunityVenue)] [Request ID: req2] Server Error\nUncaught ConvexError: "Coordinates must be valid and within sydney." Called by client\n    at handler (convex/venues.ts:482:13)'
      )
    ),
    "Coordinates must be valid and within sydney."
  );

  assert.match(
    formatCommunityVenueError(
      new Error("[CONVEX M(venues:submitCommunityVenue)] [Request ID: req3] Server Error")
    ),
    /temporarily unavailable while the backend syncs/i
  );
  assert.match(
    formatCommunityVenueError(
      new Error("Could not find public function for 'venues:submitCommunityVenue'")
    ),
    /temporarily unavailable while the backend syncs/i
  );

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const venuesSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "venues.ts"),
    "utf8"
  );
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );

  const submitMatch = venuesSrc.match(
    /export const submitCommunityVenue = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(submitMatch, "submitCommunityVenue definition must exist");
  assert.match(venuesSrc, /import\s*\{\s*ConvexError,\s*v\s*\}\s*from\s*"convex\/values"/);
  assert.match(submitMatch[1], /throw new ConvexError\(/);
  assert.doesNotMatch(submitMatch[1], /throw new Error\(/);
  assert.match(
    bridgeSrc,
    /QueryErrorBoundary[\s\S]*?process\.env\.NODE_ENV !== "production"[\s\S]*?console\.warn/
  );
});

test("external-links.ts generates place-based Google Maps & TikTok Places URLs and UI copy matches", () => {
  assert.equal(
    buildGoogleMapsPlaceQuery(
      "Marrickville Pork Roll (Darling Sq)",
      "16 Steam Mill Ln, Darling Square, Haymarket NSW 2000",
      "Darling Square / Haymarket"
    ),
    "Marrickville Pork Roll, 16 Steam Mill Ln, Darling Square, Haymarket NSW 2000"
  );
  assert.equal(
    buildGoogleMapsPlaceQuery(
      "Artificer",
      "547 Bourke St (cnr Phelps St), Surry Hills NSW 2010",
      "Surry Hills"
    ),
    "Artificer, 547 Bourke St, Surry Hills NSW 2010"
  );
  assert.equal(
    buildGoogleMapsPlaceQuery(
      "Bar Totti's (CBD)",
      "Bar Totti's, 330A George St, Sydney NSW 2000",
      "CBD / Bondi / Rozelle"
    ),
    "Bar Totti's, 330A George St, Sydney NSW 2000"
  );

  const gmapsUrl = buildExactGoogleMapsUrl(
    -33.88118,
    151.209681,
    "Single O",
    "ChIJ123PlaceId",
    "60-64 Reservoir St, Surry Hills NSW 2010",
    "Surry Hills"
  );
  assert.equal(
    decodeURIComponent(gmapsUrl),
    "https://www.google.com/maps/search/?api=1&query=Single O, 60-64 Reservoir St, Surry Hills NSW 2010&query_place_id=ChIJ123PlaceId"
  );
  assert.equal(
    buildExactGoogleMapsUrl(-33.88118, 151.209681, "", undefined, "", ""),
    "https://www.google.com/maps/search/?api=1&query=-33.881180,151.209681"
  );

  const dirFromIcc = buildDirectDirectionsUrl(
    -33.8634,
    151.2089,
    -33.8752,
    151.1997,
    "Bistecca",
    "3 Dalley St, Sydney NSW 2000",
    "CBD",
    "ChIJBistecca",
    ICC_SYDNEY_PLACE_QUERY
  );
  assert.equal(
    decodeURIComponent(dirFromIcc),
    "https://www.google.com/maps/dir/?api=1&origin=ICC Sydney, 14 Darling Dr, Sydney NSW 2000&destination=Bistecca, 3 Dalley St, Sydney NSW 2000&destination_place_id=ChIJBistecca&travelmode=walking"
  );

  assert.equal(
    sanitizeTikTokPlaceUrl("https://www.tiktok.com/place/Single-O-22535796481554958/"),
    "https://www.tiktok.com/place/Single-O-22535796481554958"
  );
  for (const bad of [
    "http://www.tiktok.com/place/Single-O-22535796481554958",
    "https://evil.com/place/Single-O-22535796481554958",
    "https://www.tiktok.com/place/Single-O",
    "https://www.tiktok.com/place/Single-O-22535796481554958?foo=1",
    "https://www.tiktok.com/place/Single-O-22535796481554958#frag",
    "https://user:pass@www.tiktok.com/place/Single-O-22535796481554958",
    "https://www.tiktok.com/tag/singleosydney"
  ]) {
    assert.equal(sanitizeTikTokPlaceUrl(bad), "", `Expected rejection for ${bad}`);
  }

  assert.equal(
    buildTikTokPlaceUrl(
      "Single O",
      "Surry Hills",
      "sydney",
      "https://www.tiktok.com/place/Single-O-22535796481554958"
    ),
    "https://www.tiktok.com/place/Single-O-22535796481554958"
  );
  assert.equal(
    buildTikTokPlaceUrl("Single O", "Surry Hills", "sydney", undefined, "22535796481554958"),
    "https://www.tiktok.com/place/Single-O-22535796481554958"
  );
  assert.equal(
    decodeURIComponent(buildTikTokPlaceUrl("Single O", "Surry Hills")),
    "https://www.tiktok.com/search?q=Single O Surry Hills Sydney"
  );
  assert.equal(
    decodeURIComponent(buildTikTokPlaceUrl("Bistecca", "CBD")),
    "https://www.tiktok.com/search?q=Bistecca Sydney"
  );
  assert.equal(
    decodeURIComponent(
      buildTikTokPlaceUrl("Marrickville Pork Roll (Darling Sq)", "Darling Square / Haymarket")
    ),
    "https://www.tiktok.com/search?q=Marrickville Pork Roll Darling Square Sydney"
  );
  assert.equal(
    decodeURIComponent(buildTikTokPlaceUrl("Sydney Fish Market", "Pyrmont / Blackwattle Bay")),
    "https://www.tiktok.com/search?q=Sydney Fish Market"
  );
  assert.equal(
    decodeURIComponent(buildTikTokPlaceUrl("Soi 38", "Melbourne CBD", "melbourne")),
    "https://www.tiktok.com/search?q=Soi 38 Melbourne"
  );
  assert.equal(
    buildGoogleMapsPlaceQuery(
      "Lune Croissanterie",
      "119 Rose St, Fitzroy VIC 3065",
      "Fitzroy",
      "melbourne"
    ),
    "Lune Croissanterie, 119 Rose St, Fitzroy VIC 3065"
  );
  assert.equal(
    decodeURIComponent(
      buildDirectDirectionsUrl(
        -37.798,
        144.979,
        -37.818,
        144.967,
        "Lune Croissanterie",
        "119 Rose St, Fitzroy VIC 3065",
        "Fitzroy",
        "ChIJLuneMelb",
        CITY_HUB_PLACE_QUERIES.melbourne,
        "melbourne"
      )
    ),
    "https://www.google.com/maps/dir/?api=1&origin=Flinders St Station, Flinders St, Melbourne VIC 3000&destination=Lune Croissanterie, 119 Rose St, Fitzroy VIC 3065&destination_place_id=ChIJLuneMelb&travelmode=walking"
  );

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const sheetSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "VenueSheet.tsx"),
    "utf8"
  );
  const atlasTplSrc = fs.readFileSync(
    path.join(fullstackDir, "..", "scripts", "atlas_template.html"),
    "utf8"
  );
  for (const src of [sheetSrc, atlasTplSrc]) {
    assert.match(src, /Open in Google Maps/);
    assert.match(src, /TikTok Places/);
    assert.doesNotMatch(src, /Exact Pin \(Google Maps\)/);
    assert.doesNotMatch(src, /TikTok #Tag Videos/);
  }
});

test("AuthModal enforces mobile-safe inputs, scrollable viewport, and safe backdrop dismissal", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const modalsSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "Modals.tsx"),
    "utf8"
  );
  const modalShellSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ModalShell.tsx"),
    "utf8"
  );
  const modalLockSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "modal-lock.ts"),
    "utf8"
  );
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );
  const cssSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "globals.css"),
    "utf8"
  );

  const authModalMatch = modalsSrc.match(
    /export function AuthModal\([\s\S]*?\n\}\n\nexport function SocialImportModal/
  );
  assert.ok(authModalMatch, "AuthModal definition must exist");
  const authModalSrc = authModalMatch[0];

  const authInputs = [...authModalSrc.matchAll(/<input\b[\s\S]*?\/>/g)];
  assert.equal(authInputs.length, 12, "AuthModal should render 12 form inputs across auth and profile/social fields");
  for (const [inputTag] of authInputs) {
    assert.match(inputTag, /\btext-base\b/);
    assert.doesNotMatch(inputTag, /\btext-xs\b/);
  }

  const socialModalMatch = modalsSrc.match(
    /export function SocialImportModal\([\s\S]*$/
  );
  assert.ok(socialModalMatch, "SocialImportModal definition must exist");
  const socialInputs = [...socialModalMatch[0].matchAll(/<input\b[\s\S]*?\/>/g)];
  assert.equal(socialInputs.length, 2, "SocialImportModal should render 2 form inputs");
  for (const [inputTag] of socialInputs) {
    assert.match(inputTag, /\btext-base\b/);
    assert.doesNotMatch(inputTag, /\btext-xs\b/);
  }

  assert.match(modalsSrc, /<ModalShell\b/);
  assert.match(modalsSrc, /layer="auth"/);
  assert.match(modalsSrc, /layer="modal"/);
  assert.match(modalsSrc, /\boverflow-y-auto\b/);
  assert.match(modalsSrc, /\boverscroll-contain\b/);
  assert.match(modalLockSrc, /\bvisualViewport\b/);
  assert.match(modalShellSrc, /\bcreatePortal\b/);
  assert.match(modalShellSrc, /\bonPointerDown=/);
  assert.match(modalShellSrc, /\buseSafeModalViewport\b/);
  assert.match(modalsSrc, /\banim-modal-fade\b/);
  assert.match(authModalSrc, /autoCapitalize="none"/);
  assert.match(authModalSrc, /\bnoValidate\b/);
  assert.match(authModalSrc, /\bres\.signingIn\b/);
  assert.match(authModalSrc, /switchMode\(\s*"verify-email"/);
  assert.doesNotMatch(modalsSrc, /\banim-arc-in\b/);

  assert.doesNotMatch(modalsSrc, /onClick=\{onClose\}[\s\S]{0,80}role="dialog"/);

  assert.match(modalsSrc, /function withAuthTimeout</);
  assert.match(authModalSrc, /\bwasAnonymousWhileOpenRef\b/);
  assert.match(authModalSrc, /\bhandleDismiss\b/);
  assert.match(authModalSrc, /onClick=\{handleDismiss\}/);
  assert.doesNotMatch(
    authModalSrc,
    /mode === "verify-email"[\s\S]{0,600}await onUpdateProfile\(/
  );
  assert.match(
    authModalSrc,
    /mode === "verify-email"[\s\S]{0,700}void Promise\.resolve\(\s*onUpdateProfile\(/
  );

  assert.match(
    bridgeSrc,
    /onPasswordAuth:[\s\S]*?signIn\("password"[\s\S]*?signingIn/
  );

  const modalFadeMatch = cssSrc.match(/\.anim-modal-fade\s*\{[\s\S]*?\}/);
  assert.ok(modalFadeMatch, ".anim-modal-fade rule must exist");
  assert.doesNotMatch(modalFadeMatch[0], /\btransform\b/);
  const arcInMatch = cssSrc.match(/@keyframes arcIn\s*\{[\s\S]*?\n\}/);
  assert.ok(arcInMatch, "@keyframes arcIn must exist");
  assert.match(arcInMatch[0], /to\s*\{[\s\S]*?transform:\s*none;/);
});

test("GET share parameter flows require explicit user confirmation before mutating Convex or localStorage", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const shareClientSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ShareReceiverClient.tsx"),
    "utf8"
  );
  const modalsSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "Modals.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );

  // /share mount useEffect parses read-only preview (autoCommit: false); form submit uses autoCommit: true
  assert.match(shareClientSrc, /initialPayload\.rawTitle,\s*\{\s*autoCommit:\s*false\s*\}/);
  assert.match(shareClientSrc, /runParse\(urlInput,\s*noteInput,\s*undefined,\s*\{\s*autoCommit:\s*true\s*\}/);
  assert.match(shareClientSrc, /setMatchedPreview\(\{\s*venue:\s*matchedVenue,\s*embed,\s*meta\s*\}\)/);
  assert.match(shareClientSrc, /Matched Spot — Tap to Save/);

  // SocialImportModal GET initialPayload runs with autoCommit=false, removes 3500ms offlineFallback bypass, and requires explicit button click
  assert.match(modalsSrc, /initialPayload\.rawTitle,\s*false/);
  assert.match(modalsSrc, /await runParse\(url,\s*note,\s*undefined,\s*true\)/);
  assert.doesNotMatch(modalsSrc, /offlineFallback/);
  assert.match(modalsSrc, /Confirm & Save Spot/);

  // SydneyTableApp rejects saves when signed-in user's savedLoaded hasn't finished hydrating
  assert.match(appSrc, /if\s*\(!convex\.savedLoaded\)\s*\{\s*throw new Error\(/);
});

test("/share, ShareImportBlocks, and SubmitSpotModal isolate wg_storage_owner and reset full state on sign-out", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const shareClientSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ShareReceiverClient.tsx"),
    "utf8"
  );
  const blocksSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ShareImportBlocks.tsx"),
    "utf8"
  );
  const submitModalSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SubmitSpotModal.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );

  // ShareImportBlocks refuses cross-owner wg_imported_media reads/merges and purges all keys via storage-ownership
  assert.match(blocksSrc, /expectedOwnerId\s*!==\s*undefined[\s\S]*wg_storage_owner/);
  assert.match(blocksSrc, /storedOwner\s*===\s*ownerId/);
  assert.match(
    blocksSrc,
    /purgeAccountScopedStorage\(\s*window\.localStorage,\s*ACCOUNT_SCOPED_STORAGE_KEYS/
  );
  assert.match(blocksSrc, /writeAccountScopedStorage\(/);
  assert.match(
    shareClientSrc,
    /SHARE_RESET_STORAGE_KEYS\s*=\s*ACCOUNT_SCOPED_STORAGE_KEYS/
  );
  assert.match(
    shareClientSrc,
    /purgeAccountScopedStorage\(\s*window\.localStorage,\s*SHARE_RESET_STORAGE_KEYS/
  );

  // ShareReceiverClient validates wg_storage_owner, tracks prevConvexUserIdRef, clears all form/parsed/modal state, and keys modals
  assert.match(shareClientSrc, /prevConvexUserIdRef/);
  assert.match(shareClientSrc, /setParsedData\(null\)/);
  assert.match(shareClientSrc, /setMatchedPreview\(null\)/);
  assert.match(shareClientSrc, /setUrlInput\(""\)/);
  assert.match(shareClientSrc, /setNoteInput\(""\)/);
  assert.match(shareClientSrc, /setTitleInput\(""\)/);
  assert.match(shareClientSrc, /setSubmitSpotPrefill\(null\)/);
  assert.match(shareClientSrc, /clearShareSessionAndStorage\(\)/);
  assert.match(shareClientSrc, /<AuthModal[\s\S]*key=\{`share-auth-\$\{sessionResetKey\}`\}/);
  assert.match(shareClientSrc, /<SubmitSpotModal[\s\S]*key=\{`share-submit-spot-\$\{sessionResetKey\}`\}/);

  // SydneyTableApp keys SubmitSpotModal and SubmitSpotModal clears internal state when closed
  assert.match(appSrc, /<SubmitSpotModal[\s\S]*key=\{`submit-spot-\$\{sessionResetKey\}`\}/);
  assert.match(submitModalSrc, /if\s*\(!open\)\s*\{[\s\S]*?setName\(""\)/);
});

test("parse-social/route.ts strips script and style blocks in linear time without non-greedy dot-all regex", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const routeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "parse-social", "route.ts"),
    "utf8"
  );
  assert.match(routeSrc, /function stripTagBlock\(/);
  assert.match(routeSrc, /stripTagBlock\(stripTagBlock\(rawHtml,\s*"script"\),\s*"style"\)/);
  assert.doesNotMatch(routeSrc, /<script\[\\s\\S\]\*\?/);
  assert.doesNotMatch(routeSrc, /<style\[\\s\\S\]\*\?/);
});

test("x-post-intent.ts and table OG/metadata routes enforce URL safety, length bounds, via attribution, and guestNote isolation", () => {
  const unsafeIntent = buildXPostIntentUrl(
    "Join\x00 us\x07 for dinner",
    "javascript:alert(1)"
  );
  const parsedUnsafe = new URL(unsafeIntent);
  assert.equal(`${parsedUnsafe.origin}${parsedUnsafe.pathname}`, "https://x.com/intent/post");
  assert.equal(parsedUnsafe.searchParams.get("url"), null);
  assert.equal(parsedUnsafe.searchParams.get("text"), "Join us for dinner");

  const credIntent = buildXPostIntentUrl(
    "Table invite",
    "https://admin:secret@evil.example/phish"
  );
  assert.equal(new URL(credIntent).searchParams.get("url"), null);

  assert.equal(sanitizeXViaHandle("@wheresgoodfood"), X_DEFAULT_VIA_HANDLE);
  assert.equal(sanitizeXViaHandle("evil\n\r!user"), null);
  assert.equal(sanitizeXViaHandle("waytoolongxhandle12345"), null);

  const safeInvite = buildMeetupInviteUrl({
    meetupId: "k57table1",
    venueId: "ho-jiak-haymarket",
    city: "sydney",
    origin: "https://user:pass@evil.example/"
  });
  assert.equal(
    safeInvite,
    "https://wheresgood.food/?tab=meetups&table=k57table1&venue=ho-jiak-haymarket"
  );

  const oversizedDraft = buildMeetupXPostDraft({
    title: "Long Workshop Dinner ".repeat(20),
    venueName: "Ho Jiak",
    neighborhood: "Haymarket",
    dateGroup: "Tue Dec 8",
    timeLabel: "6:00 PM",
    seatsTotal: 6,
    goingCount: 2,
    bookingMode: "host_first_table",
    city: "sydney",
    inviteUrl: safeInvite
  });
  assert.equal(new URL(oversizedDraft.intentUrl).searchParams.get("via"), X_DEFAULT_VIA_HANDLE);
  assert.ok(oversizedDraft.charCount <= X_MAX_POST_CHARS);
  assert.ok(
    estimateXPostLength(oversizedDraft.text, oversizedDraft.url, X_DEFAULT_VIA_HANDLE) <=
      X_MAX_POST_CHARS
  );

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const pageSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "page.tsx"),
    "utf8"
  );
  const pageMetadataSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "page-metadata.ts"),
    "utf8"
  );
  const ogSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "og", "route.tsx"),
    "utf8"
  );
  const matchViewSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "TableMatchView.tsx"),
    "utf8"
  );
  const meetupsViewSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "MeetupsView.tsx"),
    "utf8"
  );

  assert.match(pageSrc, /buildCityPageMetadata/);
  assert.match(pageMetadataSrc, /resolvePublicMeetupById\(tableParam\)/);
  assert.doesNotMatch(pageMetadataSrc, /guestNote/);
  assert.doesNotMatch(pageMetadataSrc, /qs\.set\("table",\s*tableParam\)/);

  assert.match(ogSrc, /resolvePublicMeetupById\(tableParam\)/);
  assert.doesNotMatch(ogSrc, /guestNote/);
  assert.match(matchViewSrc, /revealedVenueName:\s*table\.isRevealed\s*\?\s*table\.selectedVenue\?\.venue\.name\s*:\s*undefined/);
  const xDraftCalls = meetupsViewSrc.match(/buildMeetupXPostDraft\(\{[\s\S]*?\}\)/g) ?? [];
  assert.equal(xDraftCalls.length, 2);
  for (const call of xDraftCalls) {
    assert.doesNotMatch(call, /guestNote/);
  }
});

test("short URLs (/t/[id]), Bluesky intents, signed-out RSVP gating, hostSocials, waitlist alerts, and live sitemap enforce security invariants", () => {
  const shortSafe = buildMeetupShortUrl({
    meetupId: "k57table99",
    city: "melbourne",
    origin: "https://wheresgood.food/"
  });
  assert.equal(shortSafe, "https://wheresgood.food/t/k57table99?city=melbourne");

  const shortBlocked = buildMeetupShortUrl({
    meetupId: "../admin",
    city: "sydney",
    origin: "javascript:alert(1)"
  });
  assert.equal(shortBlocked, "https://wheresgood.food/?tab=meetups");

  const bskySafe = new URL(
    buildBlueskyPostIntentUrl("Dinner\x00 tonight", "javascript:alert(1)")
  );
  assert.equal(`${bskySafe.origin}${bskySafe.pathname}`, "https://bsky.app/intent/compose");
  assert.equal(bskySafe.searchParams.get("text"), "Dinner tonight");

  const bskyLong = new URL(
    buildBlueskyPostIntentUrl("Word ".repeat(100), shortSafe)
  );
  const bskyText = bskyLong.searchParams.get("text") ?? "";
  assert.ok(bskyText.length <= BLUESKY_MAX_POST_CHARS);
  assert.ok(bskyText.includes(shortSafe));

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );
  const meetupsSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "meetups.ts"),
    "utf8"
  );
  const emailsSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "meetupEmails.ts"),
    "utf8"
  );
  const shortRouteSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "t", "[id]", "page.tsx"),
    "utf8"
  );
  const sitemapSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "sitemap.ts"),
    "utf8"
  );

  // Signed-out live RSVPs gate through AuthModal + savePendingRsvp without falling through to localStorage
  assert.match(
    appSrc,
    /if\s*\(convex\?\.isLive\s*&&\s*!convex\.user\)\s*\{[\s\S]*?savePendingRsvp\(intent\)[\s\S]*?setAuthOpen\(true\)[\s\S]*?return;/
  );

  // Convex meetups never uses .collect(, sanitizes hostSocials, and enforces waitlist cooldown without leaking guestNote
  assert.doesNotMatch(meetupsSrc, /\.collect\s*\(/);
  assert.match(meetupsSrc, /sanitizeProfileSocials\(/);
  assert.match(meetupsSrc, /WAITLIST_ALERT_COOLDOWN_MS/);

  const waitlistCtxMatch = meetupsSrc.match(
    /export const getWaitlistEmailContext[\s\S]*?\n\}\);/
  );
  assert.ok(waitlistCtxMatch, "getWaitlistEmailContext must exist");
  assert.match(waitlistCtxMatch[0], /recipientUserIds/);
  assert.doesNotMatch(waitlistCtxMatch[0], /guestNote/);

  const waitlistEmailMatch = emailsSrc.match(
    /export const sendWaitlistSeatOpenedEmails[\s\S]*?\n\}\);/
  );
  assert.ok(waitlistEmailMatch, "sendWaitlistSeatOpenedEmails must exist");
  assert.match(waitlistEmailMatch[0], /internal\.pushActions\.sendPushToUsers/);
  assert.match(waitlistEmailMatch[0], /\/t\/\$\{encodeURIComponent/);
  assert.doesNotMatch(waitlistEmailMatch[0], /guestNote/);

  // Short route /t/[id] validates id format and only redirects internally
  assert.match(shortRouteSrc, /SAFE_ID_RE\s*=\s*\/\^\[A-Za-z0-9_-\]\{1,80\}\$\//);
  assert.match(shortRouteSrc, /redirect\(`\/\?\$\{qs\.toString\(\)\}`\)/);
  assert.doesNotMatch(shortRouteSrc, /redirect\(https?:/);

  // Dynamic sitemap validates meetup IDs, caps entries, and fails safe
  assert.match(sitemapSrc, /PUBLIC_MEETUP_ID_RE\.test\(m\.id\)/);
  assert.match(sitemapSrc, /MAX_SITEMAP_TABLES/);
  assert.match(sitemapSrc, /try\s*\{[\s\S]*getLiveAtlasSnapshot\(\)[\s\S]*\}\s*catch/);
});

test("extractListVideoFromUrl canonicalizes TikTok, Instagram Reels, and YouTube while blocking unsafe URLs", () => {
  const tt = extractListVideoFromUrl(
    "https://www.tiktok.com/@sydneyfoodie/video/7412345678901234567?is_from_webapp=1",
    {
      placeName: "Bistecca",
      venueId: "bistecca",
      author: "@sydneyfoodie",
      caption: "Garlic bread + Florentine"
    }
  );
  assert.ok(tt);
  assert.equal(tt.platform, "tiktok");
  assert.equal(tt.externalId, "7412345678901234567");
  assert.equal(
    tt.embedUrl,
    "https://www.tiktok.com/player/v1/7412345678901234567?description=1&music_info=1"
  );
  assert.equal(isSafeEmbedUrl(tt.embedUrl), true);

  const ig = extractListVideoFromUrl(
    "https://www.instagram.com/reel/C8AbCdEfGhI/?utm_source=ig_web_copy_link",
    { placeName: "Single O" }
  );
  assert.ok(ig);
  assert.equal(ig.platform, "instagram");
  assert.equal(ig.externalId, "C8AbCdEfGhI");
  assert.equal(ig.embedUrl, "https://www.instagram.com/reel/C8AbCdEfGhI/embed/");
  assert.equal(isSafeEmbedUrl(ig.embedUrl), true);

  for (const ytUrl of [
    "https://www.youtube.com/watch?v=wvEW09H8eVQ",
    "https://youtu.be/wvEW09H8eVQ",
    "https://www.youtube.com/shorts/wvEW09H8eVQ"
  ]) {
    const yt = extractListVideoFromUrl(ytUrl, { placeName: "Bar Totti's" });
    assert.ok(yt, `Expected YouTube extraction for ${ytUrl}`);
    assert.equal(yt.platform, "youtube");
    assert.equal(yt.externalId, "wvEW09H8eVQ");
    assert.equal(yt.embedUrl, "https://www.youtube-nocookie.com/embed/wvEW09H8eVQ");
    assert.equal(isSafeEmbedUrl(yt.embedUrl), true);
  }

  for (const badUrl of [
    "javascript:alert(1)",
    "https://evil-tiktok.com/@x/video/7412345678901234567",
    "https://www.google.com/maps/search/?api=1&query=Bistecca",
    "https://www.youtube.com/watch?v=tooShort",
    ""
  ]) {
    assert.equal(
      extractListVideoFromUrl(badUrl, { placeName: "Bad" }),
      null,
      `Expected null for ${badUrl}`
    );
  }
});

test("validateListAttachedVideos enforces canonical embeds, thumbnail safety, and bounds", () => {
  const validated = validateListAttachedVideos([
    {
      platform: "tiktok",
      externalId: "7412345678901234567",
      placeName: "Edition Roasters",
      venueId: "edition-roasters",
      embedUrl: "https://evil.example/steal-frame",
      thumbnailUrl: "https://evil.example/bad.jpg",
      author: "@foodie"
    },
    {
      platform: "instagram",
      externalId: "C8AbCdEfGhI",
      placeName: "Lune"
    },
    {
      platform: "youtube",
      externalId: "wvEW09H8eVQ",
      placeName: "Bar Totti's"
    },
    // duplicate should be ignored
    {
      platform: "youtube",
      externalId: "wvEW09H8eVQ",
      placeName: "Bar Totti's"
    }
  ]);

  assert.equal(validated.length, 3);
  assert.equal(
    validated[0].embedUrl,
    "https://www.tiktok.com/player/v1/7412345678901234567?description=1&music_info=1"
  );
  assert.equal(validated[0].thumbnailUrl, undefined);
  assert.equal(
    validated[1].embedUrl,
    "https://www.instagram.com/reel/C8AbCdEfGhI/embed/"
  );
  assert.equal(
    validated[2].embedUrl,
    "https://www.youtube-nocookie.com/embed/wvEW09H8eVQ"
  );

  assert.throws(
    () =>
      validateListAttachedVideos([
        { platform: "vimeo", externalId: "123456", placeName: "X" }
      ]),
    /Unsupported attached video platform/i
  );
  assert.throws(
    () =>
      validateListAttachedVideos([
        { platform: "youtube", externalId: "../etc/passwd", placeName: "X" }
      ]),
    /Invalid YouTube video ID/i
  );

  const many = Array.from({ length: 65 }, (_, i) => ({
    platform: "tiktok",
    externalId: String(7400000000000000000n + BigInt(i)),
    placeName: `Spot ${i}`
  }));
  assert.equal(validateListAttachedVideos(many, 60).length, 60);
});

test("SEED_PUBLIC_LISTS stays in lockstep with KNOWN_SEED_LIST_KEYS and Watch/Share protections hold", () => {
  assert.ok(SEED_PUBLIC_LISTS.length >= 2);
  for (const seed of SEED_PUBLIC_LISTS) {
    assert.equal(seed.isPublic, true);
    assert.ok(seed.venueIds.length > 0);
    assert.equal(
      KNOWN_SEED_LIST_KEYS.has(seed.id),
      true,
      `Missing seed list key ${seed.id} in KNOWN_SEED_LIST_KEYS`
    );
    assert.equal(getSeedPublicList(seed.id)?.id, seed.id);
  }
  assert.equal(getSeedPublicList("unknown-seed-id"), null);
  assert.equal(getSeedPublicList(""), null);

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );
  const getPubMatch = socialSrc.match(
    /export const getPublicListById = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(getPubMatch, "getPublicListById query must exist");
  assert.match(getPubMatch[1], /if \(!doc \|\| !doc\.isPublic\) return null;/);
  assert.doesNotMatch(getPubMatch[1], /\buserId\b/);

  const pageSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "page.tsx"),
    "utf8"
  );
  const melbournePageSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "melbourne", "page.tsx"),
    "utf8"
  );
  const pageMetadataSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "page-metadata.ts"),
    "utf8"
  );
  const ogSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "og", "route.tsx"),
    "utf8"
  );
  const watchSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "WatchListModal.tsx"),
    "utf8"
  );

  assert.match(pageSrc, /buildCityPageMetadata/);
  assert.match(melbournePageSrc, /buildCityPageMetadata/);
  assert.match(pageMetadataSrc, /resolvePublicListForShare/);
  assert.match(ogSrc, /resolvePublicListForShare/);
  assert.match(watchSrc, /isSafeEmbedUrl\(/);
  assert.match(watchSrc, /sandbox="allow-scripts allow-same-origin allow-presentation"/);
});

function createMemoryStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    map,
    getItem(key) {
      return map.has(key) ? map.get(key) : null;
    },
    removeItem(key) {
      map.delete(key);
    }
  };
}

test("performConvexSignOut handles normal revocation, retry, stale tokens, stalled offline timeouts, and client signOut errors", async () => {
  const ns = "https://uncommon-shark-690.ap-southeast-2.convex.cloud";
  const keys = getConvexAuthStorageKeys(ns);
  assert.equal(
    keys.jwtKey,
    "__convexAuthJWT_httpsuncommonshark690apsoutheast2convexcloud"
  );
  assert.equal(
    keys.refreshKey,
    "__convexAuthRefreshToken_httpsuncommonshark690apsoutheast2convexcloud"
  );
  assert.equal(
    keys.verifierKey,
    "__convexAuthOAuthVerifier_httpsuncommonshark690apsoutheast2convexcloud"
  );

  // 1. Normal { revoked: true } succeeds and clears local auth keys
  {
    const storage = createMemoryStorage({
      [keys.jwtKey]: "jwt-1",
      [keys.refreshKey]: "ref-1",
      [keys.verifierKey]: "ver-1"
    });
    assert.equal(hasStoredConvexAuthTokens(storage, ns), true);
    let clientSignOutCalls = 0;
    let clearAuthCalls = 0;
    const res = await performConvexSignOut({
      revokeServerSession: async () => ({ revoked: true }),
      clientSignOut: async () => {
        clientSignOutCalls += 1;
        storage.removeItem(keys.jwtKey);
        storage.removeItem(keys.refreshKey);
      },
      clearClientAuth: () => {
        clearAuthCalls += 1;
      },
      storageNamespace: ns,
      storage
    });
    assert.deepEqual(res, { revokedServer: true, localSignOutCompleted: true });
    assert.equal(clientSignOutCalls, 1);
    assert.equal(clearAuthCalls, 0);
    assert.equal(hasStoredConvexAuthTokens(storage, ns), false);
    assert.equal(storage.getItem(keys.verifierKey), null);
  }

  // 2. Transient error on first attempt retries once and succeeds
  {
    const storage = createMemoryStorage({
      [keys.jwtKey]: "jwt-2",
      [keys.refreshKey]: "ref-2"
    });
    let attempts = 0;
    const res = await performConvexSignOut({
      revokeServerSession: async () => {
        attempts += 1;
        if (attempts === 1) throw new Error("transient websocket hiccup");
        return { revoked: true };
      },
      clientSignOut: async () => {
        storage.removeItem(keys.jwtKey);
        storage.removeItem(keys.refreshKey);
      },
      clearClientAuth: () => {},
      storageNamespace: ns,
      storage,
      retryDelayMs: 5
    });
    assert.equal(attempts, 2);
    assert.deepEqual(res, { revokedServer: true, localSignOutCompleted: true });
  }

  // 3. Server returns { revoked: false } when tokens are already absent from storage -> treats as cleanly revoked
  {
    const storage = createMemoryStorage({});
    assert.equal(hasStoredConvexAuthTokens(storage, ns), false);
    const res = await performConvexSignOut({
      revokeServerSession: async () => ({ revoked: false }),
      clientSignOut: async () => {},
      clearClientAuth: () => {},
      storageNamespace: ns,
      storage
    });
    assert.deepEqual(res, { revokedServer: true, localSignOutCompleted: true });
  }

  // 4. Server returns { revoked: false } while tokens are STILL present in storage -> no false positive
  {
    const storage = createMemoryStorage({
      [keys.jwtKey]: "jwt-4",
      [keys.refreshKey]: "ref-4"
    });
    let attempts = 0;
    const res = await performConvexSignOut({
      revokeServerSession: async () => {
        attempts += 1;
        return { revoked: false };
      },
      clientSignOut: async () => {
        storage.removeItem(keys.jwtKey);
        storage.removeItem(keys.refreshKey);
      },
      clearClientAuth: () => {},
      storageNamespace: ns,
      storage
    });
    assert.equal(attempts, 1);
    assert.deepEqual(res, { revokedServer: false, localSignOutCompleted: true });
    assert.equal(hasStoredConvexAuthTokens(storage, ns), false);
  }

  // 5. Stalled/offline server times out within bounds, erases Convex auth keys, and calls clearClientAuth
  {
    const storage = createMemoryStorage({
      [keys.jwtKey]: "jwt-5",
      [keys.refreshKey]: "ref-5",
      [keys.verifierKey]: "ver-5"
    });
    let clearAuthCalls = 0;
    const startedAt = Date.now();
    const res = await performConvexSignOut({
      revokeServerSession: () => new Promise(() => {}),
      clientSignOut: () => new Promise(() => {}),
      clearClientAuth: () => {
        clearAuthCalls += 1;
      },
      storageNamespace: ns,
      storage,
      revokeTimeoutMs: 40,
      signOutTimeoutMs: 80,
      signOutAfterTimeoutMs: 30
    });
    const elapsedMs = Date.now() - startedAt;
    assert.deepEqual(res, { revokedServer: false, localSignOutCompleted: false });
    assert.equal(clearAuthCalls, 1);
    assert.equal(hasStoredConvexAuthTokens(storage, ns), false);
    assert.equal(storage.getItem(keys.verifierKey), null);
    assert.ok(elapsedMs < 1000, `Expected bounded timeout, took ${elapsedMs}ms`);
  }

  // 6. clientSignOut throws -> still erases stored Convex auth keys and calls clearClientAuth
  {
    const storage = createMemoryStorage({
      [keys.jwtKey]: "jwt-6",
      [keys.refreshKey]: "ref-6",
      [keys.verifierKey]: "ver-6"
    });
    let clearAuthCalls = 0;
    const res = await performConvexSignOut({
      revokeServerSession: async () => ({ revoked: true }),
      clientSignOut: async () => {
        throw new Error("storage lock");
      },
      clearClientAuth: () => {
        clearAuthCalls += 1;
      },
      storageNamespace: ns,
      storage
    });
    assert.deepEqual(res, { revokedServer: true, localSignOutCompleted: false });
    assert.equal(clearAuthCalls, 1);
    assert.equal(hasStoredConvexAuthTokens(storage, ns), false);
    assert.equal(storage.getItem(keys.verifierKey), null);
    clearStoredConvexAuthTokens(storage, ns);
  }

  // 7. Unreadable or null storage returns "unknown" and prevents { revoked: false } false positives
  {
    assert.equal(inspectStoredConvexAuthTokens(null, ns), "unknown");
    const throwingStorage = {
      getItem() {
        throw new Error("SecurityError: storage disabled");
      },
      removeItem() {
        throw new Error("SecurityError: storage disabled");
      }
    };
    assert.equal(inspectStoredConvexAuthTokens(throwingStorage, ns), "unknown");

    const nullRes = await performConvexSignOut({
      revokeServerSession: async () => ({ revoked: false }),
      clientSignOut: async () => {},
      clearClientAuth: () => {},
      storageNamespace: ns,
      storage: null
    });
    assert.deepEqual(nullRes, { revokedServer: false, localSignOutCompleted: true });

    const throwingRes = await performConvexSignOut({
      revokeServerSession: async () => ({ revoked: false }),
      clientSignOut: async () => {},
      clearClientAuth: () => {},
      storageNamespace: ns,
      storage: throwingStorage
    });
    assert.deepEqual(throwingRes, { revokedServer: false, localSignOutCompleted: true });
  }
});

test("detachBrowserPushSubscription and performConvexSignOut beforeRevoke detach Web Push safely before revocation", async () => {
  // 1. Active subscription removes server endpoint and unsubscribes locally
  const removedEndpoints = [];
  let unsubscribedCount = 0;
  await detachBrowserPushSubscription({
    getRegistration: async () => ({
      pushManager: {
        getSubscription: async () => ({
          endpoint: "https://fcm.googleapis.com/fcm/send/test-sub-1",
          unsubscribe: async () => {
            unsubscribedCount += 1;
            return true;
          }
        })
      }
    }),
    removeServerSubscription: async (endpoint) => {
      removedEndpoints.push(endpoint);
    }
  });
  assert.deepEqual(removedEndpoints, ["https://fcm.googleapis.com/fcm/send/test-sub-1"]);
  assert.equal(unsubscribedCount, 1);

  // 2. Missing registration or missing subscription is a clean no-op
  let unexpectedRemove = 0;
  await detachBrowserPushSubscription({
    getRegistration: async () => null,
    removeServerSubscription: async () => {
      unexpectedRemove += 1;
    }
  });
  await detachBrowserPushSubscription({
    getRegistration: async () => ({
      pushManager: { getSubscription: async () => null }
    }),
    removeServerSubscription: async () => {
      unexpectedRemove += 1;
    }
  });
  assert.equal(unexpectedRemove, 0);

  // 3. Server removal error or hang still unsubscribes browser locally
  let unsubAfterError = 0;
  await detachBrowserPushSubscription({
    getRegistration: async () => ({
      pushManager: {
        getSubscription: async () => ({
          endpoint: "https://fcm.googleapis.com/fcm/send/test-sub-2",
          unsubscribe: async () => {
            unsubAfterError += 1;
            return true;
          }
        })
      }
    }),
    removeServerSubscription: async () => {
      throw new Error("network down");
    }
  });
  assert.equal(unsubAfterError, 1);

  let unsubAfterTimeout = 0;
  await detachBrowserPushSubscription({
    serverTimeoutMs: 25,
    getRegistration: async () => ({
      pushManager: {
        getSubscription: async () => ({
          endpoint: "https://fcm.googleapis.com/fcm/send/test-sub-3",
          unsubscribe: async () => {
            unsubAfterTimeout += 1;
            return true;
          }
        })
      }
    }),
    removeServerSubscription: () => new Promise(() => {})
  });
  assert.equal(unsubAfterTimeout, 1);

  // 4. performConvexSignOut runs beforeRevoke strictly before revokeServerSession and clientSignOut
  const events = [];
  const ns = "https://push-order-test.convex.cloud";
  const keys = getConvexAuthStorageKeys(ns);
  const store = new Map([[keys.jwtKey, "jwt-val"], [keys.refreshKey, "ref-val"]]);
  const storage = {
    getItem: (k) => store.get(k) ?? null,
    removeItem: (k) => {
      store.delete(k);
    }
  };
  const orderRes = await performConvexSignOut({
    storage,
    storageNamespace: ns,
    beforeRevoke: async () => {
      events.push("beforeRevoke");
    },
    revokeServerSession: async () => {
      events.push("revokeServerSession");
      return { revoked: true };
    },
    clientSignOut: async () => {
      events.push("clientSignOut");
    },
    clearClientAuth: () => {
      events.push("clearClientAuth");
    }
  });
  assert.deepEqual(events, ["beforeRevoke", "revokeServerSession", "clientSignOut"]);
  assert.deepEqual(orderRes, { revokedServer: true, localSignOutCompleted: true });

  // 5. Failing or hanging beforeRevoke does not block server revocation or local sign-out
  store.set(keys.jwtKey, "jwt-val");
  const throwRes = await performConvexSignOut({
    storage,
    storageNamespace: ns,
    beforeRevoke: async () => {
      throw new Error("push detach failed");
    },
    revokeServerSession: async () => ({ revoked: true }),
    clientSignOut: async () => {},
    clearClientAuth: () => {}
  });
  assert.deepEqual(throwRes, { revokedServer: true, localSignOutCompleted: true });

  store.set(keys.jwtKey, "jwt-val");
  const startHang = Date.now();
  const hangRes = await performConvexSignOut({
    storage,
    storageNamespace: ns,
    beforeRevokeTimeoutMs: 35,
    beforeRevoke: () => new Promise(() => {}),
    revokeServerSession: async () => ({ revoked: true }),
    clientSignOut: async () => {},
    clearClientAuth: () => {}
  });
  const elapsedHang = Date.now() - startHang;
  assert.deepEqual(hangRes, { revokedServer: true, localSignOutCompleted: true });
  assert.ok(elapsedHang < 500, `hanging beforeRevoke should be bounded, took ${elapsedHang}ms`);
});

test("Seeded YouTube media catalog is parity-synced and embeds are canonical", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const rootDir = path.resolve(fullstackDir, "..");
  const fsRaw = fs.readFileSync(
    path.join(fullstackDir, "data", "enriched_media_and_events.json"),
    "utf8"
  );
  const rootRaw = fs.readFileSync(
    path.join(rootDir, "data", "enriched_media_and_events.json"),
    "utf8"
  );
  assert.equal(fsRaw, rootRaw, "Root and fullstack enriched_media_and_events.json must match");

  const parsed = JSON.parse(fsRaw);
  const entries = Object.values(parsed.venues || {});
  const withYt = entries.filter(
    (v) => Array.isArray(v?.youtube_videos) && v.youtube_videos.length > 0
  );
  assert.ok(
    withYt.length >= 30,
    `Expected >= 30 venues with YouTube videos, found ${withYt.length}`
  );

  for (const entry of withYt) {
    for (const vid of entry.youtube_videos) {
      assert.match(vid.videoId, /^[A-Za-z0-9_-]{11}$/);
      assert.equal(
        vid.embedUrl,
        `https://www.youtube-nocookie.com/embed/${vid.videoId}`
      );
      assert.equal(isSafeEmbedUrl(vid.embedUrl), true);
    }
  }
});

test("YouTube Shorts parsing, URL safety, batch import, validation, and Shorts catalog hold", () => {
  const shortDesktop = parseSupportedSocialPost(
    "https://www.youtube.com/shorts/05VSumFQxIY?feature=share"
  );
  assert.ok(shortDesktop);
  assert.equal(shortDesktop.platform, "youtube");
  assert.equal(shortDesktop.videoId, "05VSumFQxIY");
  assert.equal(shortDesktop.isShort, true);
  assert.equal(shortDesktop.sourceUrl, "https://www.youtube.com/shorts/05VSumFQxIY");
  assert.equal(
    shortDesktop.embedUrl,
    "https://www.youtube-nocookie.com/embed/05VSumFQxIY"
  );
  assert.equal(isSafeEmbedUrl(shortDesktop.embedUrl), true);

  const shortMobile = parseSupportedSocialPost(
    "https://m.youtube.com/shorts/8bJH6BvsPo0"
  );
  assert.ok(shortMobile && shortMobile.platform === "youtube");
  assert.equal(shortMobile.isShort, true);
  assert.equal(shortMobile.sourceUrl, "https://www.youtube.com/shorts/8bJH6BvsPo0");

  const shortShare = parseSupportedSocialPost("https://youtu.be/wvEW09H8eVQ");
  assert.ok(shortShare && shortShare.platform === "youtube");
  assert.equal(shortShare.isShort, false);
  assert.equal(shortShare.sourceUrl, "https://www.youtube.com/watch?v=wvEW09H8eVQ");

  const watchStd = parseSupportedSocialPost(
    "https://www.youtube.com/watch?v=wvEW09H8eVQ&t=12s"
  );
  assert.ok(watchStd && watchStd.platform === "youtube");
  assert.equal(watchStd.isShort, false);
  assert.equal(watchStd.sourceUrl, "https://www.youtube.com/watch?v=wvEW09H8eVQ");

  for (const badYt of [
    "https://evil-youtube.com/shorts/05VSumFQxIY",
    "https://youtube.com.evil.com/shorts/05VSumFQxIY",
    "https://www.youtube.com/feed/subscriptions"
  ]) {
    assert.equal(
      parseSupportedSocialPost(badYt),
      null,
      `Expected null for ${badYt}`
    );
  }
  assert.equal(parseSocialUrl("https://evil-youtube.com/shorts/05VSumFQxIY"), null);
  assert.equal(parseSocialUrl("https://youtube.com.evil.com/shorts/05VSumFQxIY"), null);

  const parsedImport = parseYouTubeImportUrl(
    "https://www.youtube.com/shorts/05VSumFQxIY?si=abc"
  );
  assert.ok(parsedImport);
  assert.equal(parsedImport.isShort, true);
  assert.equal(parsedImport.normalizedUrl, "https://www.youtube.com/shorts/05VSumFQxIY");
  assert.equal(
    parsedImport.embedUrl,
    "https://www.youtube-nocookie.com/embed/05VSumFQxIY"
  );

  const batch = parseYouTubeBatchText(
    [
      "https://www.youtube.com/shorts/05VSumFQxIY - Bistecca",
      "https://evil-youtube.com/shorts/12345678901 - Bad",
      "https://youtu.be/wvEW09H8eVQ - Bar Totti's"
    ].join("\n")
  );
  assert.equal(batch.entries.length, 2);
  assert.equal(batch.entries[0].url, "https://www.youtube.com/shorts/05VSumFQxIY");
  assert.equal(batch.entries[0].hint, "Bistecca");
  assert.equal(batch.warnings.length, 1);

  const extractedShort = extractListVideoFromUrl(
    "https://www.youtube.com/shorts/05VSumFQxIY",
    { placeName: "Bistecca" }
  );
  assert.ok(extractedShort);
  assert.equal(extractedShort.url, "https://www.youtube.com/shorts/05VSumFQxIY");
  assert.equal(
    extractedShort.embedUrl,
    "https://www.youtube-nocookie.com/embed/05VSumFQxIY"
  );

  const validatedCustom = validateCustomPlaces([
    {
      id: "yt-spot-1",
      name: "Bistecca Tasting",
      sourceUrl: "https://www.youtube.com/shorts/05VSumFQxIY",
      sourcePlatform: "youtube"
    }
  ]);
  assert.equal(validatedCustom.length, 1);
  assert.equal(validatedCustom[0].sourcePlatform, "youtube");

  const validatedVideos = validateListAttachedVideos([
    {
      platform: "youtube",
      externalId: "05VSumFQxIY",
      placeName: "Bistecca",
      url: "https://www.youtube.com/shorts/05VSumFQxIY",
      embedUrl: "https://evil.example/frame"
    }
  ]);
  assert.equal(validatedVideos.length, 1);
  assert.equal(validatedVideos[0].url, "https://www.youtube.com/shorts/05VSumFQxIY");
  assert.equal(
    validatedVideos[0].embedUrl,
    "https://www.youtube-nocookie.com/embed/05VSumFQxIY"
  );

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const venueMediaSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "venue-media", "route.ts"),
    "utf8"
  );
  assert.match(venueMediaSrc, /\/\\\/shorts\\\//);
  assert.match(venueMediaSrc, /reelWatchEndpoint/);

  const enrichedRaw = JSON.parse(
    fs.readFileSync(
      path.join(fullstackDir, "data", "enriched_media_and_events.json"),
      "utf8"
    )
  );
  const seededShorts = Object.values(enrichedRaw.venues || {}).flatMap((v) =>
    (v?.youtube_videos || []).filter((yt) => yt?.isShort === true)
  );
  assert.ok(
    seededShorts.length >= 5,
    `Expected >= 5 seeded YouTube Shorts, found ${seededShorts.length}`
  );
  for (const s of seededShorts) {
    assert.match(s.url, /^https:\/\/www\.youtube\.com\/shorts\/[A-Za-z0-9_-]{11}$/);
    assert.equal(isSafeEmbedUrl(s.embedUrl), true);
  }
});

test("itinerary.ts groups by precinct, orders Morning -> Evening -> Late, and builds XSS-safe KML folders", () => {
  const places = [
    {
      id: "gelato-1",
      name: "Gelato <script>Messina</script>",
      category: "Gelato & Desserts",
      neighborhood: "Haymarket",
      address: "100 Haymarket St",
      lat: -33.8781,
      lng: 151.2015,
      note: "Try ]]> pistachio",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=-33.8781,151.2015",
      directionsUrl: "https://www.google.com/maps/dir/?api=1&destination=-33.8781,151.2015&travelmode=walking"
    },
    {
      id: "bistecca-1",
      name: "Bistecca",
      category: "Steakhouse & Grill",
      neighborhood: "Sydney CBD",
      address: "3 Dalley St, Sydney",
      lat: -33.86415,
      lng: 151.2078,
      note: "Florentine steak",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=-33.86415,151.2078",
      directionsUrl: "https://www.google.com/maps/dir/?api=1&destination=-33.86415,151.2078&travelmode=walking"
    },
    {
      id: "edition-1",
      name: "Edition Roasters",
      category: "Coffee & Brunch",
      neighborhood: "Haymarket / Darling Sq",
      address: "60 Darling Dr, Haymarket",
      lat: -33.8768,
      lng: 151.2022,
      note: "Matcha",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=-33.8768,151.2022",
      directionsUrl: "https://www.google.com/maps/dir/?api=1&destination=-33.8768,151.2022&travelmode=walking"
    },
    {
      id: "hubert-1",
      name: "Restaurant Hubert",
      category: "French & Italian",
      neighborhood: "Sydney CBD",
      address: "15 Bligh St, Sydney",
      lat: -33.8652,
      lng: 151.2104,
      note: "Jazz basement",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=-33.8652,151.2104",
      directionsUrl: "https://www.google.com/maps/dir/?api=1&destination=-33.8652,151.2104&travelmode=walking"
    }
  ];

  const days = buildDayByDayItinerary(places, undefined, {
    maxDays: 2,
    maxStopsPerDay: 5
  });
  assert.equal(days.length, 2);
  assert.match(days[0].precinct, /Haymarket/i);
  assert.match(days[1].precinct, /CBD/i);

  // Inside Day 1 (Haymarket), Coffee/Brunch (morning) comes before Gelato (late)
  assert.equal(days[0].stops[0].place.id, "edition-1");
  assert.equal(days[0].stops[0].dayPart, "morning");
  assert.equal(days[0].stops[1].place.id, "gelato-1");
  assert.equal(days[0].stops[1].dayPart, "late");
  assert.ok(days[0].googleMapsRouteUrl?.startsWith("https://www.google.com/maps/dir/?"));

  const md = buildItineraryMarkdown("My Trip", days);
  assert.match(md, /Day 1: Haymarket/);
  assert.match(md, /\[Morning\] \*\*Edition Roasters\*\*/);

  const kml = buildItineraryKml("My Trip", "@pat", days);
  assert.match(kml, /<Folder>/);
  assert.match(kml, /&lt;script&gt;Messina&lt;\/script&gt;/);
  assert.doesNotMatch(kml, /<script>Messina<\/script>/);
  assert.match(kml, /\]\]&gt;/);
});

test("List ownership guards, Watch swipe controls, and scheduled Shorts workflow invariants hold", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const rootDir = path.resolve(fullstackDir, "..");

  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );
  const updateMatch = socialSrc.match(
    /export const updateUserList = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(updateMatch, "updateUserList mutation must exist");
  assert.match(updateMatch[1], /getActiveAuthUserId\(ctx\)/);
  assert.match(updateMatch[1], /const isOwner = doc\.userId === userId;/);
  assert.match(updateMatch[1], /by_list_user/);
  assert.match(updateMatch[1], /isOwner \? Boolean\(args\.isPublic\) : doc\.isPublic/);

  const deleteMatch = socialSrc.match(
    /export const deleteUserList = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(deleteMatch, "deleteUserList mutation must exist");
  assert.match(deleteMatch[1], /getActiveAuthUserId\(ctx\)/);
  assert.match(deleteMatch[1], /if \(!doc \|\| doc\.userId !== userId\)/);
  assert.match(deleteMatch[1], /listCollaborators/);

  const listMatch = socialSrc.match(
    /export const listCustomLists = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(listMatch, "listCustomLists query must exist");
  assert.match(listMatch[1], /const isOwner = Boolean\(userId && l\.userId === userId\)/);
  assert.match(listMatch[1], /isOwner && l\.inviteCode \? \{ inviteCode: l\.inviteCode \} : \{\}/);
  assert.doesNotMatch(listMatch[1], /\n\s*userId:\s*l\.userId/);

  const watchSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "WatchListModal.tsx"),
    "utf8"
  );
  assert.match(watchSrc, /onTouchStart=\{handleTouchStart\}/);
  assert.match(watchSrc, /onTouchEnd=\{handleTouchEnd\}/);
  assert.match(watchSrc, /onToggleSave/);
  assert.match(watchSrc, /onToggleTried/);

  const wfSrc = fs.readFileSync(
    path.join(rootDir, ".github", "workflows", "seed-youtube-shorts.yml"),
    "utf8"
  );
  assert.match(wfSrc, /^permissions:\s*\{\}/m);
  assert.match(wfSrc, /actions\/checkout@[0-9a-f]{40}/);
  assert.match(
    wfSrc,
    /actions\/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1/
  );
  assert.match(wfSrc, /actions\/setup-node@[0-9a-f]{40}/);
  assert.match(
    wfSrc,
    /actions\/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce/
  );
  assert.match(wfSrc, /actions\/setup-python@[0-9a-f]{40}/);
  assert.match(
    wfSrc,
    /actions\/setup-python@6d4fd22b20465ccc0f7354476588e8df7c9ca0e0/
  );
  assert.match(wfSrc, /persist-credentials:\s*false/);
  assert.match(wfSrc, /npm --prefix fullstack ci --ignore-scripts/);
  assert.match(wfSrc, /needs:\s*seed-shorts/);
  assert.match(wfSrc, /actions\/upload-artifact@/);
  assert.match(wfSrc, /actions\/download-artifact@/);
  assert.match(
    wfSrc,
    /peter-evans\/create-pull-request@22a9089034f40e5a961c8808d113e2c98fb63676/
  );
  assert.match(wfSrc, /python scripts\/sync_social_media\.py --verify/);
  assert.match(wfSrc, /--experimental-strip-types\s+fullstack\/scripts\/seed-top-videos\.mjs/);
  assert.match(wfSrc, /--city\s+all/);
  assert.match(wfSrc, /melbourne_enriched_media\.json/);
});

test("Collaborative group lists enforce invite validation, constant-time compare, owner-only controls, and zero PII leaks", () => {
  assert.equal(sanitizeListInviteCode("abcdef0123456789abcdef01"), "abcdef0123456789abcdef01");
  assert.equal(sanitizeListInviteCode("  ABCDEF0123456789_-abcd  "), "ABCDEF0123456789_-abcd");
  assert.equal(sanitizeListInviteCode("short"), null);
  assert.equal(sanitizeListInviteCode("<script>alert(1)</script>"), null);
  assert.equal(sanitizeListInviteCode("a".repeat(65)), null);

  assert.equal(constantTimeStringEqual("abcdef0123456789", "abcdef0123456789"), true);
  assert.equal(constantTimeStringEqual("abcdef0123456789", "abcdef0123456780"), false);
  assert.equal(constantTimeStringEqual("abcdef0123456789", "abcdef"), false);
  assert.equal(MAX_COLLABORATORS_PER_LIST, 25);

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );

  const joinMatch = socialSrc.match(
    /export const joinCollaborativeList = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(joinMatch, "joinCollaborativeList mutation must exist");
  assert.match(joinMatch[1], /getActiveAuthUserId\(ctx\)/);
  assert.match(joinMatch[1], /sanitizeListInviteCode/);
  assert.match(joinMatch[1], /doc\.collaborative !== true/);
  assert.match(joinMatch[1], /constantTimeStringEqual\(doc\.inviteCode, cleanCode\)/);
  assert.match(joinMatch[1], /MAX_COLLABORATORS_PER_LIST/);
  assert.match(joinMatch[1], /getServerAuthorIdentity\(ctx, userId\)/);

  const manageMatch = socialSrc.match(
    /export const manageListCollaboration = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(manageMatch, "manageListCollaboration mutation must exist");
  assert.match(manageMatch[1], /if \(!doc \|\| doc\.userId !== userId\)/);
  assert.match(manageMatch[1], /generateInviteCodeHex/);

  const addSpotMatch = socialSrc.match(
    /export const addSpotToCollaborativeList = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(addSpotMatch, "addSpotToCollaborativeList mutation must exist");
  assert.match(addSpotMatch[1], /getActiveAuthUserId\(ctx\)/);
  assert.match(addSpotMatch[1], /by_list_user/);
  assert.match(addSpotMatch[1], /validateVenueIds/);
  assert.match(addSpotMatch[1], /validateCustomPlaces/);

  const getPubMatch = socialSrc.match(
    /export const getPublicListById = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(getPubMatch, "getPublicListById query must exist");
  assert.doesNotMatch(getPubMatch[1], /\binviteCode\b/);
  assert.doesNotMatch(getPubMatch[1], /\buserId\b/);

  const formatCollabMatch = socialSrc.match(
    /function formatCollaborators\([\s\S]*?\n\}/
  );
  assert.ok(formatCollabMatch, "formatCollaborators helper must exist");
  assert.doesNotMatch(formatCollabMatch[0], /\buserId\b|\bemail\b/);
});

test("CSP keeps unsafe-eval dev-only, enriched catalog prunes off-topic mr-wong Short, and itinerary matches calendar slots", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const rootDir = path.resolve(fullstackDir, "..");

  const nextCfgSrc = fs.readFileSync(
    path.join(fullstackDir, "next.config.ts"),
    "utf8"
  );
  assert.match(nextCfgSrc, /process\.env\.NODE_ENV === "development"/);
  assert.match(
    nextCfgSrc,
    /isDev\s*\?\s*"script-src 'self' 'unsafe-inline' 'unsafe-eval'[^"]*"\s*:\s*"script-src 'self' 'unsafe-inline'[^"]*"/
  );

  const fsRaw = fs.readFileSync(
    path.join(fullstackDir, "data", "enriched_media_and_events.json"),
    "utf8"
  );
  const rootRaw = fs.readFileSync(
    path.join(rootDir, "data", "enriched_media_and_events.json"),
    "utf8"
  );
  assert.equal(fsRaw, rootRaw);
  const catalog = JSON.parse(fsRaw);
  const mrWongIds = (catalog.venues?.["mr-wong"]?.youtube_videos || []).map(
    (v) => v.videoId
  );
  assert.equal(mrWongIds.includes("eEZyti4gJQ8"), false);

  const busyEvents = [
    {
      id: "ev-dinner",
      title: "NeurIPS Workshop Dinner",
      startMs: Date.parse("2026-12-06T18:30:00+11:00"),
      endMs: Date.parse("2026-12-06T20:00:00+11:00")
    }
  ];
  const samplePlaces = [
    {
      id: "single-o-1",
      name: "Single O",
      category: "Coffee & Brunch",
      neighborhood: "Surry Hills",
      address: "60 Reservoir St, Surry Hills",
      lat: -33.8812,
      lng: 151.2097,
      note: "Coffee",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=-33.8812,151.2097",
      directionsUrl: "https://www.google.com/maps/dir/?api=1&destination=-33.8812,151.2097"
    },
    {
      id: "bistecca-2",
      name: "Bistecca",
      category: "Steakhouse & Grill",
      neighborhood: "Surry Hills",
      address: "3 Dalley St, Sydney",
      lat: -33.882,
      lng: 151.21,
      note: "Steak",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=-33.882,151.21",
      directionsUrl: "https://www.google.com/maps/dir/?api=1&destination=-33.882,151.21"
    }
  ];
  const days = buildDayByDayItinerary(samplePlaces, undefined, {
    maxDays: 1,
    startDateIso: "2026-12-06",
    calendarEvents: busyEvents
  });
  assert.equal(days.length, 1);
  assert.equal(days[0].stops[0].dayPart, "morning");
  assert.equal(days[0].stops[0].calendarFit?.status, "free");
  assert.equal(days[0].stops[1].dayPart, "evening");
  assert.equal(days[0].stops[1].calendarFit?.status, "conflict");
  assert.equal(days[0].stops[1].calendarFit?.conflictTitle, "NeurIPS Workshop Dinner");

  const md = buildItineraryMarkdown("Group Trip", days);
  assert.match(md, /\[Free 8:30–10:00am\]/);
  assert.match(md, /\[Busy: NeurIPS Workshop Dinner\]/);
});

test("Convex sign-out is idempotent on backend and gated with useConvexAuth + skip in ConvexBridge and ShareReceiverClient", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );
  const signOutLibSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "convex-signout.ts"),
    "utf8"
  );
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );
  const shareClientSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ShareReceiverClient.tsx"),
    "utf8"
  );
  const modalsSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "Modals.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );

  // Backend revokeCurrentSession normalizes sessionId and returns { revoked: true } idempotently
  const revokeMatch = socialSrc.match(
    /export const revokeCurrentSession = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(revokeMatch, "revokeCurrentSession mutation must exist");
  assert.match(revokeMatch[1], /ctx\.db\.normalizeId\("authSessions",\s*rawSessionId\)/);
  assert.match(revokeMatch[1], /return\s*\{\s*revoked:\s*true\s*\};/);

  // Both ConvexConnectedShell and ShareConvexConnected use useConvexAuth, performConvexSignOut, and "skip" gating
  for (const [label, src] of [
    ["ConvexBridge.tsx", bridgeSrc],
    ["ShareReceiverClient.tsx", shareClientSrc]
  ]) {
    assert.match(src, /useConvexAuth/, `${label} must call useConvexAuth`);
    assert.match(src, /performConvexSignOut/, `${label} must use performConvexSignOut`);
    assert.match(
      src,
      /useQuery\(\s*api\.social\.currentUser,\s*effectiveAuthenticated\s*\?\s*\{\}\s*:\s*"skip"\s*\)/,
      `${label} must skip currentUser query when unauthenticated or signing out`
    );
    assert.match(
      src,
      /useQuery\(\s*api\.saved\.listMine,\s*effectiveAuthenticated\s*\?\s*\{\}\s*:\s*"skip"\s*\)/,
      `${label} must skip listMine query when unauthenticated or signing out`
    );
  }
  assert.match(
    bridgeSrc,
    /useQuery\(\s*api\.social\.listMyTried,\s*effectiveAuthenticated\s*\?\s*\{\}\s*:\s*"skip"\s*\)/
  );

  // ConvexBridge gates Web Push status and detaches active push subscription before revoking session
  assert.match(
    bridgeSrc,
    /useQuery\(\s*api\.push\.myPushStatus,\s*authenticated\s*\?\s*\{\}\s*:\s*"skip"\s*\)/
  );
  assert.match(bridgeSrc, /authenticated=\{effectiveAuthenticated\}/);
  assert.match(bridgeSrc, /pushEnabled:\s*effectiveAuthenticated\s*\?\s*pushEnabled\s*:\s*false/);
  assert.match(bridgeSrc, /beforeRevoke:\s*\(\)\s*=>\s*detachBrowserPushSubscription\(/);
  assert.match(signOutLibSrc, /serviceWorker\?\.getRegistration/);
  assert.doesNotMatch(signOutLibSrc, /serviceWorker\.ready/);

  // ConvexBridge strips mixed user-private fields immediately when !effectiveAuthenticated
  assert.match(bridgeSrc, /\.filter\(\(l\) => l\.isPublic\)[\s\S]*?upvotedByMe:\s*false/);
  assert.match(bridgeSrc, /isHost:\s*false,\s*guestNote:\s*undefined/);
  assert.match(bridgeSrc, /isMine:\s*false/);

  // AuthModal guards double-tap Sign Out, ShareReceiverClient surfaces sign-out status & avoids duplicate cleanup, and header wraps/truncates on mobile
  assert.match(modalsSrc, /disabled=\{loading\}[\s\S]*?Sign Out/);
  assert.match(appSrc, /clearedForUserIdRef/);
  assert.match(appSrc, /order-3 w-full lg:order-none lg:w-auto/);
  assert.match(appSrc, /max-w-\[118px\] sm:max-w-none truncate/);
  assert.match(shareClientSrc, /clearedForUserIdRef/);
  assert.match(shareClientSrc, /Signed out locally — server session revocation could not be verified\./);
});

test("multi-platform TikTok player/v1, IG /p/ posts, venue-media LRU/no-store, and Convex/client media invariants hold", () => {
  // 1. isSafeEmbedUrl supports TikTok player/v1 (bare or description/music_info) & IG /p/ while blocking spoof/ports/hashes
  assert.equal(isSafeEmbedUrl("https://www.tiktok.com/player/v1/7456123456789012345"), true);
  assert.equal(
    isSafeEmbedUrl(
      "https://www.tiktok.com/player/v1/7456123456789012345?description=1&music_info=1"
    ),
    true
  );
  assert.equal(
    isSafeEmbedUrl("https://www.tiktok.com/player/v1/7456123456789012345?autoplay=1"),
    false
  );
  assert.equal(isSafeEmbedUrl("https://www.instagram.com/p/D1PostCode9/embed/"), true);
  assert.equal(isSafeEmbedUrl("https://www.instagram.com/explore/D1PostCode9/embed/"), false);
  assert.equal(isSafeEmbedUrl("https://www.instagram.com:8443/p/D1PostCode9/embed/"), false);
  assert.equal(isSafeEmbedUrl("https://www.instagram.com/p/D1PostCode9/embed/#frag"), false);

  // 2. parseSupportedSocialPost distinguishes IG /p/ posts vs /reel/ reels
  const igPostItem = parseSupportedSocialPost("https://www.instagram.com/p/D1PostCode9/?igsh=xyz");
  assert.equal(igPostItem?.platform, "instagram");
  assert.equal(igPostItem?.kind, "post");
  assert.equal(igPostItem?.sourceUrl, "https://www.instagram.com/p/D1PostCode9/");
  assert.equal(igPostItem?.embedUrl, "https://www.instagram.com/p/D1PostCode9/embed/");

  const igReelItem = parseSupportedSocialPost("https://www.instagram.com/reel/C5YyXcuxKHM/");
  assert.equal(igReelItem?.platform, "instagram");
  assert.equal(igReelItem?.kind, "reel");
  assert.equal(igReelItem?.embedUrl, "https://www.instagram.com/reel/C5YyXcuxKHM/embed/");

  // 3. buildCanonicalVenueMedia supports instagram_post
  const canonicalPost = buildCanonicalVenueMedia("instagram_post", "D1PostCode9");
  assert.equal(canonicalPost.url, "https://www.instagram.com/p/D1PostCode9/");
  assert.equal(canonicalPost.embedUrl, "https://www.instagram.com/p/D1PostCode9/embed/");

  // 4. Source invariants for Convex listAllVenueMedia, venue-media route, VenueSheet, and SydneyTableApp
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const socialSrc = fs.readFileSync(path.join(fullstackDir, "convex", "social.ts"), "utf8");
  const venueMediaRouteSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "venue-media", "route.ts"),
    "utf8"
  );
  const sheetSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "VenueSheet.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );

  const listAllBlock =
    socialSrc.split("export const listAllVenueMedia = query(")[1]?.split("export const attachVenueMedia")[0] || "";
  assert.ok(listAllBlock.length > 0, "listAllVenueMedia query must exist");
  assert.match(listAllBlock, /\.withIndex\("by_createdAt"\)/);
  assert.match(listAllBlock, /buildCanonicalVenueMedia\(/);
  assert.doesNotMatch(listAllBlock, /addedByUserId/);

  assert.match(venueMediaRouteSrc, /MAX_CACHE_ENTRIES\s*=\s*600/);
  assert.match(venueMediaRouteSrc, /ERROR_CACHE_TTL_MS\s*=\s*60_000/);
  assert.match(venueMediaRouteSrc, /no-store/);
  assert.match(venueMediaRouteSrc, /redirect:\s*"error"/);

  assert.match(sheetSrc, /persist:\s*false/);
  assert.match(sheetSrc, /referrerPolicy="no-referrer"/);

  assert.ok(ACCOUNT_SCOPED_STORAGE_KEYS.includes("wg_venue_media_v1"));
  assert.match(appSrc, /WG_STORAGE_KEYS\s*=\s*ACCOUNT_SCOPED_STORAGE_KEYS/);
  assert.match(appSrc, /persistUserStorage\("wg_venue_media_v1"/);
});

test("storage-ownership.ts, SydneyTableApp.tsx, and ConvexBridge.tsx isolate offline/unauthenticated storage and reset failed probes", () => {
  // Offline fallback mode must purge previously authenticated user storage
  assert.equal(
    evaluateStorageOwnership({
      owner: "user_A",
      isLive: false,
      authResolved: false,
      userId: null
    }),
    "purge"
  );
  assert.equal(
    evaluateStorageOwnership({
      owner: "local",
      isLive: false,
      authResolved: false,
      userId: null
    }),
    "restore"
  );
  assert.equal(
    evaluateStorageOwnership({
      owner: null,
      isLive: false,
      authResolved: false,
      userId: null
    }),
    "restore"
  );

  // Live unresolved auth must defer storage hydration
  assert.equal(
    evaluateStorageOwnership({
      owner: "user_A",
      isLive: true,
      authResolved: false,
      userId: null
    }),
    "defer"
  );

  // Live signed-out (resolved) must purge authenticated user storage and allow local/null
  assert.equal(
    evaluateStorageOwnership({
      owner: "user_A",
      isLive: true,
      authResolved: true,
      userId: null
    }),
    "purge"
  );
  assert.equal(
    evaluateStorageOwnership({
      owner: "local",
      isLive: true,
      authResolved: true,
      userId: null
    }),
    "restore"
  );

  // Live signed-in must restore ONLY exact matching userId and purge mismatched/null/local
  assert.equal(
    evaluateStorageOwnership({
      owner: "user_A",
      isLive: true,
      authResolved: true,
      userId: "user_A"
    }),
    "restore"
  );
  for (const mismatchOwner of ["local", "user_B", null]) {
    assert.equal(
      evaluateStorageOwnership({
        owner: mismatchOwner,
        isLive: true,
        authResolved: true,
        userId: "user_A"
      }),
      "purge"
    );
  }

  const storageMap = new Map([
    ["wg_storage_owner", "user_A"],
    ["wg_calendar", "[{\"title\":\"Private\"}]"]
  ]);
  const fakeStorage = {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => {
      storageMap.set(k, String(v));
    },
    removeItem: (k) => {
      storageMap.delete(k);
    }
  };
  const keys = ["wg_saved", "wg_calendar", "wg_storage_owner"];

  // Write during unresolved auth must NOT overwrite wg_storage_owner to "local"
  const deferredWrite = writeAccountScopedStorage({
    storage: fakeStorage,
    keys,
    key: "wg_saved",
    value: ["bistecca"],
    isLive: true,
    authResolved: false,
    userId: null
  });
  assert.deepEqual(deferredWrite, { written: false, purged: false });
  assert.equal(fakeStorage.getItem("wg_storage_owner"), "user_A");
  assert.equal(
    evaluateStorageOwnership({
      owner: fakeStorage.getItem("wg_storage_owner"),
      isLive: true,
      authResolved: true,
      userId: null
    }),
    "purge"
  );

  // Offline fallback write by local session must purge user_A's keys before writing "local"
  const offlineWrite = writeAccountScopedStorage({
    storage: fakeStorage,
    keys,
    key: "wg_saved",
    value: ["single-o"],
    isLive: false,
    authResolved: false,
    userId: null
  });
  assert.deepEqual(offlineWrite, { written: true, purged: true });
  assert.equal(fakeStorage.getItem("wg_calendar"), null);
  assert.equal(fakeStorage.getItem("wg_saved"), JSON.stringify(["single-o"]));
  assert.equal(fakeStorage.getItem("wg_storage_owner"), "local");

  // Transient unresolved live auth (user_A -> null/unresolved -> user_A) must NEVER erase user_A's storage
  const transientDefer = planStorageOwnershipTransition({
    owner: "user_A",
    hasAnyStoredKey: true,
    isLive: true,
    authResolved: false,
    curUserId: null,
    prevResolvedUserId: "user_A",
    hydratedOwner: "user_A"
  });
  assert.deepEqual(transientDefer, {
    action: "defer",
    clearExisting: false,
    stampOwner: null,
    nextPrevUserId: "user_A",
    nextHydratedOwner: "user_A"
  });

  const reResolvedUserA = planStorageOwnershipTransition({
    owner: "user_A",
    hasAnyStoredKey: true,
    isLive: true,
    authResolved: true,
    curUserId: "user_A",
    prevResolvedUserId: transientDefer.nextPrevUserId,
    hydratedOwner: transientDefer.nextHydratedOwner
  });
  assert.deepEqual(reResolvedUserA, {
    action: "noop",
    clearExisting: false,
    stampOwner: "user_A",
    nextPrevUserId: "user_A",
    nextHydratedOwner: "user_A"
  });

  // Resolving signed out AFTER transient defer MUST purge user_A's storage
  const resolvedSignedOut = planStorageOwnershipTransition({
    owner: "user_A",
    hasAnyStoredKey: true,
    isLive: true,
    authResolved: true,
    curUserId: null,
    prevResolvedUserId: transientDefer.nextPrevUserId,
    hydratedOwner: transientDefer.nextHydratedOwner
  });
  assert.deepEqual(resolvedSignedOut, {
    action: "noop",
    clearExisting: true,
    stampOwner: null,
    nextPrevUserId: null,
    nextHydratedOwner: "local"
  });

  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );

  assert.match(appSrc, /planStorageOwnershipTransition\(/);
  assert.match(appSrc, /writeAccountScopedStorage\(/);
  assert.match(
    appSrc,
    /onMatchedVenueSave=[\s\S]*?if\s*\(convex\?\.isLive\s*&&\s*!convex\.authResolved\)/
  );
  const restoreFnMatch = appSrc.match(
    /const restoreAccountScopedStorage = useCallback\([\s\S]*?\[datasetsByCity\]\s*\);/
  );
  assert.ok(restoreFnMatch, "restoreAccountScopedStorage must exist");
  for (const k of [
    "wg_intents",
    "wg_visit_prompts",
    "wg_review_alerts",
    "wg_disliked",
    "wg_taste_prefs",
    "wg_wait_reports",
    "wg_calendar",
    "wg_venue_media_v1"
  ]) {
    assert.ok(
      restoreFnMatch[0].includes(`"${k}"`),
      `${k} must be restored inside restoreAccountScopedStorage`
    );
  }
  const mountDeepLinkMatch = appSrc.match(
    /\/\/ Hydrate URL deep-links[\s\S]*?\n\s*\}, \[\]\);/
  );
  assert.ok(mountDeepLinkMatch, "URL deep-link mount useEffect must exist");
  assert.doesNotMatch(
    mountDeepLinkMatch[0],
    /safeReadStorageJson\(|readLocalImportedMedia\(|"wg_calendar"|"wg_venue_media_v1"|"wg_intents"|"wg_visit_prompts"|"wg_review_alerts"|"wg_disliked"|"wg_taste_prefs"|"wg_wait_reports"/
  );
  assert.doesNotMatch(appSrc, /localStorage\.setItem\("wg_tried"/);

  for (const probeLabel of [
    "social:authProviders",
    "venues:listCommunityVenues:sydney",
    "venues:listCommunityVenues:melbourne",
    "venues:listLiveStatuses",
    "venues:listVenueIntegrations",
    "social:listAllVenueMedia",
    "push:config",
    "social:listVenueReviewStats",
    "social:listVenueReviews",
    "social:listMyIntents",
    "social:listLiveVenueWaits"
  ]) {
    const escaped = probeLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(
      bridgeSrc,
      new RegExp(`<QueryErrorBoundary\\s+label="${escaped}"[\\s\\S]*?onErrorReset=\\{`)
    );
  }
  assert.match(
    bridgeSrc,
    /api\.social\.listMyIntents,\s*\n\s*authenticated \? \{\} : "skip"/
  );
  assert.match(
    bridgeSrc,
    /<VenueIntentsProbe\s*\n\s*authenticated=\{effectiveAuthenticated\}/
  );
});

test("Stage 2 collab voting validators, Melbourne itinerary parity, media relevance & JSON parity hold", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const repoRoot = path.resolve(fullstackDir, "..");

  // 1. Validators for spot votes & multi-city seed list parity
  assert.equal(validateSpotVote("must_go"), "must_go");
  assert.equal(validateSpotVote("maybe"), "maybe");
  assert.equal(validateSpotVote("pass"), "pass");
  assert.throws(() => validateSpotVote("bogus"), /Spot vote must be/i);
  assert.equal(validateSpotKey(" bistecca "), "bistecca");
  assert.throws(() => validateSpotKey(""), /spotKey must be at least 1 character/i);
  assert.equal(sanitizeSpotVoteNote("  Great   for 6+ people\n"), "Great for 6+ people");
  assert.equal(sanitizeSpotVoteNote("   "), undefined);
  assert.equal(computeSpotConsensusScore({ mustGo: 2, maybe: 1, pass: 1 }), 5);
  assert.equal(validateListCity("melbourne"), "melbourne");
  assert.equal(validateListCity(undefined), "sydney");

  for (const seed of SEED_PUBLIC_LISTS) {
    assert.ok(
      KNOWN_SEED_LIST_KEYS.has(seed.id),
      `KNOWN_SEED_LIST_KEYS must include ${seed.id}`
    );
  }
  assert.ok(KNOWN_SEED_LIST_KEYS.has("seed-melb-laneways"));
  assert.ok(KNOWN_SEED_LIST_KEYS.has("seed-melb-fitzroy-crawl"));

  // 2. Social backend collab vote + public list safety + Web Push + toggleVenueInList invariants
  const schemaSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "schema.ts"),
    "utf8"
  );
  const socialSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "social.ts"),
    "utf8"
  );
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );

  assert.match(schemaSrc, /listSpotVotes:\s*defineTable\(/);
  assert.match(schemaSrc, /by_list_spot_user/);

  const voteFnMatch = socialSrc.match(
    /export const voteListSpot = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(voteFnMatch, "voteListSpot mutation must exist");
  assert.match(voteFnMatch[1], /getActiveAuthUserId/);
  assert.match(voteFnMatch[1], /Only the owner or joined co-editors can vote on spots/);
  assert.match(voteFnMatch[1], /Spot is not present in this list/);
  assert.match(voteFnMatch[1], /notifyListCoEditors\(/);

  assert.match(socialSrc, /internal\.pushActions\.sendPushToUsers/);
  assert.match(socialSrc, /uid === actorUserId/);

  const pubListsMatch = socialSrc.match(
    /export const listPublicLists = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(pubListsMatch, "listPublicLists query must exist");
  assert.match(pubListsMatch[1], /withIndex\("by_public"/);
  assert.doesNotMatch(pubListsMatch[1], /inviteCode:\s*doc\.inviteCode/);
  assert.doesNotMatch(pubListsMatch[1], /userId:\s*doc\.userId/);

  const delFnMatch = socialSrc.match(
    /export const deleteUserList = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(delFnMatch);
  assert.match(delFnMatch[1], /listSpotVotes/);

  // Ensure legacy invariants stay untouched
  const toggleFnMatch = socialSrc.match(
    /export const toggleVenueInList = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(toggleFnMatch);
  assert.match(toggleFnMatch[1], /list\.userId\s*!==\s*userId/);
  assert.match(toggleFnMatch[1], /100/);
  assert.doesNotMatch(bridgeSrc, /recordClickEvent/);

  // 3. Melbourne itinerary clustering, Markdown & KML
  const melbPlaces = [
    {
      id: "lune-fitzroy",
      name: "Lune Croissanterie",
      category: "Bakery & Croissants",
      neighborhood: "Fitzroy",
      address: "119 Rose St, Fitzroy VIC",
      lat: -37.79808,
      lng: 144.97932,
      note: "Twice-baked almond croissant",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=-37.79808,144.97932",
      directionsUrl: "https://www.google.com/maps/dir/?api=1&destination=-37.79808,144.97932"
    },
    {
      id: "soi-38",
      name: "Soi 38",
      category: "Malaysian & SE Asian",
      neighborhood: "Melbourne CBD",
      address: "38 McIlwraith Pl, Melbourne VIC",
      lat: -37.81302,
      lng: 144.97223,
      note: "Boat noodles",
      googleMapsUrl: "https://www.google.com/maps/search/?api=1&query=-37.81302,144.97223",
      directionsUrl: "https://www.google.com/maps/dir/?api=1&destination=-37.81302,144.97223"
    }
  ];
  const melbMeta = new Map([
    ["lune-fitzroy", { cuisine: "Bakery & Croissants", walk_min: 18 }],
    ["soi-38", { cuisine: "Malaysian & SE Asian", walk_min: 9 }]
  ]);
  const melbDays = buildDayByDayItinerary(melbPlaces, melbMeta, {
    city: "melbourne",
    maxDays: 2
  });
  assert.ok(melbDays.length >= 1);
  const melbMd = buildItineraryMarkdown("Melbourne Crawl", melbDays, "melbourne");
  assert.match(melbMd, /Melbourne Day-by-Day Food Itinerary/);
  assert.match(melbMd, /from CBD/);
  assert.doesNotMatch(melbMd, /ICC Sydney/);
  const melbKml = buildItineraryKml("Melbourne Crawl", "@tester", melbDays, "melbourne");
  assert.doesNotMatch(melbKml, /ICC Sydney/);

  // 4. Shared media relevance negative & cross-city filter
  assert.equal(
    isRelevantVenueVideoTitle("Bistecca Sydney Steakhouse Review #shorts", "Bistecca", "Sydney CBD", "Sydney"),
    true
  );
  assert.equal(
    isRelevantVenueVideoTitle("Patricia Coffee Brewers Melbourne #coffee", "Patricia Coffee Brewers", "Melbourne CBD", "Melbourne"),
    true
  );
  assert.equal(
    isRelevantVenueVideoTitle("Love Florian Cafe? You'll Love Florian Homewares #shorts", "Florian Eatery", "Carlton", "Melbourne"),
    false
  );
  assert.equal(
    isRelevantVenueVideoTitle("Where to eat post 10pm in Sydney #sydneyfoodie", "Yang Thai", "Melbourne CBD", "Melbourne"),
    false
  );
  assert.equal(
    isRelevantVenueVideoTitle("Bistecca Official Music Video ft. DJ", "Bistecca", "Sydney CBD", "Sydney"),
    false
  );
  assert.equal(
    isRelevantVenueVideoTitle("Minecraft Gameplay Bistro Build Episode 4", "Bistro", "CBD", "Sydney"),
    false
  );

  // 5. Enriched JSON parity between root/data and fullstack/data
  for (const rel of ["enriched_media_and_events.json", "melbourne_enriched_media.json", "creator_avatars.json"]) {
    const fsBytes = fs.readFileSync(path.join(fullstackDir, "data", rel), "utf8");
    const rootBytes = fs.readFileSync(path.join(repoRoot, "data", rel), "utf8");
    assert.equal(fsBytes, rootBytes, `${rel} must be identical in root data/ and fullstack/data/`);
  }

  // 6. WatchListModal voting/host wiring, OG shared-list city/consensus cards, & API v1 rate-limit/city checks
  const watchSrc = fs.readFileSync(
    path.join(fullstackDir, "src/components/WatchListModal.tsx"),
    "utf8"
  );
  assert.match(watchSrc, /\bonVoteSpot\b/);
  assert.match(watchSrc, /\bonHostTableFromList\b/);
  assert.match(watchSrc, /Host Here/);

  const ogSrc = fs.readFileSync(
    path.join(fullstackDir, "src/app/api/og/route.tsx"),
    "utf8"
  );
  assert.match(ogSrc, /matchedList\?\.city/);
  assert.match(ogSrc, /COLLAB GROUP LIST/);
  assert.doesNotMatch(ogSrc, /inviteCode|userId/);

  for (const routeRel of [
    "src/app/api/v1/venues/route.ts",
    "src/app/api/v1/venues/[id]/route.ts",
    "src/app/api/v1/pick/route.ts",
    "src/app/api/v1/meta/route.ts"
  ]) {
    const rSrc = fs.readFileSync(path.join(fullstackDir, routeRel), "utf8");
    assert.match(rSrc, /checkRateLimit\(/, `${routeRel} must rate-limit`);
    assert.match(rSrc, /status:\s*429\b/, `${routeRel} must return 429 on limit`);
    assert.match(rSrc, /melbourne/, `${routeRel} must support melbourne city routing`);
  }
});

test("booking embed allowlist, resolver, SevenRooms slot parser, CSP & booking-slots API guards", () => {
  // 1. Strict booking embed allowlist vs media-only isSafeEmbedUrl
  assert.equal(
    isSafeBookingEmbedUrl(
      "https://www.sevenrooms.com/explore/bistecca/reservations/create/search?date=12-08-2026&start_time=19%3A00&party_size=2"
    ),
    true
  );
  assert.equal(
    isSafeBookingEmbedUrl(
      "https://bookings.nowbookit.com/?accountid=dd9d57a5-562b-4147-bf76-5c50ac309d37&venueid=10180&theme=light"
    ),
    true
  );
  assert.equal(
    isSafeBookingEmbedUrl(
      "https://www.opentable.com.au/widget/reservation/canvas?rid=60911&lang=en-AU"
    ),
    true
  );
  assert.equal(
    isSafeBookingEmbedUrl("https://evil.example/explore/bistecca/reservations/create/search"),
    false
  );
  assert.equal(
    isSafeBookingEmbedUrl("http://www.sevenrooms.com/explore/bistecca/reservations/create/search"),
    false
  );
  assert.equal(
    isSafeBookingEmbedUrl("https://www.sevenrooms.com:8443/explore/bistecca/reservations/create/search"),
    false
  );
  assert.equal(
    isSafeBookingEmbedUrl("https://www.sevenrooms.com/explore/bistecca/reservations/create/search#frag"),
    false
  );
  assert.equal(
    isSafeBookingEmbedUrl("https://bookings.nowbookit.com/?accountid=not-uuid&venueid=abc"),
    false
  );
  // Social-media isSafeEmbedUrl must remain restricted (never allow booking hosts)
  assert.equal(
    isSafeEmbedUrl("https://www.sevenrooms.com/explore/bistecca/reservations/create/search"),
    false
  );

  // 2. Date normalization & resolver modes (embedded, external, walk_in, closed)
  assert.equal(normalizeBookingDateTime("2026-02-31T19:00").iso, "2026-12-08T19:00");
  assert.equal(normalizeBookingDateTime("2026-12-09T20:15").srDate, "12-09-2026");

  const srResolved = resolveVenueBooking(
    {
      business_status: "OPERATIONAL",
      booking_mode: "embedded",
      booking_provider: "SevenRooms",
      booking_embed_type: "sevenrooms",
      booking_embed_id: "bistecca"
    },
    { dateTimeLocal: "2026-12-09T19:30", guests: 4 }
  );
  assert.equal(srResolved.mode, "embedded");
  assert.equal(isSafeBookingEmbedUrl(srResolved.embedUrl), true);

  const walkInResolved = resolveVenueBooking({
    business_status: "OPERATIONAL",
    booking_mode: "walk_in",
    booking_url: "https://www.google.com/maps/search/?api=1&query=Bornga"
  });
  assert.equal(walkInResolved.mode, "walk_in");
  assert.equal(walkInResolved.embedUrl, null);
  assert.equal(walkInResolved.externalUrl, null);

  const closedResolved = resolveVenueBooking({
    business_status: "CLOSED_PERMANENTLY",
    booking_mode: "embedded",
    booking_embed_type: "sevenrooms",
    booking_embed_id: "bistecca"
  });
  assert.equal(closedResolved.isClosed, true);
  assert.equal(closedResolved.mode, "walk_in");

  // 3. SevenRooms time slot parser handles both 24h ("15:00") and 12h ("3:00 PM") formats
  assert.deepEqual(parseSevenRoomsTimeTo24h("19:30"), {
    time24: "19:30",
    label: "7:30 PM",
    minutes: 1170
  });
  assert.deepEqual(parseSevenRoomsTimeTo24h("3:00 PM"), {
    time24: "15:00",
    label: "3:00 PM",
    minutes: 900
  });
  const slots = selectNearestBookingSlots(
    [
      {
        title: "Dinner",
        times: [
          { time: "17:00", type: "book" },
          { time: "6:45 PM", type: "book" },
          { time: "19:00", type: "waitlist" },
          { time: "7:15 PM", type: "book" }
        ]
      }
    ],
    "19:00",
    8
  );
  assert.deepEqual(
    slots.map((s) => s.time24),
    ["17:00", "18:45", "19:15"]
  );

  // 4. ICS generation & escaping
  const ics = buildBookingIcsContent(
    {
      id: "bistecca",
      name: "Bistecca",
      address: "3 Dalley St, Sydney NSW",
      neighborhood: "CBD",
      tips: "Florentine steak"
    },
    "2026-12-08T19:00",
    2
  );
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /SUMMARY:Table at Bistecca \(2p\)/);

  // 5. Next.config.ts CSP, /api/booking-slots route guards, referrals & storage-ownership key
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const nextCfg = fs.readFileSync(path.join(fullstackDir, "next.config.ts"), "utf8");
  assert.match(nextCfg, /https:\/\/www\.sevenrooms\.com/);
  assert.match(nextCfg, /https:\/\/bookings\.nowbookit\.com/);
  assert.match(nextCfg, /https:\/\/www\.opentable\.com\.au/);

  const slotsRoute = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "booking-slots", "route.ts"),
    "utf8"
  );
  const availLibSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "booking-availability.ts"),
    "utf8"
  );
  assert.match(slotsRoute, /export const runtime = "nodejs"/);
  assert.match(slotsRoute, /checkRateLimitDistributed\(/);
  assert.match(slotsRoute, /loadMultiCityAtlasData\(/);
  assert.match(slotsRoute, /fetchVenueBookingSlots\(/);
  assert.match(availLibSrc, /readStreamTextBounded\(/);
  assert.match(availLibSrc, /redirect:\s*"error"/);
  assert.match(availLibSrc, /"num_days",\s*"1"/);

  const referralsSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "referrals.ts"),
    "utf8"
  );
  assert.match(referralsSrc, /eatclub\.com\.au\/venues\/sydney/);
  assert.match(referralsSrc, /eatclub\.com\.au\/venues\/melbourne/);

  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );
  assert.match(appSrc, /"wg_bookings"/);
  assert.match(appSrc, /resolveCatalogCreator\(/);
  assert.match(appSrc, /v\.creators\.some\(/);
});

test("resolveCatalogCreator normalizes missing @ and mixed case", () => {
  const sampleVenues = [
    {
      id: "single-o",
      name: "Single O",
      tier: "top10",
      cuisine: "Coffee & Cafes",
      category: "Coffee & Cafes",
      neighborhood: "Surry Hills",
      handles: [{ handle: "@justiinqin", url: "https://x.com/justiinqin/status/1" }],
      creators: [{ handle: "@JustiinQin", platform: "x", url: "https://x.com/justiinqin/status/1" }]
    }
  ];
  assert.equal(resolveCatalogCreator(sampleVenues, "justiinqin"), "@justiinqin");
  assert.equal(resolveCatalogCreator(sampleVenues, "@JustiinQin"), "@justiinqin");
});

test("iOS Safari modal hit-testing, scroll lock, and safe z-index layering invariants hold", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const modalLockSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "modal-lock.ts"),
    "utf8"
  );
  const modalShellSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ModalShell.tsx"),
    "utf8"
  );
  const componentsDir = path.join(fullstackDir, "src", "components");
  const componentFiles = fs
    .readdirSync(componentsDir)
    .filter((f) => f.endsWith(".tsx"))
    .sort();

  // modal-lock.ts never mutates documentElement overflow, uses ref-counted lock & iOS touchmove scoping
  assert.doesNotMatch(modalLockSrc, /documentElement\.style\.overflow/);
  assert.match(modalLockSrc, /export function isIosTouchDevice\(/);
  assert.match(modalLockSrc, /export function acquireModalScrollLock\(/);
  assert.match(modalLockSrc, /export function useSafeModalViewport\(/);
  assert.match(modalLockSrc, /rawDiff > 110/);
  assert.doesNotMatch(
    modalLockSrc,
    /addEventListener\(\s*["'](?:touchstart|touchend|pointerdown)["']/
  );

  // ModalShell.tsx enforces canonical z-layers, portal, isolate/overflow-hidden, safe viewport & sibling <button> backdrop
  assert.match(modalShellSrc, /export const MODAL_LAYERS\s*=/);
  for (const token of ['"z-50"', '"z-[60]"', '"z-[70]"', '"z-[75]"', '"z-[80]"']) {
    assert.ok(modalShellSrc.includes(token), `ModalShell must define layer ${token}`);
  }
  assert.match(modalShellSrc, /\bcreatePortal\(/);
  assert.match(modalShellSrc, /\buseSafeModalViewport\(/);
  assert.match(modalShellSrc, /fixed inset-0[\s\S]{0,120}\bisolate\b[\s\S]{0,120}\boverflow-hidden\b/);
  assert.match(
    modalShellSrc,
    /<button[\s\S]{0,300}cursor-pointer[\s\S]{0,300}touch-none[\s\S]{0,300}onPointerDown[\s\S]{0,300}onPointerCancel[\s\S]{0,300}onClick/
  );
  assert.doesNotMatch(modalShellSrc, /\banim-arc-in\b/);

  // Repo-wide scan across all src/components/*.tsx (excluding ModalShell.tsx)
  // Allows CommandFilterBar's inline `absolute` non-modal popover (no `aria-modal`, no `fixed inset-0`).
  const nonShellComponents = componentFiles.filter((f) => f !== "ModalShell.tsx");
  assert.ok(nonShellComponents.length >= 10, "Expected full components scan");

  for (const name of nonShellComponents) {
    const src = fs.readFileSync(path.join(componentsDir, name), "utf8");
    assert.doesNotMatch(
      src,
      /\baria-modal\b/,
      `${name} must delegate aria-modal portals to <ModalShell>`
    );
    assert.doesNotMatch(
      src,
      /fixed[^"\n`]*inset-0[\s\S]{0,260}role="dialog"/,
      `${name} must use <ModalShell> instead of ad-hoc fixed inset-0 role="dialog"`
    );
    assert.doesNotMatch(
      src,
      /role="dialog"[\s\S]{0,260}fixed[^"\n`]*inset-0/,
      `${name} must use <ModalShell> instead of ad-hoc role="dialog" fixed inset-0`
    );
    assert.doesNotMatch(
      src,
      /document\.documentElement\.style\.overflow\s*=\s*["']hidden["']/,
      `${name} must not mutate html overflow`
    );
    assert.doesNotMatch(
      src,
      /document\.body\.style\.overflow\s*=\s*["']hidden["']/,
      `${name} must delegate body overflow lock to modal-lock.ts`
    );
    assert.doesNotMatch(
      src,
      /top:\s*vpBounds\.top/,
      `${name} must not shift fixed overlay top via vpBounds.top`
    );
    assert.doesNotMatch(
      src,
      /fixed[^"\n`]*inset-0[^"\n`]*overflow-y-auto/,
      `${name} must keep fixed inset-0 overlay overflow-hidden with internal scroll container`
    );
    for (const [, cls] of src.matchAll(/backdropClassName="([^"]*)"/g)) {
      assert.doesNotMatch(
        cls,
        /(?:^|\s)backdrop-blur(?:-|\s|\[|$)/,
        `${name} backdropClassName must responsive-prefix backdrop-blur`
      );
    }
    if (src.includes("<ModalShell")) {
      assert.doesNotMatch(
        src,
        /(?<![a-zA-Z0-9_-])(?:max-h|h)-\[\d+vh\]/,
        `${name} must use dvh rather than vh inside <ModalShell>`
      );
    }
    assert.doesNotMatch(
      src,
      /key=\{\s*sessionResetKey\s*\}/,
      `${name} must namespace key={\`<name>-\${sessionResetKey}\`} uniquely instead of bare key={sessionResetKey}`
    );
    const seenResetKeys = new Set();
    for (const [, resetKeyExpr] of src.matchAll(
      /key=\{(`[^`]*\$\{sessionResetKey\}[^`]*`)\}/g
    )) {
      assert.ok(
        !seenResetKeys.has(resetKeyExpr),
        `${name} must not reuse duplicate reset key ${resetKeyExpr}`
      );
      seenResetKeys.add(resetKeyExpr);
    }
  }

  const readComp = (file) => fs.readFileSync(path.join(componentsDir, file), "utf8");

  for (const modalFile of [
    "Modals.tsx",
    "BookingModal.tsx",
    "SubmitSpotModal.tsx",
    "CityAndTrends.tsx",
    "CommandFilterBar.tsx",
    "ListCollabModal.tsx",
    "ListExportModal.tsx",
    "WatchListModal.tsx"
  ]) {
    assert.doesNotMatch(
      readComp(modalFile),
      /\banim-arc-in\b/,
      `${modalFile} must use anim-modal-fade rather than transform-animated anim-arc-in`
    );
  }
  const calendarSyncSlice = readComp("BenchAndListsViews.tsx").match(
    /export function CalendarSyncModal\([\s\S]*$/
  );
  assert.ok(calendarSyncSlice, "CalendarSyncModal must exist in BenchAndListsViews.tsx");
  assert.doesNotMatch(
    calendarSyncSlice[0],
    /\banim-arc-in\b/,
    "CalendarSyncModal must use anim-modal-fade rather than transform-animated anim-arc-in"
  );
  for (const name of nonShellComponents) {
    const src = readComp(name);
    if (!src.includes("<ModalShell")) continue;
    assert.doesNotMatch(
      src,
      /<ModalShell[\s\S]{0,500}anim-arc-in/,
      `${name} <ModalShell> card must use anim-modal-fade rather than anim-arc-in`
    );
  }

  // Layer order: auth (z-[80]) > priority (z-[75]) > modal (z-[70]) > lightbox (z-[60]) > sheet (z-50)
  assert.match(readComp("Modals.tsx"), /layer="auth"/);
  assert.match(readComp("Modals.tsx"), /layer="modal"/);
  assert.match(readComp("SubmitSpotModal.tsx"), /layer="priority"/);
  for (const modalFile of [
    "BenchAndListsViews.tsx",
    "BookingModal.tsx",
    "CityAndTrends.tsx",
    "CommandFilterBar.tsx",
    "ListCollabModal.tsx",
    "ListExportModal.tsx",
    "WatchListModal.tsx",
    "SydneyTableApp.tsx"
  ]) {
    assert.match(
      readComp(modalFile),
      /layer="modal"/,
      `${modalFile} must render on <ModalShell layer="modal">`
    );
  }
  const venueSheetSrc = readComp("VenueSheet.tsx");
  assert.match(venueSheetSrc, /layer="sheet"/);
  assert.match(venueSheetSrc, /layer="lightbox"/);
});

test("Booking v2 security: Convex userBookings validation, auth-gating, post_booking prompts, tonight availability & SKILL parity", () => {
  // 1. Booking time parsing & validation
  const sydMs = parseCityLocalDateTimeMs("2026-12-08T19:00", "sydney");
  assert.equal(new Date(sydMs).toISOString(), "2026-12-08T08:00:00.000Z");
  assert.throws(() => parseCityLocalDateTimeMs("2026-02-30T19:00", "sydney"));
  assert.throws(() => parseCityLocalDateTimeMs("2020-01-01T12:00", "sydney"));

  assert.equal(validateBookingGuests(4), 4);
  assert.throws(() => validateBookingGuests(0));
  assert.throws(() => validateBookingGuests(21));
  assert.throws(() => validateBookingGuests(2.5));

  assert.equal(
    validateOptionalHttpsBookingUrl("https://www.sevenrooms.com/reservations/xopp"),
    "https://www.sevenrooms.com/reservations/xopp"
  );
  assert.throws(() => validateOptionalHttpsBookingUrl("http://sevenrooms.com/reservations/xopp"));
  assert.throws(() => validateOptionalHttpsBookingUrl("javascript:alert(1)"));
  assert.throws(() => validateOptionalHttpsBookingUrl("https://u:p@sevenrooms.com/x"));

  // 2. Push reminder window selection & idempotency
  const bookingStart = sydMs;
  assert.equal(
    selectDueBookingReminderWindow(bookingStart, bookingStart - 110 * 60_000),
    "2h"
  );
  assert.equal(
    selectDueBookingReminderWindow(bookingStart, bookingStart - 110 * 60_000, Date.now()),
    null
  );
  assert.equal(
    selectDueBookingReminderWindow(bookingStart, bookingStart - 25 * 60_000),
    "30m"
  );
  assert.equal(
    selectDueBookingReminderWindow(bookingStart, bookingStart - 25 * 60_000, Date.now(), Date.now()),
    null
  );
  assert.equal(
    selectDueBookingReminderWindow(bookingStart, bookingStart - 4 * 3_600_000),
    null
  );

  // 3. Post-booking review prompt trigger fires after 90m meal ends and skips reviewed or future bookings
  const baseStart = parseBookingDateTimeLocalMs("2026-12-08T19:00", "sydney");
  assert.ok(baseStart !== null);
  const venues = [
    {
      id: "xopp-darling-square",
      name: "XOPP",
      lat: -33.878,
      lng: 151.202
    }
  ];
  const tooEarly = reconcileVisitPrompts(EMPTY_VISIT_PROMPT_STORE, {
    venues,
    triedMap: {},
    intents: [],
    bookings: [{ venueId: "xopp-darling-square", dateTimeLocal: "2026-12-08T19:00", city: "sydney" }],
    nowMs: baseStart + 30 * 60_000
  });
  assert.equal(tooEarly.prompts.length, 0);

  const afterMeal = reconcileVisitPrompts(EMPTY_VISIT_PROMPT_STORE, {
    venues,
    triedMap: {},
    intents: [],
    bookings: [{ venueId: "xopp-darling-square", dateTimeLocal: "2026-12-08T19:00", city: "sydney" }],
    nowMs: baseStart + BOOKING_MEAL_DURATION_MS + 10 * 60_000
  });
  assert.equal(afterMeal.prompts.length, 1);
  assert.equal(afterMeal.prompts[0].trigger, "post_booking");
  assert.equal(afterMeal.prompts[0].venueId, "xopp-darling-square");

  const alreadyReviewed = reconcileVisitPrompts(afterMeal, {
    venues,
    triedMap: { "xopp-darling-square": { venueId: "xopp-darling-square", rating: 5, note: "Amazing", triedAtLabel: "Now" } },
    intents: [],
    bookings: [{ venueId: "xopp-darling-square", dateTimeLocal: "2026-12-08T19:00", city: "sydney" }],
    nowMs: baseStart + BOOKING_MEAL_DURATION_MS + 15 * 60_000
  });
  assert.equal(alreadyReviewed.prompts.length, 0);

  // 4. ConvexBridge booking query skip gating + availability SSRF/rate-limit guards + SKILL parity
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const repoRoot = path.resolve(fullstackDir, "..");
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );
  assert.match(bridgeSrc, /useQuery\(\s*api\.saved\.listMyBookings,\s*authenticated\s*\?\s*\{\}\s*:\s*"skip"\s*\)/);
  assert.match(bridgeSrc, /liveBookings:\s*effectiveAuthenticated\s*\?\s*\(liveBookings\s*\?\?\s*\[\]\)\s*:\s*\[\]/);

  const availRoute = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "booking-availability", "route.ts"),
    "utf8"
  );
  assert.match(availRoute, /export const runtime = "nodejs"/);
  assert.match(availRoute, /checkRateLimitDistributed\(/);

  const availLib = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "booking-availability.ts"),
    "utf8"
  );
  assert.match(availLib, /redirect:\s*"error"/);
  assert.match(availLib, /readStreamTextBounded\(/);
  assert.match(availLib, /MAX_BOOKING_SLOTS_RESPONSE_BYTES\s*=\s*786_432/);

  const rootSkill = fs.readFileSync(path.join(repoRoot, "cli", "SKILL.md"), "utf8");
  const publicSkill = fs.readFileSync(path.join(fullstackDir, "public", "skill.md"), "utf8");
  assert.equal(rootSkill, publicSkill, "cli/SKILL.md and fullstack/public/skill.md must stay identical");
});

test("Booking v3 UI follow-ups: party/day selectors, clickable slot chips, map highlight & MeetupsView live slots", () => {
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const filterSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "CommandFilterBar.tsx"),
    "utf8"
  );
  assert.match(filterSrc, /tablesTonightGuests/);
  assert.match(filterSrc, /tablesTonightDay/);
  assert.match(filterSrc, /\(\[2,\s*4,\s*6\]\s*as const\)/);

  const cardSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "VenueCard.tsx"),
    "utf8"
  );
  assert.match(cardSrc, /onBookSlot\(venue,\s*slot\.time24\)/);
  assert.match(cardSrc, /tonightSlotDayLabel/);

  const mapSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "VectorClusterMap.tsx"),
    "utf8"
  );
  assert.match(mapSrc, /has_tonight_table/);
  assert.match(mapSrc, /tonight_count/);
  assert.match(mapSrc, /#0F9D58/);

  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );
  assert.match(appSrc, /resolveCityBookingDateIso/);
  assert.match(appSrc, /handleBookTonightSlot/);
  assert.match(appSrc, /guests=\$\{tablesTonightGuests\}/);

  const meetupsSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "MeetupsView.tsx"),
    "utf8"
  );
  assert.match(meetupsSrc, /\/api\/booking-slots\?venueId=/);
  assert.match(meetupsSrc, /new AbortController\(\)/);
  assert.match(meetupsSrc, /controller\.abort\(\)/);
  assert.match(meetupsSrc, /supportsLiveSevenRooms/);
});

test("Codex review media hardenings: thumbnail parity/canonicalization, TikTok embed post parsing, delta sync, and cache propagation", () => {
  // 1. Client & Convex thumbnail validators reject query/fragment/port/backslash/control chars and reconstruct canonical HTTPS URLs
  for (const unsafeThumb of [
    "https://p16-sign-sg.tiktokcdn.com/img.jpg?x=1",
    "https://p16-sign-sg.tiktokcdn.com/img.jpg#frag",
    "https://p16-sign-sg.tiktokcdn.com:8443/img.jpg",
    "https://evil.com\\.tiktokcdn.com/img.jpg",
    "https://p16-sign-sg.tiktokcdn.com/",
    "https://p16-sign-sg.tiktokcdn.com/\u0007img.jpg",
    "https://evil-tiktokcdn.com/img.jpg"
  ]) {
    assert.equal(isAllowedTikTokThumbnailUrl(unsafeThumb), false, `Expected client rejection for ${unsafeThumb}`);
    assert.equal(sanitizeTikTokThumbnailUrl(unsafeThumb), undefined);
    assert.equal(validateVenueMediaThumbnail(unsafeThumb), undefined, `Expected Convex rejection for ${unsafeThumb}`);
  }
  assert.equal(
    sanitizeTikTokThumbnailUrl("  https://P16-Sign-SG.tiktokcdn.com:443/obj/img.jpg  "),
    "https://p16-sign-sg.tiktokcdn.com/obj/img.jpg"
  );
  assert.equal(
    validateVenueMediaThumbnail("https://P16-Sign-SG.tiktokcdn-in.com/obj/img.jpg"),
    "https://p16-sign-sg.tiktokcdn-in.com/obj/img.jpg"
  );
  assert.equal(
    validateVenueMediaThumbnail("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"),
    "https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg"
  );
  assert.equal(
    validateVenueMediaThumbnail("https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg?sqp=1"),
    undefined
  );

  // 2. parseSupportedSocialPost recognizes TikTok player/v1 and embed/v2 paths
  const ttPlayer = parseSupportedSocialPost(
    "https://www.tiktok.com/player/v1/7456123456789012345?description=1&music_info=1"
  );
  assert.equal(ttPlayer?.platform, "tiktok");
  assert.equal(ttPlayer?.isShortLink, false);
  assert.equal(ttPlayer?.videoId, "7456123456789012345");

  const ttEmbedV2 = parseSupportedSocialPost(
    "https://www.tiktok.com/embed/v2/7456123456789012345"
  );
  assert.equal(ttEmbedV2?.platform, "tiktok");
  assert.equal(ttEmbedV2?.videoId, "7456123456789012345");

  // 3. Source invariants for Convex confirmed-only write delta, single-write LRU cache + oEmbed error propagation, and VenueSheet no-store retry
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );
  const sheetSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "VenueSheet.tsx"),
    "utf8"
  );
  const venueMediaSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "venue-media", "route.ts"),
    "utf8"
  );

  assert.match(appSrc, /const confirmedTtIds = new Set\([\s\S]*?convex\?\.liveVenueMedia/);
  assert.doesNotMatch(appSrc, /existingVenue\?\.tiktok_videos/);

  assert.match(venueMediaSrc, /sawOembed429/);
  assert.match(venueMediaSrc, /sawOembedError/);
  assert.match(venueMediaSrc, /if\s*\(mediaCache\.has\(cacheKey\)\)\s*\{\s*mediaCache\.delete\(cacheKey\)/);
  assert.match(venueMediaSrc, /inflightLookups\s*=\s*new Map<\s*string,\s*Promise<\{\s*payload:\s*DiscoveryPayload;\s*transientError:\s*boolean\s*\}>/);

  assert.match(sheetSrc, /cacheControl\.includes\("no-store"\)/);
  assert.match(sheetSrc, /if\s*\(!hasTransientStatus\)\s*\{\s*autoFetchedVenues\.add\(cacheKey\)/);
});

test("feedback pipeline sanitization, PR URL/branch validation, webhook HMAC, and in-app browser detection", () => {
  // 1. Public PR sanitization strips HTML, emails, tokens, markdown images, @mentions, and auto-closing keywords
  const dirty =
    "Check <script>alert(1)</script> email alice@example.com token ghp_1234567890abcdef sk_live_1234567890abcdef eyJhbGciOiJIUzI1NiJ9.payload123456.sig ![x](https://evil.test/p.png) @octocat fixes #42";
  const cleaned = sanitizeForPublicPr(dirty);
  assert.equal(cleaned.includes("<script>"), false);
  assert.equal(cleaned.includes("alice@example.com"), false);
  assert.equal(cleaned.includes("[redacted-email]"), true);
  assert.equal(cleaned.includes("ghp_1234567890abcdef"), false);
  assert.equal(cleaned.includes("sk_live_1234567890abcdef"), false);
  assert.equal(cleaned.includes("eyJhbGciOiJIUzI1NiJ9"), false);
  assert.equal(cleaned.includes("[redacted-token]"), true);
  assert.equal(cleaned.includes("![x]"), false);
  assert.equal(cleaned.includes("[image omitted]"), true);
  assert.equal(cleaned.includes("`@octocat`"), true);
  assert.equal(cleaned.includes("fixes `#42`"), true);

  // 2. Strict PR URL, branch, and key validators (client + Convex parity)
  assert.equal(isValidFeedbackKey("fb-20261207-a1b2c3d4"), true);
  assert.equal(validateFeedbackKey("fb-20261207-a1b2c3d4"), "fb-20261207-a1b2c3d4");
  assert.equal(isValidFeedbackKey("../etc/passwd"), false);
  assert.throws(() => validateFeedbackKey("bad-key"), /Invalid feedback key/i);

  assert.equal(isValidFeedbackBranchName("feedback/fb-20261207-a1b2c3d4"), true);
  assert.equal(
    validateFeedbackBranchName("feedback/fb-20261207-a1b2c3d4"),
    "feedback/fb-20261207-a1b2c3d4"
  );
  assert.equal(isValidFeedbackBranchName("main"), false);
  assert.throws(() => validateFeedbackBranchName("feedback/../main"), /Invalid feedback branch/i);

  assert.equal(
    isValidFeedbackPrUrl("https://github.com/SassDude/neurips-2026-sydney-food-map/pull/99"),
    true
  );
  assert.equal(
    validateFeedbackPrUrl("https://github.com/SassDude/neurips-2026-sydney-food-map/pull/99"),
    "https://github.com/SassDude/neurips-2026-sydney-food-map/pull/99"
  );
  for (const badUrl of [
    "https://github.com/evil/repo/pull/1",
    "https://github.com/SassDude/neurips-2026-sydney-food-map/pull/99?x=1",
    "https://github.com/SassDude/neurips-2026-sydney-food-map/issues/99",
    "http://github.com/SassDude/neurips-2026-sydney-food-map/pull/99"
  ]) {
    assert.equal(isValidFeedbackPrUrl(badUrl), false, `Expected rejection for ${badUrl}`);
    assert.throws(() => validateFeedbackPrUrl(badUrl), /Invalid feedback PR URL/i);
  }

  // 3. HMAC webhook signature format
  const sig = signWebhookPayload("super-secret", '{"feedbackKey":"fb-20261207-a1b2c3d4"}');
  assert.match(sig, /^sha256=[0-9a-f]{64}$/);

  // 4. In-app browser detection
  assert.equal(
    detectInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) AppleWebKit/605.1.15 Twitter for iPhone"),
    "twitter"
  );
  assert.equal(
    detectInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0) Instagram 312.0"),
    "instagram"
  );
  assert.equal(
    detectInAppBrowser("Mozilla/5.0 (Linux; Android 14) BytedanceWebview/d8a21c6 TikTok"),
    "tiktok"
  );
  assert.equal(
    detectInAppBrowser("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Version/18.0 Mobile/15E148 Safari/604.1"),
    "none"
  );

  // 5. Markdown artifact never leaks private contact & includes untrusted-data framing
  const md = buildFeedbackMarkdown({
    feedbackKey: "fb-20261207-a1b2c3d4",
    category: "bug",
    rating: 4,
    title: "Google button issue @team",
    details: "Saw error with secret ghp_1234567890abcdef and mail me@example.com",
    city: "sydney",
    activeTab: "timeline",
    viewport: "mobile",
    inAppBrowser: "twitter",
    submittedAtIso: "2026-12-07T08:45:00.000Z"
  });
  assert.match(md, /Untrusted user feedback submission/i);
  assert.equal(md.includes("ghp_1234567890abcdef"), false);
  assert.equal(md.includes("me@example.com"), false);
  assert.equal(md.includes("`@team`"), true);

  // 6. Verify /api/feedback route & Convex listPendingFeedback never leak privateContact
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const feedbackRouteSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "feedback", "route.ts"),
    "utf8"
  );
  assert.match(feedbackRouteSrc, /export const runtime = "nodejs"/);
  assert.match(feedbackRouteSrc, /checkRateLimitDistributed\(/);
  assert.match(feedbackRouteSrc, /readRequestTextBounded\(/);

  const venuesConvexSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "venues.ts"),
    "utf8"
  );
  const pendingFnMatch = venuesConvexSrc.match(
    /export const listPendingFeedback[\s\S]*?export const updateFeedbackPipelineState/
  );
  assert.ok(pendingFnMatch, "listPendingFeedback must exist in convex/venues.ts");
  assert.equal(
    pendingFnMatch[0].includes("privateContact"),
    false,
    "listPendingFeedback must never return privateContact"
  );
  assert.equal(
    pendingFnMatch[0].includes("attachTokenHash"),
    false,
    "listPendingFeedback must never return attachTokenHash"
  );
});

test("retention telemetry classifier, visit cohort gaps, referrer sanitizer, and /api/telemetry bounds", () => {
  // 1. All 7 exit outcomes classify deterministically
  const base = {
    hasOutbound: false,
    hasEngagedSave: false,
    authOpened: false,
    authCompleted: false,
    zeroResultHits: 0,
    venuesOpenedCount: 0,
    actionsCount: 0,
    dwellSec: 20,
    maxScrollPct: 25
  };
  assert.equal(classifyExitOutcome({ ...base, hasOutbound: true, authOpened: true }), "happy_outbound");
  assert.equal(classifyExitOutcome({ ...base, hasEngagedSave: true }), "engaged_saved");
  assert.equal(classifyExitOutcome({ ...base, authOpened: true, authCompleted: false }), "auth_abandoned");
  assert.equal(classifyExitOutcome({ ...base, zeroResultHits: 1, venuesOpenedCount: 0 }), "zero_results_exit");
  assert.equal(classifyExitOutcome({ ...base, dwellSec: 5, actionsCount: 0, maxScrollPct: 0 }), "instant_bounce");
  assert.equal(classifyExitOutcome({ ...base, dwellSec: 15, actionsCount: 1, venuesOpenedCount: 0 }), "quick_exit");
  assert.equal(classifyExitOutcome({ ...base, dwellSec: 45, venuesOpenedCount: 2, actionsCount: 2 }), "browsed_no_action");

  // 2. Return gap buckets & visit history progression (zero PII)
  const t0 = Date.UTC(2026, 11, 7, 1, 0, 0);
  assert.equal(classifyReturnGapBucket(null, t0), "first");
  assert.equal(classifyReturnGapBucket(t0, t0 + 25 * 60_000), "<1h");
  assert.equal(classifyReturnGapBucket(t0, t0 + 3 * 3_600_000), "1-6h");
  assert.equal(classifyReturnGapBucket(t0, t0 + 12 * 3_600_000), "6-24h");
  assert.equal(classifyReturnGapBucket(t0, t0 + 36 * 3_600_000), "1-3d");
  assert.equal(classifyReturnGapBucket(t0, t0 + 96 * 3_600_000), "3d+");

  const memStore = new Map();
  const fakeStorage = {
    getItem: (k) => memStore.get(k) ?? null,
    setItem: (k, v) => memStore.set(k, String(v))
  };
  const v1 = readOrAdvanceVisitHistory(t0, fakeStorage);
  assert.equal(v1.visitNumber, 1);
  assert.equal(v1.daysSinceFirst, 0);
  assert.equal(v1.returnGapBucket, "first");

  const vSameWin = readOrAdvanceVisitHistory(t0 + 5 * 60_000, fakeStorage);
  assert.equal(vSameWin.visitNumber, 1);

  const vNextDay = readOrAdvanceVisitHistory(t0 + 26 * 3_600_000, fakeStorage);
  assert.equal(vNextDay.visitNumber, 2);
  assert.equal(vNextDay.daysSinceFirst, 1);
  assert.equal(vNextDay.returnGapBucket, "1-3d");

  // 3. Referrer normalization strips path/query/self-referrals
  assert.equal(normalizeReferrerHost(""), "direct");
  assert.equal(normalizeReferrerHost("https://wheresgood.food/melbourne?tab=map"), "direct");
  assert.equal(normalizeReferrerHost("https://www.wheresgood.bar/"), "direct");
  assert.equal(normalizeReferrerHost("https://t.co/abc123?foo=bar"), "t.co");
  assert.equal(normalizeReferrerHost("https://www.google.com/search?q=sydney"), "google.com");

  // 4. /api/telemetry route & Convex retention summary bounds
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const telemetryRouteSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "telemetry", "route.ts"),
    "utf8"
  );
  assert.match(telemetryRouteSrc, /export const runtime = "nodejs"/);
  assert.match(telemetryRouteSrc, /readRequestTextBounded\(request,\s*MAX_BODY_BYTES\)/);
  assert.match(telemetryRouteSrc, /checkRateLimitDistributed\(/);
  assert.match(telemetryRouteSrc, /isAllowedAppOrigin\(request\)/);

  const venuesConvexSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "venues.ts"),
    "utf8"
  );
  assert.match(venuesConvexSrc, /export const upsertSessionSummary = mutation\(/);
  assert.match(venuesConvexSrc, /getRetentionReport = internalQuery\([\s\S]*?\.take\(1000\)/);
});

test("shortlist-share.ts validates IDs/bounds, strips unsafe title chars, and ?spots= never mutates storage on GET", () => {
  // 1. Sydney and Melbourne roundtrips + deduplication + 30-spot cap
  const manyIds = Array.from({ length: 45 }, (_, idx) => `venue_${idx}`);
  manyIds.splice(1, 0, "venue_0"); // duplicate should be dropped
  const validSet = new Set(manyIds);

  const sydneyUrl = buildShortlistShareUrl({
    origin: "https://wheresgood.food/",
    city: "sydney",
    venueIds: manyIds,
    title: "Late <script>alert(1)</script> Noodles\u0007"
  });
  const parsedSydUrl = new URL(sydneyUrl);
  assert.equal(parsedSydUrl.pathname, "/");
  const parsedSyd = parseShortlistShareParams(parsedSydUrl.search, validSet);
  assert.ok(parsedSyd);
  assert.equal(parsedSyd.venueIds.length, MAX_SHARED_SHORTLIST_SPOTS);
  assert.equal(new Set(parsedSyd.venueIds).size, MAX_SHARED_SHORTLIST_SPOTS);
  assert.doesNotMatch(parsedSyd.title, /[<>]/);
  assert.ok(!/[\u0000-\u001f\u007f]/.test(parsedSyd.title));

  const melbUrl = buildShortlistShareUrl({
    origin: "https://wheresgood.food",
    city: "melbourne",
    venueIds: ["mel-1", "mel-2"],
    title: "Melbourne Favorites"
  });
  const parsedMelbUrl = new URL(melbUrl);
  assert.equal(parsedMelbUrl.pathname, "/melbourne");
  const parsedMelb = parseShortlistShareParams(
    parsedMelbUrl.search,
    new Set(["mel-1", "mel-2"])
  );
  assert.deepEqual(parsedMelb, {
    venueIds: ["mel-1", "mel-2"],
    title: "Melbourne Favorites"
  });

  // 2. Reject unknown/injected IDs and clamp title length
  const rejected = parseShortlistShareParams(
    "?spots=__proto__,<script>,../etc/passwd,unknown_spot",
    new Set(["safe-spot-1"])
  );
  assert.equal(rejected, null);

  const partial = parseShortlistShareParams(
    "?spots=../bad,safe-spot-1,unknown",
    new Set(["safe-spot-1"])
  );
  assert.deepEqual(partial, {
    venueIds: ["safe-spot-1"],
    title: "Shared Shortlist"
  });

  const longTitle = sanitizeShortlistTitle("A".repeat(120));
  assert.equal(longTitle.length, MAX_SHARED_SHORTLIST_TITLE);

  // 3. Static verification: GET ?spots= hydration in SydneyTableApp.tsx only updates React view state
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );
  const spotsBlockMatch = appSrc.match(
    /const parsedShortlist = parseShortlistShareParams\([\s\S]{0,600}?\}\s*\n/
  );
  assert.ok(spotsBlockMatch, "Expected parseShortlistShareParams hydration block");
  assert.equal(spotsBlockMatch[0].includes("persistSaved"), false);
  assert.equal(spotsBlockMatch[0].includes("persistUserStorage"), false);
  assert.equal(spotsBlockMatch[0].includes("onToggleSave"), false);
  assert.equal(spotsBlockMatch[0].includes("localStorage"), false);
});

test("tableMatches projection redacts private chat and booking notes from non-participants and declined users", () => {
  const matchRow = {
    matchKey: "fri-dinner::drop_seed",
    timeWindow: "fri-dinner",
    venueId: "bistecca",
    captainUserId: "user_captain",
    captainHandle: "@captain",
    bookingStatus: "booked",
    bookingNote: "Secret table under Alex pin 4421",
    revealedEarly: false,
    confirmations: [
      { profileId: "drop_seed", handle: "@captain", status: "confirmed" },
      { profileId: "drop_member", handle: "@member", status: "pending" },
      { profileId: "drop_declined", handle: "@declined", status: "declined" }
    ],
    messages: [
      { id: "m1", handle: "@captain", text: "meet at bar", createdAt: 1000 }
    ],
    updatedAt: 2000
  };

  const anon = projectTableMatchForViewer(matchRow, null, new Map());
  assert.equal(anon.bookingNote, undefined);
  assert.deepEqual(anon.messages, []);
  assert.equal("captainUserId" in anon, false);

  const stranger = projectTableMatchForViewer(matchRow, "user_stranger", new Map());
  assert.equal(stranger.bookingNote, undefined);
  assert.deepEqual(stranger.messages, []);
  assert.equal("captainUserId" in stranger, false);

  const declinedDrops = new Map([["fri-dinner", new Set(["drop_declined"])]]);
  const declined = projectTableMatchForViewer(matchRow, "user_declined", declinedDrops);
  assert.equal(declined.bookingNote, undefined);
  assert.deepEqual(declined.messages, []);

  const memberDrops = new Map([["fri-dinner", new Set(["drop_member"])]]);
  const member = projectTableMatchForViewer(matchRow, "user_member", memberDrops);
  assert.equal(member.bookingNote, "Secret table under Alex pin 4421");
  assert.equal(member.messages.length, 1);
  assert.equal("captainUserId" in member, false);

  const seedDrops = new Map([["fri-dinner", new Set(["drop_seed"])]]);
  const seedViewer = projectTableMatchForViewer(matchRow, "user_seed", seedDrops);
  assert.equal(seedViewer.bookingNote, "Secret table under Alex pin 4421");
  assert.equal(seedViewer.messages.length, 1);

  const captain = projectTableMatchForViewer(matchRow, "user_captain", new Map());
  assert.equal(captain.bookingNote, "Secret table under Alex pin 4421");
  assert.equal(captain.messages.length, 1);
  assert.equal("captainUserId" in captain, false);

  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const socialSrc = fs.readFileSync(path.join(fullstackDir, "convex", "social.ts"), "utf8");
  const listMatchBlock =
    socialSrc.split("export const listTableMatchStates = query(")[1]?.split("export const")[0] || "";
  assert.match(listMatchBlock, /getActiveAuthUserId\(ctx\)/);
  assert.match(
    listMatchBlock,
    /projectTableMatchForViewer\(row,\s*userId,\s*myDropIdsByWindow\)/
  );
});

test("storage-ownership.ts, /share, ShareImportBlocks, and SydneyTableApp purge all 31 account-scoped keys consistently", () => {
  assert.equal(ACCOUNT_SCOPED_STORAGE_KEYS.length, 31);
  for (const requiredKey of [
    "wg_saved",
    "wg_bookings",
    "wg_exit_pulse_seen_v1",
    "wg_imported_media",
    "wg_venue_media_v1",
    "wg_offer_sub_v1",
    "wg_offer_loyalty_v1",
    "wg_storage_owner"
  ]) {
    assert.ok(ACCOUNT_SCOPED_STORAGE_KEYS.includes(requiredKey), `Missing key ${requiredKey}`);
  }

  const backing = new Map();
  for (const k of ACCOUNT_SCOPED_STORAGE_KEYS) {
    backing.set(k, "stale");
  }
  backing.set("unrelated_key", "keep");
  const mockStorage = {
    getItem: (k) => backing.get(k) ?? null,
    setItem: (k, v) => {
      backing.set(k, v);
    },
    removeItem: (k) => {
      backing.delete(k);
    }
  };
  purgeAccountScopedStorage(mockStorage, ACCOUNT_SCOPED_STORAGE_KEYS);
  for (const k of ACCOUNT_SCOPED_STORAGE_KEYS) {
    assert.equal(backing.has(k), false, `Expected purged key ${k}`);
  }
  assert.equal(backing.get("unrelated_key"), "keep");

  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const blocksSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ShareImportBlocks.tsx"),
    "utf8"
  );
  const shareClientSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ShareReceiverClient.tsx"),
    "utf8"
  );
  assert.match(
    blocksSrc,
    /if\s*\(isLive\s*&&\s*!authResolved\)\s*\{\s*return readLocalImportedMedia\(ownerId\)/
  );
  assert.match(shareClientSrc, /hasUnownedKeys/);
  assert.match(
    shareClientSrc,
    /else\s+if\s*\(!convex\?\.isLive\s*\|\|\s*convex\.authResolved\)/
  );
  assert.match(shareClientSrc, /writeAccountScopedStorage\(/);
});

test("seed-top-videos.mjs, ssrf.ts allowedHostCheck, and parseGoogleMapsUrl enforce strict SSRF and host bounds", async () => {
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const seederSrc = fs.readFileSync(
    path.join(fullstackDir, "scripts", "seed-top-videos.mjs"),
    "utf8"
  );
  assert.match(seederSrc, /redirect:\s*"error"/);
  assert.match(seederSrc, /readStreamTextBounded\(/);
  assert.match(seederSrc, /parseSupportedSocialPost\(/);
  assert.match(seederSrc, /buildTikTokEmbedUrl\(/);
  assert.match(seederSrc, /sanitizeTikTokThumbnailUrl\(/);

  await assert.rejects(
    () =>
      safeFetchPublicText("https://evil.example/short", {
        allowedHostCheck: isAllowedGoogleMapsRedirectHost
      }),
    SsrfBlockedError
  );

  const origHttpsRequest = https.request;
  https.request = ((_url, _opts, cb) => {
    const req = new EventEmitter();
    req.setTimeout = () => req;
    req.destroy = () => req;
    req.end = () => {
      const res = new EventEmitter();
      res.statusCode = 302;
      res.headers = { location: "https://evil.example/steal" };
      res.destroy = () => res;
      if (typeof cb === "function") cb(res);
    };
    return req;
  });
  try {
    await assert.rejects(
      () =>
        safeFetchPublicText(
          "https://maps.app.goo.gl/abc",
          { allowedHostCheck: isAllowedGoogleMapsRedirectHost, maxRedirects: 2 },
          async () => [{ address: "93.184.216.34", family: 4 }]
        ),
      SsrfBlockedError
    );
  } finally {
    https.request = origHttpsRequest;
  }

  assert.equal(parseGoogleMapsUrl("https://maps.google.com/search?q=test"), null);
  assert.ok(parseGoogleMapsUrl("https://maps.google.com/?q=bistecca"));
  assert.ok(parseGoogleMapsUrl("https://maps.google.com/maps/place/Bistecca"));
  assert.ok(parseGoogleMapsUrl("https://share.google/gsTjxVtUVXMEazDQU"));

  const placeLinkSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "twitter-place-link.ts"),
    "utf8"
  );
  assert.match(placeLinkSrc, /safeFetchPublicText\(/);
  assert.match(placeLinkSrc, /isAllowedGoogleMapsRedirectHost/);
  assert.equal(/\bfetch\s*\(/.test(placeLinkSrc), false);
});

test("schema.ts, meetups.ts, social.ts, and pushActions.ts enforce caps, email/push throttling, export privacy, and opaque collaborator IDs", () => {
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const schemaSrc = fs.readFileSync(path.join(fullstackDir, "convex", "schema.ts"), "utf8");
  const meetupsSrc = fs.readFileSync(path.join(fullstackDir, "convex", "meetups.ts"), "utf8");
  const socialSrc = fs.readFileSync(path.join(fullstackDir, "convex", "social.ts"), "utf8");
  const pushSrc = fs.readFileSync(path.join(fullstackDir, "convex", "pushActions.ts"), "utf8");
  const collabModalSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ListCollabModal.tsx"),
    "utf8"
  );

  // Finding #5 & #8c
  assert.match(schemaSrc, /\.index\("by_host_status",\s*\["hostUserId",\s*"status"\]\)/);
  assert.match(schemaSrc, /\.index\("by_host_createdAt",\s*\["hostUserId",\s*"createdAt"\]\)/);
  assert.match(schemaSrc, /meetupEmailLogs:\s*defineTable\(/);
  assert.match(
    schemaSrc,
    /\.index\("by_user_meetup_kind",\s*\["userId",\s*"meetupId",\s*"kind"\]\)/
  );
  assert.match(schemaSrc, /\.index\("by_user_sentAt",\s*\["userId",\s*"sentAt"\]\)/);

  assert.match(meetupsSrc, /\.withIndex\("by_host_status"/);
  assert.match(meetupsSrc, /\.withIndex\("by_host_createdAt"/);
  assert.match(meetupsSrc, /async function scheduleRsvpConfirmationIfAllowed\(/);
  const attendeesBlock =
    meetupsSrc.split("export const listHostAttendees = query(")[1]?.split("export const")[0] || "";
  assert.match(attendeesBlock, /getServerAuthorIdentity\(ctx,\s*r\.userId\)/);
  assert.doesNotMatch(attendeesBlock, /\.email\.split\("@"\)/);

  // Finding #7
  assert.match(schemaSrc, /lastPushNotifiedAt:\s*v\.optional\(v\.number\(\)\)/);
  assert.match(pushSrc, /!args\.url\.startsWith\("\/\/"\)/);
  assert.match(pushSrc, /item\.city === "melbourne" \? "\/melbourne" : "\/"/);
  assert.match(socialSrc, /if\s*\(doc\.collaborative\s*!==\s*true\)\s*return;/);
  assert.match(socialSrc, /cooldownMs\s*=\s*15_000/);
  assert.match(socialSrc, /lastPushNotifiedAt:\s*now/);
  assert.match(socialSrc, /if\s*\(!didChange\)\s*\{\s*return\s*\{\s*added:\s*false/);
  assert.match(socialSrc, /vote === "must_go"\s*&&\s*existing\?\.vote !== "must_go"/);

  // Finding #8a & #8b
  const exportStatsBlock =
    socialSrc.split("export const listExportStats = query(")[1]?.split("export const")[0] || "";
  assert.match(exportStatsBlock, /!KNOWN_SEED_LIST_KEYS\.has\(row\.listKey\)/);
  assert.match(exportStatsBlock, /doc\.isPublic !== true/);
  assert.match(socialSrc, /shouldPublishCount/);
  assert.match(
    socialSrc,
    /export const removeListCollaborator = mutation\([\s\S]*collaboratorId:\s*v\.optional\(v\.id\("listCollaborators"\)\)/
  );
  assert.match(
    socialSrc,
    /Multiple co-editors share this handle; specify collaboratorId to remove\./
  );
  assert.match(socialSrc, /function formatCollaborators\([\s\S]*id:\s*String\(r\._id\)/);
  assert.match(collabModalSrc, /c\.id \? \{ collaboratorId: c\.id \} : \{\}/);
});

test("auth sign-in/sign-out transport, timeout/network errors, WebView storage fallback, and sign-out race guards hold", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const providerSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexClientProvider.tsx"),
    "utf8"
  );
  const modalsSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "Modals.tsx"),
    "utf8"
  );
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );
  const shareClientSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ShareReceiverClient.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );

  // 1. ConvexClientProvider attaches resilient HTTP signIn/signOut transport & storage probe
  assert.match(providerSrc, /attachResilientAuthSignInAction\(/);
  assert.match(providerSrc, /resolveResilientAuthStorage\(\)/);
  assert.match(providerSrc, /<ConvexAuthProvider\s+client=\{client\}\s+storage=\{authStorage\}/);

  // 2. AuthModal wraps onGoogleSignIn in withAuthTimeout, uses detectInAppBrowser, separates pendingAction, handles visibilitychange & synchronous close, and renders statusMsg above submit
  assert.match(modalsSrc, /withAuthTimeout\(onGoogleSignIn\(\)\)/);
  assert.match(modalsSrc, /\bpendingAction\b/);
  assert.match(modalsSrc, /\bdetectInAppBrowser\b/);
  assert.doesNotMatch(modalsSrc, /\bisLikelyInAppBrowser\b/);
  assert.match(modalsSrc, /visibilitychange/);
  assert.match(modalsSrc, /if\s*\(user\s*&&\s*wasAnonymousWhileOpenRef\.current\)\s*return\s*null;/);
  const alertIdx = modalsSrc.indexOf('role="alert"');
  const submitIdx = modalsSrc.indexOf('type="submit"\n                disabled={loading}');
  assert.ok(alertIdx > 0 && submitIdx > alertIdx, "AuthModal alert must render above submit button");

  // 3. ConvexBridge & ShareReceiverClient guard sign-out/sign-in races and close authOpen across sessionResetKey remounts
  for (const [label, src] of [
    ["ConvexBridge", bridgeSrc],
    ["ShareReceiverClient", shareClientSrc]
  ]) {
    assert.match(src, /\bauthEpochRef\b/, `${label} must track authEpochRef`);
    assert.match(src, /shouldSkipLocalCleanup:/, `${label} must pass shouldSkipLocalCleanup`);
    assert.doesNotMatch(
      src,
      /onPasswordAuth:\s*async\s*\(args\)\s*=>\s*\{\s*setLocallySignedOut\(false\)/,
      `${label} must not clear locallySignedOut before signIn resolves`
    );
    assert.match(
      src,
      /if\s*\(signingIn\)\s*\{\s*setLocallySignedOut\(false\);/,
      `${label} must clear locallySignedOut only when signingIn is true`
    );
  }
  assert.match(appSrc, /\bwasAnonymousAuthOpenRef\b/);
  assert.match(shareClientSrc, /\bwasAnonymousAuthOpenRef\b/);

  // 4. formatAuthError maps browser network errors cleanly
  for (const errMsg of [
    "TypeError: Failed to fetch",
    "NetworkError when attempting to fetch resource.",
    "Load failed",
    "AbortError: The operation was aborted."
  ]) {
    assert.equal(
      formatAuthError(new Error(errMsg), "signIn"),
      "Network error — please check your connection and try again."
    );
  }

  // 5. detectInAppBrowser detects TwitterAndroid and generic ; wv) Android WebViews without flagging standard Chrome/Safari
  assert.equal(
    detectInAppBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 TwitterAndroid"),
    "twitter"
  );
  assert.equal(
    detectInAppBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 Version/4.0 Chrome/130.0.0.0 Mobile Safari/537.36"),
    "other_inapp"
  );
  assert.equal(
    detectInAppBrowser("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Chrome/130.0.0.0 Mobile Safari/537.36"),
    "none"
  );

  // 6. Transport predicates & WebView storage probe invariants
  assert.equal(isAuthSignInAction("auth:signIn"), true);
  assert.equal(isAuthSignInAction("auth:signOut"), false);
  assert.equal(isAuthSignOutAction("auth:signOut"), true);
  assert.equal(isAuthSignOutAction("auth:signIn"), false);
  assert.equal(shouldUseHttpAuthSignIn({ provider: "password", params: { flow: "signIn" } }), true);
  assert.equal(shouldUseHttpAuthSignIn({ provider: "google", params: {} }), true);
  assert.equal(shouldUseHttpAuthSignIn({ provider: undefined, params: { code: "abc" } }), true);
  assert.equal(shouldUseHttpAuthSignIn({ provider: undefined, refreshToken: "rt" }), true);
  assert.equal(shouldUseHttpAuthSignIn({ provider: "other" }), false);
  const throwingStorage = resolveResilientAuthStorage({
    getItem: () => null,
    setItem: () => {
      throw new Error("QuotaExceededError");
    },
    removeItem: () => {}
  });
  assert.ok(throwingStorage && typeof throwingStorage.setItem === "function");
});

test("Official @wheresgoodfood X account links are safely wired across fullstack and static atlas", () => {
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const repoDir = path.resolve(fullstackDir, "..");

  const xLinkSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "OfficialXLink.tsx"),
    "utf8"
  );
  assert.equal(xLinkSrc.trimStart().startsWith('"use client"'), false);
  assert.equal(
    xLinkSrc.includes('OFFICIAL_X_URL = "https://x.com/wheresgoodfood"'),
    true
  );
  assert.equal(xLinkSrc.includes('target="_blank"'), true);
  assert.equal(xLinkSrc.includes('rel="noopener noreferrer"'), true);

  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );
  assert.equal(appSrc.includes('<OfficialXLink variant="header"'), true);
  const heroXMatches = appSrc.match(/<OfficialXLink variant="ink" size="xs"/g) || [];
  assert.ok(heroXMatches.length >= 2, "Expected OfficialXLink in both mobile and desktop hero");
  assert.equal(appSrc.includes('<OfficialXLink variant="ink" size="sm"'), true);

  for (const relPath of [
    ["src", "components", "SocialTabs.tsx"],
    ["src", "components", "FeedbackModal.tsx"],
    ["src", "app", "privacy", "page.tsx"],
    ["src", "app", "terms", "page.tsx"]
  ]) {
    const src = fs.readFileSync(path.join(fullstackDir, ...relPath), "utf8");
    assert.equal(
      src.includes("OfficialXLink"),
      true,
      `Expected OfficialXLink in ${relPath.join("/")}`
    );
  }

  for (const relHtml of [
    path.join("scripts", "atlas_template.html"),
    "index.html"
  ]) {
    const html = fs.readFileSync(path.join(repoDir, relHtml), "utf8");
    const pillAnchor =
      '<a class="x-follow-pill" href="https://x.com/wheresgoodfood" target="_blank" rel="noopener noreferrer"';
    const sliceBetween = (startMarker, endMarker) => {
      const start = html.indexOf(startMarker);
      if (start < 0) return "";
      const end = html.indexOf(endMarker, start + startMarker.length);
      return end < 0 ? html.slice(start) : html.slice(start, end);
    };
    const topbarSlice = sliceBetween('<div class="city-switcher-slot">', '<div class="top-actions">');
    assert.equal(
      topbarSlice.includes(pillAnchor),
      true,
      `Expected @wheresgoodfood pill inside .city-switcher-slot in ${relHtml}`
    );
    const heroSlice = sliceBetween('<div class="hero-kicker-row">', '<h1 class="hero-title"');
    assert.equal(
      heroSlice.includes(pillAnchor),
      true,
      `Expected @wheresgoodfood pill inside .hero-kicker-row in ${relHtml}`
    );
    const curatorsSlice = sliceBetween('<div id="sub-curators"', 'id="curatorsGrid"');
    assert.equal(
      curatorsSlice.includes(pillAnchor),
      true,
      `Expected @wheresgoodfood pill inside #sub-curators in ${relHtml}`
    );
    const footerSlice = sliceBetween('<footer class="atlas-footer">', '</footer>');
    assert.equal(
      footerSlice.includes('href="https://x.com/wheresgoodfood" target="_blank" rel="noopener noreferrer"'),
      true,
      `Expected safe @wheresgoodfood link in footer of ${relHtml}`
    );
  }
});

test("viral-sheets.ts & /api/sheet-image enforce preset parity, custom filtering, XSS sanitization, and safe headers", () => {
  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const loadCityBundle = (city, masterFile, enrichedFile) => {
    const raw = JSON.parse(fs.readFileSync(path.join(fullstackDir, "data", masterFile), "utf8"));
    const enr = JSON.parse(fs.readFileSync(path.join(fullstackDir, "data", enrichedFile), "utf8"));
    return {
      city,
      venues: raw.venues.map((v) => {
        const extra = enr.venues?.[v.id] || {};
        return {
          ...v,
          city,
          business_status: extra.business_status || v.business_status || "OPERATIONAL",
          walk_min: v.walk_min ?? 0,
          citations: v.citations ?? 0,
          hours_schedule: extra.hours_schedule
        };
      }),
      lastSyncedLabel: raw.last_synced_label || "Dec 7, 2026",
      threadCount: raw.thread_count || 56,
      realEvents: enr.real_neurips_events || enr.real_events || []
    };
  };

  const sydney = loadCityBundle("sydney", "venues_master.json", "enriched_media_and_events.json");
  const melbourne = loadCityBundle("melbourne", "melbourne_venues_master.json", "melbourne_enriched_media.json");

  for (const preset of VIRAL_SHEET_PRESETS) {
    const sheet = buildViralSheet(preset.id, sydney);
    assert.equal(sheet.id, preset.id);
    assert.equal(sheet.city, "sydney");
    assert.ok(sheet.groups.length >= 3, `Expected >=3 groups for ${preset.id}`);
    assert.ok(sheet.rowCount >= 10 && sheet.rowCount <= 12, `Unexpected rowCount ${sheet.rowCount} for ${preset.id}`);
    assert.ok(sheet.footerCta.endsWith("→"));
    const rowIds = sheet.groups.flatMap((g) => g.rows.map((r) => r.id));
    assert.equal(new Set(rowIds).size, rowIds.length, `Duplicate row IDs in ${preset.id}`);

    const copy = buildViralTweetCopy(sheet, `https://wheresgood.food/sheets?preset=${preset.id}`);
    assert.ok(copy.mainPost.length > 30);
    assert.equal(copy.mainPost.includes("https://"), false);
    assert.ok(copy.selfReply.includes(`https://wheresgood.food/sheets?preset=${preset.id}`));
  }

  const expectedOpenPhysicalSydney = sydney.venues.filter(
    (v) =>
      v.tier !== "hq" &&
      v.tier !== "precinct" &&
      v.business_status !== "CLOSED_PERMANENTLY"
  ).length;
  const mostCited = buildViralSheet("most-cited", sydney);
  assert.equal(mostCited.totalMatchingCount, expectedOpenPhysicalSydney);
  assert.ok(mostCited.totalMatchingCount >= 260);

  for (const preset of VIRAL_SHEET_PRESETS.filter((p) => !p.sydneyOnly)) {
    const melSheet = buildViralSheet(preset.id, melbourne);
    assert.equal(melSheet.city, "melbourne");
    assert.ok(melSheet.groups.length >= 2);
    assert.ok(melSheet.rowCount >= 8);
  }
  assert.equal(buildViralSheet("events", melbourne).id, "most-cited");

  const custom = buildCustomViralSheet(sydney, {
    category: "Coffee & Cafes",
    maxWalkMin: 15,
    titlePrefix: "Top\n<script>",
    titleAccent: "Espresso\t<b>",
    titleSuffix: "Runs",
    titleLine2: "Near\rICC"
  });
  assert.equal(custom.id, "custom");
  assert.equal(custom.motif, "coffee");
  assert.ok(custom.rowCount > 0 && custom.rowCount <= 12);
  assert.doesNotMatch(custom.titlePrefix, /[<>]/);
  assert.doesNotMatch(custom.titleAccent, /[<>]/);
  assert.doesNotMatch(custom.titleLine2, /[\r\n]/);

  const dealsCustom = buildCustomViralSheet(sydney, { dealsOnly: true, maxWalkMin: 20 });
  assert.equal(dealsCustom.motif, "deals");
  assert.ok(dealsCustom.rowCount > 0);
  for (const g of dealsCustom.groups) {
    for (const r of g.rows) {
      assert.match(r.rightStat, /50%|40%|EatClub/);
    }
  }

  const lateCustom = buildCustomViralSheet(sydney, { lateOnly: true });
  assert.equal(lateCustom.motif, "late-night");
  assert.ok(lateCustom.rowCount > 0);

  const explicitCustom = buildCustomViralSheet(sydney, {
    venueIds: ["single-o", "edition-roasters", "reuben-hills"]
  });
  assert.equal(explicitCustom.rowCount, 3);

  assert.equal(parseViralPresetParam("COFFEE"), "coffee");
  assert.equal(parseViralPresetParam("unknown-preset"), "most-cited");
  const parsed = sanitizeSheetQueryParams(
    new URLSearchParams("preset=custom&category=Coffee+%26+Cafes&area=CBD&maxWalk=15&deals=1&late=true&ids=single-o,reuben-hills&titleAccent=%3Cb%3EFood%3C/b%3E")
  );
  assert.equal(parsed.preset, "custom");
  assert.equal(parsed.customFilters.category, "Coffee & Cafes");
  assert.equal(parsed.customFilters.neighborhood, "CBD");
  assert.equal(parsed.customFilters.maxWalkMin, 15);
  assert.equal(parsed.customFilters.dealsOnly, true);
  assert.equal(parsed.customFilters.lateOnly, true);
  assert.deepEqual(parsed.customFilters.venueIds, ["single-o", "reuben-hills"]);
  assert.equal(parsed.customFilters.titleAccent?.includes("<"), false);

  const sheetImageSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "sheet-image", "route.tsx"),
    "utf8"
  );
  assert.match(sheetImageSrc, /replace\(\/\[\^a-z0-9-\]\/gi,\s*"-"\)/);
  assert.match(sheetImageSrc, /sanitizeSheetQueryParams\(/);

  const sheetCardSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ViralSheetCard.tsx"),
    "utf8"
  );
  assert.match(sheetCardSrc, /isSafeHttpUrl\(row\.externalUrl\)/);
});

test("shop owner offers, proximity radius targeting, k-anonymity, unsubscribe & storage invariants", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );

  // 1. Radius, coupon code, target mode, notify mode validators
  assert.equal(validateOfferRadiusKm(OFFER_RADIUS_MIN_KM), OFFER_RADIUS_MIN_KM);
  assert.equal(validateOfferRadiusKm(OFFER_RADIUS_MAX_KM), OFFER_RADIUS_MAX_KM);
  assert.equal(validateOfferRadiusKm(1.256), 1.26);
  assert.throws(() => validateOfferRadiusKm(0.1), /between 0\.25 and 25 km/i);
  assert.throws(() => validateOfferRadiusKm(25.1), /between 0\.25 and 25 km/i);
  assert.throws(() => validateOfferRadiusKm(Number.NaN), /valid number/i);
  assert.throws(() => validateOfferRadiusKm(Number.POSITIVE_INFINITY), /valid number/i);

  assert.equal(validateOfferCouponCode("  neurips 26 "), "NEURIPS26");
  assert.equal(validateOfferCouponCode("cbd-coffee_1"), "CBD-COFFEE_1");
  assert.throws(() => validateOfferCouponCode("AB"), /Coupon code/i);
  assert.throws(() => validateOfferCouponCode("A".repeat(25)), /Coupon code/i);
  assert.throws(() => validateOfferCouponCode("<script>"), /Coupon code/i);

  assert.equal(validateOfferTargetMode(undefined), "nearby");
  assert.equal(validateOfferTargetMode("all"), "all");
  assert.throws(() => validateOfferTargetMode("global"), /'nearby' or 'all'/i);

  assert.equal(validateOfferNotifyMode(undefined), "nearby_only");
  assert.equal(validateOfferNotifyMode("all_city"), "all_city");
  assert.throws(() => validateOfferNotifyMode("spam"), /'nearby_only' or 'all_city'/i);

  // 2. Coarse quantization (~220m) & server-side proximity matching
  assert.equal(quantizeCoarseCoord(-33.875189), -33.876);
  assert.equal(quantizeCoarseCoord(151.199712), 151.2);
  assert.throws(() => quantizeCoarseCoord(Number.NaN), /finite number/i);

  const sydneyOfferNearby = {
    city: "sydney",
    targetMode: "nearby",
    radiusKm: 2,
    lat: -33.8752,
    lng: 151.1997
  };
  const sydneyOfferAll = { ...sydneyOfferNearby, targetMode: "all" };
  const melbSubscriber = {
    city: "melbourne",
    enabled: true,
    notifyMode: "all_city",
    radiusKm: 10,
    channelPush: true,
    channelEmail: true,
    coarseLat: -33.876,
    coarseLng: 151.2
  };
  assert.equal(doesSubscriberMatchOffer(melbSubscriber, sydneyOfferAll).matched, false);

  const mutedSubscriber = {
    city: "sydney",
    enabled: true,
    notifyMode: "all_city",
    radiusKm: 10,
    channelPush: false,
    channelEmail: false,
    coarseLat: -33.876,
    coarseLng: 151.2
  };
  assert.equal(doesSubscriberMatchOffer(mutedSubscriber, sydneyOfferAll).matched, false);

  const strictNearbySub = {
    city: "sydney",
    enabled: true,
    notifyMode: "nearby_only",
    radiusKm: 1,
    channelPush: true,
    channelEmail: false,
    coarseLat: -33.884,
    coarseLng: 151.21 // ~1.36 km from ICC
  };
  assert.ok(haversineKmServer(-33.884, 151.21, -33.8752, 151.1997) > 1);
  assert.equal(doesSubscriberMatchOffer(strictNearbySub, sydneyOfferNearby).matched, false);
  assert.equal(
    doesSubscriberMatchOffer({ ...strictNearbySub, radiusKm: 5 }, sydneyOfferNearby).matched,
    true
  );

  // 3. k-anonymity bucket helper
  assert.deepEqual(formatOfferReachBucket(0), {
    label: "0 matching subscribers yet",
    exactCount: 0
  });
  assert.deepEqual(formatOfferReachBucket(1), {
    label: "1–2 matching subscribers",
    exactCount: null
  });
  assert.deepEqual(formatOfferReachBucket(2), {
    label: "1–2 matching subscribers",
    exactCount: null
  });
  assert.deepEqual(formatOfferReachBucket(3), {
    label: "3 matching subscribers",
    exactCount: 3
  });

  // 4. Unsubscribe tokens & owner booking URL sanitization
  const token = generateUnsubscribeTokenHex();
  assert.match(token, /^[a-f0-9]{32}$/);
  assert.equal(sanitizeUnsubscribeToken(token.toUpperCase()), token);
  assert.equal(sanitizeUnsubscribeToken("../etc/passwd"), null);
  assert.equal(sanitizeUnsubscribeToken("deadbeef"), null);

  assert.equal(
    sanitizeOwnerBookingUrl("https://www.sevenrooms.com/reservations/singleo"),
    "https://www.sevenrooms.com/reservations/singleo"
  );
  assert.equal(sanitizeOwnerBookingUrl("javascript:alert(1)"), undefined);
  assert.equal(sanitizeOwnerBookingUrl("http://singleo.com.au"), undefined);
  assert.equal(sanitizeOwnerBookingUrl("https://127.0.0.1/book"), undefined);
  assert.equal(sanitizeOwnerBookingUrl("https://localhost:3000/book"), undefined);
  assert.equal(sanitizeOwnerBookingUrl("https://internal.local/book"), undefined);

  // 5. Client proximity matching & 24h cooldown deduplication
  const now = 1_700_500_000_000;
  const nearMatches = findNearbyOffers(
    { lat: -33.8752, lng: 151.1997 },
    [
      {
        id: "o1",
        venueId: "single-o",
        city: "sydney",
        venueName: "Single O",
        neighborhood: "Surry Hills",
        lat: -33.8812,
        lng: 151.2097,
        title: "20% Off",
        couponCode: "SINGLEO20",
        radiusKm: 2,
        targetMode: "nearby",
        active: true,
        createdAt: now
      }
    ],
    { onlyWithinOfferRadius: true, nowMs: now }
  );
  assert.equal(nearMatches.length, 1);
  assert.equal(
    pickUnnotifiedNearbyOffer(nearMatches, { o1: now - 60_000 }, now),
    null
  );
  assert.equal(
    pickUnnotifiedNearbyOffer(nearMatches, {}, now)?.offer.id,
    "o1"
  );
  assert.equal(
    matchOfferSubscriberLocal(strictNearbySub, sydneyOfferNearby).matched,
    false
  );

  // 6. VENUE_GEO_INDEX multi-city parity while CLAIMABLE_VENUE_IDS stays Sydney-only
  const sydneyMaster = JSON.parse(
    fs.readFileSync(path.join(fullstackDir, "data", "venues_master.json"), "utf8")
  );
  const melbourneMaster = JSON.parse(
    fs.readFileSync(path.join(fullstackDir, "data", "melbourne_venues_master.json"), "utf8")
  );
  const sydneyPhysical = sydneyMaster.venues.filter(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  );
  const melbournePhysical = melbourneMaster.venues.filter(
    (v) => v.tier !== "hq" && v.tier !== "precinct"
  );
  assert.equal(
    Object.keys(VENUE_GEO_INDEX).length,
    sydneyPhysical.length + melbournePhysical.length
  );
  for (const v of sydneyPhysical) {
    assert.equal(getCanonicalVenueGeo(v.id)?.city, "sydney");
  }
  for (const v of melbournePhysical) {
    assert.equal(getCanonicalVenueGeo(v.id)?.city, "melbourne");
    assert.equal(MELBOURNE_CLAIMABLE_VENUE_IDS.has(v.id), true);
    assert.equal(CLAIMABLE_VENUE_IDS.has(v.id), false);
  }
  assert.equal(getCanonicalVenueGeo("icc-sydney"), null);
  assert.equal(getCanonicalVenueGeo("melbourne-cbd-hub"), null);

  // 7. Backend & frontend source invariants
  const offersSrc = fs.readFileSync(path.join(fullstackDir, "convex", "offers.ts"), "utf8");
  const httpSrc = fs.readFileSync(path.join(fullstackDir, "convex", "http.ts"), "utf8");
  const schemaSrc = fs.readFileSync(path.join(fullstackDir, "convex", "schema.ts"), "utf8");
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );
  const swSrc = fs.readFileSync(path.join(fullstackDir, "public", "sw.js"), "utf8");
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );

  const listPublicMatch = offersSrc.match(
    /export const listActiveOffersAndUpdates = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(listPublicMatch);
  for (const forbiddenField of [
    "ownerEmail",
    "unsubscribeToken",
    "coarseLat",
    "coarseLng",
    "ownerUserId"
  ]) {
    assert.doesNotMatch(
      listPublicMatch[1],
      new RegExp(`\\b${forbiddenField}\\s*:`),
      `listActiveOffersAndUpdates must never project ${forbiddenField}`
    );
  }

  const broadcastMatch = offersSrc.match(
    /export const broadcastVenueOffer = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(broadcastMatch);
  assert.match(broadcastMatch[1], /getActiveAuthUserId\(ctx\)/);
  assert.match(broadcastMatch[1], /BROADCAST_OFFER_COOLDOWN_MS/);
  assert.match(broadcastMatch[1], /BROADCAST_VENUE_DAILY_WINDOW_MS/);

  const upsertSubMatch = offersSrc.match(
    /export const upsertOfferSubscription = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(upsertSubMatch);
  assert.match(upsertSubMatch[1], /getActiveAuthUserId\(ctx\)/);
  assert.match(upsertSubMatch[1], /quantizeCoarseCoord\(/);

  assert.match(httpSrc, /path:\s*"\/offers\/unsubscribe"/);
  assert.match(httpSrc, /"Cache-Control":\s*"no-store"/);
  assert.match(httpSrc, /"X-Content-Type-Options":\s*"nosniff"/);
  assert.match(httpSrc, /"Content-Security-Policy":/);
  assert.match(httpSrc, /escapeHtmlBasic\(/);

  const pushSubMatch = schemaSrc.match(/pushSubscriptions:\s*defineTable\(\{([\s\S]*?)\}\)/);
  assert.ok(pushSubMatch);
  assert.doesNotMatch(pushSubMatch[1], /\b(lat|lng|coarseLat|coarseLng)\b/);
  assert.match(schemaSrc, /offerSubscriptions:\s*defineTable\(\{[\s\S]*?coarseLat:\s*v\.optional\(v\.number\(\)\)[\s\S]*?coarseLng:\s*v\.optional\(v\.number\(\)\)/);

  for (const probeLabel of [
    "offers:listActiveOffersAndUpdates:sydney",
    "offers:listActiveOffersAndUpdates:melbourne",
    "offers:myClaimsAndOffers",
    "offers:myOfferSubscription"
  ]) {
    const escaped = probeLabel.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    assert.match(
      bridgeSrc,
      new RegExp(`<QueryErrorBoundary\\s+label="${escaped}"[\\s\\S]*?onErrorReset=\\{`)
    );
  }
  assert.match(
    bridgeSrc,
    /api\.offers\.myClaimsAndOffers,\s*\n\s*authenticated \? \{\} : "skip"/
  );
  assert.match(
    bridgeSrc,
    /api\.offers\.myOfferSubscription,\s*\n\s*authenticated \? \{\} : "skip"/
  );

  assert.match(swSrc, /OPEN_REVIEW_PROMPT/);
  assert.match(swSrc, /OPEN_OFFER_VENUE/);
  assert.match(swSrc, /OFFER_ID_RE/);

  assert.match(appSrc, /const WG_STORAGE_KEYS\s*=\s*ACCOUNT_SCOPED_STORAGE_KEYS;/);
  for (const key of [
    "wg_offer_sub_v1",
    "wg_local_claims_v1",
    "wg_local_offers_v1",
    "wg_offer_notified_v1"
  ]) {
    assert.ok(ACCOUNT_SCOPED_STORAGE_KEYS.includes(key), `Missing offer storage key ${key}`);
  }
  assert.match(appSrc, /<DealsView\s*\n\s*key=\{`deals-\$\{sessionResetKey\}`\}/);
});

test("restaurant meal-count & spend-threshold loyalty coupons, PIN gating & progress invariants", () => {
  const fullstackDir = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );

  // 1. Coupon config validator
  assert.deepEqual(
    validateOfferCouponConfig({
      rewardType: "percent_off",
      discountPercent: 20,
      qualifierType: "meal_count",
      requiredMeals: 5
    }),
    {
      rewardType: "percent_off",
      discountPercent: 20,
      qualifierType: "meal_count",
      requiredMeals: 5
    }
  );
  assert.deepEqual(
    validateOfferCouponConfig({
      rewardType: "free_item",
      freeItemName: "Tonkotsu Ramen",
      qualifierType: "spend_threshold",
      requiredSpendAud: 85.555,
      spendMode: "single_visit"
    }),
    {
      rewardType: "free_item",
      freeItemName: "Tonkotsu Ramen",
      qualifierType: "spend_threshold",
      requiredSpendAud: 85.56,
      spendMode: "single_visit"
    }
  );
  assert.deepEqual(
    validateOfferCouponConfig({
      rewardType: "amount_off",
      discountAmountAud: 15,
      qualifierType: "instant"
    }),
    {
      rewardType: "amount_off",
      discountAmountAud: 15,
      qualifierType: "instant"
    }
  );

  assert.throws(
    () =>
      validateOfferCouponConfig({
        rewardType: "percent_off",
        discountPercent: 0
      }),
    /1 to 100/i
  );
  assert.throws(
    () =>
      validateOfferCouponConfig({
        rewardType: "percent_off",
        discountPercent: 101
      }),
    /1 to 100/i
  );
  assert.throws(
    () =>
      validateOfferCouponConfig({
        rewardType: "amount_off",
        discountAmountAud: 501
      }),
    /\$1 and \$500/i
  );
  assert.throws(
    () =>
      validateOfferCouponConfig({
        rewardType: "free_item",
        freeItemName: "x"
      }),
    /Free food\/item name/i
  );
  assert.throws(
    () =>
      validateOfferCouponConfig({
        qualifierType: "meal_count",
        requiredMeals: 1
      }),
    /between 2 and 50/i
  );
  assert.throws(
    () =>
      validateOfferCouponConfig({
        qualifierType: "meal_count",
        requiredMeals: 51
      }),
    /between 2 and 50/i
  );
  assert.throws(
    () =>
      validateOfferCouponConfig({
        qualifierType: "spend_threshold",
        requiredSpendAud: 4
      }),
    /between \$5 and \$5000/i
  );
  assert.throws(
    () =>
      validateOfferCouponConfig({
        qualifierType: "spend_threshold",
        requiredSpendAud: 5001
      }),
    /between \$5 and \$5000/i
  );
  assert.throws(
    () =>
      validateOfferCouponConfig({
        qualifierType: "spend_threshold",
        requiredSpendAud: 50,
        spendMode: "weekly"
      }),
    /'cumulative' or 'single_visit'/i
  );

  // 2. Staff PIN validator
  assert.equal(validateOfferStaffPin(undefined), undefined);
  assert.equal(validateOfferStaffPin("   "), undefined);
  assert.equal(validateOfferStaffPin(" cafe88 "), "CAFE88");
  assert.throws(() => validateOfferStaffPin("123"), /4–8 letters or numbers/i);
  assert.throws(() => validateOfferStaffPin("ABCDEFGHI"), /4–8 letters or numbers/i);
  assert.throws(() => validateOfferStaffPin("12-34"), /4–8 letters or numbers/i);

  // 3. Server & client loyalty progress rollover + single-visit boundary + invalid delta bounds
  assert.equal(OFFER_SELF_LOG_COOLDOWN_MS, 2 * 3600_000);
  const mealRoll = applyOfferProgressUpdate(
    {
      mealsLogged: 4,
      spendLoggedAud: 0,
      totalMealsAllTime: 4,
      totalSpendAllTimeAud: 0,
      unlockedRewards: 0
    },
    { qualifierType: "meal_count", requiredMeals: 5 },
    { mealsDelta: 2 }
  );
  assert.equal(mealRoll.newlyUnlockedCount, 1);
  assert.equal(mealRoll.mealsLogged, 1);
  assert.equal(mealRoll.totalMealsAllTime, 6);
  assert.equal(mealRoll.unlockedRewards, 1);

  assert.throws(
    () =>
      applyOfferProgressUpdate(
        {
          mealsLogged: 0,
          spendLoggedAud: 0,
          totalMealsAllTime: 0,
          totalSpendAllTimeAud: 0,
          unlockedRewards: 0
        },
        { qualifierType: "meal_count", requiredMeals: 5 },
        { mealsDelta: 6 }
      ),
    /1 to 5/i
  );

  const spendCumRoll = applyOfferProgressUpdate(
    {
      mealsLogged: 0,
      spendLoggedAud: 80,
      totalMealsAllTime: 0,
      totalSpendAllTimeAud: 80,
      unlockedRewards: 0
    },
    {
      qualifierType: "spend_threshold",
      requiredSpendAud: 100,
      spendMode: "cumulative"
    },
    { spendAmountAud: 20 }
  );
  assert.equal(spendCumRoll.newlyUnlockedCount, 1);
  assert.equal(spendCumRoll.spendLoggedAud, 0);

  const singleLow = applyOfferProgressUpdate(
    {
      mealsLogged: 0,
      spendLoggedAud: 0,
      totalMealsAllTime: 0,
      totalSpendAllTimeAud: 0,
      unlockedRewards: 0
    },
    {
      qualifierType: "spend_threshold",
      requiredSpendAud: 60,
      spendMode: "single_visit"
    },
    { spendAmountAud: 59.99 }
  );
  assert.equal(singleLow.newlyUnlockedCount, 0);
  assert.equal(singleLow.spendLoggedAud, 0);

  const singleExact = applyOfferProgressUpdate(
    singleLow,
    {
      qualifierType: "spend_threshold",
      requiredSpendAud: 60,
      spendMode: "single_visit"
    },
    { spendAmountAud: 60 }
  );
  assert.equal(singleExact.newlyUnlockedCount, 1);

  assert.throws(
    () =>
      applyOfferProgressUpdate(
        singleLow,
        {
          qualifierType: "spend_threshold",
          requiredSpendAud: 60,
          spendMode: "single_visit"
        },
        { spendAmountAud: 2001 }
      ),
    /\$1 and \$2000/i
  );

  assert.equal(
    formatOfferRuleSummaryServer({
      rewardType: "free_item",
      freeItemName: "Gyoza",
      qualifierType: "meal_count",
      requiredMeals: 4
    }),
    "Buy 4 meals → Free Gyoza"
  );
  assert.equal(
    formatOfferRuleSummary({
      rewardType: "amount_off",
      discountAmountAud: 25,
      qualifierType: "spend_threshold",
      requiredSpendAud: 120,
      spendMode: "cumulative"
    }),
    "Spend $120 total → $25 Off"
  );
  assert.equal(
    applyOfferProgressLocal(
      null,
      {
        id: "o1",
        venueId: "single-o",
        qualifierType: "meal_count",
        requiredMeals: 3
      },
      { mealsDelta: 3, nowMs: 1234 }
    ).newlyUnlockedCount,
    1
  );

  // 4. Source security invariants
  const offersSrc = fs.readFileSync(path.join(fullstackDir, "convex", "offers.ts"), "utf8");
  const schemaSrc = fs.readFileSync(path.join(fullstackDir, "convex", "schema.ts"), "utf8");
  const bridgeSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "ConvexBridge.tsx"),
    "utf8"
  );
  const appSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "SydneyTableApp.tsx"),
    "utf8"
  );

  const projPublicMatch = offersSrc.match(
    /function projectPublicOfferFields\([\s\S]*?\n\}/
  );
  assert.ok(projPublicMatch);
  assert.doesNotMatch(projPublicMatch[0], /\bstaffPinCode\s*:/);
  assert.match(projPublicMatch[0], /requiresStaffPin:\s*Boolean\(offer\.staffPinCode\)/);

  const listPublicMatch = offersSrc.match(
    /export const listActiveOffersAndUpdates = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(listPublicMatch);
  assert.doesNotMatch(listPublicMatch[1], /\bstaffPinCode\s*:/);
  assert.match(listPublicMatch[1], /projectPublicOfferFields\(offer\)/);

  const logProgressMatch = offersSrc.match(
    /export const logOfferProgress = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(logProgressMatch);
  assert.match(logProgressMatch[1], /getActiveAuthUserId\(ctx\)/);
  assert.match(logProgressMatch[1], /constantTimeStringEqual\(/);
  assert.match(logProgressMatch[1], /OFFER_SELF_LOG_COOLDOWN_MS/);

  const redeemMatch = offersSrc.match(
    /export const redeemVenueOfferReward = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(redeemMatch);
  assert.match(redeemMatch[1], /getActiveAuthUserId\(ctx\)/);
  assert.match(redeemMatch[1], /constantTimeStringEqual\(/);
  assert.match(redeemMatch[1], /unlockedRewards\s*<\s*1/);

  assert.match(
    schemaSrc,
    /offerLoyaltyProgress:\s*defineTable\([\s\S]*?\.index\("by_user_offer",\s*\["userId",\s*"offerId"\]\)/
  );
  const pushSubMatch = schemaSrc.match(/pushSubscriptions:\s*defineTable\(\{([\s\S]*?)\}\)/);
  assert.ok(pushSubMatch);
  assert.doesNotMatch(pushSubMatch[1], /\b(lat|lng|coarseLat|coarseLng)\b/);

  assert.match(
    bridgeSrc,
    /<QueryErrorBoundary\s+label="offers:myOfferLoyaltyProgress"[\s\S]*?onErrorReset=\{/
  );
  assert.match(
    bridgeSrc,
    /api\.offers\.myOfferLoyaltyProgress,\s*\n\s*authenticated \? \{\} : "skip"/
  );

  assert.match(appSrc, /const WG_STORAGE_KEYS\s*=\s*ACCOUNT_SCOPED_STORAGE_KEYS;/);
  assert.ok(ACCOUNT_SCOPED_STORAGE_KEYS.includes("wg_offer_loyalty_v1"));
  assert.ok(ACCOUNT_SCOPED_STORAGE_KEYS.includes("wg_offer_sub_v1"));
  assert.ok(ACCOUNT_SCOPED_STORAGE_KEYS.includes("wg_local_claims_v1"));
  assert.ok(ACCOUNT_SCOPED_STORAGE_KEYS.includes("wg_local_offers_v1"));
  assert.ok(ACCOUNT_SCOPED_STORAGE_KEYS.includes("wg_offer_notified_v1"));
});

test("groupTweetFormat.ts, groupTweets.ts, groupTweetActions.ts, and meetups.ts enforce anti-abuse, secret hygiene, and private guestNote isolation", async () => {
  const fmt = await import("../convex/groupTweetFormat.ts");

  assert.equal(fmt.normalizeGroupXHandle("@wheresgoodfood"), undefined);
  assert.equal(fmt.normalizeGroupXHandle("intent"), undefined);
  assert.equal(fmt.normalizeGroupXHandle("https://evil.example/alice"), undefined);
  assert.equal(fmt.normalizeGroupXHandle("@alice_ml"), "@alice_ml");

  const sanitizedTweet = fmt.formatGroupRequestTweet({
    sourceType: "table_drop",
    city: "sydney",
    conference: "neurips_2026",
    requesterXHandle: "@alice_ml",
    area: "Darling Harbour",
    lookingFor: "Casual research chat @attacker1 https://phish.example/steal",
    preferredCuisines: ["Japanese"],
    timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
    groupSize: 4,
    budgetTier: "$$",
    vibeNote: "ping @attacker2 www.evil.test"
  });
  assert.equal(sanitizedTweet.startsWith("@"), false);
  assert.match(sanitizedTweet, /@alice_ml/);
  assert.match(sanitizedTweet, /#NeurIPS2026/);
  assert.doesNotMatch(sanitizedTweet, /@attacker1/);
  assert.doesNotMatch(sanitizedTweet, /@attacker2/);
  assert.doesNotMatch(sanitizedTweet, /https:\/\/phish\.example/);
  assert.doesNotMatch(sanitizedTweet, /www\.evil\.test/);
  assert.ok(fmt.countXWeightedLength(sanitizedTweet) <= 280);

  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const groupTweetsSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "groupTweets.ts"),
    "utf8"
  );
  assert.match(groupTweetsSrc, /getActiveAuthUserId\(ctx\)/);
  assert.match(groupTweetsSrc, /listPendingFallbackQueue\s*=\s*internalQuery/);
  assert.match(groupTweetsSrc, /claimOutboxItem\s*=\s*internalMutation/);
  assert.match(groupTweetsSrc, /markOutboxResult\s*=\s*internalMutation/);

  const groupTweetActionsSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "groupTweetActions.ts"),
    "utf8"
  );
  assert.match(groupTweetActionsSrc, /https:\/\/api\.x\.com\/2\/tweets/);
  assert.match(groupTweetActionsSrc, /redirect:\s*"error"/);
  assert.doesNotMatch(groupTweetActionsSrc, /markOutboxResult[\s\S]*X_API_SECRET/);

  const meetupsSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "meetups.ts"),
    "utf8"
  );
  const enqueueMatch = meetupsSrc.match(
    /enqueueGroupTweetForUser\(ctx,\s*\{[\s\S]*?\}\);/
  );
  assert.ok(enqueueMatch, "meetups.ts must call enqueueGroupTweetForUser");
  assert.doesNotMatch(enqueueMatch[0], /guestNote/);
});

test("editorial outlet allowlist, city-aware guide builders, community URLs & synced editorial_refs hold", () => {
  for (const goodUrl of [
    "https://www.broadsheet.com.au/sydney/cbd/restaurants/gidley",
    "https://www.goodfood.com.au/search?text=Saint%20Peter",
    "https://www.smh.com.au/goodfood/sydney-eating-out",
    "https://www.theage.com.au/goodfood/melbourne-eating-out",
    "https://www.timeout.com/melbourne/search?q=Easey%27s",
    "https://concreteplayground.com/melbourne?s=Easey%27s",
    "https://www.gourmettraveller.com.au/?s=Bistecca",
    "https://www.theurbanlist.com/sydney/search?q=The%20Gidley",
    "https://sitchu.com.au/?s=Single%20O",
    "https://www.worlds101best.com/burgers/our-list",
    "https://www.theworldsbestburgers.com/",
    "https://www.burgerdudes.se/australia/sydney/the-gidley/",
    "https://www.theworlds50best.com/list/1-50",
    "https://theworlds100bestcoffeeshops.com/top-100-coffee-shops/"
  ]) {
    assert.equal(isSafeEditorialUrl(goodUrl), true, `Expected safe editorial URL: ${goodUrl}`);
  }

  for (const badUrl of [
    "http://www.broadsheet.com.au/sydney/cbd/restaurants/gidley",
    "javascript:alert(1)",
    "https://evil.example/broadsheet",
    "https://user:pass@www.broadsheet.com.au/sydney",
    "https://broadsheet.com.au.evil.example/x"
  ]) {
    assert.equal(isSafeEditorialUrl(badUrl), false, `Expected rejected editorial URL: ${badUrl}`);
  }

  assert.equal(
    buildBroadsheetUrl("Bar Margaux", "melbourne"),
    "https://www.broadsheet.com.au/melbourne/search?q=Bar%20Margaux"
  );
  assert.equal(
    buildConcretePlaygroundUrl("Easey's", "melbourne"),
    "https://concreteplayground.com/melbourne?s=Easey's"
  );
  assert.equal(
    buildGourmetTravellerUrl("Bistecca"),
    "https://www.gourmettraveller.com.au/?s=Bistecca"
  );
  assert.equal(
    buildUrbanListUrl("The Gidley", "sydney"),
    "https://www.theurbanlist.com/sydney/search?q=The%20Gidley"
  );
  assert.equal(
    buildSitchuUrl("Single O"),
    "https://sitchu.com.au/?s=Single%20O"
  );

  for (const goodCommunityUrl of [
    "https://www.worlds101best.com/burgers/our-list",
    "https://www.theworldsbestburgers.com/",
    "https://www.burgerdudes.se/australia/sydney/the-gidley/",
    "https://www.gourmettraveller.com.au/",
    "https://www.theurbanlist.com/sydney",
    "https://sitchu.com.au/"
  ]) {
    assert.ok(
      sanitizeCommunitySourceUrl(goodCommunityUrl),
      `Expected allowlisted community source URL: ${goodCommunityUrl}`
    );
  }
  assert.equal(sanitizeCommunitySourceUrl("https://evil.example/burgers"), undefined);

  const fullstackDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const sydneyMaster = JSON.parse(
    fs.readFileSync(path.join(fullstackDir, "data", "venues_master.json"), "utf8")
  );
  const sydneyEnriched = JSON.parse(
    fs.readFileSync(path.join(fullstackDir, "data", "enriched_media_and_events.json"), "utf8")
  );
  const melbMaster = JSON.parse(
    fs.readFileSync(path.join(fullstackDir, "data", "melbourne_venues_master.json"), "utf8")
  );
  const melbEnriched = JSON.parse(
    fs.readFileSync(path.join(fullstackDir, "data", "melbourne_enriched_media.json"), "utf8")
  );

  const sydneyIds = new Set(sydneyMaster.venues.map((v) => v.id));
  const melbIds = new Set(melbMaster.venues.map((v) => v.id));

  for (const vid of [
    "wine-bar-at-the-international",
    "the-gidley",
    "restaurant-hubert",
    "clam-bar",
    "saint-peter",
    "belles-hot-chicken-barangaroo"
  ]) {
    assert.equal(sydneyIds.has(vid), true, `Missing Sydney venue ${vid}`);
    const refs = sydneyEnriched.venues[vid]?.editorial_refs ?? [];
    assert.ok(refs.length > 0, `Expected non-empty editorial_refs for Sydney venue ${vid}`);
    for (const ref of refs) {
      assert.equal(isSafeEditorialUrl(ref.url), true, `Unsafe ref URL on ${vid}: ${ref.url}`);
    }
  }

  for (const vid of [
    "easeys-collingwood",
    "bar-margaux",
    "juanita-peaches",
    "caretakers-cottage"
  ]) {
    assert.equal(melbIds.has(vid), true, `Missing Melbourne venue ${vid}`);
    const refs = melbEnriched.venues[vid]?.editorial_refs ?? [];
    assert.ok(refs.length > 0, `Expected non-empty editorial_refs for Melbourne venue ${vid}`);
    for (const ref of refs) {
      assert.equal(isSafeEditorialUrl(ref.url), true, `Unsafe ref URL on ${vid}: ${ref.url}`);
    }
  }
});

test("Instagram & TikTok creator avatars: SSRF-safe buffer fetch, manifest file parity, and static index.html wiring", async () => {
  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const fullstackDir = path.resolve(testDir, "..");
  const repoRoot = path.resolve(fullstackDir, "..");

  // 1. safeFetchPublicBuffer enforces HTTPS, host allowlist, and private/loopback IP blocking for IG & TikTok
  for (const [badHttp, badEvil, goodUrl, hostCheck] of [
    [
      "http://scontent.cdninstagram.com/pic.jpg",
      "https://evil.example/pic.jpg",
      "https://scontent.cdninstagram.com/pic.jpg",
      isAllowedInstagramAvatarHost
    ],
    [
      "http://p16-common-sign.tiktokcdn.com/pic.jpg",
      "https://evil.example/pic.jpg",
      "https://p16-common-sign.tiktokcdn.com/pic.jpg",
      isAllowedTikTokAvatarHost
    ]
  ]) {
    await assert.rejects(
      () => safeFetchPublicBuffer(badHttp, hostCheck),
      SsrfBlockedError
    );
    await assert.rejects(
      () => safeFetchPublicBuffer(badEvil, hostCheck),
      SsrfBlockedError
    );
    await assert.rejects(
      () =>
        safeFetchPublicBuffer(
          goodUrl,
          hostCheck,
          {},
          async () => [{ address: "127.0.0.1", family: 4 }]
        ),
      SsrfBlockedError
    );
  }

  // 2. Creator avatar helpers & handle validation
  assert.equal(isValidInstagramHandle("broadsheet_syd"), true);
  assert.equal(isValidInstagramHandle("gimlet.melbourne"), true);
  assert.equal(isValidTikTokHandle("eat.withlexi"), true);
  assert.equal(isValidInstagramHandle("../etc/passwd"), false);
  assert.equal(isValidTikTokHandle("../etc/passwd"), false);
  assert.equal(getCreatorAvatarUrl("broadsheet_syd", "instagram"), "/avatars/instagram/broadsheet_syd.jpg");
  assert.equal(getCreatorAvatarUrl("sydneyfoodboy", "tiktok"), "/avatars/tiktok/sydneyfoodboy.jpg");
  assert.equal(
    extractInstagramOgImage('<meta property="og:image" content="https://evil.example/a.jpg" />'),
    null
  );
  assert.equal(
    extractTikTokEmbedAvatar('{"avatarThumbUrl":"https://evil.example/a.jpg"}'),
    null
  );
  assert.equal(detectAllowedImageMime(new Uint8Array([0xff, 0xd8, 0xff])), "image/jpeg");

  // 3. Every bundled IG & TikTok avatar in data/creator_avatars.json exists identically in assets/ and fullstack/public/
  const manifest = JSON.parse(
    fs.readFileSync(path.join(repoRoot, "data", "creator_avatars.json"), "utf8")
  );
  const igEntries = Object.entries(manifest.instagram || {});
  const ttEntries = Object.entries(manifest.tiktok || {});
  assert.ok(igEntries.length >= 6, "Expected bundled Instagram creator avatars in manifest");
  assert.ok(ttEntries.length >= 35, "Expected bundled TikTok creator avatars in manifest");
  for (const [plat, entries] of [
    ["instagram", igEntries],
    ["tiktok", ttEntries]
  ]) {
    for (const [handle, relPath] of entries) {
      assert.match(
        relPath,
        new RegExp(`^avatars/${plat}/[a-z0-9._-]+\\.(?:jpg|jpeg|png|webp)$`)
      );
      const assetFile = path.join(repoRoot, "assets", relPath);
      const pubFile = path.join(fullstackDir, "public", relPath);
      assert.equal(fs.existsSync(assetFile), true, `Missing asset avatar for ${handle}: ${assetFile}`);
      assert.equal(fs.existsSync(pubFile), true, `Missing public avatar for ${handle}: ${pubFile}`);
      assert.deepEqual(fs.readFileSync(assetFile), fs.readFileSync(pubFile));
    }
  }

  // 4. Static index.html replaced __CREATOR_AVATARS_JSON__ and includes bundled Instagram & TikTok avatars
  const indexHtml = fs.readFileSync(path.join(repoRoot, "index.html"), "utf8");
  assert.equal(indexHtml.includes("__CREATOR_AVATARS_JSON__"), false);
  assert.equal(indexHtml.includes("avatars/instagram/broadsheet_syd.jpg"), true);
  assert.equal(indexHtml.includes("avatars/tiktok/sydneyfoodboy.jpg"), true);
  assert.equal(indexHtml.includes("avatars/tiktok/kimmyyliew.jpg"), true);
});

test("X bot app-feedback PR pipeline enforces sanitization, bounds, simulate isolation & rate limits", () => {
  const testDir = path.dirname(fileURLToPath(import.meta.url));
  const fullstackDir = path.resolve(testDir, "..");

  const xBotSrc = fs.readFileSync(
    path.join(fullstackDir, "convex", "xBot.ts"),
    "utf8"
  );
  for (const needle of [
    "createAppFeedbackFromX = internalMutation(",
    "attachAppFeedbackPrFromX = internalMutation(",
    "validateFeedbackKey",
    "validateFeedbackCategory",
    "validateFeedbackPrUrl",
    "validateFeedbackBranchName",
    "cleanFeedbackDetails",
    "if (recent.length >= 25)"
  ]) {
    assert.ok(xBotSrc.includes(needle), `convex/xBot.ts missing ${needle}`);
  }

  const botSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "twitter-bot.ts"),
    "utf8"
  );
  assert.match(botSrc, /if \(parsed\.type === "app_feedback"\)/);
  assert.match(botSrc, /sanitizeForPublicPr\(parsed\.title/);
  assert.match(botSrc, /sanitizeForPublicPr\(parsed\.details/);

  const simSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "x", "simulate", "route.ts"),
    "utf8"
  );
  assert.equal(simSrc.includes("createFeedbackGitHubPr"), false);
  assert.equal(simSrc.includes("createFeedbackPr"), false);
});

test("Google Saved Places, Timeline, Reviews sync & searchable visited personalization", () => {
  // 1. Personal info stripping helper
  assert.equal(
    stripPersonalGoogleInfo(
      "<b>Note</b> via alice@example.com from https://www.google.com/maps/contrib/1234567890 — great broth!"
    ),
    "Note via [redacted-email] from — great broth!"
  );

  // 2. Google Takeout Reviews.json parsing
  const reviewsJson = JSON.stringify({
    type: "FeatureCollection",
    features: [
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [151.2015, -33.8761] },
        properties: {
          "Five-star rating": 5,
          "Location": {
            "Business Name": "Gumshara Ramen",
            "Address": "Haymarket NSW 2000"
          },
          "Review text": "Tonkotsu broth — contact user@test.org",
          "Published": "2026-10-02T11:30:00Z"
        }
      },
      {
        type: "Feature",
        geometry: { type: "Point", coordinates: [151.2134, -33.8812] },
        properties: {
          "Five-star rating": 2,
          "Location": {
            "Business Name": "Porteno",
            "Address": "Surry Hills NSW 2010"
          },
          "Review text": "Too smoky for late night",
          "Published": "2026-09-10T09:00:00Z"
        }
      }
    ]
  });
  const reviewsBundle = parseJsonImport(reviewsJson);
  assert.equal(reviewsBundle.detectedFormat, "google_takeout_reviews_json");
  assert.equal(reviewsBundle.items.length, 2);
  assert.equal(reviewsBundle.items[0].recordKind, "visited");
  assert.equal(reviewsBundle.items[0].rating, 5);
  assert.equal(reviewsBundle.items[0].wouldReturn, "yes");
  assert.equal(reviewsBundle.items[0].note?.includes("[redacted-email]"), true);
  assert.equal(reviewsBundle.items[0].note?.includes("user@test.org"), false);
  assert.equal(reviewsBundle.items[1].rating, 2);
  assert.equal(reviewsBundle.items[1].wouldReturn, "no");

  // 3. Google Timeline parsing: timelineObjects[].placeVisit & on-device semanticSegments[]
  const legacyTimelineJson = JSON.stringify({
    timelineObjects: [
      {
        placeVisit: {
          location: {
            latitudeE7: Math.round(-33.8761 * 1e7),
            longitudeE7: Math.round(151.2015 * 1e7),
            name: "Gumshara Ramen",
            address: "211 Thomas St, Haymarket NSW 2000"
          },
          duration: {
            startTimestamp: "2026-11-01T12:15:00Z",
            endTimestamp: "2026-11-01T13:05:00Z"
          }
        }
      }
    ]
  });
  const legacyTimelineBundle = parseJsonImport(legacyTimelineJson);
  assert.equal(legacyTimelineBundle.detectedFormat, "google_timeline_json");
  assert.equal(legacyTimelineBundle.items.length, 1);
  assert.equal(legacyTimelineBundle.items[0].recordKind, "visited");
  assert.equal(legacyTimelineBundle.items[0].visitedAtIso, "2026-11-01T12:15:00Z");

  // SemanticSegments with unnamed coordinates ~35m from Gumshara (-33.8761, 151.2015) and another repeat
  const semanticTimelineJson = JSON.stringify({
    semanticSegments: [
      {
        startTime: "2026-11-12T18:30:00+11:00",
        endTime: "2026-11-12T19:45:00+11:00",
        visit: {
          topCandidate: {
            semanticType: "INFERRED_WORK",
            placeLocation: {
              latLng: "-33.87635°, 151.20165°"
            }
          }
        }
      },
      {
        startTime: "2026-11-19T19:00:00+11:00",
        endTime: "2026-11-19T20:10:00+11:00",
        visit: {
          topCandidate: {
            placeLocation: {
              latLng: "-33.8763°, 151.2016°"
            }
          }
        }
      }
    ]
  });
  const semanticBundle = parseJsonImport(semanticTimelineJson);
  assert.equal(semanticBundle.detectedFormat, "google_timeline_json");
  assert.equal(semanticBundle.items.length, 1);
  assert.equal(semanticBundle.items[0].visitCount, 2);
  assert.equal(semanticBundle.items[0].visitedAtIso, "2026-11-19T19:00:00+11:00");
  assert.equal(semanticBundle.items[0].recordKind, "visited");

  // 4. Multi-file Google Takeout merge (Saved CSV + Reviews + both Timeline formats)
  const testVenues = [
    {
      id: "gumshara",
      name: "Gumshara",
      canonical_name: "Gumshara Ramen",
      neighborhood: "Haymarket",
      cuisine: "Ramen",
      tier: "icon",
      lat: -33.8761,
      lng: 151.2015
    },
    {
      id: "porteno",
      name: "Porteno",
      canonical_name: "Porteno",
      neighborhood: "Surry Hills",
      cuisine: "Argentinian Grill",
      tier: "icon",
      lat: -33.8812,
      lng: 151.2134
    },
    {
      id: "ap-bakery",
      name: "A.P Bakery",
      canonical_name: "A.P Bakery Surry Hills",
      neighborhood: "Surry Hills",
      cuisine: "Bakery",
      tier: "rising",
      lat: -33.884,
      lng: 151.2102
    }
  ];

  const savedCsv = [
    "Title,Note,URL,Tags,Comment",
    "A.P Bakery,Cardamom bun stop,https://www.google.com/maps/place/AP+Bakery/@-33.8840,151.2102,17z,,Must try",
    "Unknown Outside Place,Unmatched note,https://www.google.com/maps/place/Unknown/@-33.9000,151.3000,17z,,"
  ].join("\n");

  const multiBundle = parseMultiFileGoogleImport(
    [
      { name: "Want to go.csv", text: savedCsv },
      { name: "Reviews.json", text: reviewsJson },
      { name: "2026_NOVEMBER.json", text: legacyTimelineJson },
      { name: "Timeline.json", text: semanticTimelineJson }
    ],
    testVenues
  );

  assert.equal(multiBundle.savedMatches.length, 1);
  assert.equal(multiBundle.savedMatches[0].venueId, "ap-bakery");
  assert.equal(multiBundle.visitedMatches.length, 2);
  const gumVisit = multiBundle.visitedMatches.find((m) => m.venueId === "gumshara");
  assert.ok(gumVisit, "expected Gumshara visited match across reviews + timeline");
  assert.equal(gumVisit.rating, 5);
  assert.equal(gumVisit.wouldReturn, "yes");
  assert.equal(gumVisit.visitCount, 4, "1 review + 1 timelineObject + 2 <=75m semanticSegments");
  assert.equal(multiBundle.unmatchedCount, 1);

  // Enforce MAX_GOOGLE_SYNC_FILES cap (20 files)
  assert.equal(MAX_GOOGLE_SYNC_FILES, 20);
  const overflowFiles = Array.from({ length: MAX_GOOGLE_SYNC_FILES + 3 }, (_, idx) => ({
    name: `Saved_${idx}.csv`,
    text: `Title,Note\nGumshara,Note ${idx}`
  }));
  const overflowBundle = parseMultiFileGoogleImport(overflowFiles, testVenues);
  assert.equal(
    overflowBundle.warnings.some((w) => w.includes(`first ${MAX_GOOGLE_SYNC_FILES}`)),
    true
  );

  // 5. filterAndSortVisitedEntries: search, filter modes & all 5 sort modes
  const venueMap = new Map(testVenues.map((v) => [v.id, v]));
  const triedEntries = [
    {
      venueId: "porteno",
      rating: 2,
      note: "Too smoky for late dinner",
      dishes: ["Brisket"],
      companions: ["Alex"],
      wouldReturn: "no",
      triedAt: 1700001000000,
      visitCount: 1,
      visitSource: "google_import"
    },
    {
      venueId: "gumshara",
      rating: 5,
      note: "Rich tonkotsu broth",
      dishes: ["Tonkotsu Ramen"],
      companions: ["Sam"],
      wouldReturn: "yes",
      triedAt: 1700003000000,
      visitCount: 4,
      visitSource: "google_import"
    },
    {
      venueId: "ap-bakery",
      rating: 4,
      note: "Morning coffee walk",
      dishes: ["Cardamom Bun"],
      companions: [],
      wouldReturn: "yes",
      triedAt: 1700002000000,
      visitCount: 2,
      visitSource: "manual"
    }
  ];

  // Multi-token search + google keyword
  assert.deepEqual(
    filterAndSortVisitedEntries(triedEntries, venueMap, {
      query: "google haymarket tonkotsu",
      visitFilter: "all",
      crewFilter: null,
      sortBy: "recent",
      convertedVenueIds: []
    }).map((e) => e.venueId),
    ["gumshara"]
  );

  // Google filter pill
  assert.deepEqual(
    filterAndSortVisitedEntries(triedEntries, venueMap, {
      query: "",
      visitFilter: "google",
      crewFilter: null,
      sortBy: "highest_rated",
      convertedVenueIds: []
    }).map((e) => e.venueId),
    ["gumshara", "porteno"]
  );

  // All 5 sort modes
  assert.deepEqual(
    filterAndSortVisitedEntries(triedEntries, venueMap, {
      query: "",
      visitFilter: "all",
      crewFilter: null,
      sortBy: "recent",
      convertedVenueIds: []
    }).map((e) => e.venueId),
    ["gumshara", "ap-bakery", "porteno"]
  );
  assert.deepEqual(
    filterAndSortVisitedEntries(triedEntries, venueMap, {
      query: "",
      visitFilter: "all",
      crewFilter: null,
      sortBy: "highest_rated",
      convertedVenueIds: []
    }).map((e) => e.venueId),
    ["gumshara", "ap-bakery", "porteno"]
  );
  assert.deepEqual(
    filterAndSortVisitedEntries(triedEntries, venueMap, {
      query: "",
      visitFilter: "all",
      crewFilter: null,
      sortBy: "lowest_rated",
      convertedVenueIds: []
    }).map((e) => e.venueId),
    ["porteno", "ap-bakery", "gumshara"]
  );
  assert.deepEqual(
    filterAndSortVisitedEntries(triedEntries, venueMap, {
      query: "",
      visitFilter: "all",
      crewFilter: null,
      sortBy: "most_visited",
      convertedVenueIds: []
    }).map((e) => e.venueId),
    ["gumshara", "ap-bakery", "porteno"]
  );
  assert.deepEqual(
    filterAndSortVisitedEntries(triedEntries, venueMap, {
      query: "",
      visitFilter: "all",
      crewFilter: null,
      sortBy: "name_az",
      convertedVenueIds: []
    }).map((e) => e.venueId),
    ["ap-bakery", "gumshara", "porteno"]
  );

  // 6. Static schema & UI preview-first confirmation invariants
  const fullstackRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const typesSrc = fs.readFileSync(
    path.join(fullstackRoot, "src", "lib", "types.ts"),
    "utf8"
  );
  const convexSchemaSrc = fs.readFileSync(
    path.join(fullstackRoot, "convex", "schema.ts"),
    "utf8"
  );
  const convexSocialSrc = fs.readFileSync(
    path.join(fullstackRoot, "convex", "social.ts"),
    "utf8"
  );
  const benchListsSrc = fs.readFileSync(
    path.join(fullstackRoot, "src", "components", "BenchAndListsViews.tsx"),
    "utf8"
  );
  assert.equal(typesSrc.includes('"google_import"'), true);
  assert.equal(convexSchemaSrc.includes('v.literal("google_import")'), true);
  assert.equal(convexSocialSrc.includes('v.literal("google_import")'), true);
  assert.equal(benchListsSrc.includes("Search visited restaurants"), true);
  assert.equal(benchListsSrc.includes("Sort visited restaurants"), true);
  assert.equal(benchListsSrc.includes("Sync from Google Maps"), true);
  assert.equal(benchListsSrc.includes("onBulkSyncSavedVenues"), true);
  assert.equal(benchListsSrc.includes("onBulkSyncVisitedVenues"), true);
  // Ensure google file upload and URL fetch handlers do not auto-commit without preview confirmation
  const uploadHandlerIdx = benchListsSrc.indexOf("handleGoogleFilesSelected");
  assert.ok(uploadHandlerIdx > -1);
  const uploadHandlerSlice = benchListsSrc.slice(uploadHandlerIdx, uploadHandlerIdx + 1800);
  assert.equal(uploadHandlerSlice.includes("onBulkSyncSavedVenues("), false);
  assert.equal(uploadHandlerSlice.includes("onBulkSyncVisitedVenues("), false);
  const urlHandlerIdx = benchListsSrc.indexOf("handleGoogleUrlFetch");
  assert.ok(urlHandlerIdx > -1);
  const urlHandlerSlice = benchListsSrc.slice(urlHandlerIdx, urlHandlerIdx + 2400);
  assert.equal(urlHandlerSlice.includes("onBulkSyncSavedVenues("), false);
  assert.equal(urlHandlerSlice.includes("onBulkSyncVisitedVenues("), false);
});

test("Dining knowledge graph, community graph privacy invariants & 2026 Instagram label_values export", () => {
  // 1. Canonical place type normalization
  assert.equal(normalizePlaceType("Tonkotsu Ramen & Noodles"), "Ramen & Noodles");
  assert.equal(normalizePlaceType("Bakery & Croissants"), "Bakery & Pastry");
  assert.equal(normalizePlaceType("Natural Wine Bar"), "Wine Bar & Bistro");
  assert.equal(normalizePlaceType("Izakaya & Yakitori"), "Japanese & Izakaya");

  // 2. Build & query Dining Knowledge Graph across people, creators, lists, places & place types
  const graphVenues = [
    {
      id: "gumshara",
      city: "sydney",
      name: "Gumshara",
      canonical_name: "Gumshara",
      tier: "icon",
      cuisine: "Ramen",
      neighborhood: "Haymarket",
      price: "$$",
      citations: 5,
      hot_30d: true,
      dietary_tags: ["walk_in"],
      creators: [{ handle: "@sydneyfoodboy", platform: "tiktok", url: "https://www.tiktok.com/@sydneyfoodboy" }],
      editorial_refs: []
    },
    {
      id: "chaco-ramen",
      city: "sydney",
      name: "Chaco Ramen",
      canonical_name: "Chaco Ramen",
      tier: "rising",
      cuisine: "Ramen",
      neighborhood: "Darlinghurst",
      price: "$$",
      citations: 3,
      hot_30d: false,
      dietary_tags: [],
      creators: [{ handle: "@sydneyfoodboy", platform: "tiktok", url: "https://www.tiktok.com/@sydneyfoodboy" }],
      editorial_refs: []
    },
    {
      id: "ap-bakery",
      city: "sydney",
      name: "A.P Bakery",
      canonical_name: "A.P Bakery",
      tier: "icon",
      cuisine: "Bakery & Pastry",
      neighborhood: "Surry Hills",
      price: "$",
      citations: 4,
      hot_30d: true,
      dietary_tags: [],
      creators: [],
      editorial_refs: [
        { outlet: "Broadsheet", slug: "broadsheet", kind: "review", badge: "Broadsheet Pick", title: "A.P Bakery", url: "https://www.broadsheet.com.au/sydney" }
      ]
    },
    {
      id: "icc-sydney-hq",
      city: "sydney",
      name: "ICC Sydney HQ",
      canonical_name: "ICC Sydney",
      tier: "hq",
      cuisine: "Conference",
      neighborhood: "Darling Harbour",
      citations: 0,
      hot_30d: false,
      dietary_tags: [],
      creators: []
    }
  ];

  const graph = buildDiningKnowledgeGraph({
    city: "sydney",
    venues: graphVenues,
    lists: [
      {
        id: "list-ramen-trail",
        city: "sydney",
        title: "Late Night Bowls",
        authorName: "Alice",
        authorHandle: "@alice",
        venueIds: ["gumshara", "chaco-ramen"],
        isPublic: true,
        upvotes: 12
      }
    ],
    communityVisits: [
      {
        venueId: "gumshara",
        authorName: "Alice",
        authorHandle: "@alice",
        rating: 5,
        wouldReturn: "yes",
        triedAt: 1700001000000,
        isMine: false
      },
      {
        venueId: "chaco-ramen",
        authorName: "Alice",
        authorHandle: "@alice",
        rating: 5,
        wouldReturn: "yes",
        triedAt: 1700002000000,
        isMine: false
      }
    ],
    viewer: {
      name: "Pat",
      handle: "@pat",
      triedMap: {
        gumshara: {
          venueId: "gumshara",
          rating: 5,
          note: "Thick tonkotsu",
          wouldReturn: "yes",
          companions: ["Sam"],
          triedAtLabel: "Dec 1"
        }
      },
      savedIds: new Set(["ap-bakery"])
    }
  });

  // Excludes HQ venue
  assert.equal(Boolean(graph.nodeById["venue:icc-sydney-hq"]), false);
  assert.ok(graph.nodeById["person:you"]);
  assert.ok(graph.nodeById["person:crew-sam"]);
  assert.ok(graph.nodeById["person:alice"]);
  assert.ok(graph.nodeById["creator:sydneyfoodboy"]);
  assert.ok(graph.nodeById["creator:editorial-broadsheet"]);
  assert.ok(graph.nodeById["list:saved-places"]);
  assert.ok(graph.nodeById["list:list-ramen-trail"]);
  assert.ok(graph.placeTypes.some((pt) => pt.placeType === "Ramen & Noodles" && pt.venueCount === 2));

  // Taste Twins & explainable recommendations
  assert.ok(graph.tasteTwins.length >= 2);
  assert.equal(graph.graphRecommendations[0].venueId, "chaco-ramen");
  assert.equal(graph.graphRecommendations[0].pathLabel.includes("Chaco Ramen"), true);

  // Querying & deterministic layout
  const filtered = queryKnowledgeGraph(graph, {
    preset: "place_types",
    q: "ramen",
    maxNodes: 40
  });
  assert.ok(filtered.nodes.some((n) => n.id === "venue:gumshara"));
  const layout1 = computeGraphLayout(filtered.nodes, filtered.edges, 880, 520, "person:you");
  const layout2 = computeGraphLayout(filtered.nodes, filtered.edges, 880, 520, "person:you");
  assert.deepEqual(layout1, layout2);

  // 3. Static Convex privacy invariants on listCommunityGraphVisits & UI separation
  const fullstackRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const socialTs = fs.readFileSync(path.join(fullstackRoot, "convex", "social.ts"), "utf8");
  const cgMatch = socialTs.match(/export const listCommunityGraphVisits = query\(\{([\s\S]*?)\n\}\);/);
  assert.ok(cgMatch, "listCommunityGraphVisits query must exist in convex/social.ts");
  for (const forbidden of [
    "userId:",
    "companions:",
    "gpsVerified",
    "visitHistory",
    "visitSource",
    "distanceMeters",
    "convertedFromIntent",
    "switchedFromVenueId"
  ]) {
    assert.equal(cgMatch[1].includes(forbidden), false, `listCommunityGraphVisits must omit ${forbidden}`);
  }
  const kgViewSrc = fs.readFileSync(
    path.join(fullstackRoot, "src", "components", "KnowledgeGraphView.tsx"),
    "utf8"
  );
  assert.equal(kgViewSrc.includes("ModalShell"), false, "KnowledgeGraphView must render inline without new modals");
  const benchViewsSrc = fs.readFileSync(
    path.join(fullstackRoot, "src", "components", "BenchAndListsViews.tsx"),
    "utf8"
  );
  assert.equal(benchViewsSrc.includes("Knowledge Graph"), true);

  // 4. Meta 2026 Instagram label_values JSON + mojibake normalization
  const garbled = "Entrec\u00c3\u00b4te Melbourne \u00f0\u009f\u00a5\u0090";
  assert.equal(fixMetaMojibake(garbled), "Entrecôte Melbourne 🥐");

  const igCollectionsJson = JSON.stringify([
    {
      timestamp: 1796578153,
      media: [],
      label_values: [
        { label: "Name", value: "Melb" },
        { label: "Type", value: "Default" },
        {
          dict: [
            {
              dict: [
                { label: "URL", value: "https://www.instagram.com/reel/DZbXlHrTTdM/", href: "https://www.instagram.com/reel/DZbXlHrTTdM/" },
                { label: "Caption", value: "French steakhouse @entrecote_melbourne — Entrec\u00c3\u00b4te Prahran" },
                { label: "Title", value: "" }
              ]
            }
          ]
        }
      ]
    }
  ]);
  const igBundle = parseJsonImport(igCollectionsJson);
  assert.equal(igBundle.detectedFormat, "instagram_export_json");
  assert.equal(igBundle.items.length, 1);
  assert.equal(igBundle.items[0].collectionName, "Melb");
  assert.equal(igBundle.items[0].instagramHandle, "entrecote_melbourne");
  assert.equal(igBundle.items[0].note?.includes("Entrecôte"), true);
});

test("Feedback route enforces 5/day per-IP and 150/day global daily quotas", () => {
  const fullstackRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );
  const feedbackRouteSrc = fs.readFileSync(
    path.join(fullstackRoot, "src", "app", "api", "feedback", "route.ts"),
    "utf8"
  );
  assert.equal(feedbackRouteSrc.includes("IP_DAILY_LIMIT_MAX = 5"), true);
  assert.equal(
    feedbackRouteSrc.includes("GLOBAL_DAILY_LIMIT_MAX = 150"),
    true
  );
  assert.equal(feedbackRouteSrc.includes("feedback:ip-day:"), true);
  assert.equal(feedbackRouteSrc.includes("feedback:global-day"), true);
});

test("X OAuth 2.0 PKCE start/callback routes and Convex refresh lock enforce security invariants", () => {
  const fullstackRoot = path.resolve(
    path.dirname(fileURLToPath(import.meta.url)),
    ".."
  );

  const startRouteSrc = fs.readFileSync(
    path.join(fullstackRoot, "src", "app", "api", "x", "oauth", "start", "route.ts"),
    "utf8"
  );
  for (const needle of [
    "X_BOT_CRON_SECRET",
    "timingSafeEqual",
    'cacheControl: "no-store"',
    "DEFAULT_PINNED_SITE_ORIGIN"
  ]) {
    assert.ok(startRouteSrc.includes(needle), `oauth/start/route.ts missing ${needle}`);
  }

  const callbackRouteSrc = fs.readFileSync(
    path.join(fullstackRoot, "src", "app", "api", "x", "oauth", "callback", "route.ts"),
    "utf8"
  );
  for (const needle of [
    '"default-src \'none\'; style-src \'unsafe-inline\'"',
    '"Referrer-Policy": "no-referrer"',
    '"Cache-Control": "no-store"',
    "escapeHtml(",
    "OAUTH_STATE_RE",
    "OAUTH_CODE_RE"
  ]) {
    assert.ok(callbackRouteSrc.includes(needle), `oauth/callback/route.ts missing ${needle}`);
  }

  const xBotSrc = fs.readFileSync(
    path.join(fullstackRoot, "convex", "xBot.ts"),
    "utf8"
  );
  for (const needle of [
    "consumeOAuthPending = internalMutation(",
    "constantTimeStringEqual(parsed.state, incomingState)",
    "getOAuthTokensInternal = internalQuery(",
    "acquireOAuthRefreshLock = internalMutation(",
    "releaseOAuthRefreshLock = internalMutation("
  ]) {
    assert.ok(xBotSrc.includes(needle), `convex/xBot.ts missing ${needle}`);
  }
  assert.equal(
    /getOAuthTokensInternal\s*=\s*query\(/.test(xBotSrc),
    false,
    "getOAuthTokensInternal must never be exposed as a public Convex query"
  );
  const consumeStart = xBotSrc.indexOf("export const consumeOAuthPending");
  const consumeEnd = xBotSrc.indexOf("export const getOAuthTokensInternal");
  const consumeBody = xBotSrc.slice(consumeStart, consumeEnd);
  assert.match(
    consumeBody,
    /if\s*\(!constantTimeStringEqual\(parsed\.state,\s*incomingState\)\)\s*\{\s*return\s*\{\s*ok:\s*false\s+as\s+const,\s*reason:\s*"state_mismatch"\s+as\s+const\s*\};\s*\}/
  );

  const xBotActionsSrc = fs.readFileSync(
    path.join(fullstackRoot, "convex", "xBotActions.ts"),
    "utf8"
  );
  for (const needle of [
    "X_USERS_ME_URL",
    'meUsername.toLowerCase() !== consumed.expectedBotHandle.toLowerCase()',
    'redirect: "error"',
    "acquireOAuthRefreshLock",
    "releaseOAuthRefreshLock"
  ]) {
    assert.ok(xBotActionsSrc.includes(needle), `convex/xBotActions.ts missing ${needle}`);
  }
});




