import { afterEach, expect, it, vi } from "vitest";
import { decide, ingest, pending } from "../../../convex/reviewLab";

vi.mock("../../../convex/authHelpers", () => ({ getActiveAuthUserId: async () => "moderator" }));
vi.mock("../../../convex/_generated/server", () => ({
  query: (spec: {handler: unknown}) => spec.handler,
  mutation: (spec: {handler: unknown}) => spec.handler
}));

afterEach(() => vi.unstubAllEnvs());

// The mocked Convex wrappers above expose the handler directly.
type MockHandler = (ctx: object, args?: object) => Promise<unknown>;
function fixture() {
  const row = { state: "pending", note: "private", content: "private", author: "Pat",
    url: "https://example.org/post", disclosure_signal: false };
  const take = vi.fn().mockResolvedValue([]);
  const query = () => ({ withIndex: () => ({ order: () => ({take}), first: async () => null }) });
  const db = { query, take, get: async () => row, patch: vi.fn(), insert: vi.fn() };
  const decision = (args = {}) => (decide as unknown as MockHandler)({db},
    { id: "row", venueId: "single-o", dishes: ["Laksa"], reject: false, ...args });
  return {db, decision, row};
}

it("defaults to no access for signed-in users", async () => {
  vi.stubEnv("REVIEW_MODERATOR_IDS", "");
  expect(await (pending as unknown as MockHandler)({})).toBeNull();
  await expect(fixture().decision()).rejects.toThrow("Moderator");
});

it("publishes only selected fields and prevents repeat decisions", async () => {
  vi.stubEnv("REVIEW_MODERATOR_IDS", "moderator");
  const {db, decision, row} = fixture();
  await decision();
  expect(db.insert).toHaveBeenCalledWith("approvedMentions", {
    venueId: "single-o", city: "sydney", author: "Pat", url: row.url,
    dishes: ["Laksa"], sponsored: false, publishedMs: 0
  });
  row.state = "approved";
  await expect(decision()).rejects.toThrow("already handled");
});

it("never publishes unknown branches or rejections", async () => {
  vi.stubEnv("REVIEW_MODERATOR_IDS", "moderator");
  const {db, decision} = fixture();
  await expect(decision({venueId:"unknown"})).rejects.toThrow("known venue");
  await decision({reject:true});
  expect(db.insert).not.toHaveBeenCalled();
  expect(db.patch).toHaveBeenCalledWith("row", {state:"rejected", moderator:"moderator"});
});

const newVenue = {
  name: "Test Ramen House", address: "10 Example Street", neighborhood: "Sydney",
  city: "sydney", cuisine: "Japanese", lat: -33.87, lng: 151.20, verified: true, price: "$$"
};

it("stages unknown names privately on import", async () => {
  vi.stubEnv("REVIEW_MODERATOR_IDS", "moderator");
  const {db, row} = fixture();
  await (ingest as unknown as MockHandler)({db}, {rows: [{...row, candidates: [], city:"sydney",
    dishes: [], venueHints: [newVenue.name]}]});
  expect(db.insert).toHaveBeenCalledWith("reviewQueue", expect.objectContaining({
    venueDraft: {name:newVenue.name, city:"sydney"}, state:"pending"
  }));
  expect(db.insert).toHaveBeenCalledTimes(1);
});

it("requires local coordinates and links the review to a newly approved venue", async () => {
  vi.stubEnv("REVIEW_MODERATOR_IDS", "moderator");
  const {db, decision} = fixture();
  await expect(decision({venueId:undefined, newVenue:{...newVenue, lat:0}})).rejects.toThrow("location");
  expect(db.insert).not.toHaveBeenCalled();
  db.insert.mockResolvedValueOnce("newid");
  await decision({venueId:undefined, newVenue});
  expect(db.insert).toHaveBeenCalledWith("communityVenues", expect.objectContaining({
    status:"approved", name:newVenue.name, submittedByUserId:"moderator"
  }));
  expect(db.insert).toHaveBeenCalledWith("approvedMentions", expect.objectContaining({
    venueId:"community-newid", venueName:newVenue.name
  }));
});

it("reuses a nearby community record when the same restaurant is reviewed again", async () => {
  vi.stubEnv("REVIEW_MODERATOR_IDS", "moderator");
  const {db, decision} = fixture();
  db.take.mockResolvedValue([{...newVenue, _id:"existing", name:"test ramen house"}]);
  await decision({venueId:undefined, newVenue});
  expect(db.insert).toHaveBeenCalledTimes(1);
  expect(db.insert).toHaveBeenCalledWith("approvedMentions", expect.objectContaining({venueId:"community-existing"}));
});
