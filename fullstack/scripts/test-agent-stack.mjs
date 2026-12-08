import assert from "node:assert/strict";
import fs from "node:fs";
import { register } from "node:module";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

const fullstackDir = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const repoRoot = path.resolve(fullstackDir, "..");

const loaderSource = `
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcRoot = ${JSON.stringify(path.join(fullstackDir, "src"))};

export async function resolve(specifier, context, nextResolve) {
  let target = specifier;
  if (specifier.startsWith("@/")) {
    target = pathToFileURL(path.join(srcRoot, specifier.slice(2))).href;
  }

  if (
    (target.startsWith(".") || target.startsWith("file://")) &&
    context.parentURL &&
    !path.extname(target.split("?")[0])
  ) {
    const basePath = target.startsWith("file://")
      ? fileURLToPath(target)
      : path.resolve(path.dirname(fileURLToPath(context.parentURL)), target);
    for (const ext of [".ts", ".tsx", ".mjs", ".js"]) {
      const candidate = basePath + ext;
      if (fs.existsSync(candidate)) {
        return {
          url: pathToFileURL(candidate).href,
          shortCircuit: true
        };
      }
    }
  }
  if (target !== specifier) {
    return nextResolve(target, context);
  }
  return nextResolve(specifier, context);
}
`;

register(
  `data:text/javascript;base64,${Buffer.from(loaderSource, "utf8").toString("base64")}`,
  import.meta.url
);

const agentQuery = await import("../src/lib/agent-query.ts");
const bookingAvailability = await import("../src/lib/booking-availability.ts");
const knowledgeGraph = await import("../src/lib/knowledge-graph.ts");
const mcpServer = await import("../src/lib/mcp-server.ts");

function makeVenue(overrides = {}) {
  const id = overrides.id ?? "test-spot";
  const name = overrides.name ?? "Test Spot";
  const lat = overrides.lat ?? -33.879;
  const lng = overrides.lng ?? 151.204;
  return {
    id,
    canonical_name: name,
    name,
    rank: 1,
    tier: "top10",
    citations: 4,
    recent_30d_mentions: 3,
    hot_30d: true,
    business_status: "OPERATIONAL",
    last_verified_label: "Open · Verified Dec 2026",
    category: "Dining",
    cuisine: "Japanese",
    neighborhood: "Haymarket",
    address: "123 Hay St, Haymarket NSW",
    lat,
    lng,
    dist_km: 0.6,
    walk_min: 8,
    transit_label: "8m walk from ICC",
    tips: "Order the signature tonkotsu ramen and pork gyoza.",
    price: "$$",
    google_rating: 4.7,
    google_reviews: 1200,
    google_reviews_label: "1.2k",
    sentiment_score: 91,
    sentiment_label: "Outstanding",
    pros: ["Rich broth", "Fast counter service"],
    watch_out: "Queue forms after 6:30 PM",
    recent_review_summary: "Consistently packed with late-night diners.",
    tiktok_buzz: "Viral broth clips",
    instagram_handle: "testspot",
    hours_summary: "Daily 11:30 AM - 10:30 PM",
    hours_schedule: {
      "0": [[11.5, 22.5]],
      "1": [[11.5, 22.5]],
      "2": [[11.5, 22.5]],
      "3": [[11.5, 22.5]],
      "4": [[11.5, 22.5]],
      "5": [[11.5, 23.5]],
      "6": [[11.5, 23.5]]
    },
    hours_verified: true,
    busy_peak: "6:30 PM - 8:30 PM",
    quiet_window: "2:30 PM - 5:00 PM",
    busy_bars: [0, 0, 0, 0, 0, 40, 80, 60, 30, 20, 40, 75, 95, 90, 60, 30, 0],
    dietary_tags: ["walk_in"],
    booking_url: "https://example.com/book",
    booking_provider: "SevenRooms",
    sources: ["x", "tiktok"],
    handles: [{ handle: "@foodcritic", url: "https://x.com/foodcritic/status/1" }],
    creators: [
      {
        handle: "@foodcritic",
        platform: "x",
        url: "https://x.com/foodcritic/status/1"
      }
    ],
    photos: [],
    tiktok_videos: [],
    instagram_reels: [],
    youtube_videos: [],
    featured_reviews: [
      {
        source: "google",
        author: "Alice",
        rating: 5,
        snippet: "Best ramen near Haymarket.",
        dateLabel: "Dec 2026",
        url: "https://www.google.com/maps"
      }
    ],
    urls: {
      google_maps_exact: "https://www.google.com/maps/search/?api=1&query=Test+Spot",
      directions_from_here: "https://www.google.com/maps/dir/?api=1&destination=-33.879,151.204",
      directions_from_icc: "https://www.google.com/maps/dir/?api=1&origin=-33.8752,151.1997&destination=-33.879,151.204",
      apple_maps: "https://maps.apple.com/?q=Test+Spot",
      tiktok_search: "https://www.tiktok.com/tag/testspotsydney",
      instagram_direct: "https://www.instagram.com/testspot/",
      google_reviews: "https://www.google.com/maps"
    },
    ...overrides
  };
}

