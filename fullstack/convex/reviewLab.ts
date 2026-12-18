import { cleanBoundedText, isValidCommunityCoords, sanitizeCommunitySourceUrl } from "./validation";
import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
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
    return ctx.db.query("reviewQueue").withIndex("by_state", q => q.eq("state", "pending")).take(50);
  }
});

export const ingest = mutation({
  args: { rows: v.array(v.object({ ...reviewFields, city: v.optional(v.string()) })) },
  handler: async (ctx, { rows }) => {
    if (!(await moderator(ctx))) throw new Error("Moderator access required");
    if (rows.length > 25) throw new Error("Import up to 25 reviews at once");
    let added = 0;
    for (const row of rows) {
      const key = sourceKey(row.url);
      if (row.author.length > 160 || row.note.length > 6000 || row.content.length > 6000 ||
          (row.publishedAt?.length ?? 0) > 64) throw new Error("Review too long");
      for (const labels of [row.candidates, row.dishes, row.venueHints, row.recommendedDishes ?? []]) bounded(labels);
      if (await ctx.db.query("reviewQueue").withIndex("by_key", q => q.eq("key", key)).first()) continue;
      const city = row.city === "sydney" || row.city === "melbourne" ? row.city : "";
      const hint = bounded(row.venueHints).find(name => name.length >= 2 && name.length <= 90);
      const venueDraft = !row.candidates.length && hint ? { name: hint, city } : undefined;
      await ctx.db.insert("reviewQueue", { ...row, city, venueDraft, key, state: "pending" });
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
