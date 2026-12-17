import { afterEach, describe, expect, it, vi } from "vitest";
import { submitClaim } from "../../../convex/social";
import {
  listActiveOffersAndUpdates, toggleVenueOfferActive,
  moderateRestaurantClaim, resubmitClaimCorrection, pendingClaimsForReview,
  reviewPendingClaim, myClaimsAndOffers, updateOwnerVenueDetails
} from "../../../convex/offers";

vi.mock("../../../convex/authHelpers", () => ({
  getActiveAuthUserId: ({ userId }: { userId: string }) => userId
}));
vi.mock("@convex-dev/auth/server", () => ({ getAuthSessionId: vi.fn() }));

const listing = {
  venueId: "community-test",
  ownerEmail: "owner@example.test",
  contactName: "Test Owner",
  venueNotes: "Step-free entrance",
  couponTitle: "",
  couponCode: ""
};
const coupon = { couponTitle: "Test special", couponCode: "TEST143" };
const emptyFeed = { offers: [], ownerVenueUpdates: {} };

type Row = { _id: string } & Record<string, unknown>;
type Table = "restaurantClaims" | "venueOffers";

function fixture() {
  const tables: Record<Table, Row[]> = { restaurantClaims: [], venueOffers: [] };
  const branch = {
    _id: "test", status: "approved", city: "sydney", name: "Fixture Cafe",
    neighborhood: "Test", lat: -33.87, lng: 151.2
  };
  const records = new Map<string, Row>([
    ["test", branch], ["alice", { _id: "alice" }], ["bob", { _id: "bob" }]
  ]);
  const db = {
    normalizeId: (table: string, id: string) =>
      table === "communityVenues" && id === branch._id ? id : null,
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
  return {
    ...tables, branch, invoke, removeOwner: () => records.delete("alice"),
    queue: async (user: string) =>
      (await invoke<{ page: unknown[] } | null>(pendingClaimsForReview, { cursor: null }, user))?.page ?? null,
    snapshot: async () => {
      const { page } = await invoke<{ page: { branchSnapshot: string }[] }>(
        pendingClaimsForReview, { cursor: null }, "reviewer");
      return page[0].branchSnapshot;
    },
    version: () => tables.restaurantClaims[0].updatedAt,
    submit: (changes: Partial<typeof listing> = {}, userId?: string) =>
      invoke<string>(submitClaim, { ...listing, ...changes }, userId),
    review: (claimId: string, status: "verified" | "rejected") =>
      invoke<{ offerId?: string }>(moderateRestaurantClaim, {
        claimId, status, expectedUpdatedAt: records.get(claimId)?.updatedAt
      }),
    feed: () => invoke(listActiveOffersAndUpdates, {})
  };
}

describe("restaurant ownership claims", () => {
  it.each([9, 10])("verifies a claim with %i existing owner offers and respects the account limit", async count => {
    const f = fixture();
    const id = await f.submit(coupon);
    for (let i = 0; i < count; i++) {
      f.venueOffers.push({ _id: "existing" + i, ownerUserId: "alice", active: false });
    }
    f.venueOffers.push({ _id: "other", ownerUserId: "bob" });
    const { offerId } = await f.review(id, "verified");
    expect(f.restaurantClaims[0].status).toBe("verified");
    expect(!!offerId).toBe(count === 9);
    expect(f.venueOffers.filter(row => row.ownerUserId === "alice")).toHaveLength(10);
  });

  it("edits one pending claim in place, including a change of email and removal of a coupon", async () => {
    const f = fixture();
    const id = await f.submit(coupon);
    expect(await f.submit({ ...coupon, contactName: "New Contact" })).toBe(id);
    expect(f.restaurantClaims[0].contactName).toBe("New Contact");
    expect(await f.submit({ ownerEmail: "New@example.test" })).toBe(id);
    expect(f.restaurantClaims).toMatchObject([{
      _id: id, submittedByUserId: "alice", status: "pending",
      ownerEmail: "new@example.test", couponTitle: "", couponCode: ""
    }]);
    expect(f.venueOffers).toEqual([]);
    expect(await f.feed()).toEqual(emptyFeed);
  });

  it("keeps rejected submissions private and blocks retries even under a new email", async () => {
    const f = fixture();
    const id = await f.submit(coupon);
    expect(await f.review(id, "rejected")).toEqual({ updated: true, status: "rejected" });
    await expect(f.submit()).rejects.toThrow(/already been reviewed/);
    await expect(f.submit({ ownerEmail: "other@example.test" })).rejects.toThrow(/reviewed claim/);
    expect(f.restaurantClaims).toMatchObject([{ _id: id, status: "rejected" }]);
    expect(f.venueOffers).toEqual([]);
    expect(await f.feed()).toEqual(emptyFeed);
  });

  it("publishes a verified listing without an offer and blocks reuse of its normalized email", async () => {
    const f = fixture();
    const id = await f.submit();
    expect((await f.review(id, "verified")).offerId).toBeUndefined();
    await expect(f.submit({ ownerEmail: " OWNER@example.test " }, "bob"))
      .rejects.toThrow(/verified claim/);
    expect(f.restaurantClaims).toMatchObject([{
      _id: id, status: "verified", verifiedAt: expect.any(Number), submittedByUserId: "alice"
    }]);
    expect(f.venueOffers).toEqual([]);
    expect(await f.feed()).toMatchObject({
      offers: [],
      ownerVenueUpdates: { [listing.venueId]: { venueNotes: listing.venueNotes } }
    });
  });

  it("keeps the current branch visible beyond 200 earlier verified claims", async () => {
    const f = fixture();
    const id = await f.submit();
    await f.review(id, "verified");
    for (let i = 0; i < 201; i++) {
      f.restaurantClaims.unshift({ _id: "early" + i, city: "sydney", status: "verified", venueId: "other" + i });
    }
    expect(await f.feed()).toMatchObject({
      ownerVenueUpdates: { [listing.venueId]: { venueNotes: listing.venueNotes } }
    });
  });

  it("keeps competing pending claims separate and scopes rejection to the reviewed claim", async () => {
    const f = fixture();
    const alice = await f.submit(coupon);
    const bob = await f.submit({ ...coupon, contactName: "Other Owner" }, "bob");
    expect(bob).not.toBe(alice);
    const { offerId } = await f.review(alice, "verified");
    await f.review(bob, "rejected");
    expect(f.restaurantClaims).toMatchObject([
      { _id: alice, submittedByUserId: "alice", status: "verified" },
      { _id: bob, submittedByUserId: "bob", status: "rejected" }
    ]);
    expect(f.venueOffers).toMatchObject([{ claimId: alice, active: true }]);
    expect(await f.feed()).toMatchObject({ offers: [{ id: offerId }] });
  });

  it("requires a current timestamp for internal approval and never revives a rejected claim", async () => {
    const f = fixture();
    const claimId = await f.submit();
    const stale = f.version();
    await f.submit(coupon);
    const approve = (args = {}) => f.invoke(moderateRestaurantClaim, { claimId, status: "verified", ...args });
    await expect(approve()).rejects.toThrow(/expectedUpdatedAt/);
    await expect(approve({ expectedUpdatedAt: stale })).rejects.toThrow(/changed/);
    expect(f.restaurantClaims[0].status).toBe("pending");
    expect(f.venueOffers).toHaveLength(0);
    const current = f.version();
    const result = await approve({ expectedUpdatedAt: current });
    expect(await approve({ expectedUpdatedAt: current })).toEqual(result);
    expect(await approve()).toEqual(result);
    await f.review(claimId, "rejected");
    await expect(approve({ expectedUpdatedAt: f.version() })).rejects.toThrow(/Rejected/);
    expect(await f.feed()).toEqual(emptyFeed);
  });

  it("reuses the approved offer on repeat approval and withdraws it on rejection", async () => {
    const f = fixture();
    const id = await f.submit(coupon);
    expect(await f.feed()).toEqual(emptyFeed);
    const { offerId } = await f.review(id, "verified");
    expect(offerId).toBeDefined();
    expect((await f.review(id, "verified")).offerId).toBe(offerId);
    expect(f.venueOffers).toMatchObject([{
      _id: offerId, claimId: id, ownerUserId: "alice", active: true,
      couponCode: coupon.couponCode, broadcastCount: 0
    }]);
    expect(await f.feed()).toMatchObject({ offers: [{ id: offerId, venueId: listing.venueId }] });
    await f.review(id, "rejected");
    expect(f.restaurantClaims.find(row => row._id === id)?.verifiedAt).toBeUndefined();
    await expect(f.invoke(toggleVenueOfferActive, { offerId, active: true })).rejects.toThrow(/verified venue claim/);
    expect(f.venueOffers[0].active).toBe(false);
    expect(await f.feed()).toEqual(emptyFeed);
  });
});

describe("claim corrections", () => {
  afterEach(() => vi.unstubAllEnvs());
  const evidence = {
    revision: 0, topic: "Branch name or address", address: "10 Test St",
    role: "Manager", source: "https://example.test/branch", date: "2025-02-28"
  };

  it("pages across first submissions and corrections without processing earlier claims", async () => {
    vi.stubEnv("CLAIM_REVIEWER_USER_IDS", "reviewer");
    const f = fixture();
    const claimId = await f.submit();
    await f.review(claimId, "rejected");
    await f.invoke(resubmitClaimCorrection, { claimId, ...evidence });
    f.restaurantClaims.unshift(...Array.from({ length: 31 }, (_, i) => ({
      ...listing, _id: String(i), submittedByUserId: "bob", status: "pending", createdAt: i
    })));
    const page = (cursor: string | null) => f.invoke<{ page: Row[]; nextCursor: string | null }>(
      pendingClaimsForReview, { cursor }, "reviewer");
    const first = await page(null);
    expect(first.page).toHaveLength(30);
    expect(first.nextCursor).toBeTruthy();
    expect(await page(first.nextCursor)).toMatchObject({
      page: [{ claimId: "30", revision: 0 }, { claimId, revision: 1 }], nextCursor: null
    });
  });

  it("invalidates each stale decision even when all edits share a millisecond", async () => {
    vi.stubEnv("CLAIM_REVIEWER_USER_IDS", "reviewer");
    const clock = vi.spyOn(Date, "now").mockReturnValue(Date.now());
    try {
      const f = fixture();
      const claimId = await f.submit();
      const edits = [
        () => f.submit(coupon),
        () => f.submit({ ownerEmail: "new@example.test" }),
        () => f.invoke(updateOwnerVenueDetails, { claimId, venueNotes: "Updated entrance" })
      ];
      for (const edit of edits) {
        const decision = { claimId, branchSnapshot: await f.snapshot(), updatedAt: f.version(), revision: 0, authorityConfirmed: true, status: "verified" };
        await edit();
        await expect(f.invoke(reviewPendingClaim, decision, "reviewer")).rejects.toThrow(/changed/);
        expect(await f.feed()).toEqual(emptyFeed);
      }
    } finally {
      clock.mockRestore();
    }
  });

  it.each([{ name: "Other Cafe" }, { neighborhood: "West" }, { lat: -33.88 }, { lng: 151.21 }])(
    "invalidates both decisions after a same-city branch change %j", async change => {
      vi.stubEnv("CLAIM_REVIEWER_USER_IDS", "reviewer");
      const f = fixture();
      const claimId = await f.submit(coupon);
      const decision = { claimId, branchSnapshot: await f.snapshot(), updatedAt: f.version(), revision: 0 };
      Object.assign(f.branch, change);
      for (const status of ["verified", "rejected"]) {
        await expect(f.invoke(reviewPendingClaim, { ...decision, status, reason: evidence.topic }, "reviewer"))
          .rejects.toThrow(/Branch changed/);
      }
      expect(f.restaurantClaims[0].reviewedBy).toBeUndefined();
      expect(f.venueOffers).toHaveLength(0);
      await f.invoke(reviewPendingClaim, {
        ...decision, branchSnapshot: await f.snapshot(), authorityConfirmed: true, status: "verified"
      }, "reviewer");
      expect(f.venueOffers[0]).toMatchObject({
        venueName: f.branch.name, neighborhood: f.branch.neighborhood, lat: f.branch.lat, lng: f.branch.lng
      });
    }
  );

  it("allows rejection only when the claimant disappears after loading the queue", async () => {
    vi.stubEnv("CLAIM_REVIEWER_USER_IDS", "reviewer");
    const f = fixture();
    const claimId = await f.submit(coupon);
    const decision = { claimId, branchSnapshot: await f.snapshot(), updatedAt: f.version(), revision: 0, authorityConfirmed: true, status: "verified" };
    expect(await f.queue("reviewer")).toMatchObject([{ branchUnavailable: false }]);
    f.removeOwner();
    expect(await f.queue("reviewer")).toMatchObject([{ branchUnavailable: true }]);
    await expect(f.invoke(reviewPendingClaim, decision, "reviewer")).rejects.toThrow(/account/);
    await expect(f.review(claimId, "verified")).rejects.toThrow(/account/);
    await f.invoke(reviewPendingClaim, { ...decision, branchSnapshot: await f.snapshot(), status: "rejected", reason: evidence.topic }, "reviewer");
    expect(f.restaurantClaims[0].status).toBe("rejected");
    expect(await f.feed()).toEqual(emptyFeed);
  });

  it("blocks owner edits after the verified venue is removed", async () => {
    const f = fixture();
    const claimId = await f.submit();
    await f.review(claimId, "verified");
    f.branch.status = "rejected";
    await expect(f.invoke(updateOwnerVenueDetails, { claimId, venueNotes: "New" })).rejects.toThrow(/Venue not found/);
    expect(f.restaurantClaims[0].venueNotes).toBe(listing.venueNotes);
  });

  it("requires an independent current decision on an editable first submission", async () => {
    vi.stubEnv("CLAIM_REVIEWER_USER_IDS", "alice, reviewer");
    const f = fixture();
    const claimId = await f.submit(coupon);
    const decision = { claimId, branchSnapshot: await f.snapshot(), updatedAt: f.version(), revision: 0, authorityConfirmed: true, status: "verified" };
    const review = (changes = {}, user = "reviewer") =>
      f.invoke(reviewPendingClaim, { ...decision, ...changes }, user);
    expect(await f.queue("alice")).toEqual([]);
    expect(await f.queue("reviewer")).toMatchObject([{ claimId, revision: 0, ...coupon }]);
    for (const user of ["", "alice", "bob"]) await expect(review({}, user)).rejects.toThrow();
    await expect(review({ status: "rejected" })).rejects.toThrow(/reason/);
    await expect(review({ revision: 1 })).rejects.toThrow();
    await expect(review({ authorityConfirmed: false })).rejects.toThrow(/authority/);
    await expect(review({ authorityConfirmed: undefined })).rejects.toThrow(/authority/);
    f.restaurantClaims[0].updatedAt = Number(decision.updatedAt) + 1;
    await expect(review()).rejects.toThrow(/changed/);
    expect(await f.feed()).toEqual(emptyFeed);
    await review({ updatedAt: f.version() });
    expect(f.restaurantClaims[0]).toMatchObject({ reviewedBy: "reviewer", status: "verified" });
    expect(f.venueOffers).toMatchObject([{ active: true, broadcastCount: 0 }]);
    await expect(review({ updatedAt: f.version() })).rejects.toThrow();
  });

  it("publishes the corrected listing only after review and lets the owner maintain it", async () => {
    vi.stubEnv("CLAIM_REVIEWER_USER_IDS", "reviewer");
    const f = fixture();
    const claimId = await f.submit();
    const mine = () => f.invoke(myClaimsAndOffers, {});
    const queue = () => f.queue("reviewer");
    expect(await mine()).toMatchObject({ claims: [{ id: claimId, status: "pending" }] });
    await f.invoke(reviewPendingClaim, {
      claimId, branchSnapshot: await f.snapshot(), updatedAt: f.version(), revision: 0, status: "rejected", reason: "Manager or work email"
    }, "reviewer");
    expect(await mine()).toMatchObject({ claims: [{ id: claimId, status: "rejected" }] });
    expect(await f.feed()).toEqual(emptyFeed);
    const contact = { contactName: "New Manager", ownerEmail: "manager@example.test" };
    await f.invoke(resubmitClaimCorrection, {
      claimId, ...evidence, topic: "Manager or work email", ...contact
    });
    expect(await queue()).toMatchObject([{
      claimId, revision: 1, ...contact, venueName: f.branch.name, neighborhood: f.branch.neighborhood,
      city: f.branch.city, branchUnavailable: false, venueNotes: listing.venueNotes
    }]);
    expect(await f.feed()).toEqual(emptyFeed);
    await f.invoke(reviewPendingClaim, { claimId, branchSnapshot: await f.snapshot(), updatedAt: f.version(), revision: 1, authorityConfirmed: true, status: "verified" }, "reviewer");
    expect(await queue()).toEqual([]);
    expect(await mine()).toMatchObject({
      claims: [{ id: claimId, status: "verified", correctionRevision: 1, ...contact }], offers: []
    });
    const published = {
      venueId: listing.venueId, contactName: contact.contactName, venueNotes: listing.venueNotes,
      verifiedAt: expect.any(Number)
    };
    expect(await f.feed()).toEqual({ offers: [], ownerVenueUpdates: { [listing.venueId]: published } });
    expect(await f.invoke(listActiveOffersAndUpdates, { city: "melbourne" })).toEqual(emptyFeed);
    const edits = { venueNotes: "Ramp on Test Street", hoursOverride: "Daily 9am to 5pm" };
    await expect(f.invoke(updateOwnerVenueDetails, { claimId, ...edits }, "bob")).rejects.toThrow(/owner/);
    await f.invoke(updateOwnerVenueDetails, { claimId, ...edits });
    expect(await f.feed()).toEqual({
      offers: [], ownerVenueUpdates: { [listing.venueId]: { ...published, ...edits } }
    });
  });

  it("keeps a removed branch in the queue for rejection only", async () => {
    vi.stubEnv("CLAIM_REVIEWER_USER_IDS", "reviewer");
    const f = fixture();
    const claimId = await f.submit();
    await f.review(claimId, "rejected");
    await f.invoke(resubmitClaimCorrection, { claimId, ...evidence });
    f.branch.status = "rejected";
    expect(await f.queue("reviewer")).toMatchObject([
      { claimId, branchUnavailable: true }
    ]);
    await expect(f.invoke(reviewPendingClaim, {
      claimId, branchSnapshot: await f.snapshot(), updatedAt: f.version(), revision: 1, authorityConfirmed: true, status: "verified"
    }, "reviewer")).rejects.toThrow(/Venue not found/);
    expect(f.restaurantClaims[0].status).toBe("pending");
    await f.invoke(reviewPendingClaim, {
      claimId, branchSnapshot: await f.snapshot(), updatedAt: f.version(), revision: 1, status: "rejected", reason: evidence.topic
    }, "reviewer");
    expect(await f.feed()).toEqual(emptyFeed);
  });

  it("requires the original active owner, fresh evidence and a rejected branch", async () => {
    const f = fixture();
    const claimId = await f.submit();
    const args = { claimId, ...evidence };
    await expect(f.invoke(resubmitClaimCorrection, args)).rejects.toThrow();
    await f.review(claimId, "rejected");
    for (const user of ["", "bob"]) {
      await expect(f.invoke(resubmitClaimCorrection, args, user)).rejects.toThrow();
    }
    for (const change of [{ source: "https://localhost/" }, { date: "2025-02-30" },
      { address: "test@private.test" }, { role: "Reviewer" }, { revision: 1 }]) {
      await expect(f.invoke(resubmitClaimCorrection, { ...args, ...change })).rejects.toThrow();
    }
    expect(f.restaurantClaims[0].status).toBe("rejected");
    const other = await f.submit({ ownerEmail: "bob@example.test" }, "bob");
    await f.review(other, "verified");
    await expect(f.invoke(resubmitClaimCorrection, args)).rejects.toThrow(/unavailable/);
  });

  it("filters before limiting and validates replacement contacts without transferring ownership", async () => {
    vi.stubEnv("CLAIM_REVIEWER_USER_IDS", "reviewer");
    const f = fixture();
    const claimId = await f.submit();
    await f.review(claimId, "rejected");
    const args = { claimId, ...evidence, topic: "Manager or work email", contactName: "New Manager" };
    await expect(f.invoke(resubmitClaimCorrection, args)).rejects.toThrow();
    await expect(f.invoke(resubmitClaimCorrection, { ...args, ownerEmail: "invalid" })).rejects.toThrow();
    await f.invoke(resubmitClaimCorrection, { ...args, ownerEmail: "NEW@example.test" });
    expect(f.restaurantClaims[0]).toMatchObject({ submittedByUserId: "alice", ownerEmail: "new@example.test" });
    f.restaurantClaims.unshift(...Array.from({ length: 31 }, (_, i) => ({
      ...f.restaurantClaims[0], _id: String(i), submittedByUserId: "reviewer"
    })));
    expect(await f.queue("reviewer")).toMatchObject([
      { claimId, contactName: "New Manager", ownerEmail: "new@example.test" }
    ]);
  });

  it("locks the original row pending an independent, revision-specific review", async () => {
    vi.stubEnv("CLAIM_REVIEWER_USER_IDS", "alice, reviewer");
    const f = fixture();
    const claimId = await f.submit(coupon);
    await f.review(claimId, "rejected");
    const args = { claimId, ...evidence };
    await f.invoke(resubmitClaimCorrection, args);
    expect(f.restaurantClaims).toMatchObject([{ status: "pending", correctionRevision: 1 }]);
    await expect(f.invoke(resubmitClaimCorrection, args)).rejects.toThrow();
    await expect(f.submit()).rejects.toThrow(/awaiting/);
    await expect(f.submit({ ownerEmail: "new@example.test" })).rejects.toThrow(/awaiting/);
    await expect(f.invoke(updateOwnerVenueDetails, { claimId })).rejects.toThrow(/awaiting/);
    await expect(f.review(claimId, "verified")).rejects.toThrow(/workflow/);
    expect(await f.feed()).toEqual(emptyFeed);
    expect(await f.queue("bob")).toBeNull();
    expect(await f.queue("alice")).toEqual([]);
    expect(await f.queue("reviewer")).toMatchObject([
      { claimId, revision: 1, evidence: { address: evidence.address } }
    ]);
    const decision = { claimId, branchSnapshot: await f.snapshot(), updatedAt: f.version(), revision: 1, authorityConfirmed: true, status: "verified" };
    for (const user of ["", "bob", "alice"]) {
      await expect(f.invoke(reviewPendingClaim, decision, user)).rejects.toThrow();
    }
    await f.invoke(reviewPendingClaim, { ...decision, status: "rejected", reason: evidence.topic }, "reviewer");
    expect(await f.invoke(myClaimsAndOffers, {})).toMatchObject({ claims: [{ reviewReason: evidence.topic }] });
    expect(await f.invoke(myClaimsAndOffers, {}, "bob")).toMatchObject({ claims: [] });
    await expect(f.invoke(resubmitClaimCorrection, { ...args, revision: 1 })).rejects.toThrow(/updated evidence/);
    await f.invoke(resubmitClaimCorrection, { ...args, revision: 1, address: "20 Test St" });
    await expect(f.invoke(reviewPendingClaim, decision, "reviewer")).rejects.toThrow();
    expect(f.venueOffers).toEqual([]);
    await f.invoke(reviewPendingClaim, { ...decision, updatedAt: f.version(), revision: 2 }, "reviewer");
    expect(f.restaurantClaims).toMatchObject([{ status: "verified", reviewedBy: "reviewer" }]);
    expect(f.venueOffers).toMatchObject([{ active: true, broadcastCount: 0 }]);
    expect(await f.queue("reviewer")).toEqual([]);
  });
});