function makeFixtureBundle() {
  const venues = [
    makeVenue({
      id: "icc-sydney",
      name: "ICC Sydney (NeurIPS 2026 HQ)",
      canonical_name: "ICC Sydney",
      tier: "hq",
      cuisine: "Conference HQ",
      neighborhood: "Darling Harbour",
      lat: -33.8752,
      lng: 151.1997,
      dist_km: 0,
      walk_min: 0
    }),
    makeVenue({
      id: "bistecca",
      name: "Bistecca",
      cuisine: "Steakhouse & Grill",
      neighborhood: "CBD",
      address: "3 Dalley St, Sydney NSW",
      lat: -33.86415,
      lng: 151.2078,
      dist_km: 1.45,
      walk_min: 18,
      price: "$$$$",
      citations: 5,
      google_rating: 4.8,
      google_reviews: 2100,
      sentiment_score: 95,
      tips: "Basement Tuscan steakhouse famous for Florentine T-bone and martinis.",
      dietary_tags: ["gluten_free", "groups_6_plus"],
      hours_schedule: {
        "0": [],
        "1": [[12, 15], [17.5, 25]], // open until 1 AM next day!
        "2": [[12, 15], [17.5, 25]],
        "3": [[12, 15], [17.5, 25]],
        "4": [[12, 15], [17.5, 25]],
        "5": [[12, 15], [17.5, 26]],
        "6": [[17.5, 26]]
      }
    }),
    makeVenue({
      id: "gumshara-ramen",
      name: "Gumshara",
      cuisine: "Japanese",
      neighborhood: "Haymarket",
      lat: -33.8793,
      lng: 151.2036,
      dist_km: 0.65,
      walk_min: 8,
      price: "$",
      citations: 4,
      google_rating: 4.5,
      dietary_tags: ["walk_in"],
      tips: "Thick collagen tonkotsu ramen bowls in Haymarket.",
      deal: {
        platforms: ["eatclub"],
        badge: "25% Off EatClub",
        detail: "25% off off-peak bowls",
        url: "https://eatclub.com.au/sydney"
      }
    }),
    makeVenue({
      id: "single-o",
      name: "Single O",
      cuisine: "Coffee & Brunch",
      neighborhood: "Surry Hills",
      lat: -33.88118,
      lng: 151.209681,
      dist_km: 1.3,
      walk_min: 16,
      price: "$",
      citations: 5,
      google_rating: 4.7,
      dietary_tags: ["vegetarian", "gluten_free", "walk_in"],
      hours_schedule: {
        "0": [[7.5, 15]],
        "1": [[7, 15]],
        "2": [[7, 15]],
        "3": [[7, 15]],
        "4": [[7, 15]],
        "5": [[7, 15]],
        "6": [[7.5, 15]]
      }
    }),
    makeVenue({
      id: "ramblin-rascal-tavern",
      name: "Ramblin Rascal Tavern",
      cuisine: "Pubs & Wine Bars",
      neighborhood: "CBD",
      lat: -33.874,
      lng: 151.208,
      dist_km: 0.9,
      walk_min: 11,
      price: "$$",
      citations: 3,
      google_rating: 4.6,
      dietary_tags: ["walk_in", "groups_6_plus"],
      deal: {
        platforms: ["first_table"],
        badge: "50% First Table",
        detail: "50% off food bill",
        url: "https://www.firsttable.com.au/sydney"
      },
      hours_schedule: {
        "0": [[16, 26]],
        "1": [[16, 26]],
        "2": [[16, 26]],
        "3": [[16, 26]],
        "4": [[16, 26]],
        "5": [[16, 26]],
        "6": [[16, 26]]
      }
    }),
    makeVenue({
      id: "closed-spot",
      name: "Permanently Closed Bistro",
      cuisine: "French & Italian",
      neighborhood: "CBD",
      business_status: "CLOSED_PERMANENTLY",
      citations: 4,
      google_rating: 4.9
    }),
    makeVenue({
      id: "unsafe-links-spot",
      name: "Unsafe Link Cafe",
      cuisine: "Coffee & Brunch",
      neighborhood: "Barangaroo",
      lat: -33.8648,
      lng: 151.2016,
      price: "$$",
      booking_url: "javascript:alert(1)",
      deal: {
        platforms: ["eatclub"],
        badge: "15% Off",
        detail: "Test",
        url: "https://user:pass@evil.example/deal"
      },
      creators: [
        { handle: "@bad", platform: "x", url: "javascript:alert(2)" },
        { handle: "@good", platform: "x", url: "https://x.com/good/status/99" }
      ],
      featured_reviews: [
        {
          source: "x",
          author: "Bad",
          snippet: "XSS link test",
          dateLabel: "Dec 2026",
          url: "data:text/html,<script>alert(1)</script>"
        }
      ]
    })
  ];

  const meetups = [
    {
      id: "past-meetup",
      title: "Pre-Conference Board Games",
      venueName: "PARKROYAL",
      neighborhood: "Darling Harbour",
      startsAtIso: "2026-12-06T18:00:00+11:00",
      dateGroup: "Sun Dec 6, 2026",
      timeLabel: "6:00 PM AEDT",
      hostName: "Poindexter",
      seatsTotal: 50,
      rsvpCount: 50,
      interestedCount: 5,
      bookingMode: "official_side_event",
      externalUrl: "https://lu.ma/neurips-sydney",
      sourceLabel: "Verified Luma",
      description: "Casual pre-conference evening.",
      isOfficialSideEvent: true,
      attendeeHandles: []
    },
    {
      id: "today-ramen",
      title: "Haymarket Ramen Table",
      venueId: "gumshara-ramen",
      venueName: "Gumshara",
      neighborhood: "Haymarket",
      startsAtIso: "2026-12-07T19:00:00+11:00",
      dateGroup: "Mon Dec 7, 2026",
      timeLabel: "7:00 PM AEDT",
      hostName: "Alex",
      seatsTotal: 8,
      rsvpCount: 5,
      interestedCount: 2,
      bookingMode: "host_eatclub",
      dealNote: "25% off EatClub",
      externalUrl: "https://wheresgood.food",
      sourceLabel: "Host EatClub Table",
      description: "Post-poster ramen crawl.",
      isOfficialSideEvent: false,
      attendeeHandles: []
    },
    {
      id: "tomorrow-gala",
      title: "The Agent Gala",
      venueName: "Barangaroo House",
      neighborhood: "Barangaroo",
      startsAtIso: "2026-12-08T19:30:00+11:00",
      dateGroup: "Tue Dec 8, 2026",
      timeLabel: "7:30 PM AEDT",
      hostName: "Agent Org",
      seatsTotal: 100,
      rsvpCount: 80,
      interestedCount: 15,
      bookingMode: "official_side_event",
      externalUrl: "javascript:alert(1)",
      sourceLabel: "Official Side Event",
      description: "Evening agent builders mixer.",
      isOfficialSideEvent: true,
      attendeeHandles: []
    }
  ];

  return { venues, meetups, realEvents: meetups };
}

test("agent-query: origin parsing, bounds validation, and landmark/venue distance sorting", () => {
  const { venues } = makeFixtureBundle();

  // Valid landmark
  const sh = agentQuery.parseNearOrigin(venues, { near: "Surry Hills" });
  assert.equal(sh.ok, true);
  assert.equal(sh.customOrigin, true);
  assert.equal(sh.origin.label, "Surry Hills");

  // Venue as origin
  const byVenue = agentQuery.parseNearOrigin(venues, { near: "bistecca" });
  assert.equal(byVenue.ok, true);
  assert.equal(byVenue.origin.label, "Bistecca");

  // Comma-separated coords
  const byCoordStr = agentQuery.parseNearOrigin(venues, {
    near: "-33.8752, 151.1997"
  });
  assert.equal(byCoordStr.ok, true);
  assert.equal(byCoordStr.customOrigin, true);

  // Lone lat rejected
  const loneLat = agentQuery.parseNearOrigin(venues, { lat: -33.87 });
  assert.equal(loneLat.ok, false);

  // Out of Sydney bounds rejected
  const oob = agentQuery.parseNearOrigin(venues, { lat: 37.77, lng: -122.41 });
  assert.equal(oob.ok, false);

  // Unknown landmark rejected
  const badNear = agentQuery.parseNearOrigin(venues, { near: "mars-crater" });
  assert.equal(badNear.ok, false);

  // Distance sorting near Surry Hills puts Single O first
  const res = agentQuery.queryVenues(
    venues,
    { near: "surry-hills", sort: "distance" },
    new Date("2026-12-07T12:00:00+11:00")
  );
  assert.equal(res.ok, true);
  assert.equal(res.data.venues[0].id, "single-o");
});

