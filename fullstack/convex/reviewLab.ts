import { cleanBoundedText, isValidCommunityCoords, sanitizeCommunitySourceUrl } from "./validation";
import { v, type Infer } from "convex/values";
import { mutation, query, internalMutation, type MutationCtx } from "./_generated/server";
import { getActiveAuthUserId, type AuthDbCtx } from "./authHelpers";
import { VENUE_GEO_INDEX } from "./venueGeoIndex";
import { consensus, reviewFields, sourceKey } from "./reviewSignals";

async function moderator(ctx: AuthDbCtx) {
  const user = await getActiveAuthUserId(ctx);
  const ids = (process.env.REVIEW_MODERATOR_IDS ?? "").split(",").map(id => id.trim());
  return user && ids.includes(user) ? user : null;
}

function bounded(values: string[]) {
  if (values.length > 30 || values.some(s => s.length > 160)) throw new Error("Invalid review labels");
  return [...new Set(values.map(s => s.trim()).filter(Boolean))];
}

export const pending = query({
  args: {},
  handler: async ctx => {
    if (!(await moderator(ctx))) return null;
    return ctx.db.query("reviewQueue").withIndex("by_state_priority", q => q.eq("state", "pending")).order("desc").take(50);
  }
});

const incoming = { ...reviewFields, city: v.optional(v.string()) };
const place = v.object({
  name: v.string(), neighborhood: v.string(), cuisine: v.string(), address: v.string(),
  lat: v.number(), lng: v.number(), osm: v.string()
});
const automaticRow = v.object({ ...incoming, place: v.optional(place) });
type Row = Infer<typeof automaticRow>;

function stageRow(row: Omit<Row, "place">) {
  if (row.author.length > 160 || row.note.length > 6000 || row.content.length > 6000 ||
      (row.publishedAt?.length ?? 0) > 64) throw new Error("Review too long");
  for (const labels of [row.candidates, row.dishes, row.venueHints, row.recommendedDishes ?? []]) bounded(labels);
  const city = row.city === "sydney" || row.city === "melbourne" ? row.city : "";
  const hint = bounded(row.venueHints).find(name => name.length >= 2 && name.length <= 90);
  const venueDraft = !row.candidates.length && hint ? { name: hint, city } : undefined;
  return { ...row, city, venueDraft, key: sourceKey(row.url), priority: row.candidates.length ? 2 : venueDraft ? 1 : 0 };
}

export const ingest = mutation({
  args: { rows: v.array(v.object(incoming)) },
  handler: async (ctx, { rows }) => {
    if (!(await moderator(ctx))) throw new Error("Moderator access required");
    if (rows.length > 25) throw new Error("Import up to 25 reviews at once");
    let added = 0;
    for (const row of rows) {
      const key = sourceKey(row.url);
      if (await ctx.db.query("reviewQueue").withIndex("by_key", q => q.eq("key", key)).first()) continue;
      await ctx.db.insert("reviewQueue", { ...stageRow(row), state: "pending" });
      added++;
    }
    return added;
  }
});

