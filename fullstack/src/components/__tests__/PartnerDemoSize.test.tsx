import { readFileSync } from "node:fs";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import PartnersPage from "@/app/partners/page";

function seatLou() {
  fireEvent.change(screen.getByLabelText("Lou’s host table"), { target: { value: "Japanese" } });
  fireEvent.click(screen.getByLabelText(/Lou agreed/));
  fireEvent.click(screen.getByRole("button", { name: "Seat Lou" }));
}

afterEach(() => { window.history.replaceState(null, "", "/"); vi.unstubAllGlobals(); });

const brief = new DOMParser().parseFromString(readFileSync("public/partner-brief.html", "utf8"), "text/html");

it("leads with the same free demo and explains prerequisites before the only live link", () => {
  render(<PartnersPage />);

  expect(screen.getByRole("heading", { level: 1 }).closest("header")).toHaveTextContent("All venues are unconfirmed.");
  const proposition = screen.getByText(/Turn cuisine votes into tables/);
  expect(brief.body.textContent).toContain(proposition.textContent);
  const demo = screen.getByRole("region", { name: "Dining club demo" });
  const prerequisites = screen.getByText(/Choose an event name.*2–12 guests per table/);
  const live = screen.getByRole("link", { name: /Start live setup/ });
  expect(demo.compareDocumentPosition(prerequisites) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(prerequisites.compareDocumentPosition(live) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(live).toHaveAccessibleDescription(/private way to reach guests/);
});

it("keeps one general demo link and the two genuine questions in the brief", () => {
  const links = [...brief.links].filter(link => link.textContent?.includes("Try the dinner demo"));
  expect(links).toHaveLength(1);
  expect(document.importNode(links[0], true)).toHaveAccessibleName("Try the dinner demo");
  expect(links[0].getAttribute("href")).toBe("/partners");
  expect(brief.body.textContent).toContain("Lou’s agreement");
  expect(brief.body.textContent).toContain("“Needs match”");
  expect(brief.body.textContent?.match(/\?/g)).toHaveLength(2);
});

it.each([
  ["Clubs", 30, "Seat the last guest"],
  ["Companies", 12, "Check a team budget"],
  ["Hotels", 12, "Hand over to the next shift"],
  ["Conferences", 30, "Reconcile the guest list"]
] as const)("opens the %s trial from the brief", (group, size, goal) => {
  const link = [...brief.links].find(a => a.textContent === group + " · " + goal)!;
  expect(link.pathname).toBe("/partners");
  window.history.replaceState(null, "", link.href);
  render(<PartnersPage />);
  expect(document.querySelector(link.hash)).toBe(screen.getByRole("region", { name: "Dining club demo" }));
  expect(screen.getByLabelText("Trial goal")).toHaveTextContent(goal);
  expect(screen.getByRole("button", { name: size + " guests" })).toHaveAttribute("aria-pressed", "true");
  expect(guestRows()).toHaveLength(size);
  const goalPanel = screen.getByLabelText("Trial goal");
  const instructions = goalPanel.textContent;
  seatLou();
  expect(goalPanel.textContent).not.toEqual(instructions);
  expect(goalPanel).toHaveTextContent(goal);
  fireEvent.click(screen.getByText("Remove Lou’s second choice"));
  expect(goalPanel.textContent).toEqual(instructions);
  fireEvent.click(screen.getByText("Reset demo"));
  expect(screen.getByLabelText("Trial goal")).toHaveTextContent(goal);
  expect(guestRows()).toHaveLength(size);
});

it.each(["", "?trial=unknown", "?trial=clubs&trial=hotels", "?trial=constructor", "?trial=clubs30"])(
  "keeps the default demo for /partners%s", query => {
    window.history.replaceState(null, "", "/partners" + query);
    render(<PartnersPage />);
    expect(screen.queryByLabelText("Trial goal")).toBeNull();
    expect(guestRows()).toHaveLength(30);
  }
);

function guestRows() {
  const href = screen.getByRole("link", { name: /Export demo CSV/ }).getAttribute("href")!;
  return decodeURIComponent(href.slice(href.indexOf(",") + 1)).split("\r\n").slice(1);
}

it("keeps the host and venue choices but restarts Lou’s vote when switching sizes", () => {
  render(<PartnersPage />);
  fireEvent.change(screen.getByLabelText("Host name"), { target: { value: "Friday Club" } });
  const large = screen.getByRole("button", { name: "30 guests" });
  fireEvent.click(large);
  const select = screen.getByLabelText("Proposed venue for French & Italian") as HTMLSelectElement;
  const alternative = select.options[1];
  fireEvent.change(select, { target: { value: alternative.value } });
  expect(guestRows().filter(row => row.includes(alternative.text))).toHaveLength(6);
  seatLou();
  fireEvent.click(screen.getByRole("button", { name: "12 guests" }));
  expect(screen.getByRole("status")).toHaveTextContent("11 matched · 2 tables · 1 unmatched");
  expect(guestRows()).toHaveLength(12);
  expect(guestRows().join("\n")).not.toContain(alternative.text);
  fireEvent.click(large);
  expect(screen.getByLabelText("Host name")).toHaveValue("Friday Club");
  expect(screen.getByLabelText("Proposed venue for French & Italian")).toHaveValue(alternative.value);
  expect(screen.getByRole("status")).toHaveTextContent("29 matched · 5 tables · 1 unmatched");
});

it("seats 30 distinct guests at five Sydney tables only after Lou opts in", () => {
  render(<PartnersPage />);
  const small = screen.getByRole("button", { name: "12 guests" });
  const large = screen.getByRole("button", { name: "30 guests" });
  expect(small).toHaveAttribute("aria-pressed", "false");
  const original = guestRows();
  expect(original).toHaveLength(30);
  expect(large).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("status")).toHaveTextContent("29 matched · 5 tables · 1 unmatched");
  expect(screen.getByRole("link", { name: /Export demo CSV/ })).toHaveAccessibleDescription(/30 rows/);
  expect(guestRows()).toHaveLength(30);
  expect(guestRows().filter(row => row.includes("Needs match"))).toEqual([expect.stringContaining(",Lou,Korean,")]);
  seatLou();
  expect(screen.getByRole("status")).toHaveTextContent("30 matched · 5 tables · 0 unmatched");
  const rows = guestRows();
  expect(rows).toHaveLength(30);
  expect(new Set(rows.map(row => row.split(",")[6])).size).toBe(30);
  expect(rows.every(row => row.endsWith("Confirm with venue"))).toBe(true);
  expect(rows.join("\n")).toContain(",Lou,Korean,Japanese,Japanese,");
  for (const cuisine of ["Thai", "Japanese", "Chinese & Cantonese", "French & Italian", "Steakhouse & Grill"]) {
    expect(screen.getByLabelText("Proposed venue for " + cuisine)).toBeVisible();
    expect(rows.filter(row => row.split(",")[9] === cuisine)).toHaveLength(6);
  }
  fireEvent.click(screen.getByRole("button", { name: "Reset demo" }));
  expect(guestRows()).toEqual(original);
  expect(screen.getByRole("link", { name: "Read the partner brief" })).toHaveAttribute("href", "/partner-brief.html");
  expect(screen.getByText("Exporting does not book tables.")).toBeVisible();
});

it("copies only the public preset and leaves a manual fallback when copying fails", async () => {
  const writeText = vi.fn().mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error("Denied"));
  vi.stubGlobal("navigator", Object.create(navigator, { clipboard: { value: { writeText } } }));
  const api = vi.fn();
  vi.stubGlobal("fetch", api);
  window.history.replaceState(null, "", "/partners?trial=clubs&token=secret#private");
  render(<PartnersPage />);
  fireEvent.change(screen.getByLabelText("Host name"), { target: { value: "Private host" } });
  const copy = () => fireEvent.click(screen.getByText("Copy demo link"));
  copy();
  expect(await screen.findByText("Demo link copied.")).toBeVisible();
  expect(writeText).toHaveBeenCalledWith("https://wheresgood.food/partners?trial=clubs#demo");
  fireEvent.click(screen.getByText("12 guests"));
  copy();
  expect(await screen.findByText(/copy it manually/)).toBeVisible();
  expect(screen.getByText("https://wheresgood.food/partners?size=12#demo")).toBeVisible();
  expect(api).not.toHaveBeenCalled();
});

