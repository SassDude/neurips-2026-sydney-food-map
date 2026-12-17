import { useState } from "react";
﻿import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CommandFilterBar, DEFAULT_FILTERS } from "../CommandFilterBar";

it("keeps the palette and clear action in city search alongside existing filters", () => {
  const onChange = vi.fn();
  const open = vi.fn();
  const filters = { ...DEFAULT_FILTERS, search: "pasta", cuisine: "Italian" };
  render(<CommandFilterBar cityName="Melbourne" filters={filters} onChange={onChange}
    cuisines={["Italian"]} topCreators={[]} gpsActive={false} onRequestGps={vi.fn()}
    totalMatching={1} totalVenues={12} onOpenCommandPalette={open} />);

  const search = within(screen.getByRole("search", { name: "Melbourne places" }));
  fireEvent.click(search.getByRole("button", { name: /Open Command Palette/ }));
  expect(open).toHaveBeenCalledTimes(1);
  fireEvent.click(search.getByRole("button", { name: "Clear search" }));
  expect(search.getByRole("searchbox")).toHaveFocus();
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ search: "", cuisine: "Italian" }));
});

it("keeps dinner and quick filter actions independently operable", () => {
  const onChange = vi.fn();
  const filters = { ...DEFAULT_FILTERS, search: "pasta", openNowOnly: true };
  render(<CommandFilterBar filters={filters} onChange={onChange} cuisines={[]} topCreators={[]}
    gpsActive={false} onRequestGps={vi.fn()} totalMatching={1} totalVenues={12} />);

  const planning = within(screen.getByRole("group", { name: "Dinner planning" }));
  expect(planning.getByRole("combobox", { name: "Dining occasion" })).toHaveValue("");
  fireEvent.click(planning.getByRole("button", { name: "Decide together", pressed: false }));
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ...filters, occasion: "group" }));

  const quick = within(screen.getByRole("group", { name: "Quick filters" }));
  expect(quick.getByText("1 place")).toBeInTheDocument();
  fireEvent.change(quick.getByRole("combobox", { name: "Price range" }), { target: { value: "$$" } });
  expect(onChange).toHaveBeenLastCalledWith(expect.objectContaining({ ...filters, maxPrice: "$$" }));
});

function CuisineFilters({ compact = false }: { compact?: boolean }) {
  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  return (
    <CommandFilterBar filters={filters} onChange={setFilters} compact={compact}
      cuisines={["Italian", "Thai"]} topCreators={[]} gpsActive={false}
      onRequestGps={vi.fn()} totalMatching={2} totalVenues={12} />
  );
}

it.each([
  ["rail", /^Cuisine$/, "Cuisine"],
  ["desktop", /^More Filters/, /Cuisine .*match any/],
  ["mobile", /^Filters/, /Cuisine .*match any/]
] as const)("toggles multiple cuisines and resets in the %s picker", (layout, trigger, group) => {
  render(<CuisineFilters compact={layout === "rail"} />);
  fireEvent.click(screen.getByRole("button", { name: trigger }));
  const picker = within(screen.getByRole("group", { name: group }));
  const all = picker.getByRole("button", { name: "All Cuisines", pressed: true });
  const italian = picker.getByRole("button", { name: "Italian", pressed: false });
  const thai = picker.getByRole("button", { name: "Thai", pressed: false });
  if (layout === "rail") expect(all).toHaveFocus();
  fireEvent.click(italian);
  fireEvent.click(thai);
  expect(italian).toHaveAttribute("aria-pressed", "true");
  expect(thai).toHaveAttribute("aria-pressed", "true");
  expect(all).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(italian);
  expect(italian).toHaveAttribute("aria-pressed", "false");
  expect(thai).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(italian);
  fireEvent.click(all);
  expect(all).toHaveAttribute("aria-pressed", "true");
  expect(picker.getAllByRole("button", { pressed: true })).toEqual([all]);
});

it("removes only the chosen cuisine chip and keeps the rail keyboard accessible", () => {
  render(<CuisineFilters />);
  const trigger = screen.getByRole("button", { name: "Cuisine" });
  fireEvent.click(trigger);
  const picker = within(screen.getByRole("group", { name: "Cuisine" }));
  fireEvent.click(picker.getByRole("button", { name: "Italian" }));
  fireEvent.click(picker.getByRole("button", { name: "Thai" }));
  expect(trigger).toHaveAccessibleName("2 cuisines");
  fireEvent.keyDown(document, { key: "Escape" });
  expect(trigger).toHaveAttribute("aria-expanded", "false");
  fireEvent.click(screen.getByRole("button", { name: "Remove Italian" }));
  expect(trigger).toHaveAccessibleName("Thai");
  fireEvent.click(trigger);
  expect(screen.getByRole("button", { name: "Thai", pressed: true })).toHaveFocus();
  fireEvent.click(screen.getByRole("button", { name: "Remove Thai" }));
  expect(trigger).toHaveAccessibleName("Cuisine");
});
