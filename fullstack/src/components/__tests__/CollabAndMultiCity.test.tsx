import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ListCollabModal } from "@/components/ListCollabModal";
import { ListExportModal } from "@/components/ListExportModal";
import { WatchListModal } from "@/components/WatchListModal";
import { loadAtlasData } from "@/lib/venues-data";
import type { UserListItem } from "@/lib/types";

const { venues: SYDNEY_VENUES } = loadAtlasData("sydney");
const { venues: MELBOURNE_VENUES } = loadAtlasData("melbourne");

const SYDNEY_DINING = SYDNEY_VENUES.filter(
  (v) => v.tier !== "hq" && v.tier !== "precinct"
);
const MELBOURNE_DINING = MELBOURNE_VENUES.filter(
  (v) => v.tier !== "hq" && v.tier !== "precinct"
);

describe("ListCollabModal — consensus ranking, spot voting & secret gating", () => {
  const spotA = SYDNEY_DINING[0];
  const spotB = SYDNEY_DINING[1];

  const baseList: UserListItem = {
    id: "list-team-dinner",
    city: "sydney",
    title: "NeurIPS Team Dinner Shortlist",
    description: "Collaborative voting list",
    authorName: "Alice Researcher",
    authorHandle: "@alice",
    venueIds: [spotA.id, spotB.id],
    isPublic: true,
    isOwner: true,
    canEdit: true,
    collaborative: true,
    inviteCode: "secret-invite-code-123",
    collaborators: [
      { handle: "@bob", displayName: "Bob", role: "editor", joinedAtLabel: "Dec 7" }
    ],
    spotVotes: {
      [spotA.id]: {
        mustGo: 0,
        maybe: 1,
        pass: 0,
        score: 1,
        myVote: "maybe",
        notes: [{ handle: "@alice", displayName: "Alice", vote: "maybe" }]
      },
      [spotB.id]: {
        mustGo: 2,
        maybe: 0,
        pass: 0,
        score: 6,
        myVote: undefined,
        notes: [{ handle: "@bob", displayName: "Bob", vote: "must_go" }]
      }
    },
    upvotes: 4,
    createdAtLabel: "Just now"
  };

  it("ranks spots by consensus score, triggers votes/clears, hosts table at top pick, and shows invite link to owner", async () => {
    const user = userEvent.setup();
    const onVoteSpot = vi.fn().mockResolvedValue(undefined);
    const onHostTableFromList = vi.fn();
    const onClose = vi.fn();

    render(
      <ListCollabModal
        open
        onClose={onClose}
        list={baseList}
        venues={SYDNEY_DINING}
        isSignedIn
        onRequireAuth={vi.fn()}
        onManageCollab={vi.fn()}
        onRemoveCollaborator={vi.fn()}
        onAddSpotToList={vi.fn()}
        onVoteSpot={onVoteSpot}
        onHostTableFromList={onHostTableFromList}
        onToast={vi.fn()}
      />
    );

    expect(screen.getByText("#1 Top Pick")).toBeInTheDocument();
    expect(screen.getByDisplayValue(/secret-invite-code-123/)).toBeInTheDocument();

    const hostBtn = screen.getByRole("button", {
      name: new RegExp(`Host Table at ${spotB.name}`, "i")
    });
    await user.click(hostBtn);
    expect(onHostTableFromList).toHaveBeenCalledWith(baseList, spotB);

    // Since spotB leads by score (6 vs 1), it appears first in the ranked list
    const mustGoButtons = screen.getAllByRole("button", { name: "Must-Go" });
    await user.click(mustGoButtons[0]);
    expect(onVoteSpot).toHaveBeenCalledWith({
      listId: baseList.id,
      spotKey: spotB.id,
      vote: "must_go",
      note: undefined
    });

    // Clicking active "Maybe" on spotA clears the vote (vote: null)
    const maybeButtons = screen.getAllByRole("button", { name: "Maybe" });
    await user.click(maybeButtons[1]);
    expect(onVoteSpot).toHaveBeenCalledWith({
      listId: baseList.id,
      spotKey: spotA.id,
      vote: null,
      note: undefined
    });
  });

  it("never exposes owner invite code or vote controls to read-only viewers", () => {
    render(
      <ListCollabModal
        open
        onClose={vi.fn()}
        list={{
          ...baseList,
          id: "jd7sharedlist9876",
          isOwner: false,
          canEdit: false
        }}
        venues={SYDNEY_DINING}
        isSignedIn={false}
        onRequireAuth={vi.fn()}
        onManageCollab={vi.fn()}
        onRemoveCollaborator={vi.fn()}
        onAddSpotToList={vi.fn()}
        onVoteSpot={vi.fn()}
        onHostTableFromList={vi.fn()}
        onToast={vi.fn()}
      />
    );

    expect(
      screen.queryByLabelText("Collaborative invite link")
    ).not.toBeInTheDocument();
    expect(
      screen.queryByText(/secret-invite-code-123/i)
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Must-Go" })).not.toBeInTheDocument();
  });
});

describe("WatchListModal — in-feed consensus voting & Host Here CTA", () => {
  const spotA = MELBOURNE_DINING[0];
  const spotB = MELBOURNE_DINING[1];

  const collabWatchList: UserListItem = {
    id: "list-melb-watch",
    city: "melbourne",
    title: "Melbourne Night Trail",
    description: "Laneway group picks",
    authorName: "wheresgood",
    authorHandle: "@wheresgood",
    venueIds: [spotA.id, spotB.id],
    isPublic: true,
    isOwner: true,
    canEdit: true,
    collaborative: true,
    spotVotes: {
      [spotA.id]: {
        mustGo: 2,
        maybe: 1,
        pass: 0,
        score: 7,
        myVote: "must_go",
        notes: [{ handle: "@you", displayName: "You", vote: "must_go" }]
      }
    },
    upvotes: 10,
    createdAtLabel: "Just now"
  };

  it("displays consensus tally, toggles in-feed vote buttons, and launches Host Here", async () => {
    const user = userEvent.setup();
    const onVoteSpot = vi.fn().mockResolvedValue(undefined);
    const onHostTableFromList = vi.fn();
    const onClose = vi.fn();

    render(
      <WatchListModal
        list={collabWatchList}
        venues={MELBOURNE_DINING}
        onClose={onClose}
        onOpenVenue={vi.fn()}
        onExportList={vi.fn()}
        onVoteSpot={onVoteSpot}
        onHostTableFromList={onHostTableFromList}
      />
    );

    expect(screen.getByText("+7 pts · 2 Must-Go")).toBeInTheDocument();

    const mustGoBtn = screen.getByRole("button", { name: "Must-Go" });
    expect(mustGoBtn).toHaveAttribute("aria-pressed", "true");
    await user.click(mustGoBtn);
    expect(onVoteSpot).toHaveBeenCalledWith({
      listId: collabWatchList.id,
      spotKey: spotA.id,
      vote: null
    });

    await user.click(screen.getByRole("button", { name: "Maybe" }));
    expect(onVoteSpot).toHaveBeenCalledWith({
      listId: collabWatchList.id,
      spotKey: spotA.id,
      vote: "maybe"
    });

    await user.click(screen.getByRole("button", { name: "Host Here" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onHostTableFromList).toHaveBeenCalledWith(collabWatchList, spotA);
  });
});

describe("ListExportModal — Melbourne city itinerary localization", () => {
  it("renders Melbourne itinerary stops and copies Melbourne CBD Markdown without ICC Sydney references", async () => {
    const user = userEvent.setup();
    const writeTextSpy = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue(undefined);
    const onExportTracked = vi.fn();

    const melbList: UserListItem = {
      id: "list-melb-itinerary",
      city: "melbourne",
      title: "Fitzroy & CBD Crawl",
      description: "Coffee + late noodles",
      authorName: "wheresgood",
      authorHandle: "@wheresgood",
      venueIds: MELBOURNE_DINING.slice(0, 3).map((v) => v.id),
      isPublic: true,
      upvotes: 8,
      createdAtLabel: "Today"
    };

    render(
      <ListExportModal
        list={melbList}
        city="melbourne"
        venues={MELBOURNE_DINING}
        exportHistory={[]}
        initialTab="itinerary"
        onClose={vi.fn()}
        onExportTracked={onExportTracked}
      />
    );

    await user.click(screen.getByRole("button", { name: "Copy Text Itinerary" }));
    expect(writeTextSpy).toHaveBeenCalledTimes(1);
    const copiedMarkdown = writeTextSpy.mock.calls[0][0];
    expect(copiedMarkdown).toContain("Melbourne Day-by-Day Food Itinerary");
    expect(copiedMarkdown).toContain("from CBD");
    expect(copiedMarkdown).not.toContain("ICC Sydney");
    expect(onExportTracked).toHaveBeenCalledWith(
      melbList,
      "google_maps_links",
      3
    );
  });
});
