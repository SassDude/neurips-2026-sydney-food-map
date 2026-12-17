import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi, afterEach } from "vitest";
import { ListExportModal } from "@/components/ListExportModal";
import { buildDayByDayItinerary, buildItineraryKml, buildItineraryMarkdown } from "@/lib/itinerary";
import { loadAtlasData } from "@/lib/venues-data";
import type { UserListItem } from "@/lib/types";

const places = Array.from({ length: 10 }, (_, i) => ({
  id: String(i), name: "Cafe " + i, category: "Coffee", address: "",
  neighborhood: "Haymarket", lat: -33.876 - i / 1000, lng: 151.2,
  note: "", googleMapsUrl: "", directionsUrl: ""
}));

afterEach(() => vi.restoreAllMocks());

describe("Travel itinerary", () => {
  it("prefers the suburb to a conflicting street name", () => {
    const [day] = buildDayByDayItinerary([{ ...places[0], neighborhood: "St Kilda",
      address: "Fitzroy Street", lat: -37.86, lng: 144.97 }], undefined, { city: "melbourne" });
    expect(day.stops[0].precinct).toContain("South Melbourne");
  });
  it("orders from the public start and connects every part without dropping stops", () => {
    const days = buildDayByDayItinerary([...places].reverse(), undefined, {
      city: "sydney", maxDays: 1, startArea: "ICC Sydney"
    });
    const [day] = days;
    expect(day.stops[0].place.id).toBe("0");
    expect(day.stops[0].walkFromPrevKm).toBeGreaterThan(0);
    const parts = day.routeParts!.map(link => new URL(link).searchParams);
    expect(parts).toHaveLength(3);
    expect(parts[0].get("origin")).toBe("-33.8752,151.1997");
    expect(parts[1].get("origin")).toEqual(parts[0].get("destination"));
    expect(parts[2].get("origin")).toEqual(parts[1].get("destination"));
    expect(parts.flatMap(p => [...(p.get("waypoints")?.split("|") ?? []), p.get("destination")]))
      .toEqual(places.map(p => p.lat.toFixed(6) + ",151.200000"));
    expect(buildItineraryMarkdown("Trip", days)).toContain("part 3/3");
    expect(buildItineraryKml("Trip", "", days)).toContain("Start near ICC Sydney");
  });

  it("only sends a private start on deliberate open and clears it on close", async () => {
    const user = userEvent.setup();
    const open = vi.spyOn(window, "open").mockReturnValue(null);
    const copy = vi.spyOn(navigator.clipboard, "writeText").mockResolvedValue(undefined);
    const track = vi.fn();
    const venues = loadAtlasData("melbourne").venues.filter(v => v.tier !== "hq" && v.tier !== "precinct").slice(0, 1);
    const list: UserListItem = {
      id: "trip", title: "Trip", city: "melbourne", description: "", authorName: "Visitor",
      authorHandle: "@visitor", venueIds: [venues[0].id], isPublic: false, upvotes: 0, createdAtLabel: "Today"
    };
    const modal = (visible: boolean) => (
      <ListExportModal list={visible ? list : null} venues={venues} exportHistory={[]}
        initialTab="itinerary" onClose={vi.fn()} onExportTracked={track} />
    );
    const { rerender } = render(modal(true));
    await user.selectOptions(screen.getByRole("combobox"), "Melbourne CBD");
    const secret = "Private Hotel & Spa #42";
    fireEvent.change(screen.getByLabelText(/Exact hotel/), { target: { value: secret } });
    expect(track).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Copy Text Itinerary" }));
    expect(copy.mock.calls[0][0]).not.toContain("Private");
    expect(open).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: /Open Day 1 Route/ }));
    expect(new URL(String(open.mock.calls[0][0])).searchParams.get("origin")).toBe(secret);
    expect(JSON.stringify(track.mock.calls)).not.toContain("Private");
    rerender(modal(false));
    rerender(modal(true));
    await user.selectOptions(screen.getByRole("combobox"), "Melbourne CBD");
    expect((screen.getByLabelText(/Exact hotel/) as HTMLInputElement).value).toBe("");
  });
});
