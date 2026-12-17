import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import BetaPanel from "@/app/beta/page";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it.each([[29999, true], [30000, false], [30000.1, false], [30001, false]] as const)(
  "reports the diner verdict before whole-second rounding at %s ms", async (ms, met) => {
    vi.stubEnv("NEXT_PUBLIC_DINING_ANALYTICS", "1");
    const send = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", send);
    render(<BetaPanel />);
    const clock = vi.spyOn(performance, "now").mockReturnValue(0);
    fireEvent.click(screen.getByRole("link", { name: /Start task/ }));
    clock.mockReturnValue(ms);
    fireEvent.click(screen.getByRole("button", { name: /Stop timer/ }));
    clock.mockRestore();
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "completed" } });
    fireEvent.click(screen.getByRole("radio", { name: "3" }));
    fireEvent.click(screen.getByRole("checkbox"));
    fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
    expect(await screen.findByText(/30-second target/)).toHaveTextContent(met ? "target met" : "target missed");
    expect(JSON.parse(send.mock.calls[0][1].body)).toEqual({
      kind: "panel", task: "diner", outcome: "completed", rating: 3, seconds: 30, within30s: met
    });
    fireEvent.click(screen.getByRole("button", { name: "Reset task" }));
    await vi.waitFor(() => expect(screen.getByRole("button", { name: "Everyday diner" })).toHaveFocus());
  });

it.each(["0", "1"])("explains observation, private help and safe exit before starting (reporting %s)", mode => {
  vi.stubEnv("NEXT_PUBLIC_DINING_ANALYTICS", mode);
  vi.stubGlobal("fetch", vi.fn());
  render(<BetaPanel />);
  const session = screen.getByText(/agree to be observed/);
  expect(session).toBeVisible();
  expect(session).toHaveTextContent(/facilitator or private support is unavailable, close any trial tabs without sharing results/);
  const help = screen.getByText(/privately with your facilitator/);
  expect(help).toBeVisible();
  expect(help).toHaveTextContent(/Feedback reports may be public on GitHub/);
  expect(help).toHaveTextContent(/Leave out personal details and guest links/);
  expect(fetch).not.toHaveBeenCalled();
});

it("explains live reporting before starting and lets testers discard an attempt without sharing", () => {
  vi.stubEnv("NEXT_PUBLIC_DINING_ANALYTICS", "1");
  vi.stubGlobal("fetch", vi.fn());
  render(<BetaPanel />);
  expect(screen.getByText(/even if you skip feedback/)).toBeVisible();
  expect(screen.getByText(/choose whether to send your role, elapsed time, outcome and rating/)).toBeVisible();
  expect(screen.queryByText(/Practice mode/)).toBeNull();
  const start = () => fireEvent.click(screen.getByRole("link", { name: /Start task/ }));
  const stop = () => fireEvent.click(screen.getByRole("button", { name: /Stop timer/ }));
  const discard = () => fireEvent.click(screen.getByRole("button", { name: "End without sending feedback" }));
  start();
  discard();
  start();
  stop();
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "partial" } });
  fireEvent.click(screen.getByRole("radio", { name: "3" }));
  fireEvent.click(screen.getByRole("checkbox"));
  discard();
  expect(screen.queryByText(/seconds elapsed/)).toBeNull();
  start();
  stop();
  expect(screen.getByRole("checkbox")).not.toBeChecked();
  expect(screen.getByRole("combobox")).toHaveValue("");
  expect(screen.getByRole("radio", { name: "3" })).not.toBeChecked();
  expect(fetch).not.toHaveBeenCalled();
});

it("allows leaving an unconfirmed submission without a second request", async () => {
  vi.stubEnv("NEXT_PUBLIC_DINING_ANALYTICS", "1");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  render(<BetaPanel />);
  fireEvent.click(screen.getByRole("link", { name: /Start task/ }));
  fireEvent.click(screen.getByRole("button", { name: /Stop timer/ }));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "blocked" } });
  fireEvent.click(screen.getByRole("radio", { name: "2" }));
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(/count this attempt twice/);
  fireEvent.click(screen.getByRole("button", { name: "Reset task without retrying" }));
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.getByRole("link", { name: /Start task/ })).toBeVisible();
  expect(fetch).toHaveBeenCalledTimes(1);
});

it("keeps consent and the frozen response after a failed submission and resets for the next task", async () => {
  vi.stubEnv("NEXT_PUBLIC_DINING_ANALYTICS", "1");
  const send = vi.fn().mockResolvedValueOnce(new Response(null, { status: 503 }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", send);
  render(<BetaPanel />);
  fireEvent.click(screen.getByRole("button", { name: /Business traveller/ }));
  fireEvent.click(screen.getByRole("link", { name: /Start task/ }));
  fireEvent.click(screen.getByRole("button", { name: /Stop timer/ }));
  fireEvent.change(screen.getByRole("combobox"), { target: { value: "blocked" } });
  fireEvent.click(screen.getByRole("radio", { name: "2" }));
  fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
  expect(send).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(screen.getByRole("button", { name: "Send feedback" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("could not confirm");
  expect(screen.getByRole("combobox")).toHaveValue("blocked");
  expect(screen.getByRole("checkbox")).toBeChecked();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByRole("status")).toHaveTextContent("Feedback recorded");
  expect(send).toHaveBeenCalledTimes(2);
  expect(send.mock.calls[0][1].body).toBe(send.mock.calls[1][1].body);
  expect(JSON.parse(send.mock.calls[1][1].body)).toEqual({
    kind: "panel", task: "business", rating: 2, outcome: "blocked", seconds: expect.any(Number)
  });
  fireEvent.click(screen.getByRole("button", { name: "Reset task" }));
  expect(screen.getByRole("button", { name: "Dinner organiser" })).toBeEnabled();
  expect(screen.queryByRole("alert")).toBeNull();
});
