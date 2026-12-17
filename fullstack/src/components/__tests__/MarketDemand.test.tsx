import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CitySwitcherModal } from "../CityAndTrends";
import { MarketDemand } from "../MarketDemand";

it("preserves unsuccessful requests and only confirms acknowledged votes", async () => {
  const submit = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce("shared");
  render(<CitySwitcherModal open onClose={vi.fn()} sharedVotes cityVotes={{ counts: {}, nominations: {} }} onVoteCity={submit} />);
  const input = await screen.findByLabelText("Suburb or must-try spot suggestion");
  fireEvent.change(input, { target: { value: "West End" } });
  fireEvent.click(screen.getByText("Request Area"));
  expect(await screen.findByText(/Could not confirm/)).toBeVisible();
  expect(input).toHaveValue("West End");
  fireEvent.click(screen.getByText("Request Area"));
  expect(await screen.findByText("Request received.")).toBeVisible();
  expect(input).toHaveValue("");
});

it("withholds a market lead for local, syncing and tied ballots", () => {
  const votes = { counts: { brisbane: 3, perth: 2 }, nominations: {} };
  const { rerender } = render(<MarketDemand shared={false} votes={votes} />);
  expect(screen.getByText(/This browser only/)).toBeInTheDocument();
  rerender(<MarketDemand shared votes={{ ...votes, pendingCities: ["perth"] }} />);
  expect(screen.getByText(/Some counts/)).toBeInTheDocument();
  rerender(<MarketDemand shared votes={{ ...votes, counts: { perth: 3, brisbane: 3 } }} />);
  expect(screen.getByText(/No single city/)).toBeInTheDocument();
  rerender(<MarketDemand shared votes={votes} />);
  expect(screen.getByText(/Brisbane has the most/)).toBeInTheDocument();
});
