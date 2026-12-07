import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { loadAtlasData } from "@/lib/venues-data";
import type { MeetupItem } from "@/lib/types";
import { MeetupsView } from "@/components/MeetupsView";
import {
  BLUESKY_INTENT_COMPOSE_BASE,
  X_INTENT_POST_BASE
} from "@/lib/x-post-intent";

const { venues: REAL_VENUES } = loadAtlasData();

const SAMPLE_MEETUP: MeetupItem = {
  id: "meetup-open-1",
  title: "RL & Agents Early Table",
  venueId: "ho-jiak-haymarket",
  venueName: "Ho Jiak",
  neighborhood: "Haymarket",
  startsAtIso: "2026-12-08T07:00:00.000Z",
  dateGroup: "Tue Dec 8",
  timeLabel: "6:00 PM",
  hostName: "Alex",
  hostHandle: "@alex_ml",
  hostSocials: {
    affiliation: "Stanford AI Lab",
    researchTrack: "RL & Agents",
    xHandle: "@alex_ml",
    scholarUrl: "https://scholar.google.com/citations?user=alex123"
  },
  seatsTotal: 4,
  rsvpCount: 1,
  interestedCount: 0,
  bookingMode: "host_first_table",
  dealNote: "Host booked a First Table (50% off food for up to 4 guests).",
  sourceLabel: "Host First Table · 50% Off",
  description: "Splitting laksa and charsiu before evening posters.",
  isOfficialSideEvent: false,
  isHost: true,
  attendeeHandles: []
};

