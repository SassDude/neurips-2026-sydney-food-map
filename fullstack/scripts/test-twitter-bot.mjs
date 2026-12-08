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
    for (const ext of [".ts", ".tsx", ".mjs", ".js", ".json"]) {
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

export async function load(url, context, nextLoad) {
  if (url.endsWith(".json")) {
    const raw = fs.readFileSync(fileURLToPath(url), "utf8");
    return {
      format: "module",
      source: "export default JSON.parse(" + JSON.stringify(raw) + ");",
      shortCircuit: true
    };
  }
  return nextLoad(url, context);
}
`;

register(
  `data:text/javascript;base64,${Buffer.from(loaderSource, "utf8").toString("base64")}`,
  import.meta.url
);

const { loadAtlasData } = await import("../src/lib/venues-data.ts");
const { SEED_PUBLIC_LISTS } = await import("../src/lib/seed-lists.ts");
const { clearBookingAvailabilityCaches } = await import(
  "../src/lib/booking-availability.ts"
);
const { getVenueDetail } = await import("../src/lib/agent-query.ts");
const twitterParser = await import("../src/lib/twitter-parser.ts");
const twitterLocation = await import("../src/lib/twitter-location.ts");
const twitterBot = await import("../src/lib/twitter-bot.ts");
const xApi = await import("../src/lib/x-api.ts");

const sydneyAtlas = loadAtlasData("sydney");
const melbourneAtlas = loadAtlasData("melbourne");

// Tue Dec 8, 2026 7:00 PM AEDT (UTC+11 -> 08:00:00Z)
const DINNER_NOW = new Date("2026-12-08T08:00:00.000Z");
// Wed Dec 9, 2026 3:30 AM AEDT (UTC+11 -> Dec 8 16:30:00Z)
const LATE_NIGHT_NOW = new Date("2026-12-08T16:30:00.000Z");

let nextTweetSeq = 100000000000000001n;

function makeMention(overrides = {}) {
  const id = overrides.id ?? String(nextTweetSeq++);
  return {
    id,
    authorId: "200000000000000001",
    authorHandle: "@researcher",
    authorName: "NeurIPS Diner",
    text: "@wheresgoodfood",
    urls: [],
    ...overrides
  };
}

function buildSnapshot(overrides = {}) {
  return {
    venues: sydneyAtlas.venues,
    melbourneVenues: melbourneAtlas.venues,
    meetups: [
      {
        id: "meetup_bistecca_open",
        hostName: "@alice",
        venueId: "bistecca",
        venueName: "Bistecca",
        neighborhood: "CBD",
        title: "Open Steakhouse Table at Bistecca",
        description: "Casual Florentine steak dinner with room for 3 more.",
        startsAtIso: "2026-12-08T09:00:00.000Z",
        dateGroup: "Tue, Dec 8, 2026",
        timeLabel: "8:00 PM AEDT",
        seatsTotal: 6,
        goingCount: 3,
        interestedCount: 1,
        bookingMode: "standard",
        status: "active",
        createdAt: DINNER_NOW.getTime() - 60_000
      }
    ],
    publicLists: SEED_PUBLIC_LISTS,
    tableDrops: [
      {
        id: "drop_seed_1",
        displayName: "@bob",
        handle: "@bob",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Casual research chat",
        preferredCuisines: ["Japanese", "Malaysian & SE Asian"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "None",
        firstTableOptIn: true,
        vibeNote: "Post-poster noodle run",
        createdAt: DINNER_NOW.getTime() - 120_000
      }
    ],
    placeRequests: [
      {
        id: "req_seed_1",
        city: "sydney",
        name: "A.P Bakery",
        neighborhood: "Surry Hills",
        cuisine: "Bakery & Croissants",
        requestCount: 3,
        status: "pending",
        referenceUrls: ["https://wheresgood.food"],
        createdAt: DINNER_NOW.getTime() - 180_000
      }
    ],
    lastSyncedLabel: sydneyAtlas.lastSyncedLabel,
    liveOverlay: true,
    ...overrides
  };
}

async function runMention(mention, opts = {}) {
  const snapshot = opts.snapshot ?? buildSnapshot();
  const result = await twitterBot.processXMention(mention, {
    snapshot,
    now: opts.now ?? DINNER_NOW,
    dryRun: opts.dryRun ?? false,
    persistence: opts.persistence,
    botHandle: "wheresgoodfood",
    botUserId: "900000000000000999",
    fetchImpl: opts.fetchImpl,
    fetchGooglePlaceText: opts.fetchGooglePlaceText,
    bypassBookingCache: opts.bypassBookingCache ?? true
  });
  if (result.shouldReply) {
    assert.ok(result.replyText.length > 0, "replyText should be non-empty");
    const weight = xApi.measureWeightedTweetLength(result.replyText);
    assert.ok(
      weight <= 280,
      `Reply exceeded 280 weighted chars (${weight}):\n${result.replyText}`
    );
  }
  return result;
}

test("1. Location-based recommendations across text, geotag, bbox, author bio, unsupported & late-night", async () => {
  // Sydney suburb in text
  const surryRes = await runMention(
    makeMention({ text: "@wheresgoodfood ramen near Surry Hills" })
  );
  assert.equal(surryRes.intent, "recommend");
  assert.equal(surryRes.location.city, "sydney");
  assert.equal(surryRes.location.source, "text_landmark");
  assert.equal(surryRes.location.customOrigin, true);
  assert.match(surryRes.replyText, /Surry Hills/);
  assert.match(surryRes.replyText, /https:\/\/wheresgood\.food\/\?venue=/);

  // Melbourne suburb in text -> routes to /melbourne
  const fitzroyRes = await runMention(
    makeMention({ text: "@wheresgoodfood coffee in Fitzroy" })
  );
  assert.equal(fitzroyRes.intent, "recommend");
  assert.equal(fitzroyRes.location.city, "melbourne");
  assert.equal(fitzroyRes.location.source, "text_landmark");
  assert.match(fitzroyRes.replyText, /Fitzroy/);
  assert.match(
    fitzroyRes.replyText,
    /https:\/\/wheresgood\.food\/melbourne\?venue=/
  );

  // Tweet geo.coordinates (GeoJSON [lng, lat] order -> Haymarket Sydney)
  const geoCoordRes = await runMention(
    makeMention({
      text: "@wheresgoodfood dinner near me",
      geo: {
        coordinates: [151.2038, -33.8794],
        placeName: "Haymarket"
      }
    })
  );
  assert.equal(geoCoordRes.location.city, "sydney");
  assert.equal(geoCoordRes.location.source, "tweet_coords");
  assert.equal(geoCoordRes.location.customOrigin, true);
  assert.match(geoCoordRes.replyText, /Haymarket|Chinatown/);

  // Tweet geo.place bbox centroid (Fitzroy, Melbourne)
  const bboxRes = await runMention(
    makeMention({
      text: "@wheresgoodfood where should we eat around here?",
      geo: {
        bbox: [144.972, -37.804, 144.985, -37.793],
        placeName: "Fitzroy",
        placeFullName: "Fitzroy, Melbourne",
        countryCode: "AU"
      }
    })
  );
  assert.equal(bboxRes.location.city, "melbourne");
  assert.equal(bboxRes.location.source, "tweet_place");
  assert.match(
    bboxRes.replyText,
    /https:\/\/wheresgood\.food\/melbourne\?venue=/
  );

  // Author bio fallback: Melbourne bio routes to Melbourne; overseas visitor falls back to ICC Sydney
  const melbBioRes = await runMention(
    makeMention({
      text: "@wheresgoodfood good pasta?",
      authorLocation: "Melbourne, VIC"
    })
  );
  assert.equal(melbBioRes.location.city, "melbourne");
  assert.equal(melbBioRes.location.source, "author_location");

  const sfVisitorRes = await runMention(
    makeMention({
      text: "@wheresgoodfood where to eat near me",
      authorLocation: "San Francisco, CA"
    })
  );
  assert.equal(sfVisitorRes.location.supported, true);
  assert.equal(sfVisitorRes.location.city, "sydney");
  assert.equal(sfVisitorRes.location.source, "default_icc");
  assert.equal(sfVisitorRes.location.usedDefaultOrigin, true);
  assert.match(sfVisitorRes.replyText, /Defaulting to ICC Sydney/);

  // Out-of-coverage geotag (Tokyo coords) & out-of-coverage text
  const tokyoGeoRes = await runMention(
    makeMention({
      text: "@wheresgoodfood ramen",
      geo: {
        coordinates: [139.7016, 35.6595],
        placeFullName: "Shibuya-ku, Tokyo"
      }
    })
  );
  assert.equal(tokyoGeoRes.location.supported, false);
  assert.equal(tokyoGeoRes.location.source, "unsupported_coords");
  assert.match(tokyoGeoRes.replyText, /Sydney & Melbourne/);

  const tokyoTextRes = await runMention(
    makeMention({ text: "@wheresgoodfood best ramen in Tokyo" })
  );
  assert.equal(tokyoTextRes.location.supported, false);
  assert.equal(tokyoTextRes.location.expansionCitySlug, "tokyo");
  assert.match(tokyoTextRes.replyText, /Tokyo/);
  assert.match(tokyoTextRes.replyText, /tokyo expansion/);

  // Late-night closed-now fallback (3:30 AM AEDT)
  const lateCliRes = await runMention(
    makeMention({ text: "@wheresgoodfood open --near haymarket --cuisine ramen" }),
    { now: LATE_NIGHT_NOW }
  );
  assert.match(lateCliRes.replyText, /Closed right now/);

  const lateNlRes = await runMention(
    makeMention({ text: "@wheresgoodfood dinner near me right now" }),
    { now: LATE_NIGHT_NOW }
  );
  assert.match(lateNlRes.replyText, /Closed right now|Top picks|Picks near/i);
});

test("2. CLI-over-Twitter parsing & execution across read commands and curly quotes", async () => {
  clearBookingAvailabilityCaches();

  // Curly iOS quotes tokenizer check
  assert.deepEqual(
    twitterParser.tokenizeCliArgs(`group create “Post-poster ramen” --note ‘quick meal’`),
    ["group", "create", "Post-poster ramen", "--note", "quick meal"]
  );

  // open
  const openRes = await runMention(
    makeMention({
      text: "@wheresgoodfood open --near icc --cuisine ramen --max-walk 15"
    })
  );
  assert.equal(openRes.intent, "open");
  assert.match(openRes.replyText, /Open now near ICC Sydney/);

  // wheresgood search with quoted term + --deals
  const searchRes = await runMention(
    makeMention({
      text: `@wheresgoodfood wheresgood search “laksa” --area haymarket --deals`
    })
  );
  assert.equal(searchRes.intent, "search");
  assert.match(searchRes.replyText, /Top spots near Haymarket|No spots matched/);

  // pick
  const pickRes = await runMention(
    makeMention({ text: "@wheresgoodfood pick --mood dinner --group 6 --count 2" })
  );
  assert.equal(pickRes.intent, "pick");
  assert.match(pickRes.replyText, /Top picks near ICC Sydney \(group 6\)/);

  // venue (Sydney + Melbourne origin fix + fuzzy 404 suggestions)
  const bisteccaRes = await runMention(
    makeMention({ text: "@wheresgoodfood venue bistecca" })
  );
  assert.equal(bisteccaRes.intent, "venue");
  assert.match(bisteccaRes.replyText, /Bistecca/);
  assert.match(bisteccaRes.replyText, /Bench \d+\/100/);

  const melbDetail = getVenueDetail(
    melbourneAtlas.venues,
    "lune-fitzroy",
    DINNER_NOW
  );
  assert.equal(melbDetail.found, true);
  assert.equal(melbDetail.venue.originLabel, "Melbourne CBD");

  const luneRes = await runMention(
    makeMention({ text: "@wheresgoodfood venue lune-fitzroy" })
  );
  assert.equal(luneRes.intent, "venue");
  assert.match(luneRes.replyText, /melbourne\?venue=lune-fitzroy/);

  const missingVenueRes = await runMention(
    makeMention({ text: "@wheresgoodfood venue bisteca" })
  );
  assert.equal(missingVenueRes.intent, "venue");
  assert.match(missingVenueRes.replyText, /not found/i);
  assert.match(missingVenueRes.replyText, /Did you mean:.*Bistecca/);

  // slots single venue + tonight Melbourne sweep (mocked SevenRooms fetch)
  const mockSevenRoomsFetch = async (url) => {
    const parsedUrl = new URL(url);
    const slug = parsedUrl.searchParams.get("venue");
    return new Response(
      JSON.stringify({
        data: {
          availability: {
            "2026-12-08": [
              {
                title: "Dinner",
                times: [
                  { time: "18:30", type: "book" },
                  { time: "19:00", type: "book" },
                  { time: "19:45", type: "book" }
                ]
              }
            ]
          }
        }
      }),
      {
        status: slug ? 200 : 404,
        headers: { "Content-Type": "application/json" }
      }
    );
  };

  const slotsRes = await runMention(
    makeMention({
      text: "@wheresgoodfood slots xopp-darling-square --date 2026-12-08 --guests 4"
    }),
    { fetchImpl: mockSevenRoomsFetch }
  );
  assert.equal(slotsRes.intent, "slots");
  assert.match(slotsRes.replyText, /XOPP/);
  assert.match(slotsRes.replyText, /Open slots: 6:30 PM, 7:00 PM, 7:45 PM/);

  clearBookingAvailabilityCaches();
  const melbTonightRes = await runMention(
    makeMention({ text: "@wheresgoodfood slots --tonight --city melbourne" }),
    { fetchImpl: mockSevenRoomsFetch }
  );
  assert.equal(melbTonightRes.intent, "slots");
  assert.match(melbTonightRes.replyText, /Melbourne tables 2026-12-08/);

  // lists, list, itinerary
  const listsRes = await runMention(
    makeMention({ text: "@wheresgoodfood lists --city melbourne" })
  );
  assert.equal(listsRes.intent, "lists");
  assert.match(listsRes.replyText, /Melbourne CBD Laneway Icons/);

  const listDetailRes = await runMention(
    makeMention({ text: "@wheresgoodfood list seed-melb-laneways" })
  );
  assert.equal(listDetailRes.intent, "list");
  assert.match(listDetailRes.replyText, /Melbourne CBD Laneway Icons/);
  assert.match(listDetailRes.replyText, /list=seed-melb-laneways/);

  const itinRes = await runMention(
    makeMention({ text: "@wheresgoodfood itinerary --list seed-icc-walk --days 2" })
  );
  assert.equal(itinRes.intent, "itinerary");
  assert.match(itinRes.replyText, /D1:/);

  // meetups, drops, requests, meta, help, cli_error
  const meetupsRes = await runMention(
    makeMention({ text: "@wheresgoodfood meetups --date today --open-seats" })
  );
  assert.equal(meetupsRes.intent, "meetups");
  assert.match(meetupsRes.replyText, /Bistecca/);

  const dropsListRes = await runMention(
    makeMention({ text: "@wheresgoodfood drops" })
  );
  assert.equal(dropsListRes.intent, "drops");
  assert.match(dropsListRes.replyText, /Active Table Drops/);

  const reqsListRes = await runMention(
    makeMention({ text: "@wheresgoodfood requests" })
  );
  assert.equal(reqsListRes.intent, "requests");
  assert.match(reqsListRes.replyText, /A\.P Bakery/);

  const metaRes = await runMention(
    makeMention({ text: "@wheresgoodfood meta" })
  );
  assert.equal(metaRes.intent, "meta");
  assert.match(metaRes.replyText, /wheresgood\.food live/);

  const helpRes = await runMention(
    makeMention({ text: "@wheresgoodfood help" })
  );
  assert.equal(helpRes.intent, "help");
  assert.match(helpRes.replyText, /commands:/);

  const errRes = await runMention(
    makeMention({ text: "@wheresgoodfood open --bogus-flag foo" })
  );
  assert.equal(errRes.intent, "cli_error");
  assert.match(errRes.replyText, /CLI error: Unknown flag --bogus-flag/);
});

test("3. Group Tables / Meetups creation & join via CLI and natural language", async () => {
  const db = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => DINNER_NOW.getTime()
  });

  // CLI group create
  const cliCreate = await runMention(
    makeMention({
      authorId: "300000000000000001",
      authorHandle: "@ramenfan",
      text: `@wheresgoodfood group create “Post-poster ramen” --venue gumshara-ramen --time “2026-12-08 19:00” --seats 6 --mode eatclub`
    }),
    { persistence: db }
  );
  assert.equal(cliCreate.intent, "group_create");
  assert.equal(cliCreate.createdEntityType, "meetup");
  assert.equal(db.meetups.length, 1);
  assert.equal(db.meetups[0].venueId, "gumshara-ramen");
  assert.equal(db.meetups[0].bookingMode, "host_eatclub");
  assert.equal(db.meetups[0].seatsTotal, 6);
  assert.equal(db.meetups[0].title, "Post-poster ramen");
  assert.match(
    cliCreate.replyText,
    /https:\/\/wheresgood\.food\/\?tab=meetups&table=meetup_/
  );

  // NL group create — verify venueQuery="Bistecca" does NOT leak into area="Bistecca"
  const nlText =
    "@wheresgoodfood set up a group dinner at Bistecca tonight 7pm for 6";
  const parsedNl = twitterParser.parseTwitterMention(
    makeMention({ text: nlText })
  );
  assert.equal(parsedNl.type, "group_create");
  if (parsedNl.type === "group_create") {
    assert.equal(parsedNl.venueQuery, "Bistecca");
    assert.equal(parsedNl.area, undefined);
    assert.equal(parsedNl.seats, 6);
  }

  const nlCreate = await runMention(
    makeMention({
      authorId: "300000000000000002",
      authorHandle: "@steakfan",
      text: nlText
    }),
    { persistence: db }
  );
  assert.equal(nlCreate.intent, "group_create");
  assert.equal(db.meetups.length, 2);
  assert.equal(db.meetups[1].venueId, "bistecca");
  assert.equal(db.meetups[1].venueName, "Bistecca");
  assert.notEqual(db.meetups[1].neighborhood, "Bistecca");
  assert.equal(db.meetups[1].seatsTotal, 6);
  assert.match(nlCreate.replyText, /Group table live/);
  assert.match(nlCreate.replyText, /\?tab=meetups&table=/);

  // group join (CLI and NL)
  const joinRes = await runMention(
    makeMention({ text: "@wheresgoodfood join the group at Bistecca" })
  );
  assert.equal(joinRes.intent, "group_join");
  assert.match(joinRes.replyText, /Bistecca/);
  assert.match(joinRes.replyText, /\?tab=meetups&table=meetup_bistecca_open/);
});

test("4. Timeleft-style Table Drops setup & updates via CLI and natural language", async () => {
  const db = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => DINNER_NOW.getTime()
  });

  // CLI drop with normalized cuisines ("ramen,thai" -> ["Japanese", "Malaysian & SE Asian"]) and timeWindow matching "Tue 7pm"
  const cliDrop = await runMention(
    makeMention({
      authorId: "400000000000000001",
      authorHandle: "@dropper1",
      text: `@wheresgoodfood drop --area haymarket --cuisine ramen,thai --window “Tue 7pm” --group 4 --budget $$ --first-table`
    }),
    { persistence: db }
  );
  assert.equal(cliDrop.intent, "create_drop");
  assert.equal(cliDrop.createdEntityType, "table_drop");
  assert.equal(db.tableDrops.length, 1);
  assert.equal(db.tableDrops[0].area, "Haymarket / Chinatown / Ultimo");
  assert.deepEqual(db.tableDrops[0].preferredCuisines, [
    "Japanese",
    "Malaysian & SE Asian"
  ]);
  assert.equal(db.tableDrops[0].timeWindow, "Tue Dec 8 · 7:00 PM Dinner Drop");
  assert.equal(db.tableDrops[0].groupSize, 4);
  assert.equal(db.tableDrops[0].budgetTier, "$$");
  assert.equal(db.tableDrops[0].firstTableOptIn, true);
  assert.match(cliDrop.replyText, /Table Drop live/);
  assert.match(cliDrop.replyText, /https:\/\/wheresgood\.food\/\?tab=match/);

  // Same author + same window updates in place
  const cliDropUpdate = await runMention(
    makeMention({
      authorId: "400000000000000001",
      authorHandle: "@dropper1",
      text: `@wheresgoodfood drop --area haymarket --cuisine korean --window “Tue 7pm” --group 6 --budget $$`
    }),
    { persistence: db }
  );
  assert.equal(db.tableDrops.length, 1);
  assert.equal(db.tableDrops[0].groupSize, 6);
  assert.deepEqual(db.tableDrops[0].preferredCuisines, ["Korean"]);
  assert.match(cliDropUpdate.replyText, /Updated Table Drop/);

  // Natural-language Table Drop
  const nlDrop = await runMention(
    makeMention({
      authorId: "400000000000000002",
      authorHandle: "@dropper2",
      text: "@wheresgoodfood set up a table drop in Surry Hills tonight 7pm for 4, Japanese or Italian, $$"
    }),
    { persistence: db }
  );
  assert.equal(nlDrop.intent, "create_drop");
  assert.equal(db.tableDrops.length, 2);
  assert.equal(db.tableDrops[1].area, "Surry Hills / Darlinghurst");
  assert.deepEqual(db.tableDrops[1].preferredCuisines, [
    "Japanese",
    "French & Italian"
  ]);
  assert.equal(db.tableDrops[1].timeWindow, "Tue Dec 8 · 7:00 PM Dinner Drop");
  assert.equal(db.tableDrops[1].groupSize, 4);
  assert.equal(db.tableDrops[1].budgetTier, "$$");
  assert.match(nlDrop.replyText, /\?tab=match/);
});

test("5. Place addition requests: CLI, NL, reply-to-thread, already-in-atlas guard, and duplicate vote increment", async () => {
  const db = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => DINNER_NOW.getTime()
  });

  // CLI add new spot
  const cliAdd = await runMention(
    makeMention({
      authorId: "500000000000000001",
      authorHandle: "@spotter1",
      text: `@wheresgoodfood add “Kanso Matcha Bar” --area “Potts Point” --city sydney --cuisine coffee --price $$ --note “Best ceremonial whisked lattes”`
    }),
    { persistence: db }
  );
  assert.equal(cliAdd.intent, "add_place");
  assert.equal(cliAdd.createdEntityType, "place_request");
  assert.equal(db.placeRequests.length, 1);
  assert.equal(db.placeRequests[0].name, "Kanso Matcha Bar");
  assert.equal(db.placeRequests[0].neighborhood, "Potts Point");
  assert.equal(db.placeRequests[0].city, "sydney");
  assert.equal(db.placeRequests[0].status, "pending");
  assert.equal(db.placeRequests[0].requestCount, 1);
  assert.match(cliAdd.replyText, /Queued Kanso Matcha Bar/);
  assert.match(cliAdd.replyText, /\/api\/v1\/place-requests/);

  // Second user votes for same spot via NL -> increments requestCount to 2
  const nlDupAdd = await runMention(
    makeMention({
      authorId: "500000000000000002",
      authorHandle: "@spotter2",
      text: "@wheresgoodfood please add Kanso Matcha Bar in Potts Point for coffee"
    }),
    { persistence: db }
  );
  assert.equal(nlDupAdd.intent, "add_place");
  assert.equal(db.placeRequests.length, 1);
  assert.equal(db.placeRequests[0].requestCount, 2);
  assert.match(nlDupAdd.replyText, /Added your vote \(2x\) for Kanso Matcha Bar/);

  // Reply-to-thread "add this place"
  const threadReplyAdd = await runMention(
    makeMention({
      authorId: "500000000000000003",
      authorHandle: "@spotter3",
      text: "@wheresgoodfood add this place",
      parentTweet: {
        id: "888000000000000001",
        authorHandle: "@localfoodie",
        text: "Just tried Velvet Croissant Bakehouse in Fitzroy! Flaky layers.",
        urls: ["https://maps.google.com/?q=Velvet+Croissant+Bakehouse+Fitzroy"]
      }
    }),
    { persistence: db }
  );
  assert.equal(threadReplyAdd.intent, "add_place");
  assert.equal(db.placeRequests.length, 2);
  assert.equal(db.placeRequests[1].name, "Velvet Croissant Bakehouse");
  assert.equal(db.placeRequests[1].city, "melbourne");
  assert.deepEqual(db.placeRequests[1].referenceUrls, [
    "https://maps.google.com/?q=Velvet+Croissant+Bakehouse+Fitzroy"
  ]);

  // Already-in-atlas checks ("add Pina" and "add Bistecca" return existing cards without queuing requests)
  const existingPina = await runMention(
    makeMention({
      authorId: "500000000000000004",
      authorHandle: "@spotter4",
      text: "@wheresgoodfood add Pina --area \"Potts Point\""
    }),
    { persistence: db }
  );
  assert.equal(existingPina.intent, "add_place");
  assert.equal(db.placeRequests.length, 2);
  assert.match(existingPina.replyText, /already on wheresgood\.food/);
  assert.match(existingPina.replyText, /pina-potts-point/);

  const existingAdd = await runMention(
    makeMention({
      authorId: "500000000000000005",
      authorHandle: "@spotter5",
      text: "@wheresgoodfood add Bistecca"
    }),
    { persistence: db }
  );
  assert.equal(existingAdd.intent, "add_place");
  assert.equal(db.placeRequests.length, 2);
  assert.match(existingAdd.replyText, /already on wheresgood\.food/);
  assert.match(existingAdd.replyText, /bistecca/);
});

test("6. Security, OAuth 1.0a signing, webhook HMAC, idempotency, rate limits, sanitization & static invariants", async () => {
  // Host pinning
  assert.doesNotThrow(() =>
    xApi.assertAllowedXApiUrl("https://api.x.com/2/tweets")
  );
  assert.doesNotThrow(() =>
    xApi.assertAllowedXApiUrl("https://api.twitter.com/2/users/123/mentions")
  );
  for (const badUrl of [
    "http://api.x.com/2/tweets",
    "https://evil.example.com/2/tweets",
    "https://api.x.com:8443/2/tweets",
    "https://user:pass@api.x.com/2/tweets",
    "https://api.x.com/1.1/statuses/update.json"
  ]) {
    assert.throws(() => xApi.assertAllowedXApiUrl(badUrl));
  }

  // Deterministic OAuth 1.0a header generation + query params
  const authHeader = xApi.buildOAuth1AuthorizationHeader({
    method: "GET",
    url: "https://api.x.com/2/users/123/mentions?max_results=10&since_id=99",
    apiKey: "ck_test",
    apiSecret: "cs_test",
    accessToken: "at_test",
    accessTokenSecret: "ats_test",
    nonce: "fixednonce123",
    timestamp: "1765152000"
  });
  const authHeaderRepeat = xApi.buildOAuth1AuthorizationHeader({
    method: "GET",
    url: "https://api.x.com/2/users/123/mentions?since_id=99&max_results=10",
    apiKey: "ck_test",
    apiSecret: "cs_test",
    accessToken: "at_test",
    accessTokenSecret: "ats_test",
    nonce: "fixednonce123",
    timestamp: "1765152000"
  });
  assert.ok(authHeader.startsWith("OAuth "));
  assert.match(authHeader, /oauth_signature="[^"]+"/);
  assert.equal(authHeader, authHeaderRepeat);

  // Webhook CRC & HMAC-SHA256 verification
  const secret = "super_webhook_secret_key";
  assert.match(
    xApi.computeWebhookCrcResponse("crc_abc", secret),
    /^sha256=.+/
  );
  const sampleBody = JSON.stringify({ tweet_create_events: [] });
  const validSig = xApi.computeWebhookCrcResponse(sampleBody, secret);
  assert.equal(xApi.verifyWebhookSignature(sampleBody, validSig, secret), true);
  assert.equal(
    xApi.verifyWebhookSignature(`${sampleBody} `, validSig, secret),
    false
  );
  assert.equal(
    xApi.verifyWebhookSignature(sampleBody, "sha256=short", secret),
    false
  );
  assert.equal(xApi.verifyWebhookSignature(sampleBody, validSig, ""), false);

  // Webhook v1.1 [lat, lng] -> GeoJSON [lng, lat] + bounding_box centroid conversion
  const webhookMentions = xApi.parseAccountActivityWebhookPayload({
    tweet_create_events: [
      {
        id_str: "777000000000000001",
        full_text: "@wheresgoodfood dinner?",
        user: { id_str: "12345", screen_name: "alice_ml" },
        geo: { coordinates: [-37.7988, 144.9787] },
        place: {
          id: "p1",
          name: "Fitzroy",
          full_name: "Fitzroy, Melbourne",
          country_code: "AU",
          bounding_box: {
            coordinates: [
              [
                [144.972, -37.804],
                [144.985, -37.804],
                [144.985, -37.793],
                [144.972, -37.793]
              ]
            ]
          }
        }
      }
    ]
  });
  assert.equal(webhookMentions.length, 1);
  assert.deepEqual(webhookMentions[0].geo.coordinates, [144.9787, -37.7988]);
  assert.deepEqual(
    webhookMentions[0].geo.bbox,
    [144.972, -37.804, 144.985, -37.793]
  );

  // Self-mention & retweet ignore
  const selfHandleRes = await runMention(
    makeMention({ authorHandle: "@wheresgoodfood", text: "@wheresgoodfood hi" })
  );
  assert.equal(selfHandleRes.shouldReply, false);
  assert.equal(selfHandleRes.ignoredReason, "self_mention");

  const selfIdRes = await runMention(
    makeMention({ authorId: "900000000000000999", text: "@wheresgoodfood hi" })
  );
  assert.equal(selfIdRes.shouldReply, false);
  assert.equal(selfIdRes.ignoredReason, "self_mention");

  const rtRes = await runMention(
    makeMention({ isRetweet: true, text: "RT @someone @wheresgoodfood hi" })
  );
  assert.equal(rtRes.shouldReply, false);
  assert.equal(rtRes.ignoredReason, "retweet");

  // Duplicate tweetId idempotency + per-author 3/hr write rate limit
  const db = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => DINNER_NOW.getTime()
  });
  const fixedTweet = makeMention({
    id: "666000000000000001",
    authorId: "600000000000000099",
    authorHandle: "@rateuser",
    text: `@wheresgoodfood add “Place One” --area “Surry Hills”`
  });
  const firstRun = await runMention(fixedTweet, { persistence: db });
  assert.equal(firstRun.shouldReply, true);
  const dupRun = await runMention(fixedTweet, { persistence: db });
  assert.equal(dupRun.shouldReply, false);
  assert.equal(dupRun.ignoredReason, "duplicate");

  // 2nd and 3rd write succeed; 4th write in same hour is rate-limited
  for (const [idx, label] of [
    [2, "Place Two"],
    [3, "Place Three"]
  ]) {
    const okWrite = await runMention(
      makeMention({
        id: `66600000000000000${idx}`,
        authorId: "600000000000000099",
        authorHandle: "@rateuser",
        text: `@wheresgoodfood add “${label}” --area “Surry Hills”`
      }),
      { persistence: db }
    );
    assert.equal(okWrite.shouldReply, true);
  }
  const fourthWrite = await runMention(
    makeMention({
      id: "666000000000000004",
      authorId: "600000000000000099",
      authorHandle: "@rateuser",
      text: `@wheresgoodfood add “Place Four” --area “Surry Hills”`
    }),
    { persistence: db }
  );
  assert.equal(fourthWrite.shouldReply, false);
  assert.equal(fourthWrite.rateLimited, true);
  assert.equal(fourthWrite.ignoredReason, "rate_limited");

  // Mention-spam & unsafe URL sanitization + Convex bridge error redaction
  const spamRes = await runMention(
    makeMention({
      authorId: "600000000000000111",
      text: `@wheresgoodfood add “@victim1 @victim2 Tasty Spot” --area “CBD” --url https://wheresgood.food`,
      urls: ["javascript:alert(1)", "http://insecure.example.com"]
    }),
    {
      persistence: twitterBot.createInMemoryPersistenceAdapter({
        nowFn: () => DINNER_NOW.getTime()
      })
    }
  );
  assert.equal(spamRes.shouldReply, true);
  assert.ok(!spamRes.replyText.includes("@victim1"));
  assert.ok(!spamRes.replyText.includes("@victim2"));

  const failingAdapter = {
    async claimMention() {
      return { claimed: true, mentionRecordId: "m_err" };
    },
    async completeMention() {},
    async createMeetup() {
      throw new Error(
        "Convex X bot bridge failed calling https://secret-deployment.convex.site/internal/x-bot"
      );
    },
    async createTableDrop() {
      throw new Error("boom");
    },
    async createPlaceRequest() {
      throw new Error("boom");
    }
  };
  const sanitizedErr = await runMention(
    makeMention({ text: "@wheresgoodfood group create \"Test\" --venue bistecca" }),
    { persistence: failingAdapter }
  );
  assert.equal(sanitizedErr.shouldReply, true);
  assert.ok(!sanitizedErr.replyText.includes("convex.site"));
  assert.match(sanitizedErr.replyText, /temporary service hiccup/);

  // Static route & Convex bridge invariants
  const pollSrc = fs.readFileSync(
    path.join(fullstackDir, "src/app/api/x/mentions/poll/route.ts"),
    "utf8"
  );
  for (const needle of [
    "timingSafeEqual",
    "X_BOT_CRON_SECRET",
    "status: 401",
    "status: 503",
    "readRequestTextBounded",
    'export const runtime = "nodejs"',
    'export const dynamic = "force-dynamic"'
  ]) {
    assert.ok(pollSrc.includes(needle), `poll route missing ${needle}`);
  }

  const webhookSrc = fs.readFileSync(
    path.join(fullstackDir, "src/app/api/x/webhook/route.ts"),
    "utf8"
  );
  for (const needle of [
    "verifyWebhookSignature",
    "computeWebhookCrcResponse",
    "readRequestTextBounded",
    "status: 401",
    "status: 503"
  ]) {
    assert.ok(webhookSrc.includes(needle), `webhook route missing ${needle}`);
  }

  const simSrc = fs.readFileSync(
    path.join(fullstackDir, "src/app/api/x/simulate/route.ts"),
    "utf8"
  );
  for (const needle of [
    "checkRateLimitDistributed",
    "getClientIp",
    "status: 429",
    "status: 415",
    "status: 413",
    "dryRun: true"
  ]) {
    assert.ok(simSrc.includes(needle), `simulate route missing ${needle}`);
  }

  const httpSrc = fs.readFileSync(
    path.join(fullstackDir, "convex/http.ts"),
    "utf8"
  );
  for (const needle of [
    "X_BOT_INTERNAL_SECRET",
    "constantTimeStringEqual",
    "401",
    "503",
    "413"
  ]) {
    assert.ok(httpSrc.includes(needle), `convex/http.ts missing ${needle}`);
  }

  for (const v1Route of [
    "src/app/api/v1/table-drops/route.ts",
    "src/app/api/v1/place-requests/route.ts"
  ]) {
    const src = fs.readFileSync(path.join(fullstackDir, v1Route), "utf8");
    for (const needle of [
      'export const runtime = "nodejs"',
      'export const dynamic = "force-dynamic"',
      "checkRateLimit(",
      "getClientIp(",
      "status: 429"
    ]) {
      assert.ok(src.includes(needle), `${v1Route} missing ${needle}`);
    }
  }
});