it("reopens the smaller demo without a trial", () => {
  window.history.replaceState(null, "", "/partners?size=12#demo");
  render(<PartnersPage />);
  expect(guestRows()).toHaveLength(12);
  expect(screen.queryByLabelText("Trial goal")).toBeNull();
});

it("keeps the seating hint optional and consent visible across retries", () => {
  render(<PartnersPage />);
  const hint = () => screen.getByRole("button", { name: "Show seating hint", expanded: false });
  const answer = () => screen.getByText(/Only Lou chose Korean/);
  const initial = guestRows();
  const select = screen.getByLabelText("Lou’s host table");
  const consent = screen.getByLabelText(/Lou agreed/);
  const action = screen.getByRole("button", { name: "Seat Lou" });
  expect(select).toHaveValue("");
  expect(select).toHaveAccessibleDescription(/Choose a table first.*checkbox.*only if Lou agrees.*Seat Lou/);
  expect(consent).toBeDisabled();
  expect(screen.queryByText(/Only Lou chose Korean/)).toBeNull();
  expect(screen.getByRole("status")).not.toHaveTextContent("Japanese");
  fireEvent.click(action);
  expect(screen.getByRole("alert")).toHaveTextContent("Choose a host table");
  fireEvent.change(select, { target: { value: "Thai" } });
  fireEvent.click(consent);
  fireEvent.click(action);
  expect(screen.getByRole("alert")).toHaveTextContent("full");
  expect(guestRows()).toEqual(initial);
  fireEvent.change(select, { target: { value: "Japanese" } });
  expect(consent).not.toBeChecked();
  fireEvent.click(action);
  expect(screen.getByRole("alert")).toHaveTextContent("agreement");
  expect(guestRows()).toEqual(initial);
  fireEvent.click(consent);
  fireEvent.click(hint());
  expect(answer()).toHaveTextContent("5/6");
  expect(guestRows()).toEqual(initial);
  fireEvent.click(screen.getByRole("button", { name: "Hide seating hint", expanded: true }));
  expect(screen.queryByText(/Only Lou chose Korean/)).toBeNull();
  fireEvent.click(hint());
  fireEvent.click(action);
  expect(screen.getByRole("status")).toHaveTextContent(/Seating complete.*No venues are confirmed.*host note.*CSV/);
  expect(screen.queryByRole("button", { name: /seating hint/ })).toBeNull();
  fireEvent.click(screen.getByText("Remove Lou’s second choice"));
  expect(screen.queryByText(/Only Lou chose Korean/)).toBeNull();
  for (const name of ["12 guests", "Reset demo"]) {
    expect(screen.getByLabelText("Lou’s host table")).toHaveValue("");
    expect(screen.getByLabelText(/Lou agreed/)).not.toBeChecked();
    fireEvent.click(hint());
    fireEvent.click(screen.getByRole("button", { name }));
    expect(screen.queryByText(/Only Lou chose Korean/)).toBeNull();
  }
  expect(guestRows()).toEqual(initial);
});

