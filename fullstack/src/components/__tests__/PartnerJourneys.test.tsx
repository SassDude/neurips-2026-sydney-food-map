import { render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PartnersPage from "@/app/partners/page";

afterEach(() => {
  window.history.replaceState(null, "", "/");
  vi.unstubAllGlobals();
});

it.each([
  ["Social dinner organisers", "clubs", 30, "Seat the last guest"],
  ["Corporate assistants", "companies", 12, "Check a team budget"],
  ["Hotel teams", "hotels", 12, "Hand over to the next shift"]
] as const)("opens the fictional trial for %s", (role, trial, size, goal) => {
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  const page = render(<PartnersPage />);
  const demos = screen.getByRole("navigation", { name: "Choose a dinner demo" });
  const link = within(demos).getByRole("link", { name: new RegExp(role) });
  expect(link).toHaveAttribute("href", `/partners?trial=${trial}#demo`);
  const scope = screen.getByRole("region", { name: /What a partner pilot/ });
  expect(within(scope).getByRole("heading", { name: role })).toBeVisible();
  window.history.replaceState(null, "", link.getAttribute("href")!);
  page.unmount();
  render(<PartnersPage />);
  const demo = within(document.getElementById("demo")!);
  expect(demo.getByLabelText("Trial goal")).toHaveTextContent(goal);
  expect(demo.getByRole("progressbar")).toHaveAttribute("max", String(size));
  expect(fetch).not.toHaveBeenCalled();
});
