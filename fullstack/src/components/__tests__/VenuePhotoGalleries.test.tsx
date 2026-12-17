import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { UserVenueReview, Venue } from "@/lib/types";
import { getVenueMenus } from "@/lib/venue-menus";
import { VenuePhotoGalleries } from "../VenuePhotoGalleries";

vi.mock("@/lib/venue-menus", () => ({
  getVenueMenus: vi.fn(() => []),
  menuFreshness: () => "Recently checked"
}));

const venue = {
  id: "north", city: "melbourne", name: "Salt & Lime", address: "12 King St",
  neighborhood: "North Melbourne", photos: []
} as unknown as Venue;
const food = {
  kind: "food", url: "/photography/soup.jpg", alt: "Pumpkin soup",
  source: "https://example.org/soup", credit: "Chef Kim", checked: "2026-12-01"
} as const;
const review = {
  venueId: venue.id, authorHandle: "@pat", triedAtLabel: "12 Dec 2026",
  photoUrl: "https://sample.convex.cloud/api/storage/1", dishes: ["Noodles"], comment: "Great menu"
} as UserVenueReview;
const props = { venue, photos: [], reviews: [], allowLocalConvex: false };

it("offers a branch search if the source image disappears", () => {
  render(<VenuePhotoGalleries {...props} photos={[food]} />);
  fireEvent.error(screen.getByAltText(food.alt));
  expect(screen.getByRole("link", { name: /Search Google Images for food photos/ })).toBeVisible();
});

it("keeps an open meal photo visible if a menu thumbnail fails", () => {
  render(<VenuePhotoGalleries {...props} photos={[food,
    {...food, kind: "menu", url: "/menu.jpg", alt: "Menu page"}
  ]} />);
  const menu = screen.getByAltText("Menu page");
  fireEvent.click(screen.getByRole("button", { name: /Food photos/ }));
  fireEvent.error(menu);
  expect(screen.getByRole("dialog", {name: /Food photos/})).toBeVisible();
});

it("opens the selected group, credits the source and navigates only within that group", () => {
  render(<VenuePhotoGalleries {...props} reviews={[review]} photos={[
    food, { ...food, kind: "menu", url: "/menu.jpg", alt: "Dinner list" }
  ]} />);
  fireEvent.click(screen.getByRole("button", { name: /Food photos/ }));
  const dialog = within(screen.getByRole("dialog", { name: /Food photos/ }));
  expect(dialog.getByRole("img")).toHaveAttribute("alt", food.alt);
  expect(dialog.getByRole("link")).toHaveAttribute("href", food.source);
  expect(dialog.getByText(/Chef Kim/)).toHaveTextContent(food.checked);
  fireEvent.click(dialog.getByText("Next"));
  expect(dialog.getByRole("img")).toHaveAttribute("src", review.photoUrl);
  expect(dialog.getByText(/@pat/)).toHaveTextContent("12 Dec 2026");
  fireEvent.click(dialog.getByText("Previous"));
  expect(dialog.getByText(/1 of 2/)).toBeVisible();
  fireEvent.keyDown(window, { key: "Escape" });
  expect(screen.queryByRole("dialog")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /Menu photos/ }));
  expect(within(screen.getByRole("dialog")).getByRole("img")).toHaveAttribute("alt", "Dinner list");
  expect(screen.queryByText("Next")).toBeNull();
  fireEvent.click(screen.getByText("Close"));
  expect(screen.queryByRole("dialog")).toBeNull();
});

it("deduplicates classified photos and excludes rooms, unrelated branches and unsafe URLs", () => {
  const dish = { caption: "Ramen", credit: "Jo", url: "https://pbs.twimg.com/ramen.jpg" };
  render(<VenuePhotoGalleries {...props} venue={{ ...venue, photos: [
    dish, dish, { ...dish, caption: "Dining room", url: "https://pbs.twimg.com/room.jpg" },
    { ...dish, url: "https://example.org/ramen.jpg" }
  ] }} reviews={[
    { ...review, comment: "Menu photo" }, { ...review, photoUrl: "javascript:bad" },
    { ...review, venueId: "south", photoUrl: review.photoUrl + "2" },
    { ...review, dishes: [], photoUrl: review.photoUrl + "3" }
  ]} />);
  expect(screen.getByRole("button", { name: /Food photos 1/ })).toBeVisible();
  expect(screen.getByRole("button", { name: /Menu photos 1/ })).toBeVisible();
  expect(screen.getByAltText("Ramen")).toHaveAttribute("src", dish.url);
  expect(screen.getByAltText(/Menu at/)).toHaveAttribute("src", review.photoUrl);
});

it("offers distinct branch searches and links to the branch menu without inventing photos", () => {
  const url = "https://example.org/north/menu";
  vi.mocked(getVenueMenus).mockReturnValueOnce([{ url, checked: food.checked, label: "Lunch", dishes: [] }]);
  render(<VenuePhotoGalleries {...props} />);
  expect(getVenueMenus).toHaveBeenCalledWith(venue);
  expect(screen.queryByRole("img")).toBeNull();
  for (const title of ["Food photos", "Menu photos"]) {
    const link = screen.getByRole("link", { name: new RegExp(title, "i") });
    expect(new URL(link.getAttribute("href")!).searchParams.get("q"))
      .toBe(`Salt & Lime 12 King St North Melbourne melbourne ${title}`);
  }
  expect(screen.getByRole("link", { name: /Official menu/ })).toHaveAttribute("href", url);
});