test("X bot: app feedback / change request parsing, PR creation, sanitization & queued fallback", async () => {
  // 1. Natural language app change / feature / bug / wrong_info parsing vs restaurant add_place
  const nlFeature = twitterParser.parseTwitterMention(
    makeMention({
      text: "@wheresgoodfood can you add a vegan filter button to the app"
    })
  );
  assert.equal(nlFeature.type, "app_feedback");
  assert.equal(nlFeature.isWriteAction, true);
  assert.equal(nlFeature.commandMode, "nl");
  assert.equal(nlFeature.category, "feature");

  const nlBug = twitterParser.parseTwitterMention(
    makeMention({
      text: "@wheresgoodfood bug: map pins won't open on safari"
    })
  );
  assert.equal(nlBug.type, "app_feedback");
  assert.equal(nlBug.category, "bug");

  const nlDark = twitterParser.parseTwitterMention(
    makeMention({
      text: "@wheresgoodfood would love dark mode on the site"
    })
  );
  assert.equal(nlDark.type, "app_feedback");
  assert.equal(nlDark.category, "feature");

  const nlWrongInfo = twitterParser.parseTwitterMention(
    makeMention({
      text: "@wheresgoodfood wrong hours for Bistecca, they close later on Friday"
    })
  );
  assert.equal(nlWrongInfo.type, "app_feedback");
  assert.equal(nlWrongInfo.category, "wrong_info");

  const nlExport = twitterParser.parseTwitterMention(
    makeMention({
      text: "@wheresgoodfood can we export saved spots to Apple Maps?"
    })
  );
  assert.equal(nlExport.type, "app_feedback");
  assert.equal(nlExport.category, "feature");

  // 2. CLI feedback / bug / feature commands
  const cliFeature = twitterParser.parseTwitterMention(
    makeMention({
      text: '@wheresgoodfood feature "Export saved spots to Apple Maps"'
    })
  );
  assert.equal(cliFeature.type, "app_feedback");
  assert.equal(cliFeature.commandMode, "cli");
  assert.equal(cliFeature.category, "feature");

  const cliBug = twitterParser.parseTwitterMention(
    makeMention({
      text: '@wheresgoodfood bug "Scroll stuck in modal"'
    })
  );
  assert.equal(cliBug.type, "app_feedback");
  assert.equal(cliBug.commandMode, "cli");
  assert.equal(cliBug.category, "bug");

  const cliUx = twitterParser.parseTwitterMention(
    makeMention({
      text: '@wheresgoodfood feedback --category ux "Make filters sticky" --city melbourne'
    })
  );
  assert.equal(cliUx.type, "app_feedback");
  assert.equal(cliUx.commandMode, "cli");
  assert.equal(cliUx.category, "ux");
  assert.equal(cliUx.city, "melbourne");

  // 3. Non-regression: place additions & food queries MUST NOT misroute into app_feedback,
  // while "add <UI feature> to the map" DOES route cleanly to app_feedback
  const nlFilterToMap = twitterParser.parseTwitterMention(
    makeMention({ text: "@wheresgoodfood can you add a vegan filter to the map" })
  );
  assert.equal(nlFilterToMap.type, "app_feedback");
  assert.equal(nlFilterToMap.category, "feature");

  const addPlaceFilterCoffee = twitterParser.parseTwitterMention(
    makeMention({ text: "@wheresgoodfood add Filter Coffee to the map" })
  );
  assert.equal(addPlaceFilterCoffee.type, "add_place");

  const addPlace1 = twitterParser.parseTwitterMention(
    makeMention({ text: "@wheresgoodfood add Pina in Potts Point" })
  );
  assert.equal(addPlace1.type, "add_place");

  const addPlace2 = twitterParser.parseTwitterMention(
    makeMention({ text: "@wheresgoodfood add Bella Brutta to the map" })
  );
  assert.equal(addPlace2.type, "add_place");

  const rec1 = twitterParser.parseTwitterMention(
    makeMention({ text: "@wheresgoodfood ramen near ICC" })
  );
  assert.equal(rec1.type, "recommend");

  const rec2 = twitterParser.parseTwitterMention(
    makeMention({ text: "@wheresgoodfood can we have late-night ramen spots?" })
  );
  assert.equal(rec2.type, "recommend");

  // 4. End-to-end live processing with createFeedbackPr callback + sanitization
  const adapter = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => DINNER_NOW.getTime()
  });
  let prCalls = 0;
  let webhookCalls = 0;
  let capturedArtifact = null;

  const maliciousMention = makeMention({
    authorId: "300000000000000001",
    authorHandle: "@tester_x",
    text: '@wheresgoodfood can you change the filter drawer button to show <script>alert(1)</script> contact me dev@example.com ghp_1234567890abcdefghij @victim closes #42'
  });

  const liveRes = await twitterBot.processXMention(maliciousMention, {
    snapshot: {
      venues: sydneyAtlas.venues,
      melbourneVenues: melbourneAtlas.venues,
      publicLists: SEED_PUBLIC_LISTS,
      meetups: [],
      tableDrops: [],
      placeRequests: []
    },
    persistence: adapter,
    now: DINNER_NOW,
    dryRun: false,
    async createFeedbackPr(input) {
      prCalls += 1;
      capturedArtifact = input;
      return {
        prNumber: 77,
        prUrl: "https://github.com/SassDude/neurips-2026-sydney-food-map/pull/77",
        branchName: `feedback/${input.feedbackKey}`
      };
    },
    async notifyFeedbackWebhook(payload) {
      webhookCalls += 1;
      assert.equal(payload.mode, "pr_opened");
      assert.equal(payload.prNumber, 77);
      return true;
    }
  });

  assert.equal(liveRes.intent, "app_feedback");
  assert.equal(liveRes.shouldReply, true);
  assert.equal(liveRes.createdEntityType, "app_feedback");
  assert.match(liveRes.createdEntityId, /^fb-20261208-[0-9a-f]{8}$/);
  assert.equal(prCalls, 1);
  assert.equal(webhookCalls, 1);
  assert.ok(liveRes.replyText.includes("/pull/77"));
  assert.ok(
    xApi.measureWeightedTweetLength(liveRes.replyText) <= 280,
    "Reply exceeded 280 weighted chars"
  );

  // Verify sanitization stripped HTML, email, ghp_ token, bare @mention, and auto-close keyword
  assert.ok(capturedArtifact);
  assert.equal(capturedArtifact.title.includes("<script>"), false);
  assert.equal(capturedArtifact.details.includes("<script>"), false);
  assert.equal(capturedArtifact.details.includes("dev@example.com"), false);
  assert.equal(capturedArtifact.details.includes("ghp_1234567890"), false);
  assert.ok(capturedArtifact.details.includes("`#42`"));
  assert.equal(adapter.appFeedback.length, 1);
  assert.equal(adapter.appFeedback[0].status, "pr_opened");
  assert.equal(adapter.appFeedback[0].prNumber, 77);

  // 5. Idempotency: duplicate tweetId ignored
  const dupRes = await twitterBot.processXMention(maliciousMention, {
    snapshot: {
      venues: sydneyAtlas.venues,
      melbourneVenues: melbourneAtlas.venues,
      publicLists: SEED_PUBLIC_LISTS,
      meetups: [],
      tableDrops: [],
      placeRequests: []
    },
    persistence: adapter,
    now: DINNER_NOW,
    dryRun: false
  });
  assert.equal(dupRes.shouldReply, false);
  assert.equal(dupRes.ignoredReason, "duplicate");

  // 6. Queued fallback when createFeedbackPr is absent or throws (no error leaked)
  const fallbackRes = await twitterBot.processXMention(
    makeMention({
      authorId: "300000000000000002",
      authorHandle: "@melb_user",
      text: "@wheresgoodfood please fix the dark mode toggle on Melbourne mobile view"
    }),
    {
      snapshot: {
        venues: sydneyAtlas.venues,
        melbourneVenues: melbourneAtlas.venues,
        publicLists: SEED_PUBLIC_LISTS,
        meetups: [],
        tableDrops: [],
        placeRequests: []
      },
      persistence: adapter,
      now: DINNER_NOW,
      dryRun: false,
      async createFeedbackPr() {
        throw new Error("GitHub API 500 internal details");
      }
    }
  );
  assert.equal(fallbackRes.shouldReply, true);
  assert.equal(fallbackRes.createdEntityType, "app_feedback");
  assert.match(fallbackRes.replyText, /\[ref fb-20261208-[0-9a-f]{8}\]/);
  assert.equal(fallbackRes.replyText.includes("GitHub API"), false);
  assert.equal(adapter.appFeedback[1].status, "queued");
  assert.equal(adapter.appFeedback[1].city, "melbourne");

  // 7. Per-author 3/hour write rate-limit applies to app_feedback
  const rlAuthor = "300000000000000003";
  for (let i = 0; i < 3; i += 1) {
    const r = await twitterBot.processXMention(
      makeMention({
        authorId: rlAuthor,
        text: `@wheresgoodfood feature "Rate limit test idea ${i} with enough chars"`
      }),
      {
        snapshot: {
          venues: sydneyAtlas.venues,
          melbourneVenues: melbourneAtlas.venues,
          publicLists: SEED_PUBLIC_LISTS,
          meetups: [],
          tableDrops: [],
          placeRequests: []
        },
        persistence: adapter,
        now: DINNER_NOW,
        dryRun: false
      }
    );
    assert.equal(r.shouldReply, true);
  }
  const fourth = await twitterBot.processXMention(
    makeMention({
      authorId: rlAuthor,
      text: '@wheresgoodfood feature "Fourth write should be throttled cleanly"'
    }),
    {
      snapshot: {
        venues: sydneyAtlas.venues,
        melbourneVenues: melbourneAtlas.venues,
        publicLists: SEED_PUBLIC_LISTS,
        meetups: [],
        tableDrops: [],
        placeRequests: []
      },
      persistence: adapter,
      now: DINNER_NOW,
      dryRun: false
    }
  );
  assert.equal(fourth.shouldReply, false);
  assert.equal(fourth.rateLimited, true);
});

