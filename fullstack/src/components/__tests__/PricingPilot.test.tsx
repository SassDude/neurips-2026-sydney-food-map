import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { PricingPilot } from "../PricingPilot";

afterEach(() => { vi.unstubAllGlobals(); });

it("exports only the reviewed nonbinding terms and clears the next step on edits", async () => {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal("navigator", Object.create(navigator, { clipboard: { value: { writeText } } }));
  const api = vi.fn();
  vi.stubGlobal("fetch", api);
  render(<PricingPilot />);
  expect(screen.getByText(/No contact details required/)).toHaveTextContent("Nothing is submitted, booked or charged");
  expect(screen.getByText(/Compare sample AUD fees/)).toHaveTextContent("exclude meals, drinks and venue deposits");
  const click = (text: string) => fireEvent.click(screen.getByText(text));
  const download = () => JSON.parse(decodeURIComponent(screen.getByRole("link").getAttribute("href")!.split(",")[1]));
  fireEvent.click(screen.getByRole("checkbox"));
  click("Booking referral");
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "3" } });
  click("Yes");
  expect(screen.queryByRole("textbox")).toBeNull();
  click("Review my answer");
  expect(download().nextStep).toBeUndefined();
  expect(screen.queryByRole("textbox")).toBeNull();
  const nextStep = "Propose a one-month trial for approval";
  fireEvent.change(screen.getByRole("combobox", { name: /What would you do next/ }), { target: { value: nextStep } });
  const draft = screen.getByLabelText("Pilot enquiry draft") as HTMLTextAreaElement;
  expect(draft.readOnly).toBe(true);
  expect(document.querySelector('form, input[type="email"], input[type="tel"], a[href^="mailto:"]')).toBeNull();
  expect(download()).toMatchObject({ nextStep, draft: draft.value, estimatedMonthlyFee: 0, estimatedMonthlyPartnerFee: 6 });
  for (const term of [nextStep, "Nonbinding", "AUD $2 per completed booking", "partner fee: AUD $6", "Diner referral fee: AUD $0", "cancellation terms", "automatic renewal"]) {
    expect(draft.value).toContain(term);
  }
  expect(writeText).not.toHaveBeenCalled();
  click("Copy draft");
  expect(await screen.findByText("Draft copied.")).toBeVisible();
  expect(writeText).toHaveBeenCalledWith(download().draft);
  fireEvent.change(screen.getByRole("combobox", { name: /What would you do next/ }), { target: { value: "Take no further action" } });
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(download().draft).toBeUndefined();
  click("Unsure");
  expect(screen.queryByRole("link")).toBeNull();
  click("Review my answer");
  expect(download().draft).toBeUndefined();
  expect(download().nextStep).toBeUndefined();
  expect(api).not.toHaveBeenCalled();
});

it("compares hypothetical cost and lets participants decline and clear their choice", () => {
  render(<PricingPilot />);
  expect(screen.queryByRole("radio")).toBeNull();
  fireEvent.click(screen.getByRole("checkbox"));
  const review = screen.getByText("Review my answer");
  expect(review).toBeDisabled();
  fireEvent.click(screen.getByText("Club organiser"));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "3" } });
  expect(screen.getByRole("status")).toHaveTextContent("$45");
  fireEvent.click(screen.getByRole("radio", { name: "Skip this question" }));
  fireEvent.click(review);
  expect(decodeURIComponent(screen.getByRole("link").getAttribute("href")!)).toContain('"interest":null');
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.click(screen.getByText("Office team"));
  expect(screen.getByRole("status")).toHaveTextContent("$49");
  fireEvent.click(screen.getByText("None of these"));
  fireEvent.click(review);
  expect(decodeURIComponent(screen.getByRole("link").getAttribute("href")!)).toContain('"estimatedMonthlyFee":null');
  fireEvent.click(screen.getByText("Clear"));
  expect(review).toBeDisabled();
  expect(screen.queryByRole("link")).toBeNull();
});

it.each([
  ["Restaurant subscription", "Restaurant locations", 87, undefined],
  ["Booking referral", "Completed bookings", 0, 6],
  ["White-label invitations", "Events per month", 297, undefined],
  ["Club organiser", "Dinners per month", 45, undefined],
  ["Office team", "Dinners per month", 49, undefined]
] as const)("reviews %s locally and discards stale answers", (title, label, fee, partnerFee) => {
  render(<PricingPilot />);
  const consent = screen.getByRole("checkbox");
  fireEvent.click(consent);
  fireEvent.click(screen.getByText(title));
  const input = screen.getByRole("spinbutton", { name: new RegExp(label) });
  const review = screen.getByText("Review my answer");
  for (const value of ["0", "1.5", "101", "3"]) {
    fireEvent.change(input, { target: { value } });
    expect(review).toBeDisabled();
  }
  fireEvent.click(screen.getByText("No"));
  fireEvent.click(review);
  const href = screen.getByRole("link").getAttribute("href")!;
  expect(href).toMatch(/^data:application\/json/);
  const answer = JSON.parse(decodeURIComponent(href.split(",")[1]));
  expect(answer).toMatchObject({ researchOnly: true, currency: "AUD", quantity: 3, interest: "No", estimatedMonthlyFee: fee });
  expect(answer.estimatedMonthlyPartnerFee).toBe(partnerFee);
  fireEvent.change(input, { target: { value: "4" } });
  expect(screen.queryByRole("link")).toBeNull();
  expect(review).toBeDisabled();
  fireEvent.click(consent);
  fireEvent.click(consent);
  expect(screen.queryByRole("spinbutton")).toBeNull();
});

