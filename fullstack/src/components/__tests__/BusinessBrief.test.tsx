import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useState } from "react";
import { businessBrief, validateLocalBrief } from "../../lib/business-brief";
import type { BusinessPreferences } from "../../lib/business-dining";
import type { Venue } from "../../lib/types";
import { BusinessDinnerTools } from "../BusinessDinnerTools";
import { CommandFilterBar, DEFAULT_FILTERS } from "../CommandFilterBar";

const flower = {
  city: "melbourne", id: "flower-drum", name: "Flower Drum",
  urls: { directions_from_here: "https://maps.google.com/?q=Flower+Drum" },
} as Venue;
const hubert = {
  city: "sydney", id: "restaurant-hubert", name: "Restaurant Hubert", watch_out: "Loud at dinner",
} as Venue;
const supernormal = { city: "melbourne", id: "supernormal-melbourne", name: "Supernormal" } as Venue;
const tipo = { city: "melbourne", id: "tipo-00", name: "Tipo 00" } as Venue;
const liberty = { city: "melbourne", id: "bar-liberty", name: "Bar Liberty" } as Venue;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-13T00:00:00Z"));
});
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("opens only this city's saved controls without revealing names early or replacing a draft", async () => {
  const key = "wg-dinner-brief-v1-melbourne:Private Client";
  const snapshot = JSON.stringify({ city: "melbourne", type: "Team", partySize: 6, date: "", time: "",
    choices: [{ id: flower.id, status: "Unconfirmed" }] });
  localStorage.setItem(key, snapshot);
  const bar = { filters: { ...DEFAULT_FILTERS, search: "Flower" }, onChange: vi.fn(), onRequestGps: vi.fn(),
    cuisines: [], topCreators: [], gpsActive: false, totalMatching: 1, totalVenues: 1 };
  const { rerender } = render(<CommandFilterBar {...bar} cityName="Melbourne" />);
  const shortcut = { name: /Saved dinner briefs on this device in Melbourne/ };
  await screen.findByRole("button", shortcut);
  expect(screen.queryByText("Private Client")).toBeNull();
  rerender(<CommandFilterBar {...bar} cityName="Sydney" />);
  expect(screen.queryByRole("button", { name: /Saved dinner briefs/ })).toBeNull();
  rerender(<CommandFilterBar {...bar} cityName="Melbourne" />);
  fireEvent.click(await screen.findByRole("button", shortcut));
  expect(bar.onChange).toHaveBeenCalledWith(expect.objectContaining({ occasion: "business", search: "Flower" }));
  const change = vi.fn();
  rerender(<CommandFilterBar {...bar} cityName="Melbourne" filters={bar.onChange.mock.calls[0][0]}
    businessControls={<BusinessDinnerTools city="melbourne" venues={[flower]} value={{ partySize: 4 }} onChange={change} />} />);
  const summary = screen.getByText("Save or resume a brief on this device");
  expect(summary).toHaveFocus();
  expect(summary).toBeVisible();
  const saved = await screen.findByRole("combobox", { name: /Saved briefs/ });
  expect(saved).toHaveValue("");
  expect(change).not.toHaveBeenCalled();
  expect(localStorage.getItem(key)).toBe(snapshot);
  fireEvent.change(saved, { target: { value: "Private Client" } });
  fireEvent.click(screen.getByText("Clear saved brief"));
  await waitFor(() => expect(screen.queryByRole("button", shortcut)).toBeNull());
});

it("cancels a pending shortcut when leaving business dinner before the planner loads", async () => {
  localStorage.setItem("wg-dinner-brief-v1-sydney", "{}");
  const bar = { filters: DEFAULT_FILTERS, onChange: vi.fn(), onRequestGps: vi.fn(),
    cuisines: [], topCreators: [], gpsActive: false, totalMatching: 1, totalVenues: 1 };
  const { rerender } = render(<CommandFilterBar {...bar} />);
  fireEvent.click(await screen.findByRole("button", { name: /Saved dinner briefs/ }));
  const business = bar.onChange.mock.calls[0][0];
  rerender(<CommandFilterBar {...bar} filters={business} />);
  rerender(<CommandFilterBar {...bar} />);
  rerender(<CommandFilterBar {...bar} filters={business}
    businessControls={<BusinessDinnerTools city="sydney" venues={[hubert]} value={{}} onChange={vi.fn()} />} />);
  expect(screen.getByText("Save or resume a brief on this device").closest("details")).not.toHaveAttribute("open");
});

