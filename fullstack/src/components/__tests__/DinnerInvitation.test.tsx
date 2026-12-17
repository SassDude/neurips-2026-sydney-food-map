import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GuestBallot } from "@/app/vote/[id]/GuestBallot";
import { GroupDinnerPlanner } from "../GroupDinnerPlanner";

const details = { city: "melbourne", event: "Winter dinner", date: "2027-07-06",
  host: "Sam", theme: "forest", size: 6 };
const ballot = { ...details, id: "winter", closed: false, cuisines: ["Thai"] };
const link = window.location.origin + "/vote/winter";

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
  sessionStorage.clear();
});

function start() {
  const api = vi.fn().mockResolvedValueOnce(Response.json({ id: "winter", token: "owner-secret" }))
    .mockImplementation(async () => Response.json({ ...ballot, votes: [{ alias: "Guest42", first: "Thai" }] }));
  vi.stubGlobal("fetch", api);
  render(<GroupDinnerPlanner city="melbourne" venues={[]} onOpenVenue={vi.fn()} />);
  fireEvent.click(screen.getByText("Plan a group dinner"));
  fireEvent.click(screen.getByText("Live organiser"));
  for (const [label, value] of [["Partner or event name", details.event], ["Dinner date", details.date],
    ["Host name (optional)", " Sam "]]) {
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  }
  return api;
}

it("previews and shares only public invitation details", async () => {
  const share = vi.fn();
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { share, clipboard: { writeText } });
  const api = start();
  expect(screen.getByLabelText("Berry")).toBeChecked();
  expect(screen.getByLabelText("Host name (optional)")).toHaveAttribute("maxlength", "60");
  fireEvent.click(screen.getByLabelText("Forest"));
  const preview = screen.getByRole("region", { name: "Invitation preview" });
  expect(preview).toHaveTextContent("Hosted by Sam");
  expect(preview.querySelector("header")).toHaveAttribute("data-theme", "forest");
  fireEvent.click(screen.getByText("Create live event"));
  fireEvent.click(await screen.findByText("Copy invitation"));
  expect(JSON.parse(api.mock.calls[0][1].body)).toEqual(details);
  expect(await screen.findByText("Invitation copied.")).toBeVisible();
  const text = writeText.mock.calls[0][0];
  for (const part of [details.event, "Hosted by Sam", "6 July 2027", "7 pm", "Melbourne", link]) {
    expect(text).toContain(part);
  }
  expect(text).not.toMatch(/owner-secret|Guest42/);
  fireEvent.click(screen.getByText("Share invitation"));
  expect(share).toHaveBeenCalledWith({ title: details.event, text });
});

it("offers email and selectable text without native sharing or clipboard", async () => {
  vi.stubGlobal("navigator", {});
  start();
  fireEvent.click(screen.getByLabelText("Forest"));
  fireEvent.click(screen.getByText("Create live event"));
  fireEvent.click(await screen.findByText("Copy invitation"));
  const field = await screen.findByLabelText<HTMLTextAreaElement>("Invitation text");
  expect(field.value).toContain(link);
  expect(screen.getByText("Email invitation").getAttribute("href")).toContain(encodeURIComponent(field.value));
});

