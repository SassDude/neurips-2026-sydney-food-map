import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { loadAtlasData } from "@/lib/venues-data";
import { approvedPhotography, videoPreview } from "@/lib/approved-photography";
import { VenueCard } from "../VenueCard";

const melbourne = loadAtlasData("melbourne").venues;
const sydney = loadAtlasData("sydney").venues;

it("prioritises only the leading feed photo, even when multiple cards receive priority", () => {
  const venue = melbourne.find(v => v.id === "pidapipo-degraves")!;
  const props = { venue, saved: false, onOpen: vi.fn(), onToggleSave: vi.fn() };
  const { container, rerender } = render(<VenueCard {...props} index={0} priority />);
  const image = container.querySelector("[data-venue-media] img");
  expect(image).toHaveAttribute("loading", "eager");
  expect(image).toHaveAttribute("fetchpriority", "high");
  expect(image).not.toHaveAttribute("srcset");
  rerender(<VenueCard {...props} index={1} priority />);
  expect(image).toHaveAttribute("loading", "lazy");
  expect(image).not.toHaveAttribute("fetchpriority");
  rerender(<VenueCard {...props} index={0} priority={false} />);
  expect(image).toHaveAttribute("loading", "lazy");
});

it("keeps both Pidapipó credit targets clear of the offer badge and Save", () => {
  const venue = melbourne.find(v => v.id === "pidapipo-degraves")!;
  const props = { saved: false, onOpen: vi.fn(), onToggleSave: vi.fn() };
  const { rerender } = render(<VenueCard {...props} venue={venue} />);
  const credit = screen.getByRole("link", { name: /Philip Mallis/ });
  const licence = screen.getByRole("link", { name: /CC BY-SA 2.0/ });
  expect(credit.parentElement).not.toHaveClass("max-sm:absolute");
  expect(credit.parentElement).toHaveTextContent("2022 · Cropped");
  for (const link of [credit, licence]) {
    expect(link).toHaveClass("min-h-11", "min-w-11");
    expect(link.closest("button")).toBeNull();
  }
  rerender(<VenueCard {...props} venue={{ ...venue, business_status: "CLOSED_PERMANENTLY" }} />);
  expect(credit.parentElement).not.toHaveClass("max-sm:absolute");
  expect(licence).toBeVisible();
});

it.each([
  ["lune-fitzroy", melbourne, "Badbobbyreid", "CC BY-SA 4.0", "licenses/by-sa/4.0"],
  ["sydney-fish-market", sydney, "Riedsa", "CC0 1.0", "publicdomain/zero/1.0"]
] as const)("credits local photography and restores the original thumbnail for %s",
  (id, venues, author, licence, path) => {
    const venue = venues.find(v => v.id === id)!;
    const onOpen = vi.fn();
    const { container } = render(<VenueCard venue={venue} saved={false} onOpen={onOpen} onToggleSave={vi.fn()} />);
    const image = () => container.querySelector("[data-venue-media] img")!;
    expect(image().getAttribute("src")).toMatch(/^\/photography\//);
    expect(image().getAttribute("alt")).toBeTruthy();
    const credit = screen.getByRole("link", { name: new RegExp(author) });
    expect(credit.getAttribute("href")).toMatch(/^https:\/\/commons\.wikimedia\.org\/wiki\/File:/);
    expect(screen.getByRole("link", { name: new RegExp(licence) })).toHaveAttribute("href", "https://creativecommons.org/" + path + "/");
    fireEvent.click(credit);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.error(image());
    expect(image().getAttribute("src") === venue.thumbnail).toBe(true);
    expect(credit).not.toBeInTheDocument();
    expect(screen.queryByText(/Cropped/)).toBeNull();
  });

it.each(["pidapipo-degraves", "caretakers-cottage", "warkop-cbd", "soi-38", "grill-americano"])(
  "keeps the portrait video separate from the name and save actions at %s", id => {
    const venue = melbourne.find(v => v.id === id)!;
    const onOpen = vi.fn();
    const onToggleSave = vi.fn();
    const { container } = render(<VenueCard venue={venue} saved={false} onOpen={onOpen} onToggleSave={onToggleSave} />);
    const image = container.querySelector("[data-venue-media] img")!;
    const approved = approvedPhotography(venue);
    if (approved) {
      expect(image).toHaveAttribute("src", approved.url);
      expect(screen.queryByRole("link", { name: /YouTube preview/ })).toBeNull();
      fireEvent.error(image);
    }
    const fallback = container.querySelector("[data-venue-media] img")!;
    expect(fallback).toHaveAttribute("src", venue.thumbnail);
    expect(fallback).toHaveAttribute("alt", "");
    const link = screen.getByRole("link", { name: /YouTube preview/ });
    expect(link.closest("[data-venue-media]")).toBeNull();
    expect(link).toHaveAttribute("href", "https://www.youtube.com/watch?v=" + venue.thumbnail!.split("/")[4]);
    fireEvent.click(link);
    fireEvent.click(screen.getByRole("button", { name: "Save " + venue.name }));
    expect(onToggleSave).toHaveBeenCalledWith(id);
    expect(onOpen).not.toHaveBeenCalled();
    fireEvent.error(fallback);
    expect(link).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: venue.name }));
    expect(onOpen).toHaveBeenCalledWith(venue);
  });

it("matches city and exact video, even when the first video is a Short", () => {
  expect(approvedPhotography({ city: "sydney", id: "lune-fitzroy" })).toBeUndefined();
  const venue = melbourne.find(v => v.id === "pidapipo-degraves")!;
  expect(videoPreview(venue, "https://i.ytimg.com/vi/SAkpfFZdyNo/hqdefault.jpg")?.portrait).toBe(false);
  expect(videoPreview(venue, "https://example.org/vi/y-ID6xksCno/hqdefault.jpg")).toBeUndefined();
});
