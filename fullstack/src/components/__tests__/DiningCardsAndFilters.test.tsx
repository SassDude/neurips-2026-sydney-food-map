import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { Venue } from "@/lib/types";
import { CommandFilterBar, DEFAULT_FILTERS } from "../CommandFilterBar";
import { VenueCard } from "../VenueCard";

const venue = {
  id: "restaurant-hubert", city: "sydney", name: "Restaurant Hubert",
  neighborhood: "Sydney", cuisine: "French", watch_out: "Very loud acoustics",
  youtube_videos: [], instagram_reels: [], tiktok_videos: [], sources: [], pros: []
} as unknown as Venue;

it("separates Google stars from the guide and expands scores without opening the venue", () => {
  const onOpen = vi.fn();
  render(<VenueCard venue={{ ...venue, google_rating: 4.6, citations: 3, booking_mode: "embedded" }}
    saved={false} onOpen={onOpen} onToggleSave={vi.fn()} matchPercent={86} />);
  const summary = screen.getByText(/4\.6\/5/).closest("summary")!;
  expect(summary).toHaveTextContent("Google rating 4.6/5 stars");
  expect(summary).toHaveTextContent(/Guide \d+\/100/);
  expect(summary).toHaveClass("min-h-11", "max-w-full");
  expect(summary).not.toHaveClass("max-sm:whitespace-nowrap");
  expect(within(summary).getByText(/Guide \d+\/100/)).toBeVisible();
  expect(screen.getByText("Instant booking")).toBeVisible();
  const guide = screen.getByText(/Guide score \d+\/100/);
  expect(guide).not.toBeVisible();
  expect(screen.getByText("86% match")).not.toBeVisible();
  fireEvent.click(summary);
  expect(guide).toBeVisible();
  expect(screen.getByText(/RestaurantBench combines/)).toBeVisible();
  expect(screen.getByText("86% match")).toBeVisible();
  fireEvent.click(summary);
  expect(guide).not.toBeVisible();
  expect(onOpen).not.toHaveBeenCalled();
});

it("shows the seating warning and room once and keeps standard booking separate", () => {
  const onOpen = vi.fn();
  const book = vi.fn();
  const { container } = render(<VenueCard venue={{ ...venue, google_rating: 4.5 }} saved={false} onToggleSave={vi.fn()}
    onOpen={onOpen} onDinnerBooking={book} />);
  expect(container.textContent).toContain("Very loud acoustics");
  expect(screen.queryByText(/Acoustics unknown/)).toBeNull();
  expect(container.textContent?.match(/Beatrix Dining Room/g)).toHaveLength(1);
  expect(screen.getByRole("link", { name: /Private room enquiries/ })).toBeInTheDocument();
  const booking = screen.getByRole("button", { name: /Standard table booking options/ });
  expect(booking).toHaveClass("min-h-11");
  expect(screen.getByRole("link", { name: /Private room enquiries/ })).toHaveClass("min-h-11");
  const summary = screen.getByText(/4\.5\/5/).closest("summary")!;
  expect(booking.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText(/4\.5\/5/)).toBeVisible();
  fireEvent.click(summary);
  expect(screen.getByText(/4\.5\/5/)).toBeVisible();
  fireEvent.click(booking);
  expect(book).toHaveBeenCalledWith({ ...venue, google_rating: 4.5 });
  expect(onOpen).not.toHaveBeenCalled();
});

it("keeps the room source distinct from dish and set menu checks", ({ onTestFinished }) => {
  vi.useFakeTimers({ toFake: ["Date"] });
  onTestFinished(() => { vi.useRealTimers(); });
  vi.setSystemTime(new Date("2026-12-13T08:00:00Z"));
  const props = { venue: { ...venue, watch_out: "" }, saved: false, onOpen: vi.fn(), onToggleSave: vi.fn() };
  const { rerender } = render(<VenueCard {...props} privateDining />);
  const room = screen.getByRole("link", { name: /^Private room enquiries at / });
  expect(room).toHaveAttribute("href", "https://swillhouse.com/private-hire-place/restaurant-hubert-beatrix-dining-room/");
  expect(within(room).getByText("swillhouse.com · Checked 2026-12-12")).toBeVisible();
  expect(screen.getByText(/Acoustics unknown/)).toBeVisible();
  rerender(<VenueCard {...props} onDinnerBooking={vi.fn()} dishQuery="duck parfait" />);
  expect(screen.getByText(/swillhouse.com · Checked 2026-12-12/)).toBeVisible();
  const dish = screen.getByRole("link", { name: /Duck parfait/ });
  expect(dish).toHaveTextContent("$29.50");
  expect(dish).toHaveAttribute("href", expect.stringContaining("A3-Hubert"));
  const menu = screen.getByRole("link", { name: /Petit Banquet/ });
  expect(menu).toHaveTextContent("$135 pp");
  expect(menu).toHaveAttribute("href", expect.stringContaining("A5-Hubert"));
  expect(menu).toHaveTextContent("Checked 2026-12-13");
  rerender(<VenueCard {...props} onDinnerBooking={vi.fn()} dishQuery="chicken fricassée" />);
  expect(screen.getAllByText(/Checked 2026-12-13/)).toHaveLength(1);
  expect(screen.getByRole("link", { name: /Chicken fricassée/ })).toHaveAttribute("href", menu.getAttribute("href"));
});

