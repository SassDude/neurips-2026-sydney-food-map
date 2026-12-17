import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { loadAtlasData } from "@/lib/venues-data";
import { OwnerOffersStudio } from "../ShopOffersSection";

afterEach(() => vi.unstubAllEnvs());

it.each(["", "venues"])("blocks live retries only for the rejected branch (pilot=%s)", pilot => {
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", pilot);
  const venues = loadAtlasData("sydney").venues.filter(v => v.tier !== "hq" && v.tier !== "precinct").slice(0, 2);
  const [branch, other] = venues;
  const submit = vi.fn();
  const claim = {
    id: "reviewed", venueId: branch.id, city: "sydney" as const, venueName: branch.name,
    neighborhood: branch.neighborhood, contactName: "Example", ownerEmail: "manager@example.test",
    couponTitle: "", couponCode: "", offerRadiusKm: 2, createdAt: 1, status: "rejected" as const,
  };
  render(<OwnerOffersStudio city="sydney" cityName="Sydney" venues={venues}
    myClaims={[claim]} myOffers={[]} isSignedIn isConvexLive onSubmitClaim={submit}
    onUpdateOwnerVenueDetails={vi.fn()} />);
  expect(screen.getByText(/manager@example.test/)).toBeVisible();
  expect(screen.getByText(/even with a different email/)).toBeVisible();
  expect(screen.getByText(/Check the branch address/)).toBeVisible();
  expect(screen.getByText(/Check the manager’s name and work email/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Update Venue Details" })).toBeNull();
  fireEvent.click(screen.getByText("Prepare private correction notes"));
  const change = (label: string, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const confirm = screen.getByRole("checkbox", { name: /I checked that this venue/ });
  const download = () => screen.queryByRole("link", { name: "Download private notes" });
  expect(confirm).toBeDisabled();
  change("What do you want to correct?", "Branch name or address");
  change("Your role at this branch", "Manager");
  change("Correct branch address", "12 Test St");
  change("Official branch page URL", "https://example.test/location?token=private");
  change("Page publication or update date", "2025-01-01");
  expect(confirm).toBeDisabled();
  change("Official branch page URL", "https://example.test/location");
  change("Page publication or update date", "2999-01-01");
  expect(confirm).toBeDisabled();
  change("Page publication or update date", "2025-01-01");
  change("Correct branch address", "12 Test St manager@example.test");
  expect(confirm).toBeDisabled();
  change("Correct branch address", "12 Test St");
  expect(download()).toBeNull();
  fireEvent.click(confirm);
  expect(download()).toHaveAttribute("download", "private-claim-notes.txt");
  const notes = decodeURIComponent(download()!.getAttribute("href")!);
  expect(notes).toContain(branch.name);
  expect(notes).toContain("12 Test St");
  expect(notes).toContain("https://example.test/location");
  expect(notes).toContain("no changes submitted");
  expect(notes).not.toContain(claim.ownerEmail);
  expect(notes).not.toContain(claim.contactName);
  change("Correct branch address", "14 Test St");
  expect(confirm).not.toBeChecked();
  expect(download()).toBeNull();

  fireEvent.click(screen.getByRole("button", { name: /Claim Another/ }));
  const picker = screen.getByRole("combobox", { name: pilot ? /Choose the exact branch/ : "Venue" });
  fireEvent.change(picker, { target: { value: branch.id } });
  expect(screen.getByText(/can’t edit or resubmit/)).toBeVisible();
  fireEvent.click(screen.getByText("Prepare private correction notes"));
  expect(screen.getByLabelText("Correct branch address")).toHaveValue("");
  expect(screen.queryByRole("button", { name: "Submit Claim" })).toBeNull();
  if (pilot) {
    expect(screen.getByRole("button", { name: "Claim this venue" })).toBeDisabled();
    expect(screen.getByText(/Local drafts and fictional practice/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Try owner tools" }));
    expect(screen.getByRole("region", { name: "Fictional claim practice" })).toBeVisible();
  }
  fireEvent.change(picker, { target: { value: other.id } });
  if (pilot) fireEvent.click(screen.getByRole("button", { name: "Claim this venue" }));
  expect(screen.queryByText(/can’t edit or resubmit/)).toBeNull();
  expect(screen.getByRole("button", { name: "Submit Claim" })).toBeEnabled();
  expect(submit).not.toHaveBeenCalled();
});

it.each([false, true])("simulates a corrected claim without touching real claims (live=%s)", isConvexLive => {
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", "venues");
  const venue = loadAtlasData("sydney").venues.find(v => v.id === "restaurant-hubert")!;
  const submit = vi.fn();
  const auth = vi.fn();
  render(<OwnerOffersStudio city="sydney" cityName="Sydney" venues={[venue]}
    initialClaimVenueId={venue.id} myClaims={[]} myOffers={[]} isSignedIn={isConvexLive}
    isConvexLive={isConvexLive} onSubmitClaim={submit} onOpenAuth={auth} />);
  fireEvent.click(screen.getByRole("button", { name: "Try owner tools" }));
  const practice = within(screen.getByRole("region", { name: "Fictional claim practice" }));
  expect(practice.getByText(/Sample branch/)).toHaveTextContent(venue.name);
  expect(practice.getByText(/disconnected from real claims/)).toBeVisible();
  const advance = (name: string, status: string) => {
    fireEvent.click(practice.getByRole("button", { name }));
    expect(practice.getByRole("status")).toHaveTextContent("Practice · " + status);
  };
  advance("Simulate submission", "Pending");
  advance("Start sample review", "Under review");
  advance("Show review decision", "Rejected");
  expect(practice.getByRole("status")).toHaveTextContent("missing the branch address");
  expect(practice.queryByRole("button", { name: /Resubmit/ })).toBeNull();
  advance("Add branch address to letter", "Corrected draft");
  advance("Resubmit corrected sample", "Resubmitted · Pending");
  advance("Review corrected sample", "Under review");
  advance("Simulate approval", "Approved in practice");
  expect(practice.getByRole("status")).toHaveTextContent("No access was granted");
  expect(screen.queryByText("Verified Owner")).toBeNull();
  expect(screen.queryByLabelText("Manager Name")).toBeNull();
  advance("Restart practice", "Draft");
  expect(submit).not.toHaveBeenCalled();
  expect(auth).not.toHaveBeenCalled();
});

it("clears practice progress when changing the sample branch", () => {
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", "venues");
  const venues = loadAtlasData("sydney").venues.filter(v => v.tier !== "hq" && v.tier !== "precinct").slice(0, 2);
  render(<OwnerOffersStudio city="sydney" cityName="Sydney" venues={venues}
    myClaims={[]} myOffers={[]} isSignedIn={false} isConvexLive={false} onSubmitClaim={vi.fn()} />);
  const preview = screen.getByRole("button", { name: "Try owner tools" });
  fireEvent.click(preview);
  expect(screen.queryByRole("button", { name: "Simulate submission" })).toBeNull();
  for (const venue of venues) {
    fireEvent.change(screen.getByRole("combobox", { name: /Choose the exact branch/ }), {
      target: { value: venue.id },
    });
    fireEvent.click(preview);
    expect(screen.getByText(/Sample branch/)).toHaveTextContent(venue.name);
    fireEvent.click(screen.getByRole("button", { name: "Simulate submission" }));
    expect(screen.getByText("Practice · Pending")).toBeVisible();
  }
  fireEvent.click(screen.getByRole("button", { name: "Reset practice" }));
  expect(screen.getByText("Practice · Draft")).toBeVisible();
});

it("requires a branch before verification and opens the existing missing spot flow without submitting", () => {
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", "venues");
  const submit = vi.fn();
  const openSpot = vi.fn();
  const venues = loadAtlasData("sydney").venues;
  const hubert = venues.find(v => v.id === "restaurant-hubert")!;
  render(<>
    <button aria-label="+ Spot — Submit a missing Sydney spot" onClick={openSpot} />
    <OwnerOffersStudio city="sydney" cityName="Sydney" venues={venues}
      myClaims={[]} myOffers={[]} isSignedIn isConvexLive onSubmitClaim={submit} />
  </>);
  const search = screen.getByRole("searchbox", { name: /Find your branch/ });
  const claim = screen.getByRole("button", { name: "Claim this venue" });
  expect(claim).toBeDisabled();
  fireEvent.change(search, { target: { value: "HUBERT " + hubert.neighborhood } });
  fireEvent.change(screen.getByRole("combobox", { name: /Choose the exact branch/ }), { target: { value: hubert.id } });
  expect(screen.getByText(/Own this venue/)).toBeVisible();
  fireEvent.click(claim);
  expect(screen.getByLabelText("Manager Name")).toBeVisible();
  fireEvent.change(search, { target: { value: "missing-restaurant-example" } });
  expect(screen.getByText(/No matching branches/)).toBeVisible();
  expect(claim).toBeDisabled();
  expect(screen.queryByLabelText("Manager Name")).toBeNull();
  expect(screen.queryByText(/Own this venue/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Missing branch/ }));
  expect(openSpot).toHaveBeenCalledOnce();
  expect(submit).not.toHaveBeenCalled();
});

it("lets a manager withdraw the draft offer and request just a listing", async () => {
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", "");
  const submit = vi.fn().mockResolvedValue(true);
  render(<OwnerOffersStudio city="sydney" cityName="Sydney" venues={loadAtlasData("sydney").venues}
    initialClaimVenueId="restaurant-hubert" myClaims={[]} myOffers={[]} isSignedIn isConvexLive
    onSubmitClaim={submit} />);
  expect(screen.queryByLabelText("Coupon code")).toBeNull();
  const venue = screen.getByLabelText("Venue") as HTMLSelectElement;
  const other = Array.from(venue.options).find(option => option.value !== "restaurant-hubert")!.value;
  fireEvent.change(venue, { target: { value: other } });
  expect(venue.value).toBe(other);
  const toggle = screen.getByLabelText(/Include a promotional offer/);
  fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText("Coupon code"), { target: { value: "NOTSENT" } });
  fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText("Manager Name"), { target: { value: "Sample User" } });
  fireEvent.change(screen.getByLabelText("Venue Work Email"), { target: { value: "test@example.org" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit Claim" }));
  await waitFor(() => expect(submit).toHaveBeenCalledWith(expect.objectContaining({
    venueId: other, couponTitle: "", couponCode: ""
  })));
});

it("keeps the sample tools separate from authentication and listing review", async () => {
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", "venues");
  const props = {
    city: "sydney" as const, cityName: "Sydney", venues: loadAtlasData("sydney").venues,
    initialClaimVenueId: "restaurant-hubert", myClaims: [], myOffers: [],
    onOpenAuth: vi.fn(), onSubmitClaim: vi.fn().mockResolvedValue(true),
  };
  const view = render(<OwnerOffersStudio {...props} isSignedIn={false} isConvexLive />);
  expect(screen.getByText(/manager’s name and a work email/)).toBeVisible();
  expect(screen.queryByLabelText("Manager Name")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Try owner tools" }));
  fireEvent.click(screen.getByRole("button", { name: /5 Meals/ }));
  expect(screen.getByLabelText("Qualification Rule")).toHaveValue("meal_count");
  expect(screen.queryByLabelText("Venue Work Email")).toBeNull();
  expect(props.onOpenAuth).not.toHaveBeenCalled();
  expect(props.onSubmitClaim).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Claim this venue" }));
  expect(screen.queryByLabelText("Qualification Rule")).toBeNull();
  expect(screen.queryByLabelText("Manager Name")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Sign in to continue" }));
  expect(props.onOpenAuth).toHaveBeenCalledOnce();
  view.rerender(<OwnerOffersStudio {...props} isSignedIn isConvexLive />);
  expect(screen.queryByLabelText(/Include a promotional offer/)).toBeNull();
  fireEvent.change(screen.getByLabelText("Manager Name"), { target: { value: "Sample Manager" } });
  fireEvent.change(screen.getByLabelText("Venue Work Email"), { target: { value: "sample@example.org" } });
  fireEvent.click(screen.getByRole("button", { name: "Submit Claim" }));
  await screen.findByText(/Claim submitted for verification/);
  expect(props.onSubmitClaim).toHaveBeenCalledExactlyOnceWith({
    venueId: "restaurant-hubert", contactName: "Sample Manager", ownerEmail: "sample@example.org",
    couponTitle: "", couponCode: "",
  });
});

it("offers only a preview when live claims are unavailable", () => {
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", "venues");
  const submit = vi.fn();
  render(<OwnerOffersStudio city="sydney" cityName="Sydney" venues={loadAtlasData("sydney").venues}
    myClaims={[]} myOffers={[]} isSignedIn isConvexLive={false} onSubmitClaim={submit} />);
  expect(screen.getByRole("button", { name: "Claim this venue" })).toBeDisabled();
  fireEvent.change(screen.getByRole("combobox", { name: /Choose the exact branch/ }), {
    target: { value: "restaurant-hubert" },
  });
  fireEvent.click(screen.getByText(/Own this venue/));
  expect(screen.getByText(/Nothing is sent and the listing stays unchanged/)).toBeVisible();
  expect(screen.getByRole("button", { name: "Claim this venue" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Try owner tools" }));
  expect(screen.getByText(/Nothing is saved/)).toBeVisible();
  expect(screen.queryByLabelText("Manager Name")).toBeNull();
  expect(submit).not.toHaveBeenCalled();
});

it("gates the owner entry point and distinguishes preview claims from verified owners", () => {
  const venues = loadAtlasData("sydney").venues;
  const props = { venues, city: "sydney" as const, cityName: "Sydney", myOffers: [],
    isSignedIn: true, onSubmitClaim: vi.fn(), myClaims: [{
      id: "local", venueId: "restaurant-hubert", city: "sydney" as const, venueName: "Hubert",
      neighborhood: "CBD", contactName: "Example", ownerEmail: "sample@example.org",
      couponTitle: "", couponCode: "", offerRadiusKm: 2, createdAt: 1, status: "verified" as const,
    }] };
  try {
    vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", "");
    const view = render(<OwnerOffersStudio {...props} isConvexLive={false} />);
    expect(document.getElementById("restaurant-owner")).toBeNull();
    expect(screen.queryByText(/menu feedback/i)).toBeNull();
    vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", "venues");
    view.rerender(<OwnerOffersStudio {...props} isConvexLive={false} />);
    expect(document.getElementById("restaurant-owner")).toHaveTextContent("List or claim your restaurant");
    expect(screen.getByText(/Ownership unverified/)).toBeVisible();
    expect(screen.queryByText("Verified Owner")).toBeNull();
    expect(screen.getByText(/Own this venue/)).toBeVisible();
    view.rerender(<OwnerOffersStudio {...props} isConvexLive />);
    expect(screen.getByText("Verified Owner")).toBeVisible();
  } finally {
    vi.unstubAllEnvs();
  }
});
