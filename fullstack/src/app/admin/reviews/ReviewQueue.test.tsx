import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ReviewQueue } from "./ReviewQueue";

const { pending, mutate } = vi.hoisted(() => ({ pending: vi.fn(), mutate: vi.fn() }));
vi.mock("convex/react", () => ({ useQuery: pending, useMutation: () => mutate }));
vi.mock("@/components/ConvexClientProvider", () => ({ isConvexConfigured: () => true }));

const venues = [{ id: "noodle-house", city: "sydney", label: "Noodle House · Sydney" }];
const entry = {
  state: "pending", _id: "sample", url: "https://youtu.be/abcdefghijk", author: "", note: "Try the soba",
  content: "", dishes: ["udon", "soba"], recommendedDishes: ["soba"], venueHints: [],
  candidates: ["sydney:noodle-house"], disclosure_signal: true
};

it("withholds queue controls from unauthorized visitors", () => {
  pending.mockReturnValue(null);
  render(<ReviewQueue venues={venues} />);
  expect(screen.queryByLabelText(/Import a review/)).toBeNull();
});

it("requires explicit branch selection and creator credit, then publishes only recommendations", () => {
  pending.mockImplementation((_, args) => args?.state
    ? { page: [entry], isDone: true, continueCursor: "" } : []);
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

it.each(["approved", "archived"])("shows evidence and reopens automatic %s decisions", state => {
  mutate.mockClear();
  pending.mockImplementation((_, args) => args?.state ? {
    page: args.state === state ? [{
      ...entry, state, automatic: "discovery", category: "closure-check", score: 88,
      reasons: ["Branch location verified"], parentUrl: "https://example.org/roundup",
      evidence: [{ kind: "Article", quote: "Now serving soba", url: "https://example.org/news" },
        { kind: "Other", quote: "Untrusted link", url: "javascript:alert(1)" }]
    }] : [], isDone: true, continueCursor: ""
  } : []);
  render(<ReviewQueue venues={venues} />);
  fireEvent.click(screen.getByRole("button", { name: state }));
  expect(screen.getByText("Score 88")).toBeInTheDocument();
  expect(screen.getByText("Branch location verified")).toBeInTheDocument();
  expect(screen.getByText(/whether this branch has closed/)).toBeInTheDocument();
  expect(screen.getByText("Now serving soba")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Open full article" })).toHaveAttribute("href", "https://example.org/roundup");
  expect(screen.queryByRole("link", { name: /Other/ })).toBeNull();
  expect(screen.queryByRole("button", { name: "Approve and publish" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Return to pending" }));
  expect(mutate).toHaveBeenCalledWith({ id: entry._id });
});

it("filters the current page, paginates and keeps manual decisions read-only", () => {
  pending.mockImplementation((_, args) => args?.state ? {
    page: [{ ...entry, state: args.state, moderator: "human", automatic: "discovery",
      note: args.cursor ? "Next record" : "First record" }],
    isDone: !!args.cursor, continueCursor: "page2"
  } : []);
  render(<ReviewQueue venues={venues} />);
  fireEvent.click(screen.getByRole("button", { name: "approved" }));
  expect(screen.queryByRole("button", { name: "Return to pending" })).toBeNull();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "no hits" } });
  expect(screen.getByText(/No matches/)).toBeInTheDocument();
  fireEvent.change(screen.getByRole("searchbox"), { target: { value: "noodle-house" } });
  fireEvent.click(screen.getByRole("button", { name: "Next" }));
  expect(screen.getAllByText("Next record").length).toBeGreaterThan(0);
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  expect(screen.getAllByText("First record").length).toBeGreaterThan(0);
});
