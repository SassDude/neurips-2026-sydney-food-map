import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { areaChoices, matchAreas } from "@/lib/search-area";
import type { Venue } from "@/lib/types";
import { SearchAreaPicker } from "../SearchAreaPicker";

const cafe = {
  id: "cafe", city: "sydney", name: "Café One", neighborhood: "Enmore",
  address: "1234 King St, Enmore NSW 2042, Australia", lat: -33.9, lng: 151.17
} as Venue;

describe("SearchAreaPicker", () => {
  it("scopes and deduplicates landmarks and honours aliases", () => {
    const sydney = areaChoices([], "sydney");
    expect(matchAreas(sydney, "icc")).toHaveLength(1);
    const melbourne = areaChoices([cafe], "melbourne");
    expect(matchAreas(melbourne, "icc")).toHaveLength(0);
    expect(matchAreas(melbourne, "enmore")).toHaveLength(0);
    expect(matchAreas(melbourne, "fed square")[0].area.label).toBe("Federation Square");
  });

  it("averages local venue coordinates for suburbs and trailing postcodes", () => {
    const choices = areaChoices([
      cafe, { ...cafe, id: "two", lat: -33.92, neighborhood: "ENMORE" },
      { ...cafe, id: "invalid", lng: NaN }
    ], "sydney");
    for (const label of ["Enmore", "2042"]) {
      const matches = matchAreas(choices, label);
      expect(matches).toHaveLength(3);
      expect(matches[0].area.label).toBe(label);
      expect(matches[0].area.lat).toBeCloseTo(-33.91);
    }
    expect(matchAreas(choices, "1234").every(choice => choice.area.label === cafe.name)).toBe(true);
  });

  it("allows browsing beyond the first page and dismissing without selection", () => {
    const onChange = vi.fn();
    const venues = Array.from({ length: 41 }, (_, i) => ({
      ...cafe, id: String(i), name: "Restaurant " + i
    }));
    render(<SearchAreaPicker venues={venues} city="sydney" value={null} onChange={onChange} />);
    fireEvent.click(screen.getByText("Search area"));
    expect(screen.queryByText("Restaurant 40")).toBeNull();
    fireEvent.click(screen.getByText("Show more"));
    expect(screen.getByText("Restaurant 40")).toBeVisible();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(onChange).not.toHaveBeenCalled();
  });

  it("searches by name and address, selects, resets and clears", () => {
    const onChange = vi.fn();
    const props = { venues: [cafe], city: "sydney", onChange };
    const { rerender } = render(<SearchAreaPicker {...props} value={null} />);
    const open = () => fireEvent.click(screen.getByRole("button", { name: /Search area/ }));
    open();
    const search = screen.getByRole("searchbox");
    fireEvent.change(search, { target: { value: "nowhere" } });
    expect(screen.getByRole("status")).toHaveTextContent("No local matches");
    fireEvent.change(search, { target: { value: "king cafe" } });
    fireEvent.click(screen.getByRole("button", { name: /Café One/ }));
    const area = { label: cafe.name, lat: cafe.lat, lng: cafe.lng };
    expect(onChange).toHaveBeenCalledWith(area);
    expect(screen.queryByRole("dialog")).toBeNull();
    rerender(<SearchAreaPicker {...props} value={area} />);
    open();
    expect(screen.getByRole("searchbox")).toHaveValue("");
    fireEvent.click(screen.getByRole("button", { name: /Clear search area/ }));
    expect(onChange).toHaveBeenLastCalledWith(null);
  });
});
