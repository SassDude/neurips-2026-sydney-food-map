import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { loadAtlasData } from "@/lib/venues-data";
import { MeetupsView } from "@/components/MeetupsView";
import { TableMatchView } from "@/components/TableMatchView";

const { venues: REAL_VENUES } = loadAtlasData();
const CUISINES = Array.from(
  new Set(
    REAL_VENUES.filter(
      (v) => v.cuisine && v.cuisine !== "Conference HQ"
    ).map((v) => v.cuisine)
  )
).sort();
const SAMPLE_VENUE = REAL_VENUES.find(
  (v) => v.tier !== "hq" && v.tier !== "precinct"
)!;

describe("Group Tweet Opt-In UI (TableMatchView & MeetupsView)", () => {
  it("TableMatchView selects city conference defaults, auto-enables tweet opt-in when @handle is typed, previews tweet, and submits payload", async () => {
    const user = userEvent.setup();
    const onJoinMatch = vi.fn();

    render(
      <TableMatchView
        city="sydney"
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        onJoinMatch={onJoinMatch}
        userDisplayName="Alice"
      />
    );

    const confSelect = screen.getByLabelText(/Conference or event/i) as HTMLSelectElement;
    expect(confSelect.value).toBe("neurips_2026");

    const toggle = screen.getByRole("checkbox", {
      name: /Shout out my group search on @wheresgoodfood/i
    }) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(toggle.disabled).toBe(true);

    await user.selectOptions(confSelect, "ai_engineer");
    await user.type(
      screen.getByLabelText(/X handle for @wheresgoodfood shoutout/i),
      "@alice_ai"
    );

    expect(toggle.disabled).toBe(false);
    expect(toggle.checked).toBe(true);
    expect(screen.getByText(/@wheresgoodfood X Preview/i)).toBeInTheDocument();
    expect(
      screen.getByText(/AI Engineer \(@aidotengineer\)/i, { selector: "p" })
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Join This Drop/i }));

    expect(onJoinMatch).toHaveBeenCalledTimes(1);
    expect(onJoinMatch.mock.calls[0][0]).toMatchObject({
      city: "sydney",
      conference: "ai_engineer",
      tweetOptIn: true,
      socials: { xHandle: "@alice_ai" }
    });
  });

  it("TableMatchView respects manual uncheck and disables tweets in Sandbox Mode", async () => {
    const user = userEvent.setup();
    const onJoinMatch = vi.fn();

    render(
      <TableMatchView
        city="melbourne"
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        userSocials={{ xHandle: "@melb_diner" }}
        onJoinMatch={onJoinMatch}
        userDisplayName="Mel"
      />
    );

    const confSelect = screen.getByLabelText(/Conference or event/i) as HTMLSelectElement;
    expect(confSelect.value).toBe("melbourne");

    const toggle = screen.getByRole("checkbox", {
      name: /Shout out my group search on @wheresgoodfood/i
    }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);

    await user.click(toggle);
    expect(toggle.checked).toBe(false);

    await user.click(screen.getByRole("button", { name: /Join This Drop/i }));
    expect(onJoinMatch.mock.calls[0][0]).toMatchObject({
      city: "melbourne",
      conference: "melbourne",
      tweetOptIn: false
    });

    // Enable Sandbox Mode -> live tweet shoutouts disabled
    await user.click(screen.getByRole("button", { name: /Test Matching Lab/i }));
    await user.click(
      screen.getByRole("button", { name: /4-Person First Table Dinner/i })
    );
    expect(
      screen.getByText(/Sandbox mode: live @wheresgoodfood tweets are disabled/i)
    ).toBeInTheDocument();
    expect(toggle.disabled).toBe(true);
  });

  it("MeetupsView previews tweet with @handle + conference without exposing private guestNote and submits opt-in fields", async () => {
    const user = userEvent.setup();
    const onCreateMeetup = vi.fn().mockResolvedValue(true);

    render(
      <MeetupsView
        city="sydney"
        meetups={[]}
        venues={REAL_VENUES}
        rsvpState={{}}
        onToggleRsvp={vi.fn()}
        onCreateMeetup={onCreateMeetup}
        defaultVenue={SAMPLE_VENUE}
        userDisplayName="Pat"
        userXHandle="@pat_ml"
      />
    );

    const toggle = screen.getByRole("checkbox", {
      name: /Tweet this open table from @wheresgoodfood tagging me/i
    }) as HTMLInputElement;
    expect(toggle.checked).toBe(true);

    await user.selectOptions(
      screen.getByLabelText(/Conference or event/i),
      "ai_engineer"
    );
    await user.type(
      screen.getByPlaceholderText(/Splitting Peking duck/i),
      "Looking for infra folks to split dinner"
    );
    await user.type(
      screen.getByPlaceholderText(/Booking under Pat/i),
      "SECRET_DOOR_CODE_999"
    );

    const preview = screen.getByText(/@wheresgoodfood X Preview/i).parentElement!;
    expect(preview.textContent).toContain("@pat_ml");
    expect(preview.textContent).toContain("AI Engineer (@aidotengineer)");
    expect(preview.textContent).toContain(SAMPLE_VENUE.name);
    expect(preview.textContent).toContain("Looking for infra folks to split dinner");
    expect(preview.textContent).not.toContain("SECRET_DOOR_CODE_999");

    await user.click(screen.getByRole("button", { name: /Publish Live Table/i }));

    expect(onCreateMeetup).toHaveBeenCalledTimes(1);
    expect(onCreateMeetup.mock.calls[0][0]).toMatchObject({
      city: "sydney",
      conference: "ai_engineer",
      hostXHandle: "@pat_ml",
      tweetOptIn: true,
      guestNote: "SECRET_DOOR_CODE_999"
    });
  });
});
