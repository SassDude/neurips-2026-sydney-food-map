import { afterEach, expect, it, vi } from "vitest";
import { decide, ingest, pending } from "../../../convex/reviewLab";

vi.mock("../../../convex/authHelpers", () => ({ getActiveAuthUserId: async () => "moderator" }));
vi.mock("../../../convex/_generated/server", () => ({
  internalQuery: (spec: {handler: unknown}) => spec.handler,
  internalMutation: (spec: {handler: unknown}) => spec.handler,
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

import { importDiscovery } from "../../../convex/reviewLab";

function evidenceFor(branch: string) {
  const quote = branch + " 10 Sample Street now open";
  return [
    {kind:"official", url:"https://example.com/visit", quote},
    {kind:"address", url:"https://example.com/visit", quote},
    {kind:"operating", url:"https://example.com/visit", quote, asOf:new Date().toISOString()},
    {kind:"independent", url:"https://broadsheet.com.au/story", quote:"Dining at " + branch}
  ];
}

const known = {
  city: "melbourne", author: "@girlaboutmelb", url: "https://www.youtube.com/watch?v=KLuge6xhfxU",
  note: "Sangaweech on Lygon Street in Carlton", content: "", publishedAt: new Date().toISOString(),
  evidence:evidenceFor("Sangaweech in Carlton"), candidates: ["melbourne:sangaweech"], dishes: [], venueHints: [], disclosure_signal: false
};

function runDiscovery(rows: object[], preview = false, prior?: object) {
  vi.stubEnv("REVIEW_AUTO_APPROVE", "1");
  const {db} = fixture();
  db.query = () => ({withIndex: () => ({
    first: async () => prior ?? null, take: async () => [], order: () => ({take:db.take})
  })}) as ReturnType<typeof db.query>;
  db.insert.mockResolvedValue("id");
  const result = (importDiscovery as unknown as MockHandler)({db}, {rows, preview});
  return {db, result};
}

it("previews without writes, then automatically approves specific catalog branches", async () => {
  const preview = runDiscovery([known], true);
  expect(await preview.result).toMatchObject({approved:1});
  expect(preview.db.insert).not.toHaveBeenCalled();
  const run = runDiscovery([known]);
  expect(await run.result).toMatchObject({added:1, approved:1, created:0});
  expect(run.db.insert).toHaveBeenCalledWith("approvedMentions", expect.objectContaining({venueId:"sangaweech", dishes:[]}));
});

it("keeps promotional, ambiguous, stale and weak matches pending", async () => {
  const changes = [{disclosure_signal:true}, {note:"Sangaweech owners in Carlton"},
    {note:"Sangaweech is closing in Carlton"}, {publishedAt:""}, {publishedAt:"2005-02-01",evidence:known.evidence.slice(0,2)},
    {note:"Sangaweech in Melbourne"}, {author:""}, {candidates:["melbourne:sangaweech","other"]}];
  const run = runDiscovery(changes.map(change => ({...known,...change})));
  expect(await run.result).toMatchObject({approved:0, added:changes.length});
  expect(run.db.patch).not.toHaveBeenCalled();
});

it("respects prior moderator decisions", async () => {
  for (const state of ["approved","rejected"]) {
    const run = runDiscovery([known], false, {...known,state});
    expect(await run.result).toMatchObject({approved:0, skipped:1});
    expect(run.db.insert).not.toHaveBeenCalled();
  }
});

it("requires an independent branch record for new venues", async () => {
  const row = {...known, evidence:evidenceFor("Example Noodles in Manly"), city:"sydney", candidates:[], venueHints:["Example Noodles"], note:"Example Noodles in Manly"};
  const place = {name:"Example Noodles", neighborhood:"Manly", address:"10 Sample Street",
    lat:-33.798, lng:151.285, cuisine:"noodles", osm:"node/123"};
  const run = runDiscovery([row, {...row,place:{...place,lat:0}}, {...row,place}]);
  expect(await run.result).toMatchObject({approved:1,created:1});
  expect(run.db.insert).toHaveBeenCalledWith("communityVenues",expect.objectContaining({status:"approved",name:place.name}));
});

it("keeps old reviews eligible only with recent corroboration", async () => {
  const old = {...known, publishedAt:"2019-01-01"};
  const result = await runDiscovery([old, {...old, evidence:[]}, {...known, evidence:[]}]).result;
  expect(result).toMatchObject({approved:1,reviewed:3});
});

it("archives clearly irrelevant coverage but never on model advice alone", async () => {
  const run = runDiscovery([{...known, candidates:[], note:"Christmas tree in Melbourne"},
    {...known, evidence:[], aiLabel:"unrelated"}]);
  expect(await run.result).toMatchObject({archived:1,approved:0});
});

it("supports independent section keys for guide venues", async () => {
  const row = {...known, parentUrl:"https://news.google.com/story", evidence:[]};
  const run = runDiscovery(["0123456789abcdef","123456789abcdef0"].map(section=>({...row,section})));
  await run.result;
  const keys = run.db.insert.mock.calls.map(args => args[1].key);
  expect(new Set(keys).size).toBe(2);
});

it("protects manual decisions and withdraws the linked automatic mention", async () => {
  vi.stubEnv("REVIEW_MODERATOR_IDS","moderator");
  const {reopen} = await import("../../../convex/reviewLab");
  const row = {...known, state:"approved", automatic:"evidence-v2", mentionId:"mention"};
  const db = {get:async(id:string)=>id==="mention"?{_id:id,url:known.url}:row,delete:vi.fn(),patch:vi.fn()};
  const call = reopen as unknown as MockHandler;
  await call({db},{id:"entry"});
  expect(db.delete).toHaveBeenCalledWith("mention");
  expect(db.patch).toHaveBeenCalledWith("entry",expect.objectContaining({state:"pending",moderator:"moderator"}));
  await expect(call({db:{...db,get:async()=>({...row,moderator:"moderator"})}},{id:"entry"})).rejects.toThrow();
});
