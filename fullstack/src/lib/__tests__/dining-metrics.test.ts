import { expect, it, vi } from "vitest";
import { countDecision, countLiveVotes, countResults, readMetrics, resetMetrics, summarise } from "../dining-metrics";
import type { Venue } from "../types";

it("counts each guest once across repeated booking handoffs and resets browser data", () => {
  resetMetrics();
  const event = "a".repeat(32);
  countLiveVotes(event, 6, [0, 1, 2]);
  countLiveVotes(event, 6, [0, 1, 2]);
  countDecision(15);
  countDecision(25);
  countResults([{ city: "sydney", id: "restaurant-hubert" }, { city: "sydney", id: "unknown" }] as Venue[]);
  expect(summarise(readMetrics())).toEqual({ activeDays: "1 of 7 days", decision: "20 s", coverage: "50% (1/2)",
    handoff: "50% (3/6) · A link opened for 100% (1/1) of dinners with votes" });
  resetMetrics();
  expect(summarise(readMetrics()).handoff).toBe("No data yet");
});

it("counts distinct local action days, expires old days and clears history", () => {
  resetMetrics();
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date(2026, 9, 3, 23, 59));
    countDecision(10);
    vi.setSystemTime(new Date(2026, 9, 4));
    countDecision(10);
    vi.setSystemTime(new Date(2026, 9, 9));
    expect(summarise(readMetrics()).activeDays).toBe("2 of 7 days · Active again the next day on 50% (1/2) of occasions");
    vi.setSystemTime(new Date(2026, 9, 10));
    expect(summarise(readMetrics()).activeDays).toBe("1 of 7 days · Active again the next day on 0% (0/1) of occasions");
    countDecision(15);
    expect(readMetrics().decisionDays).toHaveLength(2);
    resetMetrics();
    expect(summarise(readMetrics()).activeDays).toMatch(/No recent/);
  } finally {
    vi.useRealTimers();
    resetMetrics();
  }
});

it("weights dinners equally and ignores invalid or duplicated referrals", () => {
  resetMetrics();
  const first = "a".repeat(32);
  const second = "b".repeat(32);
  countLiveVotes(first, 8, [0, 0, 1]);
  countLiveVotes(first, 8, [1, 2]);
  countLiveVotes(second, 2, [-1, 0.5, 2]);
  countLiveVotes("c".repeat(32), 0);
  const stats = readMetrics();
  expect(stats.events[second].referred).toEqual([]);
  stats.events[second].referred = [0.5, 2];
  expect(summarise(stats).handoff).toBe("30% (3/10) · A link opened for 50% (1/2) of dinners with votes");
  resetMetrics();
});

it("counts consecutive browser days once and derives both rates without storage or network writes", () => {
  resetMetrics();
  vi.useFakeTimers();
  const fetch = vi.fn();
  vi.stubGlobal("fetch", fetch);
  vi.stubEnv("NEXT_PUBLIC_DINING_ANALYTICS", "0");
  try {
    vi.setSystemTime(new Date(2026, 11, 30));
    countDecision(NaN);
    countDecision(-1);
    expect(readMetrics().decisions).toEqual([]);
    for (const day of [30, 31, 31, 32]) {
      vi.setSystemTime(new Date(2026, 11, day));
      countDecision(5);
    }
    countLiveVotes("d".repeat(32), 1, [0]);
    const before = readMetrics();
    const summary = summarise(readMetrics());
    expect(summary.activeDays).toContain("100% (2/2)");
    expect(JSON.stringify(summary)).not.toContain("d".repeat(32));
    expect(readMetrics()).toEqual(before);
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.useRealTimers();
    resetMetrics();
  }
});
