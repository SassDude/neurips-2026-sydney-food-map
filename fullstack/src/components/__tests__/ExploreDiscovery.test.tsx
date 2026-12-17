import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { briefKey } from "@/lib/brief-storage";
import { CommandFilterBar, DEFAULT_FILTERS } from "../CommandFilterBar";

function props() {
  return {
    filters: DEFAULT_FILTERS, onChange: vi.fn(), onRequestGps: vi.fn(),
    cuisines: ["Italian"], topCreators: [], gpsActive: false,
    totalMatching: 12, totalVenues: 12
  };
}

it("starts with search and occasion choices without a dialog or redundant reset", () => {
  const bar = props();
  render(<CommandFilterBar {...bar} />);
  expect(screen.queryByRole("dialog")).toBeNull();
  expect(screen.getByRole("combobox", { name: "Dining occasion" })).toHaveDisplayValue("Plan a dinner");
  expect(screen.getByRole("button", { name: /^Filters.*Price.*Cuisine/ })).toHaveAttribute("aria-expanded", "false");
  expect(screen.queryByRole("button", { name: "Clear filters" })).toBeNull();
  const occasions = screen.getByRole("group", { name: "Dining occasion" });
  fireEvent.click(within(occasions).getByRole("button", { name: "Business dinner" }));
  expect(bar.onChange).toHaveBeenCalledWith(expect.objectContaining({ occasion: "business" }));
});

it("links the mobile heading to search and shares group selection with the occasion picker", () => {
  const bar = props();
  const filters = { ...DEFAULT_FILTERS, search: "ramen", openNowOnly: true };
  const { rerender } = render(<CommandFilterBar {...bar} filters={filters} />);
  fireEvent.click(screen.getByRole("button", { name: "Find food" }));
  expect(screen.getByRole("searchbox", { name: "Search dish, place or area in Sydney" })).toHaveFocus();
  const together = screen.getByRole("button", { name: "Decide together", pressed: false });
  expect(together).toHaveClass("min-h-11");
  expect(together).not.toHaveClass("bg-accent-soft");
  fireEvent.click(together);
  expect(bar.onChange).toHaveBeenCalledWith(expect.objectContaining({ search: "ramen", openNowOnly: true, occasion: "group" }));
  rerender(<CommandFilterBar {...bar} filters={bar.onChange.mock.calls[0][0]} />);
  expect(together).toHaveAttribute("aria-pressed", "true");
  const picker = screen.getByRole("combobox", { name: "Dining occasion" });
  expect(picker).toHaveDisplayValue("Group dining");
  expect(picker).toHaveClass("bg-ink", "text-ink-fg");
  expect(within(picker).getByRole("option", { name: "Any occasion" })).toHaveValue("");
  fireEvent.click(together);
  expect(bar.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ search: "ramen", occasion: undefined }));
});

it("keeps availability counts neutral and gives selected quick filters the same contrast", () => {
  const bar = props();
  const { rerender } = render(<CommandFilterBar {...bar} tablesTonightCount={3} openNowTotal={8} />);
  const tables = screen.getByRole("button", { name: /Tables Tonight/, pressed: false });
  expect(within(tables).getByText("3")).toHaveClass("text-ink-2");
  const shortcuts = screen.getAllByRole("button", { name: /^(Near Me|Likely open)$/, pressed: false });
  expect(shortcuts).toHaveLength(4);
  for (const button of [...shortcuts, tables]) {
    expect(button.querySelector('[class*="matcha"]')).toBeNull();
  }
  rerender(<CommandFilterBar {...bar} gpsActive tablesTonightCount={3}
    filters={{ ...DEFAULT_FILTERS, tablesTonightOnly: true, openNowOnly: true, maxPrice: "$$" }} />);
  for (const button of [...shortcuts, tables]) {
    expect(button).toHaveAttribute("aria-pressed", "true");
    if (button.querySelector(":scope > span")) expect(button.firstElementChild).toHaveClass("bg-ink", "text-ink-fg");
    else expect(button).toHaveClass("aria-pressed:bg-ink", "aria-pressed:text-ink-fg");
  }
  expect(screen.getByRole("combobox", { name: "Price range" })).toHaveClass("bg-ink", "text-ink-fg");
});

