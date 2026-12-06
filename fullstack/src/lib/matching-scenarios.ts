import {
  DROP_WINDOWS,
  LOOKING_FOR_OPTIONS,
  SYDNEY_AREAS
} from "./matching";
import type { TableMatchProfile } from "./types";

export interface MatchScenarioPreset {
  id: string;
  label: string;
  badge: string;
  description: string;
  defaultNowMs: number;
  profiles: TableMatchProfile[];
  extraCompatibleQueue?: TableMatchProfile[];
}

const BASE_TIME = 1796500000000;

function makeProfile(
  overrides: Partial<TableMatchProfile> & Pick<TableMatchProfile, "id" | "displayName">
): TableMatchProfile {
  const handle =
    overrides.handle ||
    `@${overrides.displayName.toLowerCase().replace(/[^a-z0-9]/g, "") || "diner"}`;
  return {
    area: SYDNEY_AREAS[2],
    lookingFor: LOOKING_FOR_OPTIONS[0],
    preferredCuisines: ["Malaysian & SE Asian", "Chinese & Cantonese"],
    timeWindow: DROP_WINDOWS[3],
    groupSize: 4,
    budgetTier: "$$",
    dietary: "No restrictions",
    firstTableOptIn: true,
    vibeNote: "In Sydney for NeurIPS week and keen to share great local spots.",
    neuripsTrack: "Test Lab Sandbox",
    createdAt: BASE_TIME,
    ...overrides,
    handle
  };
}