test("X bot enforces 5/day per-user cap and 500/day 100-user global budget", async () => {
  assert.equal(twitterBot.X_BOT_AUTHOR_MENTIONS_PER_DAY, 5);
  assert.equal(twitterBot.X_BOT_GLOBAL_MENTIONS_PER_DAY, 500);

  let currentTimeMs = DINNER_NOW.getTime();
  const quotaDb = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => currentTimeMs
  });

  // 1. One user makes 5 requests spaced >1h apart across a day (mix of read + write) -> all 5 succeed
  const heavyUser = "700000000000000001";
  for (let i = 0; i < 5; i += 1) {
    currentTimeMs = DINNER_NOW.getTime() + i * 2 * 3_600_000;
    const res = await runMention(
      makeMention({
        id: `8800000000000000${i}`,
        authorId: heavyUser,
        authorHandle: "@dailycapuser",
        text: `@wheresgoodfood ramen near ICC Sydney #${i}`
      }),
      { persistence: quotaDb }
    );
    assert.equal(res.shouldReply, true, `Request ${i + 1}/5 should succeed`);
  }

  // 6th request in the same 24h window is blocked with rate_limited
  currentTimeMs += 60_000;
  const sixth = await runMention(
    makeMention({
      id: "880000000000000099",
      authorId: heavyUser,
      authorHandle: "@dailycapuser",
      text: "@wheresgoodfood one more spot please"
    }),
    { persistence: quotaDb }
  );
  assert.equal(sixth.shouldReply, false);
  assert.equal(sixth.rateLimited, true);
  assert.equal(sixth.ignoredReason, "rate_limited");

  // 2. Different users still have their own 5/day allowance until the 500/day global budget hits
  const freshAuthor = "700000000000000002";
  const otherUserRes = await runMention(
    makeMention({
      id: "880000000000000100",
      authorId: freshAuthor,
      authorHandle: "@otherdiner",
      text: "@wheresgoodfood best espresso in Surry Hills"
    }),
    { persistence: quotaDb }
  );
  assert.equal(otherUserRes.shouldReply, true);

  // Fill up to 500 accepted requests in 24h across distinct users, verify 501st is capped globally
  const resetDb = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => DINNER_NOW.getTime()
  });
  for (let i = 0; i < 500; i += 1) {
    const claim = await resetDb.claimMention({
      tweetId: `9900000000000${String(i).padStart(4, "0")}`,
      authorId: `8000000000000${String(i).padStart(4, "0")}`,
      authorHandle: `@user${i}`,
      text: "@wheresgoodfood ramen",
      intent: "recommend",
      isWriteAction: false
    });
    assert.equal(claim.claimed, true);
  }
  const overGlobalCap = await resetDb.claimMention({
    tweetId: "99000000000009999",
    authorId: "80000000000009999",
    authorHandle: "@user501",
    text: "@wheresgoodfood ramen",
    intent: "recommend",
    isWriteAction: false
  });
  assert.equal(overGlobalCap.claimed, false);
  assert.equal(overGlobalCap.reason, "rate_limited");

  // 3. Static parity on Convex xBot.ts constants & global daily budget guard
  const xBotTs = fs.readFileSync(
    path.join(fullstackDir, "convex", "xBot.ts"),
    "utf8"
  );
  assert.equal(xBotTs.includes("AUTHOR_MENTIONS_PER_DAY = 5"), true);
  assert.equal(xBotTs.includes("AUTHOR_WRITES_PER_DAY = 5"), true);
  assert.equal(xBotTs.includes("GLOBAL_MENTIONS_PER_DAY = 500"), true);
  assert.equal(xBotTs.includes("GLOBAL_WRITES_PER_DAY = 200"), true);
});

