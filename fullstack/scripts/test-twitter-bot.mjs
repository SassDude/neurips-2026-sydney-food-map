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
