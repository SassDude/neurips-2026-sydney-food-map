import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Venue } from "@/lib/types";
import { VenueCorrection } from "../VenueCorrection";

const venue = {
  id: "sydney:fern", city: "sydney", name: "Fern", address: "1 Park St",
  hours_summary: "Mon to Fri", ownerUpdate: { contactName: "Private" },
} as Venue;
const source = "https://fern.example/hours?a=1&b=2";
const change = (label: RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const review = () => screen.getByRole("button", { name: "Review correction" });

function draft() {
  const view = render(<VenueCorrection venue={venue} />);
  fireEvent.click(screen.getByText(/Own this venue/));
  change(/Branch/, " CBD ");
  change(/Proposed/, "Daily");
  change(/Public source/, source);
  change(/Reason/, "Now open weekends");
  return view;
}

afterEach(() => { vi.unstubAllGlobals(); });

it("requires a branch, a changed value, a public URL and a reason before review", () => {
  draft();
  for (const label of [/Branch/, /Proposed/, /Reason/]) {
    change(label, "   ");
    expect(review()).toBeDisabled();
    change(label, "Updated");
  }
  change(/Proposed/, " Mon to Fri ");
  expect(review()).toBeDisabled();
  change(/Proposed/, "Daily");
  for (const url of ["", "javascript:alert(1)", "https://user@fern.example", "http://localhost", "http://192.168.1.1"]) {
    change(/Public source/, url);
    expect(review()).toBeDisabled();
  }
  expect(screen.queryByRole("link")).toBeNull();
  change(/Public source/, source);
  expect(review()).toBeEnabled();
});

it("reviews and edits locally, exporting only the reviewed details", () => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  draft();
  fireEvent.click(review());
  expect(screen.getByRole("heading", { name: "Review correction" })).toHaveFocus();
  expect(screen.getByText("Mon to Fri")).toBeVisible();
  expect(screen.getByText("Daily")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: /Edit correction/ }));
  expect(screen.getByLabelText(/Branch/)).toHaveFocus();
  expect(screen.queryByRole("link")).toBeNull();
  change(/Proposed/, "Daily 9–5");
  fireEvent.click(review());
  const link = screen.getByRole("link", { name: /Download change request/ });
  expect(link).toHaveAttribute("download", "correction-sydney-fern.json");
  const href = link.getAttribute("href")!;
  expect(JSON.parse(decodeURIComponent(href.split(",")[1]))).toEqual({
    status: "draft", ownershipVerified: false,
    venueId: venue.id, city: "sydney", venueName: "Fern", branch: "CBD",
    field: "hours_summary", current: "Mon to Fri", proposed: "Daily 9–5",
    source, reason: "Now open weekends",
  });
  expect(fetch).not.toHaveBeenCalled();
});

it("clears stale proposals on field changes and discards the review on venue changes", () => {
  const view = draft();
  change(/Detail to correct/, "booking_url");
  expect(screen.getByLabelText(/Proposed/)).toHaveValue("");
  change(/Proposed/, "javascript:alert(1)");
  expect(review()).toBeDisabled();
  change(/Proposed/, "https://fern.example/book");
  fireEvent.click(review());
  expect(screen.getByRole("link")).toBeVisible();
  view.rerender(<VenueCorrection venue={{ ...venue, id: "other" }} />);
  fireEvent.click(screen.getByText(/Own this venue/));
  expect(screen.getByLabelText(/Branch/)).toHaveValue("");
  expect(review()).toBeDisabled();
});