test("OAuth 2.0 PKCE helpers, credential predicates, and 401 XApiHttpError propagation", async () => {
  // 1. Canonical RFC 7636 Appendix B S256 vector
  assert.equal(
    xApi.computePkceCodeChallenge(
      "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
    ),
    "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
  );

  // 2. OAuth 2.0 authorize URL format and scope encoding
  const authUrl = xApi.buildXOAuth2AuthorizeUrl({
    clientId: "client_123",
    redirectUri: "https://wheresgood.food/api/x/oauth/callback",
    state: "deadbeef".repeat(4),
    codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
  });
  const parsedAuth = new URL(authUrl);
  assert.equal(parsedAuth.origin, "https://x.com");
  assert.equal(parsedAuth.pathname, "/i/oauth2/authorize");
  assert.equal(parsedAuth.searchParams.get("response_type"), "code");
  assert.equal(parsedAuth.searchParams.get("code_challenge_method"), "S256");
  const scopes = (parsedAuth.searchParams.get("scope") || "").split(" ");
  assert.equal(scopes.includes("offline.access"), true);
  assert.equal(scopes.includes("tweet.write"), true);

  assert.throws(() =>
    xApi.buildXOAuth2AuthorizeUrl({
      clientId: "client_123",
      redirectUri: "http://wheresgood.food/api/x/oauth/callback",
      state: "deadbeef".repeat(4),
      codeChallenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
    })
  );

  // 3. Consumer-only partial config does NOT count as OAuth 1.0a credentials
  assert.equal(
    xApi.hasXOAuth1Credentials({
      botHandle: "wheresgoodfood",
      apiKey: "ck",
      apiSecret: "cs",
      apiBase: "https://api.x.com/2"
    }),
    false
  );
  assert.equal(
    xApi.hasXOAuth1Credentials({
      botHandle: "wheresgoodfood",
      apiKey: "ck",
      apiSecret: "cs",
      accessToken: "at",
      accessTokenSecret: "ats",
      apiBase: "https://api.x.com/2"
    }),
    true
  );

  // 4. 401 HTTP responses surface XApiHttpError with status === 401 for OAuth refresh retry
  const mock401Fetch = async () =>
    new Response(JSON.stringify({ title: "Unauthorized", status: 401 }), {
      status: 401,
      headers: { "Content-Type": "application/json" }
    });
  const cfg = {
    botHandle: "wheresgoodfood",
    userAccessToken: "expired-token",
    apiBase: "https://api.x.com/2"
  };

  await assert.rejects(
    () =>
      xApi.fetchMentions(
        cfg,
        { userId: "123456789" },
        mock401Fetch
      ),
    (err) => err instanceof xApi.XApiHttpError && err.status === 401
  );

  await assert.rejects(
    () =>
      xApi.postReplyTweet(
        cfg,
        { inReplyToTweetId: "1234567890", text: "Hello Sydney!" },
        mock401Fetch
      ),
    (err) => err instanceof xApi.XApiHttpError && err.status === 401
  );
});

