import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { MobileNavigation } from "../MobileNavigation";

it("offers the three diner destinations and sends each to its existing view", () => {
  const onSelect = vi.fn();
  render(<MobileNavigation current="timeline" count={0} onSelect={onSelect} />);
  const dock = within(screen.getByRole("navigation", { name: "Mobile quick navigation" }));
  const buttons = dock.getAllByRole("button");
  expect(buttons.map(button => button.textContent)).toEqual(["Explore", "Map", "My places"]);
  expect(dock.getByRole("button", { current: "page" })).toHaveAccessibleName("Explore");
  buttons.forEach(button => fireEvent.click(button));
  expect(onSelect.mock.calls).toEqual([["timeline"], ["map"], ["lists"]]);
});

it("tracks the current page without marking Explore active on a secondary page", () => {
  const nav = (current: string) => <MobileNavigation current={current} count={8} onSelect={vi.fn()} />;
  const { rerender } = render(nav("lists"));
  expect(screen.getByRole("button", { current: "page" })).toHaveAccessibleName("My places (8)");
  rerender(nav("map"));
  expect(screen.getByRole("button", { current: "page" })).toHaveAccessibleName("Map");
  rerender(nav("deals"));
  expect(screen.queryByRole("button", { current: "page" })).toBeNull();
});