it("leads with the club rate and keeps even an explicit trial choice practice-only", () => {
  render(<PricingPilot />);
  expect(screen.queryByText(/A\$15 per event/)).toBeNull();
  expect(screen.getByText(/never count as demand/)).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox"));
  expect(screen.getAllByRole("radio")[0]).toHaveAccessibleName(/Club organiser.*A\$15 per event/);
  expect(screen.queryByRole("radio", { checked: true })).toBeNull();
  fireEvent.click(screen.getByText("Club organiser"));
  expect(screen.queryByText("Yes")).toBeNull();
  const quantity = screen.getByRole("spinbutton");
  fireEvent.change(quantity, { target: { value: "3" } });
  expect(screen.getByRole("status")).toHaveTextContent("= A$45 for one month");
  expect(screen.getByRole("group", { name: /Would your club pay A\$15 per event/ })).toBeVisible();
  fireEvent.click(screen.getByText("Yes"));
  fireEvent.click(screen.getByText("Review my answer"));
  expect(screen.getByText(/Yes shows interest only/)).toBeVisible();
  const step = screen.getByRole("combobox", { name: /What would you do next/ });
  expect(step).toHaveValue("");
  const nextStep = "Ask for approval for a one-month trial at A$15 per event";
  fireEvent.change(step, { target: { value: nextStep } });
  const href = screen.getByRole("link").getAttribute("href")!;
  expect(JSON.parse(decodeURIComponent(href.split(",")[1]))).toMatchObject({
    mode: "practice", countsAsDemand: false, proposal: "club", interest: "Yes",
    sampleRate: 15, estimatedMonthlyFee: 45, nextStep, draft: expect.stringContaining("Practice only")
  });
  fireEvent.change(quantity, { target: { value: "2" } });
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByRole("radio", { name: "Yes" })).not.toBeChecked();
  expect(screen.queryByRole("combobox", { name: /What would you do next/ })).toBeNull();
});

it("keeps budget decisions optional and invalidates a draft when authority changes", () => {
  render(<PricingPilot />);
  const consent = screen.getByRole("checkbox");
  expect(consent).toHaveAccessibleDescription(/never count as demand or permission/);
  fireEvent.click(consent);
  const role = screen.getByLabelText(/Your role/);
  expect(role).toHaveValue("");
  fireEvent.change(role, { target: { value: "approver" } });
  fireEvent.click(screen.getByText("Club organiser"));
  fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "3" } });
  expect(screen.getByText(/Would you budget A\$45/)).toBeVisible();
  fireEvent.click(screen.getByText("Yes"));
  fireEvent.click(screen.getByText("Review my answer"));
  expect(screen.queryByRole("textbox")).toBeNull();
  fireEvent.change(screen.getByLabelText(/What would you do next/), {
    target: { value: "Draft a one-month trial proposal for review" }
  });
  expect((screen.getByRole("textbox") as HTMLTextAreaElement).value).toContain("Practice only");
  const href = screen.getByRole("link").getAttribute("href")!;
  expect(JSON.parse(decodeURIComponent(href.split(",")[1]))).toMatchObject({
    spendingRole: "approver", countsAsDemand: false, mode: "practice"
  });
  fireEvent.change(role, { target: { value: "recommender" } });
  expect(screen.getByText(/Would you recommend spending A\$45/)).toBeVisible();
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.getByText("Review my answer")).toBeDisabled();
  fireEvent.click(screen.getByText("Clear"));
  expect(role).toHaveValue("");
});

it.each([
  ["Club subscription", 39, "13.00", 6, "above"],
  ["Office team", 49, "16.33", -4, "below"]
] as const)("compares %s with free tools without treating practice as demand", (plan, fee, average, difference, direction) => {
  const api = vi.fn();
  vi.stubGlobal("fetch", api);
  render(<PricingPilot />);
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByText(plan));
  const dinners = screen.getByRole("spinbutton");
  if (plan === "Club subscription") {
    fireEvent.change(dinners, { target: { value: "40" } });
    expect(screen.getByText("A$0.98 per dinner")).toBeVisible();
  }
  fireEvent.change(dinners, { target: { value: "3" } });
  expect(screen.getByRole("status")).toHaveTextContent(`$${fee}`);
  expect(screen.getByText(`A$${average} per dinner`)).toBeVisible();
  expect(screen.getByText(/month with no dinners/)).toBeVisible();
  if (plan === "Club subscription") expect(screen.getByText(/same club tools/)).toHaveTextContent("A$45");
  const time = screen.getByLabelText(/Minutes saved/);
  fireEvent.change(time, { target: { value: "30" } });
  expect(screen.getByText(/hypothetical A\$30/)).toHaveTextContent(`${direction} break-even`);
  fireEvent.click(screen.getByText("Yes"));
  fireEvent.click(screen.getByText("Review my answer"));
  const href = screen.getByRole("link").getAttribute("href")!;
  expect(JSON.parse(decodeURIComponent(href.split(",")[1]))).toMatchObject({
    countsAsDemand: false, mode: "practice", estimatedMonthlyFee: fee, dinnersPerMonth: 3,
    timeValue: { minutesSavedPerDinner: 30, assumedHourlyValue: 30, monthlyValueLessFee: difference }
  });
  fireEvent.change(time, { target: { value: "0" } });
  expect(screen.queryByRole("link")).toBeNull();
  expect(screen.getByText("Review my answer")).toBeDisabled();
  expect(screen.getByText(/hypothetical A\$30/)).toHaveTextContent(`A$${fee}.00 below`);
  fireEvent.change(dinners, { target: { value: "1" } });
  expect(screen.getByRole("status")).toHaveTextContent(`$${fee}`);
  fireEvent.click(screen.getByText("Club organiser"));
  expect(time).toHaveValue("");
  expect(api).not.toHaveBeenCalled();
});
