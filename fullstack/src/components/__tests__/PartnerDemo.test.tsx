import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PartnersPage from "@/app/partners/page";
import { OrganiserDashboard } from "../OrganiserDashboard";

function seatLou() {
  fireEvent.change(screen.getByLabelText("Lou’s host table"), { target: { value: "Japanese" } });
  fireEvent.click(screen.getByLabelText(/Lou agreed/));
  fireEvent.click(screen.getByRole("button", { name: "Seat Lou" }));
}

afterEach(() => {
  window.history.replaceState(null, "", "/");
  localStorage.clear();
  vi.unstubAllGlobals();
});

function exportText() {
  const href = screen.getByRole("link", { name: /Export demo CSV/ }).getAttribute("href")!;
  return decodeURIComponent(href.slice(href.indexOf(",") + 1));
}

it("previews a fictional host, matches all twelve and exports the selected Sydney venue", () => {
  const api = vi.fn();
  vi.stubGlobal("fetch", api);
  render(<PartnersPage />);
  fireEvent.click(screen.getByRole("button", { name: "12 guests" }));
  for (const link of screen.getAllByRole("link", { name: /Start live setup/ })) {
    expect(link).toHaveAttribute("href", "/?organise=1");
    expect(link).toHaveAccessibleDescription(/Demo details and votes stay behind.*Create live event/);
  }
  fireEvent.change(screen.getByLabelText("Host name"), { target: { value: "Test Club" } });
  fireEvent.click(screen.getByRole("button", { name: "Navy" }));
  expect(screen.getByText("Hosted by Test Club").closest("header")).toHaveAttribute("data-theme", "navy");
  expect(screen.getByRole("status")).toHaveTextContent("11 matched · 2 tables · 1 unmatched");
  const initial = exportText();
  expect(initial.split("\r\n")).toHaveLength(13);
  expect(initial).toMatch(/Lou.*Needs match/);
  const thai = screen.getByLabelText("Proposed venue for Thai") as HTMLSelectElement;
  const other = thai.options[1];
  fireEvent.change(thai, { target: { value: other.value } });
  seatLou();
  expect(screen.getByRole("status")).toHaveTextContent("12 matched · 2 tables · 0 unmatched");
  const csv = exportText();
  expect(csv.split("\r\n").filter(line => line.includes(other.text))).toHaveLength(6);
  expect(csv).toMatch(/Lou.*Korean.*Japanese.*Japanese/);
  expect(csv).not.toContain("Needs match");
  fireEvent.click(screen.getByText("Reset demo"));
  fireEvent.click(screen.getByRole("button", { name: "12 guests" }));
  expect(exportText()).toBe(initial);
  expect(api).not.toHaveBeenCalled();
});

it("keeps Lou’s preview and download in sync when changing venues and undoing the backup vote", () => {
  render(<PartnersPage />);
  fireEvent.click(screen.getByRole("button", { name: "12 guests" }));
  const preview = screen.getByRole("region", { name: "Lou’s CSV preview" });
  const download = screen.getByRole("link", { name: /Export demo CSV/ });
  expect(download).toHaveAttribute("download", "sample-sydney-dinner.csv");
  expect(download).toHaveAccessibleDescription(/12 rows, one per guest/);
  expect(preview).toHaveTextContent("Needs match");
  seatLou();
  const japanese = screen.getByLabelText("Proposed venue for Japanese") as HTMLSelectElement;
  const venue = japanese.options[1];
  fireEvent.change(japanese, { target: { value: venue.value } });
  expect(preview).toHaveTextContent(venue.text);
  expect(preview).toHaveTextContent("Confirm with venue");
  const louRow = () => exportText().split("\r\n").find(row => row.includes("Lou"))!;
  expect(louRow()).toContain(venue.text);
  expect(louRow()).toContain("Confirm with venue");
  fireEvent.click(screen.getByRole("button", { name: /Remove Lou/ }));
  expect(preview).toHaveTextContent("Needs match");
  expect(preview).not.toHaveTextContent(venue.text);
  expect(louRow()).toContain("Needs match");
  expect(louRow()).not.toContain("Japanese");
});