it("matches the guest invitation to the host and accepts a vote", async () => {
  const api = vi.fn().mockResolvedValueOnce(Response.json(ballot)).mockResolvedValueOnce(Response.json({ accepted: true }));
  vi.stubGlobal("fetch", api);
  render(<GuestBallot id="winter" />);
  const heading = await screen.findByRole("heading", { name: details.event });
  expect(heading.closest("header")).toHaveAttribute("data-theme", "forest");
  expect(screen.getByText("Hosted by Sam")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Nickname"), { target: { value: "Fern" } });
  expect(screen.getByLabelText("First choice")).toHaveValue("Thai");
  expect(screen.queryByLabelText(/Second choice/)).toBeNull();
  fireEvent.click(screen.getByText("Submit vote"));
  await waitFor(() => expect(screen.getByText(/Vote received for Thai/)).toHaveTextContent("No seat is reserved yet"));
  expect(JSON.parse(api.mock.calls[1][1].body)).toEqual({ alias: "Fern", first: "Thai" });
});

it("leaves multiple cuisines unselected and clears a backup promoted to first choice", async () => {
  const api = vi.fn().mockResolvedValueOnce(Response.json({ ...ballot, cuisines: ["Thai", "French"] }))
    .mockResolvedValueOnce(Response.json({ accepted: true }));
  vi.stubGlobal("fetch", api);
  render(<GuestBallot id="winter" />);
  const first = await screen.findByLabelText("First choice");
  expect(first).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Nickname"), { target: { value: "Fern" } });
  fireEvent.change(first, { target: { value: "Thai" } });
  fireEvent.change(screen.getByLabelText(/Second choice/), { target: { value: "French" } });
  fireEvent.change(first, { target: { value: "French" } });
  fireEvent.click(screen.getByText("Submit vote"));
  expect(await screen.findByText(/Vote received for French/)).toBeVisible();
  expect(JSON.parse(api.mock.calls[1][1].body)).toEqual({ alias: "Fern", first: "French" });
});

it("reuses a receipt after a lost reply and checks it on reload without resending guest details", async () => {
  const api = vi.fn().mockResolvedValueOnce(Response.json(ballot))
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValueOnce(Response.json({ accepted: true }))
    .mockResolvedValueOnce(Response.json({ ...ballot, voteReceived: true }))
    .mockResolvedValueOnce(Response.json({ accepted: true }));
  vi.stubGlobal("fetch", api);
  const view = render(<GuestBallot id="winter" />);
  fireEvent.change(await screen.findByLabelText("Nickname"), { target: { value: "Fern" } });
  fireEvent.click(screen.getByText("Submit vote"));
  expect(await screen.findByRole("alert")).toHaveTextContent("without voting twice");
  const key = api.mock.calls[1][1].headers["X-Vote-Receipt"];
  expect(key).toMatch(/^[a-f0-9]{64}$/);
  expect(Object.values(sessionStorage)).toEqual([key]);
  fireEvent.click(screen.getByText("Submit vote"));
  await screen.findByText(/Vote received for Thai/);
  expect(api.mock.calls[2]).toEqual(api.mock.calls[1]);
  view.unmount();
  render(<GuestBallot id="winter" />);
  await screen.findByText(/vote from this tab was received/);
  expect(api.mock.calls[3][1].headers["X-Vote-Receipt"]).toBe(key);
  expect(api.mock.calls[3][1].body).toBeUndefined();
  fireEvent.click(screen.getByText("Vote for another guest"));
  expect(screen.getByLabelText("Nickname")).toHaveValue("");
  fireEvent.change(screen.getByLabelText("Nickname"), { target: { value: "Lee" } });
  fireEvent.click(screen.getByText("Submit vote"));
  await screen.findByText(/Vote received for Thai/);
  expect(api.mock.calls[4][1].headers["X-Vote-Receipt"]).not.toBe(key);
});

it("explains reply visibility, exports, booking links and expiry before guests enter a vote", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(Response.json({ ...ballot, cuisines: ["Thai", "French"] })));
  render(<GuestBallot id="winter" />);
  const notice = await screen.findByRole("region", { name: "Before you vote" });
  expect(notice).toBeVisible();
  expect(notice.compareDocumentPosition(screen.getByLabelText("Nickname")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(notice).toHaveTextContent("Only a nickname and first choice are required");
  expect(notice).toHaveTextContent("second choice, budget and food preference are optional");
  expect(notice).toHaveTextContent("Anyone with the guest link can see event details");
  expect(notice).toHaveTextContent("Other guests cannot see your reply on the public invitation");
  expect(notice).toHaveTextContent("organiser (owner) or active co-host access can see your full reply");
  expect(notice).toHaveTextContent("CSV export includes your nickname and cuisine choices");
  expect(notice).toHaveTextContent("excludes your budget and food preference");
  expect(notice).toHaveTextContent("Booking links omit your reply");
  expect(notice).toHaveTextContent("With reporting enabled, we may record your seat when a host opens the booking link");
  expect(notice).toHaveTextContent("does not confirm a reservation");
  expect(notice).toHaveTextContent("Ballot access expires 30 days after dinner");
  expect(notice).toHaveTextContent("clear stored replies when the next dinner is created after expiry");
  expect(notice).toHaveTextContent("Downloaded copies can last longer");
});

it("shares optional preferences only in the vote and blocks invalid AUD amounts", async () => {
  const api = vi.fn().mockResolvedValueOnce(Response.json(ballot)).mockResolvedValueOnce(Response.json({ accepted: true }));
  vi.stubGlobal("fetch", api);
  render(<GuestBallot id="winter" />);
  fireEvent.change(await screen.findByLabelText("Nickname"), { target: { value: "Fern" } });
  fireEvent.change(screen.getByLabelText("First choice"), { target: { value: "Thai" } });
  const budget = screen.getByLabelText(/Maximum per person/);
  const food = screen.getByLabelText(/Food preference/);
  expect(Array.from(food.querySelectorAll("option"), option => option.value))
    .toEqual(["", "vegetarian", "vegan", "gluten-free"]);
  fireEvent.change(food, { target: { value: "gluten-free" } });
  for (const value of ["0", "10000", "-1", "2.5", "1e2"]) {
    fireEvent.change(budget, { target: { value } });
    fireEvent.click(screen.getByText("Submit vote"));
    expect(api).toHaveBeenCalledTimes(1);
  }
  fireEvent.change(budget, { target: { value: "85" } });
  fireEvent.click(screen.getByText("Submit vote"));
  expect(await screen.findByText(/Vote received/)).toBeVisible();
  expect(api).toHaveBeenCalledTimes(2);
  expect(api.mock.calls[1][0]).toBe("/api/dinners/winter");
  expect(JSON.parse(api.mock.calls[1][1].body)).toEqual({
    alias: "Fern", first: "Thai", maxPerPerson: 85, dietary: "gluten-free"
  });
});