test("agent-query: filters (cuisine aliases, dietary aliases, price, multi-token q, openNow spillover, closed exclusion)", () => {
  const { venues } = makeFixtureBundle();
  const middayMon = new Date("2026-12-07T12:30:00+11:00"); // Monday 12:30 PM Sydney

  // Closed & HQ excluded by default
  const allDefault = agentQuery.queryVenues(venues, {}, middayMon);
  assert.equal(allDefault.ok, true);
  assert.equal(
    allDefault.data.venues.some((v) => v.id === "icc-sydney"),
    false
  );
  assert.equal(
    allDefault.data.venues.some((v) => v.id === "closed-spot"),
    false
  );

  // includeClosed shows closed-spot
  const withClosed = agentQuery.queryVenues(
    venues,
    { includeClosed: true, area: "CBD" },
    middayMon
  );
  assert.equal(withClosed.ok, true);
  assert.equal(
    withClosed.data.venues.some((v) => v.id === "closed-spot"),
    true
  );

  // Cuisine aliases: ramen -> Japanese, bars -> Pubs & Wine Bars, coffee -> Coffee & Brunch
  const ramenRes = agentQuery.queryVenues(
    venues,
    { cuisine: "ramen" },
    middayMon
  );
  assert.equal(ramenRes.ok, true);
  assert.deepEqual(
    ramenRes.data.venues.map((v) => v.id),
    ["gumshara-ramen"]
  );

  const barRes = agentQuery.queryVenues(venues, { cuisine: "bars" }, middayMon);
  assert.equal(barRes.ok, true);
  assert.deepEqual(
    barRes.data.venues.map((v) => v.id),
    ["ramblin-rascal-tavern"]
  );

  // Dietary aliases + maxPrice
  const vegCheap = agentQuery.queryVenues(
    venues,
    { dietary: ["veg", "gf"], maxPrice: "$$", openNow: true },
    middayMon
  );
  assert.equal(vegCheap.ok, true);
  assert.deepEqual(
    vegCheap.data.venues.map((v) => v.id),
    ["single-o"]
  );

  // Multi-token q search
  const qRes = agentQuery.queryVenues(
    venues,
    { q: "steak basement" },
    middayMon
  );
  assert.equal(qRes.ok, true);
  assert.deepEqual(
    qRes.data.venues.map((v) => v.id),
    ["bistecca"]
  );

  // Post-midnight spillover: Tuesday 00:30 AM AEDT -> Monday schedule [17.5, 25] is still open!
  const lateNightTue = new Date("2026-12-08T00:30:00+11:00");
  const openLate = agentQuery.queryVenues(
    venues,
    { openNow: true },
    lateNightTue
  );
  assert.equal(openLate.ok, true);
  const lateIds = openLate.data.venues.map((v) => v.id);
  assert.equal(lateIds.includes("bistecca"), true);
  assert.equal(lateIds.includes("ramblin-rascal-tavern"), true);
  assert.equal(lateIds.includes("single-o"), false);
});

test("agent-query: unsafe URL sanitization on compact and detail responses", () => {
  const { venues } = makeFixtureBundle();
  const detail = agentQuery.getVenueDetail(
    venues,
    "unsafe-links-spot",
    new Date("2026-12-07T10:00:00+11:00")
  );
  assert.equal(detail.found, true);
  assert.equal(detail.venue.bookingUrl, undefined);
  assert.equal(detail.venue.deal?.url, undefined);
  assert.equal(detail.venue.creators.length, 1);
  assert.equal(detail.venue.creators[0].handle, "@good");
  assert.equal(detail.venue.featuredReviews[0].url, undefined);
});

test("agent-query: mergeLiveOverlay patches statuses, appends community spots, and merges meetups without mutating base", () => {
  const bundle = makeFixtureBundle();
  const originalStatus = bundle.venues.find((v) => v.id === "gumshara-ramen").business_status;

  const merged = agentQuery.mergeLiveOverlay(bundle, {
    statuses: [
      {
        venueId: "gumshara-ramen",
        name: "Gumshara",
        address: "Haymarket",
        cuisine: "Japanese",
        neighborhood: "Haymarket",
        businessStatus: "CLOSED_PERMANENTLY",
        googleRating: 4.9,
        hot30d: false,
        lastVerifiedAt: Date.now()
      }
    ],
    communityVenues: [
      {
        id: "community-123",
        name: "Community Bao",
        neighborhood: "Chippendale",
        cuisine: "Chinese & Cantonese",
        address: "10 Kensington St, Chippendale",
        lat: -33.885,
        lng: 151.201,
        price: "$$",
        tips: "Great late night bao.",
        sourceUrl: "javascript:alert(1)",
        submittedByName: "Sam",
        createdAt: Date.now()
      }
    ],
    liveMeetups: {
      meetups: [
        {
          id: "live-meetup-1",
          title: "Live Community Dumplings",
          venueName: "New Shanghai",
          neighborhood: "CBD",
          startsAtIso: "2026-12-07T20:00:00+11:00",
          dateGroup: "Mon Dec 7, 2026",
          timeLabel: "8:00 PM AEDT",
          hostName: "Sam",
          seatsTotal: 6,
          rsvpCount: 2,
          interestedCount: 1,
          bookingMode: "standard",
          sourceLabel: "Community Table",
          description: "Come hang out.",
          isOfficialSideEvent: false,
          attendeeHandles: []
        }
      ],
      countsByKey: {
        "today-ramen": { going: 7, interested: 4 }
      }
    }
  });

  // Base remains unmutated
  assert.equal(
    bundle.venues.find((v) => v.id === "gumshara-ramen").business_status,
    originalStatus
  );

  // Merged venue is closed and excluded by default
  const mergedGumshara = merged.venues.find((v) => v.id === "gumshara-ramen");
  assert.equal(mergedGumshara.business_status, "CLOSED_PERMANENTLY");
  assert.equal(mergedGumshara.google_rating, 4.9);

  // Community venue appended with hot_30d: false and sanitized sourceUrl
  const comm = merged.venues.find((v) => v.id === "community-123");
  assert.ok(comm);
  assert.equal(comm.hot_30d, false);
  assert.equal(comm.handles[0].url, agentQuery.SITE_BASE_URL);
  assert.equal(comm.featured_reviews[0].url, undefined);

  // Meetups merged + counts overlaid
  assert.equal(merged.meetups[0].id, "live-meetup-1");
  const patchedRamenMeetup = merged.meetups.find((m) => m.id === "today-ramen");
  assert.equal(patchedRamenMeetup.rsvpCount, 7);
  assert.equal(patchedRamenMeetup.interestedCount, 4);
});

test("agent-query: getVenueDetail suggestions, pickVenues, queryMeetups, and getAtlasMeta", () => {
  const { venues, meetups } = makeFixtureBundle();
  const monNoon = new Date("2026-12-07T12:30:00+11:00");

  // Detail 404 returns fuzzy suggestions
  const missing = agentQuery.getVenueDetail(venues, "bisteca", monNoon);
  assert.equal(missing.found, false);
  assert.ok(missing.suggestions.length > 0);
  assert.equal(missing.suggestions[0].id, "bistecca");

  // Pick for dinner with group 6
  const picked = agentQuery.pickVenues(
    venues,
    { mood: "dinner", groupSize: 6, count: 2 },
    monNoon
  );
  assert.equal(picked.ok, true);
  assert.equal(picked.data.picks[0].id, "bistecca");
  assert.ok(
    picked.data.picks[0].reasons.some((r) => r.includes("Group-friendly"))
  );

  // Meetups: today filter, open seats, past hint, unsafe URL stripped
  const todayMeetups = agentQuery.queryMeetups(
    meetups,
    { date: "today", hasOpenSeats: true },
    monNoon
  );
  assert.equal(todayMeetups.ok, true);
  assert.deepEqual(
    todayMeetups.data.meetups.map((m) => m.id),
    ["today-ramen"]
  );

  const tomorrowMeetups = agentQuery.queryMeetups(
    meetups,
    { date: "2026-12-08" },
    monNoon
  );
  assert.equal(tomorrowMeetups.ok, true);
  assert.equal(tomorrowMeetups.data.meetups[0].externalUrl, undefined);

  // Future date where past events exist -> returns hint
  const futureCheck = agentQuery.queryMeetups(
    meetups,
    { officialOnly: true },
    new Date("2026-12-20T12:00:00+11:00")
  );
  assert.equal(futureCheck.ok, true);
  assert.equal(futureCheck.data.meetups.length, 0);
  assert.ok(futureCheck.data.meta.hint);

  const withPast = agentQuery.queryMeetups(
    meetups,
    { officialOnly: true, includePast: true },
    new Date("2026-12-20T12:00:00+11:00")
  );
  assert.equal(withPast.ok, true);
  assert.equal(withPast.data.meetups.length, 2);

  // Meta
  const meta = agentQuery.getAtlasMeta(venues, meetups, "Dec 7, 2026", true, monNoon);
  assert.equal(meta.counts.totalDiningVenues, 5);
  assert.equal(meta.liveOverlay, true);
  assert.ok(meta.facets.cuisines.includes("Japanese"));
  assert.equal(meta.endpoints.mcpEndpoint, "https://wheresgood.food/api/mcp");
});