test("Passive promotional mentions are ignored without consuming quota, and dual-city asks return Sydney + Melbourne picks", async () => {
  const quotaDb = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => DINNER_NOW.getTime()
  });

  // 1. Exact Dec 6 announcement post
  const promoText = [
    "Live here (Sydney + Melbourne): https://t.co/M5sf1M7Amj",
    "",
    "Follow @wheresgoodfood for drops all week or tag it on any rec thread to add a spot.",
    "",
    "For Claude Code / Codex / Cursor:",
    "npx skills add SassDude/neurips-2026-sydney-food-map --skill wheresgood-food"
  ].join("\n");

  const promoRes = await runMention(
    makeMention({
      id: "2129715666529972662",
      authorId: "555555555555555555",
      authorHandle: "@P0stmanPat_",
      text: promoText
    }),
    { persistence: quotaDb }
  );
  assert.equal(promoRes.intent, "ignore");
  assert.equal(promoRes.shouldReply, false);
  assert.equal(promoRes.ignoredReason, "passive_mention");
  assert.equal(quotaDb.mentions.size, 0, "Passive mention must not consume user quota");

  // 2. Other passive shoutouts
  for (const shoutout of [
    "Check out @wheresgoodfood for Sydney spots",
    "Shoutout to @wheresgoodfood — best food map"
  ]) {
    const res = await runMention(
      makeMention({
        authorId: "555555555555555555",
        authorHandle: "@P0stmanPat_",
        text: shoutout
      }),
      { persistence: quotaDb }
    );
    assert.equal(res.shouldReply, false, `Should ignore: ${shoutout}`);
    assert.equal(res.ignoredReason, "passive_mention");
  }
  assert.equal(quotaDb.mentions.size, 0);

  // 3. Direct mentions still trigger replies normally
  const direct1 = await runMention(
    makeMention({ text: "@wheresgoodfood ramen near ICC" })
  );
  assert.equal(direct1.shouldReply, true);
  assert.equal(direct1.intent, "recommend");

  const direct2 = await runMention(
    makeMention({ text: "Hey @wheresgoodfood best coffee in Surry Hills?" })
  );
  assert.equal(direct2.shouldReply, true);
  assert.equal(direct2.intent, "recommend");

  // 4. Dual-city asks return both Sydney and Melbourne picks <= 280 weighted chars
  const dualGeneric = await runMention(
    makeMention({ text: "@wheresgoodfood best spots in Sydney and Melbourne" })
  );
  assert.equal(dualGeneric.shouldReply, true);
  assert.equal(dualGeneric.intent, "recommend");
  assert.deepEqual(dualGeneric.location.cities, ["sydney", "melbourne"]);
  assert.match(dualGeneric.replyText, /\bSYD:/);
  assert.match(dualGeneric.replyText, /\bMEL:/);
  assert.match(dualGeneric.replyText, /https:\/\/wheresgood\.food\/\?venue=/);
  assert.match(
    dualGeneric.replyText,
    /https:\/\/wheresgood\.food\/melbourne\?venue=/
  );

  const dualSuburbs = await runMention(
    makeMention({ text: "@wheresgoodfood ramen in Surry Hills and Fitzroy" })
  );
  assert.equal(dualSuburbs.shouldReply, true);
  assert.equal(dualSuburbs.intent, "recommend");
  assert.deepEqual(dualSuburbs.location.cities, ["sydney", "melbourne"]);
  assert.match(dualSuburbs.replyText, /\bSYD:/);
  assert.match(dualSuburbs.replyText, /\bMEL:/);
});

