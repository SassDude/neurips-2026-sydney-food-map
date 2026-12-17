import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FoodDeciderCarousel } from "@/components/FoodDeciderCarousel";
import {
  DEFAULT_FOOD_FINDER_QUERY,
  rankFoodFinderVenues,
  type FoodFinderQuery
} from "@/lib/food-finder";
import type { Venue } from "@/lib/types";

function makeVenue(overrides: Partial<Venue> & { id: string; name: string }): Venue {
  return {
    city: "sydney",
    canonical_name: overrides.name.toLowerCase(),
    rank: 1,
    tier: "must_visit",
    citations: 4,
    recent_30d_mentions: 2,
    hot_30d: true,
    business_status: "OPERATIONAL",
    last_verified_label: "Verified Dec 2026",
    category: "Asian & Chinatown",
    cuisine: "Japanese",
    neighborhood: "Haymarket",
    address: "1 Dixon St, Sydney NSW",
    lat: -33.878,
    lng: 151.204,
    dist_km: 0.5,
    walk_min: 6,
    transit_label: "6m walk",
    tips: "Order the tonkotsu ramen.",
    price: "$$",
    google_rating: 4.6,
    google_reviews: 800,
    sentiment_score: 90,
    pros: ["Quick counter seating"],
    dietary_tags: [],
    sources: ["x"],
    handles: [],
    creators: [],
    photos: [],
    tiktok_videos: [],
    instagram_reels: [],
    youtube_videos: [],
    featured_reviews: [],
    urls: {
      google_maps_exact: "https://maps.google.com/?q=test",
      directions_from_here: "https://maps.google.com/?daddr=test",
      directions_from_icc: "https://maps.google.com/?saddr=ICC&daddr=test",
      apple_maps: "https://maps.apple.com/?q=test",
      tiktok_search: "https://www.tiktok.com/search?q=test",
      instagram_direct: "https://www.instagram.com/",
      google_reviews: "https://maps.google.com/?q=test",
      opentable_search: "https://www.opentable.com.au/",
      yelp_search: "https://www.yelp.com/",
      zomato_search: "https://www.zomato.com/",
      tripadvisor_search: "https://www.tripadvisor.com.au/",
      foursquare_search: "https://foursquare.com/",
      resy_search: "https://resy.com/",
      broadsheet_search: "https://www.broadsheet.com.au/",
      goodfood_search: "https://www.goodfood.com.au/",
      timeout_search: "https://www.timeout.com/sydney",
      concrete_playground_search: "https://concreteplayground.com/sydney",
      ubereats_search: "https://www.ubereats.com/au",
      doordash_search: "https://www.doordash.com/",
      uber_ride: "https://m.uber.com/",
      osm_map: "https://www.openstreetmap.org/"
    },
    ...overrides
  };
}

const SAMPLE_VENUES: Venue[] = [
  makeVenue({
    id: "gogyo",
    hours_verified: true,
    hours_summary: "Daily 5–10pm",
    hours_schedule: Object.fromEntries(Array.from({ length: 7 }, (_, day) => [day, [[17, 22]]])),
    name: "Gogyo Surry Hills",
    cuisine: "Japanese",
    price: "$$",
    citations: 5,
    google_rating: 4.7,
    sentiment_score: 92,
    dist_km: 1.3,
    walk_min: 16
  }),
  makeVenue({
    id: "single-o",
    name: "Single O",
    cuisine: "Coffee & Brunch",
    category: "Coffee & Cafes",
    price: "$",
    citations: 5,
    google_rating: 4.8,
    sentiment_score: 95,
    dist_km: 1.1,
    walk_min: 14
  }),
  makeVenue({
    id: "woodcut",
    name: "Woodcut",
    cuisine: "Steakhouse & Grill",
    category: "Steak & Bistro",
    price: "$$$$",
    citations: 4,
    google_rating: 4.6,
    sentiment_score: 88,
    dist_km: 0.7,
    walk_min: 9
  })
];

