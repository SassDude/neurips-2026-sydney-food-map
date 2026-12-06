import React, { useEffect, useState } from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryErrorBoundary } from "@/components/ConvexBridge";

const PHASE_ONE_ROWS = ["bistecca"];
const PHASE_TWO_ROWS = ["single-o"];

describe("QueryErrorBoundary — stale state reset, bounded retries, and reconnect recovery", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("resets stale parent state when a probe throws after initial success and recovers on scheduled retry", () => {
    let phase: "ok1" | "fail" | "ok2" = "ok1";
    let renderCount = 0;

    function FlakyProbe({
      onChange,
      tick
    }: {
      onChange: (rows: string[]) => void;
      tick: number;
    }) {
      renderCount += 1;
      if (phase === "fail") {
        throw new Error("Transient Convex query error");
      }
      const value = phase === "ok1" ? PHASE_ONE_ROWS : PHASE_TWO_ROWS;
      useEffect(() => {
        onChange(value);
      }, [onChange, tick, value]);
      return null;
    }

    function Harness() {
      const [rows, setRows] = useState<string[]>([]);
      const [tick, setTick] = useState(0);
      const resetRows = React.useCallback(() => setRows([]), []);
      return (
        <div>
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            refetch
          </button>
          <span data-testid="rows">{JSON.stringify(rows)}</span>
          <QueryErrorBoundary
            label="test:probe"
            retryDelaysMs={[5000, 15000]}
            onErrorReset={resetRows}
          >
            <FlakyProbe onChange={setRows} tick={tick} />
          </QueryErrorBoundary>
        </div>
      );
    }

    render(<Harness />);
    expect(screen.getByTestId("rows")).toHaveTextContent('["bistecca"]');
    expect(renderCount).toBeGreaterThanOrEqual(1);

    // Probe subsequently fails -> boundary catches and clears stale parent rows immediately
    phase = "fail";
    act(() => {
      screen.getByText("refetch").click();
    });
    expect(screen.getByTestId("rows")).toHaveTextContent("[]");

    // Advancing past the first retry backoff remounts the probe and restores fresh rows
    phase = "ok2";
    act(() => {
      vi.advanceTimersByTime(5000);
    });
    expect(screen.getByTestId("rows")).toHaveTextContent('["single-o"]');
  });

  it("bounds timer retries and recovers immediately when the browser comes back online", () => {
    let shouldFail = true;
    let attempts = 0;

    function AlwaysFailUntilFixed({
      onRecovered
    }: {
      onRecovered: () => void;
    }) {
      attempts += 1;
      if (shouldFail) {
        throw new Error("Offline Convex query error");
      }
      useEffect(() => {
        onRecovered();
      }, [onRecovered]);
      return null;
    }

    function Harness() {
      const [recovered, setRecovered] = useState(false);
      const reset = React.useCallback(() => setRecovered(false), []);
      const mark = React.useCallback(() => setRecovered(true), []);
      return (
        <div>
          <span data-testid="recovered">{String(recovered)}</span>
          <QueryErrorBoundary
            label="test:bounded"
            retryDelaysMs={[1000, 2000]}
            onErrorReset={reset}
          >
            <AlwaysFailUntilFixed onRecovered={mark} />
          </QueryErrorBoundary>
        </div>
      );
    }

    const { unmount } = render(<Harness />);
    expect(screen.getByTestId("recovered")).toHaveTextContent("false");
    const initialAttempts = attempts;
    expect(initialAttempts).toBeGreaterThanOrEqual(1);

    // First retry (1000ms)
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    const afterFirstRetry = attempts;
    expect(afterFirstRetry).toBeGreaterThan(initialAttempts);

    // Second retry (2000ms)
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    const afterSecondRetry = attempts;
    expect(afterSecondRetry).toBeGreaterThan(afterFirstRetry);

    // Further timer advancement does not retry indefinitely once retryDelaysMs is exhausted
    act(() => {
      vi.advanceTimersByTime(60000);
    });
    expect(attempts).toBe(afterSecondRetry);

    // Online event resets retry budget and remounts probe cleanly
    shouldFail = false;
    act(() => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByTestId("recovered")).toHaveTextContent("true");

    unmount();
  });

  it("resets retry budget after staying healthy for healthyResetMs so a second independent outage retries", () => {
    let shouldFail = true;

    function RecoverableProbe({
      tick,
      onRecovered
    }: {
      tick: number;
      onRecovered: () => void;
    }) {
      if (shouldFail) {
        throw new Error(`Probe outage at tick ${tick}`);
      }
      useEffect(() => {
        onRecovered();
      }, [onRecovered, tick]);
      return null;
    }

    function Harness() {
      const [recovered, setRecovered] = useState(false);
      const [tick, setTick] = useState(0);
      const reset = React.useCallback(() => setRecovered(false), []);
      const mark = React.useCallback(() => setRecovered(true), []);
      return (
        <div>
          <button type="button" onClick={() => setTick((t) => t + 1)}>
            trigger
          </button>
          <span data-testid="recovered2">{String(recovered)}</span>
          <QueryErrorBoundary
            label="test:healthy-reset"
            retryDelaysMs={[1000, 2000]}
            healthyResetMs={5000}
            onErrorReset={reset}
          >
            <RecoverableProbe tick={tick} onRecovered={mark} />
          </QueryErrorBoundary>
        </div>
      );
    }

    render(<Harness />);
    expect(screen.getByTestId("recovered2")).toHaveTextContent("false");

    // First outage consumes attempt 1 (1000ms fails) then attempt 2 (2000ms succeeds) -> budget exhausted
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    shouldFail = false;
    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(screen.getByTestId("recovered2")).toHaveTextContent("true");

    // Staying healthy past healthyResetMs restores retryAttempt = 0
    act(() => {
      vi.advanceTimersByTime(5000);
    });

    // Second independent outage now recovers via timer without needing an online event
    shouldFail = true;
    act(() => {
      screen.getByText("trigger").click();
    });
    expect(screen.getByTestId("recovered2")).toHaveTextContent("false");

    shouldFail = false;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(screen.getByTestId("recovered2")).toHaveTextContent("true");
  });
});
