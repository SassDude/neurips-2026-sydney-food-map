import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GroupDinnerPlanner } from "../GroupDinnerPlanner";
import type { Venue } from "@/lib/types";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
});

const draft = { city: "sydney", event: "Team dinner", date: "2027-01-04", size: 4 };
const dinner = {
  ...draft, id: "first", closed: false, cuisines: ["Japanese"],
  votes: ["River", "Willow"].map(alias => ({ alias, first: "Japanese" }))
};
const places = [{ id: "One", name: "One", rank: 1, city: "sydney", cuisine: "Japanese",
  booking_url: "https://example.org/book" } as Venue];

function planner() {
  const view = render(<GroupDinnerPlanner city="sydney" venues={places} onOpenVenue={vi.fn()} />);
  fireEvent.click(screen.getByText("Plan a group dinner"));
  return view;
}
function change(label: string | RegExp, value: string) {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
}
async function click(label: string) {
  await act(async () => { fireEvent.click(screen.getByText(label)); });
}
function fillDraft() {
  change("Partner or event name", draft.event);
  change("Dinner date", draft.date);
  change(/Maximum group size/, "4");
}

it("saves the live proposal, restores another host's pick and handles conflict and revocation", async () => {
  const selection = { cuisine: "Japanese", seats: [0, 1], venueId: "Two" };
  const live = { ...dinner, role: "cohost", hasCohost: true, venueSelections: [], planRevision: 2 };
  const api = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: dinner.id, token: "private" }))
    .mockResolvedValueOnce(Response.json(live))
    .mockResolvedValueOnce(Response.json({ ...live, venueSelections: [selection], planRevision: 3 }))
    .mockResolvedValueOnce(Response.json({ error: "Plan changed" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json({ ...live, venueSelections: [{ ...selection, venueId: "One" }], planRevision: 4 }))
    .mockResolvedValueOnce(Response.json({}, { status: 403 }));
  vi.stubGlobal("fetch", api);
  const other = { ...places[0], id: "Two", name: "Two", rank: 2 };
  render(<GroupDinnerPlanner city="sydney" venues={[...places, other]} onOpenVenue={vi.fn()} />);
  fireEvent.click(screen.getByText("Plan a group dinner"));
  fillDraft();
  await click("Live organiser");
  await click("Create live event");
  const label = /Proposed venue for table 1/;
  await act(async () => change(label, "Two"));
  expect(JSON.parse(api.mock.calls[2][1].body)).toEqual({ selection, planRevision: 2 });
  expect(screen.getByLabelText(label)).toHaveValue("Two");
  await act(async () => change(label, "One"));
  expect(screen.getByRole("alert")).toHaveTextContent("Plan changed");
  expect(screen.getByLabelText(label)).toHaveValue("Two");
  await click("Refresh votes");
  expect(screen.getByLabelText(label)).toHaveValue("One");
  await act(async () => change(label, "Two"));
  expect(screen.queryByLabelText(label)).toBeNull();
  expect(screen.queryByText(/River/)).toBeNull();
});

it("keeps manual votes private and uses live votes for bookings and export", async () => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout"] });
  const api = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: "first", token: "private" }))
    .mockResolvedValueOnce(Response.json({ ...dinner, votes: [] }))
    .mockResolvedValueOnce(Response.json(dinner))
    .mockResolvedValueOnce(Response.json({ ...dinner, closed: true }))
    .mockResolvedValueOnce(Response.json(dinner))
    .mockResolvedValueOnce(Response.json({ error: "Server unavailable" }, { status: 503 }));
  vi.stubGlobal("fetch", api);
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  planner();
  fillDraft();
  change("Nickname", "ManualGuest");
  change("First choice", "Japanese");
  await click("Add vote");
  await click("Live organiser");
  await click("Create live event");
  expect(api).toHaveBeenCalledWith("/api/dinners", expect.objectContaining({
    method: "POST", body: JSON.stringify(draft)
  }));
  expect(api).toHaveBeenCalledWith("/api/dinners/first", expect.objectContaining({
    method: "GET", headers: { Authorization: "Bearer private" }
  }));
  expect(screen.getByText(/Voting open · 0 votes/)).toBeVisible();
  await click("Copy guest link");
  expect(writeText).toHaveBeenCalledWith(window.location.origin + "/vote/first");
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.getByText("Table 1 · Japanese · 2/4")).toBeVisible();
  expect(screen.getByText(/Check booking options/)).toHaveAttribute("href", "https://example.org/book");
  expect(screen.queryByText(/ManualGuest/)).toBeNull();
  const createObjectURL = vi.fn((_blob: Blob) => "blob:export");
  vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  await click("Export organiser CSV");
  const reader = new FileReader();
  const csv = new Promise(resolve => { reader.onload = () => resolve(reader.result); });
  reader.readAsText(createObjectURL.mock.calls[0][0]);
  await act(async () => { await vi.advanceTimersByTimeAsync(1000); });
  expect(await csv).toContain("Willow");
  expect(await csv).not.toMatch(/ManualGuest|private/);
  await click("Close voting");
  expect(screen.getByText(/Voting closed/)).toBeVisible();
  await click("Reopen voting");
  for (const closed of [true, false]) {
    expect(api).toHaveBeenCalledWith("/api/dinners/first", expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ closed }),
      headers: expect.objectContaining({ Authorization: "Bearer private" })
    }));
  }
  await click("Refresh votes");
  expect(screen.getByRole("alert")).toHaveTextContent("Server unavailable");
  await click("Manual planner");
  expect(screen.getByText(/Needs a match/)).toHaveTextContent("ManualGuest");
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(api).toHaveBeenCalledTimes(6);
});

