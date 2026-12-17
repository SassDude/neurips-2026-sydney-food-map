import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import BetaPanel from "@/app/beta/page";

beforeEach(() => {
  vi.stubEnv("NEXT_PUBLIC_DINING_ANALYTICS", undefined);
  vi.stubGlobal("fetch", vi.fn());
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

function stopAfter(ms: number) {
  const clock = vi.spyOn(performance, "now").mockReturnValue(0);
  fireEvent.click(screen.getByRole("link", { name: /Start task/ }));
  clock.mockReturnValue(ms / 2);
  fireEvent.click(screen.getByRole("link", { name: /Reopen task/ }));
  clock.mockReturnValue(ms);
  fireEvent.click(screen.getByRole("button", { name: /Stop timer/ }));
  clock.mockReturnValue(ms + 5000);
}

function rate(outcome: string) {
  fireEvent.change(screen.getByRole("combobox"), { target: { value: outcome } });
  fireEvent.click(screen.getByRole("radio", { name: "3" }));
  expect(screen.queryByRole("link", { name: /Download/ })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Finish practice" }));
}

it("exports an optional repeat-use answer only locally and resets to skip", () => {
  render(<BetaPanel />);
  stopAfter(10000);
  fireEvent.click(screen.getByRole("radio", { name: "Yes" }));
  rate("completed");
  const href = screen.getByRole("link", { name: /Download anonymous result/ }).getAttribute("href")!;
  expect(JSON.parse(decodeURIComponent(href.split(",")[1])).repeatUse7d).toBe("yes");
  fireEvent.click(screen.getByRole("button", { name: "Reset task" }));
  stopAfter(10000);
  expect(screen.getByRole("radio", { name: "Skip" })).toBeChecked();
  expect(fetch).not.toHaveBeenCalled();
});

it.each([
  [29999, "completed", "met"],
  [30000, "completed", "missed"],
  [30001, "completed", "missed"],
  [12000, "partial", "missed"],
] as const)("checks diner completion at %i ms with outcome %s", (ms, outcome, verdict) => {
  render(<BetaPanel />);
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent("30 seconds");
  stopAfter(ms);
  rate(outcome);
  expect(screen.getByText(/30-second target/)).toHaveTextContent(verdict);
  expect(screen.getByText(/seconds elapsed/)).toHaveTextContent(`${ms / 1000} seconds elapsed`);
});

it("offers only the anonymous practice fields locally and clears the download on reset", () => {
  render(<BetaPanel />);
  expect(screen.getByText(/Sharing it is optional/)).toBeVisible();
  expect(screen.queryByText(/Live trial/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Dinner organiser" }));
  expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/30-person.*five tables/);
  expect(screen.getByRole("link", { name: /Start task/ })).toHaveAttribute("href", "/partners");
  stopAfter(7200125);
  expect(screen.queryByRole("checkbox", { name: /I agree/ })).toBeNull();
  expect(screen.queryByRole("button", { name: /Send feedback/ })).toBeNull();
  fireEvent.click(screen.getByRole("checkbox", { name: /Found the unmatched guest/ }));
  rate("blocked");
  expect(screen.getByRole("checkbox", { name: /Found the unmatched guest/ })).toBeChecked();
  expect(screen.getByRole("checkbox", { name: /second choice/ })).not.toBeChecked();
  expect(screen.getByRole("status")).toHaveTextContent("No feedback sent");
  expect(screen.queryByText(/30-second target/)).toBeNull();
  const link = screen.getByRole("link", { name: /Download anonymous result/ });
  expect(link).toHaveAttribute("download", "wheresgood-practice.json");
  const href = link.getAttribute("href")!;
  expect(href).toMatch(/^data:application\/json/);
  expect(JSON.parse(decodeURIComponent(href.split(",")[1]))).toEqual({
    task: "organiser", seconds: 7200.125, outcome: "blocked", rating: 3
  });
  expect(fetch).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Reset task" }));
  expect(screen.queryByRole("link", { name: /Download/ })).toBeNull();
  expect(screen.queryByText(/seconds elapsed/)).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Business traveller/ }));
  expect(screen.getByRole("link", { name: /Start task/ })).toHaveAttribute("href", "/melbourne");
});

it.each([
  ["Everyday diner", /Chose a dish/, /Found the listed price/, /Checked the price against the source/],
  ["Business traveller or assistant", /quiet dinner/, /walking route/, /confirm the noise level/],
  ["Dinner organiser", /second choice/, /five tables of six/, /proposed venue/],
] as const)("keeps observed steps independent and resets them for %s", (role, first, second, third) => {
  render(<BetaPanel />);
  fireEvent.click(screen.getByRole("button", { name: role }));
  expect(screen.queryByRole("checkbox")).toBeNull();
  stopAfter(15000);
  const step = (name: RegExp) => screen.getByRole("checkbox", { name });
  fireEvent.click(step(first));
  expect(step(first)).toBeChecked();
  expect(step(second)).not.toBeChecked();
  expect(step(third)).not.toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Reset task" }));
  expect(screen.queryByRole("checkbox")).toBeNull();
  stopAfter(20000);
  expect(step(first)).not.toBeChecked();
  expect(fetch).not.toHaveBeenCalled();
});
