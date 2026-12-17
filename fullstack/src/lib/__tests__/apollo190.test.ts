// @vitest-environment node
import { expect, it, vi } from "vitest";
import { dinnerShortlist } from "../business-brief";
import type { Venue } from "../types";

it("pairs the Apollo whole-table sample price with the actual published service window", () => {
  vi.useFakeTimers();
  try {
    vi.setSystemTime(new Date("2026-12-13T04:00:00Z"));
    const venue = { id: "the-apollo", name: "The Apollo", city: "sydney", cuisine: "Greek",
      booking_mode: "external", booking_url: "https://example.org/book" } as Venue;
    const brief = (time: string) => dinnerShortlist("sydney", [venue], { partySize: 6 }, "Client",
      undefined, { date: "2026-12-14", time });
    expect(brief("19:00").text).toContain("$492");
    expect(brief("19:00").selected[0].bookingUrl).toBeTruthy();
    expect(brief("19:00").text).not.toContain("outside food service hours");
    expect(brief("15:00").text).toContain("outside food service hours");
    expect(brief("15:00").selected[0].bookingUrl).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