it("saves only an explicit city snapshot and resumes eligible choices in order after applying guests", () => {
  const office = { city: "melbourne", label: "Private HQ", lat: -37.81234, lng: 144.96789 } as const;
  function Planner({ initial }: { initial?: number }) {
    const [value, change] = useState<BusinessPreferences>({ partySize: initial, office });
    return <BusinessDinnerTools city="melbourne" value={value} onChange={change}
      venues={initial ? [flower, tipo, liberty] : value.partySize === 6 ? [flower, liberty, supernormal] : []} />;
  }
  const key = "wg-dinner-brief-v1-melbourne";
  const read = vi.spyOn(Storage.prototype, "getItem");
  const { unmount } = render(<Planner initial={6} />);
  const change = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change(/Brief type/, "Team");
  change(/Dinner date/, "2026-12-20");
  change(/Dinner time/, "18:45");
  change(/Enquiry status for Flower Drum/, "Reply received");
  fireEvent.click(screen.getByLabelText("Move Bar Liberty up"));
  fireEvent.click(screen.getByLabelText("Move Bar Liberty up"));
  expect(read).not.toHaveBeenCalledWith(key);
  expect(localStorage.length).toBe(0);
  fireEvent.click(screen.getByText("Save brief"));
  change(/Dinner time/, "19:00");
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual({
    city: "melbourne", type: "Team", partySize: 6, date: "2026-12-20", time: "18:45",
    choices: [{ id: liberty.id, status: "Unconfirmed" }, { id: flower.id, status: "Reply received" },
      { id: tipo.id, status: "Unconfirmed" }],
  });
  unmount();
  render(<Planner />);
  expect(screen.getByLabelText(/Dinner date/)).toHaveValue("");
  fireEvent.click(screen.getByText("Resume brief"));
  expect((screen.getByLabelText("Dinner shortlist") as HTMLTextAreaElement).value).toMatch(
    /Team dinner shortlist.*6 guests[\s\S]*2026-12-20 18:45[\s\S]*Availability unconfirmed[\s\S]*1\. Bar Liberty[\s\S]*2\. Flower Drum/);
  expect(screen.queryByLabelText("Remove Supernormal")).toBeNull();
  expect(screen.getByLabelText(/Enquiry status for Flower Drum/)).toHaveValue("Reply received");
  change(/Dinner time/, "19:00");
  expect(screen.getByLabelText(/Enquiry status for Flower Drum/)).toHaveValue("Unconfirmed");
  localStorage.setItem("wg-dinner-brief-v1-sydney", "other");
  fireEvent.click(screen.getByText("Clear saved brief"));
  expect(localStorage.getItem(key)).toBeNull();
  expect(localStorage.getItem("wg-dinner-brief-v1-sydney")).toBe("other");
});

function suggestionPlanner() {
  vi.stubGlobal("requestAnimationFrame", vi.fn());
  function Planner() {
    const [value, change] = useState<BusinessPreferences>({});
    return <BusinessDinnerTools city="melbourne" value={value} onChange={change} venues={[flower]} />;
  }
  render(<Planner />);
  const click = (text: string) => fireEvent.click(screen.getByText(text));
  const change = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  click("Describe your dinner");
  function suggest(guests: number) {
    change(/Try /, "Dinner for " + guests + " at 7pm");
    click("Suggest up to three venues");
    click("Create brief from suggestions");
  }
  suggest(6);
  expect(screen.getByText(/Set menu estimates for 6 guests/)).toBeTruthy();
  return { click, change, suggest };
}

it("returns focus to the office input when an office action disappears", () => {
  function Planner() {
    const [value, change] = useState<BusinessPreferences>({});
    return <BusinessDinnerTools city="melbourne" value={value} onChange={change} />;
  }
  render(<Planner />);
  fireEvent.click(screen.getByText(/Office & budget/));
  const input = screen.getByLabelText("Office or landmark");
  fireEvent.change(input, { target: { value: "-37.81234, 144.96789" } });
  fireEvent.click(screen.getByText("Look up"));
  for (const action of [/^Use Melbourne/, "Save on device", "Clear office", "Use saved office", "Forget saved office"]) {
    const button = screen.getByText(action);
    button.focus();
    fireEvent.click(button);
    expect(button).not.toBeInTheDocument();
    expect(input).toHaveFocus();
  }
  expect(localStorage.length).toBe(0);
  expect(screen.getByText("Clear office")).toBeVisible();
});

