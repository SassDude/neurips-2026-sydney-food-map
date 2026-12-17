import { afterEach, expect, it, vi } from "vitest";
import { submitClaim } from "../../../convex/social";
import {
  listActiveOffersAndUpdates, toggleVenueOfferActive,
  moderateRestaurantClaim, resubmitClaimCorrection, pendingClaimsForReview,
  reviewPendingClaim, upsertVenueOffer, updateOwnerVenueDetails
} from "../../../convex/offers";

vi.mock("../../../convex/authHelpers", () => ({
  getActiveAuthUserId: ({ userId }: { userId: string }) => userId
}));
vi.mock("@convex-dev/auth/server", () => ({ getAuthSessionId: vi.fn() }));

const harbour = "community-harbour";
const central = "community-central";
const branches = [
  { _id: "harbour", neighborhood: "Pyrmont", lat: -33.87, lng: 151.19 },
  { _id: "central", neighborhood: "Haymarket", lat: -33.88, lng: 151.20 }
];

// Adapt the file-local restaurant-claims.test.ts handler harness for two branches.
type Row = { _id: string } & Record<string, unknown>;
type Table = "restaurantClaims" | "venueOffers";

function fixture() {
  const tables: Record<Table, Row[]> = { restaurantClaims: [], venueOffers: [] };
  const records = new Map<string, Row>();
  for (const branch of branches) {
    records.set(branch._id, {
      ...branch, name: "Paper Jetty Kitchen", city: "sydney", status: "approved"
    });
  }
  records.set("alice", { _id: "alice" });
  const db = {
    normalizeId: (table: string, id: string) =>
      table === "communityVenues" && branches.some(b => b._id === id) ? id : null,
    get: (id: string) => records.get(id) ?? null,
    insert(table: Table, fields: Record<string, unknown>) {
      const id = table + tables[table].length;
      const row = { ...fields, _id: id };
      records.set(id, row);
      tables[table].push(row);
      return id;
    },
    patch(id: string, fields: Record<string, unknown>) {
      const row = records.get(id);
      if (!row) throw new Error("Missing fixture row " + id);
      Object.assign(row, fields);
    },
    query(table: Table) {
      let rows = tables[table].slice();
      const range = {
        gt(field: string, value: number) {
          rows = rows.filter(row => Number(row[field]) > value);
          return range;
        },
        eq(field: string, value: unknown) {
          rows = rows.filter(row => row[field] === value);
          return range;
        }
      };
      return {
        withIndex(_name: string, filter: (q: typeof range) => unknown) {
          filter(range);
          return this;
        },
        filter(predicate: (q: {
          field: (name: string) => unknown;
          neq: (a: unknown, b: unknown) => boolean;
          and: (...values: boolean[]) => boolean;
        }) => boolean) {
          rows = rows.filter(row => predicate({
            field: name => row[name], neq: (a, b) => a !== b, and: (...values) => values.every(Boolean)
          }));
          return this;
        },
        order() { rows.reverse(); return this; },
        paginate({ cursor, numItems }: { cursor: string | null; numItems: number }) {
          const start = cursor ? rows.findIndex(row => row._id === cursor) + 1 : 0;
          const page = rows.slice(start, start + numItems);
          return { page, isDone: start + numItems >= rows.length, continueCursor: page.at(-1)?._id };
        },
        collect: () => rows,
        first: () => rows[0] ?? null,
        take: (count: number) => rows.slice(0, count)
      };
    }
  };

  // Convex exposes the original handler at runtime but hides it in public types.
  function invoke<T>(fn: unknown, args: object, userId = "alice") {
    const registered = fn as {
      _handler(ctx: { db: typeof db; userId: string }, args: object): Promise<T>;
    };
    return registered._handler({ db, userId }, args);
  }
  return { invoke, offers: tables.venueOffers };
}

afterEach(() => vi.unstubAllEnvs());