test("mcp-server: initialize, notifications, ping, tools, resources, batch, and error codes", async () => {
  const bundle = makeFixtureBundle();
  const getSnapshot = async () => ({
    venues: bundle.venues,
    meetups: bundle.meetups,
    lastSyncedLabel: "Dec 7, 2026",
    liveOverlay: false
  });
  const now = new Date("2026-12-07T12:30:00+11:00");

  // 1. Initialize negotiation (2025-06-18 & unknown fallback)
  const init18 = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 1,
      method: "initialize",
      params: { protocolVersion: "2025-06-18" }
    },
    getSnapshot,
    { now }
  );
  assert.equal(init18.status, 200);
  assert.equal(init18.protocolVersion, "2025-06-18");
  assert.equal(init18.body.result.protocolVersion, "2025-06-18");

  const initFallback = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 2,
      method: "initialize",
      params: { protocolVersion: "1999-01-01" }
    },
    getSnapshot,
    { now }
  );
  assert.equal(initFallback.body.result.protocolVersion, "2025-03-26");

  // 2. Notification -> 202 null
  const notif = await mcpServer.handleMcpPayload(
    { jsonrpc: "2.0", method: "notifications/initialized" },
    getSnapshot,
    { now }
  );
  assert.equal(notif.status, 202);
  assert.equal(notif.body, null);

  // 3. Ping
  const ping = await mcpServer.handleMcpPayload(
    { jsonrpc: "2.0", id: 3, method: "ping" },
    getSnapshot,
    { now }
  );
  assert.deepEqual(ping.body.result, {});

  // 4. tools/list
  const listRes = await mcpServer.handleMcpPayload(
    { jsonrpc: "2.0", id: 4, method: "tools/list" },
    getSnapshot,
    { now }
  );
  assert.equal(listRes.body.result.tools.length, 10);
  for (const t of listRes.body.result.tools) {
    assert.equal(t.annotations.readOnlyHint, true);
    assert.equal(t.annotations.destructiveHint, false);
  }

  // 5. tools/call on all 5 tools (2025-06-18 adds structuredContent)
  const searchCall = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 5,
      method: "tools/call",
      params: { name: "search_venues", arguments: { cuisine: "ramen" } }
    },
    getSnapshot,
    { protocolVersionHeader: "2025-06-18", now }
  );
  assert.ok(searchCall.body.result.structuredContent);
  assert.equal(
    searchCall.body.result.structuredContent.venues[0].id,
    "gumshara-ramen"
  );

  const venueCall = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 6,
      method: "tools/call",
      params: { name: "get_venue", arguments: { id: "bistecca" } }
    },
    getSnapshot,
    { protocolVersionHeader: "2025-03-26", now }
  );
  assert.equal(venueCall.body.result.structuredContent, undefined);
  const parsedVenue = JSON.parse(venueCall.body.result.content[0].text);
  assert.equal(parsedVenue.venue.id, "bistecca");

  const pickCall = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 7,
      method: "tools/call",
      params: { name: "pick_spot", arguments: { mood: "dinner", groupSize: 6 } }
    },
    getSnapshot,
    { now }
  );
  assert.equal(JSON.parse(pickCall.body.result.content[0].text).picks[0].id, "bistecca");

  const meetupsCall = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 8,
      method: "tools/call",
      params: { name: "list_meetups", arguments: { date: "today" } }
    },
    getSnapshot,
    { now }
  );
  assert.equal(
    JSON.parse(meetupsCall.body.result.content[0].text).meetups[0].id,
    "today-ramen"
  );

  const metaCall = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 9,
      method: "tools/call",
      params: { name: "get_atlas_meta", arguments: {} }
    },
    getSnapshot,
    { now }
  );
  assert.equal(
    JSON.parse(metaCall.body.result.content[0].text).counts.totalDiningVenues,
    5
  );

  // 6. Invalid args & unknown tool -> -32602; missing venue -> isError: true
  const badArgs = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 10,
      method: "tools/call",
      params: { name: "get_venue", arguments: { id: "" } }
    },
    getSnapshot,
    { now }
  );
  assert.equal(badArgs.body.error.code, -32602);

  const unknownTool = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 11,
      method: "tools/call",
      params: { name: "delete_everything", arguments: {} }
    },
    getSnapshot,
    { now }
  );
  assert.equal(unknownTool.body.error.code, -32602);

  const missingVenue = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 12,
      method: "tools/call",
      params: { name: "get_venue", arguments: { id: "nonexistent-bistecca" } }
    },
    getSnapshot,
    { now }
  );
  assert.equal(missingVenue.body.result.isError, true);

  // 7. Resources
  const resList = await mcpServer.handleMcpPayload(
    { jsonrpc: "2.0", id: 13, method: "resources/list" },
    getSnapshot,
    { now }
  );
  assert.equal(resList.body.result.resources.length, 4);

  const resMeta = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 14,
      method: "resources/read",
      params: { uri: "wheresgood://sydney/meta" }
    },
    getSnapshot,
    { now }
  );
  assert.equal(resMeta.body.result.contents[0].mimeType, "application/json");

  const resMelbMeta = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 140,
      method: "resources/read",
      params: { uri: "wheresgood://melbourne/meta" }
    },
    getSnapshot,
    { now }
  );
  assert.equal(resMelbMeta.body.result.contents[0].mimeType, "application/json");

  const resGuide = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 15,
      method: "resources/read",
      params: { uri: "wheresgood://sydney/guide" }
    },
    getSnapshot,
    { now }
  );
  assert.match(resGuide.body.result.contents[0].text, /ICC Sydney/);

  const resMissing = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 16,
      method: "resources/read",
      params: { uri: "wheresgood://sydney/nope" }
    },
    getSnapshot,
    { now }
  );
  assert.equal(resMissing.body.error.code, -32002);

  // 8. Batch requests & oversize batch rejection & unknown method
  const batch = await mcpServer.handleMcpPayload(
    [
      { jsonrpc: "2.0", id: "b1", method: "ping" },
      { jsonrpc: "2.0", method: "notifications/initialized" },
      { jsonrpc: "2.0", id: "b2", method: "tools/list" }
    ],
    getSnapshot,
    { now }
  );
  assert.equal(batch.status, 200);
  assert.equal(batch.body.length, 2);

  const tooBigBatch = await mcpServer.handleMcpPayload(
    Array.from({ length: 11 }, (_, idx) => ({
      jsonrpc: "2.0",
      id: idx,
      method: "ping"
    })),
    getSnapshot,
    { now }
  );
  assert.equal(tooBigBatch.body.error.code, -32600);

  const unknownMethod = await mcpServer.handleMcpPayload(
    { jsonrpc: "2.0", id: 17, method: "sampling/createMessage" },
    getSnapshot,
    { now }
  );
  assert.equal(unknownMethod.body.error.code, -32601);
});