it("shows unsaved shortlist changes without exposing the name or silently replacing another tab’s edits", () => {
  const tools = (venues: Venue[]) => <BusinessDinnerTools city="melbourne" value={{ partySize: 6 }} venues={venues} onChange={vi.fn()} />;
  const { rerender } = render(tools([flower]));
  const click = (text: string) => fireEvent.click(screen.getByText(text));
  const key = "wg-dinner-brief-v1-melbourne:Friday";
  fireEvent.click(screen.getByText(/Office & budget/));
  expect(screen.getByText(/Draft only/)).toBeVisible();
  click("Save or resume a brief on this device");
  fireEvent.change(screen.getByLabelText("Brief name"), { target: { value: "Friday" } });
  click("Save brief");
  expect(screen.getByText(/Brief saved on this device/)).toBeVisible();
  click("Save or resume a brief on this device");
  rerender(tools([tipo]));
  expect(screen.getByText(/Unsaved changes/)).toBeVisible();
  expect(screen.queryByText(/Brief saved on this device/)).toBeNull();
  expect(screen.getByText(/Update “Friday”/)).not.toBeVisible();
  click("Save or resume a brief on this device");
  click("Update brief");
  expect(screen.getByText("Cancel")).toHaveFocus();
  const other = JSON.stringify({ ...JSON.parse(localStorage.getItem(key)!), time: "21:00" });
  localStorage.setItem(key, other);
  click("Confirm overwrite");
  expect(localStorage.getItem(key)).toBe(other);
  click("Confirm overwrite");
  expect(screen.getByText("Update brief")).toHaveFocus();
  expect(JSON.parse(localStorage.getItem(key)!).choices[0].id).toBe(tipo.id);
  click("Clear saved brief");
  expect(screen.getByText(/Unsaved changes/)).toBeVisible();
});

it("puts enquiry actions before office setup and keeps privacy guidance by the controls", () => {
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6 }} venues={[flower]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  const status = screen.getByLabelText("Enquiry status for Flower Drum");
  expect(status).toBeVisible();
  expect(status.compareDocumentPosition(screen.getByLabelText("Office or landmark")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText(/Nothing is sent or booked/)).toBeVisible();
  expect(screen.getByText(/Address searches go to Photon/)).toBeVisible();
  fireEvent.click(screen.getByText("Save or resume a brief on this device"));
  expect(screen.getByText(/Leave out client and office details.*30 past updates/)).toBeVisible();
});

it("protects unsaved edits on resume and returns focus after cancelling or confirming", () => {
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6 }} venues={[flower]} onChange={vi.fn()} />);
  const click = (text: string) => fireEvent.click(screen.getByText(text));
  fireEvent.click(screen.getByText(/Office & budget/));
  click("Save or resume a brief on this device");
  click("Save brief");
  const time = screen.getByLabelText(/Dinner time/);
  const status = screen.getByLabelText(/Enquiry status for Flower/);
  fireEvent.change(time, { target: { value: "20:00" } });
  click("Resume brief");
  expect(screen.getByText("Cancel")).toHaveFocus();
  click("Cancel");
  expect(screen.getByText("Resume brief")).toHaveFocus();
  expect(time).toHaveValue("20:00");
  fireEvent.change(status, { target: { value: "Enquiry sent" } });
  click("Resume brief");
  expect(status).toHaveValue("Enquiry sent");
  click("Confirm resume");
  expect(screen.getByText("Resume brief")).toHaveFocus();
  expect(status).toHaveValue("Unconfirmed");
  expect(time).toHaveValue("");
  click("Resume brief");
  expect(screen.queryByText("Confirm resume")).toBeNull();
});

it("asks before replacing a changed dinner time even without enquiry history", () => {
  const { click, change, suggest } = suggestionPlanner();
  change(/Dinner time/, "20:00");
  suggest(8);
  expect(screen.getByText(/discards unsaved enquiry updates/)).toBeTruthy();
  click("Cancel");
  expect(screen.getByLabelText(/Dinner time/)).toHaveValue("20:00");
});

it("keeps unsaved enquiries on cancel and discards them only after explicit replacement", () => {
  const { click, change, suggest } = suggestionPlanner();
  const status = /Enquiry status for Flower Drum/;
  change(status, "Enquiry sent");
  click("Save brief");
  const saved = localStorage.getItem("wg-dinner-brief-v1-melbourne");
  change(status, "Reply received");
  suggest(8);
  expect(screen.getByText(/discards unsaved enquiry updates/)).toBeTruthy();
  expect(screen.getByText("Cancel")).toHaveFocus();
  click("Cancel");
  expect(screen.getByLabelText(/Try /)).toHaveFocus();
  expect(screen.getByText("Existing brief kept.")).toBeTruthy();
  expect(screen.getByLabelText(status)).toHaveValue("Reply received");
  expect(screen.getByText(/Set menu estimates for 6 guests/)).toBeTruthy();
  expect(screen.queryByText("Replace brief")).toBeNull();
  suggest(10);
  change(/Try /, "Dinner for 8");
  expect(screen.queryByText("Replace brief")).toBeNull();
  suggest(8);
  click("Replace brief");
  expect(screen.getByText(/Set menu estimates for 8 guests/)).toBeTruthy();
  expect(screen.getByLabelText(status)).toHaveValue("Unconfirmed");
  expect(localStorage.getItem("wg-dinner-brief-v1-melbourne")).toBe(saved);
});

