import assert from "node:assert/strict";
import { test } from "node:test";
import { CLI_VERSION, runCli, sanitizeTerminalText, validateApiBaseUrl } from "../src/cli.mjs";

function makeIo(fetchImpl, opts = {}) {
  let out = "";
  let err = "";
  return {
    stdout: {
      isTTY: opts.isTTY ?? false,
      write(chunk) {
        out += chunk;
      }
    },
    stderr: {
      write(chunk) {
        err += chunk;
      }
    },
    isTTY: opts.isTTY ?? false,
    env: opts.env ?? {},
    fetchImpl,
    getOut: () => out,
    getErr: () => err
  };
}

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" }
  });
}

test("cli: help, version, and skill commands work offline with exit code 0", async () => {
  const failFetch = async () => {
    throw new Error("should not call network");
  };

  const helpIo = makeIo(failFetch, { isTTY: true });
  assert.equal(await runCli(["--help"], helpIo), 0);
  assert.match(helpIo.getOut(), /wheresgood v/);

  const openHelpIo = makeIo(failFetch, { isTTY: true });
  assert.equal(await runCli(["open", "--help"], openHelpIo), 0);
  assert.match(openHelpIo.getOut(), /Usage: wheresgood open/);

  const verIo = makeIo(failFetch, { isTTY: true });
  assert.equal(await runCli(["--version"], verIo), 0);
  assert.equal(verIo.getOut().trim(), `wheresgood v${CLI_VERSION}`);

  const skillIo = makeIo(failFetch, { isTTY: false });
  assert.equal(await runCli(["skill"], skillIo), 0);
  assert.match(skillIo.getOut(), /^---\s*\nname: wheresgood-food\b/);
});

test("cli: non-TTY auto-JSON vs TTY human text and explicit --json/--text overrides", async () => {
  const sampleVenues = {
    meta: {
      sydneyTime: "12:30 PM Sydney",
      origin: { label: "ICC Sydney", lat: -33.8752, lng: 151.1997 },
      returned: 1,
      total: 1
    },
    venues: [
      {
        id: "gumshara-ramen",
        name: "Gumshara",
        cuisine: "Japanese",
        neighborhood: "Haymarket",
        benchScore: 86,
        benchGrade: "S",
        googleRating: 4.5,
        price: "$",
        walkMin: 8,
        distanceKm: 0.65,
        openNow: true,
        openLabel: "Open now · until 10:30 PM",
        tips: "Rich tonkotsu broth.",
        url: "https://wheresgood.food/?venue=gumshara-ramen"
      }
    ]
  };

  let lastUrl = "";
  const mockFetch = async (url) => {
    lastUrl = url;
    return jsonResponse(sampleVenues);
  };

  // Non-TTY defaults to compact JSON
  const pipeIo = makeIo(mockFetch, { isTTY: false });
  const codePipe = await runCli(
    ["open", "--near=icc", "--cuisine", "ramen", "--max-walk", "15"],
    pipeIo
  );
  assert.equal(codePipe, 0);
  const parsed = JSON.parse(pipeIo.getOut());
  assert.equal(parsed.venues[0].id, "gumshara-ramen");
  const u = new URL(lastUrl);
  assert.equal(u.pathname, "/api/v1/venues");
  assert.equal(u.searchParams.get("openNow"), "true");
  assert.equal(u.searchParams.get("sort"), "distance");
  assert.equal(u.searchParams.get("near"), "icc");
  assert.equal(u.searchParams.get("cuisine"), "ramen");
  assert.equal(u.searchParams.get("maxWalkMin"), "15");

  // Non-TTY with --text prints human text
  const pipeTextIo = makeIo(mockFetch, { isTTY: false });
  assert.equal(await runCli(["open", "--text"], pipeTextIo), 0);
  assert.match(pipeTextIo.getOut(), /Gumshara \(gumshara-ramen\)/);

  // TTY with --json prints JSON
  const ttyJsonIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["search", "laksa", "--json"], ttyJsonIo), 0);
  assert.equal(JSON.parse(ttyJsonIo.getOut()).venues[0].id, "gumshara-ramen");
});