test("static security & parity invariants hold across /api/v1/*, /api/mcp, and SKILL.md", () => {
  const routes = [
    path.join(fullstackDir, "src", "app", "api", "v1", "venues", "route.ts"),
    path.join(fullstackDir, "src", "app", "api", "v1", "venues", "[id]", "route.ts"),
    path.join(fullstackDir, "src", "app", "api", "v1", "pick", "route.ts"),
    path.join(fullstackDir, "src", "app", "api", "v1", "lists", "route.ts"),
    path.join(fullstackDir, "src", "app", "api", "v1", "lists", "[id]", "route.ts"),
    path.join(fullstackDir, "src", "app", "api", "v1", "itinerary", "route.ts"),
    path.join(fullstackDir, "src", "app", "api", "v1", "booking-slots", "route.ts"),
    path.join(fullstackDir, "src", "app", "api", "v1", "meetups", "route.ts"),
    path.join(fullstackDir, "src", "app", "api", "v1", "meta", "route.ts"),
    path.join(fullstackDir, "src", "app", "api", "mcp", "route.ts")
  ];

  for (const filePath of routes) {
    const src = fs.readFileSync(filePath, "utf8");
    assert.match(src, /export const runtime = "nodejs"/, filePath);
    assert.match(src, /export const dynamic = "force-dynamic"/, filePath);
    assert.match(src, /checkRateLimit(?:Distributed)?\(/, filePath);
    assert.match(src, /getClientIp\(/, filePath);
    assert.match(src, /status:\s*429/, filePath);
  }

  for (const distRoute of [
    path.join(fullstackDir, "src", "app", "api", "v1", "booking-slots", "route.ts"),
    path.join(fullstackDir, "src", "app", "api", "mcp", "route.ts")
  ]) {
    const distSrc = fs.readFileSync(distRoute, "utf8");
    assert.match(distSrc, /checkRateLimitDistributed\(/, distRoute);
  }

  const mcpRouteSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "mcp", "route.ts"),
    "utf8"
  );
  assert.match(mcpRouteSrc, /readRequestTextBounded\(/);
  assert.match(mcpRouteSrc, /status:\s*415/);
  assert.match(mcpRouteSrc, /status:\s*413/);

  const publicSkill = fs.readFileSync(
    path.join(fullstackDir, "public", "skill.md"),
    "utf8"
  );
  const cliSkill = fs.readFileSync(path.join(repoRoot, "cli", "SKILL.md"), "utf8");
  const repoSkill = fs.readFileSync(
    path.join(repoRoot, "skills", "wheresgood-food", "SKILL.md"),
    "utf8"
  );
  assert.match(repoSkill, /^---\r?\nname: wheresgood-food\r?\n/);
  assert.equal(cliSkill, publicSkill, "cli/SKILL.md and fullstack/public/skill.md must stay identical");
  assert.equal(
    repoSkill,
    publicSkill,
    "skills/wheresgood-food/SKILL.md and fullstack/public/skill.md must stay identical"
  );

  const publishWorkflowPath = path.join(
    repoRoot,
    ".github",
    "workflows",
    "publish-cli.yml"
  );
  assert.equal(fs.existsSync(publishWorkflowPath), true, "publish-cli.yml must exist");
  const publishWf = fs.readFileSync(publishWorkflowPath, "utf8");
  assert.match(publishWf, /^permissions:\s*\{\}/m);
  assert.match(publishWf, /id-token:\s*write/);
  assert.match(publishWf, /persist-credentials:\s*false/);
  assert.match(publishWf, /--provenance/);
  const usesLines = publishWf
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.includes("uses:"));
  assert.ok(usesLines.length >= 2);
  for (const line of usesLines) {
  assert.match(line, /uses:\s+[^\s]+@[0-9a-f]{40}\b/, `publish-cli.yml action must be pinned to 40-char commit SHA: ${line}`);
  }
});

test("Stage 2 public lists, multi-city itineraries & MCP/REST helpers exclude private lists & secrets", async () => {
  const sampleVenues = [
    makeVenue({
      id: "bistecca",
      name: "Bistecca",
      neighborhood: "Sydney CBD",
      lat: -33.86415,
      lng: 151.2078,
      walk_min: 15
    }),
    makeVenue({
      id: "edition-roasters",
      name: "Edition Roasters",
      cuisine: "Coffee & Brunch",
      neighborhood: "Haymarket",
      lat: -33.8781,
      lng: 151.2026,
      walk_min: 6
    }),
    makeVenue({
      id: "lune-fitzroy",
      name: "Lune Croissanterie",
      city: "melbourne",
      cuisine: "Bakery & Croissants",
      neighborhood: "Fitzroy",
      lat: -37.79808,
      lng: 144.97932,
      walk_min: 18
    }),
    makeVenue({
      id: "soi-38",
      name: "Soi 38",
      city: "melbourne",
      cuisine: "Malaysian & SE Asian",
      neighborhood: "Melbourne CBD",
      lat: -37.81302,
      lng: 144.97223,
      walk_min: 9
    })
  ];

  const fixtureLists = [
    {
      id: "seed-icc-walk",
      city: "sydney",
      title: "ICC Coffee & Fast Lunch",
      description: "Near convention centre",
      authorName: "wheresgood.food Sydney",
      authorHandle: "@wheresgood",
      venueIds: ["edition-roasters", "bistecca"],
      isPublic: true,
      upvotes: 14
    },
    {
      id: "seed-melb-laneways",
      city: "melbourne",
      title: "Melbourne Laneway Crawl",
      description: "Lune + Soi 38",
      authorName: "wheresgood.food Melbourne",
      authorHandle: "@wheresgood",
      venueIds: ["lune-fitzroy", "soi-38"],
      isPublic: true,
      collaborative: true,
      collaboratorCount: 3,
      upvotes: 18,
      userId: "should-never-leak",
      inviteCode: "secret-invite-hex"
    },
    {
      id: "private-list-99",
      city: "sydney",
      title: "Secret Private Notes",
      description: "Never expose me",
      authorName: "Private User",
      authorHandle: "@private",
      venueIds: ["bistecca"],
      isPublic: false,
      upvotes: 99,
      inviteCode: "private-secret"
    }
  ];

  // Query public lists (private filtered out, secrets stripped)
  const melbRes = agentQuery.queryPublicLists(fixtureLists, { city: "melbourne" });
  assert.equal(melbRes.ok, true);
  assert.equal(melbRes.data.lists.length, 1);
  assert.equal(melbRes.data.lists[0].id, "seed-melb-laneways");
  assert.equal(melbRes.data.lists[0].userId, undefined);
  assert.equal(melbRes.data.lists[0].inviteCode, undefined);

  const allRes = agentQuery.queryPublicLists(fixtureLists, { city: "all" });
  assert.equal(allRes.ok, true);
  assert.equal(
    allRes.data.lists.some((l) => l.id === "private-list-99"),
    false,
    "Private lists must never be returned"
  );

  // Public list detail rejects private list
  const privDetail = agentQuery.getPublicListDetail(fixtureLists, sampleVenues, "private-list-99");
  assert.equal(privDetail.found, false);

  const melbDetail = agentQuery.getPublicListDetail(fixtureLists, sampleVenues, "seed-melb-laneways");
  assert.equal(melbDetail.found, true);
  assert.equal(melbDetail.list.city, "melbourne");
  assert.equal(melbDetail.list.venues.length, 2);
  assert.ok(melbDetail.list.itineraryPreview.length >= 1);

  // Itinerary planner (public list + ad-hoc venues + rejects private list)
  const melbPlan = agentQuery.planItineraryForAgent(fixtureLists, sampleVenues, {
    list: "seed-melb-laneways",
    days: 2
  });
  assert.equal(melbPlan.ok, true);
  assert.equal(melbPlan.data.meta.city, "melbourne");
  assert.match(melbPlan.data.markdown, /Melbourne CBD/);
  assert.doesNotMatch(melbPlan.data.markdown, /ICC Sydney/);

  const privPlan = agentQuery.planItineraryForAgent(fixtureLists, sampleVenues, {
    list: "private-list-99"
  });
  assert.equal(privPlan.ok, false);
  assert.equal(privPlan.status, 404);

  const customPlan = agentQuery.planItineraryForAgent(fixtureLists, sampleVenues, {
    venues: ["edition-roasters", "bistecca"],
    days: 1,
    maxStops: 3
  });
  assert.equal(customPlan.ok, true);
  assert.equal(customPlan.data.meta.city, "sydney");

  // MCP tools & lists resource
  const snap = async () => ({
    venues: sampleVenues.slice(0, 2),
    melbourneVenues: sampleVenues.slice(2),
    meetups: [],
    publicLists: fixtureLists,
    lastSyncedLabel: "Dec 2026",
    liveOverlay: false
  });
  const mcpLists = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 101,
      method: "tools/call",
      params: { name: "list_public_lists", arguments: { city: "melbourne" } }
    },
    snap
  );
  const parsedLists = JSON.parse(mcpLists.body.result.content[0].text);
  assert.equal(parsedLists.lists.length, 1);
  assert.equal(parsedLists.lists[0].id, "seed-melb-laneways");

  const mcpPlan = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 102,
      method: "tools/call",
      params: {
        name: "plan_itinerary",
        arguments: { list: "seed-melb-laneways", days: 2 }
      }
    },
    snap
  );
  const parsedPlan = JSON.parse(mcpPlan.body.result.content[0].text);
  assert.equal(parsedPlan.meta.city, "melbourne");
  assert.ok(parsedPlan.days.length >= 1);

  const mcpListResource = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 103,
      method: "resources/read",
      params: { uri: "wheresgood://sydney/lists" }
    },
    snap
  );
  const parsedRes = JSON.parse(mcpListResource.body.result.contents[0].text);
  assert.equal(parsedRes.lists.length, 2);
});

