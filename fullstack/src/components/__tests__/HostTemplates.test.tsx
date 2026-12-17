import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GroupDinnerPlanner } from "../GroupDinnerPlanner";

const key = "wg:host-templates:v1:sydney";
const template = { host: "Dinner Club", theme: "forest" };

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  localStorage.clear();
});

function openPlanner(pilots = "organisers", city: "sydney" | "melbourne" = "sydney") {
  vi.stubEnv("NEXT_PUBLIC_WG_PILOTS", pilots);
  const view = render(<GroupDinnerPlanner city={city} venues={[]} onOpenVenue={vi.fn()} />);
  fireEvent.click(screen.getByText("Plan a group dinner"));
  fireEvent.click(screen.getByText("Live organiser"));
  return view;
}

it("only offers templates in the organiser pilot and current city", () => {
  localStorage.setItem(key, JSON.stringify([template]));
  const other = openPlanner("venues");
  expect(screen.queryByText("Host templates")).toBeNull();
  other.unmount();
  openPlanner("organisers", "melbourne");
  expect(screen.getByText("Host templates")).toBeVisible();
  expect(screen.queryByText("Apply")).toBeNull();
});

it("discards unrelated stored fields when saving another template", () => {
  localStorage.setItem(key, JSON.stringify([{ ...template, votes: ["River"], token: "secret" }]));
  openPlanner();
  fireEvent.change(screen.getByLabelText(/Host name/), { target: { value: "Lunch Club" } });
  fireEvent.click(screen.getByText("Save template"));
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([{ host: "Lunch Club", theme: "berry" }, template]);
});

it("saves only branding from a live event and applies it explicitly to a new draft", async () => {
  const access = JSON.stringify([{ id: "old", label: "Last dinner", token: "secret" }]);
  localStorage.setItem("wg:dinner-organiser:sydney", access);
  const api = vi.fn().mockImplementation(async () => Response.json({
    ...template, id: "old", city: "sydney", event: "Last dinner", date: "2026-11-10", size: 4,
    votes: [{ alias: "River", first: "Thai" }], closed: true, cuisines: ["Thai"]
  }));
  vi.stubGlobal("fetch", api);
  openPlanner();
  fireEvent.click(await screen.findByText("Save template"));
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([template]);
  fireEvent.change(screen.getByLabelText(/Live event/), { target: { value: "" } });
  const host = screen.getByLabelText(/Host name/);
  expect(host).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Partner or event name"), { target: { value: "Next dinner" } });
  fireEvent.click(screen.getByText("Apply"));
  expect(host).toHaveValue(template.host);
  expect(screen.getByLabelText("Forest")).toBeChecked();
  const preview = within(screen.getByRole("region", { name: "Invitation preview" }));
  expect(preview.getByText("Hosted by Dinner Club")).toBeVisible();
  expect(preview.getByText("Next dinner")).toBeVisible();
  expect(screen.getByLabelText("Dinner date")).toHaveValue("");
  fireEvent.click(screen.getByText("Delete"));
  expect(localStorage.getItem(key)).toBeNull();
  expect(localStorage.getItem("wg:dinner-organiser:sydney")).toBe(access);
  expect(host).toHaveValue(template.host);
  expect(api).toHaveBeenCalledTimes(1);
});

it("keeps the draft editable when saving fails and allows a retry", () => {
  openPlanner();
  expect(screen.getByText("Save template")).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Host name/), { target: { value: " Dinner Club " } });
  fireEvent.click(screen.getByLabelText("Forest"));
  vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => { throw new Error(); });
  fireEvent.click(screen.getByText("Save template"));
  expect(screen.getByRole("alert")).toHaveTextContent("Could not save");
  expect(localStorage.getItem(key)).toBeNull();
  fireEvent.click(screen.getByText("Save template"));
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([template]);
});