it("protects history in another brief type and skips confirmation once saved", () => {
  const { click, change, suggest } = suggestionPlanner();
  change(/Enquiry status for Flower Drum/, "Declined");
  change(/Dinner time/, "20:00");
  change(/Brief type/, "Team");
  suggest(8);
  click("Cancel");
  change(/Brief type/, "Client");
  expect(screen.getByText(/Flower Drum.*Declined.*19:00/)).toBeTruthy();
  click("Save brief");
  suggest(8);
  expect(screen.getByText(/Set menu estimates for 8 guests/)).toBeTruthy();
  expect(screen.queryByText("Replace brief")).toBeNull();
});

it("rejects expired, invalid, cross-city and unsafe saved data", () => {
  const choice = { id: flower.id, status: "Enquiry sent" };
  const valid = { city: "melbourne", type: "Client", partySize: 6, date: "", time: "", choices: [choice] };
  expect(validateLocalBrief("melbourne", valid)).toEqual(valid);
  for (const patch of [{ city: "sydney" }, { date: "2026-12-13", time: "10:00" }, { date: "2027-02-29" },
    { time: "25:00" }, { partySize: 13 }, { office: "HQ" }, { choices: [choice, choice] },
    { choices: [{ ...choice, status: "Confirmed" }] }]) {
    expect(validateLocalBrief("melbourne", { ...valid, ...patch })).toBeUndefined();
  }
});

it("keeps the open plan usable when a saved brief is corrupt or storage fails", () => {
  localStorage.setItem("wg-dinner-brief-v1-melbourne", "{");
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6 }} venues={[flower]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText("Resume brief"));
  expect(screen.getByText(/invalid or has expired/)).toBeTruthy();
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error(); });
  fireEvent.click(screen.getByText("Update brief"));
  fireEvent.click(screen.getByText("Confirm overwrite"));
  expect(screen.getByText(/Couldn’t save this brief/)).toBeTruthy();
  expect(screen.getByText("1. Flower Drum")).toBeTruthy();
});

it("isolates named plans and history and requires confirmation before overwriting", () => {
  const tools = <BusinessDinnerTools city="melbourne" value={{ partySize: 6 }} venues={[flower]} onChange={vi.fn()} />;
  const { unmount } = render(tools);
  const click = (text: string) => fireEvent.click(screen.getByText(text));
  const change = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const key = "wg-dinner-brief-v1-melbourne:Early";
  localStorage.setItem("wg-dinner-brief-v1-sydney:Other", "untouched");
  change(/Brief name/, "Early");
  change(/Dinner time/, "18:00");
  click("Save brief");
  const original = localStorage.getItem(key);
  change(/Brief name/, "Late");
  change(/Enquiry status for Flower/, "Declined");
  change(/Dinner time/, "20:00");
  click("Save brief");
  expect(localStorage.getItem("wg-dinner-brief-v1-melbourne:Late")).not.toContain("Flower Drum");
  unmount();
  render(tools);
  click("Resume brief");
  expect(screen.queryByText("Other")).toBeNull();
  change(/Saved briefs/, "Late");
  click("Resume brief");
  expect(screen.getByText(/Flower Drum.*Declined.*18:00/)).toBeTruthy();
  expect(screen.getByLabelText(/Enquiry status for Flower/)).toHaveValue("Unconfirmed");
  expect((screen.getByLabelText("Dinner shortlist") as HTMLTextAreaElement).value).not.toContain("Declined");
  change(/Saved briefs/, "Early");
  click("Resume brief");
  expect(screen.queryByText(/Reconfirm with/)).toBeNull();
  expect(screen.getByLabelText(/Dinner time/)).toHaveValue("18:00");
  change(/Dinner time/, "19:00");
  change(/Brief name/, " early ");
  click("Update brief");
  click("Cancel");
  expect(localStorage.getItem(key)).toBe(original);
  click("Update brief");
  click("Confirm overwrite");
  expect(JSON.parse(localStorage.getItem(key)!).time).toBe("19:00");
  click("Clear saved brief");
  expect(localStorage.getItem(key)).toBeNull();
  expect(localStorage.length).toBe(2);
});

it("copies the current brief with dated sources and no office details", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const office = { city: "melbourne", label: "Private HQ", lat: -37.81234, lng: 144.96789 } as const;
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6, office }}
    venues={[hubert, flower, flower]} onChange={vi.fn()} />);
  fireEvent.change(screen.getByLabelText("Brief type"), { target: { value: "Team" } });
  fireEvent.click(screen.getByText("Copy shortlist"));
  await screen.findByText("Shortlist copied.");
  const text = writeText.mock.calls[0][0];
  expect(text).toContain("Team dinner shortlist");
  expect(text).toContain("$175 per person · $1050 estimated for 6");
  expect(text).toContain("Minimum 10 guests · Below minimum");
  expect(text).toContain("Noise level unverified");
  expect(text).toContain("Menu checked 2026-12-12 — https://flowerdrum.melbourne/dinner-banquets/");
  expect(text).toContain(flower.urls.directions_from_here);
  expect(text).not.toMatch(/Private HQ|37\.81234|144\.96789|Hubert|2\. Flower/);
});

