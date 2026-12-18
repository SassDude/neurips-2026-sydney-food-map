import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ReviewQueue } from "./ReviewQueue";

const { pending, mutate } = vi.hoisted(() => ({ pending: vi.fn(), mutate: vi.fn() }));
vi.mock("convex/react", () => ({ useQuery: pending, useMutation: () => mutate }));
vi.mock("@/components/ConvexClientProvider", () => ({ isConvexConfigured: () => true }));

const venues = [{ id: "noodle-house", city: "sydney", label: "Noodle House · Sydney" }];
const entry = {
  _id: "sample", url: "https://youtu.be/abcdefghijk", author: "", note: "Try the soba",
  content: "", dishes: ["udon", "soba"], recommendedDishes: ["soba"], venueHints: [],
  candidates: ["sydney:noodle-house"], disclosure_signal: true
};

it("withholds queue controls from unauthorized visitors", () => {
  pending.mockReturnValue(null);
  render(<ReviewQueue venues={venues} />);
  expect(screen.queryByLabelText(/Import a review/)).toBeNull();
});

it("requires explicit branch selection and creator credit, then publishes only recommendations", () => {
  pending.mockReturnValue([entry]);
  render(<ReviewQueue venues={venues} />);
  const approve = screen.getByRole("button", { name: "Approve and publish" });
  expect(approve).toBeDisabled();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: venues[0].id } });
  expect(approve).toBeDisabled();
  fireEvent.change(screen.getByLabelText(/Creator or publisher/), { target: { value: " @food " } });
  fireEvent.click(approve);
  expect(mutate).toHaveBeenCalledWith({
    id: entry._id, venueId: venues[0].id, author: "@food", dishes: ["soba"], reject: false
  });
});