function ControlledCarousel({
  initialQuery = DEFAULT_FOOD_FINDER_QUERY,
  onSpin = vi.fn(),
  onApplyToAtlas = vi.fn(),
  onInspectVenue = vi.fn()
}: {
  initialQuery?: FoodFinderQuery;
  onSpin?: (override?: FoodFinderQuery) => void;
  onApplyToAtlas?: (q: FoodFinderQuery, exactCount: number) => void;
  onInspectVenue?: (v: Venue) => void;
}) {
  const [query, setQuery] = React.useState<FoodFinderQuery>(initialQuery);
  const ranking = React.useMemo(
    () =>
      rankFoodFinderVenues({
        venues: SAMPLE_VENUES,
        query,
        origin: { lat: -33.875, lng: 151.199 }
      }),
    [query]
  );

  return (
    <FoodDeciderCarousel
      cityName="Sydney"
      hubShort="ICC"
      query={query}
      onChange={setQuery}
      ranking={ranking}
      pickedVenue={null}
      spinning={false}
      onSpin={onSpin}
      onApplyToAtlas={onApplyToAtlas}
      onInspectVenue={onInspectVenue}
      gpsActive={false}
      onRequestGps={vi.fn()}
    />
  );
}

describe("FoodDeciderCarousel", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows What do you feel like? with Roulette first and spins when clicked", async () => {
    const user = userEvent.setup();
    const onSpin = vi.fn();

    render(<ControlledCarousel onSpin={onSpin} />);

    expect(
      screen.getByRole("heading", { name: /What do you feel like\?/i })
    ).toBeInTheDocument();

    const rouletteBtn = screen.getByRole("button", {
      name: /Roulette · Surprise Me/i
    });
    expect(rouletteBtn).toBeInTheDocument();

    await user.click(rouletteBtn);
    expect(onSpin).toHaveBeenCalledTimes(1);
    expect(onSpin.mock.calls[0][0]).toMatchObject({ feeling: "roulette" });
  });

  it("navigates across all 4 questions, updates live match counts, and applies filters to atlas", async () => {
    const user = userEvent.setup();
    const onApply = vi.fn();

    render(<ControlledCarousel onApplyToAtlas={onApply} />);

    // Slide 0 -> select Quick Lunch
    await user.click(screen.getByRole("button", { name: /Quick Lunch/i }));
    expect(screen.getByTestId("finder-match-pill")).toHaveTextContent(/^1 dining spot$/);

    // Next -> Slide 1 ("When do you want it?")
    await user.click(screen.getByRole("button", { name: /Next: When/i }));
    expect(
      screen.getByRole("heading", { name: /When do you want it\?/i })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /^Tonight\b/i }));

    // Next -> Slide 2 ("How far would you travel?")
    await user.click(screen.getByRole("button", { name: /Next: Distance/i }));
    expect(
      screen.getByRole("heading", { name: /How far would you travel\?/i })
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Easy walk/i }));

    // Next -> Slide 3 ("Benchmark score & cost") & ensure no button has exact text "≤ $$"
    await user.click(
      screen.getByRole("button", { name: /Next: Score & Cost/i })
    );
    expect(
      screen.getByRole("heading", { name: /Benchmark score & cost/i })
    ).toBeInTheDocument();

    const allButtons = screen.getAllByRole("button");
    expect(
      allButtons.some((b) => (b.textContent || "").trim() === "≤ $$")
    ).toBe(false);

    await user.click(screen.getByRole("button", { name: /70\+ Top Tier/i }));
    await user.click(screen.getByRole("button", { name: /\$\$ Casual/i }));

    // Back works and returns to Slide 2
    await user.click(screen.getByRole("button", { name: /^Back$/i }));
    expect(
      screen.getByRole("heading", { name: /How far would you travel\?/i })
    ).toBeInTheDocument();

    // Jump straight back to Slide 3 via step pill and apply
    await user.click(screen.getByRole("button", { name: /4\. Score & Cost/i }));
    await user.click(
      screen.getByRole("button", { name: /Apply to Map & List \(1\)/i })
    );

    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply.mock.calls[0][0]).toMatchObject({
      feeling: "lunch",
      when: "tonight",
      distance: "walk_20",
      minBenchScore: 70,
      maxPrice: "$$"
    });
    expect(onApply.mock.calls[0][1]).toBe(1);
  });

  it("renders graceful relaxed picks message when strict filters hit 0 exact matches", () => {
    render(
      <ControlledCarousel
        initialQuery={{
          ...DEFAULT_FOOD_FINDER_QUERY,
          feeling: "dinner",
          distance: "walk_10",
          maxPrice: "$"
        }}
      />
    );

    expect(screen.getByTestId("finder-match-pill")).toHaveTextContent(
      /Closest picks/i
    );
    expect(
      screen.getByText(/Nothing matched every constraint — showing top spots for that craving/i)
    ).toBeInTheDocument();
  });
});