export const decide = mutation({
  args: { id: v.id("reviewQueue"), venueId: v.optional(v.string()), reject: v.boolean(),
    newVenue: v.optional(v.object({
      name: v.string(), city: v.union(v.literal("sydney"), v.literal("melbourne")),
      neighborhood: v.string(), cuisine: v.string(), address: v.string(),
      lat: v.number(), lng: v.number(), verified: v.literal(true),
      price: v.union(v.literal("$"), v.literal("$$"), v.literal("$$$"), v.literal("$$$$"))
    })),
    dishes: v.array(v.string()), author: v.optional(v.string()) },
  handler: async (ctx, args) => {
    const user = await moderator(ctx);
    if (!user) throw new Error("Moderator access required");
    const row = await ctx.db.get(args.id);
    if (!row || row.state !== "pending") throw new Error("Review already handled");
    if (!args.reject) {
      let venueId = args.venueId ?? "";
      let city: string;
      let venueName: string | undefined;
      if (args.newVenue) {
        if (venueId) throw new Error("Choose one branch");
        const details = args.newVenue;
        city = details.city;
        const {lat, lng, price} = details;
        if (!isValidCommunityCoords(city, lat, lng)) throw new Error("Check the location");
        const name = cleanBoundedText(details.name, 90, "Restaurant", 2);
        const neighborhood = cleanBoundedText(details.neighborhood, 60, "Suburb", 2);
        const address = cleanBoundedText(details.address, 140, "Address", 5);
        const cuisine = cleanBoundedText(details.cuisine, 50, "Cuisine", 2);
        // Read the same approved records the atlas shows. Convex serializes concurrent inserts.
        const existing = await ctx.db.query("communityVenues")
          .withIndex("by_city_status_created", q => q.eq("city", city).eq("status", "approved"))
          .order("desc").take(100);
        const normalized = (s: string) => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
        const nearby = (v: { name: string; lat: number; lng: number }) =>
          normalized(v.name) === normalized(name) && Math.hypot(v.lat - lat, v.lng - lng) < 0.001;
        const catalog = Object.entries(VENUE_GEO_INDEX).find(([, v]) => v.city === city && nearby(v));
        const duplicate = existing.find(v => nearby(v) ||
          (normalized(v.name) === normalized(name) && normalized(v.address) === normalized(address)));
        if (catalog) {
          venueId = catalog[0];
        } else if (duplicate) {
          venueId = "community-" + duplicate._id;
          venueName = duplicate.name;
        } else {
          const id = await ctx.db.insert("communityVenues", {
            city, name, neighborhood, address, cuisine, lat, lng, price,
            sourceUrl: sanitizeCommunitySourceUrl(row.url), status: "approved",
            tips: "See the original review for details.",
            submittedByUserId: user, submittedByName: "WheresGood", createdAt: Date.now()
          });
          venueId = "community-" + id;
          venueName = name;
        }
      } else if (venueId.startsWith("community-")) {
        const id = ctx.db.normalizeId("communityVenues", venueId.slice("community-".length));
        const community = id && await ctx.db.get(id);
        if (!community || community.status !== "approved") throw new Error("Select a known venue");
        city = community.city;
        venueName = community.name;
      } else {
        if (!Object.prototype.hasOwnProperty.call(VENUE_GEO_INDEX, venueId)) throw new Error("Select a known venue");
        city = VENUE_GEO_INDEX[venueId].city;
      }
      const author = (args.author ?? row.author).trim();
      if (!author || author.length > 160) throw new Error("Credit the original author");
      const publishedMs = Date.parse(row.publishedAt ?? "");
      await ctx.db.insert("approvedMentions", {
        venueId, city, ...(venueName && {venueName}), author, url: row.url,
        dishes: bounded(args.dishes), sponsored: row.disclosure_signal,
        publishedMs: Number.isFinite(publishedMs) ? publishedMs : 0
      });
    }
    await ctx.db.patch(args.id, { state: args.reject ? "rejected" : "approved", moderator: user });
  }
});

export const published = query({
  args: { venueId: v.string() },
  handler: async (ctx, {venueId}) => {
    const rows = await ctx.db.query("approvedMentions").withIndex("by_venue", q => q.eq("venueId", venueId))
      .order("desc").take(100);
    return { dishes: consensus(rows), sources: rows.slice(0, 10) };
  }
});

const normalize = (text: string) => text.normalize("NFKC").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const contains = (text: string, term: string) => (" " + normalize(text) + " ").includes(" " + normalize(term) + " ");
const publishers = new Set(["broadsheet", "the age", "smh com au", "the sydney morning herald",
  "urban list", "time out", "good food", "secret sydney", "secret melbourne", "concrete playground"]);

function reliable(row: Row, now: number) {
  const age = now - Date.parse(row.publishedAt ?? "");
  if (!(age >= 0 && age < 90 * 86400000) || row.disclosure_signal ||
      !row.author.trim() || !["sydney", "melbourne"].includes(row.city ?? "")) return false;
  const url = new URL(row.url);
  const channel = url.hostname === "www.youtube.com" && /^youtube:/.test(sourceKey(row.url)) &&
    /^@[a-z0-9_.-]+$/i.test(row.author);
  const editorial = (url.hostname === "news.google.com" && publishers.has(normalize(row.author))) ||
    /^(?:secretsydney\.com|secretmelbourne\.com|concreteplayground\.com|sitchu\.com\.au|www\.(?:smh|theage)\.com\.au)$/.test(url.hostname);
  if (!channel && !editorial) return false;
  return !/\b(?:closed?|closes|closing|closure|relocated?|moving|owners?|former|sponsored|gifted|invited|partnership|roundup|permanently|shuts?|bankrupt|coming soon|will open|opening soon|top \d+)\b|#ad\b/i.test(row.note + " " + row.content);
}

