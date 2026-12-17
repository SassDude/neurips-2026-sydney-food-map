import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { dinnerCsv, planDinner, shortlistDinner, tablePreferences, type DinnerVote } from "@/lib/group-dinner";
import type { Venue } from "@/lib/types";
import { GroupDinnerPlanner } from "../GroupDinnerPlanner";

const votes: DinnerVote[] = [
  { alias: "A", first: "French", maxPerPerson: 190, dietary: "vegan" },
  { alias: "B", first: "French", maxPerPerson: 135, dietary: "gluten-free" }
];
const venue = { id: "one", name: "One", city: "sydney", cuisine: "French", rank: 1 } as Venue;
const partial = { ...venue, id: "partial", dietary_tags: ["vegan"], tips: "gluten-free" };
const unknown = { ...venue, id: "unknown", dietary_tags: ["vegan", "gluten_free"] };
const known = { ...unknown, id: "restaurant-hubert" };

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

it("ranks all matches before taking three and excludes known prices above the lowest limit", () => {
  vi.useFakeTimers({ now: new Date("2026-12-14T00:00:00Z") });
  const options = [venue, partial, unknown, known];
  const list = shortlistDinner(options, "French", "", 2, tablePreferences(votes));
  expect(list.map(p => p.venue)).toEqual([known, unknown, partial]);
  expect(list[0]).toMatchObject({ price: 135, unconfirmed: [] });
  expect(list[1].price).toBeUndefined();
  expect(list[2].unconfirmed).toEqual(["gluten-free"]);
  const lower = tablePreferences([votes[0], { ...votes[1], maxPerPerson: 134 }]);
  expect(shortlistDinner([known], "French", "", 2, lower)).toEqual([]);
  expect(shortlistDinner(options, "French", "", 2).map(p => p.venue)).toEqual(options.slice(0, 3));
  expect(dinnerCsv("Club", "Sydney", "", planDinner(votes, 2), list)).not.toMatch(/vegan|gluten|135|190/);
});

it("updates dated menu estimates and unknown costs when the organiser switches venues", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-14T00:00:00Z") });
  const draft = { city: "sydney", event: "Club", date: "2027-01-04", size: 6 };
  const live = { ...draft, id: "first", closed: false, cuisines: ["French"], votes, role: "owner", hasCohost: false };
  const selection = { seats: [0, 1], cuisine: "French", venueId: partial.id };
  const api = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: "first", token: "private" }))
    .mockResolvedValueOnce(Response.json({ ...live, planRevision: 0, venueSelections: [] }))
    .mockResolvedValueOnce(Response.json({ ...live, planRevision: 1, venueSelections: [selection] }));
  vi.stubGlobal("fetch", api);
  render(<GroupDinnerPlanner city="sydney" venues={[partial, known]} onOpenVenue={vi.fn()} />);
  fireEvent.click(screen.getByText("Plan a group dinner"));
  fireEvent.change(screen.getByLabelText("Partner or event name"), { target: { value: draft.event } });
  fireEvent.change(screen.getByLabelText("Dinner date"), { target: { value: draft.date } });
  fireEvent.click(screen.getByText("Live organiser"));
  fireEvent.click(screen.getByText("Create live event"));
  const source = await screen.findByRole("link", { name: /Petit Banquet.*Menu checked 2026-12-13/ });
  expect(source).toHaveAttribute("href", "https://swillhouse.com/wp-content/uploads/menus/A5-Hubert-Banquets_3.11.26-both.pdf");
  expect(screen.getByText(/Set menu estimate/)).toHaveTextContent("$135 AUD per person · $270 AUD for 2");
  expect(screen.getByText(/does not reserve seats/)).toBeVisible();
  fireEvent.change(screen.getByLabelText(/Proposed venue/), { target: { value: partial.id } });
  expect(JSON.parse(api.mock.calls[2][1].body)).toEqual({ selection, planRevision: 0 });
  expect(await screen.findByText(/Set menu price unknown/)).toBeVisible();
  expect(source).not.toBeInTheDocument();
  expect(screen.getByText(/Unconfirmed options/)).toHaveTextContent("gluten-free");
  expect(screen.getByText(/Table budget/)).toHaveTextContent("$135");
});