test("booking metadata filters (bookable/inAppBookable) and check_booking_slots MCP + availability helper work", async () => {
  bookingAvailability.clearBookingAvailabilityCaches();

  const venues = [
    makeVenue({
      id: "xopp-darling-square",
      name: "XOPP by Golden Century",
      city: "sydney",
      booking_mode: "embedded",
      booking_provider: "SevenRooms",
      booking_embed_type: "sevenrooms",
      booking_embed_id: "xopp",
      booking_url: "https://www.sevenrooms.com/reservations/xopp",
      booking_embed_url: "https://www.sevenrooms.com/reservations/xopp"
    }),
    makeVenue({
      id: "external-only",
      name: "Pellegrino 2000",
      city: "sydney",
      booking_mode: "external",
      booking_provider: "Venue Website",
      booking_url: "https://www.pellegrino2000.com/book"
    }),
    makeVenue({
      id: "walkin-only",
      name: "Single O",
      city: "sydney",
      booking_mode: "walk_in",
      booking_url: undefined,
      booking_provider: undefined
    })
  ];

  // Compact fields & filters
  const inAppOnly = agentQuery.queryVenues(venues, { inAppBookable: true });
  assert.equal(inAppOnly.ok, true);
  assert.deepEqual(
    inAppOnly.data.venues.map((v) => v.id),
    ["xopp-darling-square"]
  );
  assert.equal(inAppOnly.data.venues[0].bookingMode, "embedded");
  assert.equal(inAppOnly.data.venues[0].inAppBookable, true);

  const bookableOnly = agentQuery.queryVenues(venues, { bookable: true });
  assert.equal(bookableOnly.ok, true);
  assert.deepEqual(
    bookableOnly.data.venues.map((v) => v.id).sort(),
    ["external-only", "xopp-darling-square"]
  );

  const meta = agentQuery.getAtlasMeta(venues, [], "Dec 2026", false);
  assert.equal(meta.counts.bookableCount, 2);
  assert.equal(meta.counts.inAppBookableCount, 1);

  // Mocked SevenRooms availability fetch for check_booking_slots MCP tool
  const mockFetch = async (url) => {
    const u = new URL(url);
    assert.equal(u.hostname, "www.sevenrooms.com");
    assert.equal(u.searchParams.get("num_days"), "1");
    return new Response(
      JSON.stringify({
        status: 200,
        data: {
          availability: {
            "2026-12-08": [
              {
                title: "Dinner",
                times: [
                  { time: "18:30", type: "book" },
                  { time: "19:15", type: "book" }
                ]
              }
            ]
          }
        }
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  };

  const snap = async () => ({
    venues,
    melbourneVenues: [],
    meetups: [],
    publicLists: [],
    lastSyncedLabel: "Dec 2026",
    liveOverlay: false
  });

  // tools/list includes check_booking_slots
  const listRes = await mcpServer.handleMcpPayload(
    { jsonrpc: "2.0", id: 200, method: "tools/list", params: {} },
    snap
  );
  assert.ok(
    listRes.body.result.tools.some((t) => t.name === "check_booking_slots")
  );

  // Single venue slots check
  const singleRes = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 201,
      method: "tools/call",
      params: {
        name: "check_booking_slots",
        arguments: {
          venueId: "xopp-darling-square",
          date: "2026-12-08",
          time: "19:00",
          guests: 4
        }
      }
    },
    snap,
    { fetchImpl: mockFetch, bypassBookingCache: true }
  );
  const singlePayload = JSON.parse(singleRes.body.result.content[0].text);
  assert.equal(singlePayload.booking.available, true);
  assert.equal(singlePayload.booking.slots.length, 2);
  assert.equal(singlePayload.booking.slots[0].time24, "18:30");

  // City tonight batch sweep
  const batchRes = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 202,
      method: "tools/call",
      params: {
        name: "check_booking_slots",
        arguments: { city: "sydney", date: "2026-12-08", time: "19:00", guests: 2 }
      }
    },
    snap,
    { fetchImpl: mockFetch, bypassBookingCache: true }
  );
  const batchPayload = JSON.parse(batchRes.body.result.content[0].text);
  assert.equal(batchPayload.meta.checkedCount, 1);
  assert.equal(batchPayload.meta.availableCount, 1);
  assert.equal(batchPayload.venues[0].id, "xopp-darling-square");

  // Unknown venue returns suggestions with isError=true
  const missingRes = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 203,
      method: "tools/call",
      params: {
        name: "check_booking_slots",
        arguments: { venueId: "xopp-missing-venue" }
      }
    },
    snap
  );
  assert.equal(missingRes.body.result.isError, true);

  // Snap half-hour times & MCP batch cap (Finding #6)
  assert.equal(bookingAvailability.snapTimeToHalfHour("19:07"), "19:00");
  assert.equal(bookingAvailability.snapTimeToHalfHour("19:44"), "19:30");
  assert.equal(bookingAvailability.snapTimeToHalfHour("bad"), "19:00");
  assert.equal(mcpServer.MAX_MCP_BOOKING_SLOT_CALLS_PER_BATCH, 2);

  let fetchCalls = 0;
  const countingFetch = async (url, init) => {
    fetchCalls += 1;
    return mockFetch(url, init);
  };
  const cappedBatchRes = await mcpServer.handleMcpPayload(
    [
      {
        jsonrpc: "2.0",
        id: 301,
        method: "tools/call",
        params: {
          name: "check_booking_slots",
          arguments: { city: "sydney", date: "2026-12-08", time: "18:00", guests: 2 }
        }
      },
      {
        jsonrpc: "2.0",
        id: 302,
        method: "tools/call",
        params: {
          name: "check_booking_slots",
          arguments: { city: "sydney", date: "2026-12-08", time: "19:00", guests: 2 }
        }
      },
      {
        jsonrpc: "2.0",
        id: 303,
        method: "tools/call",
        params: {
          name: "check_booking_slots",
          arguments: { city: "sydney", date: "2026-12-08", time: "20:00", guests: 2 }
        }
      }
    ],
    snap,
    { fetchImpl: countingFetch, bypassBookingCache: true }
  );
  assert.equal(Array.isArray(cappedBatchRes.body), true);
  assert.equal(cappedBatchRes.body.length, 3);
  assert.equal(cappedBatchRes.body[2].id, 303);
  assert.equal(cappedBatchRes.body[2].error.code, -32029);
  assert.equal(fetchCalls, 2);

  const availSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "lib", "booking-availability.ts"),
    "utf8"
  );
  assert.match(availSrc, /batchTimeoutMs\?: number/);
  assert.match(availSrc, /snapTimeToHalfHour\(normalizedTime\)/);
});

