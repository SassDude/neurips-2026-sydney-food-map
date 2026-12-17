import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Venue } from "@/lib/types";
import { VenueCorrection } from "../VenueCorrection";

const venue = {
  id: "sydney:fern", city: "sydney", name: "Fern", address: "1 Park St",
  hours_summary: "Weekdays", ownerUpdate: { contactName: "Private" },
} as Venue;
const change = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const review = () => fireEvent.click(screen.getByRole("button", { name: "Review correction" }));
const download = () => screen.queryByRole("link", { name: /Download unverified review/ });
const branch = () => screen.getByLabelText(/same branch/);
const official = () => screen.getByLabelText(/Our venue published/);

function openReview() {
  render(<VenueCorrection venue={venue} />);
  fireEvent.click(screen.getByText(/work here/));
  change(/Branch or street/, " CBD ");
  change(/Proposed value/, "Daily");
  change(/Public source URL/, "https://fern.example/cbd");
  change(/Reason for correction/, "Weekend service");
  review();
}

afterEach(() => { vi.unstubAllGlobals(); });

it("keeps the plain draft available and requires both staff checks and a non-future source date for review export", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  openReview();
  expect(screen.getByText(/Enter a valid publication/)).toBeVisible();
  expect(screen.getByRole("link", { name: /Download change request/ })).toBeVisible();
  expect(download()).toBeNull();
  fireEvent.click(branch());
  fireEvent.click(official());
  expect(download()).toBeNull();
  change(/Date published/, "2999-01-01");
  fireEvent.click(official());
  expect(screen.getByRole("alert")).toHaveTextContent(/on or before today/);
  expect(download()).toBeNull();
  change(/Date published/, "2024-02-29");
  expect(screen.queryByText(/Enter a valid publication/)).toBeNull();
  expect(screen.getByText(/Confirm your venue published/)).toBeVisible();
  expect(official()).not.toBeChecked();
  expect(download()).toBeNull();
  fireEvent.click(official());
  fireEvent.click(branch());
  expect(download()).toBeNull();
  fireEvent.click(branch());
  const link = download()!;
  expect(screen.getByText(/Local preview only · Nothing sent/)).toBeVisible();
  expect(screen.getByText("CBD · fern.example · 2024-02-29")).toBeVisible();
  expect(link).toHaveAttribute("download", "correction-sydney-fern-review.json");
  const href = link.getAttribute("href")!;
  expect(href).toMatch(/^data:application\/json/);
  expect(JSON.parse(decodeURIComponent(href.split(",")[1]))).toEqual({
    status: "draft", ownershipVerified: false, sourceVerified: false, manualReviewRequired: true,
    venueId: venue.id, city: venue.city, venueName: venue.name, branch: "CBD",
    field: "hours_summary", current: "Weekdays", proposed: "Daily",
    source: "https://fern.example/cbd", reason: "Weekend service",
    staffChecklist: { branchMatches: true, firstPartySource: true, sourceDate: "2024-02-29" },
  });
  expect(venue.hours_summary).toBe("Weekdays");
  expect(fetch).not.toHaveBeenCalled();
});

it("requires a fresh checklist after editing a reviewed correction", () => {
  openReview();
  change(/Date published/, "2024-01-02");
  fireEvent.click(branch());
  fireEvent.click(official());
  expect(download()).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Edit correction/ }));
  change(/Public source URL/, "https://fern.example/new");
  review();
  expect(branch()).not.toBeChecked();
  expect(official()).not.toBeChecked();
  expect(screen.getByLabelText(/Date published/)).toHaveValue("");
  expect(download()).toBeNull();
});

function staffFile() {
  const href = download()!.getAttribute("href")!;
  expect(href).toMatch(/^data:application\/json/);
  return JSON.parse(decodeURIComponent(href.split(",")[1]));
}

it.each(["owner", "representative"])("requires branch evidence for an unverified %s request", role => {
  openReview();
  change(/Date published/, "2024-01-02");
  fireEvent.click(branch());
  change(/Venue claim/, role);
  fireEvent.click(official());
  expect(download()).toBeNull();
  change(/Branch proof/, "street_address");
  expect(official()).not.toBeChecked();
  fireEvent.click(official());
  const file = staffFile();
  expect(file).toMatchObject({
    status: "draft", ownershipVerified: false, manualReviewRequired: true,
    branchProof: { branch: "CBD", source: "https://fern.example/cbd", evidence: "street_address" },
    venueClaim: { requestedRole: role, status: "unverified", authorityGranted: false },
  });
  expect(file).not.toHaveProperty("menuReview");
  expect(JSON.stringify(file)).not.toContain("Private");
});