test("cli: subcommands (pick, venue, meetups, meta) and negative lat/lng parsing", async () => {
  const seenUrls = [];
  const mockFetch = async (url) => {
    seenUrls.push(url);
    const u = new URL(url);
    if (u.pathname === "/api/v1/pick") {
      return jsonResponse({
        meta: { sydneyTime: "7:00 PM Sydney", origin: { label: "ICC Sydney" }, mood: "dinner", groupSize: 6, candidatePool: 12 },
        picks: [{ id: "bistecca", name: "Bistecca", cuisine: "Steakhouse & Grill", neighborhood: "CBD", reasons: ["Bench 91/100", "Group-friendly (6+)"], url: "https://wheresgood.food/?venue=bistecca" }]
      });
    }
    if (u.pathname.startsWith("/api/v1/venues/")) {
      return jsonResponse({
        meta: { sydneyTime: "7:00 PM Sydney" },
        venue: { id: "bistecca", name: "Bistecca", cuisine: "Steakhouse & Grill", neighborhood: "CBD", address: "3 Dalley St", walkMin: 18, distanceKm: 1.45, openLabel: "Open now", hoursSummary: "5:30 PM - 1 AM", benchScore: 91, benchGrade: "S", benchTier: "Must Visit", citations: 5, pros: ["Florentine steak"], url: "https://wheresgood.food/?venue=bistecca" }
      });
    }
    if (u.pathname === "/api/v1/meetups") {
      return jsonResponse({
        meta: { sydneyTime: "7:00 PM Sydney", sydneyDate: "2026-12-07", returned: 1, totalMatched: 1 },
        meetups: [{ id: "m1", title: "Ramen Meetup", dateGroup: "Mon Dec 7", timeLabel: "7 PM", venueName: "Gumshara", neighborhood: "Haymarket", hostName: "Alex", seatsRemaining: 3, seatsTotal: 8, url: "https://wheresgood.food/?tab=social" }]
      });
    }
    if (u.pathname === "/api/v1/meta") {
      return jsonResponse({
        name: "wheresgood.food Sydney",
        sydneyTime: "7:00 PM Sydney",
        sydneyDay: "Mon",
        lastSyncedLabel: "Dec 7, 2026",
        counts: { totalDiningVenues: 180, openNowCount: 90, dealsCount: 15, meetupsCount: 15 },
        facets: { cuisines: ["Japanese"], dietaryTags: ["walk_in"], moods: ["dinner"], landmarks: [{ key: "icc" }] },
        endpoints: { apiBase: "https://wheresgood.food/api/v1", mcpEndpoint: "https://wheresgood.food/api/mcp" }
      });
    }
    return jsonResponse({}, 404);
  };

  // Negative lat/lng handled without being misread as flags
  const pickIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(
    await runCli(["pick", "--mood", "dinner", "--group", "6", "--lat", "-33.8752", "--lng", "151.1997", "--count", "2"], pickIo),
    0
  );
  const pickUrl = new URL(seenUrls[0]);
  assert.equal(pickUrl.searchParams.get("lat"), "-33.8752");
  assert.equal(pickUrl.searchParams.get("lng"), "151.1997");
  assert.equal(pickUrl.searchParams.get("groupSize"), "6");
  assert.match(pickIo.getOut(), /1\. Bistecca \(bistecca\)/);

  // Venue multi-word name
  const venueIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["venue", "Single", "O"], venueIo), 0);
  assert.ok(seenUrls[1].endsWith("/api/v1/venues/Single%20O"));

  // Meetups
  const meetIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["meetups", "--date", "today", "--official", "--open-seats"], meetIo), 0);
  const meetUrl = new URL(seenUrls[2]);
  assert.equal(meetUrl.searchParams.get("officialOnly"), "true");
  assert.equal(meetUrl.searchParams.get("hasOpenSeats"), "true");
  assert.match(meetIo.getOut(), /Ramen Meetup/);

  // Meta
  const metaIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["meta"], metaIo), 0);
  assert.match(metaIo.getOut(), /180 dining venues/);
});

