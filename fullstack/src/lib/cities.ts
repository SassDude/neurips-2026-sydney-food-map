export type CitySlug = "sydney" | "melbourne";

export interface CityQuickPreset {
  label: string;
  title: string;
  venueId: string;
  mode: "standard" | "host_first_table" | "host_eatclub";
  seats: number;
  notes: string;
}

export interface CitySeedList {
  id: string;
  title: string;
  description: string;
  authorName: string;
  authorHandle: string;
  venueIds: string[];
  isPublic: boolean;
  upvotes: number;
  createdAtLabel: string;
  city: CitySlug;
}

export interface CityConfig {
  slug: CitySlug;
  name: string;
  shortLabel: string;
  badgeLabel: string;
  heroKicker: string;
  heroTitle: string;
  heroDescription: string;
  timezone: string;
  center: { lat: number; lng: number };
  mapCenter: [number, number]; // [lng, lat]
  mapZoom: number;
  hubName: string;
  hubShort: string;
  bounds: { minLat: number; maxLat: number; minLng: number; maxLng: number };
  defaultAddress: string;
  defaultNeighborhood: string;
  firstTableBase: string;
  eatClubBase: string;
  tiktokCitySuffix: string;
  igFallbackTag: string;
  kmlDownloadHref?: string;
  areas: string[];
  dropWindows: string[];
  quickHostPresets: CityQuickPreset[];
  featuredSnapshotIds: string[];
  seedPublicLists: CitySeedList[];
}

