import { cleanBoundedText, isValidCommunityCoords, sanitizeCommunitySourceUrl } from "./validation";
import { v, type Infer } from "convex/values";
import { mutation, query, internalQuery, internalMutation, type MutationCtx } from "./_generated/server";
import { getActiveAuthUserId, type AuthDbCtx } from "./authHelpers";
import { VENUE_GEO_INDEX } from "./venueGeoIndex";
import { consensus, reviewFields, sourceKey, reviewState, proof } from "./reviewSignals";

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
const automaticRow = v.object({
  ...incoming, reassessed: v.optional(v.boolean()), place: v.optional(place), section: v.optional(v.string()), parentUrl: v.optional(v.string()),
  evidence: v.optional(v.array(proof)), aiLabel: v.optional(v.string())
});
type Row = Infer<typeof automaticRow>;

function stageRow(row: Omit<Row, "place">) {
  if (row.author.length > 160 || row.note.length > 6000 || row.content.length > 6000 ||
      (row.publishedAt?.length ?? 0) > 64) throw new Error("Review too long");
  for (const labels of [row.candidates, row.dishes, row.venueHints, row.recommendedDishes ?? []]) bounded(labels);
  const city = row.city === "sydney" || row.city === "melbourne" ? row.city : "";
  const hint = bounded(row.venueHints).find(name => name.length >= 2 && name.length <= 90);
  const venueDraft = !row.candidates.length && hint ? { name: hint, city } : undefined;
  if (row.parentUrl) sourceKey(row.parentUrl);
  if (row.section && (!row.parentUrl || !/^[a-f0-9]{16}$/.test(row.section))) throw new Error("Invalid article section");
  const key = sourceKey(row.url) + (row.section ? ":" + row.section : "");
  return { ...row, city, venueDraft, key, priority: row.candidates.length ? 2 : venueDraft ? 1 : 0 };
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
    const now = Date.now();
    return { dishes: consensus(rows.filter(r => r.publishedMs <= now && r.publishedMs > now - 365 * DAY)), sources: rows.slice(0, 10) };
  }
});

const normalize = (text: string) => text.normalize("NFKC").toLowerCase()
  .replace(/[^\p{L}\p{N}]+/gu, " ").trim();
const contains = (text: string, term: string) => (" " + normalize(text) + " ").includes(" " + normalize(term) + " ");
const publishers = new Set(["broadsheet", "the age", "smh com au", "the sydney morning herald",
  "urban list", "time out", "good food", "secret sydney", "secret melbourne", "concrete playground"]);

function identifies(row: Row, name: string, suburb: string) {
  if (normalize(name).length < 6 || normalize(suburb).length < 3 ||
      ["sydney", "melbourne", "cbd"].includes(normalize(suburb))) return false;
  return row.note.split(/[.!?\n]/).some(line =>
    line.length <= 320 && contains(line, name) && contains(line, suburb));
}

