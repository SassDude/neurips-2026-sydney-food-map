import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { GroupDinnerPlanner } from "../GroupDinnerPlanner";
import type { Venue } from "@/lib/types";

it("combines manual votes and replies, then opens the selected venue without sending votes", () => {
  const open = vi.fn();
  const places = ["One", "Two"].map((name, rank) => ({
    id: name, name, rank, city: "sydney", cuisine: "Japanese"
  } as Venue));
  render(<GroupDinnerPlanner city="sydney" venues={places} onOpenVenue={open} />);
  const change = (label: string | RegExp, value: string) =>
    fireEvent.change(screen.getByLabelText(label), { target: { value } });
  fireEvent.click(screen.getByText("Plan a group dinner"));
  change("Nickname", "Birch");
  change("First choice", "Japanese");
  fireEvent.click(screen.getByText("Add vote"));
  fireEvent.click(screen.getByText(/Share a ballot/));
  expect((screen.getByLabelText("Ballot") as HTMLTextAreaElement).value).not.toContain("Birch");
  change(/Paste replies/, "Pine | Japanese");
  fireEvent.click(screen.getByText("Import votes"));
  expect(screen.getByText(/Table 1 · Japanese · 2\/6/)).toBeInTheDocument();
  change(/Proposed venue/, "Two");
  fireEvent.click(screen.getByText("View Two"));
  expect(open).toHaveBeenCalledWith(places[1]);
  expect(screen.getByText("Export organiser CSV")).toBeDisabled();
  change("Dinner date", "2027-01-04");
  expect(screen.getByText("Export organiser CSV")).toBeEnabled();
});