it("resumes a displaced decline alongside manual edits without exposing it to guests", () => {
  const tools = <BusinessDinnerTools city="melbourne" value={{ partySize: 6 }}
    venues={[flower, tipo, liberty, supernormal]} onChange={vi.fn()} />;
  const { unmount } = render(tools);
  fireEvent.change(screen.getByLabelText("Enquiry status for Flower Drum"), { target: { value: "Declined" } });
  const preview = screen.getByLabelText("Dinner shortlist") as HTMLTextAreaElement;
  expect(preview.value).toContain("Supernormal");
  expect(preview.value).not.toContain("Flower Drum");
  fireEvent.change(screen.getByLabelText("Enquiry status for Tipo 00"), { target: { value: "Reply received" } });
  fireEvent.click(screen.getByLabelText("Move Supernormal up"));
  fireEvent.click(screen.getByText("Save brief"));
  const saved = JSON.parse(localStorage.getItem("wg-dinner-brief-v1-melbourne")!);
  expect(saved.displaced).toEqual([{ id: flower.id, status: "Declined" }]);
  expect(saved.choices).toHaveLength(3);
  expect(validateLocalBrief("melbourne", { ...saved, displaced: [saved.choices[0]] })).toBeUndefined();
  unmount();
  render(tools);
  fireEvent.click(screen.getByText("Resume brief"));
  expect(screen.getByText("Brief saved on this device.")).toBeTruthy();
  expect(screen.getByText("2. Supernormal")).toBeTruthy();
  expect(screen.getByLabelText("Enquiry status for Tipo 00")).toHaveValue("Reply received");
  fireEvent.click(screen.getByText("Use first 3 matches"));
  expect(screen.queryByLabelText("Remove Flower Drum")).toBeNull();
  fireEvent.click(screen.getByLabelText("Remove Supernormal"));
  fireEvent.change(screen.getByLabelText("Add venue to shortlist"), { target: { value: flower.id } });
  expect(screen.getByLabelText("Enquiry status for Flower Drum")).toHaveValue("Declined");
  fireEvent.click(screen.getByText("Preview and copy for guests"));
  expect((screen.getByLabelText("Guest shortlist") as HTMLTextAreaElement).value)
    .not.toMatch(/Flower Drum|Declined|Reply received/);
});

it("compares the first three, swaps in a fourth match and copies the chosen order", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6 }}
    venues={[flower, tipo, liberty, supernormal]} onChange={vi.fn()} />);
  const preview = () => (screen.getByLabelText("Dinner shortlist") as HTMLTextAreaElement).value;
  expect(preview()).toMatch(/1\. Flower Drum[\s\S]*2\. Tipo 00[\s\S]*3\. Bar Liberty/);
  expect(preview()).not.toContain("Supernormal");
  fireEvent.click(screen.getByLabelText("Remove Tipo 00"));
  fireEvent.change(screen.getByLabelText("Add venue to shortlist"), { target: { value: supernormal.id } });
  expect(screen.getByLabelText("Enquiry status for Supernormal")).toHaveFocus();
  expect(screen.getByText("Added Supernormal to position 3 of 3.")).toHaveAttribute("role", "status");
  fireEvent.click(screen.getByLabelText("Move Supernormal up"));
  expect(screen.getByText("$90 pp · $540 total")).toBeTruthy();
  expect(preview()).toMatch(/1\. Flower Drum[\s\S]*2\. Supernormal[\s\S]*3\. Bar Liberty/);
  expect(preview()).not.toContain("Tipo 00");
  fireEvent.click(screen.getByText("Copy shortlist"));
  await screen.findByText("Shortlist copied.");
  expect(writeText).toHaveBeenCalledWith(preview());
});

it("keeps focus on an enabled arrow for the moved venue and announces its position", () => {
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6 }}
    venues={[flower, tipo, liberty]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  const down = screen.getByLabelText("Move Flower Drum down");
  const up = screen.getByLabelText("Move Flower Drum up");
  down.focus();
  for (const [button, target, position] of [[down, down, 2], [down, up, 3], [up, up, 2], [up, down, 1]] as const) {
    fireEvent.click(button);
    expect(target).toHaveFocus();
    expect(target).toBeEnabled();
    expect(screen.getByText(`Moved Flower Drum to position ${position} of 3.`)).toHaveAttribute("role", "status");
  }
});

