import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import type { Venue } from "@/lib/types";
import { SavedPlaceUpdates } from "../SavedPlaceUpdates";

const venue = {
  id: "spot", name: "Cafe", price: "$", business_status: "OPERATIONAL",
  ownerUpdate: { contactName: "Private" },
  ownerOffers: [{ id: "deal", active: true, expiresAt: 20, staffPinCode: "Secret" }]
} as unknown as Venue;
const props = { city: "sydney" as const, cityName: "Sydney", onOpenVenue: vi.fn(), venues: [venue], now: 10 };
const key = "wg:saved-updates:v1:sydney";
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

afterEach(() => localStorage.removeItem(key));

it("requires consent, compares on return, opens the venue and clears local data", () => {
  const first = render(<SavedPlaceUpdates {...props} />);
  expect(localStorage.getItem(key)).toBeNull();
  click("Enable updates");
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([
    { id: "spot", price: "$", status: "operational", expires: { deal: 20 } }
  ]);
  first.unmount();
  const changed = { ...venue, price: "$$", business_status: "CLOSED_TEMPORARILY" as const, ownerOffers: [] };
  const view = render(<SavedPlaceUpdates {...props} venues={[changed]} now={20} />);
  const update = screen.getByRole("button", { name: /Cafe/ });
  expect(update).toHaveTextContent("Price: $ → $$ · Status: operational → closed temporarily · Offer expired");
  fireEvent.click(update);
  expect(props.onOpenVenue).toHaveBeenCalledWith(changed);
  click("Mark all as read");
  expect(screen.queryByText("Cafe")).toBeNull();
  view.rerender(<SavedPlaceUpdates {...props} venues={[]} />);
  expect(localStorage.getItem(key)).toBe("[]");
  click("Turn off and reset");
  expect(localStorage.getItem(key)).toBeNull();
});

it("tracks new saves and extended offers without false expiries", () => {
  const view = render(<SavedPlaceUpdates {...props} venues={[]} />);
  click("Enable updates");
  view.rerender(<SavedPlaceUpdates {...props} />);
  const extended = { ...venue, ownerOffers: [{ ...venue.ownerOffers![0], expiresAt: 30 }] };
  view.rerender(<SavedPlaceUpdates {...props} now={21} venues={[extended]} />);
  expect(screen.queryByText("Cafe")).toBeNull();
  view.rerender(<SavedPlaceUpdates {...props} now={30} venues={[extended]} />);
  expect(screen.getByText("Offer expired")).toBeVisible();
});

it("forgets removed places on an empty return without withdrawing consent", () => {
  const view = render(<SavedPlaceUpdates {...props} />);
  click("Enable updates");
  view.unmount();
  render(<SavedPlaceUpdates {...props} venues={[]} />);
  expect(localStorage.getItem(key)).toBe("[]");
});

it("allows explicit reset of corrupt storage", () => {
  localStorage.setItem(key, "broken");
  render(<SavedPlaceUpdates {...props} />);
  expect(screen.getByRole("alert")).toBeVisible();
  click("Turn off and reset");
  expect(screen.getByText("Enable updates")).toBeVisible();
});
