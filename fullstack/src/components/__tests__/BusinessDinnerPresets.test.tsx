import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { BusinessDinnerTools } from "../BusinessDinnerTools";

const office = { city: "sydney", label: "Private HQ", lat: -33.87, lng: 151.2 } as const;
const prefs = { partySize: 6, maxPerPerson: 150, avoidNoise: true };
const key = "wg-business-presets-v1-sydney";
const click = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
function save(name = "Team") {
  fireEvent.change(screen.getByLabelText("Preset name"), { target: { value: name } });
  click("Save preset");
}
afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it("only saves on request, replaces filters on apply and deletes persistently", () => {
  const change = vi.fn();
  const view = render(<BusinessDinnerTools city="sydney" value={{ ...prefs, office, walk10: true }} onChange={change} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  expect(localStorage.getItem(key)).toBeNull();
  save();
  expect(localStorage.length).toBe(1);
  expect(localStorage.getItem(key)).not.toMatch(/Private HQ|33\.87|151\.2/);
  save("team");
  expect(screen.getByText(/different preset name/)).toBeVisible();
  view.unmount();
  const next = render(<BusinessDinnerTools city="sydney" value={{ office, walk10: true }} onChange={change} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  expect(change).not.toHaveBeenCalled();
  click("Apply preset Team");
  expect(change).toHaveBeenCalledWith({ ...prefs, office: undefined, walk10: undefined });
  next.rerender(<BusinessDinnerTools city="melbourne" value={{}} onChange={change} />);
  expect(screen.queryByText("Team")).toBeNull();
  next.rerender(<BusinessDinnerTools city="sydney" value={{}} onChange={change} />);
  click("Delete preset Team");
  expect(localStorage.getItem(key)).toBeNull();
  expect(screen.getByLabelText("Preset name")).toHaveFocus();
});

it("links only an opted-in saved office and respects forgetting it", () => {
  const change = vi.fn();
  render(<BusinessDinnerTools city="sydney" value={{ office, walk10: true }} onChange={change} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  click("Save on device");
  const include = screen.getByLabelText(/Use this city/);
  expect(include).not.toBeChecked();
  fireEvent.click(include);
  save();
  expect(localStorage.getItem(key)).not.toContain("Private HQ");
  click("Apply preset Team");
  expect(change).toHaveBeenCalledWith(expect.objectContaining({ office, walk10: true }));
  click("Forget saved office");
  click("Apply preset Team");
  expect(change).toHaveBeenCalledTimes(1);
  expect(screen.getByText(/before applying this preset/)).toBeVisible();
});

it("rejects invalid and foreign records while keeping valid presets", () => {
  const valid = { ...prefs, city: "sydney", name: "Valid", useSavedOffice: false, walk10: false };
  localStorage.setItem(key, JSON.stringify([null, ...[{ city: "melbourne" }, { partySize: 13 },
    { maxPerPerson: -5 }, { avoidNoise: "false" }, { walk10: true }, { office }]
    .map((item, index) => ({ ...valid, ...item, name: "Bad" + index })), valid]));
  render(<BusinessDinnerTools city="sydney" value={{ maxPerPerson: 10000 }} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  expect(screen.queryByText(/Bad/)).toBeNull();
  expect(screen.getByText("Valid")).toBeVisible();
  save();
  expect(screen.getByText(/at most two decimal places/)).toBeVisible();
});

it("retains a strict under-$150 ceiling from the dinner request", () => {
  render(<BusinessDinnerTools city="sydney" value={{ ...prefs, maxPerPerson: 149.99 }} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  save();
  expect(JSON.parse(localStorage.getItem(key)!)[0].maxPerPerson).toBe(149.99);
});

it("blocks writes after unreadable storage until reload succeeds", () => {
  localStorage.setItem(key, "{");
  render(<BusinessDinnerTools city="sydney" value={prefs} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  save();
  expect(localStorage.getItem(key)).toBe("{");
  expect(screen.getByRole("button", { name: "Save preset" })).toBeDisabled();
  localStorage.setItem(key, "[]");
  click("Reload presets");
  save();
  expect(screen.getByText("Team")).toBeVisible();
});

it("reports unavailable storage without claiming a preset was saved", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error(); });
  render(<BusinessDinnerTools city="sydney" value={prefs} onChange={vi.fn()} />);
  fireEvent.click(screen.getByText(/Office & budget/));
  save();
  expect(screen.getByText(/change presets on this device/)).toBeVisible();
  expect(screen.queryByText("Team")).toBeNull();
});