it("keeps prior plans for reconfirmation outside the copied client brief", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const tools = (partySize: number) => <BusinessDinnerTools city="melbourne" value={{ partySize }}
    venues={[flower]} onChange={vi.fn()} />;
  const { rerender } = render(tools(6));
  fireEvent.click(screen.getByText(/Office & budget/));
  const change = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const status = /Enquiry status for Flower Drum/;
  change(/Dinner date/, "2026-12-20");
  change(/Dinner time/, "18:45");
  change(status, "Reply received");
  change(/Dinner time/, "19:30");
  expect(screen.getByLabelText(status)).toHaveValue("Unconfirmed");
  change(status, "Declined");
  rerender(tools(10));
  expect(screen.getByLabelText(status)).toHaveValue("Unconfirmed");
  expect(screen.getByText(/Reconfirm with the venue/)).toBeTruthy();
  expect(screen.getByText(/Flower Drum.*Reply received.*6 guests.*2026-12-20.*18:45/)).toBeTruthy();
  expect(screen.getByText(/Flower Drum.*Declined.*6 guests.*19:30/)).toBeTruthy();
  fireEvent.click(screen.getByText("Copy shortlist"));
  await screen.findByText("Shortlist copied.");
  expect(writeText.mock.calls[0][0]).toMatch(/Client dinner shortlist.*10 guests[\s\S]*Enquiry status.*Unconfirmed/);
  expect(writeText.mock.calls[0][0]).not.toMatch(/Reply received|Declined|18:45|Reconfirm/);
});

it("rechecks custom choices without filling gaps until automatic selection is restored", () => {
  const tools = (venues: Venue[], partySize = 6, maxPerPerson?: number) =>
    <BusinessDinnerTools city="melbourne" value={{ partySize, maxPerPerson }} venues={venues} onChange={vi.fn()} />;
  const { rerender } = render(tools([flower, supernormal, tipo]));
  fireEvent.click(screen.getByLabelText("Remove Tipo 00"));
  fireEvent.change(screen.getByLabelText("Brief type"), { target: { value: "Confidential" } });
  expect(screen.queryByLabelText("Remove Flower Drum")).toBeNull();
  rerender(tools([supernormal, flower, tipo], 10));
  expect(screen.getByText("1. Flower Drum")).toBeTruthy();
  expect(screen.getByText("$90 pp · $900 total")).toBeTruthy();
  rerender(tools([supernormal, flower, tipo], 10, 100));
  expect(screen.getByText("1. Supernormal")).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Brief type"), { target: { value: "Client" } });
  rerender(tools([tipo]));
  expect(screen.queryByText("Copy shortlist")).toBeNull();
  fireEvent.click(screen.getByText("Use first 3 matches"));
  expect(screen.getByText("1. Tipo 00")).toBeTruthy();
});

it("respects guest limits, budget, room cautions and stale sources", () => {
  expect(businessBrief("melbourne", [flower], { partySize: 6 }, "Confidential")).toBe("");
  expect(businessBrief("melbourne", [flower], { partySize: 10 }, "Confidential")).toContain("exclusive use");
  expect(businessBrief("sydney", [hubert], { partySize: 6, maxPerPerson: 134 }, "Client")).toBe("");
  expect(businessBrief("sydney", [hubert], { partySize: 6, avoidNoise: true }, "Team")).toBe("");
  expect(businessBrief("sydney", [hubert], { partySize: 6 }, "Client")).toContain("Loud at dinner");
  vi.setSystemTime(new Date("2027-06-01T00:00:00Z"));
  expect(businessBrief("sydney", [hubert], { partySize: 6 }, "Client")).toBe("");
});

it("selects the preview for manual copying when clipboard access fails", async () => {
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn().mockRejectedValue(new Error()) } });
  render(<BusinessDinnerTools city="sydney" value={{ partySize: 6 }} venues={[hubert]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText("Copy shortlist"));
  const preview = screen.getByLabelText("Dinner shortlist") as HTMLTextAreaElement;
  await waitFor(() => expect(preview.selectionEnd - preview.selectionStart).toBe(preview.value.length));
});

