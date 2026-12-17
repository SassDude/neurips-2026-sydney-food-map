import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Venue } from "@/lib/types";
import { DinnerRequest } from "../DinnerRequest";

it.each([
  ["sydney", "Martin Place", "bottega-coco"],
  ["melbourne", "Town Hall", "tipo-00"],
] as const)("runs the %s example in one click without creating a brief", (city, landmark, id) => {
  const onCreate = vi.fn();
  const venue = { city, id, name: id } as Venue;
  render(<DinnerRequest city={city} venues={[venue]} onCreate={onCreate} />);
  fireEvent.click(screen.getByText("Describe your dinner"));
  const query = screen.getByLabelText(/Try /);
  const status = screen.getByRole("status");
  expect(status).toBeEmptyDOMElement();
  fireEvent.click(screen.getByRole("button", { name: "Use example" }));
  expect(query).toHaveValue(`Quiet dinner for six near ${landmark} under $150 each tomorrow at 7pm`);
  expect(status).toHaveTextContent(/6 guests.*known noise warnings excluded/);
  expect(status).toHaveTextContent(landmark);
  expect(screen.getByRole("heading", { name: id })).toBeVisible();
  expect(screen.getByText(/Acoustics are unverified/)).toBeVisible();
  expect(screen.getByText(/Proposed .*19:00.*Confirm/)).toBeVisible();
  expect(onCreate).not.toHaveBeenCalled();
  fireEvent.change(query, { target: { value: "Dinner for six under $1" } });
  expect(status).toBeEmptyDOMElement();
  fireEvent.click(screen.getByRole("button", { name: "Suggest up to three venues" }));
  expect(status).toHaveTextContent("0 suggestions");
  expect(screen.getByText(/No matching set menus/)).toBeVisible();
});

it("distinguishes a room minimum from confirmed availability", () => {
  const venue = { city: "melbourne", id: "flower-drum", name: "Flower Drum" } as Venue;
  render(<DinnerRequest city="melbourne" venues={[venue]} onCreate={vi.fn()} />);
  fireEvent.click(screen.getByText("Describe your dinner"));
  const suggest = (value: string) => {
    fireEvent.change(screen.getByLabelText(/Try /), { target: { value } });
    fireEvent.click(screen.getByRole("button", { name: "Suggest up to three venues" }));
  };
  suggest("Dinner for six");
  expect(screen.getByText(/Below the private room minimum/)).toBeVisible();
  suggest("Private room for ten");
  expect(screen.getByText(/Availability unconfirmed/)).toBeVisible();
});