test("cli: ANSI/control character sanitization in human output", async () => {
  assert.equal(
    sanitizeTerminalText("\u001b[31mEvil\u001b[0m\u001b]0;pwn\u0007\nName\u0000"),
    "Evil Name"
  );

  const mockFetch = async () =>
    jsonResponse({
      meta: { sydneyTime: "12:00 PM", origin: { label: "ICC" }, returned: 1, total: 1 },
      venues: [
        {
          id: "evil",
          name: "\u001b[31mInjected\u001b[0m Cafe",
          cuisine: "Coffee",
          neighborhood: "CBD\u0007",
          benchScore: 80,
          benchGrade: "A",
          walkMin: 5,
          distanceKm: 0.4,
          openLabel: "Open",
          tips: "\u001b]52;c;ZWF0\u0007Great coffee",
          url: "https://wheresgood.food/?venue=evil"
        }
      ]
    });

  const io = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["search"], io), 0);
  assert.doesNotMatch(io.getOut(), /\u001b|\u0007/);
  assert.match(io.getOut(), /Injected Cafe/);
  assert.match(io.getOut(), /Great coffee/);
});

test("cli: validation errors (exit 2), 404 suggestions (exit 3), and network/API failures (exit 4)", async () => {
  assert.equal(validateApiBaseUrl("javascript:alert(1)").ok, false);
  assert.equal(validateApiBaseUrl("https://user:pass@wheresgood.food").ok, false);
  assert.equal(validateApiBaseUrl("https://wheresgood.food///").url, "https://wheresgood.food");

  const noopFetch = async () => jsonResponse({});

  // Exit 2 cases
  assert.equal(await runCli(["unknown-cmd"], makeIo(noopFetch)), 2);
  assert.equal(await runCli(["search", "--bogus-flag"], makeIo(noopFetch)), 2);
  assert.equal(await runCli(["search", "--cuisine"], makeIo(noopFetch)), 2);
  assert.equal(await runCli(["venue"], makeIo(noopFetch)), 2);
  assert.equal(await runCli(["--api", "ftp://bad.host", "meta"], makeIo(noopFetch)), 2);
  assert.equal(await runCli(["--timeout", "50", "meta"], makeIo(noopFetch)), 2);

  // Exit 3 (404 with suggestions)
  const notFoundFetch = async () =>
    jsonResponse(
      {
        error: "Venue not found",
        suggestions: [{ id: "bistecca", name: "Bistecca", cuisine: "Steakhouse", neighborhood: "CBD" }]
      },
      404
    );
  const notFoundIo = makeIo(notFoundFetch, { isTTY: true });
  assert.equal(await runCli(["venue", "bisteca"], notFoundIo), 3);
  assert.match(notFoundIo.getErr(), /bistecca: Bistecca/);

  // Exit 4 cases: rate limit, timeout, network error, invalid JSON
  assert.equal(
    await runCli(["meta"], makeIo(async () => jsonResponse({ error: "Rate limited" }, 429))),
    4
  );

  const timeoutErr = new Error("timed out");
  timeoutErr.name = "TimeoutError";
  assert.equal(
    await runCli(["meta"], makeIo(async () => { throw timeoutErr; })),
    4
  );

  assert.equal(
    await runCli(["meta"], makeIo(async () => { throw new Error("ECONNREFUSED"); })),
    4
  );

  assert.equal(
    await runCli(["meta"], makeIo(async () => new Response("not-json", { status: 502 }))),
    4
  );
});