it("keeps manual enquiries with their venue only for the current plan", () => {
  const tools = (partySize: number) => <BusinessDinnerTools city="melbourne" value={{ partySize }}
    venues={[flower, supernormal]} onChange={vi.fn()} />;
  const { rerender } = render(tools(6));
  fireEvent.click(screen.getByText(/Office & budget/));
  const change = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const status = /Enquiry status for Flower Drum/;
  const preview = () => (screen.getByLabelText("Dinner shortlist") as HTMLTextAreaElement).value;
  expect(screen.getByLabelText(status)).toHaveValue("Unconfirmed");
  expect(preview()).not.toContain("Proposed for");
  change(status, "Enquiry sent");
  change(/Dinner date/, "2026-12-20");
  expect(preview()).not.toContain("Enquiry sent");
  change(status, "Enquiry sent");
  change(/Dinner time/, "18:45");
  expect(preview()).toContain("2026-12-20 18:45 (Melbourne local time)");
  expect(preview()).not.toContain("Enquiry sent");
  change(status, "Reply received");
  fireEvent.click(screen.getByLabelText("Move Flower Drum down"));
  expect(preview()).toMatch(/1\. Supernormal\nEnquiry status — Unconfirmed[\s\S]*2\. Flower Drum\nEnquiry status — Reply received/);
  fireEvent.click(screen.getByLabelText("Remove Flower Drum"));
  change(/Add venue to shortlist/, flower.id);
  expect(screen.getByLabelText(status)).toHaveValue("Unconfirmed");
  change(status, "Enquiry sent");
  rerender(tools(10));
  rerender(tools(6));
  expect(preview()).not.toContain("Enquiry sent");
  change(status, "Enquiry sent");
  change(/Dinner time/, "");
  change(/Dinner time/, "18:45");
  expect(screen.getByLabelText(status)).toHaveValue("Unconfirmed");
  change(status, "Enquiry sent");
  change(/Brief type/, "Team");
  expect(screen.getByLabelText(status)).toHaveValue("Unconfirmed");
  change(/Brief type/, "Client");
  expect(screen.getByLabelText(status)).toHaveValue("Enquiry sent");
  expect(localStorage.length).toBe(0);
});

it("withdraws both previews and booking links at local midnight without dropping choices", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-13T12:59:59Z"));
  const venue = { ...flower, booking_url: "https://example.org/book" };
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6 }} venues={[venue]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  const date = screen.getByLabelText(/Dinner date/);
  fireEvent.change(date, { target: { value: "2026-12-13" } });
  fireEvent.click(screen.getByText("Preview and copy for guests"));
  expect(screen.getByLabelText("Guest shortlist")).toBeVisible();
  expect(screen.getByRole("link", { name: /Table booking/ })).toBeVisible();
  act(() => vi.advanceTimersByTime(1000));
  expect(screen.getByText(/in the past in Melbourne/)).toBeVisible();
  expect(screen.queryByLabelText("Guest shortlist")).toBeNull();
  expect(screen.queryByLabelText("Dinner shortlist")).toBeNull();
  expect(screen.queryByRole("link", { name: /Table booking/ })).toBeNull();
  expect(screen.getByLabelText("Remove Flower Drum")).toBeVisible();
  fireEvent.change(date, { target: { value: "2026-12-14" } });
  expect(screen.getByText("Copy shortlist")).toBeVisible();
});

it.each(["Copy shortlist", "Copy guest shortlist"])("rechecks the local minute before %s when timers lag", button => {
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6 }} venues={[flower]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  fireEvent.change(screen.getByLabelText(/Dinner date/), { target: { value: "2026-12-13" } });
  fireEvent.change(screen.getByLabelText(/Dinner time/), { target: { value: "11:00" } });
  fireEvent.click(screen.getByText("Preview and copy for guests"));
  vi.setSystemTime(new Date("2026-12-13T00:01:00Z"));
  fireEvent.click(screen.getByText(button));
  expect(writeText).not.toHaveBeenCalled();
  expect(screen.getByText(/in the past in Melbourne/)).toBeVisible();
  expect(businessBrief("melbourne", [flower], { partySize: 6 }, "Team", { date: "2026-12-12" })).toBe("");
});

it("separates booking and directions links and avoids invented provider dates", () => {
  const booking = "https://example.org/book";
  const venue = { ...flower, booking_url: booking, booking_embed_type: "sevenrooms" as const, booking_embed_id: "flower" };
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6 }} venues={[venue]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  expect(screen.getByRole("link", { name: /Table booking/ })).toHaveAttribute("href", booking);
  const brief = (plan = {}) => businessBrief("melbourne", [venue], { partySize: 6 }, "Client", plan);
  expect(brief()).toContain("Table booking — " + booking);
  expect(brief()).toContain(flower.urls.directions_from_here);
  expect(brief({ time: "18:45" })).not.toContain("sevenrooms");
  expect(brief({ date: "2026-12-20", time: "18:45" })).toContain("date=12-20-2026&start_time=18%3A45&party_size=6");
  expect(businessBrief("melbourne", [venue], { partySize: 10 }, "Confidential")).toContain("Private room enquiry — https://flowerdrum");
  expect(businessBrief("melbourne", [{ ...flower, booking_url: "javascript:bad" }], { partySize: 6 }, "Team")).not.toContain("javascript:");
});