async function approval(ctx: MutationCtx, row: Row, now: number) {
  if (!["sydney", "melbourne"].includes(row.city ?? "")) return;
  const catalog = Object.entries(VENUE_GEO_INDEX).filter(([,v]) => v.city === row.city);
  if (row.candidates.length) {
    if (row.candidates.length !== 1) return;
    const matches = catalog.filter(([,v]) => identifies(row, v.name, v.neighborhood));
    if (matches.length === 1 && row.candidates[0] === row.city + ":" + matches[0][0]) {
      return { id: matches[0][0], branch: matches[0][1] };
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
  return { place: p, branch: p };
}

const paging = v.union(v.string(), v.null());

export const history = query({
  args: {state: reviewState, cursor: paging},
  handler: async (ctx, args) => {
    if (!(await moderator(ctx))) return null;
    const results = await ctx.db.query("reviewQueue")
      .withIndex("by_state_priority", q => q.eq("state", args.state))
      .order("desc").paginate({cursor: args.cursor, numItems: 30});
    return {page: results.page, continueCursor: results.continueCursor, isDone: results.isDone};
  }
});

export const backlog = internalQuery({
  args: {cursor: paging, approved: v.boolean()},
  handler: async (ctx, args) => {
    const results = await ctx.db.query("reviewQueue")
      .withIndex("by_state", q => q.eq("state", args.approved ? "approved" : "pending"))
      .paginate({cursor: args.cursor, numItems: 50});
    const page = results.page.filter(r => r.automatic && !r.moderator).map(r => ({
      url:r.url, author:r.author, note:r.note, content:r.content, city:r.city, publishedAt:r.publishedAt,
      candidates:r.candidates, dishes:r.dishes, recommendedDishes:r.recommendedDishes,
      venueHints:r.venueHints, disclosure_signal:r.disclosure_signal, section:r.section,
      parentUrl:r.parentUrl, category:r.category, reviewedAt:r.reviewedAt, score:r.score, aiLabel:r.aiLabel
    }));
    return {page, continueCursor: results.continueCursor, isDone: results.isDone};
  }
});

export const reopen = mutation({
  args: {id: v.id("reviewQueue")},
  handler: async (ctx, {id}) => {
    const user = await moderator(ctx);
    if (!user) throw new Error("Moderator access required");
    const row = await ctx.db.get(id);
    if (!row?.automatic || row.moderator || !["approved","archived"].includes(row.state))
      throw new Error("Only automated decisions can be reopened");
    if (row.state === "approved") {
      let mention = row.mentionId && await ctx.db.get(row.mentionId);
      if (!row.mentionId && row.automatic === "catalog-name-suburb-v1") {
        const legacy = await ctx.db.query("approvedMentions").withIndex("by_url", q => q.eq("url",row.url)).take(2);
        if (legacy.length === 1 && row.candidates.includes(legacy[0].city + ":" + legacy[0].venueId)) mention = legacy[0];
      }
      if (!mention || mention.url !== row.url) throw new Error("Cannot identify the published review safely");
      await ctx.db.delete(mention._id);
      if (row.createdVenue) {
        const others = await ctx.db.query("approvedMentions").withIndex("by_venue", q => q.eq("venueId",mention.venueId)).first();
        if (!others && mention.venueId === "community-" + row.createdVenue)
          await ctx.db.patch(row.createdVenue, {status:"pending"});
      }
    }
    await ctx.db.patch(id, {state:"pending", moderator:user, automatic:undefined,
      mentionId:undefined, createdVenue:undefined, priority:5, category:"manual-review", reviewedAt:Date.now()});
  }
});

const DAY = 86400000;
const closure = /\b(?:closed|closes|closing|closure|relocated?|moving|owners?|former|permanently|shuts?|bankrupt|coming soon|will open|opening soon|to close)\b/i;
const paid = /\b(?:sponsored|gifted|invited|partnership|paid promotion)\b|#ad\b|\[a\s*d\]/i;
const noise = /\b(?:election ambush|bolt cutter|robbed|police investigation|cops removing|fire breaks|warehouse sale|christmas tree|christmas night market|airline menu|on virgin.s new menu|rugby league festival|waiter.s shocking remark|cafe goes viral on reddit|politician|cctv|clapback|coffee to perth|coming to adelaide|at adelaide oval|wilsons prom|in torquay|over.the.counter argument|plates smashed|price of iced coffee|fined after cockroaches|free food request|restaurant rant backfires|explodes at customers|influencer.{1,6}backlash|free christmas night market|cleaning bill in council|turn people away.{1,12}chaotic scenes|ambush over youth crime|not your office|goes viral for all the right reasons)\b/i;
const guide = /\b(?:roundup|top \d+|\d+ (?:of the )?(?:best|coolest|new)|the feed|guide to|best .*?(?:restaurants|cafes|bakeries|bars|spots|burgers|cheap eats)|specials board|where to eat|restaurants .*to visit)\b/i;
const trusted = /^(?:www\.)?(?:broadsheet\.com\.au|theurbanlist\.com|timeout\.com|secretsydney\.com|secretmelbourne\.com|concreteplayground\.com|sitchu\.com\.au|smh\.com\.au|theage\.com\.au|gourmettraveller\.com\.au|goodfood\.com\.au)$/;

function signalsConflict(row: Row) {
  const addresses = new Set((row.evidence ?? []).filter(e=>e.kind === "address")
    .map(e=>normalize(e.quote).match(/\b\d+[a-z]? (?:\w+ ){1,4}(?:street|road|lane|avenue|drive|parade)\b/)?.[0]).filter(Boolean));
  return addresses.size > 1 || !!row.evidence?.some(e => e.kind === "closure");
}

function assess(row: Row, match: Awaited<ReturnType<typeof approval>>, now: number) {
  const reasons: string[] = [];
  const age = now - Date.parse(row.publishedAt ?? "");
  const source = new URL(row.url).hostname;
  const known = trusted.test(source) || (source === "news.google.com" && publishers.has(normalize(row.author))) ||
    (["www.youtube.com","www.instagram.com","www.tiktok.com"].includes(source) && /^@[\w.]+$/.test(row.author));
  const text = row.note + " " + row.content;
  const flags = row.disclosure_signal || paid.test(text);
  const offTopic = noise.test(row.note) && !row.candidates.length && !row.section;
  const multi = !row.section && guide.test(row.note);
  const kinds = new Set<string>();
  const independent = new Set<string>();
  const quotes = new Map<string,string>();
  let conflict = closure.test(text) || signalsConflict(row);
  const branch = match?.branch;
  const signals = row.evidence ?? [];
  for (const e of signals) {
    const host = new URL(e.url).hostname.replace(/^www\./,"");
    if (!branch || !contains(e.quote,branch.name) || !contains(e.quote,branch.neighborhood)) continue;
    if (closure.test(e.quote)) conflict = true;
    if (paid.test(e.quote) || host === source.replace(/^www\./,"")) continue;
    if (e.kind === "operating") {
      const elapsed = now - Date.parse(e.asOf ?? "");
      if (!(elapsed >= 0 && elapsed < 90*DAY)) continue;
    }
    if (e.kind === "independent" && !trusted.test(host)) continue;
    if (e.kind === "social" && host !== "instagram.com") continue;
    if (e.kind === "address" && (!/\d/.test(e.quote) || (match?.place && !contains(e.quote,match.place.address)))) continue;
    const quote = normalize(e.quote);
    if (quotes.has(quote) && quotes.get(quote) !== host) continue;
    quotes.set(quote,host);
    independent.add(["theage.com.au","smh.com.au","goodfood.com.au"].includes(host) ? "nine" :
      ["secretsydney.com","secretmelbourne.com"].includes(host) ? "secretmedia" : host);
    kinds.add(e.kind);
  }
  let score = 0;
  function points(n: number, label: string) {score += n; reasons.push(label + " (+" + n + ")");}
  if (branch) {points(20,"Exact venue name"); points(10,"Matching suburb");}
  else if (row.venueHints.some(h => h.length >= 6 && contains(row.note,h))) points(10,"Unverified venue name");
  if (match?.place || kinds.has("address")) points(20,"Street address verified");
  if (kinds.has("official")) points(15,"Official venue page");
  if (kinds.has("social")) points(10,"Matched social profile");
  if (kinds.has("independent")) points(15,"Independent coverage");
  if (kinds.has("operating")) points(10,"Current operating evidence");
  if (!branch) reasons.push("A unique branch and location are still required");
  if (!known || !row.author.trim()) reasons.push("Source needs verification");
  if (!(age >= 0)) reasons.push("Publication date missing or invalid");
  if (age >= 90*DAY && !kinds.has("operating")) reasons.push("Older source needs current operating evidence");
  if (flags) reasons.push("Possible sponsorship");
  if (conflict) reasons.push("Check address, closure, relocation or ownership change");
  if (multi) reasons.push("Review each restaurant in this guide separately");
  if (offTopic) reasons.push("News, event or location outside the dining scope");
  if (age >= 90*DAY) reasons.push("Price evidence expired");
  if (age >= 365*DAY) reasons.push("Dish suggestions expired");
  if (score < 90 && !offTopic) reasons.push("Insufficient corroboration for automatic approval");
  const eligible = !!match && score >= 90 && independent.size >= 2 && known && !!row.author.trim() &&
    !conflict && !flags && !multi && !offTopic && age >= 0 && (age < 90*DAY || kinds.has("operating"));
  const category = flags ? "disclosure" : conflict ? "closure-check" : offTopic ? "irrelevant" :
    multi ? "guide" : eligible ? "verified" : score >= 70 ? "research" :
    !(age >= 0) ? "missing-date" : age >= 90*DAY ? "revalidate" : "manual-review";
  return {score, reasons, category, eligible, archive:category === "irrelevant" && score < 40};
}

export const importDiscovery = internalMutation({
  args: {rows:v.array(automaticRow), preview:v.boolean(), recheck:v.optional(v.boolean())},
  handler: async (ctx, {rows,preview,recheck}) => {
    if (rows.length > 10) throw new Error("Batch too large");
    const counts = { added:0, skipped:0, approved:0, created:0, archived:0, reviewed:0, flagged:0 };
    const now = Date.now();
    const enabled = process.env.REVIEW_AUTO_APPROVE === "1";
    for (const input of rows) {
      const {place: _place, reassessed, ...row} = input;
      const staged = stageRow(row);
      const prior = await ctx.db.query("reviewQueue").withIndex("by_key", q => q.eq("key",staged.key)).first();
      if (prior && ((!reassessed && prior.reviewedAt) || prior.moderator || !prior.automatic || prior.note !== row.note ||
          prior.state !== (recheck ? "approved" : "pending"))) {counts.skipped++; continue;}
      if (recheck && !prior) {counts.skipped++; continue;}
      const evidence = [...(row.evidence ?? []), ...(prior?.evidence ?? [])]
        .filter((e,i,list) => list.findIndex(a => a.kind === e.kind && a.url === e.url) === i)
        .slice(0,10);
      for (const e of evidence) {
        sourceKey(e.url);
        if (e.quote.length > 500 || e.kind.length > 30) throw new Error("Invalid evidence");
      }
      const combined = {...input, evidence, aiLabel: row.aiLabel || prior?.aiLabel,
        publishedAt:row.publishedAt || prior?.publishedAt, disclosure_signal:!!prior?.disclosure_signal || row.disclosure_signal};
      const match = await approval(ctx,combined,now);
      const result = assess(combined,match,now);
      const {score, reasons, category} = result;
      if (!prior) counts.added++;
      counts.reviewed++;
      if (category === "closure-check") counts.flagged++;
      let publish = !recheck && enabled && result.eligible;
      if (publish) {
        const previous = await ctx.db.query("approvedMentions").withIndex("by_url", q => q.eq("url",row.url)).take(101);
        if (previous.length > 100 || previous.some(m => m.venueId === match?.id)) {
          publish = false;
          reasons.push("Source already published for this venue");
        }
      }
      const archive = !recheck && enabled && result.archive;
      if (publish) counts.approved++;
      if (publish && match?.place) counts.created++;
      if (archive) counts.archived++;
      if (preview) continue;
      const assessment = {score, reasons, category, evidence, reviewedAt:now,
        aiLabel:combined.aiLabel, publishedAt:combined.publishedAt, disclosure_signal:combined.disclosure_signal,
        priority:score >= 70 ? 4 : score >= 40 ? 3 : staged.priority};
      if (recheck && prior) {
        await ctx.db.patch(prior._id, {...assessment, category:category === "closure-check" ? category : "published"});
        continue;
      }
      const state = archive ? "archived" as const : "pending" as const;
      const freshDishes = Date.parse(combined.publishedAt ?? "") > now - 365*DAY;
      const record = {...staged,...assessment,state,automatic:"discovery",
        recommendedDishes:freshDishes ? staged.recommendedDishes : []};
      if (prior) await ctx.db.patch(prior._id,record);
      const id = prior?._id ?? await ctx.db.insert("reviewQueue",record);
      if (!publish || !match) continue;
      const city = staged.city;
      let venueId = match.id;
      let createdVenue;
      if (match.place) {
        const {osm,...details} = match.place;
        createdVenue = await ctx.db.insert("communityVenues", {
          ...details, city, status:"approved", submittedByName:"WheresGood", createdAt:now,
          price:"Unknown", tips:"Location © OpenStreetMap contributors · https://www.openstreetmap.org/" + osm,
          sourceUrl:sanitizeCommunitySourceUrl(row.url)
        });
        venueId = "community-" + createdVenue;
      }
      if (!venueId) throw new Error("Missing venue");
      const mentionId = await ctx.db.insert("approvedMentions", {
        venueId, city, ...(match.place && {venueName:match.place.name}),
        author:row.author.trim(), url:row.url, publishedMs:Date.parse(combined.publishedAt!),
        sponsored:false, dishes:[]
      });
      await ctx.db.patch(id,{state:"approved",automatic:"evidence-v2",mentionId,createdVenue});
    }
    return counts;
  }
});