it("copies only the selected table’s current proposal and keeps the note readable if copying fails", async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Denied"));
  vi.stubGlobal("navigator", Object.create(navigator, { clipboard: { value: { writeText } } }));
  render(<PartnersPage />);
  fireEvent.click(screen.getByRole("button", { name: "30 guests" }));
  expect(screen.getAllByText("Host note")).toHaveLength(5);
  const select = screen.getByLabelText("Proposed venue for Japanese") as HTMLSelectElement;
  const table = within(select.closest("section")!);
  fireEvent.click(table.getByText("Host note"));
  expect(table.getByText(/Private guest list/)).toHaveTextContent("5 guests");
  seatLou();
  const alternative = select.options[1];
  fireEvent.change(select, { target: { value: alternative.value } });
  const copy = () => fireEvent.click(table.getByRole("button", { name: /Copy table/ }));
  copy();
  expect(await table.findByText("Copied")).toBeVisible();
  const note = writeText.mock.calls[0][0];
  expect(note).toContain(table.getByText(/Private guest list/).textContent);
  expect(note).toContain("2027-03-17 · 7 pm Sydney time · 6 guests");
  expect(note).toContain("Gia, Hugo, Imani, Jules, Kit, Lou");
  expect(note).not.toContain("Ash, Bea");
  expect(note).toContain("Proposed venue (unconfirmed) — " + alternative.text);
  expect(note).toMatch(/dietary needs.*seating together.*prices.*minimum spend.*cancellation/);
  fireEvent.click(screen.getByRole("button", { name: /Remove Lou/ }));
  expect(table.queryByText("Copied")).toBeNull();
  copy();
  expect(await table.findByText(/copy it manually/)).toBeVisible();
  expect(table.getByText(/Private guest list/)).toBeVisible();
  expect(writeText.mock.calls[1][0]).not.toContain("Lou");
});

it("copies a group update without private details and clears stale feedback when seating changes", async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Denied"));
  vi.stubGlobal("navigator", Object.create(navigator, { clipboard: { value: { writeText } } }));
  render(<PartnersPage />);
  fireEvent.change(screen.getByLabelText("Host name"), { target: { value: "Private host" } });
  const handoff = screen.getByLabelText("Host handoff");
  expect(screen.getByRole("link", { name: /Prepare group update/ })).toHaveAttribute("href", "#" + handoff.id);
  const copy = () => fireEvent.click(within(handoff).getByRole("button", { name: "Copy group update" }));
  const preview = () => within(handoff).getByText(/Demo dinner ·/);
  expect(preview()).toHaveTextContent("29 of 30 guests");
  seatLou();
  copy();
  expect(await within(handoff).findByText("Copied")).toBeVisible();
  expect(writeText).toHaveBeenCalledWith(preview().textContent);
  expect(preview()).toHaveTextContent(/30 of 30 guests matched across 5 tables.*All venues are unconfirmed/);
  expect(preview()).not.toHaveTextContent(/Lou|Ash|Private host|Japanese|Thai/);
  fireEvent.click(screen.getByText("Remove Lou’s second choice"));
  expect(within(handoff).queryByText("Copied")).toBeNull();
  fireEvent.click(screen.getByText("12 guests"));
  copy();
  expect(await within(handoff).findByText(/copy it manually/)).toBeVisible();
  expect(preview()).toHaveTextContent(/11 of 12 guests.*One guest still needs a seat/);
});

it("opens new live setup from the partner link and keeps saved dinners accessible", async () => {
  window.history.replaceState(null, "", "/?organise=1");
  localStorage.setItem("wg:dinner-organiser:sydney", JSON.stringify([{ id: "old", token: "demo", label: "Saved" }]));
  const draft = { city: "sydney", event: "Dinner", date: "2027-03-17", size: 6 } as const;
  const api = vi.fn().mockResolvedValue(Response.json({
    ...draft, id: "old", closed: true, votes: ["Thai", "Thai", "Japanese"].map((first, i) => ({ alias: String(i), first }))
  }));
  vi.stubGlobal("fetch", api);
  render(<OrganiserDashboard draft={draft} setup={null} renderResults={() => null}>{null}</OrganiserDashboard>);
  expect(screen.getByText("Live organiser")).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByText("Create live event")).toBeVisible();
  expect(screen.getByRole("link", { name: /club demo/ })).toHaveAttribute("href", "/partners");
  expect(api).not.toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText(/Live event/), { target: { value: "old" } });
  expect((await screen.findByText("Matched")).nextElementSibling).toHaveTextContent("2");
  expect(screen.getByText("Unmatched").nextElementSibling).toHaveTextContent("1");
  expect(screen.getByText("Tables").nextElementSibling).toHaveTextContent("1");
});