test("cli: leading --api and --timeout global flags do not shadow subcommand flag parsing", async () => {
  const requested = [];
  const mockFetch = async (url) => {
    requested.push(url);
    const u = new URL(url);
    if (u.pathname === "/api/v1/pick") {
      return jsonResponse({
        meta: { sydneyTime: "7:00 PM Sydney", origin: { label: "ICC Sydney" }, mood: "dinner", groupSize: 6, candidatePool: 10 },
        picks: [{ id: "bistecca", name: "Bistecca", cuisine: "Steakhouse & Grill", neighborhood: "CBD", reasons: ["Bench 91/100"], url: "https://wheresgood.food/?venue=bistecca" }]
      });
    }
    return jsonResponse({
      meta: { sydneyTime: "12:30 PM Sydney", origin: { label: "ICC Sydney" }, returned: 1, total: 1 },
      venues: [{ id: "gumshara-ramen", name: "Gumshara", cuisine: "Japanese", neighborhood: "Haymarket", benchScore: 86, benchGrade: "S", walkMin: 8, distanceKm: 0.65, openNow: true, openLabel: "Open", tips: "Great ramen", url: "https://wheresgood.food/?venue=gumshara-ramen" }]
    });
  };

  const openIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(
    await runCli(
      ["--api", "http://127.0.0.1:3199", "--timeout", "5000", "open", "--near", "icc", "--max-walk", "15", "--json"],
      openIo
    ),
    0
  );
  const openUrl = new URL(requested[0]);
  assert.equal(openUrl.origin, "http://127.0.0.1:3199");
  assert.equal(openUrl.pathname, "/api/v1/venues");
  assert.equal(openUrl.searchParams.get("near"), "icc");
  assert.equal(openUrl.searchParams.get("maxWalkMin"), "15");
  assert.equal(openUrl.searchParams.get("openNow"), "true");
  assert.equal(JSON.parse(openIo.getOut()).venues[0].id, "gumshara-ramen");

  const pickIo = makeIo(mockFetch, { isTTY: false });
  assert.equal(
    await runCli(
      ["--api", "http://127.0.0.1:3199", "pick", "--mood", "dinner", "--group", "6", "--count", "2", "--text"],
      pickIo
    ),
    0
  );
  const pickUrl = new URL(requested[1]);
  assert.equal(pickUrl.pathname, "/api/v1/pick");
  assert.equal(pickUrl.searchParams.get("mood"), "dinner");
  assert.equal(pickUrl.searchParams.get("groupSize"), "6");
  assert.equal(pickUrl.searchParams.get("count"), "2");
  assert.match(pickIo.getOut(), /1\. Bistecca \(bistecca\)/);
});

