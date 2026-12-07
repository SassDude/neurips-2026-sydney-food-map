import React from "react";
import { act, cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SpinWheelModal } from "@/components/SpinWheelModal";
import { ThemeProvider, ThemeToggle } from "@/components/ThemeProvider";
import { THEME_STORAGE_KEY } from "@/lib/theme";
import { loadAtlasData } from "@/lib/venues-data";

const { venues: SYDNEY_VENUES } = loadAtlasData();
const ICC_HUB = { lat: -33.8752, lng: 151.1997 };

const ORIG_MATCH_MEDIA = Object.getOwnPropertyDescriptor(window, "matchMedia");

describe("ThemeProvider + ThemeToggle reactivity", () => {
  afterEach(() => {
    cleanup();
    window.localStorage.removeItem(THEME_STORAGE_KEY);
    document.documentElement.classList.remove("dark");
    delete document.documentElement.dataset.theme;
    delete document.documentElement.dataset.themePref;
    if (ORIG_MATCH_MEDIA) {
      Object.defineProperty(window, "matchMedia", ORIG_MATCH_MEDIA);
    } else {
      delete (window as unknown as { matchMedia?: unknown }).matchMedia;
    }
    vi.restoreAllMocks();
  });

  it("follows system OS changes in Auto mode, toggles explicitly, and resumes system sync on Auto", async () => {
    let prefersDark = true;
    const listeners = new Set<(e: MediaQueryListEvent) => void>();

    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: query.includes("dark") ? prefersDark : false,
        media: query,
        onchange: null,
        addEventListener: (_event: string, cb: EventListenerOrEventListenerObject) => {
          if (typeof cb === "function") listeners.add(cb as (e: MediaQueryListEvent) => void);
        },
        removeEventListener: (_event: string, cb: EventListenerOrEventListenerObject) => {
          if (typeof cb === "function") listeners.delete(cb as (e: MediaQueryListEvent) => void);
        },
        addListener: (cb: (e: MediaQueryListEvent) => void) => listeners.add(cb),
        removeListener: (cb: (e: MediaQueryListEvent) => void) => listeners.delete(cb),
        dispatchEvent: () => true
      }))
    });

    const user = userEvent.setup();
    render(
      <ThemeProvider>
        <ThemeToggle />
      </ThemeProvider>
    );

    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.dataset.themePref).toBe("system");

    act(() => {
      prefersDark = false;
      listeners.forEach((cb) => cb({ matches: false } as MediaQueryListEvent));
    });
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(document.documentElement.dataset.theme).toBe("light");

    await user.click(screen.getByRole("button", { name: /Switch to dark mode/i }));
    expect(document.documentElement.classList.contains("dark")).toBe(true);
    expect(document.documentElement.dataset.themePref).toBe("dark");
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");

    await user.click(screen.getByRole("button", { name: /^Auto$/i }));
    expect(document.documentElement.dataset.themePref).toBe("system");
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    expect(window.localStorage.getItem(THEME_STORAGE_KEY)).toBe("system");
  });
});

describe("SpinWheelModal — Within 5 km & Friends' Choices", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders Within 5 km slices, spins to reveal a winner, and supports Friends' Choices custom & venue entries", async () => {
    const user = userEvent.setup();
    const onRecordIntent = vi.fn();

    render(
      <SpinWheelModal
        open={true}
        city="sydney"
        cityName="Sydney"
        hubShort="ICC"
        venues={SYDNEY_VENUES}
        userLocation={ICC_HUB}
        distanceOrigin={ICC_HUB}
        liveAreaLabel="Ultimo, Sydney"
        savedIds={new Set()}
        lists={[]}
        reviewStatsByVenue={{}}
        initialMode="nearby"
        initialRadiusKm={5}
        spinDurationMs={0}
        onLocateMe={vi.fn()}
        onRequestArea={vi.fn()}
        onOpenVenue={vi.fn()}
        onHostTable={vi.fn()}
        onRecordIntent={onRecordIntent}
        onToast={vi.fn()}
        onClose={vi.fn()}
      />
    );

    expect(screen.getByRole("tab", { name: /Within 5 km/i })).toHaveAttribute("aria-selected", "true");
    await user.click(screen.getByRole("button", { name: /Spin the Wheel!/i }));

    expect(screen.getByText(/WINNER · #WG-/i)).toBeInTheDocument();
    expect(onRecordIntent).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("tab", { name: /Friends' Choices/i }));

    const friendInput = screen.getByLabelText(/Friend's name/i);
    const choiceInput = screen.getByLabelText(/Add restaurant or custom choice/i);

    await user.type(friendInput, "Maya");
    await user.type(choiceInput, "Ho Jiak");
    await user.click(screen.getByRole("button", { name: /Ho Jiak Haymarket/i }));

    await user.clear(friendInput);
    await user.type(friendInput, "Sam");
    await user.type(choiceInput, "Mystery Dumpling Night");
    await user.click(screen.getByRole("button", { name: /\+ Add/i }));

    expect(screen.getByRole("tab", { name: /Friends' Choices \(2\)/i })).toBeInTheDocument();

    vi.spyOn(Math, "random").mockReturnValue(0.8);
    await user.click(screen.getByRole("button", { name: /Spin the Wheel!/i }));

    expect(screen.getByText(/WINNER · #WG-/i)).toBeInTheDocument();
    expect(screen.getByText(/Picked by Sam/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Mystery Dumpling Night/i).length).toBeGreaterThanOrEqual(2);
  });
});
