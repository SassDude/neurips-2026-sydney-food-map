import React from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ListsView } from "@/components/BenchAndListsViews";
import { ListBuilder } from "@/components/ListBuilder";
import type { UserListItem, Venue } from "@/lib/types";

function makeVenue(id: string, name: string): Venue {
  return {
    id,
    city: "sydney",
    canonical_name: name.toLowerCase(),
    name,
    rank: 1,
    tier: "must_visit",
    citations: 3,
    recent_30d_mentions: 2,
    hot_30d: true,
    business_status: "OPERATIONAL",
    last_verified_label: "Verified Dec 2026",
    category: "Restaurant",
    cuisine: "Japanese",
    neighborhood: "Darling Harbour",
    address: "1 Harbour St, Sydney NSW",
    lat: -33.875,
    lng: 151.2,
    dist_km: 0.4,
    walk_min: 5,
    transit_label: "5m walk",
    tips: "Book ahead or arrive early.",
    pros: ["Great lunch"],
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
    }
  };
}

const SAMPLE_VENUES: Venue[] = [
  makeVenue("spot-1", "Gogyo Surry Hills"),
  makeVenue("spot-2", "Hubert Sydney")
];

describe("Anonymous-first lists & shareable shortlists", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("defaults ListBuilder to private local mode when signed out and shows sign-in note only for public/collab", async () => {
    const user = userEvent.setup();
    const onCreateList = vi.fn().mockResolvedValue(true);

    render(
      <ListBuilder
        city="sydney"
        venues={SAMPLE_VENUES}
        savedIds={new Set(["spot-1"])}
        triedMap={{}}
        userDisplayName="Sydney Diner"
        isAuthenticated={false}
        onCreateList={onCreateList}
        onClose={vi.fn()}
      />
    );

    expect(
      screen.getByText(
        /Saves right on this device with a 1-tap share link — no account required/i
      )
    ).toBeInTheDocument();

    const submitBtn = screen.getByRole("button", {
      name: /Save Local List \(No Sign-In\)/i
    });
    expect(submitBtn).toBeInTheDocument();

    await user.type(
      screen.getByPlaceholderText(/List title/i),
      "Quick ICC Noodles"
    );
    await user.click(submitBtn);

    expect(onCreateList).toHaveBeenCalledTimes(1);
    expect(onCreateList.mock.calls[0][0]).toMatchObject({
      title: "Quick ICC Noodles",
      isPublic: false,
      collaborative: false,
      venueIds: ["spot-1"]
    });
  });

  it("warns in ListBuilder when signed-out user toggles Public mode", async () => {
    const user = userEvent.setup();

    render(
      <ListBuilder
        city="sydney"
        venues={SAMPLE_VENUES}
        savedIds={new Set(["spot-1"])}
        triedMap={{}}
        userDisplayName="Sydney Diner"
        isAuthenticated={false}
        onCreateList={vi.fn()}
        onClose={vi.fn()}
      />
    );

    await user.click(
      screen.getByRole("button", { name: /Public \(Upvotable\)/i })
    );

    expect(
      screen.getByText(
        /Publishing publicly or collaborating requires quick sign-in/i
      )
    ).toBeInTheDocument();
  });

  it("renders Share Link controls on saved spots and private local lists when signed out", async () => {
    const user = userEvent.setup();
    const onShareList = vi.fn();
    const onShareSavedShortlist = vi.fn();

    const localPrivateList: UserListItem = {
      id: "list-1733550000000",
      city: "sydney",
      title: "Local ICC Favorites",
      description: "Saved offline without signing in",
      authorName: "Sydney Diner",
      authorHandle: "@diner",
      venueIds: ["spot-1", "spot-2"],
      isPublic: false,
      isOwner: true,
      canEdit: true,
      upvotes: 1,
      createdAtLabel: "Just now"
    };

    render(
      <ListsView
        city="sydney"
        cityName="Sydney"
        venues={SAMPLE_VENUES}
        savedIds={new Set(["spot-1"])}
        triedMap={{}}
        lists={[localPrivateList]}
        exportHistory={[]}
        userDisplayName="Sydney Diner"
        isAuthenticated={false}
        onCreateList={vi.fn()}
        onUpvoteList={vi.fn()}
        onTrackListExport={vi.fn()}
        onShareList={onShareList}
        onShareSavedShortlist={onShareSavedShortlist}
        onOpenVenue={vi.fn()}
        onViewListOnMap={vi.fn()}
      />
    );

    await user.click(screen.getByLabelText("More actions for Local ICC Favorites"));

    const shareButtons = screen.getAllByRole("button", { name: "Share Link" });
    expect(shareButtons.length).toBe(2);

    await user.click(shareButtons[0]);
    expect(onShareSavedShortlist).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(/copied to clipboard/i)).not.toBeInTheDocument();

    await user.click(shareButtons[1]);
    expect(onShareList).toHaveBeenCalledWith(localPrivateList);
    expect(screen.queryByText(/share link copied/i)).not.toBeInTheDocument();
  });
});