function identifies(row: Row, name: string, suburb: string) {
  if (normalize(name).length < 6 || normalize(suburb).length < 3 ||
      ["sydney", "melbourne", "cbd"].includes(normalize(suburb))) return false;
  return row.note.split(/[.!?\n]/).some(line =>
    line.length <= 320 && contains(line, name) && contains(line, suburb));
}

async function approval(ctx: MutationCtx, row: Row, now: number) {
  if (!reliable(row, now)) return;
  const catalog = Object.entries(VENUE_GEO_INDEX).filter(([,v]) => v.city === row.city);
  if (row.candidates.length) {
    if (row.candidates.length !== 1) return;
    const matches = catalog.filter(([,v]) => identifies(row, v.name, v.neighborhood));
    if (matches.length === 1 && row.candidates[0] === row.city + ":" + matches[0][0]) {
      return { id: matches[0][0], reason: "catalog-name-suburb-v1" };
    }
    return;
  }
  const p = row.place;
  if (!p || row.venueHints.length !== 1 || p.name !== row.venueHints[0] ||
      !identifies(row, p.name, p.neighborhood) || !isValidCommunityCoords(row.city!, p.lat, p.lng) ||
      !/^(node|way|relation)\/\d+$/.test(p.osm) || !/^\d/.test(p.address) ||
      p.address.length < 6 || p.address.length > 140 || p.name.length > 90 ||
      !p.cuisine.trim() || p.cuisine.length > 50 || p.neighborhood.length > 60) return;
  // Never recreate a previously submitted or rejected branch, or a nearby catalog alias.
  const conflicts = (v: {name: string; lat: number; lng: number}) =>
    normalize(v.name) === normalize(p.name) || Math.hypot(v.lat - p.lat, v.lng - p.lng) < 0.0005;
  if (catalog.some(([,v]) => conflicts(v))) return;
  const city = row.city!;
  const community = await ctx.db.query("communityVenues")
    .withIndex("by_city_created", q => q.eq("city", city)).take(501);
  if (community.length > 500 || community.some(conflicts)) return;
  return { place: p, reason: "osm-name-suburb-v1:" + p.osm };
}

export const importDiscovery = internalMutation({
  args: { rows: v.array(automaticRow), preview: v.boolean() },
  handler: async (ctx, {rows, preview}) => {
    if (rows.length > 10) throw new Error("Batch too large");
    const counts = { added: 0, skipped: 0, approved: 0, created: 0 };
    const now = Date.now();
    for (const input of rows) {
      const {place: _place, ...row} = input;
      const staged = stageRow(row);
      const prior = await ctx.db.query("reviewQueue").withIndex("by_key", q => q.eq("key", staged.key)).first();
      if (prior && (prior.automatic !== "discovery" || prior.state !== "pending" || prior.note !== row.note || prior.disclosure_signal)) {
        counts.skipped++;
        continue;
      }
      const match = process.env.REVIEW_AUTO_APPROVE === "1" ? await approval(ctx, input, now) : undefined;
      if (!prior) counts.added++;
      else if (!match) counts.skipped++;
      if (match) counts.approved++;
      if (match?.place) counts.created++;
      if (preview) continue;
      const id = prior?._id ?? await ctx.db.insert("reviewQueue", {...staged, state: "pending", automatic: "discovery"});
      if (!match) continue;
      const city = staged.city;
      let venueId = match.id;
      if (match.place) {
        const {osm, ...details} = match.place;
        const communityId = await ctx.db.insert("communityVenues", {
          ...details, city, status: "approved", submittedByName: "WheresGood", createdAt: now,
          price: "Unknown", tips: "Location © OpenStreetMap contributors · https://www.openstreetmap.org/" + osm,
          sourceUrl: sanitizeCommunitySourceUrl(row.url)
        });
        venueId = "community-" + communityId;
      }
      if (!venueId) throw new Error("Missing venue");
      await ctx.db.insert("approvedMentions", {
        venueId, city, ...(match.place && {venueName: match.place.name}),
        author: row.author.trim(), url: row.url, publishedMs: Date.parse(row.publishedAt!),
        sponsored: false, dishes: []
      });
      await ctx.db.patch(id, {state: "approved", automatic: match.reason});
    }
    return counts;
  }
});
