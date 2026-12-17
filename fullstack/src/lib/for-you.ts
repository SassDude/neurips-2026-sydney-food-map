import { buildTasteProfile, recommendVenues, TASTE_TAGS, type PriceTierLock, type TasteInput } from "./taste";
import type { FilterState, VenueIntentItem } from "./types";

export function recommendForYou(input: Parameters<typeof recommendVenues>[0], cityDate: string) {
  const picks = recommendVenues(input);
  const second = picks[1];
  if (!second || input.crewKey || (!input.preferredCuisine && !input.profile.signalCount)) return picks;

  // Keep the winner and the ranker's diverse first six intact. Rotate only
  // close, unsaved matches, using the city's calendar without tracking views.
  const candidates = picks.slice(1, 6).filter(({ venue, score }) =>
    !input.savedIds.has(venue.id) &&
    score >= second.score - 5 &&
    (input.preferredCuisine
      ? venue.cuisine === input.preferredCuisine
      : input.profile.cuisines[venue.cuisine] > 0) &&
    (!input.isOpenNowFn || input.isOpenNowFn(venue))
  );
  if (candidates.length < 2) return picks;

  const day = Date.parse(cityDate) / 86_400_000;
  const pick = candidates[day % candidates.length];
  if (!pick) return picks;
  picks.splice(picks.indexOf(pick), 1);
  picks.splice(1, 0, { ...pick, reasons: ["Today's discovery", ...pick.reasons] });
  return picks;
}

export function buildForYouProfile(input: TasteInput & { nowMs: number }) {
  // Count each place once, giving direct feedback priority over passive activity.
  const eligible = new Set(input.venues
    .filter(v => v.tier !== "hq" && v.tier !== "precinct")
    .map(v => v.id));
  const hidden = new Set([...(input.dislikedIds ?? [])].filter(id => eligible.delete(id)));
  const triedMap = Object.fromEntries(Object.entries(input.triedMap)
    .filter(([, entry]) => entry?.venueId && eligible.delete(entry.venueId)));
  const savedIds = new Set([...input.savedIds].filter(id => eligible.delete(id)));
  const userLists = (input.userLists ?? []).filter(list => list?.isOwner).map(list => ({
    ...list,
    venueIds: (list.venueIds ?? []).filter(id => eligible.delete(id))
  }));
  const latest = new Map<string, VenueIntentItem>();
  for (const intent of input.intents ?? []) {
    const id = intent.venueId;
    // A spin is random. Current saves already capture saves and respect removals.
    if (intent.intentType === "roulette" || intent.intentType === "saved") continue;
    // Use the latest action only where there is no stronger direct feedback.
    if (!eligible.has(id)) continue;
    const previous = latest.get(id);
    if (!previous || previous.createdAt < intent.createdAt) latest.set(id, intent);
  }
  const profile = buildTasteProfile({
    ...input, triedMap, savedIds, userLists, dislikedIds: hidden, intents: [...latest.values()]
  });
  const clicks = new Set([...latest.values()].map(intent => intent.intentType));
  const sources = [
    Object.keys(triedMap).length && "visits and ratings",
    savedIds.size && "saved places",
    userLists.some(list => list.venueIds.length) && "your lists",
    clicks.has("directions") && "directions",
    clicks.has("booking") && "booking clicks",
    clicks.has("deal") && "deal clicks",
    hidden.size && "hidden places"
  ].filter(Boolean);
  return {
    ...profile,
    activitySummary: sources.length
      ? `Picks reflect ${sources.join(" · ")}. Hides and ratings take priority over saves and clicks.`
      : "Picks start with guide scores and the time of day. Choose a cuisine or save a place to personalise them."
  };
}

export function resolveForYouPreferences(
  filters: Pick<FilterState, "maxPrice" | "dietary" | "openNowOnly">,
  preferences: { maxPrice: PriceTierLock | null; dietaryLocks: string[]; openNowOnly: boolean }
) {
  const maxPriceTier: PriceTierLock | null = filters.maxPrice === "all"
    ? preferences.maxPrice
    : filters.maxPrice === "treat" ? "$$$$" : filters.maxPrice;
  return {
    maxPriceTier,
    openNowOnly: preferences.openNowOnly || filters.openNowOnly,
    tags: TASTE_TAGS.filter(tag =>
      preferences.dietaryLocks.includes(tag.id) || filters.dietary === tag.id
    )
  };
}