export const MATCH_SCENARIO_PRESETS: MatchScenarioPreset[] = [
  {
    id: "haymarket-first-table-4",
    label: "4-Person First Table Dinner",
    badge: "4/4 Full",
    description:
      "Four compatible NeurIPS attendees in Haymarket / ICC opting into a 50% off First Table dinner. Starts sealed (T-4h) so you can confirm seats, reveal the secret venue, swap backups, appoint a Table Captain, and publish open seats.",
    defaultNowMs: Date.parse("2026-12-08T15:00:00+11:00"),
    profiles: [
      makeProfile({
        id: "sim-hay-you",
        displayName: "You (Demo)",
        handle: "@youdemo",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Malaysian & SE Asian", "Chinese & Cantonese"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        researchTrack: "RL & Agents",
        savedVenueIds: ["chat-thai-haymarket", "auvers-haymarket"],
        vibeNote: "Visiting for RL & agents track — always down for char kway teow.",
        createdAt: BASE_TIME + 100
      }),
      makeProfile({
        id: "sim-hay-priya",
        displayName: "Priya Nair",
        handle: "@priyanair",
        area: "Darling Harbour / ICC Sydney",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Malaysian & SE Asian", "Japanese"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        researchTrack: "LLM Safety & Alignment",
        savedVenueIds: ["chat-thai-haymarket"],
        vibeNote: "Safety & evals researcher staying beside ICC Light Rail.",
        socials: {
          affiliation: "Mila / Montreal",
          researchTrack: "LLM Safety & Alignment",
          xHandle: "@priyanair_ai",
          scholarUrl: "https://scholar.google.com/citations?user=priyanair_demo",
          githubUrl: "https://github.com/priyanair-ml"
        },
        createdAt: BASE_TIME + 200
      }),
      makeProfile({
        id: "sim-hay-marcus",
        displayName: "Marcus Chen",
        handle: "@marcuschen",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Solo traveller friendly table",
        preferredCuisines: ["Chinese & Cantonese", "Malaysian & SE Asian"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        researchTrack: "RL & Agents",
        savedVenueIds: ["chat-thai-haymarket", "mr-wong"],
        triedVenueIds: ["bornga"],
        vibeNote: "First time in Sydney from Singapore, happy to split dumplings & laksa.",
        socials: {
          affiliation: "NUS AI Lab",
          researchTrack: "RL & Agents",
          scholarUrl: "https://www.semanticscholar.org/author/Marcus-Chen-Demo",
          linkedinUrl: "https://www.linkedin.com/in/marcus-chen-ai"
        },
        createdAt: BASE_TIME + 300
      }),
      makeProfile({
        id: "sim-hay-elena",
        displayName: "Elena Rostova",
        handle: "@elenarostova",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Malaysian & SE Asian", "Vietnamese"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        researchTrack: "Multimodal & Vision",
        vibeNote: "Postdoc working on multimodal reasoning, keen for an early 50% table.",
        socials: {
          affiliation: "ETH Zurich",
          researchTrack: "Multimodal & Vision",
          scholarUrl: "https://openreview.net/profile?id=~Elena_Rostova_Demo",
          xHandle: "@erostova_ml"
        },
        createdAt: BASE_TIME + 400
      })
    ],
    extraCompatibleQueue: [
      makeProfile({
        id: "sim-hay-wait1",
        displayName: "Kenji Sato",
        handle: "@kenjisato",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Malaysian & SE Asian", "Japanese"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        vibeNote: "Waitlist backup ready to jump into any Haymarket dinner seat.",
        createdAt: BASE_TIME + 500
      })
    ]
  },
  {
    id: "forming-and-waitlist",
    label: "Forming -> Ready + Waitlist Backfill",
    badge: "2/4 + Waitlist",
    description:
      "Demonstrates both a Forming 2/4 table in Surry Hills (inject compatible diners to step 2/4 Forming -> 3/4 Ready -> 4/4 Full) and a 4/4 Haymarket table with a waiting-pool attendee ready to auto-backfill on any dropout.",
    defaultNowMs: Date.parse("2026-12-08T15:00:00+11:00"),
    profiles: [
      makeProfile({
        id: "sim-form-you",
        displayName: "You (Demo)",
        handle: "@youdemo",
        area: "Surry Hills / Darlinghurst",
        lookingFor: "Foodie deep-dive (split the best dishes)",
        preferredCuisines: ["French & Italian", "Japanese"],
        timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        researchTrack: "AI Systems & Infra",
        savedVenueIds: ["pellegrino-2000", "bar-totti-s-cbd"],
        vibeNote: "Looking to build a 4-person Surry Hills foodie crew for Wednesday.",
        createdAt: BASE_TIME + 100
      }),
      makeProfile({
        id: "sim-form-mei",
        displayName: "Mei Lin",
        handle: "@meilin",
        area: "Surry Hills / Darlinghurst",
        lookingFor: "Foodie deep-dive (split the best dishes)",
        preferredCuisines: ["French & Italian", "Chinese & Cantonese"],
        timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        researchTrack: "AI Systems & Infra",
        savedVenueIds: ["pellegrino-2000"],
        vibeNote: "Crown St pasta + natural wine fan.",
        createdAt: BASE_TIME + 200
      }),
      // Full 4/4 table + 1 waitlist diner in Tue Dec 8 for immediate dropout -> backfill test
      makeProfile({
        id: "sim-wl-a",
        displayName: "Sora Takahashi",
        handle: "@soratakahashi",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Malaysian & SE Asian", "Chinese & Cantonese"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        createdAt: BASE_TIME + 300
      }),
      makeProfile({
        id: "sim-wl-b",
        displayName: "Liam O'Connor",
        handle: "@liamoconnor",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Malaysian & SE Asian", "Japanese"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        createdAt: BASE_TIME + 400
      }),
      makeProfile({
        id: "sim-wl-c",
        displayName: "Amina Yusuf",
        handle: "@aminayusuf",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Malaysian & SE Asian", "Chinese & Cantonese"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        createdAt: BASE_TIME + 500
      }),
      makeProfile({
        id: "sim-wl-d",
        displayName: "Noah Kim",
        handle: "@noahkim",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Chinese & Cantonese", "Malaysian & SE Asian"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        createdAt: BASE_TIME + 600
      }),
      makeProfile({
        id: "sim-wl-waitlist",
        displayName: "Chloe Park (Waitlist)",
        handle: "@chloepark",
        area: "Darling Harbour / ICC Sydney",
        lookingFor: "Solo traveller friendly table",
        preferredCuisines: ["Malaysian & SE Asian"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        vibeNote: "In the waitlist — drops into seat #4 automatically if anyone leaves.",
        createdAt: BASE_TIME + 700
      })
    ],
    extraCompatibleQueue: [
      makeProfile({
        id: "sim-form-join1",
        displayName: "Dev Patel",
        handle: "@devpatel",
        area: "Surry Hills / Darlinghurst",
        lookingFor: "Foodie deep-dive (split the best dishes)",
        preferredCuisines: ["French & Italian", "Japanese"],
        timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        vibeNote: "Joining seat #3 to move the Surry Hills table to Ready!",
        createdAt: BASE_TIME + 800
      }),
      makeProfile({
        id: "sim-form-join2",
        displayName: "Hannah Weber",
        handle: "@hannahweber",
        area: "Surry Hills / Darlinghurst",
        lookingFor: "Solo traveller friendly table",
        preferredCuisines: ["French & Italian"],
        timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        vibeNote: "Filling seat #4 in Surry Hills!",
        createdAt: BASE_TIME + 900
      })
    ]
  },
  {
    id: "dietary-budget-stress",
    label: "Dietary & Budget Stress Test",
    badge: "Veg / Halal / $$$",
    description:
      "6 diners in Thu Late Dinner combining $ Vegan/Vegetarian, $$ Halal-friendly, and a $$$ Steakhouse seeker — verifies hard budget splitting ($ vs $$$), dietary-safe venue picking, and waiting-pool diagnostics.",
    defaultNowMs: Date.parse("2026-12-10T18:15:00+11:00"),
    profiles: [
      makeProfile({
        id: "sim-diet-veg1",
        displayName: "Tessa Bloom",
        handle: "@tessabloom",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Vietnamese", "Malaysian & SE Asian"],
        timeWindow: "Thu Dec 10 · 7:30 PM Late Dinner Drop",
        groupSize: 4,
        budgetTier: "$",
        dietary: "Vegan",
        firstTableOptIn: false,
        vibeNote: "Casual plant-based dinner near Chinatown / CBD.",
        createdAt: BASE_TIME + 100
      }),
      makeProfile({
        id: "sim-diet-veg2",
        displayName: "Arjun Mehta",
        handle: "@arjunmehta",
        area: "CBD / Barangaroo / Circular Quay",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Vietnamese", "Chinese & Cantonese"],
        timeWindow: "Thu Dec 10 · 7:30 PM Late Dinner Drop",
        groupSize: 4,
        budgetTier: "$",
        dietary: "Vegetarian",
        firstTableOptIn: false,
        vibeNote: "Vegetarian grad student keen on quick CBD noodles.",
        createdAt: BASE_TIME + 200
      }),
      makeProfile({
        id: "sim-diet-halal1",
        displayName: "Zayd Al-Mansoor",
        handle: "@zaydalmansoor",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Founders, AI infra & engineering",
        preferredCuisines: ["Malaysian & SE Asian"],
        timeWindow: "Thu Dec 10 · 7:30 PM Late Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "Halal-friendly",
        firstTableOptIn: true,
        vibeNote: "Infra lead looking for verified Halal-friendly Malaysian near ICC.",
        createdAt: BASE_TIME + 300
      }),
      makeProfile({
        id: "sim-diet-halal2",
        displayName: "Fatima Hassan",
        handle: "@fatimahassan",
        area: "Darling Harbour / ICC Sydney",
        lookingFor: "Founders, AI infra & engineering",
        preferredCuisines: ["Malaysian & SE Asian", "Indonesian"],
        timeWindow: "Thu Dec 10 · 7:30 PM Late Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "Halal-friendly",
        firstTableOptIn: true,
        vibeNote: "Halal-friendly laksa or satay within walking distance of ICC.",
        createdAt: BASE_TIME + 400
      }),
      makeProfile({
        id: "sim-diet-halal3",
        displayName: "Omar Farooq",
        handle: "@omarfarooq",
        area: "Haymarket / Chinatown / Ultimo",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["Malaysian & SE Asian"],
        timeWindow: "Thu Dec 10 · 7:30 PM Late Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "Halal-friendly",
        firstTableOptIn: true,
        vibeNote: "Always up for roti canai after Thursday posters.",
        createdAt: BASE_TIME + 500
      }),
      makeProfile({
        id: "sim-diet-steak",
        displayName: "Victor Sterling",
        handle: "@victorsterling",
        area: "Bondi / Coogee / Eastern Suburbs",
        lookingFor: "Post-poster late-night bite & drinks",
        preferredCuisines: ["Steakhouse & Grill"],
        timeWindow: "Thu Dec 10 · 7:30 PM Late Dinner Drop",
        groupSize: 4,
        budgetTier: "$$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        vibeNote: "Splurge Bistecca / Gidley steak table — waiting for another $$$ diner.",
        createdAt: BASE_TIME + 600
      })
    ]
  },
  {
    id: "coffee-1on1-vs-dinner-6",
    label: "1-on-1 Coffee vs 6-Person Dinner",
    badge: "2p + 6p Split",
    description:
      "Pairs 2 morning specialty coffee seekers into a strict 1-on-1 table (picking an open 8:00 AM cafe) alongside 6 CBD dinner seekers into a 6-seat group table.",
    defaultNowMs: Date.parse("2026-12-07T07:00:00+11:00"),
    profiles: [
      makeProfile({
        id: "sim-coffee-1",
        displayName: "Maya Lin",
        handle: "@mayalin",
        area: "Surry Hills / Darlinghurst",
        lookingFor: "Quiet 1-on-1 specialty coffee",
        preferredCuisines: ["Coffee & Brunch", "Bakery & Croissants"],
        timeWindow: "Mon Dec 7 · 8:00 AM Coffee Drop",
        groupSize: 2,
        budgetTier: "$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        researchTrack: "LLM Safety & Alignment",
        savedVenueIds: ["reuben-hills", "single-o"],
        vibeNote: "Pre-tutorial flat white & croissant chat in Surry Hills.",
        createdAt: BASE_TIME + 100
      }),
      makeProfile({
        id: "sim-coffee-2",
        displayName: "Ethan Brooks",
        handle: "@ethanbrooks",
        area: "Surry Hills / Darlinghurst",
        lookingFor: "Quiet 1-on-1 specialty coffee",
        preferredCuisines: ["Coffee & Brunch"],
        timeWindow: "Mon Dec 7 · 8:00 AM Coffee Drop",
        groupSize: 2,
        budgetTier: "$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        researchTrack: "LLM Safety & Alignment",
        savedVenueIds: ["reuben-hills"],
        triedVenueIds: ["paramount-coffee-project"],
        vibeNote: "Pour-over nerd staying near Central / Surry Hills.",
        createdAt: BASE_TIME + 200
      }),
      makeProfile({
        id: "sim-grp6-1",
        displayName: "Grace Wu",
        handle: "@gracewu",
        area: "CBD / Barangaroo / Circular Quay",
        lookingFor: "Foodie deep-dive (split the best dishes)",
        preferredCuisines: ["Chinese & Cantonese", "French & Italian"],
        timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
        groupSize: 6,
        budgetTier: "$$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        createdAt: BASE_TIME + 300
      }),
      makeProfile({
        id: "sim-grp6-2",
        displayName: "Lucas Meyer",
        handle: "@lucasmeyer",
        area: "CBD / Barangaroo / Circular Quay",
        lookingFor: "Foodie deep-dive (split the best dishes)",
        preferredCuisines: ["Chinese & Cantonese", "Steakhouse & Grill"],
        timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
        groupSize: 6,
        budgetTier: "$$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        createdAt: BASE_TIME + 400
      }),
      makeProfile({
        id: "sim-grp6-3",
        displayName: "Sofia Rossi",
        handle: "@sofiarossi",
        area: "CBD / Barangaroo / Circular Quay",
        lookingFor: "Post-poster late-night bite & drinks",
        preferredCuisines: ["French & Italian", "Chinese & Cantonese"],
        timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
        groupSize: 6,
        budgetTier: "$$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        createdAt: BASE_TIME + 500
      }),
      makeProfile({
        id: "sim-grp6-4",
        displayName: "Daniel Cho",
        handle: "@danielcho",
        area: "CBD / Barangaroo / Circular Quay",
        lookingFor: "Foodie deep-dive (split the best dishes)",
        preferredCuisines: ["Chinese & Cantonese", "Japanese"],
        timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
        groupSize: 6,
        budgetTier: "$$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        createdAt: BASE_TIME + 600
      }),
      makeProfile({
        id: "sim-grp6-5",
        displayName: "Nadia Novak",
        handle: "@nadianovak",
        area: "CBD / Barangaroo / Circular Quay",
        lookingFor: "Solo traveller friendly table",
        preferredCuisines: ["Chinese & Cantonese", "French & Italian"],
        timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
        groupSize: 6,
        budgetTier: "$$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        createdAt: BASE_TIME + 700
      }),
      makeProfile({
        id: "sim-grp6-6",
        displayName: "Samir Roy",
        handle: "@samirroy",
        area: "CBD / Barangaroo / Circular Quay",
        lookingFor: "Foodie deep-dive (split the best dishes)",
        preferredCuisines: ["Chinese & Cantonese", "Steakhouse & Grill"],
        timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
        groupSize: 6,
        budgetTier: "$$$",
        dietary: "No restrictions",
        firstTableOptIn: false,
        createdAt: BASE_TIME + 800
      })
    ]
  },
  {
    id: "secret-reveal-countdown",
    label: "Secret Reveal Countdown (T-4h vs T-1h)",
    badge: "Reveal Test",
    description:
      "Starts at 3:00 PM AEDT (4 hours before the 7:00 PM drop) so the restaurant stays sealed under a teaser card. Toggle the simulated clock to T-1h (6:00 PM AEDT) or confirm all 4 seats to watch the secret venue unlock automatically.",
    defaultNowMs: Date.parse("2026-12-08T15:00:00+11:00"),
    profiles: [
      makeProfile({
        id: "sim-rev-1",
        displayName: "You (Demo)",
        handle: "@youdemo",
        area: "CBD / Barangaroo / Circular Quay",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["French & Italian", "Chinese & Cantonese"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        createdAt: BASE_TIME + 100
      }),
      makeProfile({
        id: "sim-rev-2",
        displayName: "Clara Moreau",
        handle: "@claramoreau",
        area: "CBD / Barangaroo / Circular Quay",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["French & Italian", "Japanese"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        createdAt: BASE_TIME + 200
      }),
      makeProfile({
        id: "sim-rev-3",
        displayName: "Owen Wright",
        handle: "@owenwright",
        area: "CBD / Barangaroo / Circular Quay",
        lookingFor: "Solo traveller friendly table",
        preferredCuisines: ["French & Italian", "Chinese & Cantonese"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        createdAt: BASE_TIME + 300
      }),
      makeProfile({
        id: "sim-rev-4",
        displayName: "Yuna Park",
        handle: "@yunapark",
        area: "Darling Harbour / ICC Sydney",
        lookingFor: "Casual research chat (no pitch decks)",
        preferredCuisines: ["French & Italian", "Korean"],
        timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
        groupSize: 4,
        budgetTier: "$$",
        dietary: "No restrictions",
        firstTableOptIn: true,
        createdAt: BASE_TIME + 400
      })
    ]
  }
];

let syntheticCounter = 1;

export function createCompatibleSandboxDiner(
  seedProfile?: TableMatchProfile,
  overrideTimeWindow?: string
): TableMatchProfile {
  const names = [
    "Kenji Sato",
    "Mina Kovács",
    "Rohan Verma",
    "Camille Laurent",
    "Tarek Mansour",
    "Freya Lindqvist"
  ];
  const idx = syntheticCounter++;
  const displayName = `${names[(idx - 1) % names.length]} #${idx}`;
  return makeProfile({
    id: `sim-dyn-${Date.now()}-${idx}`,
    displayName,
    area: seedProfile?.area || SYDNEY_AREAS[0],
    lookingFor: seedProfile?.lookingFor || LOOKING_FOR_OPTIONS[0],
    preferredCuisines:
      seedProfile?.preferredCuisines && seedProfile.preferredCuisines.length > 0
        ? [...seedProfile.preferredCuisines]
        : ["Malaysian & SE Asian", "Chinese & Cantonese"],
    timeWindow:
      overrideTimeWindow || seedProfile?.timeWindow || DROP_WINDOWS[3],
    groupSize: seedProfile?.groupSize || 4,
    budgetTier: seedProfile?.budgetTier || "$$",
    dietary: seedProfile?.dietary || "No restrictions",
    firstTableOptIn: seedProfile?.firstTableOptIn ?? true,
    vibeNote: "Simulated compatible NeurIPS attendee injected from Test Lab.",
    createdAt: Date.now() + idx
  });
}