test("cli: Stage 2 lists, list detail & itinerary commands forward flags and strip ANSI escapes", async () => {
  const requested = [];
  const mockFetch = async (url) => {
    requested.push(url);
    const u = new URL(url);
    if (u.pathname === "/api/v1/lists") {
      return jsonResponse({
        meta: { sydneyTime: "10:00 AM Sydney", city: "melbourne", returned: 1, total: 1 },
        lists: [
          {
            id: "seed-melb-laneways",
            city: "melbourne",
            title: "Melbourne Laneway \u001b[31mIcons",
            description: "Patricia + Soi 38",
            authorHandle: "@wheresgood",
            spotCount: 5,
            upvotes: 16,
            exportCount: 2,
            collaborative: true,
            url: "https://wheresgood.food/?list=seed-melb-laneways"
          }
        ]
      });
    }
    if (u.pathname === "/api/v1/lists/seed-melb-laneways") {
      return jsonResponse({
        meta: { sydneyTime: "10:00 AM Sydney" },
        list: {
          id: "seed-melb-laneways",
          city: "melbourne",
          title: "Melbourne Laneway Icons",
          description: "Standing coffee & noodles",
          authorName: "wheresgood Melbourne",
          authorHandle: "@wheresgood",
          spotCount: 2,
          upvotes: 16,
          exportCount: 2,
          collaborative: true,
          collaboratorCount: 1,
          venues: [
            { id: "soi-38", name: "Soi 38", cuisine: "Malaysian & SE Asian", neighborhood: "Melbourne CBD", openLabel: "Open" }
          ],
          itineraryPreview: [
            { dayNumber: 1, title: "Day 1: Melbourne CBD", stopNames: ["Soi 38"], estimatedWalkKm: 0.4 }
          ],
          url: "https://wheresgood.food/?list=seed-melb-laneways"
        }
      });
    }
    if (u.pathname === "/api/v1/itinerary") {
      return jsonResponse({
        meta: { title: "ICC Walk", cityName: "Sydney", daysCount: 1, totalSpots: 2 },
        days: [
          {
            title: "Day 1: Haymarket",
            estimatedWalkKm: 1.2,
            stops: [
              {
                dayPart: "morning",
                dayPartLabel: "Breakfast / Morning",
                place: { name: "Edition Roasters", category: "Coffee & Brunch", neighborhood: "Haymarket" }
              }
            ],
            googleMapsRouteUrl: "https://www.google.com/maps/dir/?api=1&destination=-33.8781,151.2026"
          }
        ],
        markdown: "# ICC Walk"
      });
    }
    return jsonResponse({ error: "unexpected route" }, 500);
  };

  const listsIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(
    await runCli(
      ["--api", "http://127.0.0.1:3199", "lists", "--city", "melbourne", "--collaborative", "--text"],
      listsIo
    ),
    0
  );
  const listsUrl = new URL(requested[0]);
  assert.equal(listsUrl.pathname, "/api/v1/lists");
  assert.equal(listsUrl.searchParams.get("city"), "melbourne");
  assert.equal(listsUrl.searchParams.get("collaborative"), "true");
  assert.doesNotMatch(listsIo.getOut(), /\u001b\[/);
  assert.match(listsIo.getOut(), /Melbourne Laneway Icons/);

  const detailIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(
    await runCli(["--api", "http://127.0.0.1:3199", "list", "seed-melb-laneways", "--text"], detailIo),
    0
  );
  assert.match(detailIo.getOut(), /Soi 38/);

  const itinIo = makeIo(mockFetch, { isTTY: false });
  assert.equal(
    await runCli(
      ["--api", "http://127.0.0.1:3199", "itinerary", "--list", "seed-icc-walk", "--days", "2", "--max-stops", "4", "--json"],
      itinIo
    ),
    0
  );
  const itinUrl = new URL(requested[2]);
  assert.equal(itinUrl.pathname, "/api/v1/itinerary");
  assert.equal(itinUrl.searchParams.get("list"), "seed-icc-walk");
  assert.equal(itinUrl.searchParams.get("days"), "2");
  assert.equal(itinUrl.searchParams.get("maxStops"), "4");
  assert.equal(JSON.parse(itinIo.getOut()).meta.daysCount, 1);
});

test("cli: booking metadata flags (--bookable, --in-app-bookable) and slots subcommand", async () => {
  const requested = [];
  const mockFetch = async (url) => {
    requested.push(url);
    const u = new URL(url);
    if (u.pathname === "/api/v1/booking-slots" && u.searchParams.has("venueId")) {
      return jsonResponse({
        venue: {
          id: "bistecca",
          name: "Bistecca",
          url: "https://wheresgood.food/?venue=bistecca"
        },
        booking: {
          venueId: "bistecca",
          venueName: "Bistecca",
          bookingMode: "embedded",
          bookingProvider: "SevenRooms",
          bookingUrl: "https://www.sevenrooms.com/explore/bistecca/reservations/create/search",
          liveSlotsSupported: true,
          date: "2026-12-08",
          time: "19:00",
          guests: 4,
          slots: [
            { time24: "18:30", label: "6:30 PM" },
            { time24: "19:30", label: "7:30 PM" }
          ]
        }
      });
    }
    if (u.pathname === "/api/v1/booking-slots") {
      return jsonResponse({
        meta: {
          city: "melbourne",
          date: "2026-12-08",
          time: "19:00",
          guests: 2,
          checkedCount: 15,
          availableCount: 1
        },
        venues: [
          {
            id: "embla",
            name: "Embla",
            cuisine: "Australian Modern",
            neighborhood: "Melbourne CBD",
            url: "https://wheresgood.food/?venue=embla",
            slots: [{ time24: "19:00", label: "7:00 PM" }]
          }
        ]
      });
    }
    return jsonResponse({
      meta: { sydneyTime: "7:00 PM Sydney", origin: { label: "ICC Sydney" }, returned: 1, total: 1 },
      venues: [
        {
          id: "xopp-darling-square",
          name: "XOPP",
          cuisine: "Chinese & Cantonese",
          neighborhood: "Darling Square",
          benchScore: 86,
          benchGrade: "S",
          walkMin: 5,
          distanceKm: 0.4,
          openLabel: "Open",
          tips: "Pipis in XO sauce",
          url: "https://wheresgood.food/?venue=xopp-darling-square"
        }
      ]
    });
  };

  const searchIo = makeIo(mockFetch, { isTTY: false });
  assert.equal(
    await runCli(
      ["search", "--bookable", "--in-app-bookable", "--json"],
      searchIo
    ),
    0
  );
  const searchUrl = new URL(requested[0]);
  assert.equal(searchUrl.searchParams.get("bookable"), "true");
  assert.equal(searchUrl.searchParams.get("inAppBookable"), "true");

  const slotsSingleIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(
    await runCli(
      ["slots", "bistecca", "--date", "2026-12-08", "--time", "19:00", "--guests", "4"],
      slotsSingleIo
    ),
    0
  );
  const singleUrl = new URL(requested[1]);
  assert.equal(singleUrl.pathname, "/api/v1/booking-slots");
  assert.equal(singleUrl.searchParams.get("venueId"), "bistecca");
  assert.equal(singleUrl.searchParams.get("guests"), "4");
  assert.match(slotsSingleIo.getOut(), /Available slots: 6:30 PM, 7:30 PM/);

  const slotsBatchIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(
    await runCli(["slots", "--tonight", "--city", "melbourne"], slotsBatchIo),
    0
  );
  const batchUrl = new URL(requested[2]);
  assert.equal(batchUrl.searchParams.get("tonight"), "true");
  assert.equal(batchUrl.searchParams.get("city"), "melbourne");
  assert.match(slotsBatchIo.getOut(), /MELBOURNE Tables/);
  assert.match(slotsBatchIo.getOut(), /Embla \(embla\)/);
});

test("cli: --city melbourne, drops, requests, and tweet simulate commands work cleanly", async () => {
  const calls = [];
  const mockFetch = async (url, init) => {
    calls.push({ url, method: init?.method, body: init?.body });
    const u = new URL(url);
    if (u.pathname === "/api/v1/table-drops") {
      return jsonResponse({
        meta: { sydneyTime: "7:00 PM Sydney", city: "sydney", returned: 1, total: 1 },
        drops: [
          {
            id: "drop-1",
            handle: "@alice",
            area: "Haymarket / Chinatown / Ultimo",
            timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
            preferredCuisines: ["Japanese", "Thai"],
            groupSize: 4,
            budgetTier: "$$",
            url: "https://wheresgood.food/?tab=match"
          }
        ]
      });
    }
    if (u.pathname === "/api/v1/place-requests") {
      return jsonResponse({
        meta: { sydneyTime: "7:00 PM Sydney", city: "sydney", returned: 1, total: 1 },
        requests: [
          {
            id: "req-1",
            city: "sydney",
            name: "Pina",
            neighborhood: "Potts Point",
            cuisine: "Coffee & Brunch",
            price: "$$",
            requestCount: 3,
            status: "pending"
          }
        ]
      });
    }
    if (u.pathname === "/api/x/simulate") {
      return jsonResponse({
        ok: true,
        dryRun: true,
        intent: "recommend",
        location: { city: "melbourne", origin: { label: "Fitzroy" } },
        replyText: "Melbourne · Picks near Fitzroy:\n1. Lune Croissanterie (4m, S) https://wheresgood.food/melbourne?venue=lune-fitzroy",
        replyWeightedLength: 108
      });
    }
    return jsonResponse({
      meta: { sydneyTime: "7:00 PM Melbourne", city: "melbourne", origin: { label: "Fitzroy" }, returned: 1, total: 1 },
      venues: [
        {
          id: "lune-fitzroy",
          name: "Lune Croissanterie",
          cuisine: "Bakery & Croissants",
          neighborhood: "Fitzroy",
          benchScore: 93,
          benchGrade: "S",
          walkMin: 4,
          distanceKm: 0.3,
          openLabel: "Open now",
          tips: "Go early.",
          url: "https://wheresgood.food/melbourne?venue=lune-fitzroy"
        }
      ]
    });
  };

  const melbIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["search", "--city", "melbourne", "--near", "fitzroy"], melbIo), 0);
  assert.equal(new URL(calls[0].url).searchParams.get("city"), "melbourne");
  assert.match(melbIo.getOut(), /Lune Croissanterie/);

  const dropsIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["drops", "--area", "haymarket"], dropsIo), 0);
  assert.equal(new URL(calls[1].url).pathname, "/api/v1/table-drops");
  assert.match(dropsIo.getOut(), /Haymarket \/ Chinatown \/ Ultimo/);

  const reqIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["requests", "--city", "sydney"], reqIo), 0);
  assert.equal(new URL(calls[2].url).pathname, "/api/v1/place-requests");
  assert.match(reqIo.getOut(), /Pina \(sydney · Potts Point\) — 3x/);

  const tweetIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["tweet", "coffee in Fitzroy", "--city", "melbourne"], tweetIo), 0);
  assert.equal(calls[3].method, "POST");
  assert.equal(new URL(calls[3].url).pathname, "/api/x/simulate");
  assert.equal(JSON.parse(calls[3].body).text, "coffee in Fitzroy");
  assert.match(tweetIo.getOut(), /Intent: recommend · Location: Fitzroy \(melbourne\)/);
});

