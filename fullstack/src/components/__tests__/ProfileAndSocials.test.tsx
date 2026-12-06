import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AuthModal } from "@/components/Modals";
import { TableMatchView } from "@/components/TableMatchView";
import { loadAtlasData } from "@/lib/venues-data";

const { venues: REAL_VENUES } = loadAtlasData();
const CUISINES = Array.from(
  new Set(
    REAL_VENUES.filter(
      (v) => v.cuisine && v.cuisine !== "Conference HQ"
    ).map((v) => v.cuisine)
  )
).sort();

describe("AuthModal — profile socials & research scholar links", () => {
  it("allows editing socials and research scholar page when signed in and renders safe badges", async () => {
    const user = userEvent.setup();
    const onUpdateProfile = vi.fn();

    render(
      <AuthModal
        open
        onClose={vi.fn()}
        user={{
          id: "u1",
          email: "pat@stanford.edu",
          displayName: "Pat Researcher",
          handle: "@patresearcher",
          socials: { affiliation: "Stanford AI Lab" }
        }}
        onUpdateProfile={onUpdateProfile}
        onLocalSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );

    await user.type(
      screen.getByPlaceholderText(/scholar\.google\.com/i),
      "scholar.google.com/citations?user=pat123"
    );
    await user.type(screen.getByPlaceholderText(/@yourhandle/i), "pat_ml");
    await user.type(
      screen.getByPlaceholderText(/github\.com\/handle/i),
      "pat-ai"
    );
    await user.type(
      screen.getByPlaceholderText(/linkedin\.com\/in\/handle/i),
      "pat-researcher"
    );

    await user.click(
      screen.getByRole("button", { name: /Save Profile Links/i })
    );

    expect(onUpdateProfile).toHaveBeenCalledTimes(1);
    expect(onUpdateProfile.mock.calls[0][0]).toEqual({
      displayName: "Pat Researcher",
      socials: {
        affiliation: "Stanford AI Lab",
        scholarUrl: "https://scholar.google.com/citations?user=pat123",
        xHandle: "@pat_ml",
        githubUrl: "https://github.com/pat-ai",
        linkedinUrl: "https://www.linkedin.com/in/pat-researcher"
      }
    });

    const scholarLink = screen.getByRole("link", { name: /Google Scholar/i });
    expect(scholarLink).toHaveAttribute(
      "href",
      "https://scholar.google.com/citations?user=pat123"
    );
    expect(scholarLink).toHaveAttribute("target", "_blank");
    expect(scholarLink).toHaveAttribute("rel", "noopener noreferrer");

    expect(screen.getByRole("link", { name: "@pat_ml" })).toHaveAttribute(
      "href",
      "https://x.com/pat_ml"
    );
  });

  it("supports adding optional socials & research scholar links during local profile setup", async () => {
    const user = userEvent.setup();
    const onLocalSignIn = vi.fn();

    render(
      <AuthModal
        open
        onClose={vi.fn()}
        user={null}
        onLocalSignIn={onLocalSignIn}
        onSignOut={vi.fn()}
      />
    );

    await user.type(
      screen.getByPlaceholderText(/Pat \/ NeurIPS Researcher/i),
      "Dr. Lin"
    );
    await user.type(
      screen.getByPlaceholderText(/you@university\.edu/i),
      "lin@mila.quebec"
    );

    await user.click(
      screen.getByRole("button", {
        name: /Add Socials & Research Scholar Page/i
      })
    );
    await user.type(
      screen.getByPlaceholderText(/Stanford AI Lab/i),
      "Mila"
    );
    await user.type(
      screen.getByPlaceholderText(/scholar\.google\.com/i),
      "https://openreview.net/profile?id=~Dr_Lin"
    );

    await user.click(
      screen.getByRole("button", { name: /Continue with Local Profile/i })
    );

    expect(onLocalSignIn).toHaveBeenCalledTimes(1);
    expect(onLocalSignIn.mock.calls[0][0].socials).toEqual({
      affiliation: "Mila",
      scholarUrl: "https://openreview.net/profile?id=~Dr_Lin"
    });
  });
});

describe("TableMatchView — socials & research scholar links in drops and matched tables", () => {
  it("auto-fills userSocials into new drops and persists newly added Scholar/X links", async () => {
    const user = userEvent.setup();
    const onJoinMatch = vi.fn();
    const onSaveUserSocials = vi.fn();

    render(
      <TableMatchView
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        userDisplayName="Dr. Ada"
        userSocials={{
          affiliation: "Oxford Robotics",
          xHandle: "@ada_ox"
        }}
        onSaveUserSocials={onSaveUserSocials}
        onJoinMatch={onJoinMatch}
      />
    );

    expect(screen.getByText("Oxford Robotics")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "@ada_ox" })).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /Add Socials \/ Scholar Page/i })
    );
    await user.type(
      screen.getByPlaceholderText(/scholar\.google\.com/i),
      "scholar.google.com/citations?user=ada99"
    );

    await user.click(screen.getByRole("button", { name: /Join This Drop/i }));

    expect(onJoinMatch).toHaveBeenCalledTimes(1);
    expect(onJoinMatch.mock.calls[0][0].socials).toEqual({
      affiliation: "Oxford Robotics",
      xHandle: "@ada_ox",
      scholarUrl: "https://scholar.google.com/citations?user=ada99"
    });
    expect(onSaveUserSocials).toHaveBeenCalledWith({
      affiliation: "Oxford Robotics",
      xHandle: "@ada_ox",
      scholarUrl: "https://scholar.google.com/citations?user=ada99"
    });
  });

  it("displays clickable Google Scholar, Semantic Scholar, OpenReview & X badges on matched table attendees", async () => {
    const user = userEvent.setup();

    render(
      <TableMatchView
        matches={[]}
        venues={REAL_VENUES}
        cuisines={CUISINES}
        userDisplayName="Alex"
        onJoinMatch={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: /Test Matching Lab/i }));
    await user.click(
      screen.getByRole("button", { name: /4-Person First Table Dinner/i })
    );

    const matchedSection = screen.getByRole("region", { name: /Matched tables/i });
    expect(within(matchedSection).getByText("Mila / Montreal")).toBeInTheDocument();
    expect(
      within(matchedSection).getByRole("link", { name: /Google Scholar/i })
    ).toHaveAttribute(
      "href",
      "https://scholar.google.com/citations?user=priyanair_demo"
    );
    expect(
      within(matchedSection).getByRole("link", { name: "@priyanair_ai" })
    ).toHaveAttribute("href", "https://x.com/priyanair_ai");
    expect(
      within(matchedSection).getByRole("link", { name: /OpenReview/i })
    ).toHaveAttribute(
      "href",
      "https://openreview.net/profile?id=~Elena_Rostova_Demo"
    );
    expect(
      within(matchedSection).getByText("LLM Safety & Alignment")
    ).toBeInTheDocument();
  });
});