export const CITY_CONFIGS: Record<CitySlug, CityConfig> = {
  sydney: {
    slug: "sydney",
    name: "Sydney",
    shortLabel: "Sydney",
    badgeLabel: "Sydney · NeurIPS 2026",
    heroKicker: "wheresgood.food · Sydney Bench · Real-Time Convex Sync",
    heroTitle: "Find where's actually good in Sydney right now.",
    heroDescription:
      "Multi-factor RestaurantBench scores, live Sydney opening & busy hours, auto-pulled on-platform food videos, direct table bookings with .ics calendar checks, Tried passport, upvotable custom lists, and First Table & EatClub deals.",
    timezone: "Australia/Sydney",
    center: { lat: -33.8752, lng: 151.1997 },
    mapCenter: [151.204, -33.8752],
    mapZoom: 13.1,
    hubName: "ICC Sydney",
    hubShort: "ICC",
    bounds: { minLat: -34.15, maxLat: -33.65, minLng: 150.85, maxLng: 151.35 },
    defaultAddress: "Sydney NSW",
    defaultNeighborhood: "Sydney",
    firstTableBase: "https://www.firsttable.com.au/sydney",
    eatClubBase: "https://eatclub.com.au/venues/sydney",
    tiktokCitySuffix: "sydney",
    igFallbackTag: "sydneyfood",
    areas: [
      "Darling Harbour / ICC Sydney",
      "CBD / Barangaroo / Circular Quay",
      "Haymarket / Chinatown / Ultimo",
      "Surry Hills / Darlinghurst",
      "Pyrmont / Glebe",
      "Newtown / Marrickville / Inner West",
      "Bondi / Coogee / Eastern Suburbs"
    ],
    dropWindows: [
      "Mon Dec 7 · 8:00 AM Coffee Drop",
      "Mon Dec 7 · 7:00 PM Dinner Drop",
      "Tue Dec 8 · 12:30 PM Lunch Drop",
      "Tue Dec 8 · 7:00 PM Dinner Drop",
      "Wed Dec 9 · 12:30 PM Lunch Drop",
      "Wed Dec 9 · 7:00 PM Dinner Drop",
      "Thu Dec 10 · 7:30 PM Late Dinner Drop",
      "Fri Dec 11 · 5:30 PM First Table 50% Drop",
      "Sat Dec 12 · 10:00 AM Post-NeurIPS Brunch Drop"
    ],
    quickHostPresets: [
      {
        label: "50% First Table · Lotus Barangaroo",
        title: "NeurIPS Early-Bird 50% First Table at Lotus Barangaroo",
        venueId: "lotus-barangaroo",
        mode: "host_first_table",
        seats: 4,
        notes:
          "Splitting dumplings, roast duck & wok dishes on First Table 50% off food. Host holds the booking and dines at the table."
      },
      {
        label: "EatClub Deal · Chat Thai Haymarket",
        title: "Post-Poster EatClub Table at Chat Thai Haymarket",
        venueId: "chat-thai-haymarket",
        mode: "host_eatclub",
        seats: 6,
        notes:
          "Casual late dinner 10 min walk from ICC using an EatClub off-peak discount."
      },
      {
        label: "Morning Coffee · Single O Surry Hills",
        title: "Pre-Keynote Espresso Walk to Single O",
        venueId: "single-o",
        mode: "standard",
        seats: 5,
        notes: "Quick batch brew & jaffle run before morning sessions."
      }
    ],
    featuredSnapshotIds: [
      "single-o",
      "bistecca",
      "ho-jiak-haymarket",
      "sydney-fish-market",
      "restaurant-hubert",
      "gelato-messina"
    ],
    seedPublicLists: [
      {
        id: "seed-icc-walk",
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
        createdAtLabel: "Dec 2026",
        city: "sydney"
      },
      {
        id: "seed-steak-jazz",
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
        createdAtLabel: "Dec 2026",
        city: "sydney"
      },
      {
        id: "seed-sydney-worlds-best-burgers",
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
        createdAtLabel: "Dec 2026",
        city: "sydney"
      }
    ]
  },
  melbourne: {
    slug: "melbourne",
    name: "Melbourne",
    shortLabel: "Melbourne",
    badgeLabel: "Melbourne · Live Food Atlas",
    heroKicker: "wheresgood.food · Melbourne Bench · Live Laneway & Suburb Sync",
    heroTitle: "Find where's actually good in Melbourne right now.",
    heroDescription:
      "Multi-factor RestaurantBench scores across CBD laneways, Fitzroy, Collingwood, Carlton, Richmond & Footscray: live Melbourne opening & busy hours, auto-pulled video reviews, Tried passport, upvotable lists, and First Table & EatClub deals.",
    timezone: "Australia/Melbourne",
    center: { lat: -37.8183, lng: 144.9671 },
    mapCenter: [144.969, -37.813],
    mapZoom: 13.1,
    hubName: "Flinders St / CBD",
    hubShort: "CBD",
    bounds: { minLat: -38.05, maxLat: -37.65, minLng: 144.75, maxLng: 145.20 },
    defaultAddress: "Melbourne VIC",
    defaultNeighborhood: "Melbourne CBD",
    firstTableBase: "https://www.firsttable.com.au/melbourne",
    eatClubBase: "https://eatclub.com.au/venues/melbourne",
    tiktokCitySuffix: "melbourne",
    igFallbackTag: "melbournefood",
    areas: [
      "Melbourne CBD / Flinders Lane / Chinatown",
      "Fitzroy / Gertrude & Brunswick St",
      "Collingwood / Smith St",
      "Carlton / Lygon St",
      "South Yarra / Prahran / South Melbourne",
      "Richmond / Victoria St (Little Saigon)",
      "Footscray / Inner West"
    ],
    dropWindows: [
      "Daily · 8:30 AM Laneway Espresso Drop",
      "Daily · 12:30 PM CBD & Chinatown Lunch Drop",
      "Thu · 5:30 PM First Table 50% Early Sitting",
      "Thu · 7:30 PM Fitzroy & Collingwood Wine Bar Drop",
      "Fri · 7:00 PM CBD Dinner Drop",
      "Sat · 9:30 AM Croissant & Brunch Crawl",
      "Sun · 1:00 PM Long Lunch Drop"
    ],
    quickHostPresets: [
      {
        label: "50% First Table · Askal CBD",
        title: "First Table 50% Off Charcoal Filipino Dinner at Askal",
        venueId: "askal-melbourne",
        mode: "host_first_table",
        seats: 4,
        notes:
          "Splitting charcoal sisig, adobo ribs & ube desserts on First Table 50% off early sitting. Host holds the booking."
      },
      {
        label: "50% First Table · Kushiro Fitzroy",
        title: "Early-Bird Japanese Fusion Table at Kushiro Fitzroy",
        venueId: "kushiro-fitzroy",
        mode: "host_first_table",
        seats: 4,
        notes:
          "50% off food on Brunswick St Fitzroy before hitting Marion or Bar Liberty for drinks."
      },
      {
        label: "Morning Pastry Crawl · Fitzroy & CBD",
        title: "Morning Coffee & Croissant Run (Patricia + Bakemono)",
        venueId: "patricia-coffee",
        mode: "standard",
        seats: 4,
        notes:
          "Standing espresso at Patricia then walking to Bakemono Bakers down Drewery Lane."
      }
    ],
    featuredSnapshotIds: [
      "lune-fitzroy",
      "patricia-coffee",
      "bakemono-bakers",
      "gimlet-cavendish-house",
      "soi-38",
      "pidapipo-degraves"
    ],
    seedPublicLists: [
      {
        id: "seed-melb-laneways",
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
        createdAtLabel: "Dec 2026",
        city: "melbourne"
      },
      {
        id: "seed-melb-fitzroy-crawl",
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
        createdAtLabel: "Dec 2026",
        city: "melbourne"
      },
      {
        id: "seed-melb-worlds-best-burgers",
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
        createdAtLabel: "Dec 2026",
        city: "melbourne"
      }
    ]
  }
};

export const CITIES = CITY_CONFIGS;

export const LIVE_CITIES: CityConfig[] = [
  CITY_CONFIGS.sydney,
  CITY_CONFIGS.melbourne
];

export function parseCitySlug(raw: string | null | undefined): CitySlug {
  const clean = (raw || "").trim().toLowerCase();
  return clean === "melbourne" || clean === "melb" ? "melbourne" : "sydney";
}

export const normalizeCitySlug = parseCitySlug;

export function getCityConfig(city?: string | null): CityConfig {
  return CITY_CONFIGS[parseCitySlug(city)];
}