it("restores access by event, isolates votes on switch and forgets credentials locally", async () => {
  const api = vi.fn()
    .mockResolvedValueOnce(Response.json({ id: "first", token: "private" }))
    .mockResolvedValueOnce(Response.json(dinner))
    .mockResolvedValueOnce(Response.json({ id: "next", token: "another" }))
    .mockImplementation(async () => Response.json({ ...dinner, id: "next", votes: [] }));
  vi.stubGlobal("fetch", api);
  const view = planner();
  await click("Live organiser");
  fillDraft();
  await click("Create live event");
  change(/Live event/, "");
  await click("Create live event");
  expect(screen.queryByText(/Table 1/)).toBeNull();
  view.unmount();
  planner();
  await click("Live organiser");
  expect(api).toHaveBeenLastCalledWith("/api/dinners/next", expect.objectContaining({
    headers: { Authorization: "Bearer another" }
  }));
  api.mockResolvedValueOnce(Response.json(dinner));
  await act(async () => { change(/Live event/, "first"); });
  expect(screen.getByText(/Table 1/)).toBeVisible();
  await click("Forget event");
  await click("Confirm forget");
  expect(screen.queryByText(/Table 1/)).toBeNull();
  expect(JSON.stringify(localStorage)).not.toContain("private");
  expect(JSON.stringify(localStorage)).toContain("another");
});

it("keeps the draft after a failed create and offers manual copying without clipboard access", async () => {
  const api = vi.fn()
    .mockResolvedValueOnce(Response.json({ error: "Choose a future date" }, { status: 400 }))
    .mockResolvedValueOnce(Response.json({ id: "first", token: "private" }))
    .mockResolvedValueOnce(Response.json(dinner));
  vi.stubGlobal("fetch", api);
  vi.stubGlobal("navigator", { clipboard: undefined });
  planner();
  await click("Live organiser");
  expect(screen.getByText("Create live event")).toBeDisabled();
  fillDraft();
  await click("Create live event");
  expect(screen.getByRole("alert")).toHaveTextContent("Choose a future date");
  expect(screen.getByLabelText("Partner or event name")).toHaveValue(draft.event);
  await click("Create live event");
  await click("Copy guest link");
  expect(screen.getByText(/copy it manually/)).toBeVisible();
  expect(screen.getByLabelText("Guest link")).toHaveValue(window.location.origin + "/vote/first");
});

const id = "a".repeat(32);
const token = "b".repeat(64);
const cohostToken = "c".repeat(64);
const owner = { ...dinner, id, role: "owner", hasCohost: false };

it("uses the latest credentials when creating and forgetting in a stale tab", async () => {
  const key = "wg:dinner-organiser:sydney";
  const other = { id: "other", token: "remote", label: "Other dinner" };
  localStorage.setItem(key, JSON.stringify([{ ...other, id: "removed" }]));
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ ...owner, id: "removed" }))
    .mockResolvedValueOnce(Response.json({ id, token }))
    .mockResolvedValueOnce(Response.json(owner))
    .mockResolvedValueOnce(Response.json({ ...owner, id: other.id })));
  planner();
  await click("Live organiser");
  change(/Live event/, "");
  fillDraft();
  localStorage.setItem(key, JSON.stringify([other]));
  await click("Create live event");
  const entries = JSON.parse(localStorage.getItem(key)!);
  expect(entries).toEqual([expect.objectContaining({ id, token }), other]);
  await click("Forget event");
  const updated = { ...other, token: "updated" };
  localStorage.setItem(key, JSON.stringify([entries[0], updated]));
  await click("Confirm forget");
  expect(JSON.parse(localStorage.getItem(key)!)).toEqual([updated]);
});