test("Quote-tweet announcements with quoted command examples are ignored and bot quotes do not leak into add_place", async () => {
  const quotaDb = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => DINNER_NOW.getTime()
  });

  const qtAnnouncement = [
    "You can now just tag @wheresgoodfood on X for live Sydney + Melbourne food picks.",
    "",
    'Drop a suburb, craving, or "open now" and it replies with walk times, ratings, and links, or reply "add this place" on any rec thread to queue a new spot.',
    "",
    "Try it below 👇"
  ].join("\n");

  const botQuoteObj = {
    id: "2130168291670818912",
    authorId: "900000000000000999",
    authorHandle: "@wheresgoodfood",
    text: "Picks near Sydney CBD:\n1. The Gidley (CBD, 1m, S 84 · 4.6★, Open) https://wheresgood.food/?venue=the-gidley\n2. Bistecca (CBD, 7m, S 84 · 4.7★, Open) https://wheresgood.food/?venue=bistecca",
    urls: ["https://wheresgood.food/?venue=the-gidley"]
  };

  // 1. Exact Dec 8 screenshot Quote Tweet quoting @wheresgoodfood
  const qtBotRes = await runMention(
    makeMention({
      id: "2130175000000000001",
      authorId: "555555555555555555",
      authorHandle: "@P0stmanPat_",
      text: qtAnnouncement,
      quotedTweet: botQuoteObj
    }),
    { persistence: quotaDb }
  );
  assert.equal(qtBotRes.intent, "ignore");
  assert.equal(qtBotRes.shouldReply, false);
  assert.equal(qtBotRes.ignoredReason, "passive_mention");
  assert.equal(quotaDb.mentions.size, 0);

  // 2. Same announcement quoting a non-bot user tweet is still ignored
  const qtNonBotRes = await runMention(
    makeMention({
      id: "2130175000000000002",
      authorId: "555555555555555555",
      authorHandle: "@P0stmanPat_",
      text: qtAnnouncement,
      quotedTweet: {
        id: "2130175000000000009",
        authorId: "666666666666666666",
        authorHandle: "@otheruser",
        text: "Where should we eat tonight in Sydney?",
        urls: []
      }
    }),
    { persistence: quotaDb }
  );
  assert.equal(qtNonBotRes.intent, "ignore");
  assert.equal(qtNonBotRes.shouldReply, false);
  assert.equal(qtNonBotRes.ignoredReason, "passive_mention");
  assert.equal(quotaDb.mentions.size, 0);

  // 3. Quoting @wheresgoodfood with "add this place" does NOT extract venues from the bot's own quote
  const quoteBotAddRes = await runMention(
    makeMention({
      id: "2130175000000000003",
      authorHandle: "@tester",
      text: "@wheresgoodfood add this place",
      quotedTweet: botQuoteObj
    }),
    { persistence: quotaDb }
  );
  assert.equal(quoteBotAddRes.shouldReply, true);
  assert.equal(
    quoteBotAddRes.replyText.includes("The Gidley is already"),
    false,
    "Should never pull The Gidley from @wheresgoodfood's own quoted reply"
  );

  // 4. Genuine direct follow-up quoting @wheresgoodfood still gets recommendations
  const followUpRes = await runMention(
    makeMention({
      id: "2130175000000000004",
      authorHandle: "@tester",
      text: "@wheresgoodfood what about Surry Hills instead?",
      quotedTweet: botQuoteObj
    })
  );
  assert.equal(followUpRes.intent, "recommend");
  assert.equal(followUpRes.shouldReply, true);
  assert.match(followUpRes.replyText, /Surry Hills/);

  // 5. Real non-bot thread reply "add this place" still extracts and queues cleanly
  const realNonBotAdd = await runMention(
    makeMention({
      id: "2130175000000000005",
      authorId: "500000000000000003",
      authorHandle: "@spotter3",
      text: "@wheresgoodfood add this place",
      parentTweet: {
        id: "888000000000000001",
        authorHandle: "@localfoodie",
        text: "Just tried Velvet Croissant Bakehouse in Fitzroy! Flaky layers.",
        urls: ["https://maps.google.com/?q=Velvet+Croissant+Bakehouse+Fitzroy"]
      }
    }),
    { persistence: quotaDb }
  );
  assert.equal(realNonBotAdd.intent, "add_place");
  assert.equal(realNonBotAdd.shouldReply, true);
  assert.match(realNonBotAdd.replyText, /Queued Velvet Croissant Bakehouse/);
});

