// @vitest-environment node
import { expect, it, vi } from "vitest";
import { getCityClock } from "../hours";

it("creates one formatter per city across repeated Explore checks and follows DST", () => {
  const constructors = vi.spyOn(Intl, "DateTimeFormat");
  try {
    const before = new Date("2026-10-03T15:59:00Z");
    const after = new Date("2026-10-03T16:00:00Z");
    for (const city of ["sydney", "melbourne"] as const) {
      for (let i = 0; i < 100; i++) {
        expect(getCityClock(city, before).hourInt).toBe(1);
      }
      expect(getCityClock(city, after)).toMatchObject({ dayName: "Sun", hourInt: 3 });
    }
    expect(constructors.mock.calls.map(([, options]) => options?.timeZone)).toEqual([
      "Australia/Sydney",
      "Australia/Melbourne"
    ]);
  } finally {
    constructors.mockRestore();
  }
});