it("groups mobile discovery paths in the existing picker and retains the search", () => {
  const bar = props();
  render(<CommandFilterBar {...bar} filters={{ ...DEFAULT_FILTERS, search: "Sydney" }} />);
  const picker = screen.getByRole("combobox", { name: "Dining occasion" });
  for (const [name, choices] of [
    ["Find food", ["lunch", "drinks"]],
    ["Plan an occasion", ["business", "date"]],
    ["Decide together", ["group", "private"]]
  ] as const) {
    const group = within(picker).getByRole("group", { name });
    expect(within(group).getAllByRole("option").map(option => option.getAttribute("value"))).toEqual(choices);
    for (const occasion of choices) {
      fireEvent.change(picker, { target: { value: occasion } });
      expect(bar.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ occasion, search: "Sydney" }));
    }
  }
});

it.each([false, true])("supports dish, place or area searches and Enter dismissal (compact=%s)", compact => {
  const bar = props();
  render(<CommandFilterBar {...bar} compact={compact} cityName="Melbourne" />);
  const search = screen.getByRole("searchbox", { name: "Search dish, place or area in Melbourne" });
  if (compact) expect(screen.queryByRole("button", { name: "Decide together" })).toBeNull();
  expect(search).toHaveAttribute("placeholder", "Search dish, place or area");
  expect(search).toHaveClass("min-h-[44px]", "text-base");
  search.focus();
  fireEvent.change(search, { target: { value: "ramen" } });
  expect(bar.onChange).toHaveBeenCalledWith(expect.objectContaining({ search: "ramen" }));
  fireEvent.keyDown(search, { key: "Enter" });
  expect(search).not.toHaveFocus();
});