it("does not infer acoustics from a seating warning", () => {
  render(<VenueCard venue={{ ...venue, watch_out: "Tight seating" }} saved={false}
    onOpen={vi.fn()} onToggleSave={vi.fn()} onDinnerBooking={vi.fn()} />);
  expect(screen.getByText(/Tight seating/)).toHaveTextContent("Acoustics unknown");
});

it("keeps quick actions independent of the booking and score controls", () => {
  const onOpen = vi.fn();
  const book = vi.fn();
  const tried = vi.fn();
  const host = vi.fn();
  const dislike = vi.fn();
  render(<VenueCard venue={venue} saved={false} onToggleSave={vi.fn()} onOpen={onOpen}
    onDinnerBooking={book} onToggleTried={tried} onHostTable={host} onDislike={dislike} />);
  for (const name of [`Been to ${venue.name}`, /Host meetup at/, /Not for me:/]) {
    const action = screen.getByRole("button", { name });
    expect(action).toHaveClass("min-h-[44px]");
    fireEvent.click(action);
  }
  expect(tried).toHaveBeenCalledWith(venue.id);
  expect(host).toHaveBeenCalledWith(venue);
  expect(dislike).toHaveBeenCalledWith(venue.id);
  expect(book).not.toHaveBeenCalled();
  expect(onOpen).not.toHaveBeenCalled();
  expect(screen.getByText(/Guide score/)).not.toBeVisible();
});

it("keeps the Been name stable and exposes both visit states", () => {
  const props = { venue, saved: false, onOpen: vi.fn(), onToggleSave: vi.fn(), onToggleTried: vi.fn() };
  const { rerender } = render(<VenueCard {...props} />);
  const name = `Been to ${venue.name}`;
  const toggle = screen.getByRole("button", { name, pressed: false });
  expect(toggle).toHaveTextContent("+ Been");
  rerender(<VenueCard {...props} tried />);
  expect(screen.getByRole("button", { name, pressed: true })).toBe(toggle);
  expect(toggle).toHaveTextContent("✓ Been");
  fireEvent.click(toggle);
  expect(props.onToggleTried).toHaveBeenCalledWith(venue.id);
  expect(props.onOpen).not.toHaveBeenCalled();
});

it("only shows specific hours for verified schedules and preserves permanent closures", () => {
  const props = { saved: false, onOpen: vi.fn(), onToggleSave: vi.fn(), onDinnerBooking: vi.fn(),
    nowDate: new Date("2026-12-13T08:00:00Z") };
  const maps = "https://maps.google.com/?q=Restaurant+Hubert";
  const scheduled: Venue = { ...venue, urls: { ...venue.urls, google_maps_exact: maps }, hours_summary: "Sunday dinner", hours_schedule: { "0": [[18, 21]] },
    last_verified_label: "Open · Verified Dec 2026" };
  const { rerender } = render(<VenueCard {...props} venue={venue} />);
  expect(screen.getByText("Check hours")).toBeVisible();
  rerender(<VenueCard {...props} venue={{ ...scheduled, hours_verified: false }} />);
  expect(screen.getByText("Check hours").closest(".text-matcha-ink")).toBeNull();
  expect(screen.getByText("Hours unverified · Last check unknown")).toBeVisible();
  expect(screen.queryByText(/Likely open|Likely closed|Verified Dec/)).toBeNull();
  const link = screen.getByRole("link", { name: /Hours on Google Maps.*Restaurant Hubert/ });
  expect(link).toHaveAttribute("href", maps);
  fireEvent.click(link);
  expect(props.onOpen).not.toHaveBeenCalled();
  expect(screen.getByText("Confirm dinner hours")).toBeVisible();
  rerender(<VenueCard {...props} venue={{ ...scheduled, hours_verified: true }} />);
  expect(screen.getByText("Likely open")).toBeVisible();
  expect(screen.queryByText(/until 9pm/)).toBeNull();
  expect(screen.getByText("Estimated hours · Last check unknown")).toBeVisible();
  expect(screen.queryByText(/Verified Dec 2026/)).toBeNull();
  expect(screen.getByText("Evenings: Sun")).toBeVisible();
  rerender(<VenueCard {...props} venue={{ ...venue, business_status: "CLOSED_PERMANENTLY" }} />);
  expect(screen.getByText("Closed", { selector: ".break-words" })).toBeVisible();
  expect(screen.queryByText(/Last check unknown/)).toBeNull();
  expect(screen.queryByText("Confirm dinner hours")).toBeNull();
});

