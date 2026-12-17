import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import { getCityClock, getCityOpenStatus } from "@/lib/hours";
import { buildTasteProfile } from "@/lib/taste";
import type { Venue } from "@/lib/types";
import { loadAtlasData } from "@/lib/venues-data";
import { SavedPlaceSuggestion } from "../SavedPlaceSuggestion";

afterEach(cleanup);

const baseVenue = loadAtlasData("melbourne").venues.find(v => v.tier !== "hq" && v.tier !== "precinct")!;
const venues = ["Coffee", "Italian"].map((cuisine, i) => ({
  ...baseVenue,
  id: cuisine, name: cuisine, cuisine, city: "melbourne", tips: "", category: "Restaurant",
  citations: 2, hours_summary: "Sunday", hours_verified: true,
  hours_schedule: { "0": i ? [[17, 22]] : [[7, 12]] }
} as Venue));

function props(hour: number) {
  const now = new Date(Date.UTC(2026, 11, 13, hour - 11));
  const base = { venues, savedIds: new Set(["Coffee", "Italian"]), triedMap: {} };
  return {
    now, onOpen: vi.fn(), onPassport: vi.fn(),
    onHide: vi.fn(), onDismiss: vi.fn(), hasTasteLocks: false, groupHref: "/melbourne?organise=1",
    input: {
      ...base, profile: buildTasteProfile({ ...base, savedIds: [] }),
      sydneyHour: getCityClock("melbourne", now).hourFloat,
      benchScoreFn: () => 80,
      isOpenNowFn: (venue: Venue) => getCityOpenStatus(venue, now).isOpenNow
    }
  };
}

it("uses local meal times and supports keyboard navigation to the venue and Passport", async () => {
  const user = userEvent.setup();
  const morning = props(9);
  const view = render(<SavedPlaceSuggestion {...morning} />);
  screen.getByRole("region", { name: "Continue planning" });
  screen.getByText(/From your saved places/);
  screen.getByRole("button", { name: /Coffee.*Melbourne morning/ });
  await user.tab();
  await user.keyboard("{Enter}{Tab}{Enter}");
  expect(morning.onOpen).toHaveBeenCalledWith(venues[0]);
  expect(morning.onPassport).toHaveBeenCalledOnce();
  view.rerender(<SavedPlaceSuggestion {...props(19)} />);
  screen.getByRole("button", { name: /Italian.*Melbourne dinner/ });
});

it("prioritises saves, then offers a matching preference with independent feedback and dismissal", async () => {
  const user = userEvent.setup();
  const p = props(9);
  const input = { ...p.input, savedIds: new Set(["Coffee"]), preferredCuisine: "Italian" };
  const view = render(<SavedPlaceSuggestion {...p} input={input} />);
  await user.click(screen.getByRole("button", { name: "Not for me" }));
  expect(p.onHide).toHaveBeenCalledWith("Coffee");
  view.rerender(<SavedPlaceSuggestion {...p} input={{ ...input, dislikedIds: input.savedIds }} />);
  expect(screen.queryByText("View Passport")).toBeNull();
  await user.click(screen.getByRole("button", { name: /Italian/ }));
  expect(p.onOpen).toHaveBeenCalledWith(venues[1]);
  expect(screen.getByRole("link", { name: "Plan a group dinner" }).getAttribute("href")).toBe(p.groupHref);
  await user.click(screen.getByRole("button", { name: "Dismiss" }));
  expect(p.onDismiss).toHaveBeenCalledOnce();
  expect(p.onHide).toHaveBeenCalledOnce();
});

it("does not substitute an unrelated venue for an unavailable preference", () => {
  const p = props(9);
  const input = { ...p.input, savedIds: new Set<string>(), preferredCuisine: "Italian", openNowOnly: true };
  const view = render(<SavedPlaceSuggestion {...p} input={input} />);
  expect(view.container.childElementCount).toBe(0);
});

it("uses a saved budget but leaves a first visit with a temporary price filter alone", () => {
  const p = props(9);
  const input = {
    ...p.input, savedIds: new Set<string>(), maxPriceTier: "$$" as const,
    venues: venues.map((v, i) => ({ ...v, price: i ? "$$$" as const : "$" as const }))
  };
  const view = render(<SavedPlaceSuggestion {...p} input={input} />);
  expect(view.container.childElementCount).toBe(0);
  view.rerender(<SavedPlaceSuggestion {...p} input={input} hasTasteLocks />);
  screen.getByRole("button", { name: /Coffee.*Up to/ });
});

it("leaves no chrome for empty, hidden, filtered or new-only results", () => {
  const p = props(9);
  const view = render(<SavedPlaceSuggestion {...p} />);
  for (const change of [
    { savedIds: new Set<string>() },
    { dislikedIds: p.input.savedIds },
    { venues: [] },
    { excludeSaved: true },
    { dislikedIds: new Set(["Coffee"]), openNowOnly: true }
  ]) {
    view.rerender(<SavedPlaceSuggestion {...p} input={{ ...p.input, ...change }} />);
    expect(view.container.childElementCount).toBe(0);
  }
});
