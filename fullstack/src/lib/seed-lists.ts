export interface SeedPublicList {
  id: string;
  title: string;
  description: string;
  authorName: string;
  authorHandle: string;
  venueIds: string[];
  isPublic: boolean;
  upvotes: number;
  createdAtLabel: string;
  exportCount?: number;
  lastExportedAt?: number;
  lastExportedLabel?: string;
  upvotedByMe?: boolean;
}

export const SEED_PUBLIC_LISTS: SeedPublicList[] = [
  {
    id: "seed-icc-walk",
    title: "Skip Darling Harbour Tourist Traps (<15m walk from ICC)",
    description:
      "Fast specialty coffee, pork rolls, Penang laksa, and KBBQ right beside the convention centre.",
    authorName: "wheresgood.food Sydney",
    authorHandle: "@wheresgood",
    venueIds: [
      "edition-roasters",
      "marrickville-pork-roll-darling-sq",
      "ho-jiak-haymarket",
      "bornga",
      "auvers-haymarket"
    ],
    isPublic: true,
    upvotes: 14,
    createdAtLabel: "Dec 2026"
  },
  {
    id: "seed-steak-jazz",
    title: "Sydney Basement Steakhouses & Late-Night Jazz",
    description:
      "Book-ahead icons for lab dinners and post-poster drinks in the CBD.",
    authorName: "wheresgood.food Sydney",
    authorHandle: "@wheresgood",
    venueIds: [
      "bistecca",
      "the-gidley",
      "restaurant-hubert",
      "mr-wong",
      "ramblin-rascal-tavern"
    ],
    isPublic: true,
    upvotes: 11,
    createdAtLabel: "Dec 2026"
  }
];

export function getSeedPublicList(
  rawId: string | undefined | null
): SeedPublicList | null {
  if (!rawId) return null;
  const clean = rawId.trim();
  return SEED_PUBLIC_LISTS.find((l) => l.id === clean) ?? null;
}
