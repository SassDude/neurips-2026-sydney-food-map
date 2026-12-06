import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import {
  isPrivateOrReservedIp,
  readStreamTextBounded,
  SsrfBlockedError,
  validatePublicHttpTarget
} from "../src/lib/ssrf.ts";
import { IcsBudgetError, MAX_PARSED_EVENTS, parseIcsText } from "../src/lib/ics.ts";
import { checkRateLimit, getClientIp } from "../src/lib/rate-limit.ts";
import {
  isAllowedTikTokThumbnailUrl,
  isSafeEmbedUrl,
  isSafeHttpUrl,
  isSafeReviewPhotoUrl,
  isSafeSnapshotImageUrl,
  isSafeXCitationUrl,
  normalizeConvexUrl,
  parseSocialUrl,
  parseSupportedSocialPost
} from "../src/lib/url-safety.ts";
import { computeBench, summarizeTriedEntries } from "../src/lib/bench.ts";
import {
  aggregateLiveWaitReports,
  buildSharedMealUrl,
  computeConversionSummary,
  detectNearbyVenue,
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
  CHECKIN_FOLLOWUP_MIN_MS,
  dismissPrompt,
  EMPTY_VISIT_PROMPT_STORE,
  enqueueTestPrompt,
  getDueReviewPrompts,
  GPS_DEPARTURE_METERS,
  GPS_DWELL_MIN_MS,
  INTENT_FOLLOWUP_MAX_MS,
  INTENT_FOLLOWUP_MIN_MS,
  reconcileVisitPrompts,
  snoozePrompt,
  SNOOZE_DURATION_MS
} from "../src/lib/visit-prompts.ts";
import {
  resolveCatalogArea,
  resolveCatalogCreator,
  resolveCatalogCuisine
} from "../src/lib/catalog-filters.ts";
import {
  buildCanonicalVenueMedia,
  CLAIMABLE_VENUE_IDS,
  cleanInstagramHandle,
  deriveIdentityFromUserRecord,
  isValidCommunityCoords,
  isValidSnapshotImageUrl,
  KNOWN_STATIC_MEETUP_KEYS,
  mapGoogleOAuthProfile,
  MAX_REVIEW_PHOTO_BYTES,
  sanitizeCommunitySourceUrl,
  STATIC_MEETUP_CAPACITIES,
  validateCompanions,
  validateDishes,
  validateDistanceMeters,
  validateEmail,
  validatePushSubscription,
  validateReviewPhotoMetadata,
  validateReviewRating,
  validateReviewVenueId,
  validateSeatsTotal,
  validateSnapshotImageUrl,
  validateStartsAtIso,
  validateVenueIds,
  validateWaitTier
} from "../convex/validation.ts";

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