test("Melbourne parity works across agent-query, MCP tools, and /api/v1/* routes", async () => {
  const melbVenues = [
    makeVenue({
      id: "lune-fitzroy",
      name: "Lune Croissanterie",
      city: "melbourne",
      cuisine: "Bakery & Croissants",
      neighborhood: "Fitzroy",
      address: "119 Rose St, Fitzroy VIC 3065",
      lat: -37.79808,
      lng: 144.97932,
      walk_min: 18,
      dist_km: 1.5
    }),
    makeVenue({
      id: "cumulus-inc",
      name: "Cumulus Inc.",
      city: "melbourne",
      cuisine: "Modern Australian",
      neighborhood: "Flinders Lane",
      address: "45 Flinders Ln, Melbourne VIC 3000",
      lat: -37.8148,
      lng: 144.9733,
      walk_min: 5,
      dist_km: 0.4,
      dietary_tags: ["groups_6_plus"]
    })
  ];
  const sydVenues = [
    makeVenue({
      id: "bistecca",
      name: "Bistecca",
      city: "sydney",
      neighborhood: "Sydney CBD",
      lat: -33.86415,
      lng: 151.2078
    })
  ];

  // queryVenues defaults origin to Melbourne CBD and accepts Melbourne landmarks
  const qMelb = agentQuery.queryVenues(melbVenues, {
    city: "melbourne",
    near: "fitzroy",
    sort: "distance"
  });
  assert.equal(qMelb.ok, true);
  assert.equal(qMelb.data.meta.city, "melbourne");
  assert.equal(qMelb.data.meta.origin.label, "Fitzroy");
  assert.equal(qMelb.data.venues[0].id, "lune-fitzroy");
  assert.equal(qMelb.data.venues[0].city, "melbourne");
  assert.match(qMelb.data.venues[0].url, /\/melbourne\?venue=lune-fitzroy/);

  // Rejects Sydney coordinates when city=melbourne
  const badBounds = agentQuery.queryVenues(melbVenues, {
    city: "melbourne",
    lat: -33.8752,
    lng: 151.1997
  });
  assert.equal(badBounds.ok, false);
  assert.match(badBounds.error, /Greater Melbourne/);

  // pickVenues & getVenueDetail work seamlessly for Melbourne
  const picked = agentQuery.pickVenues(melbVenues, {
    city: "melbourne",
    near: "flinders-lane",
    groupSize: 6,
    count: 2
  });
  assert.equal(picked.ok, true);
  assert.equal(picked.data.meta.city, "melbourne");
  assert.equal(picked.data.picks[0].id, "cumulus-inc");

  const detail = agentQuery.getVenueDetail(
    [...sydVenues, ...melbVenues],
    "lune-fitzroy"
  );
  assert.equal(detail.found, true);
  assert.equal(detail.meta.city, "melbourne");
  assert.equal(detail.venue.originLabel, "Melbourne CBD");

  // getAtlasMeta supports city="melbourne"
  const melbMeta = agentQuery.getAtlasMeta(melbVenues, [], "Dec 7, 2026", false, new Date(), {
    publicListsCount: 4,
    city: "melbourne"
  });
  assert.equal(melbMeta.citySlug, "melbourne");
  assert.equal(melbMeta.city, "Melbourne, Australia");
  assert.ok(melbMeta.facets.landmarks.some((l) => l.key === "flinders-lane"));

  // Remote MCP tools honor city: "melbourne" without breaking 9-tool list
  const snap = async () => ({
    venues: sydVenues,
    melbourneVenues: melbVenues,
    meetups: [],
    publicLists: [],
    lastSyncedLabel: "Dec 7, 2026",
    liveOverlay: false
  });
  const mcpSearch = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 301,
      method: "tools/call",
      params: {
        name: "search_venues",
        arguments: { city: "melbourne", near: "fitzroy", sort: "distance" }
      }
    },
    snap
  );
  const parsedSearch = JSON.parse(mcpSearch.body.result.content[0].text);
  assert.equal(parsedSearch.meta.city, "melbourne");
  assert.equal(parsedSearch.venues[0].id, "lune-fitzroy");

  const mcpMeta = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 302,
      method: "tools/call",
      params: { name: "get_atlas_meta", arguments: { city: "melbourne" } }
    },
    snap
  );
  const parsedMeta = JSON.parse(mcpMeta.body.result.content[0].text);
  assert.equal(parsedMeta.citySlug, "melbourne");
  assert.equal(parsedMeta.counts.totalDiningVenues, 2);

  // /api/v1/meta & /api/v1/venues/[id] routes support city query param
  const venuesRoute = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "v1", "venues", "route.ts"),
    "utf8"
  );
  const metaRoute = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "v1", "meta", "route.ts"),
    "utf8"
  );
  assert.match(venuesRoute, /snapshot\.melbourneVenues/);
  assert.match(metaRoute, /snapshot\.melbourneVenues/);
});