it("R255 corrects and approves a restaurant claim, publishes by branch and revokes only that branch", async () => {
  vi.stubEnv("CLAIM_REVIEWER_USER_IDS", "reviewer");
  const { invoke, offers } = fixture();
  const feed = () => invoke(listActiveOffersAndUpdates, { city: "sydney" }, "diner");
  const submit = (venueId: string) => invoke<string>(submitClaim, {
    venueId, contactName: "Alex Lee", ownerEmail: "office@example.test",
    venueNotes: "Step-free entrance", couponTitle: "", couponCode: ""
  });
  const review = async (claimId: string, revision: number, reason?: string) => {
    type Entry = { claimId: string; revision: number; updatedAt: number; branchSnapshot: string };
    const { page } = await invoke<{ page: Entry[] }>(pendingClaimsForReview, { cursor: null }, "reviewer");
    expect(page).toMatchObject([{ claimId, revision, branchUnavailable: false }]);
    const { updatedAt, branchSnapshot } = page[0];
    await invoke(reviewPendingClaim, {
      claimId, revision, updatedAt, branchSnapshot,
        ...(reason ? { status: "rejected", reason } : { status: "verified", authorityConfirmed: true })
    }, "reviewer");
  };

  const claimId = await submit(harbour);
  const lunch = {
    claimId, title: "10% off weekday lunch", couponCode: "JETTY10",
    rewardType: "percent_off", discountPercent: 10, qualifierType: "instant",
    radiusKm: 2, targetMode: "nearby", expiresInDays: 7
  };
  await expect(invoke(upsertVenueOffer, lunch)).rejects.toThrow(/pending verification/);
  const topic = "Manager or work email";
  await review(claimId, 0, topic);
  await invoke(resubmitClaimCorrection, {
    claimId, revision: 0, topic, address: "12 Example Lane, Pyrmont NSW",
    role: "Manager", source: "https://example.test/pyrmont", date: "2026-01-15",
    contactName: "Sam Lee", ownerEmail: "pyrmont@example.test"
  });
  expect(await feed()).toEqual({ offers: [], ownerVenueUpdates: {} });
  await review(claimId, 1);
  await expect(invoke(upsertVenueOffer, lunch, "bob")).rejects.toThrow(/venue owner/);
  const { offerId } = await invoke<{ offerId: string }>(upsertVenueOffer, lunch);
  await invoke(updateOwnerVenueDetails, { claimId, hoursOverride: "Mon-Fri 11am to 3pm" });
  expect(await feed()).toMatchObject({
    ownerVenueUpdates: { [harbour]: { contactName: "Sam Lee", hoursOverride: "Mon-Fri 11am to 3pm" } },
    offers: [{ id: offerId, venueId: harbour, neighborhood: "Pyrmont", couponCode: "JETTY10" }]
  });

  const secondClaim = await submit(central);
  await review(secondClaim, 0);
  const dinner = { ...lunch, claimId: secondClaim, title: "10% off dinner", couponCode: "DINE10" };
  await expect(invoke(upsertVenueOffer, { ...dinner, offerId })).rejects.toThrow(/not found for this claim/);
  const second = await invoke<{ offerId: string }>(upsertVenueOffer, dinner);
  expect(await feed()).toMatchObject({ offers: expect.arrayContaining([
    expect.objectContaining({ id: offerId, venueId: harbour }),
    expect.objectContaining({ id: second.offerId, venueId: central })
  ]) });

  await invoke(moderateRestaurantClaim, { claimId, status: "rejected" }, "reviewer");
  expect(offers.find(row => row._id === offerId)?.active).toBe(false);
  await expect(invoke(toggleVenueOfferActive, { offerId, active: true })).rejects.toThrow(/verified venue claim/);
  const remaining = await feed();
  expect(remaining).not.toHaveProperty(["ownerVenueUpdates", harbour]);
  expect(remaining).toMatchObject({
    ownerVenueUpdates: { [central]: { contactName: "Alex Lee" } },
    offers: [{ id: second.offerId, venueId: central, neighborhood: "Haymarket", couponCode: "DINE10" }]
  });
});