it("retains the private minimum without offering an undersized group the room", () => {
  const flower = { ...venue, id: "flower-drum", city: "melbourne" as const, watch_out: "" };
  const props = { venue: flower, saved: false, onToggleSave: vi.fn(), onOpen: vi.fn(), onDinnerBooking: vi.fn() };
  const { rerender } = render(<VenueCard {...props} dinnerGuests={6} />);
  expect(screen.getByText(/10–40 guests/)).toBeVisible();
  expect(screen.getByRole("link", { name: /Room minimum/ })).toHaveAttribute("href", "https://flowerdrum.melbourne/private-dining/");
  expect(screen.queryByRole("link", { name: /Private room enquiries/ })).toBeNull();
  expect(screen.getByRole("button", { name: /Booking options/ })).toBeEnabled();
  rerender(<VenueCard {...props} dinnerGuests={10} />);
  expect(screen.getByRole("link", { name: /Private room enquiries/ })).toBeVisible();
});

it("only suggests requesting a quiet table in business mode", () => {
  const props = { venue: { ...venue, id: "other", watch_out: "" }, saved: false,
    onToggleSave: vi.fn(), onOpen: vi.fn() };
  const { rerender } = render(<VenueCard {...props} onDinnerBooking={vi.fn()} />);
  expect(screen.getByText(/Request a quiet table/)).toHaveTextContent("French");
  rerender(<VenueCard {...props} />);
  expect(screen.queryByText(/Request a quiet table/)).toBeNull();
});

it("keeps the mobile filter name and occasion picker available", () => {
  const onChange = vi.fn();
  render(<CommandFilterBar filters={DEFAULT_FILTERS} onChange={onChange} cuisines={[]}
    topCreators={[]} totalMatching={1} totalVenues={1} gpsActive={false} onRequestGps={vi.fn()} />);
  expect(screen.getByRole("button", { name: /Filters.*Price.*Cuisine/i })).toBeEnabled();
  fireEvent.change(screen.getByRole("combobox", { name: "Dining occasion" }),
    { target: { value: "business" } });
  expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ occasion: "business" }));
});

it("links directly to a walking route only with valid coordinates and keeps the card closed", () => {
  const props = { venue: { ...venue, lat: -33.86, lng: 151.21 }, saved: false,
    onToggleSave: vi.fn(), onOpen: vi.fn() };
  const { rerender } = render(<VenueCard {...props} />);
  expect(screen.queryByRole("link", { name: /Walking directions/ })).toBeNull();
  rerender(<VenueCard {...props} officeOrigin={{ lat: NaN, lng: 151.2 }} />);
  expect(screen.queryByRole("link", { name: /Walking directions/ })).toBeNull();
  rerender(<VenueCard {...props} officeOrigin={{ lat: -33.87, lng: 151.2 }} />);
  const link = screen.getByRole("link", { name: /Walking directions from office to Restaurant Hubert in Google Maps/ });
  const url = new URL(link.getAttribute("href")!);
  expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    api: "1", origin: "-33.87,151.2", destination: "-33.86,151.21", travelmode: "walking"
  });
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  link.addEventListener("click", event => event.preventDefault());
  fireEvent.click(link);
  expect(props.onOpen).not.toHaveBeenCalled();
});

it("prefers a verified dining room only in business mode and falls back on image errors", () => {
  const thumbnail = "https://i.ytimg.com/vi/example/hqdefault.jpg";
  const room = { url: "/room.jpg", caption: "Main dining room", credit: "Verified venue photo" };
  const photos = [
    { ...room, url: thumbnail },
    { ...room, url: "/unknown.jpg", credit: "Unverified" },
    { ...room, url: "/dish.jpg", caption: "Dessert" },
    room
  ];
  const props = { venue: { ...venue, photos, thumbnail }, saved: false,
    onToggleSave: vi.fn(), onOpen: vi.fn() };
  const { container, rerender } = render(<VenueCard {...props} />);
  const image = () => container.querySelector("[data-venue-media] img")!;
  expect(image()).toHaveAttribute("src", thumbnail);
  rerender(<VenueCard {...props} onDinnerBooking={vi.fn()} />);
  expect(image()).toHaveAttribute("src", room.url);
  expect(image()).toHaveAttribute("alt", room.caption);
  fireEvent.error(image());
  expect(image()).toHaveAttribute("src", thumbnail);
  fireEvent.error(image());
  expect(container.querySelector("[data-venue-header]")).toBeInTheDocument();
});

it("moves focus into filters and returns it to each trigger on Escape", async () => {
  render(<CommandFilterBar filters={DEFAULT_FILTERS} onChange={vi.fn()} cuisines={["French"]}
    topCreators={[]} totalMatching={1} totalVenues={2} gpsActive={false} onRequestGps={vi.fn()} />);
  const more = screen.getByRole("button", { name: "More Filters" });
  fireEvent.click(more);
  const dialog = screen.getByRole("dialog", { name: "Additional filters" });
  await waitFor(() => expect(dialog).toContainElement(document.activeElement as HTMLElement));
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(more).toHaveFocus());
  const cuisine = screen.getByRole("button", { name: "Cuisine" });
  fireEvent.click(cuisine);
  const rail = screen.getByRole("group", { name: "Cuisine" });
  expect(within(rail).getByRole("button", { pressed: true })).toHaveFocus();
  fireEvent.keyDown(document, { key: "Escape" });
  await waitFor(() => expect(cuisine).toHaveFocus());
});