test("Inherited thread replies to third-party tweets are ignored while explicit re-tags, intentional tags, and direct bot replies still work", async () => {
  const quotaDb = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => DINNER_NOW.getTime()
  });

  const hiltonParentTweet = {
    id: "2130167938057748753",
    authorId: "1411197283132051456",
    authorHandle: "@P0stmanPat_",
    text: "Yo @wheresgoodfood give me some food recommendations for tonight in Sydney CBD currently at the Hilton",
    urls: []
  };

  // 1. Exact @jarrelscy production reply with auto-inherited leading @wheresgoodfood
  const bystanderRes = await runMention(
    makeMention({
      id: "2130221252912820395",
      authorId: "1469476225",
      authorHandle: "@jarrelscy",
      inReplyToUserId: "1411197283132051456",
      text: "@P0stmanPat_ @wheresgoodfood If you like congee. https://t.co/tnfM56Av1d",
      urls: ["https://share.google/gsTjxVtUVXMEazDQU"],
      parentTweet: hiltonParentTweet
    }),
    { persistence: quotaDb }
  );
  assert.equal(bystanderRes.intent, "ignore");
  assert.equal(bystanderRes.shouldReply, false);
  assert.equal(bystanderRes.ignoredReason, "inherited_thread_mention");
  assert.equal(
    quotaDb.mentions.size,
    0,
    "Ignored inherited thread reply must not consume user quota"
  );

  // 2. Deeper 3rd-level thread reply inheriting @wheresgoodfood
  const deepBystanderRes = await runMention(
    makeMention({
      id: "2130221999999999901",
      authorId: "555555555555555001",
      authorHandle: "@thirdfriend",
      inReplyToUserId: "1469476225",
      text: "@jarrelscy @P0stmanPat_ @wheresgoodfood oh nice I love Joke Lang!",
      parentTweet: {
        id: "2130221252912820395",
        authorId: "1469476225",
        authorHandle: "@jarrelscy",
        text: "@P0stmanPat_ @wheresgoodfood If you like congee. https://t.co/tnfM56Av1d",
        urls: ["https://share.google/gsTjxVtUVXMEazDQU"]
      }
    }),
    { persistence: quotaDb }
  );
  assert.equal(deepBystanderRes.intent, "ignore");
  assert.equal(deepBystanderRes.shouldReply, false);
  assert.equal(deepBystanderRes.ignoredReason, "inherited_thread_mention");
  assert.equal(quotaDb.mentions.size, 0);

  // 3. Account Activity webhook payload with display_text_range (even with no parentTweet)
  const webhookParsed = xApi.parseAccountActivityWebhookPayload({
    tweet_create_events: [
      {
        id_str: "2130221252912820396",
        full_text:
          "@P0stmanPat_ @wheresgoodfood If you like congee. https://t.co/tnfM56Av1d",
        display_text_range: [29, 71],
        in_reply_to_user_id_str: "1411197283132051456",
        user: {
          id_str: "1469476225",
          screen_name: "jarrelscy",
          name: "Jarrel Seah"
        },
        entities: {
          urls: [
            {
              url: "https://t.co/tnfM56Av1d",
              expanded_url: "https://share.google/gsTjxVtUVXMEazDQU"
            }
          ]
        }
      }
    ]
  });
  assert.equal(webhookParsed.length, 1);
  assert.deepEqual(webhookParsed[0].displayTextRange, [29, 71]);
  const webhookRes = await runMention(webhookParsed[0], {
    persistence: quotaDb
  });
  assert.equal(webhookRes.intent, "ignore");
  assert.equal(webhookRes.shouldReply, false);
  assert.equal(webhookRes.ignoredReason, "inherited_thread_mention");
  assert.equal(quotaDb.mentions.size, 0);

  // 4. Explicit re-tags inside a thread that already mentions @wheresgoodfood
  const explicitBodyRetag = await runMention(
    makeMention({
      id: "2130221999999999902",
      authorId: "555555555555555002",
      authorHandle: "@retagger",
      inReplyToUserId: "1411197283132051456",
      text: "@P0stmanPat_ @wheresgoodfood hey @wheresgoodfood what about ramen in Surry Hills?",
      parentTweet: hiltonParentTweet
    }),
    { persistence: quotaDb }
  );
  assert.equal(explicitBodyRetag.intent, "recommend");
  assert.equal(explicitBodyRetag.shouldReply, true);

  const doublePrefixRetag = await runMention(
    makeMention({
      id: "2130221999999999903",
      authorId: "555555555555555003",
      authorHandle: "@cliretagger",
      inReplyToUserId: "1411197283132051456",
      text: "@P0stmanPat_ @wheresgoodfood @wheresgoodfood open --near cbd",
      parentTweet: hiltonParentTweet
    }),
    { persistence: quotaDb }
  );
  assert.equal(doublePrefixRetag.intent, "open");
  assert.equal(doublePrefixRetag.shouldReply, true);

  const explicitAddPlaceInThread = await runMention(
    makeMention({
      id: "2130221999999999904",
      authorId: "555555555555555004",
      authorHandle: "@adder",
      inReplyToUserId: "1469476225",
      text: "@jarrelscy @wheresgoodfood add this place",
      parentTweet: {
        id: "2130221252912820395",
        authorId: "1469476225",
        authorHandle: "@jarrelscy",
        text: "@P0stmanPat_ @wheresgoodfood Just tried Joke Lang All Day Congee in Sydney!",
        urls: ["https://example.com/joke-lang-congee"]
      }
    }),
    { persistence: quotaDb }
  );
  assert.equal(explicitAddPlaceInThread.intent, "add_place");
  assert.equal(explicitAddPlaceInThread.shouldReply, true);
  assert.match(explicitAddPlaceInThread.replyText, /Queued Joke Lang All Day Congee/);

  // 5. Intentional tag on a non-bot tweet whose parent did NOT mention @wheresgoodfood
  const intentionalAddRestaurant = await runMention(
    makeMention({
      id: "2130221999999999905",
      authorId: "555555555555555005",
      authorHandle: "@tagger1",
      inReplyToUserId: "666000000000000001",
      text: "@dchudchudchu @aiDotEngineer @wheresgoodfood add this restaurant",
      parentTweet: {
        id: "2129715662264365337",
        authorId: "666000000000000001",
        authorHandle: "@dchudchudchu",
        text: "Charcoal King Grill in Mt Druitt hits different after midnight",
        urls: []
      }
    }),
    { persistence: quotaDb }
  );
  assert.equal(intentionalAddRestaurant.intent, "add_place");
  assert.equal(intentionalAddRestaurant.shouldReply, true);
  assert.match(intentionalAddRestaurant.replyText, /Queued Charcoal King Grill/);

  const intentionalRecOnOtherThread = await runMention(
    makeMention({
      id: "2130221999999999906",
      authorId: "555555555555555006",
      authorHandle: "@tagger2",
      inReplyToUserId: "666000000000000002",
      text: "@alice @wheresgoodfood best coffee in Surry Hills?",
      parentTweet: {
        id: "2129715662264365338",
        authorId: "666000000000000002",
        authorHandle: "@alice",
        text: "Landing at Sydney airport soon and craving espresso.",
        urls: []
      }
    }),
    { persistence: quotaDb }
  );
  assert.equal(intentionalRecOnOtherThread.intent, "recommend");
  assert.equal(intentionalRecOnOtherThread.shouldReply, true);

  // 6. Direct reply to @wheresgoodfood's own tweet continues to be answered
  const directBotReply = await runMention(
    makeMention({
      id: "2130221999999999907",
      authorId: "555555555555555007",
      authorHandle: "@followup",
      inReplyToUserId: "900000000000000999",
      text: "@wheresgoodfood what about Surry Hills instead?",
      parentTweet: {
        id: "2130168291670818912",
        authorId: "900000000000000999",
        authorHandle: "@wheresgoodfood",
        text: "Picks near Sydney CBD:\n1. The Gidley (CBD, 1m, S 84 · 4.6★, Open) https://wheresgood.food/?venue=the-gidley",
        urls: ["https://wheresgood.food/?venue=the-gidley"]
      }
    }),
    { persistence: quotaDb }
  );
  assert.equal(directBotReply.intent, "recommend");
  assert.equal(directBotReply.shouldReply, true);
  assert.match(directBotReply.replyText, /Surry Hills/);
});

