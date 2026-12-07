import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { loadAtlasData } from "@/lib/venues-data";
import { formMatchedTables } from "@/lib/matching";
import { MATCH_SCENARIO_PRESETS } from "@/lib/matching-scenarios";
import { TableMatchView } from "@/components/TableMatchView";
import type { TableMatchState } from "@/lib/types";
import {
  BLUESKY_INTENT_COMPOSE_BASE,
  X_INTENT_POST_BASE
} from "@/lib/x-post-intent";

const { venues: REAL_VENUES } = loadAtlasData();

const CUISINES = Array.from(
  new Set(
    REAL_VENUES.filter(
      (v) => v.cuisine && v.cuisine !== "Conference HQ"
    ).map((v) => v.cuisine)
  )
).sort();

describe("TableMatchView — end-to-end people matching & post-match UI flows", () => {
  it("renders a clean empty live pool with zero fake profiles by default", () => {
    render(
      <TableMatchView
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        onJoinMatch={vi.fn()}
        userDisplayName="Alex"
      />
    );

    expect(
      screen.getByText(/Zero fake profiles are seeded here/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: /Matched tables/i })
    ).not.toBeInTheDocument();
  });

  it("submits the Join Drop form cleanly into the live pool callback", async () => {
    const user = userEvent.setup();
    const onJoinMatch = vi.fn();

    render(
      <TableMatchView
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        onJoinMatch={onJoinMatch}
        userDisplayName="Alex"
      />
    );

    await user.type(
      screen.getByPlaceholderText(/Short intro/i),
      "Visiting for NeurIPS RL workshop"
    );
    await user.click(screen.getByRole("button", { name: /Join This Drop/i }));

    expect(onJoinMatch).toHaveBeenCalledTimes(1);
    expect(onJoinMatch.mock.calls[0][0]).toMatchObject({
      displayName: "Alex",
      timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
      groupSize: 4,
      budgetTier: "$$",
      vibeNote: "Visiting for NeurIPS RL workshop"
    });
    expect(
      screen.getByText(/Added to the NeurIPS Week Drop pool/i)
    ).toBeInTheDocument();
  });

  it("runs the full post-match dinner journey in Sandbox Mode without touching live pool", async () => {
    const user = userEvent.setup();
    const onJoinMatch = vi.fn();
    const onPublishToMeetups = vi.fn();

    const preset = MATCH_SCENARIO_PRESETS.find(
      (p) => p.id === "haymarket-first-table-4"
    )!;
    const expectedMatch = formMatchedTables(preset.profiles, REAL_VENUES, {
      nowMs: preset.defaultNowMs
    }).tables[0];
    const primaryVenueName = expectedMatch.selectedVenue!.venue.name;
    const backupVenueName = expectedMatch.venuePicks[1].venue.name;

    render(
      <TableMatchView
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        onJoinMatch={onJoinMatch}
        onPublishToMeetups={onPublishToMeetups}
        userDisplayName="Alex"
      />
    );

    // 1. Open Test Matching Lab & load 4-person Haymarket First Table dinner
    await user.click(screen.getByRole("button", { name: /Test Matching Lab/i }));
    await user.click(
      screen.getByRole("button", { name: /4-Person First Table Dinner/i })
    );

    const matchedSection = screen.getByRole("region", { name: /Matched tables/i });
    expect(matchedSection).toBeInTheDocument();
    expect(within(matchedSection).getByText(/Full Table · 4\/4 seats/i)).toBeInTheDocument();
    expect(within(matchedSection).getByText(/Priya Nair/i)).toBeInTheDocument();

    // 2. Confirm My Seat -> status transitions to Seats Confirmed
    await user.click(
      within(matchedSection).getByRole("button", { name: /Confirm My Seat/i })
    );
    expect(
      within(matchedSection).getByRole("button", { name: /Seat Confirmed/i })
    ).toBeInTheDocument();

    // 3. Reveal Secret Table Now -> unlocks real venue name & backup switcher
    expect(
      within(matchedSection).queryByText(primaryVenueName)
    ).not.toBeInTheDocument();
    await user.click(
      within(matchedSection).getByRole("button", {
        name: /Reveal Secret Table Now/i
      })
    );
    expect(
      within(matchedSection).getAllByText(primaryVenueName).length
    ).toBeGreaterThanOrEqual(1);

    // 4. Switch to Backup Venue (#2)
    await user.click(
      within(matchedSection).getByRole("button", {
        name: (accessibleName) =>
          accessibleName.includes("#2") && accessibleName.includes(backupVenueName)
      })
    );
    expect(
      within(matchedSection).getAllByText(backupVenueName).length
    ).toBeGreaterThanOrEqual(1);

    // 5. Volunteer as Table Captain & Mark Table Booked
    await user.click(
      within(matchedSection).getByRole("button", {
        name: /Volunteer as Table Captain/i
      })
    );
    expect(
      within(matchedSection).getByRole("button", {
        name: /Table Captain:/i
      })
    ).toBeInTheDocument();

    await user.click(
      within(matchedSection).getByRole("button", { name: /Mark Table Booked/i })
    );
    await user.type(
      within(matchedSection).getByPlaceholderText(/Confirmation note/i),
      "Booked 7:00 PM First Table under Priya"
    );
    await user.click(
      within(matchedSection).getByRole("button", { name: /Confirm Booking/i })
    );
    expect(
      within(matchedSection).getByText(/Booked: Booked 7:00 PM First Table under Priya/i)
    ).toBeInTheDocument();

    // 6. Send a check-in chat message
    await user.type(
      within(matchedSection).getByPlaceholderText(/Drop a quick check-in note/i),
      "Running 5 min behind at ICC!"
    );
    await user.click(within(matchedSection).getByRole("button", { name: /^Send$/i }));
    expect(
      within(matchedSection).getByText(/Running 5 min behind at ICC!/i)
    ).toBeInTheDocument();

    // 7. Publish to Meetups fires callback with matched backup venue & 4 seats
    await user.click(
      within(matchedSection).getByRole("button", {
        name: /Publish to Meetups/i
      })
    );
    expect(onPublishToMeetups).toHaveBeenCalledTimes(1);
    expect(onPublishToMeetups.mock.calls[0][0]).toMatchObject({
      venueName: backupVenueName,
      seatsTotal: 4,
      rsvpCount: 4
    });

    // Live pool callback was never polluted during Sandbox Mode
    expect(onJoinMatch).not.toHaveBeenCalled();

    // 8. Exit Sandbox returns to clean empty state
    await user.click(screen.getByRole("button", { name: /Exit Sandbox/i }));
    expect(
      screen.getByText(/Zero fake profiles are seeded here/i)
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("region", { name: /Matched tables/i })
    ).not.toBeInTheDocument();
  });

  it("enforces secret venue lock at T-4h and auto-unlocks when toggling simulated clock to T-1h", async () => {
    const user = userEvent.setup();
    const preset = MATCH_SCENARIO_PRESETS.find(
      (p) => p.id === "secret-reveal-countdown"
    )!;
    const expectedVenue = formMatchedTables(preset.profiles, REAL_VENUES, {
      nowMs: preset.defaultNowMs
    }).tables[0].selectedVenue!.venue.name;

    render(
      <TableMatchView
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        onJoinMatch={vi.fn()}
        userDisplayName="Alex"
      />
    );

    await user.click(screen.getByRole("button", { name: /Test Matching Lab/i }));
    await user.click(
      screen.getByRole("button", { name: /Secret Reveal Countdown/i })
    );

    expect(screen.getByText(/Secret Restaurant Sealed/i)).toBeInTheDocument();
    expect(screen.queryByText(expectedVenue)).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /T-1h Auto-Revealed/i }));
    expect(screen.getAllByText(expectedVenue).length).toBeGreaterThanOrEqual(1);
    expect(
      screen.getByText(/Unlocked \(within 2h of drop\)/i)
    ).toBeInTheDocument();
  });

  it("handles dropout and waitlist backfill automatically in Forming + Waitlist scenario", async () => {
    const user = userEvent.setup();

    render(
      <TableMatchView
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        onJoinMatch={vi.fn()}
        userDisplayName="Alex"
      />
    );

    await user.click(screen.getByRole("button", { name: /Test Matching Lab/i }));
    await user.click(
      screen.getByRole("button", { name: /Forming -> Ready \+ Waitlist Backfill/i })
    );

    // Chloe Park (Waitlist) starts in Waiting Pool, Noah Kim starts seated in 4/4 table
    const matchedSection = screen.getByRole("region", { name: /Matched tables/i });
    expect(
      within(matchedSection).queryByText(/Chloe Park \(Waitlist\)/i)
    ).not.toBeInTheDocument();
    expect(within(matchedSection).getByText(/Noah Kim/i)).toBeInTheDocument();

    // Simulate Noah Kim dropping out -> Chloe Park automatically backfills into the matched table!
    await user.click(
      within(matchedSection).getByRole("button", {
        name: /Simulate Dropout \(Noah\)/i
      })
    );

    expect(
      within(matchedSection).getByText(/Chloe Park \(Waitlist\)/i)
    ).toBeInTheDocument();
    expect(
      within(matchedSection).queryByText(/Noah Kim/i)
    ).not.toBeInTheDocument();
  });

  it("includes Research Track and user saved/tried venues in Join Drop and renders Shared Wishlist chips", async () => {
    const user = userEvent.setup();
    const onJoinMatch = vi.fn();

    render(
      <TableMatchView
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        userDisplayName="Alex"
        userSavedVenueIds={["ho-jiak-haymarket"]}
        userTriedVenueIds={["bornga"]}
        onJoinMatch={onJoinMatch}
      />
    );

    await user.selectOptions(
      screen.getByLabelText(/NeurIPS Research Track/i),
      "RL & Agents"
    );
    await user.click(screen.getByRole("button", { name: /Join This Drop/i }));

    expect(onJoinMatch).toHaveBeenCalledTimes(1);
    expect(onJoinMatch.mock.calls[0][0].researchTrack).toBe("RL & Agents");
    expect(onJoinMatch.mock.calls[0][0].savedVenueIds).toEqual([
      "ho-jiak-haymarket"
    ]);
    expect(onJoinMatch.mock.calls[0][0].triedVenueIds).toEqual(["bornga"]);

    // Verify Shared Wishlist chips appear when loading Scenario 1
    await user.click(screen.getByRole("button", { name: /Test Matching Lab/i }));
    await user.click(
      screen.getByRole("button", { name: /4-Person First Table Dinner/i })
    );
    const matchedSection = screen.getByRole("region", { name: /Matched tables/i });
    expect(within(matchedSection).getByText(/Shared Wishlist:/i)).toBeInTheDocument();
    expect(
      within(matchedSection).getByText(/Chat Thai Haymarket \(You, Marcus, Priya\)/i)
    ).toBeInTheDocument();
  });

  it("exposes Find Diners on X for live forming tables without leaking unrevealed venues and hides it in Sandbox Mode", async () => {
    const preset = MATCH_SCENARIO_PRESETS.find(
      (p) => p.id === "secret-reveal-countdown"
    )!;
    const formingProfiles = preset.profiles.slice(0, 3);

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T12:00:00+11:00"));
    try {
      const expectedTable = formMatchedTables(formingProfiles, REAL_VENUES, {
        nowMs: Date.now()
      }).tables[0];
      const secretVenueName = expectedTable.selectedVenue!.venue.name;
      expect(expectedTable.isRevealed).toBe(false);
      expect(expectedTable.openSeats).toBeGreaterThan(0);

      const { rerender, unmount } = render(
        <TableMatchView
          matches={formingProfiles}
          venues={REAL_VENUES}
          cuisines={CUISINES}
          onJoinMatch={vi.fn()}
          userDisplayName="Alex"
        />
      );

      const matchedSection = screen.getByRole("region", {
        name: /Matched tables/i
      });
      const findLink = within(matchedSection).getByRole("link", {
        name: /Find Diners on X/i
      });
      expect(findLink).toHaveAttribute("target", "_blank");
      expect(findLink).toHaveAttribute("rel", "noopener noreferrer");

      const unrevealedHref = new URL(findLink.getAttribute("href")!);
      expect(`${unrevealedHref.origin}${unrevealedHref.pathname}`).toBe(
        X_INTENT_POST_BASE
      );
      expect(unrevealedHref.searchParams.get("text")).toContain(
        "Secret spot reveals 2h prior"
      );
      expect(unrevealedHref.searchParams.get("text")).not.toContain(
        secretVenueName
      );

      const bskyUnrevealed = within(matchedSection).getByRole("link", {
        name: /^Bluesky$/i
      });
      const bskyUnrevealedHref = new URL(bskyUnrevealed.getAttribute("href")!);
      expect(`${bskyUnrevealedHref.origin}${bskyUnrevealedHref.pathname}`).toBe(
        BLUESKY_INTENT_COMPOSE_BASE
      );
      expect(bskyUnrevealedHref.searchParams.get("text")).not.toContain(
        secretVenueName
      );

      const revealedState: Record<string, TableMatchState> = {
        [expectedTable.matchKey]: {
          matchKey: expectedTable.matchKey,
          timeWindow: expectedTable.timeWindow,
          venueId: expectedTable.selectedVenue!.venue.id,
          bookingStatus: "unbooked",
          revealedEarly: true,
          confirmations: {},
          messages: [],
          updatedAt: Date.now()
        }
      };

      rerender(
        <TableMatchView
          matches={formingProfiles}
          venues={REAL_VENUES}
          cuisines={CUISINES}
          matchStates={revealedState}
          onJoinMatch={vi.fn()}
          userDisplayName="Alex"
        />
      );

      const revealedLink = within(matchedSection).getByRole("link", {
        name: /Find Diners on X/i
      });
      const revealedHref = new URL(revealedLink.getAttribute("href")!);
      expect(revealedHref.searchParams.get("text")).toContain(secretVenueName);
      expect(revealedHref.searchParams.get("via")).toBe("wheresgoodfood");

      const bskyRevealed = within(matchedSection).getByRole("link", {
        name: /^Bluesky$/i
      });
      const bskyRevealedHref = new URL(bskyRevealed.getAttribute("href")!);
      expect(bskyRevealedHref.searchParams.get("text")).toContain(
        secretVenueName
      );
      unmount();
    } finally {
      vi.useRealTimers();
    }

    // In Sandbox Mode, X and Bluesky sharing CTAs are hidden
    const user = userEvent.setup();
    render(
      <TableMatchView
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        onJoinMatch={vi.fn()}
        userDisplayName="Alex"
      />
    );
    await user.click(screen.getByRole("button", { name: /Test Matching Lab/i }));
    await user.click(
      screen.getByRole("button", { name: /Secret Reveal Countdown/i })
    );
    const sandboxSection = screen.getByRole("region", {
      name: /Matched tables/i
    });
    expect(
      within(sandboxSection).queryByRole("link", {
        name: /Find Diners on X|Post on X|Bluesky/i
      })
    ).not.toBeInTheDocument();
  });
});
