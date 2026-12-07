import type { CitySlug } from "./cities.ts";

export interface SeedPublicList {
  id: string;
  city: CitySlug;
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
    city: "sydney",
    title: "Skip Darling Harbour Tourist Traps (<15m walk from ICC)",
    description:
      "Fast specialty coffee, pork rolls, Penang laksa, and KBBQ right beside the convention centre.",
    authorName: "wheresgood.food Sydney",
    authorHandle: "@wheresgoodfood",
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
    city: "sydney",
    title: "Sydney Basement Steakhouses & Late-Night Jazz",
    description:
      "Book-ahead icons for lab dinners and post-poster drinks in the CBD.",
    authorName: "wheresgood.food Sydney",
    authorHandle: "@wheresgoodfood",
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
  },
  {
    id: "seed-sydney-worlds-best-burgers",
    city: "sydney",
    title: "World's Best Burgers · Sydney & Broadsheet Icons",
    description:
      "Sydney burgers ranked on World's 101 Best Burger Places 2026 & Burgerdudes (The International #10, Hubert #16, The Gidley #19, Clam Bar #21) plus Broadsheet picks.",
    authorName: "wheresgood.food Sydney",
    authorHandle: "@wheresgoodfood",
    venueIds: [
      "wine-bar-at-the-international",
      "restaurant-hubert",
      "the-gidley",
      "clam-bar",
      "belles-hot-chicken-barangaroo",
      "bettys-burgers-darling-quarter"
    ],
    isPublic: true,
    upvotes: 15,
    createdAtLabel: "Dec 2026"
  },
  {
    id: "seed-slugell-local-sydney",
    city: "sydney",
    title: "Natalie's Local's Guide to Sydney (Beaches, Ocean Pools & Walks)",
    description:
      "Skip the tourist traps: @slugell's local top 6, Bondi–Coogee ocean pools, secret harbour beaches, ferries, and The Rocks tea.",
    authorName: "Natalie (@slugell)",
    authorHandle: "@slugell",
    venueIds: [
      "hermitage-foreshore-walk",
      "milk-beach",
      "athol-beach-wharf",
      "bradleys-head-to-chowder-bay",
      "shelly-beach-manly",
      "bondi-to-coogee-walk",
      "bronte-baths",
      "gordons-bay",
      "bondi-icebergs-pool",
      "palm-beach-barrenjoey",
      "wylies-baths",
      "mcivers-ladies-baths",
      "the-tea-cosy",
      "elizabeth-bay-to-rose-bay-walk"
    ],
    isPublic: true,
    upvotes: 10,
    createdAtLabel: "Nov 2026"
  },
  {
    id: "seed-melb-laneways",
    city: "melbourne",
    title: "Melbourne CBD Laneway Icons (Coffee, Boat Noodles & Wine)",
    description:
      "Standing espresso at Patricia, Bakemono pastries, Soi 38 boat noodles, Embla, and Degraves St gelato.",
    authorName: "wheresgood.food Melbourne",
    authorHandle: "@wheresgoodfood",
    venueIds: [
      "patricia-coffee",
      "bakemono-bakers",
      "soi-38",
      "embla-melbourne",
      "pidapipo-degraves"
    ],
    isPublic: true,
    upvotes: 16,
    createdAtLabel: "Dec 2026"
  },
  {
    id: "seed-melb-fitzroy-crawl",
    city: "melbourne",
    title: "Fitzroy & Collingwood Morning-to-Midnight Crawl",
    description:
      "Lune Rose St croissants, Proud Mary filter flights, Dua Bakehouse shiopan, Marion Wine Bar & Caretaker's Cottage.",
    authorName: "wheresgood.food Melbourne",
    authorHandle: "@wheresgoodfood",
    venueIds: [
      "lune-fitzroy",
      "proud-mary",
      "dua-bakehouse",
      "marion-wine-bar",
      "bar-liberty"
    ],
    isPublic: true,
    upvotes: 12,
    createdAtLabel: "Dec 2026"
  },
  {
    id: "seed-melb-worlds-best-burgers",
    city: "melbourne",
    title: "World's Best Burgers · Melbourne & Broadsheet Picks",
    description:
      "Burgerdudes-reviewed Easey's rooftop train burgers plus Bar Margaux's late-night cheeseburger, Juanita Peaches, Leonard's House of Love & Hector's Deli.",
    authorName: "wheresgood.food Melbourne",
    authorHandle: "@wheresgoodfood",
    venueIds: [
      "easeys-collingwood",
      "bar-margaux",
      "juanita-peaches",
      "leonards-house-of-love",
      "hectors-deli"
    ],
    isPublic: true,
    upvotes: 14,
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
