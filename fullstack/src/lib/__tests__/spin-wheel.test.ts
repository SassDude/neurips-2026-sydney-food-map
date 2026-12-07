import { describe, expect, it } from "vitest";
import { haversineKm } from "@/lib/location";
import {
  buildNearbyWheelEntries,
  computeSpinTarget,
  decodeWheelShareParam,
  encodeWheelShareParam,
  getSliceIndexAtPointer
} from "@/lib/spin-wheel";
import { loadAtlasData } from "@/lib/venues-data";

const { venues: SYDNEY_VENUES } = loadAtlasData();
const ICC_HUB = { lat: -33.8752, lng: 151.1997 };

describe("spin-wheel geometry, nearby radius filtering & share links", () => {
  it("aligns computeSpinTarget and getSliceIndexAtPointer across slice counts 2..16", () => {
    const startRotations = [0, 37, 180, 725.4];
    const randomUnits = [0, 0.01, 0.17, 0.5, 0.73, 0.999];

    for (let sliceCount = 2; sliceCount <= 16; sliceCount += 1) {
      for (const currentRotationDeg of startRotations) {
        for (const randomUnit of randomUnits) {
          const { winnerIndex, nextRotationDeg } = computeSpinTarget({
            currentRotationDeg,
            sliceCount,
            randomUnit,
            extraTurns: 5
          });
          expect(winnerIndex).toBeGreaterThanOrEqual(0);
          expect(winnerIndex).toBeLessThan(sliceCount);
          expect(nextRotationDeg).toBeGreaterThan(currentRotationDeg + 5 * 360 - 1);
          const resolved = getSliceIndexAtPointer(nextRotationDeg, sliceCount);
          expect(resolved).toBe(winnerIndex);
        }
      }
    }
  });

  it("filters nearby venues strictly by radiusKm, excludes HQ/closed, and honours excludeIds & shuffleOffset", () => {
    const within1 = buildNearbyWheelEntries({
      venues: SYDNEY_VENUES,
      origin: ICC_HUB,
      radiusKm: 1,
      maxSlices: 16
    });
    const within5 = buildNearbyWheelEntries({
      venues: SYDNEY_VENUES,
      origin: ICC_HUB,
      radiusKm: 5,
      maxSlices: 16
    });
    const allSydney = buildNearbyWheelEntries({
      venues: SYDNEY_VENUES,
      origin: ICC_HUB,
      radiusKm: null,
      maxSlices: 16
    });

    expect(within1.totalMatching).toBeGreaterThan(0);
    expect(within5.totalMatching).toBeGreaterThanOrEqual(within1.totalMatching);
    expect(allSydney.totalMatching).toBeGreaterThanOrEqual(within5.totalMatching);

    for (const entry of within1.entries) {
      expect(entry.distKm).toBeLessThanOrEqual(1);
      const venue = SYDNEY_VENUES.find((v) => v.id === entry.venueId);
      expect(venue).toBeDefined();
      expect(venue?.tier).not.toBe("hq");
      expect(venue?.tier).not.toBe("precinct");
      expect(venue?.business_status).not.toBe("CLOSED_PERMANENTLY");
      expect(haversineKm(ICC_HUB.lat, ICC_HUB.lng, venue!.lat, venue!.lng)).toBeLessThanOrEqual(1);
    }

    for (const entry of within5.entries) {
      expect(entry.distKm).toBeLessThanOrEqual(5);
    }

    const firstId = within5.entries[0]?.venueId;
    expect(firstId).toBeTruthy();
    const withoutFirst = buildNearbyWheelEntries({
      venues: SYDNEY_VENUES,
      origin: ICC_HUB,
      radiusKm: 5,
      excludeIds: new Set([firstId!]),
      maxSlices: 8
    });
    expect(withoutFirst.entries.some((e) => e.venueId === firstId)).toBe(false);

    const shuffled = buildNearbyWheelEntries({
      venues: SYDNEY_VENUES,
      origin: ICC_HUB,
      radiusKm: 5,
      maxSlices: 8,
      shuffleOffset: 3
    });
    expect(shuffled.entries.length).toBe(Math.min(8, within5.totalMatching));
    expect(shuffled.entries.map((e) => e.venueId)).not.toEqual(
      within5.entries.slice(0, 8).map((e) => e.venueId)
    );
  });

  it("round-trips UTF-8 ?wheel= payloads safely and strips dangerous markup or bad tokens", () => {
    const token = encodeWheelShareParam({
      mode: "friends",
      city: "melbourne",
      radiusKm: 5,
      entries: [
        { label: "Phở Gà <script>alert(1)</script> Saigon", addedBy: "Māori<b>Friend</b>", venueId: "valid_id-1" },
        { label: "Lune Croissanterie · Fitzroy", addedBy: "Alex\n\t", venueId: "bad id with spaces" }
      ]
    });

    const decoded = decodeWheelShareParam(token);
    expect(decoded).not.toBeNull();
    expect(decoded?.mode).toBe("friends");
    expect(decoded?.city).toBe("melbourne");
    expect(decoded?.radiusKm).toBe(5);
    expect(decoded?.entries).toEqual([
      {
        label: "Phở Gà scriptalert(1)/script Saigon",
        addedBy: "MāoribFriend/b",
        venueId: "valid_id-1"
      },
      {
        label: "Lune Croissanterie · Fitzroy",
        addedBy: "Alex"
      }
    ]);

    expect(decodeWheelShareParam("")).toBeNull();
    expect(decodeWheelShareParam("not-valid-base64!!!")).toBeNull();
    expect(decodeWheelShareParam("a".repeat(4001))).toBeNull();
  });

  it("excludes Beaches & Ocean Pools and Walks & Sights from dining wheel spins", () => {
    const res = buildNearbyWheelEntries({
      venues: SYDNEY_VENUES,
      origin: ICC_HUB,
      radiusKm: null,
      mood: "all",
      maxSlices: 100
    });
    for (const entry of res.entries) {
      const venue = SYDNEY_VENUES.find((v) => v.id === entry.venueId);
      expect(venue?.category).not.toBe("Beaches & Ocean Pools");
      expect(venue?.category).not.toBe("Walks & Sights");
      expect(venue?.cuisine).not.toBe("Beaches & Ocean Pools");
      expect(venue?.cuisine).not.toBe("Walks & Sights");
    }
    expect(
      res.entries.some(
        (e) =>
          e.venueId === "bondi-icebergs-pool" ||
          e.venueId === "bondi-to-coogee-walk"
      )
    ).toBe(false);
  });
});
