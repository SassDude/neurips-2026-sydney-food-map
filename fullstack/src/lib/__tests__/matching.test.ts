import { describe, expect, it } from "vitest";
import { parseIcsText } from "@/lib/ics";
import {
  buildMeetupFromTable,
  formMatchedTables,
  formatTableShareSummary,
  generateIcebreakers,
  generateTableIcs,
  parseDropWindow,
  pickVenuesForGroup,
  scorePairCompatibility
} from "@/lib/matching";
import { MATCH_SCENARIO_PRESETS } from "@/lib/matching-scenarios";
import type { TableMatchProfile, TableMatchState } from "@/lib/types";
import { getInitialTableMatches, loadAtlasData } from "@/lib/venues-data";

const { venues: REAL_VENUES } = loadAtlasData();

function profile(
  overrides: Partial<TableMatchProfile> & Pick<TableMatchProfile, "id" | "displayName">
): TableMatchProfile {
  return {
    handle: `@${overrides.displayName.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
    area: "Haymarket / Chinatown / Ultimo",
    lookingFor: "Casual research chat (no pitch decks)",
    preferredCuisines: ["Malaysian & SE Asian", "Chinese & Cantonese"],
    timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
    groupSize: 4,
    budgetTier: "$$",
    dietary: "No restrictions",
    firstTableOptIn: true,
    vibeNote: "Test attendee",
    neuripsTrack: "Test",
    createdAt: 1796500000000,
    ...overrides
  };
}

describe("matching engine — live pool safety & dataset integrity", () => {
  it("keeps live initial table matches strictly empty (zero seeded fake profiles)", () => {
    expect(getInitialTableMatches()).toEqual([]);
  });

  it("loads the real 101+ Sydney dining dataset including closed-venue flags", () => {
    const dining = REAL_VENUES.filter(
      (v) => v.tier !== "hq" && v.tier !== "precinct"
    );
    expect(dining.length).toBeGreaterThanOrEqual(100);
    expect(
      REAL_VENUES.some(
        (v) =>
          v.id === "emperors-garden-bakery" &&
          v.business_status === "CLOSED_PERMANENTLY"
      )
    ).toBe(true);
  });
});

describe("scorePairCompatibility — pairwise rules & hard blockers", () => {
  it("blocks self-matching, different slots, wide budget gaps, and 1-on-1 vs group", () => {
    const a = profile({ id: "a", displayName: "Alice" });
    expect(scorePairCompatibility(a, a)).toMatchObject({
      compatible: false,
      score: 0,
      hardBlocker: "Same attendee"
    });

    const diffSlot = profile({
      id: "b",
      displayName: "Bob",
      timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop"
    });
    expect(scorePairCompatibility(a, diffSlot)).toMatchObject({
      compatible: false,
      score: 0,
      hardBlocker: "Different drop time slot"
    });

    const budgetCheap = profile({ id: "c", displayName: "Cara", budgetTier: "$" });
    const budgetSplurge = profile({
      id: "d",
      displayName: "Dan",
      budgetTier: "$$$"
    });
    expect(scorePairCompatibility(budgetCheap, budgetSplurge)).toMatchObject({
      compatible: false,
      score: 0
    });

    const oneOnOne = profile({ id: "e", displayName: "Eve", groupSize: 2 });
    expect(scorePairCompatibility(a, oneOnOne)).toMatchObject({
      compatible: false,
      score: 0,
      hardBlocker: "1-on-1 vs group table preference"
    });
  });

  it("ranks exact area > adjacent precinct > distant precinct", () => {
    const base = profile({
      id: "base",
      displayName: "Base",
      area: "Haymarket / Chinatown / Ultimo"
    });
    const exact = profile({
      id: "exact",
      displayName: "Exact",
      area: "Haymarket / Chinatown / Ultimo"
    });
    const adj = profile({
      id: "adj",
      displayName: "Adjacent",
      area: "Darling Harbour / ICC Sydney"
    });
    const far = profile({
      id: "far",
      displayName: "Far",
      area: "Bondi / Coogee / Eastern Suburbs"
    });

    const sExact = scorePairCompatibility(base, exact).score;
    const sAdj = scorePairCompatibility(base, adj).score;
    const sFar = scorePairCompatibility(base, far).score;
    expect(sExact).toBeGreaterThan(sAdj);
    expect(sAdj).toBeGreaterThan(sFar);
  });

  it("scores shared cuisines and dietary alignment properly", () => {
    const a = profile({
      id: "a",
      displayName: "A",
      preferredCuisines: ["Japanese", "Korean"],
      dietary: "Vegan"
    });
    const twoSharedVeg = profile({
      id: "b",
      displayName: "B",
      preferredCuisines: ["Japanese", "Korean"],
      dietary: "Vegetarian"
    });
    const zeroSharedHalal = profile({
      id: "c",
      displayName: "C",
      preferredCuisines: ["French & Italian"],
      dietary: "Halal-friendly"
    });

    const r1 = scorePairCompatibility(a, twoSharedVeg);
    const r2 = scorePairCompatibility(a, zeroSharedHalal);
    expect(r1.compatible).toBe(true);
    expect(r1.score).toBeGreaterThan(r2.score);
    expect(r2.warnings.length).toBeGreaterThan(0);
  });
});

describe("formMatchedTables — grouping, capacity, isolation & determinism", () => {
  it("puts a solo attendee into the waiting pool with clear diagnostics", () => {
    const solo = profile({ id: "solo", displayName: "Solo Sam" });
    const res = formMatchedTables([solo], REAL_VENUES);
    expect(res.tables).toHaveLength(0);
    expect(res.waitingPool).toHaveLength(1);
    expect(res.waitingPool[0].profile.id).toBe("solo");
    expect(res.waitingPool[0].waitReason).toContain("First attendee");
  });

  it("transitions cleanly across 2/4 forming -> 3/4 ready -> 4/4 full -> 5th on waitlist", () => {
    const pool = [1, 2, 3, 4, 5].map((n) =>
      profile({
        id: `p${n}`,
        displayName: `Diner ${n}`,
        createdAt: 1000 + n
      })
    );

    const r2 = formMatchedTables(pool.slice(0, 2), REAL_VENUES);
    expect(r2.tables).toHaveLength(1);
    expect(r2.tables[0].status).toBe("forming");
    expect(r2.tables[0].openSeats).toBe(2);

    const r3 = formMatchedTables(pool.slice(0, 3), REAL_VENUES);
    expect(r3.tables[0].status).toBe("ready");
    expect(r3.tables[0].openSeats).toBe(1);

    const r4 = formMatchedTables(pool.slice(0, 4), REAL_VENUES);
    expect(r4.tables[0].status).toBe("full");
    expect(r4.tables[0].openSeats).toBe(0);
    expect(r4.waitingPool).toHaveLength(0);

    const r5 = formMatchedTables(pool, REAL_VENUES);
    expect(r5.tables).toHaveLength(1);
    expect(r5.tables[0].members).toHaveLength(4);
    expect(r5.waitingPool).toHaveLength(1);
    expect(r5.waitingPool[0].profile.id).toBe("p5");
  });

  it("forms 6-person Timeleft tables when First Table is off, and caps at 4 when First Table is active", () => {
    const sixStd = [1, 2, 3, 4, 5, 6].map((n) =>
      profile({
        id: `g${n}`,
        displayName: `Group ${n}`,
        groupSize: 6,
        firstTableOptIn: false,
        createdAt: 1000 + n
      })
    );
    const resStd = formMatchedTables(sixStd, REAL_VENUES);
    expect(resStd.tables).toHaveLength(1);
    expect(resStd.tables[0].targetSeats).toBe(6);
    expect(resStd.tables[0].members).toHaveLength(6);
    expect(resStd.tables[0].firstTableCapped).toBe(false);

    const sixFt = sixStd.map((p) => ({ ...p, firstTableOptIn: true }));
    const resFt = formMatchedTables(sixFt, REAL_VENUES);
    expect(resFt.tables).toHaveLength(2);
    expect(resFt.tables[0].targetSeats).toBe(4);
    expect(resFt.tables[0].members).toHaveLength(4);
    expect(resFt.tables[0].status).toBe("full");
    expect(resFt.tables[0].firstTableCapped).toBe(true);
    expect(resFt.tables[1].targetSeats).toBe(4);
    expect(resFt.tables[1].members).toHaveLength(2);
    expect(resFt.tables[1].status).toBe("forming");
    expect(resFt.tables[1].firstTableCapped).toBe(true);
    expect(resFt.waitingPool).toHaveLength(0);
  });

  it("isolates 1-on-1 seekers from group seekers and enforces $ vs $$$ budget splits", () => {
    const mixed = [
      profile({ id: "one1", displayName: "One1", groupSize: 2 }),
      profile({ id: "one2", displayName: "One2", groupSize: 2 }),
      profile({ id: "grp1", displayName: "Grp1", groupSize: 4, budgetTier: "$" }),
      profile({ id: "grp2", displayName: "Grp2", groupSize: 4, budgetTier: "$" }),
      profile({ id: "splurge", displayName: "Splurge", groupSize: 4, budgetTier: "$$$" })
    ];
    const res = formMatchedTables(mixed, REAL_VENUES);
    expect(res.tables).toHaveLength(2);
    const oneTable = res.tables.find((t) => t.targetSeats === 2);
    const grpTable = res.tables.find((t) => t.targetSeats === 4);
    expect(oneTable?.members.map((m) => m.profile.id)).toEqual(["one1", "one2"]);
    expect(grpTable?.members.map((m) => m.profile.id)).toEqual(["grp1", "grp2"]);
    expect(res.waitingPool.map((w) => w.profile.id)).toEqual(["splurge"]);
    expect(res.waitingPool[0].waitReason).toContain("Budget mismatch");
  });

  it("produces identical grouping regardless of input array order", () => {
    const preset = MATCH_SCENARIO_PRESETS.find(
      (p) => p.id === "dietary-budget-stress"
    )!;
    const forward = formMatchedTables(preset.profiles, REAL_VENUES, {
      nowMs: preset.defaultNowMs
    });
    const reversed = formMatchedTables(
      [...preset.profiles].reverse(),
      REAL_VENUES,
      { nowMs: preset.defaultNowMs }
    );
    expect(
      forward.tables.map((t) => ({
        key: t.matchKey,
        members: t.members.map((m) => m.profile.id),
        venue: t.selectedVenue?.venue.id
      }))
    ).toEqual(
      reversed.tables.map((t) => ({
        key: t.matchKey,
        members: t.members.map((m) => m.profile.id),
        venue: t.selectedVenue?.venue.id
      }))
    );
  });
});

describe("pickVenuesForGroup — real 101-venue Sydney selection", () => {
  it("excludes HQ, precincts, and CLOSED_PERMANENTLY venues and returns 3 distinct picks", () => {
    const diners = MATCH_SCENARIO_PRESETS[0].profiles;
    const picks = pickVenuesForGroup(
      diners,
      "Tue Dec 8 · 7:00 PM Dinner Drop",
      REAL_VENUES,
      3
    );
    expect(picks).toHaveLength(3);
    const ids = new Set(picks.map((p) => p.venue.id));
    expect(ids.size).toBe(3);
    for (const p of picks) {
      expect(p.venue.tier).not.toBe("hq");
      expect(p.venue.tier).not.toBe("precinct");
      expect(p.venue.business_status).not.toBe("CLOSED_PERMANENTLY");
      expect(p.venue.id).not.toBe("emperors-garden-bakery");
    }
  });

  it("picks an 8:00 AM open coffee venue for Coffee Drop and evening dinner spots for Dinner Drop", () => {
    const coffeePair = [
      profile({
        id: "c1",
        displayName: "Maya",
        area: "Surry Hills / Darlinghurst",
        lookingFor: "Quiet 1-on-1 specialty coffee",
        preferredCuisines: ["Coffee & Brunch", "Bakery & Croissants"],
        timeWindow: "Mon Dec 7 · 8:00 AM Coffee Drop",
        groupSize: 2,
        budgetTier: "$",
        firstTableOptIn: false
      }),
      profile({
        id: "c2",
        displayName: "Ethan",
        area: "Surry Hills / Darlinghurst",
        lookingFor: "Quiet 1-on-1 specialty coffee",
        preferredCuisines: ["Coffee & Brunch"],
        timeWindow: "Mon Dec 7 · 8:00 AM Coffee Drop",
        groupSize: 2,
        budgetTier: "$",
        firstTableOptIn: false
      })
    ];
    const coffeePicks = pickVenuesForGroup(
      coffeePair,
      "Mon Dec 7 · 8:00 AM Coffee Drop",
      REAL_VENUES,
      3
    );
    expect(coffeePicks[0].openAtSlot).toBe(true);
    expect(["Coffee & Brunch", "Bakery & Croissants"]).toContain(
      coffeePicks[0].venue.cuisine
    );

    const dinnerPicks = pickVenuesForGroup(
      MATCH_SCENARIO_PRESETS[0].profiles,
      "Tue Dec 8 · 7:00 PM Dinner Drop",
      REAL_VENUES,
      3
    );
    expect(dinnerPicks[0].openAtSlot).toBe(true);
    expect(dinnerPicks[0].venue.cuisine).not.toBe("Coffee & Brunch");
    expect(dinnerPicks[0].venue.cuisine).not.toBe("Bakery & Croissants");
  });

  it("respects Vegetarian/Vegan, Halal-friendly, $ budget, and First Table deal preferences", () => {
    const vegPair = [
      profile({
        id: "v1",
        displayName: "Tessa",
        preferredCuisines: ["Vietnamese", "Malaysian & SE Asian"],
        budgetTier: "$",
        dietary: "Vegan",
        firstTableOptIn: false
      }),
      profile({
        id: "v2",
        displayName: "Arjun",
        preferredCuisines: ["Vietnamese", "Chinese & Cantonese"],
        budgetTier: "$",
        dietary: "Vegetarian",
        firstTableOptIn: false
      })
    ];
    const vegPick = pickVenuesForGroup(
      vegPair,
      "Thu Dec 10 · 7:30 PM Late Dinner Drop",
      REAL_VENUES,
      1
    )[0];
    expect(vegPick.venue.dietary_tags).toContain("vegetarian");
    expect(["$$$", "$$$$"]).not.toContain(vegPick.venue.price);

    const halalPair = [
      profile({
        id: "h1",
        displayName: "Zayd",
        preferredCuisines: ["Malaysian & SE Asian"],
        budgetTier: "$$",
        dietary: "Halal-friendly",
        firstTableOptIn: true
      }),
      profile({
        id: "h2",
        displayName: "Fatima",
        preferredCuisines: ["Malaysian & SE Asian"],
        budgetTier: "$$",
        dietary: "Halal-friendly",
        firstTableOptIn: true
      })
    ];
    const halalPick = pickVenuesForGroup(
      halalPair,
      "Thu Dec 10 · 7:30 PM Late Dinner Drop",
      REAL_VENUES,
      1
    )[0];
    expect(halalPick.venue.id).toBe("ho-jiak-haymarket");
    expect(halalPick.dietarySafe).toBe(true);

    const ftGroup = MATCH_SCENARIO_PRESETS[0].profiles;
    const ftPick = pickVenuesForGroup(
      ftGroup,
      "Tue Dec 8 · 7:00 PM Dinner Drop",
      REAL_VENUES,
      1
    )[0];
    expect(Boolean(ftPick.venue.deal)).toBe(true);
  });
});

describe("post-match lifecycle — reveal, confirm, swap, dropout backfill, ICS & meetup handoff", () => {
  it("keeps secret restaurant sealed at T-4h and unlocks automatically at T-1h, all-confirmed, or early-preview", () => {
    const preset = MATCH_SCENARIO_PRESETS.find(
      (p) => p.id === "secret-reveal-countdown"
    )!;
    const slot = parseDropWindow(preset.profiles[0].timeWindow);

    const sealed = formMatchedTables(preset.profiles, REAL_VENUES, {
      nowMs: slot.startsAtMs - 4 * 3600 * 1000
    });
    expect(sealed.tables[0].isRevealed).toBe(false);
    expect(sealed.tables[0].revealReason).toBeNull();
    expect(sealed.tables[0].countdownLabel).toContain("Reveals in");

    const autoRevealed = formMatchedTables(preset.profiles, REAL_VENUES, {
      nowMs: slot.startsAtMs - 1 * 3600 * 1000
    });
    expect(autoRevealed.tables[0].isRevealed).toBe(true);
    expect(autoRevealed.tables[0].revealReason).toBe("time_window");

    const matchKey = sealed.tables[0].matchKey;
    const allConfirmedState: Record<string, TableMatchState> = {
      [matchKey]: {
        matchKey,
        timeWindow: preset.profiles[0].timeWindow,
        bookingStatus: "unbooked",
        revealedEarly: false,
        confirmations: Object.fromEntries(
          preset.profiles.map((p) => [p.id, "confirmed" as const])
        ),
        messages: [],
        updatedAt: 1000
      }
    };
    const byConfirm = formMatchedTables(preset.profiles, REAL_VENUES, {
      nowMs: slot.startsAtMs - 4 * 3600 * 1000,
      persistedStates: allConfirmedState
    });
    expect(byConfirm.tables[0].isRevealed).toBe(true);
    expect(byConfirm.tables[0].revealReason).toBe("all_confirmed");
    expect(byConfirm.tables[0].status).toBe("confirmed");

    const earlyState: Record<string, TableMatchState> = {
      [matchKey]: {
        matchKey,
        timeWindow: preset.profiles[0].timeWindow,
        bookingStatus: "booked",
        captainHandle: "@youdemo",
        revealedEarly: true,
        confirmations: { [preset.profiles[0].id]: "confirmed" },
        messages: [],
        updatedAt: 2000
      }
    };
    const byEarly = formMatchedTables(preset.profiles, REAL_VENUES, {
      nowMs: slot.startsAtMs - 4 * 3600 * 1000,
      persistedStates: earlyState
    });
    expect(byEarly.tables[0].isRevealed).toBe(true);
    expect(byEarly.tables[0].revealReason).toBe("early_preview");
    expect(byEarly.tables[0].status).toBe("booked");
    expect(byEarly.tables[0].captainHandle).toBe("@youdemo");
  });

  it("switches backup venue, preserves stable matchKey on non-seed & seed dropout, and backfills from waitlist", () => {
    const pool = [1, 2, 3, 4, 5].map((n) =>
      profile({
        id: `p${n}`,
        displayName: `Diner ${n}`,
        createdAt: 1000 + n
      })
    );
    const initial = formMatchedTables(pool, REAL_VENUES);
    const table = initial.tables[0];
    const originalKey = table.matchKey;
    const backupVenueId = table.venuePicks[1].venue.id;

    // 1. Non-seed p4 drops out while p2 confirmed, venue swapped to #2, and chat message exists
    const afterNonSeedDropout = formMatchedTables(pool, REAL_VENUES, {
      persistedStates: {
        [originalKey]: {
          matchKey: originalKey,
          timeWindow: table.timeWindow,
          venueId: backupVenueId,
          captainHandle: "@diner2",
          bookingStatus: "unbooked",
          revealedEarly: true,
          confirmations: {
            p1: "pending",
            p2: "confirmed",
            p3: "pending",
            p4: "declined"
          },
          messages: [
            {
              id: "m1",
              authorName: "Diner 2",
              authorHandle: "@diner2",
              text: "On my way!",
              createdAt: 5000
            }
          ],
          updatedAt: 5000
        }
      }
    });
    expect(afterNonSeedDropout.tables[0].matchKey).toBe(originalKey);
    expect(afterNonSeedDropout.tables[0].selectedVenue?.venue.id).toBe(
      backupVenueId
    );
    expect(
      afterNonSeedDropout.tables[0].members.map((m) => m.profile.id)
    ).toEqual(["p1", "p2", "p3", "p5"]);
    expect(afterNonSeedDropout.tables[0].confirmedCount).toBe(1);
    expect(afterNonSeedDropout.tables[0].messages).toHaveLength(1);
    expect(afterNonSeedDropout.waitingPool[0].profile.id).toBe("p4");

    // 2. Seed p1 itself drops out — matchKey, confirmations, captain & chat still survive!
    const afterSeedDropout = formMatchedTables(pool, REAL_VENUES, {
      persistedStates: {
        [originalKey]: {
          matchKey: originalKey,
          timeWindow: table.timeWindow,
          venueId: backupVenueId,
          captainHandle: "@diner2",
          bookingStatus: "unbooked",
          revealedEarly: true,
          confirmations: {
            p1: "declined",
            p2: "confirmed",
            p3: "confirmed",
            p4: "pending"
          },
          messages: [
            {
              id: "m1",
              authorName: "Diner 2",
              authorHandle: "@diner2",
              text: "See you at 7!",
              createdAt: 5000
            }
          ],
          updatedAt: 6000
        }
      }
    });
    expect(afterSeedDropout.tables[0].matchKey).toBe(originalKey);
    expect(
      afterSeedDropout.tables[0].members.map((m) => m.profile.id)
    ).toEqual(["p2", "p3", "p4", "p5"]);
    expect(afterSeedDropout.tables[0].confirmedCount).toBe(2);
    expect(afterSeedDropout.tables[0].captainHandle).toBe("@diner2");
    expect(afterSeedDropout.waitingPool[0].profile.id).toBe("p1");
  });

  it("dissolves a 2-person table back into waitingPool when one member drops out and no waitlist exists", () => {
    const pair = [
      profile({ id: "a", displayName: "Alpha", createdAt: 100 }),
      profile({ id: "b", displayName: "Beta", createdAt: 200 })
    ];
    const init = formMatchedTables(pair, REAL_VENUES);
    expect(init.tables).toHaveLength(1);
    const key = init.tables[0].matchKey;

    const afterDrop = formMatchedTables(pair, REAL_VENUES, {
      persistedStates: {
        [key]: {
          matchKey: key,
          timeWindow: pair[0].timeWindow,
          bookingStatus: "unbooked",
          confirmations: { a: "confirmed", b: "declined" },
          messages: [],
          updatedAt: 2000
        }
      }
    });
    expect(afterDrop.tables).toHaveLength(0);
    expect(afterDrop.waitingPool).toHaveLength(2);
  });

  it("detects calendar conflicts, exports valid round-trippable .ics, builds Meetups, icebreakers & share summaries", () => {
    const diners = MATCH_SCENARIO_PRESETS[0].profiles;
    const slot = parseDropWindow(diners[0].timeWindow);
    const conflictCal = [
      {
        id: "ev1",
        title: "NeurIPS Evening Poster Session",
        startMs: slot.startsAtMs + 15 * 60 * 1000,
        endMs: slot.startsAtMs + 90 * 60 * 1000
      }
    ];

    const resConflict = formMatchedTables(diners, REAL_VENUES, {
      nowMs: slot.startsAtMs - 1 * 3600 * 1000,
      calendarEvents: conflictCal
    });
    const t = resConflict.tables[0];
    expect(t.calendarCheck.free).toBe(false);
    expect(t.calendarCheck.conflictTitle).toBe("NeurIPS Evening Poster Session");

    const icsText = generateTableIcs(t);
    const parsed = parseIcsText(icsText);
    expect(parsed).toHaveLength(1);
    expect(parsed[0].startMs).toBe(slot.startsAtMs);
    expect(parsed[0].endMs).toBe(
      slot.startsAtMs + slot.durationMinutes * 60 * 1000
    );
    expect(parsed[0].title).toContain(t.selectedVenue!.venue.name);

    const meetup = buildMeetupFromTable(t);
    expect(meetup.seatsTotal).toBe(4);
    expect(meetup.venueId).toBe(t.selectedVenue!.venue.id);
    expect(meetup.bookingMode).toBe("host_first_table");

    // Sealed meetup hides restaurant identity
    const resSealed = formMatchedTables(diners, REAL_VENUES, {
      nowMs: slot.startsAtMs - 4 * 3600 * 1000
    });
    const sealedTable = resSealed.tables[0];
    const sealedMeetup = buildMeetupFromTable(sealedTable);
    expect(sealedMeetup.venueId).toBeUndefined();
    expect(sealedMeetup.venueName).toContain("Secret");

    expect(
      generateIcebreakers(
        diners[0].lookingFor,
        t.sharedCuisines,
        t.selectedVenue?.venue.name
      )
    ).toHaveLength(3);
    expect(formatTableShareSummary(t)).toContain(t.selectedVenue!.venue.name);
    expect(formatTableShareSummary(sealedTable)).not.toContain(
      sealedTable.selectedVenue!.venue.name
    );
  });

  it("awards +6 for matching non-open researchTrack and boosts shared saved venues while avoiding already-tried spots", () => {
    const baseA = profile({
      id: "trk-a",
      displayName: "Ada Lovelace",
      area: "Surry Hills / Darlinghurst",
      preferredCuisines: ["French & Italian"],
      researchTrack: "RL & Agents",
      savedVenueIds: ["pellegrino-2000"],
      triedVenueIds: []
    });
    const baseB = profile({
      id: "trk-b",
      displayName: "Grace Hopper",
      area: "CBD / Barangaroo / Circular Quay",
      preferredCuisines: ["Japanese"],
      researchTrack: "RL & Agents",
      savedVenueIds: ["pellegrino-2000"],
      triedVenueIds: []
    });
    const openC = profile({
      id: "trk-c",
      displayName: "Alan Turing",
      area: "CBD / Barangaroo / Circular Quay",
      preferredCuisines: ["Japanese"],
      researchTrack: "Any / Open"
    });

    const sameTrack = scorePairCompatibility(baseA, baseB);
    const diffTrack = scorePairCompatibility(baseA, openC);
    expect(sameTrack.score - diffTrack.score).toBe(6);
    expect(sameTrack.reasons).toContain("Shared track: RL & Agents");

    const picksSaved = pickVenuesForGroup(
      [baseA, baseB],
      "Wed Dec 9 · 7:00 PM Dinner Drop",
      REAL_VENUES,
      10
    );
    const pellSaved = picksSaved.find((p) => p.venue.id === "pellegrino-2000");
    expect(pellSaved).toBeDefined();
    expect(pellSaved!.savedByNames).toEqual(["Ada", "Grace"]);
    expect(pellSaved!.reasons.some((r) => r.includes("Saved by 2"))).toBe(true);

    // If everyone at the table already tried Pellegrino 2000, score drops by 40 pts (+18 wishlist gone -> -22 tried)
    const triedA = profile({ ...baseA, savedVenueIds: [], triedVenueIds: ["pellegrino-2000"] });
    const triedB = profile({ ...baseB, savedVenueIds: [], triedVenueIds: ["pellegrino-2000"] });
    const picksTried = pickVenuesForGroup(
      [triedA, triedB],
      "Wed Dec 9 · 7:00 PM Dinner Drop",
      REAL_VENUES,
      30
    );
    const pellTried = picksTried.find((p) => p.venue.id === "pellegrino-2000");
    if (pellTried) {
      expect(pellSaved!.fitScore - pellTried.fitScore).toBe(40);
      expect(pellTried.triedByCount).toBe(2);
    }

    const tableRes = formMatchedTables([baseA, baseB], REAL_VENUES, {
      nowMs: parseDropWindow("Wed Dec 9 · 7:00 PM Dinner Drop").startsAtMs - 3600 * 1000
    });
    expect(tableRes.tables[0].sharedSavedVenues).toEqual([
      {
        venueId: "pellegrino-2000",
        venueName: "Pellegrino 2000",
        savedByNames: ["Ada", "Grace"]
      }
    ]);
  });

  it("excludes Beaches & Ocean Pools and Walks & Sights from Table Drop dining picks", () => {
    const brunchA = profile({
      id: "nd-a",
      displayName: "Grace",
      preferredCuisines: ["Coffee & Brunch"],
      savedVenueIds: ["bondi-icebergs-pool", "bondi-to-coogee-walk"]
    });
    const brunchB = profile({
      id: "nd-b",
      displayName: "Lin",
      preferredCuisines: ["Coffee & Brunch"],
      savedVenueIds: ["bondi-icebergs-pool", "bondi-to-coogee-walk"]
    });
    const picks = pickVenuesForGroup(
      [brunchA, brunchB],
      "Thu Dec 10 · 10:00 AM Coffee & Pastry Drop",
      REAL_VENUES,
      300
    );
    expect(picks.length).toBeGreaterThan(0);
    for (const p of picks) {
      expect(p.venue.category).not.toBe("Beaches & Ocean Pools");
      expect(p.venue.category).not.toBe("Walks & Sights");
      expect(p.venue.cuisine).not.toBe("Beaches & Ocean Pools");
      expect(p.venue.cuisine).not.toBe("Walks & Sights");
    }
  });
});
