import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { loadAtlasData } from "@/lib/venues-data";
import { ClaimCorrectionQueue } from "../ClaimCorrectionQueue";
import { OwnerOffersStudio } from "../ShopOffersSection";

const mocks = vi.hoisted(() => ({ mutation: vi.fn(), review: vi.fn(), queue: vi.fn() }));
vi.mock("convex/react", () => ({
  useConvex: () => ({ mutation: mocks.mutation }),
  useMutation: () => mocks.review,
  useQuery: mocks.queue
}));

it("keeps contact replacements out of notes and requires an explicit reviewer decision", async () => {
  const branch = loadAtlasData("sydney").venues.find(v => v.tier !== "hq" && v.tier !== "precinct")!;
  const claim = {
    id: "mine", venueId: branch.id, city: "sydney" as const, venueName: branch.name,
    neighborhood: branch.neighborhood, contactName: "Old Manager", ownerEmail: "old@example.test",
    couponTitle: "", couponCode: "", offerRadiusKm: 2, createdAt: 1, status: "rejected" as const,
    correctionRevision: 2, reviewReason: "Manager or work email"
  };
  mocks.queue.mockReturnValue({ page: [{ claimId: "other", branchSnapshot: "original", revision: 1, updatedAt: 7, evidence: {}, venueId: "branch" }] });
  render(<OwnerOffersStudio city="sydney" cityName="Sydney" venues={[branch]} myClaims={[claim]}
    myOffers={[]} isSignedIn isConvexLive onSubmitClaim={vi.fn()} />);
  fireEvent.click(screen.getByText("Prepare private correction notes"));
  const change = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change("What do you want to correct?", claim.reviewReason);
  change("Corrected work email", "new@example.test");
  change("Your role at this branch", "Manager");
  change("Correct branch address", "12 Test St");
  change("Official branch page URL", "https://example.test/location");
  change("Page publication or update date", "2025-01-01");
  fireEvent.click(screen.getByRole("checkbox", { name: /I checked that this venue/ }));
  expect(decodeURIComponent(screen.getByText("Download private notes").getAttribute("href")!))
    .not.toContain("new@example.test");
  expect(mocks.mutation).not.toHaveBeenCalled();
  fireEvent.click(screen.getByText("Submit correction"));
  await screen.findByText("Correction submitted for manual review.");
  expect(mocks.mutation.mock.calls[0][1]).toMatchObject({
    claimId: "mine", revision: 2, ownerEmail: "new@example.test"
  });
  fireEvent.click(screen.getByText(/Review pending claims/));
  expect(mocks.review).not.toHaveBeenCalled();
  change("Decision", claim.reviewReason);
  fireEvent.click(screen.getByText("Record decision"));
  expect(mocks.review).toHaveBeenCalledWith({
    claimId: "other", branchSnapshot: "original", revision: 1, updatedAt: 7, status: "rejected", reason: claim.reviewReason
  });
});

it("only submits approval after independent confirmation for the reviewed branch", async () => {
  const row = { claimId: "pending", revision: 0, updatedAt: 4, branchSnapshot: "current" };
  mocks.queue.mockReturnValue({ page: [row] });
  mocks.review.mockClear();
  render(<ClaimCorrectionQueue />);
  fireEvent.click(screen.getByText(/Review pending claims/));
  const select = screen.getByLabelText("Decision");
  const approve = () => {
    fireEvent.change(select, { target: { value: "verified" } });
    fireEvent.click(screen.getByText("Record decision"));
  };
  approve();
  expect(mocks.review).not.toHaveBeenCalled();
  fireEvent.click(screen.getByLabelText(/independently sourced venue contact/));
  approve();
  expect(mocks.review).toHaveBeenCalledWith({ ...row, status: "verified", authorityConfirmed: true });
  await vi.waitFor(() => expect(screen.getByText("Record decision")).toBeEnabled());
});

it("pages both ways and resets a first submission decision on owner edits", () => {
  const row = { claimId: "new", venueId: "branch", revision: 0, updatedAt: 1, branchSnapshot: "original", lat: -33.87, lng: 151.2 };
  mocks.queue.mockImplementation((_, { cursor }) => cursor
    ? { page: [{ ...row, revision: 1, evidence: {}, branchUnavailable: true }], nextCursor: null }
    : { page: [row], nextCursor: "more" });
  const view = render(<ClaimCorrectionQueue />);
  fireEvent.click(screen.getByText(/Review pending claims/));
  screen.getByText(/First submission/);
  const authority = () => screen.getByLabelText(/independently sourced venue contact/);
  expect(screen.getByText(/Verify ownership/)).toBeDisabled();
  fireEvent.click(authority());
  expect(screen.getByText(/Verify ownership/)).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "verified" } });
  fireEvent.click(authority());
  expect(screen.getByLabelText("Decision")).toHaveValue("");
  fireEvent.click(authority());
  fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "verified" } });
  row.lat = -33.88;
  row.branchSnapshot = "moved";
  view.rerender(<ClaimCorrectionQueue />);
  screen.getByText(/-33.88, 151.2/);
  expect(authority()).not.toBeChecked();
  fireEvent.click(authority());
  expect((screen.getByLabelText("Decision") as HTMLSelectElement).value).toBe("");
  fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "verified" } });
  row.updatedAt++;
  view.rerender(<ClaimCorrectionQueue />);
  expect((screen.getByLabelText("Decision") as HTMLSelectElement).value).toBe("");
  fireEvent.click(screen.getByText("Next page"));
  screen.getByText(/Correction .* Revision 1/);
  expect((screen.getByText(/Verify ownership/) as HTMLOptionElement).disabled).toBe(true);
  expect((screen.getByText("Next page") as HTMLButtonElement).disabled).toBe(true);
  fireEvent.click(screen.getByText("Previous page"));
  screen.getByText(/First submission/);
});