it("keeps one-tap shortcuts with Find food and pairs the dinner actions below search", () => {
  const bar = props();
  render(<CommandFilterBar {...bar} filters={{ ...DEFAULT_FILTERS, occasion: "business" }}
    businessControls={<button>Office &amp; budget</button>} />);
  const select = screen.getByRole("combobox", { name: "Dining occasion" });
  expect(within(select).getAllByRole("option")).toHaveLength(7);
  const planning = within(select.parentElement!);
  expect(planning.getByRole("button", { name: "Decide together" })).toBeVisible();
  expect(planning.getAllByRole("button")).toHaveLength(1);
  const row = within(screen.getByRole("group", { name: "Quick actions" }));
  const near = row.getByRole("button", { name: "Near Me" });
  const open = row.getByRole("button", { name: "Likely open" });
  for (const button of [near, open]) expect(button).toHaveClass("min-h-11", "text-sm");
  fireEvent.click(near);
  expect(bar.onRequestGps).toHaveBeenCalledTimes(1);
  fireEvent.click(open);
  expect(bar.onChange).toHaveBeenCalledWith(expect.objectContaining({ occasion: "business", openNowOnly: true }));
  expect(screen.getByRole("button", { name: "Office & budget" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Clear occasion: Business dinner" }));
  expect(bar.onChange).toHaveBeenLastCalledWith(expect.objectContaining({ occasion: undefined }));
});

it("opens saved dinner briefs for the current city without losing quick filters", () => {
  const key = briefKey("sydney", "Team");
  localStorage.setItem(key, "{}");
  try {
    const bar = props();
    const filters = { ...DEFAULT_FILTERS, search: "pasta", openNowOnly: true };
    const { rerender } = render(<CommandFilterBar {...bar} filters={filters} />);
    const saved = /Saved dinner briefs on this device in Sydney/;
    fireEvent.click(screen.getByRole("button", { name: saved }));
    expect(bar.onChange).toHaveBeenCalledWith(expect.objectContaining({
      search: "pasta", openNowOnly: true, occasion: "business"
    }));
    rerender(<CommandFilterBar {...bar} cityName="Melbourne" filters={filters} />);
    expect(screen.queryByRole("button", { name: /Saved dinner briefs/ })).toBeNull();
  } finally {
    localStorage.removeItem(key);
  }
});

it("keeps every occasion in one flexible row and retains mobile touch targets", () => {
  render(<CommandFilterBar {...props()} />);
  const row = screen.getByRole("group", { name: "Dining occasion" });
  expect(row).toHaveClass("md:flex", "md:flex-nowrap");
  const select = screen.getByRole("combobox", { name: "Dining occasion" });
  const buttons = within(row).getAllByRole("button");
  expect(buttons.map(button => button.textContent)).toEqual([
    "All places", ...within(select).getAllByRole("option").slice(1).map(option => option.textContent)
  ]);
  for (const button of buttons) {
    expect(button).toHaveClass("min-h-11");
    expect(button).not.toHaveClass("shrink-0");
  }
  expect(select).toHaveClass("min-h-11");
  expect(screen.getByRole("button", { name: /^Filters/ })).toHaveClass("min-h-[44px]", "bg-accent");
});

it("keeps search clearing local and restores typing focus", () => {
  const bar = props();
  const { rerender } = render(<CommandFilterBar {...bar} filters={{ ...DEFAULT_FILTERS, search: "pizza" }} />);
  expect(screen.queryByRole("group", { name: "Active filters" })).toBeNull();
  rerender(<CommandFilterBar {...bar} filters={{ ...DEFAULT_FILTERS, search: "pizza", cuisine: "Italian" }} />);
  fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
  expect(bar.onChange).toHaveBeenCalledWith(expect.objectContaining({ search: "", cuisine: "Italian" }));
  expect(screen.getByRole("searchbox")).toHaveFocus();
});

it("offers individual removal and a single reset for combined filters and map bounds", () => {
  const bar = props();
  const reset = vi.fn();
  render(<CommandFilterBar {...bar} filters={{ ...DEFAULT_FILTERS, maxPrice: "$$", search: "pizza" }}
    hasMapBoundsFilter onResetAll={reset} />);
  const chips = screen.getByRole("group", { name: "Active filters" });
  expect(chips).toHaveClass("overflow-x-auto", "md:flex-wrap");
  expect(chips).not.toHaveClass("flex-wrap");
  const active = within(chips);
  fireEvent.click(active.getByRole("button", { name: /Remove Cost:.*Casual/ }));
  expect(bar.onChange).toHaveBeenCalledWith(expect.objectContaining({ maxPrice: "all", search: "pizza" }));
  expect(reset).not.toHaveBeenCalled();
  fireEvent.click(active.getByRole("button", { name: "Clear filters" }));
  expect(reset).toHaveBeenCalledTimes(1);
});

it("groups desktop deals and scores under More Filters and counts them once", () => {
  const bar = props();
  render(<CommandFilterBar {...bar} filters={{ ...DEFAULT_FILTERS, dealsOnly: true, minBenchScore: 70 }} />);
  expect(screen.queryByRole("button", { name: "50% Deals" })).toBeNull();
  const more = screen.getByRole("button", { name: /^More Filters\s*2$/ });
  expect(more).toHaveAccessibleDescription("Deals & scores");
  expect(within(more).getByText("Deals & scores")).toHaveClass("hidden", "xl:inline");
  fireEvent.click(more);
  const panel = within(screen.getByRole("dialog", { name: "Additional filters" }));
  fireEvent.click(panel.getByRole("button", { name: "50% Deals", pressed: true }));
  expect(bar.onChange).toHaveBeenCalledWith(expect.objectContaining({ dealsOnly: false, minBenchScore: 70 }));
  expect(panel.getByRole("combobox", { name: /Bench Score/ })).toHaveValue("70");
});