it("protects an owner code saved in another tab from co-host import", async () => {
  const key = "wg:dinner-organiser:sydney";
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ...owner, role: "cohost" })));
  planner();
  await click("Live organiser");
  change("Private host code", id + ":" + cohostToken);
  const stored = JSON.stringify([{ id, token, label: "Owner" }]);
  localStorage.setItem(key, stored);
  await click("Import host code");
  expect(localStorage.getItem(key)).toBe(stored);
  expect(screen.getByText(/Access already saved/)).toBeVisible();
});
const revokedOwner = { ...owner, cohostGeneration: "4".repeat(64) };
const activeOwner = { ...owner, hasCohost: true, cohostGeneration: "1".repeat(64) };

it("keeps the issued code across plan changes but drops it on remote rotation and revocation", async () => {
  vi.useFakeTimers();
  const rotated = { ...activeOwner, cohostGeneration: "2".repeat(64) };
  const api = vi.fn()
    .mockResolvedValueOnce(Response.json(owner))
    .mockResolvedValueOnce(Response.json({ ...activeOwner, cohostToken }))
    .mockResolvedValueOnce(Response.json({ ...activeOwner, planRevision: 3 }))
    .mockResolvedValueOnce(Response.json(rotated))
    .mockResolvedValueOnce(Response.json({ ...activeOwner, cohostGeneration: "3".repeat(64), cohostToken: "d".repeat(64) }))
    .mockResolvedValueOnce(Response.json(revokedOwner));
  vi.stubGlobal("fetch", api);
  vi.stubGlobal("navigator", { clipboard: { writeText: vi.fn() } });
  localStorage.setItem("wg:dinner-organiser:sydney", JSON.stringify([{ id, token, label: draft.event }]));
  planner();
  await click("Live organiser");
  await click("Issue co-host code");
  expect(screen.getByText(/Ask your co-host.*Import host code/)).toBeVisible();
  await click("Refresh votes");
  await click("Copy co-host code");
  expect(screen.getByText("Co-host code copied.")).toBeVisible();
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.queryByText("Copy co-host code")).toBeNull();
  expect(screen.queryByText("Co-host code copied.")).toBeNull();
  expect(screen.getByText(/Discard the old code/)).toBeVisible();
  await click("Replace co-host code");
  expect(screen.getByText("Copy co-host code")).toBeVisible();
  await click("Refresh votes");
  expect(screen.queryByText("Copy co-host code")).toBeNull();
  expect(screen.getByText("Co-host access revoked.")).toBeVisible();
});

it("rejects a replacement response that repeats the old generation", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json(activeOwner))
    .mockResolvedValueOnce(Response.json({ ...activeOwner, cohostToken })));
  localStorage.setItem("wg:dinner-organiser:sydney", JSON.stringify([{ id, token, label: draft.event }]));
  planner();
  await click("Live organiser");
  await click("Replace co-host code");
  expect(screen.getByText(/Co-host change unconfirmed/)).toBeVisible();
  expect(screen.queryByText("Copy co-host code")).toBeNull();
  expect(screen.getByText("Revoke co-host access")).toBeDisabled();
});

it("blocks stale owner actions until a fresh read and never retries a conflict", async () => {
  const api = vi.fn()
    .mockResolvedValueOnce(Response.json(owner))
    .mockResolvedValueOnce(Response.json({ ...activeOwner, cohostToken }))
    .mockRejectedValueOnce(new Error("Offline"))
    .mockResolvedValueOnce(Response.json(activeOwner))
    .mockResolvedValueOnce(Response.json({ error: "Access changed" }, { status: 409 }))
    .mockResolvedValueOnce(Response.json(revokedOwner))
    .mockResolvedValueOnce(Response.json({ ...activeOwner, cohostToken }));
  vi.stubGlobal("fetch", api);
  localStorage.setItem("wg:dinner-organiser:sydney", JSON.stringify([{ id, token, label: draft.event }]));
  planner();
  await click("Live organiser");
  await click("Issue co-host code");
  await act(async () => { window.dispatchEvent(new Event("focus")); });
  expect(screen.getByText("Replace co-host code")).toBeDisabled();
  expect(screen.queryByText("Copy co-host code")).toBeNull();
  await click("Refresh votes");
  expect(screen.getByText("Copy co-host code")).toBeVisible();
  vi.stubGlobal("navigator", { clipboard: undefined });
  await click("Copy private host code");
  expect(screen.getByLabelText("Private code for manual copy")).toHaveValue(id + ":" + token);
  await click("Hide private code");
  expect(screen.queryByLabelText("Private code for manual copy")).toBeNull();
  await click("Replace co-host code");
  expect(JSON.parse(api.mock.calls[4][1].body)).toEqual({ cohost: "issue", cohostGeneration: activeOwner.cohostGeneration });
  expect(screen.getByText("Revoke co-host access")).toBeDisabled();
  await click("Refresh votes");
  expect(api.mock.calls[5][1].method).toBe("GET");
  await click("Issue co-host code");
  expect(JSON.parse(api.mock.calls[6][1].body)).toEqual({ cohost: "issue", cohostGeneration: revokedOwner.cohostGeneration });
  expect(screen.getByText("Copy co-host code")).toBeVisible();
});