it("validates the menu independently and omits opted-out data from local files", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  openReview();
  const plain = screen.getByRole("link", { name: /Download change request/ });
  const original = plain.getAttribute("href");
  change(/Date published/, "2024-01-02");
  fireEvent.click(branch());
  const menu = screen.getByLabelText(/Include a menu review/);
  fireEvent.click(menu);
  change(/Branch proof/, "branch_name");
  change(/Official menu URL/, "https://private@fern.example/menu");
  change(/Menu date/, "2999-01-01");
  change(/Pricing conditions/, "   ");
  change(/Menu correction/, " Soup $12 ");
  fireEvent.click(official());
  expect(download()).toBeNull();
  for (const [label, value] of [
    [/Pricing conditions/, " Lunch only "],
    [/Menu date/, "2024-01-01"],
  ] as const) {
    change(label, value);
    fireEvent.click(official());
    expect(download()).toBeNull();
  }
  change(/Official menu URL/, "https://fern.example/menu");
  expect(official()).not.toBeChecked();
  fireEvent.click(official());
  expect(staffFile()).not.toHaveProperty("venueClaim");
  change(/Menu correction/, "Soup $12, contact me@example.com");
  fireEvent.click(official());
  expect(download()).toBeNull();
  expect(screen.getByRole("alert")).toHaveTextContent(/Remove contact details/);
  change(/Menu correction/, " Soup $12 ");
  change(/Venue claim/, "representative");
  fireEvent.click(official());
  expect(staffFile()).toMatchObject({
    venueClaim: { requestedRole: "representative", authorityGranted: false },
    proposed: "Daily", manualReviewRequired: true,
    menuReview: {
      source: "https://fern.example/menu", menuDate: "2024-01-01",
      pricingConditions: "Lunch only", correction: "Soup $12", status: "unverified", published: false,
    },
  });
  expect(plain.getAttribute("href")).toBe(original);
  fireEvent.click(menu);
  change(/Venue claim/, "");
  fireEvent.click(official());
  const file = staffFile();
  expect(file).not.toHaveProperty("venueClaim");
  expect(file).not.toHaveProperty("menuReview");
  expect(file).not.toHaveProperty("branchProof");
  expect(fetch).not.toHaveBeenCalled();
});

it("prepares menu feedback without inventing a listing correction", async () => {
  render(<VenueCorrection venue={venue} />);
  fireEvent.click(screen.getByText(/Own this venue/));
  fireEvent.click(screen.getByLabelText(/without changing listing details/));
  change(/Branch or street/, "CBD");
  change(/Public source URL/, "https://fern.example/menu");
  change(/Date published/, "2024-01-02");
  fireEvent.click(branch());
  fireEvent.click(official());
  expect(download()).toBeNull();
  fireEvent.click(screen.getByLabelText(/Include a menu review/));
  change(/Branch proof/, "branch_name");
  change(/Official menu URL/, "https://fern.example/menu");
  change(/Menu date/, "2024-01-02");
  change(/Pricing conditions/, "Lunch");
  change(/Menu correction/, "Soup $12");
  expect(screen.getByRole("status")).toHaveTextContent(/Prices remain unverified/);
  fireEvent.click(official());
  expect(staffFile()).toMatchObject({ venueId: venue.id, status: "draft", menuReview: { published: false } });
  expect(staffFile()).not.toHaveProperty("proposed");
  const upload = (text: string) => fireEvent.change(screen.getByLabelText("Import menu text"), {
    target: { files: [new File([text], "lunch.txt")] }
  });
  upload("Pie $10\nPie $11");
  await screen.findByText(/Nothing imported/);
  expect(screen.getByLabelText(/Menu correction/)).toHaveValue("Soup $12");
  upload("Pie $10\nToast $5.50");
  const replace = await screen.findByText(/Replace menu correction/);
  expect(screen.getByLabelText(/Menu correction/)).toHaveValue("Soup $12");
  fireEvent.click(official());
  fireEvent.click(replace);
  expect(download()).toBeNull();
  expect(screen.getByLabelText(/Menu correction/)).toHaveValue("Pie $10.00\nToast $5.50");
  fireEvent.click(official());
  expect(staffFile()).toMatchObject({ menuReview: {
    correction: "Pie $10.00\nToast $5.50", status: "unverified", published: false
  } });
  change(/Branch or street/, "North");
  expect(download()).toBeNull();
});