it("shows room evidence and local walk estimates while keeping guest copy separate", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const office = { city: "melbourne", label: "Secret Hotel", lat: -37.81234, lng: 144.96789 } as const;
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 10, office }}
    venues={[flower, { ...supernormal, lat: office.lat + 0.004, lng: office.lng }]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  const change = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change(/Brief type/, "Confidential");
  expect(screen.getByText(/445 m straight line · ~6 min walk/)).toBeVisible();
  expect(screen.getByText("Distance unavailable")).toBeVisible();
  expect(screen.getByRole("link", { name: /Room details checked.*Flower Drum/ })).toHaveAttribute("href", "https://flowerdrum.melbourne/private-dining/");
  change(/Enquiry status for Flower Drum/, "Declined");
  change(/Enquiry status for Supernormal/, "Reply received");
  fireEvent.click(screen.getByText("Preview and copy for guests"));
  const guest = (screen.getByLabelText("Guest shortlist") as HTMLTextAreaElement).value;
  expect(guest).toMatch(/Dinner options.*10 guests[\s\S]*1\. Supernormal[\s\S]*Room details checked/);
  expect(guest).toMatch(/1 option · Estimated group cost AUD \$\d+/);
  expect(guest).not.toMatch(/Confidential|exclusive use|sound privacy|Flower Drum|Declined|Reply received|enquiry|Secret Hotel|37\.81234|144\.96789|straight line/i);
  fireEvent.click(screen.getByText("Copy guest shortlist"));
  await screen.findByText("Guest shortlist copied.");
  expect(writeText).toHaveBeenCalledWith(guest);
  expect((screen.getByLabelText("Dinner shortlist") as HTMLTextAreaElement).value).toContain("Reply received");
  change(/Enquiry status for Supernormal/, "Declined");
  expect(screen.queryByText("Copy guest shortlist")).toBeNull();
  expect(screen.getByText(/All shortlisted venues declined/, { selector: "p" })).toBeVisible();
});

it("puts the guest estimate and preview before venue controls and withdraws declined totals and links", () => {
  const venue = { ...flower, booking_url: "https://example.org/book" };
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6 }} venues={[venue, supernormal]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  expect(screen.getByText("2 options · Estimated group cost AUD $540–$1050")).toBeVisible();
  const status = screen.getByLabelText("Enquiry status for Flower Drum");
  const preview = screen.getByText("Preview and copy for guests");
  expect(preview.compareDocumentPosition(status) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  fireEvent.change(status, { target: { value: "Declined" } });
  expect(screen.getByText("1 option · Estimated group cost AUD $540")).toBeVisible();
  expect(screen.queryByText(/\$1050 total/)).toBeNull();
  expect(screen.queryByRole("link", { name: /Table booking.*Flower Drum/ })).toBeNull();
  const brief = (screen.getByLabelText("Dinner shortlist") as HTMLTextAreaElement).value;
  expect(brief.split("\n").slice(0, 4).join("\n")).toContain("Availability unconfirmed.");
  expect(brief).toContain("Enquiry status — Declined");
  expect(brief).not.toMatch(/1050|example\.org/);
});

it("keeps hours warnings for organisers and recalculates guest options when the time changes", () => {
  const early = { ...flower, hours_schedule: { 0: [[17, 19]] } } as Venue;
  render(<BusinessDinnerTools city="melbourne" value={{ partySize: 6 }} venues={[early, supernormal]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  const change = (label: RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  change(/Dinner date/, "2026-12-20");
  change(/Dinner time/, "19:00");
  fireEvent.click(screen.getByText("Preview and copy for guests"));
  const preview = (label: string) => (screen.getByLabelText(label) as HTMLTextAreaElement).value;
  const organiser = preview("Dinner shortlist");
  expect(organiser).toContain("Flower Drum · 19:00 is outside listed hours");
  expect(organiser).toContain("1 option · Estimated group cost AUD $540");
  expect(organiser).not.toContain("$1050");
  expect(preview("Guest shortlist")).toContain("1. Supernormal");
  expect(preview("Guest shortlist")).not.toMatch(/Flower Drum|1050|outside listed hours/);
  change(/Enquiry status for Supernormal/, "Declined");
  expect(screen.queryByLabelText("Guest shortlist")).toBeNull();
  expect(screen.queryByText("Copy guest shortlist")).toBeNull();
  expect(screen.getByText(/No options to share/, { selector: "p" })).toBeVisible();
  expect(preview("Dinner shortlist")).not.toMatch(/Estimated group cost|All shortlisted venues declined/);
  change(/Dinner time/, "18:30");
  expect(preview("Guest shortlist")).toContain("2 options · Estimated group cost AUD $540–$1050");
});

it("shows recorded seating warnings even where private hire is listed", () => {
  render(<BusinessDinnerTools city="sydney" value={{ partySize: 6 }} venues={[hubert]} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  expect(screen.getByText(/Beatrix Dining Room.*Confirm room minimum/, { selector: "p" })).toBeVisible();
  expect(screen.getByText("Seating caution — Loud at dinner")).toBeVisible();
});