it("verifies private access before saving and keeps issued codes separate from invites", async () => {
  const api = vi.fn()
    .mockResolvedValueOnce(Response.json({ ...dinner, id }))
    .mockResolvedValueOnce(Response.json({ ...owner, city: "melbourne" }))
    .mockResolvedValueOnce(Response.json(owner))
    .mockResolvedValueOnce(Response.json(owner))
    .mockResolvedValueOnce(Response.json({ ...activeOwner, cohostToken }))
    .mockResolvedValueOnce(Response.json(revokedOwner));
  vi.stubGlobal("fetch", api);
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  planner();
  await click("Live organiser");
  change("Private host code", id + ":" + token + "x");
  await click("Import host code");
  expect(api).not.toHaveBeenCalled();
  change("Private host code", id + ":" + token);
  await click("Import host code");
  await click("Import host code");
  expect(localStorage.getItem("wg:dinner-organiser:sydney")).toBeNull();
  await click("Import host code");
  expect(api).toHaveBeenNthCalledWith(1, "/api/dinners/" + id, expect.objectContaining({
    method: "GET", headers: { Authorization: "Bearer " + token }
  }));
  await click("Copy private host code");
  expect(writeText).toHaveBeenLastCalledWith(id + ":" + token);
  await click("Issue co-host code");
  expect(writeText).toHaveBeenCalledTimes(1);
  await click("Copy co-host code");
  expect(writeText).toHaveBeenLastCalledWith(id + ":" + cohostToken);
  expect(JSON.stringify(localStorage)).not.toContain(cohostToken);
  await click("Copy invitation");
  expect(writeText.mock.calls[2][0]).toContain("/vote/" + id);
  for (const secret of [token, cohostToken]) {
    expect(writeText.mock.calls[2][0]).not.toContain(secret);
    expect(document.body.innerHTML).not.toContain(secret);
  }
  await click("Revoke co-host access");
  expect(screen.queryByText("Copy co-host code")).toBeNull();
  for (const cohost of ["issue", "revoke"]) {
    expect(api).toHaveBeenCalledWith("/api/dinners/" + id, expect.objectContaining({
      method: "PATCH", body: JSON.stringify({ cohost, cohostGeneration: cohost === "issue" ? null : activeOwner.cohostGeneration }),
      headers: expect.objectContaining({ Authorization: "Bearer " + token })
    }));
  }
});

it("lets co-hosts manage voting and clears private results on access denial", async () => {
  vi.stubEnv("NEXT_PUBLIC_DINING_ANALYTICS", "1");
  const data = { ...owner, role: "cohost", hasCohost: true };
  const api = vi.fn()
    .mockResolvedValueOnce(Response.json(data))
    .mockResolvedValueOnce(Response.json(data))
    .mockResolvedValueOnce(Response.json({ ...data, closed: true }))
    .mockResolvedValueOnce(Response.json(data))
    .mockResolvedValueOnce(Response.json(data))
    .mockResolvedValueOnce(Response.json({}, { status: 403 }));
  vi.stubGlobal("fetch", api);
  planner();
  await click("Live organiser");
  change("Private host code", id + ":" + cohostToken);
  await click("Import host code");
  expect(screen.queryByText(/Issue co-host|Replace co-host|Revoke co-host/)).toBeNull();
  await click("Close voting");
  await click("Reopen voting");
  expect(screen.getByText(/Voting open/)).toBeVisible();
  const referral = screen.getByText(/Check booking options/);
  referral.addEventListener("click", event => event.preventDefault());
  fireEvent.click(referral);
  expect(api).toHaveBeenCalledWith("/api/dinners/" + id, expect.objectContaining({
    method: "PATCH", body: JSON.stringify({ seats: [0, 1] }),
    headers: expect.objectContaining({ Authorization: "Bearer " + cohostToken })
  }));
  await click("Refresh votes");
  expect(screen.queryByText(/Table 1/)).toBeNull();
  expect(screen.queryByText("Copy private host code")).toBeNull();
});
