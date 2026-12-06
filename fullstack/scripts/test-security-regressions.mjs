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
  isSafeProviderUrl,
  isSafeSnapshotImageUrl,
  isSafeXCitationUrl,
  normalizeConvexUrl,
  parseDiningPlatformUrl,
  parseSocialUrl,
  parseSupportedSocialPost,
  sanitizePhoneHref
} from "../src/lib/url-safety.ts";
import {
  buildBroadsheetSydneyUrl,
  buildDoorDashAuUrl,
  buildFoursquareUrl,
  buildOpenTableUrl,
  buildResyUrl,
  buildSevenRoomsBookingUrl,
  buildTripAdvisorAuUrl,
  buildUberEatsAuUrl,
  buildUberRideUrl,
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
import {
  buildCanonicalVenueMedia,
  CLAIMABLE_VENUE_IDS,
  deriveIdentityFromUserRecord,
  isValidSnapshotImageUrl,
  KNOWN_STATIC_MEETUP_KEYS,
  mapGoogleOAuthProfile,
  STATIC_MEETUP_CAPACITIES,
  validateEmail,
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

test("run-8 audit remediations hold across all 145 venues, refreshActions, API routes, and React sinks", () => {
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