describe("MeetupsView — Post on X, Bluesky, host socials & waitlist flows", () => {
  it("renders short /t/[id] Post on X and Bluesky intent buttons plus host socials on each meetup card", () => {
    render(
      <MeetupsView
        meetups={[SAMPLE_MEETUP]}
        venues={REAL_VENUES}
        rsvpState={{}}
        onToggleRsvp={vi.fn()}
        onCreateMeetup={vi.fn()}
        userDisplayName="Alex"
      />
    );

    const postLink = screen.getByRole("link", {
      name: /Post RL & Agents Early Table on X/i
    });
    expect(postLink).toHaveAttribute("target", "_blank");
    expect(postLink).toHaveAttribute("rel", "noopener noreferrer");

    const parsed = new URL(postLink.getAttribute("href")!);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(X_INTENT_POST_BASE);
    expect(parsed.searchParams.get("text")).toContain("Looking for 3 people");
    expect(parsed.searchParams.get("text")).toContain("Ho Jiak (Haymarket)");
    expect(parsed.searchParams.get("url")).toContain("/t/meetup-open-1");
    expect(parsed.searchParams.get("via")).toBe("wheresgoodfood");
    expect(
      screen.getAllByRole("link", { name: /Post .*on X/i }).length
    ).toBe(1);
    expect(
      screen.queryByRole("link", { name: /^Post on X$/i })
    ).not.toBeInTheDocument();

    const bskyLink = screen.getByRole("link", {
      name: /Post RL & Agents Early Table on Bluesky/i
    });
    expect(bskyLink).toHaveAttribute("target", "_blank");
    expect(bskyLink).toHaveAttribute("rel", "noopener noreferrer");
    const parsedBsky = new URL(bskyLink.getAttribute("href")!);
    expect(`${parsedBsky.origin}${parsedBsky.pathname}`).toBe(
      BLUESKY_INTENT_COMPOSE_BASE
    );
    expect(parsedBsky.searchParams.get("text")).toContain("/t/meetup-open-1");

    // Host social & academic badges appear on the meetup card
    expect(screen.getByText("Stanford AI Lab")).toBeInTheDocument();
    expect(screen.getByText("RL & Agents")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "@alex_ml" })).toHaveAttribute(
      "href",
      "https://x.com/alex_ml"
    );
    expect(
      screen.getByRole("link", { name: /Google Scholar/i })
    ).toBeInTheDocument();
  });

  it("opens an editable Post on X & Bluesky banner immediately after publishing with the /t/[id] short URL", async () => {
    const user = userEvent.setup();
    const onCreateMeetup = vi.fn().mockResolvedValue("k57liveid999");

    render(
      <MeetupsView
        meetups={[SAMPLE_MEETUP]}
        venues={REAL_VENUES}
        rsvpState={{}}
        onToggleRsvp={vi.fn()}
        onCreateMeetup={onCreateMeetup}
        userDisplayName="Alex"
      />
    );

    await user.click(
      screen.getByRole("button", { name: /\+ Host a Group Table/i })
    );
    await user.type(
      screen.getByPlaceholderText(/RL & Agents Early First Table/i),
      "Systems & Infra Dinner"
    );
    await user.type(
      screen.getByPlaceholderText(/Booking under Pat/i),
      "Secret host note under Alex"
    );
    await user.click(
      screen.getByRole("button", { name: /Publish Live Table/i })
    );

    expect(onCreateMeetup).toHaveBeenCalledTimes(1);

    const banner = await screen.findByRole("region", {
      name: /Share published table on X/i
    });
    expect(banner).toBeInTheDocument();

    const textarea = screen.getByLabelText(/Edit X post draft/i);
    expect((textarea as HTMLTextAreaElement).value).toContain(
      "Systems & Infra Dinner"
    );
    expect((textarea as HTMLTextAreaElement).value).not.toContain(
      "Secret host note under Alex"
    );

    const bannerLinks = Array.from(banner.querySelectorAll("a"));
    const bannerPostLink = bannerLinks.find((a) =>
      a.textContent?.includes("Post on X")
    );
    const bannerBskyLink = bannerLinks.find((a) =>
      a.textContent?.includes("Bluesky")
    );
    expect(bannerPostLink).toBeDefined();
    expect(bannerBskyLink).toBeDefined();
    expect(bannerPostLink).toHaveAttribute("target", "_blank");
    expect(bannerPostLink).toHaveAttribute("rel", "noopener noreferrer");

    const initialHref = new URL(bannerPostLink!.getAttribute("href")!);
    expect(initialHref.searchParams.get("url")).toContain("/t/k57liveid999");
    expect(initialHref.searchParams.get("via")).toBe("wheresgoodfood");

    const bskyHref = new URL(bannerBskyLink!.getAttribute("href")!);
    expect(`${bskyHref.origin}${bskyHref.pathname}`).toBe(
      BLUESKY_INTENT_COMPOSE_BASE
    );
    expect(bskyHref.searchParams.get("text")).toContain("/t/k57liveid999");

    await user.type(textarea, " @NeurIPSConf");
    const updatedHref = new URL(bannerPostLink!.getAttribute("href")!);
    expect(updatedHref.searchParams.get("text")).toContain("@NeurIPSConf");
  });

  it("labels the secondary button Join Waitlist / On Waitlist when a community table is full", () => {
    const fullMeetup: MeetupItem = {
      ...SAMPLE_MEETUP,
      id: "meetup-full-1",
      seatsTotal: 4,
      rsvpCount: 4,
      interestedCount: 2,
      isHost: false
    };

    const { rerender } = render(
      <MeetupsView
        meetups={[fullMeetup]}
        venues={REAL_VENUES}
        rsvpState={{}}
        onToggleRsvp={vi.fn()}
        onCreateMeetup={vi.fn()}
        userDisplayName="Guest"
      />
    );

    expect(
      screen.getByRole("button", { name: /Join Waitlist/i })
    ).toBeInTheDocument();

    rerender(
      <MeetupsView
        meetups={[fullMeetup]}
        venues={REAL_VENUES}
        rsvpState={{ "meetup-full-1": "interested" }}
        onToggleRsvp={vi.fn()}
        onCreateMeetup={vi.fn()}
        userDisplayName="Guest"
      />
    );

    expect(
      screen.getByRole("button", { name: /On Waitlist/i })
    ).toBeInTheDocument();
  });
});