test("add_place resolves share.google, maps.app.goo.gl, and Google Maps /maps/place URLs cleanly and SSRF-safely", async () => {
  const adapter = twitterBot.createInMemoryPersistenceAdapter({
    nowFn: () => DINNER_NOW.getTime()
  });

  // 1. Exact @jarrelscy share.google flow -> Joke Lang - All day congee
  let fetchedShareUrl = "";
  const shareGoogleRes = await runMention(
    makeMention({
      id: "213023000000000001",
      authorId: "1411197283132051456",
      authorHandle: "@P0stmanPat_",
      inReplyToUserId: "1469476225",
      text: "@jarrelscy @wheresgoodfood add this place",
      parentTweet: {
        id: "2130221252912820395",
        authorId: "1469476225",
        authorHandle: "@jarrelscy",
        text: "@P0stmanPat_ @wheresgoodfood If you like congee. https://t.co/tnfM56Av1d",
        urls: ["https://share.google/gsTjxVtUVXMEazDQU"]
      }
    }),
    {
      persistence: adapter,
      async fetchGooglePlaceText(url) {
        fetchedShareUrl = url;
        return {
          status: 200,
          finalUrl: "https://www.google.com/share.google?q=gsTjxVtUVXMEazDQU",
          text: '<!DOCTYPE html><html><head><title>Google Search</title></head><body><div id="yvlrue">If you\'re having trouble accessing Google Search, please <a href="/search?q=Joke+Lang+-+All+day+congee&amp;sca_esv=1">click here</a></div></body></html>'
        };
      }
    }
  );
  assert.equal(fetchedShareUrl, "https://share.google/gsTjxVtUVXMEazDQU");
  assert.equal(shareGoogleRes.intent, "add_place");
  assert.equal(shareGoogleRes.shouldReply, true);
  assert.match(shareGoogleRes.replyText, /Queued Joke Lang - All day congee/);
  assert.equal(
    shareGoogleRes.replyText.includes("If you like congee"),
    false,
    "Should prefer resolved share.google place name over generic parent text"
  );
  const req1 = adapter.placeRequests.find(
    (r) => r.name === "Joke Lang - All day congee"
  );
  assert.ok(req1, "Place request for Joke Lang - All day congee should be stored");
  assert.deepEqual(req1.referenceUrls, [
    "https://share.google/gsTjxVtUVXMEazDQU"
  ]);

  // 2. maps.app.goo.gl short link resolving to /maps/place + og:title address -> extracts name, coords & neighborhood
  const shortLinkRes = await runMention(
    makeMention({
      id: "213023000000000002",
      authorId: "555000000000000102",
      authorHandle: "@tester2",
      text: "@wheresgoodfood add this spot",
      parentTweet: {
        id: "213022900000000002",
        authorId: "555000000000000202",
        authorHandle: "@foodie2",
        text: "Obsessed with this bakery!",
        urls: ["https://maps.app.goo.gl/AbCdEf123456"]
      }
    }),
    {
      persistence: adapter,
      async fetchGooglePlaceText(url) {
        assert.equal(url, "https://maps.app.goo.gl/AbCdEf123456");
        return {
          status: 200,
          finalUrl:
            "https://www.google.com/maps/place/Luna+Bakehouse/@-33.8705,151.2248,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d-33.8705!4d151.2248",
          text: '<html><head><meta property="og:title" content="Luna Bakehouse · 4/29 Orwell St, Potts Point NSW 2011" /></head><body></body></html>'
        };
      }
    }
  );
  assert.equal(shortLinkRes.intent, "add_place");
  assert.equal(shortLinkRes.shouldReply, true);
  assert.match(shortLinkRes.replyText, /Queued Luna Bakehouse/);
  const req2 = adapter.placeRequests.find((r) => r.name === "Luna Bakehouse");
  assert.ok(req2);
  assert.equal(req2.city, "sydney");
  assert.equal(req2.neighborhood, "Potts Point");
  assert.equal(req2.address, "4/29 Orwell St, Potts Point NSW 2011");
  assert.equal(req2.lat, -33.8705);
  assert.equal(req2.lng, 151.2248);

  // 3. maps.app.goo.gl resolving to existing Sydney catalog spot -> reports already on wheresgood.food
  const existingCoordsRes = await runMention(
    makeMention({
      id: "213023000000000003",
      authorId: "555000000000000103",
      authorHandle: "@tester3",
      text: "@wheresgoodfood add this place",
      parentTweet: {
        id: "213022900000000003",
        authorId: "555000000000000203",
        authorHandle: "@foodie3",
        text: "Best coffee counter",
        urls: ["https://maps.app.goo.gl/SingleOShort"]
      }
    }),
    {
      persistence: adapter,
      async fetchGooglePlaceText() {
        return {
          status: 200,
          finalUrl:
            "https://www.google.com/maps/place/Single+O+Surry+Hills/@-33.88118,151.209681,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x1!8m2!3d-33.88118!4d151.209681",
          text: '<html><head><meta property="og:title" content="Single O · 60-64 Reservoir St, Surry Hills NSW 2010" /></head><body></body></html>'
        };
      }
    }
  );
  assert.equal(existingCoordsRes.intent, "add_place");
  assert.equal(existingCoordsRes.shouldReply, true);
  assert.match(
    existingCoordsRes.replyText,
    /Single O is already on wheresgood\.food!/
  );

  // 4. Direct `add <google-maps-place-url>` (no parent tweet, zero network fetch) -> detects Tipo 00 in Melbourne
  let fetchCalledForFullUrl = false;
  const directMapsUrlRes = await runMention(
    makeMention({
      id: "213023000000000004",
      authorId: "555000000000000104",
      authorHandle: "@melbtester",
      text: "@wheresgoodfood add https://www.google.com/maps/place/Tipo+00/@-37.81349,144.96191,17z",
      urls: [
        "https://www.google.com/maps/place/Tipo+00/@-37.81349,144.96191,17z"
      ]
    }),
    {
      persistence: adapter,
      async fetchGooglePlaceText() {
        fetchCalledForFullUrl = true;
        return { status: 500, finalUrl: "", text: "" };
      }
    }
  );
  assert.equal(fetchCalledForFullUrl, false);
  assert.equal(directMapsUrlRes.intent, "add_place");
  assert.equal(directMapsUrlRes.shouldReply, true);
  assert.match(
    directMapsUrlRes.replyText,
    /Tipo 00 is already on wheresgood\.food!/
  );

  // 5. Non-Google URLs must never invoke fetchGooglePlaceText
  let evilFetched = false;
  const nonGoogleRes = await runMention(
    makeMention({
      id: "213023000000000005",
      authorId: "555000000000000105",
      authorHandle: "@tester5",
      text: "@wheresgoodfood add this place",
      parentTweet: {
        id: "213022900000000005",
        authorId: "555000000000000205",
        authorHandle: "@foodie5",
        text: "Check out Saffron Dumplings in Newtown",
        urls: ["https://evil.example/maps/place/Fake"]
      }
    }),
    {
      persistence: adapter,
      async fetchGooglePlaceText() {
        evilFetched = true;
        return { status: 200, finalUrl: "https://evil.example", text: "" };
      }
    }
  );
  assert.equal(evilFetched, false);
  assert.equal(nonGoogleRes.shouldReply, true);
  assert.match(nonGoogleRes.replyText, /Queued Saffron Dumplings/);

  // 6. Explicit place name overrides resolved link title while keeping referenceUrl
  const explicitOverrideRes = await runMention(
    makeMention({
      id: "213023000000000006",
      authorId: "555000000000000106",
      authorHandle: "@tester6",
      text: '@wheresgoodfood add "Joke Lang" --area "Sydney CBD"',
      urls: ["https://share.google/gsTjxVtUVXMEazDQU"]
    }),
    {
      persistence: adapter,
      async fetchGooglePlaceText() {
        return {
          status: 200,
          finalUrl: "https://www.google.com/share.google?q=gsTjxVtUVXMEazDQU",
          text: '<a href="/search?q=Joke+Lang+-+All+day+congee">click</a>'
        };
      }
    }
  );
  assert.equal(explicitOverrideRes.intent, "add_place");
  assert.equal(explicitOverrideRes.shouldReply, true);
  assert.match(explicitOverrideRes.replyText, /Queued Joke Lang \(sydney · Sydney CBD\)/);
  const req6 = adapter.placeRequests.find((r) => r.name === "Joke Lang");
  assert.ok(req6);
  assert.deepEqual(req6.referenceUrls, [
    "https://share.google/gsTjxVtUVXMEazDQU"
  ]);
});