test("rate-limit.ts gates proxy headers by environment and enforces sliding-window LRU", () => {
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
  const base = Date.now();
  const kA = `lru-a-${base}`;
  const kB = `lru-b-${base}`;
  const kC = `lru-c-${base}`;
  assert.equal(checkRateLimit(kA, 2, 1000, 10, 2).allowed, true);
  assert.equal(checkRateLimit(kB, 2, 1000, 20, 2).allowed, true);
  // Touch kA again so kB becomes least recently used
  assert.equal(checkRateLimit(kA, 2, 1000, 30, 2).allowed, true);
  // Adding kC with maxKeys=2 evicts kB, while kA retains its 2/2 count and rejects next hit
  assert.equal(checkRateLimit(kC, 2, 1000, 40, 2).allowed, true);
  assert.equal(checkRateLimit(kA, 2, 1000, 50, 2).allowed, false);
  assert.equal(checkRateLimit(kB, 2, 1000, 60, 2).allowed, true);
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
  assert.equal(canonical.embedUrl, "https://www.tiktok.com/embed/v2/7456123456789012345");
  assert.equal(canonical.thumbnailUrl, undefined);

  assert.equal(isValidSnapshotImageUrl("https://evil.convex.site/pixel.png"), false);
  assert.equal(isValidSnapshotImageUrl("https://unavatar.io/https://evil.example"), false);
  assert.throws(() => validateSnapshotImageUrl("https://evil.example/beacon.png"), /Snapshot imageUrl/i);
  assert.equal(
    deriveIdentityFromUserRecord({ name: "Alice\nAdmin", email: "alice@uni.edu" }).handle,
    "@aliceadmin"
  );
  assert.deepEqual(validateVenueIds([" single-o ", "single-o", "bistecca"]), ["single-o", "bistecca"]);
  assert.equal(KNOWN_STATIC_MEETUP_KEYS.size, 15);
  assert.equal(
    Object.values(STATIC_MEETUP_CAPACITIES).every((cap) => cap === 120),
    true
  );
  assert.equal(CLAIMABLE_VENUE_IDS.size, 145);
  assert.equal(CLAIMABLE_VENUE_IDS.has("single-o"), true);
  assert.equal(CLAIMABLE_VENUE_IDS.has("banh-mi-district"), true);
  assert.equal(CLAIMABLE_VENUE_IDS.has("ooshman-waterloo"), true);
  assert.equal(CLAIMABLE_VENUE_IDS.has("icc-sydney"), false);
  assert.equal(CLAIMABLE_VENUE_IDS.has("invented-venue"), false);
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
  assert.doesNotMatch(bridgeSrc, /recordClickEvent/);
  assert.match(authSrc, /allowDangerousEmailAccountLinking:\s*false/);
  assert.match(authSrc, /mapGoogleOAuthProfile/);
  assert.match(buildSrc, /shell:\s*false/);
  assert.doesNotMatch(buildSrc, /shell:\s*(?:true|isWin)/);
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
  assert.match(appSrc, /return \[\.\.\.baseVenues,\s*\.\.\.extras\]/);

  // 4. Sign-out clears storage synchronously, resets residual states/inputs, and tracks owner
  assert.match(appSrc, /"wg_storage_owner"/);
  assert.match(appSrc, /setActiveListVenueIds\(null\)/);
  assert.match(appSrc, /setUserLocation\(null\)/);
  assert.match(appSrc, /setSessionResetKey\(/);
  assert.match(
    appSrc,
    /onSignOut=\{async \(\) => \{\s*clearSessionStorageAndState\(\);\s*const revoked/
  );
  assert.match(appSrc, /<DealsView\s+key=\{sessionResetKey\}/);
  assert.match(appSrc, /<AuthModal\s+key=\{sessionResetKey\}/);
  assert.match(appSrc, /<CalendarSyncModal\s+key=\{sessionResetKey\}/);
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

  // Notification.requestPermission must only be triggered by explicit user click handler, not mount useEffect
  const toggleAlertsMatch = appSrc.match(
    /const toggleReviewAlerts = useCallback\(([\s\S]*?)\n  \}, \[/
  );
  assert.ok(toggleAlertsMatch, "toggleReviewAlerts handler must exist");
  assert.match(toggleAlertsMatch[1], /Notification\.requestPermission\(\)/);
  const withoutToggleAlerts = appSrc.replace(toggleAlertsMatch[0], "");
  assert.doesNotMatch(
    withoutToggleAlerts,
    /Notification\.requestPermission\(/,
    "Notification.requestPermission must never run unconditionally outside opt-in toggle"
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

  // New mutations require auth; public listLiveVenueWaits omits userId from returns
  for (const fnName of [
    "reportVenueWait",
    "savePushSubscription",
    "removePushSubscription"
  ]) {
    const fnMatch = socialSrc.match(
      new RegExp(`export const ${fnName} = mutation\\(\\{([\\s\\S]*?)\\n\\}\\);`)
    );
    assert.ok(fnMatch, `${fnName} must exist`);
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
