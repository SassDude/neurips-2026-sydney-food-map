import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { dinnerCompromises, dinnerCsv, planDinner } from "@/lib/group-dinner";
import { OrganiserDashboard } from "../OrganiserDashboard";

const pair = ["A", "B"].map(alias => ({ alias, first: "Japanese" }));
const guest = { alias: "Fern", first: "Greek", second: "Korean" };

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("finds a second-choice pair only with a voted landing spot for the other diner", () => {
  const votes = [...pair, { alias: "C", first: "Japanese", second: "Italian" },
    { alias: "D", first: "Thai", second: "Korean" },
    { alias: "E", first: "Thai", second: "Japanese" },
    { alias: "G", first: "Italian", second: "Japanese" }, guest];
  const plan = planDinner(votes, 3);
  const snapshot = structuredClone(plan);
  const csv = dinnerCsv("Club", "Sydney", "", plan, []);
  const ideas = dinnerCompromises(plan, 3);
  expect(ideas).toHaveLength(1);
  expect(ideas[0].prompt).toMatch(/Korean.*D leave Table 2.*Fern.*E agrees.*Table 1 for Japanese/);
  for (const number of [1, 2]) {
    expect(dinnerCompromises(plan, 3, new Set([number]))[0].prompt).not.toContain("Table " + number);
  }
  expect(dinnerCompromises(planDinner([...votes].reverse(), 3), 3)).toEqual(ideas);
  expect(plan).toEqual(snapshot);
  expect(dinnerCsv("Club", "Sydney", "", plan, [])).toBe(csv);
  expect(csv).toContain("Needs match");
});

it("never offers full tables or invents a cuisine for a lone guest", () => {
  expect(dinnerCompromises(planDinner(pair, 2), 2)).toEqual([]);
  for (const votes of [[guest], [...pair, guest]]) {
    expect(dinnerCompromises(planDinner(votes, 2), 2)[0].prompt).toMatch(/Greek or Korean.*new pair/);
  }
  expect(dinnerCompromises(planDinner([...pair, guest], 3), 3)[0].prompt)
    .toMatch(/Japanese at Table 1.*outside their vote.*1 spare seat/);
});

it("shows private opt-in questions on a closed ballot without writing or reopening it", async () => {
  const draft = { city: "sydney" as const, event: "Club", date: "2027-01-04", size: 4 };
  const votes = [guest, { alias: "Sam", first: "Thai" }];
  localStorage.setItem("wg:dinner-organiser:sydney", JSON.stringify([{ id: "club", token: "test", label: "Club" }]));
  const api = vi.fn().mockResolvedValue(Response.json({ ...draft, id: "club", votes, closed: true }));
  vi.stubGlobal("fetch", api);
  render(<OrganiserDashboard draft={draft} setup={null} renderResults={d => d.votes.length}>{null}</OrganiserDashboard>);
  fireEvent.click(screen.getByText("Live organiser"));
  expect(await screen.findByText(/try Thai with Sam.*outside Fern’s vote/)).toBeVisible();
  expect(screen.getByText(/Skip confirmed tables.*privately/)).toBeVisible();
  expect(screen.getByText("Reopen voting")).toBeVisible();
  expect(api).toHaveBeenCalledTimes(1);
  expect(api).toHaveBeenCalledWith("/api/dinners/club", expect.objectContaining({ method: "GET" }));
});
