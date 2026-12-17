import { render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Venue } from "@/lib/types";
import { VenueCard } from "../VenueCard";

const venue = {
  id: "restaurant-hubert", city: "sydney", name: "Restaurant Hubert",
  neighborhood: "Sydney", cuisine: "French", youtube_videos: [],
  instagram_reels: [], tiktok_videos: [], sources: [], pros: [],
} as unknown as Venue;

it("links the matching offer and distinguishes historical prices and set dishes", () => {
  vi.useFakeTimers({ toFake: ["Date"] });
  try {
    vi.setSystemTime(new Date("2026-12-18"));
    const card = (query: string) => <VenueCard venue={venue} dishQuery={query}
      saved={false} onOpen={vi.fn()} onToggleSave={vi.fn()} />;
    const { rerender } = render(card("duck under $30 in Sydney"));
    const link = screen.getByRole("link", { name: /Duck parfait/ });
    expect(link).toHaveTextContent("$29.50");
    expect(link).toHaveAttribute("href", expect.stringContaining("A3-Hubert"));
    rerender(card("chicken fricassee"));
    const set = screen.getByRole("link", { name: /Chicken fricass/ });
    expect(set).toHaveTextContent("Part of a set menu");
    expect(set).not.toHaveTextContent("$");
    vi.setSystemTime(new Date("2027-03-13"));
    rerender(card("duck parfait"));
    const old = screen.getByRole("link", { name: /Duck parfait/ });
    expect(old).toHaveTextContent("Previously $29.50");
    expect(old).toHaveTextContent("Checked 2026-12-13 · Check for updates");
  } finally {
    vi.useRealTimers();
  }
});