it("puts Lou’s decision first and updates progress and handoff on undo and resize", () => {
  render(<PartnersPage />);
  expect(screen.getByRole("navigation", { name: "Partner navigation" })).toBeVisible();
  expect(screen.getByRole("link", { name: /Club · Seat 30/ })).toHaveAttribute("href", "/partners?trial=clubs#demo");
  expect(screen.getByRole("link", { name: /Office · Budget for 12/ })).toHaveAttribute("href", "/partners?trial=companies#demo");
  const action = screen.getByRole("button", { name: "Seat Lou" });
  const scenarios = screen.getByRole("navigation", { name: "Partner trials" });
  expect(action.compareDocumentPosition(scenarios) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  const progress = screen.getByRole("progressbar", { name: "Guests matched" });
  const handoff = screen.getByLabelText("Host handoff");
  expect(progress).toHaveAttribute("value", "29");
  expect(progress).toHaveAttribute("max", "30");
  expect(handoff).toHaveTextContent("follow-up list");
  seatLou();
  expect(progress).toHaveAttribute("value", "30");
  expect(handoff).toHaveTextContent("Japanese host note");
  expect(screen.getByRole("status")).toHaveTextContent("No venues are confirmed");
  fireEvent.click(screen.getByText("Remove Lou’s second choice"));
  expect(handoff).toHaveTextContent("follow-up list");
  fireEvent.click(screen.getByText("12 guests"));
  expect(progress).toHaveAttribute("value", "11");
  expect(progress).toHaveAttribute("max", "12");
  for (const name of [/Review host notes/, /Check the CSV/]) {
    const target = screen.getByRole("link", { name }).getAttribute("href")!;
    expect(document.querySelector(target)).toBeVisible();
  }
});

it("keeps the free scope and brand consistent without a contact form", () => {
  render(<PartnersPage />);
  expect(brief.querySelector("header img")?.getAttribute("src")).toBe("/logo.svg");
  const scope = screen.getByRole("region", { name: /What a partner pilot/ });
  for (const page of [brief.body, scope]) {
    expect(page.textContent).toContain("Discovery, demo seating plans and exports are free");
    expect(page.textContent).toMatch(/one-month pilot/i);
    expect(page.querySelector('form, a[href^="mailto:"], a[href^="tel:"]')).toBeNull();
  }
});

it.each(["", "pricing"])("routes budget holders to the guide with pilots %s", pilots => {
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", pilots);
  try {
    render(<PartnersPage />);
    const link = brief.querySelector('a[href="/partners#partner-scope"]');
    expect(link).toBeTruthy();
    expect(screen.getByRole("link", { name: /For budget holders/ })).toHaveAttribute("href", "#partner-scope");
    expect(document.getElementById("partner-scope")).toHaveTextContent("What a partner pilot");
    const consent = screen.queryByRole("checkbox", { name: /optional pricing exercise/ });
    if (pilots) expect(consent).not.toBeChecked();
    else expect(consent).toBeNull();
    expect(screen.queryByText(/A\$15 per event/)).toBeNull();
  } finally {
    vi.unstubAllEnvs();
  }
});