test("cli: Melbourne parity flags (--city melbourne) on search, open, pick, venue, and meta", async () => {
  const requested = [];
  const mockFetch = async (url) => {
    requested.push(url);
    const u = new URL(url);
    if (u.pathname === "/api/v1/meta") {
      return jsonResponse({
        name: "wheresgood.food Melbourne",
        citySlug: "melbourne",
        localTime: "7:00 PM Melbourne",
        localDay: "Mon",
        lastSyncedLabel: "Dec 7, 2026",
        counts: { totalDiningVenues: 184, openNowCount: 80, dealsCount: 10, meetupsCount: 0 },
        facets: { cuisines: ["Bakery & Croissants"], dietaryTags: ["walk_in"], moods: ["coffee"], landmarks: [{ key: "fitzroy" }] },
        endpoints: { apiBase: "https://wheresgood.food/api/v1", mcpEndpoint: "https://wheresgood.food/api/mcp" }
      });
    }
    if (u.pathname === "/api/v1/pick") {
      return jsonResponse({
        meta: { city: "melbourne", localTime: "7:00 PM Melbourne", origin: { label: "Flinders Lane" }, mood: "dinner", candidatePool: 5 },
        picks: [{ id: "cumulus-inc", name: "Cumulus Inc.", cuisine: "Modern Australian", neighborhood: "CBD", reasons: ["Bench 88/100"], url: "https://wheresgood.food/melbourne?venue=cumulus-inc" }]
      });
    }
    if (u.pathname.startsWith("/api/v1/venues/")) {
      return jsonResponse({
        meta: { city: "melbourne", localTime: "7:00 PM Melbourne" },
        venue: { id: "lune-fitzroy", city: "melbourne", name: "Lune Croissanterie", cuisine: "Bakery & Croissants", neighborhood: "Fitzroy", address: "119 Rose St", walkMin: 18, distanceKm: 1.5, originLabel: "Melbourne CBD", openLabel: "Open now", hoursSummary: "7:30 AM - 3 PM", benchScore: 89, benchGrade: "S", benchTier: "Must Visit", citations: 4, pros: ["Best croissants"], url: "https://wheresgood.food/melbourne?venue=lune-fitzroy" }
      });
    }
    return jsonResponse({
      meta: { city: "melbourne", localTime: "7:00 PM Melbourne", origin: { label: "Fitzroy" }, returned: 1, total: 1 },
      venues: [{ id: "lune-fitzroy", city: "melbourne", name: "Lune Croissanterie", cuisine: "Bakery & Croissants", neighborhood: "Fitzroy", benchScore: 89, benchGrade: "S", walkMin: 2, distanceKm: 0.15, openNow: true, openLabel: "Open now", tips: "Arrive early.", url: "https://wheresgood.food/melbourne?venue=lune-fitzroy" }]
    });
  };

  const searchIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["search", "--city", "melbourne", "--near", "fitzroy"], searchIo), 0);
  const sUrl = new URL(requested[0]);
  assert.equal(sUrl.searchParams.get("city"), "melbourne");
  assert.equal(sUrl.searchParams.get("near"), "fitzroy");
  assert.match(searchIo.getOut(), /Melbourne.*Lune Croissanterie/s);

  const pickIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["pick", "--city", "melbourne", "--mood", "dinner"], pickIo), 0);
  assert.equal(new URL(requested[1]).searchParams.get("city"), "melbourne");
  assert.match(pickIo.getOut(), /Cumulus Inc\./);

  const venueIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["venue", "lune-fitzroy", "--city", "melbourne"], venueIo), 0);
  assert.equal(new URL(requested[2]).searchParams.get("city"), "melbourne");
  assert.match(venueIo.getOut(), /Melbourne CBD/);

  const metaIo = makeIo(mockFetch, { isTTY: true });
  assert.equal(await runCli(["meta", "--city", "melbourne"], metaIo), 0);
  assert.equal(new URL(requested[3]).searchParams.get("city"), "melbourne");
  assert.match(metaIo.getOut(), /wheresgood\.food Melbourne/);
});
