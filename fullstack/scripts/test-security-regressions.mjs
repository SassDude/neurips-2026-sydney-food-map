import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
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
  isSafeSnapshotImageUrl,
  isSafeXCitationUrl,
  normalizeConvexUrl,
  parseSocialUrl,
  parseSupportedSocialPost
} from "../src/lib/url-safety.ts";
import {
  resolveCatalogArea,
  resolveCatalogCreator,
  resolveCatalogCuisine
} from "../src/lib/catalog-filters.ts";
import {
  MAX_IMPORT_ITEMS,
  extractAtlasMentionsFromText,
  extractCoordsFromGoogleMapsUrl,
  matchPlaceToAtlas,
  parseCsvImport,
  parseCsvRows,
  parseGoogleMapsUrl,
  parseImportedFileContent,
  parseInstagramBatchText,
  parseInstagramHtmlImport,
  parseJsonImport,
  parseKmlImport,
  parseTikTokBatchText,
  parseTikTokImportUrl,
  parseYouTubeBatchText,
  parseYouTubeImportUrl,
  extractListVideoFromUrl
} from "../src/lib/list-import.ts";
import { SEED_PUBLIC_LISTS, getSeedPublicList } from "../src/lib/seed-lists.ts";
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
import {
  buildCanonicalVenueMedia,
  CLAIMABLE_VENUE_IDS,
  cleanInstagramHandle,
  deriveIdentityFromUserRecord,
  isValidCommunityCoords,
  isValidSnapshotImageUrl,
  KNOWN_SEED_LIST_KEYS,
  KNOWN_STATIC_MEETUP_KEYS,
  mapGoogleOAuthProfile,
  sanitizeClientExportKey,
  sanitizeCommunitySourceUrl,
  sanitizeListPlaceSourceUrl,
  STATIC_MEETUP_CAPACITIES,
  validateCustomPlaces,
  validateEmail,
  validateListAttachedVideos,
  validateListExportFormat,
  validateSeatsTotal,
  validateSnapshotImageUrl,
  validateStartsAtIso,
  validateVenueIds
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

  assert.match(routeSrc, /checkRateLimit\(/);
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

  // Server-derived title & spot count, private list ownership guard, rate limits, zero PII stats
  assert.match(socialSrc, /export const recordListExport = mutation\(/);
  assert.match(socialSrc, /!doc \|\| \(!doc\.isPublic && doc\.userId !== authUserId\)/);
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
  assert.equal(tt.embedUrl, "https://www.tiktok.com/embed/v2/7412345678901234567");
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
    "https://www.tiktok.com/embed/v2/7412345678901234567"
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
  const ogSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "og", "route.tsx"),
    "utf8"
  );
  const watchSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "components", "WatchListModal.tsx"),
    "utf8"
  );

  assert.match(pageSrc, /resolvePublicListForShare/);
  assert.match(ogSrc, /resolvePublicListForShare/);
  assert.match(watchSrc, /isSafeEmbedUrl\(/);
  assert.match(watchSrc, /sandbox="allow-scripts allow-same-origin allow-presentation"/);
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
  assert.match(updateMatch[1], /if \(!doc \|\| doc\.userId !== userId\)/);

  const deleteMatch = socialSrc.match(
    /export const deleteUserList = mutation\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(deleteMatch, "deleteUserList mutation must exist");
  assert.match(deleteMatch[1], /getActiveAuthUserId\(ctx\)/);
  assert.match(deleteMatch[1], /if \(!doc \|\| doc\.userId !== userId\)/);

  const listMatch = socialSrc.match(
    /export const listCustomLists = query\(\{([\s\S]*?)\n\}\);/
  );
  assert.ok(listMatch, "listCustomLists query must exist");
  assert.match(listMatch[1], /isOwner:\s*Boolean\(userId && l\.userId === userId\)/);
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
  assert.match(wfSrc, /actions\/checkout@11d5960a326750d5838078e36cf38b85af677262/);
  assert.match(wfSrc, /actions\/setup-node@49933ea5288caeca8642d1e84afbd3f7d6820020/);
  assert.match(wfSrc, /seed-top-videos\.mjs/);
});