test("agent-query: editorial source filters, editorial_refs search matching, editorialBadges & getVenueDetail refs", () => {
  const { venues } = makeFixtureBundle();
  const burgerSpot = makeVenue({
    id: "editorial-burger-test",
    name: "Burger Test Spot",
    cuisine: "Burgers & Casual",
    neighborhood: "CBD",
    sources: ["editorial", "broadsheet", "worlds_best_burgers", "awards"],
    editorial_refs: [
      {
        outlet: "World's 101 Best Burgers",
        slug: "worlds_best_burgers",
        kind: "ranking",
        badge: "#19 World's Best Burgers 2026",
        title: "Burger Test Spot — No. 19 globally",
        url: "https://www.worlds101best.com/burgers/our-list",
        quote: "Prime dry-aged double cheeseburger.",
        rank: 19,
        year: 2026
      },
      {
        outlet: "Broadsheet",
        slug: "broadsheet",
        kind: "review",
        badge: "Broadsheet Sydney",
        title: "Burger Test Spot Review",
        url: "https://www.broadsheet.com.au/sydney/cbd/restaurants/gidley"
      }
    ],
    urls: {
      google_maps_exact: "https://www.google.com/maps/search/?api=1&query=Burger+Test+Spot",
      directions_from_here: "https://www.google.com/maps/dir/?api=1&destination=-33.879,151.204",
      directions_from_icc: "https://www.google.com/maps/dir/?api=1&origin=-33.8752,151.1997&destination=-33.879,151.204",
      apple_maps: "https://maps.apple.com/?q=Burger+Test+Spot",
      tiktok_search: "https://www.tiktok.com/search?q=Burger+Test+Spot+Sydney",
      instagram_direct: "https://www.instagram.com/burgertestspot/",
      google_reviews: "https://www.google.com/maps",
      broadsheet_search: "https://www.broadsheet.com.au/sydney/cbd/restaurants/gidley",
      goodfood_search: "https://www.goodfood.com.au/search?text=Burger%20Test%20Spot",
      timeout_search: "https://www.timeout.com/sydney/search?q=Burger%20Test%20Spot",
      concrete_playground_search: "https://concreteplayground.com/sydney?s=Burger%20Test%20Spot",
      gourmet_traveller_search: "https://www.gourmettraveller.com.au/?s=Burger%20Test%20Spot",
      urban_list_search: "https://www.theurbanlist.com/sydney/search?q=Burger%20Test%20Spot",
      sitchu_search: "https://sitchu.com.au/?s=Burger%20Test%20Spot",
      worlds_best_burgers_url: "https://www.worlds101best.com/burgers/our-list",
      burgerdudes_url: "https://www.theworldsbestburgers.com/"
    }
  });
  const extended = [...venues, burgerSpot];

  const byBurgerSource = agentQuery.queryVenues(extended, { source: "worlds_best_burgers" });
  assert.equal(byBurgerSource.ok, true);
  assert.deepEqual(byBurgerSource.data.venues.map((v) => v.id), ["editorial-burger-test"]);
  assert.ok(byBurgerSource.data.venues[0].editorialBadges?.includes("#19 World's Best Burgers 2026"));

  const byBroadsheetSource = agentQuery.queryVenues(extended, { source: "broadsheet" });
  assert.equal(byBroadsheetSource.ok, true);
  assert.deepEqual(byBroadsheetSource.data.venues.map((v) => v.id), ["editorial-burger-test"]);

  const byRefQuote = agentQuery.queryVenues(extended, { q: "101 best prime dry-aged" });
  assert.equal(byRefQuote.ok, true);
  assert.ok(byRefQuote.data.venues.some((v) => v.id === "editorial-burger-test"));

  const detail = agentQuery.getVenueDetail(extended, "editorial-burger-test");
  assert.equal(detail.found, true);
  assert.equal(detail.venue.editorialRefs?.length, 2);
  assert.equal(
    detail.venue.editorialRefs?.[0]?.url,
    "https://www.worlds101best.com/burgers/our-list"
  );
  assert.equal(
    detail.venue.editorialGuideUrls?.broadsheet,
    "https://www.broadsheet.com.au/sydney/cbd/restaurants/gidley"
  );
  assert.equal(
    detail.venue.editorialGuideUrls?.concretePlayground,
    "https://concreteplayground.com/sydney?s=Burger%20Test%20Spot"
  );
  assert.equal(
    detail.venue.editorialGuideUrls?.gourmetTraveller,
    "https://www.gourmettraveller.com.au/?s=Burger%20Test%20Spot"
  );
  assert.equal(
    detail.venue.editorialGuideUrls?.urbanList,
    "https://www.theurbanlist.com/sydney/search?q=Burger%20Test%20Spot"
  );
  assert.equal(
    detail.venue.editorialGuideUrls?.sitchu,
    "https://sitchu.com.au/?s=Burger%20Test%20Spot"
  );
});

test("MCP query_knowledge_graph & /api/v1/graph route stay public and structured", async () => {
  const { venues } = makeFixtureBundle();
  const provider = async () => ({
    venues,
    melbourneVenues: [],
    meetups: [],
    publicLists: [
      {
        id: "public-ramen-trail",
        city: "sydney",
        title: "Public Ramen Run",
        description: "Haymarket staples",
        authorName: "Alice",
        authorHandle: "@alice",
        venueIds: ["gumshara-ramen", "bistecca"],
        isPublic: true,
        upvotes: 9
      }
    ],
    communityVisits: [
      {
        venueId: "gumshara-ramen",
        authorName: "Alice",
        authorHandle: "@alice",
        rating: 5,
        wouldReturn: "yes",
        triedAt: 1700001000000,
        isMine: false
      }
    ],
    lastSyncedLabel: "Dec 8, 2026",
    liveOverlay: false
  });

  // 1. tools/list advertises query_knowledge_graph
  const listRes = await mcpServer.handleMcpPayload(
    { jsonrpc: "2.0", id: 101, method: "tools/list", params: {} },
    provider
  );
  const tools = listRes.body.result.tools;
  assert.ok(tools.some((t) => t.name === "query_knowledge_graph"));

  // 2. tools/call query_knowledge_graph returns public nodes, edges, placeTypes & peopleSummaries
  const callRes = await mcpServer.handleMcpPayload(
    {
      jsonrpc: "2.0",
      id: 102,
      method: "tools/call",
      params: {
        name: "query_knowledge_graph",
        arguments: { city: "sydney", q: "gumshara", limit: 30 }
      }
    },
    provider
  );
  const payload = JSON.parse(callRes.body.result.content[0].text);
  assert.equal(payload.meta.city, "sydney");
  assert.ok(payload.placeTypes.length >= 1);
  assert.ok(payload.nodes.some((n) => n.id === "venue:gumshara-ramen"));
  assert.equal(payload.nodes.some((n) => n.id === "person:you"), false);
  assert.equal(payload.peopleSummaries.some((p) => p.nodeId === "person:alice"), true);

  // 3. /api/v1/graph source omits private viewer state and uses rate limit + Zod
  const graphRouteSrc = fs.readFileSync(
    path.join(fullstackDir, "src", "app", "api", "v1", "graph", "route.ts"),
    "utf8"
  );
  assert.equal(graphRouteSrc.includes("checkRateLimit"), true);
  assert.equal(graphRouteSrc.includes("buildDiningKnowledgeGraph"), true);
  assert.equal(graphRouteSrc.includes("triedMap"), false);
  assert.equal(graphRouteSrc.includes("savedIds"), false);
  assert.equal(typeof knowledgeGraph.buildDiningKnowledgeGraph, "function");
});

