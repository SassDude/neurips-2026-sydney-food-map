import React from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarSyncModal } from "@/components/BenchAndListsViews";
import { BookingModal } from "@/components/BookingModal";
import {
  CitySwitcherModal,
  type CityVoteSummary
} from "@/components/CityAndTrends";
import { ListCollabModal } from "@/components/ListCollabModal";
import { ListExportModal } from "@/components/ListExportModal";
import { AuthModal, SocialImportModal } from "@/components/Modals";
import { FeedbackModal } from "@/components/FeedbackModal";
import { SubmitSpotModal } from "@/components/SubmitSpotModal";
import { VenueSheet } from "@/components/VenueSheet";
import { WatchListModal } from "@/components/WatchListModal";
import { __resetModalLockForTests } from "@/lib/modal-lock";
import type { UserListItem, Venue } from "@/lib/types";

const IOS_SAFARI_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const DESKTOP_CHROME_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

function setNavigatorEnv(ua: string, platform = "MacIntel", maxTouchPoints = 0) {
  Object.defineProperty(window.navigator, "userAgent", {
    value: ua,
    configurable: true
  });
  Object.defineProperty(window.navigator, "platform", {
    value: platform,
    configurable: true
  });
  Object.defineProperty(window.navigator, "maxTouchPoints", {
    value: maxTouchPoints,
    configurable: true
  });
}

function createFakeVisualViewport(initial: {
  height: number;
  offsetTop?: number;
}) {
  const listeners = new Map<string, Set<EventListener>>();
  const vp = {
    height: initial.height,
    offsetTop: initial.offsetTop ?? 0,
    width: 390,
    offsetLeft: 0,
    pageTop: 0,
    pageLeft: 0,
    scale: 1,
    addEventListener(type: string, cb: EventListener) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb);
    },
    removeEventListener(type: string, cb: EventListener) {
      listeners.get(type)?.delete(cb);
    },
    emit(type: string, next?: { height?: number; offsetTop?: number }) {
      if (next?.height !== undefined) vp.height = next.height;
      if (next?.offsetTop !== undefined) vp.offsetTop = next.offsetTop;
      const evt = new Event(type);
      for (const cb of listeners.get(type) ?? []) {
        cb(evt);
      }
    }
  };
  return vp;
}

function dispatchSingleTouchMove(target: EventTarget): Event {
  const evt = new Event("touchmove", { bubbles: true, cancelable: true });
  Object.defineProperty(evt, "touches", {
    value: [{ identifier: 1 }],
    configurable: true
  });
  target.dispatchEvent(evt);
  return evt;
}

describe("iOS Safari modal hit-testing, scroll lock & viewport safety", () => {
  const originalUa = window.navigator.userAgent;
  const originalPlatform = window.navigator.platform;
  const originalMaxTouch = window.navigator.maxTouchPoints;
  const originalInnerHeight = window.innerHeight;
  const originalVisualViewport = window.visualViewport;

  beforeEach(() => {
    setNavigatorEnv(DESKTOP_CHROME_UA, "MacIntel", 0);
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
  });

  afterEach(() => {
    cleanup();
    __resetModalLockForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
    setNavigatorEnv(originalUa, originalPlatform, originalMaxTouch);
    Object.defineProperty(window, "innerHeight", {
      value: originalInnerHeight,
      configurable: true
    });
    Object.defineProperty(window, "visualViewport", {
      value: originalVisualViewport,
      configurable: true
    });
    document.documentElement.style.overflow = "";
    document.body.style.overflow = "";
  });

  it("closes CalendarSyncModal via ×, Done, sibling backdrop button, and Escape, while ignoring drag-out from input", async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSetEvents = vi.fn();

    render(
      <CalendarSyncModal
        open
        onClose={onClose}
        events={[]}
        onSetEvents={onSetEvents}
      />
    );

    const dialog = screen.getByRole("dialog", { name: "Sync Calendar" });
    expect(dialog).toBeInTheDocument();

    // Dragging from inside an input onto backdrop (click detail=1 without backdrop pointerdown) must NOT close
    const urlInput = screen.getByLabelText(/\.ics Calendar URL/i);
    const backdropBtn = screen.getByLabelText(
      "Close Sync Calendar"
    );
    fireEvent.pointerDown(urlInput);
    fireEvent.click(backdropBtn, { detail: 1 });
    expect(onClose).not.toHaveBeenCalled();

    // Clicking × closes
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(onClose).toHaveBeenCalledTimes(1);

    // Clicking Done closes
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(onClose).toHaveBeenCalledTimes(2);

    // Clicking backdrop button properly closes
    await user.click(backdropBtn);
    expect(onClose).toHaveBeenCalledTimes(3);

    // Escape closes
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(4);

    // Load NeurIPS Daytime Schedule button works and updates events
    await user.click(
      screen.getByRole("button", { name: /Load NeurIPS Daytime Schedule/i })
    );
    expect(onSetEvents).toHaveBeenCalledTimes(1);
    expect(onSetEvents.mock.calls[0][0]).toHaveLength(5);
    expect(
      screen.getByText(/Loaded NeurIPS 2026 daytime conference sessions/i)
    ).toBeInTheDocument();
  });

  it("never mutates html/body overflow on iOS Safari and scopes touchmove prevention to non-scrollable modal areas", () => {
    setNavigatorEnv(IOS_SAFARI_UA, "iPhone", 5);

    const { unmount } = render(
      <CalendarSyncModal
        open
        onClose={vi.fn()}
        events={[]}
        onSetEvents={vi.fn()}
      />
    );

    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.overflow).toBe("");

    const backdropBtn = screen.getByLabelText(
      "Close Sync Calendar"
    );
    const backdropMove = dispatchSingleTouchMove(backdropBtn);
    expect(backdropMove.defaultPrevented).toBe(true);

    const urlInput = screen.getByLabelText(/\.ics Calendar URL/i);
    const inputMove = dispatchSingleTouchMove(urlInput);
    expect(inputMove.defaultPrevented).toBe(false);

    const scrollArea = document.querySelector(
      '[data-modal-scroll="true"]'
    ) as HTMLElement;
    expect(scrollArea).toBeTruthy();

    // When scroll area does not overflow, touchmove is blocked to prevent background rubber-band
    Object.defineProperty(scrollArea, "scrollHeight", {
      value: 300,
      configurable: true
    });
    Object.defineProperty(scrollArea, "clientHeight", {
      value: 300,
      configurable: true
    });
    const nonOverflowMove = dispatchSingleTouchMove(scrollArea);
    expect(nonOverflowMove.defaultPrevented).toBe(true);

    // When scroll area overflows, touchmove is allowed so inner modal scrolls smoothly
    Object.defineProperty(scrollArea, "scrollHeight", {
      value: 620,
      configurable: true
    });
    const overflowMove = dispatchSingleTouchMove(scrollArea);
    expect(overflowMove.defaultPrevented).toBe(false);

    // Cleanup removes document touchmove listener on unmount
    unmount();
    const afterUnmountMove = dispatchSingleTouchMove(document.body);
    expect(afterUnmountMove.defaultPrevented).toBe(false);
  });

  it("ref-counts body overflow lock on non-iOS browsers without mutating html overflow and ignores unstable onClose re-renders", () => {
    setNavigatorEnv(DESKTOP_CHROME_UA, "MacIntel", 0);
    document.body.style.overflow = "auto";

    const addSpy = vi.spyOn(document, "addEventListener");
    const firstRender = render(
      <>
        <CalendarSyncModal
          open
          onClose={() => {}}
          events={[]}
          onSetEvents={vi.fn()}
        />
        <AuthModal
          open
          onClose={() => {}}
          user={null}
          onLocalSignIn={vi.fn()}
          onSignOut={vi.fn()}
        />
      </>
    );

    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.overflow).toBe("hidden");

    // Re-rendering with new inline onClose closures must not churn scroll locks
    const prevBodyOverflow = document.body.style.overflow;
    firstRender.rerender(
      <>
        <CalendarSyncModal
          open
          onClose={() => {}}
          events={[]}
          onSetEvents={vi.fn()}
        />
        <AuthModal
          open
          onClose={() => {}}
          user={null}
          onLocalSignIn={vi.fn()}
          onSignOut={vi.fn()}
        />
      </>
    );
    expect(document.body.style.overflow).toBe(prevBodyOverflow);
    expect(addSpy).not.toHaveBeenCalledWith(
      "touchmove",
      expect.any(Function),
      expect.anything()
    );

    // Closing one overlapping modal keeps body locked while the second modal remains open
    firstRender.rerender(
      <>
        <CalendarSyncModal
          open={false}
          onClose={() => {}}
          events={[]}
          onSetEvents={vi.fn()}
        />
        <AuthModal
          open
          onClose={() => {}}
          user={null}
          onLocalSignIn={vi.fn()}
          onSignOut={vi.fn()}
        />
      </>
    );
    expect(document.body.style.overflow).toBe("hidden");

    // Closing the final modal restores the prior body overflow value
    firstRender.rerender(
      <>
        <CalendarSyncModal
          open={false}
          onClose={() => {}}
          events={[]}
          onSetEvents={vi.fn()}
        />
        <AuthModal
          open={false}
          onClose={() => {}}
          user={null}
          onLocalSignIn={vi.fn()}
          onSignOut={vi.fn()}
        />
      </>
    );
    expect(document.body.style.overflow).toBe("auto");
    expect(document.documentElement.style.overflow).toBe("");
  });

  it("handles visualViewport keyboard resize without moving fixed inset-0 or reacting to small offsetTop shifts", () => {
    vi.useFakeTimers();
    Object.defineProperty(window, "innerHeight", {
      value: 844,
      configurable: true
    });
    const fakeVp = createFakeVisualViewport({ height: 844, offsetTop: 0 });
    Object.defineProperty(window, "visualViewport", {
      value: fakeVp,
      configurable: true
    });

    render(
      <CalendarSyncModal
        open
        onClose={vi.fn()}
        events={[]}
        onSetEvents={vi.fn()}
      />
    );

    const dialog = screen.getByRole("dialog", { name: "Sync Calendar" });
    const card = dialog.querySelector(".anim-modal-fade") as HTMLElement;
    expect(dialog.className).toContain("inset-0");
    expect(dialog.style.top).toBe("");
    expect(card.style.maxHeight).toBe("");

    // Small offsetTop drift with Safari toolbar (no virtual keyboard) must NOT alter modal layout
    act(() => {
      fakeVp.emit("scroll", { height: 820, offsetTop: 24 });
    });
    expect(dialog.style.top).toBe("");
    expect(dialog.style.paddingBottom).toBe("");
    expect(card.style.maxHeight).toBe("");

    // Genuine virtual keyboard open constrains card maxHeight & bottom padding while preserving inset-0
    act(() => {
      fakeVp.emit("resize", { height: 360, offsetTop: 0 });
    });
    expect(dialog.className).toContain("inset-0");
    expect(dialog.style.top).toBe("");
    expect(dialog.style.paddingBottom).toBe("500px");
    expect(card.style.maxHeight).toBe("312px");

    // Closing keyboard debounces 150ms so Done/Close tap doesn't jump away mid-tap
    act(() => {
      fakeVp.emit("resize", { height: 844, offsetTop: 0 });
    });
    expect(dialog.style.paddingBottom).toBe("500px");

    act(() => {
      vi.advanceTimersByTime(150);
    });
    expect(dialog.style.paddingBottom).toBe("");
    expect(card.style.maxHeight).toBe("");
  });

  it("dismisses AuthModal, SocialImportModal, SubmitSpotModal, and CitySwitcherModal via close & backdrop buttons", async () => {
    const user = userEvent.setup();
    const emptyVotes: CityVoteSummary = { counts: {}, nominations: {} };

    const authClose = vi.fn();
    const socialClose = vi.fn();
    const submitClose = vi.fn();
    const cityClose = vi.fn();

    const { rerender } = render(
      <AuthModal
        open
        onClose={authClose}
        user={null}
        onLocalSignIn={vi.fn()}
        onSignOut={vi.fn()}
      />
    );
    expect(screen.getByRole("dialog", { name: /Sign In & Sync Live/i }).className).toContain(
      "z-[80]"
    );
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(
      screen.getByLabelText( "Close Account sign in" )
    );
    expect(authClose).toHaveBeenCalledTimes(2);

    rerender(
      <SocialImportModal
        open
        onClose={socialClose}
        onMatchedVenueSave={vi.fn()}
      />
    );
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(
      screen.getByLabelText(
        "Close Sync TikTok, Instagram Reel, or YouTube Short"
      )
    );
    expect(socialClose).toHaveBeenCalledTimes(2);

    rerender(
      <SubmitSpotModal
        open
        onClose={submitClose}
        user={null}
        onOpenAuth={vi.fn()}
        onSubmitSpot={vi.fn()}
      />
    );
    expect(
      screen.getByRole("dialog", { name: /Submit a missing Sydney spot/i })
        .className
    ).toContain("z-[75]");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(
      screen.getByLabelText( /Close Submit a missing Sydney spot/i )
    );
    expect(submitClose).toHaveBeenCalledTimes(2);

    rerender(
      <CitySwitcherModal
        open
        onClose={cityClose}
        cityVotes={emptyVotes}
        onVoteCity={vi.fn()}
      />
    );
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(
      screen.getByLabelText( "Close City Editions" )
    );
    expect(cityClose).toHaveBeenCalledTimes(2);
  });

  it("dismisses ListCollabModal, ListExportModal, WatchListModal, and VenueSheet + photo lightbox independently", async () => {
    const user = userEvent.setup();
    const testVenue: Venue = {
      id: "single-o",
      city: "sydney",
      canonical_name: "single-o",
      name: "Single O",
      rank: 1,
      tier: "A",
      citations: 5,
      recent_30d_mentions: 2,
      hot_30d: true,
      business_status: "OPERATIONAL",
      last_verified_label: "Verified",
      category: "Cafe",
      cuisine: "Specialty Coffee",
      neighborhood: "Surry Hills",
      address: "60-64 Reservoir St, Surry Hills NSW 2010",
      lat: -33.8812,
      lng: 151.2098,
      dist_km: 1.4,
      walk_min: 18,
      transit_label: "10m light rail from ICC",
      tips: "Try the filter flight.",
      pros: ["Fast service", "Great espresso"],
      dietary_tags: ["Vegetarian"],
      sources: ["https://x.com/test/status/1"],
      handles: [],
      creators: [],
      photos: [
        {
          url: "https://example.com/single-o.jpg",
          caption: "Signature espresso",
          credit: "Test"
        }
      ],
      tiktok_videos: [],
      instagram_reels: [],
      youtube_videos: [],
      featured_reviews: [],
      urls: {
        google_maps_exact: "https://maps.google.com/?q=Single+O",
        directions_from_here: "https://maps.google.com/?q=Single+O",
        directions_from_icc: "https://maps.google.com/?q=Single+O",
        apple_maps: "https://maps.apple.com/?q=Single+O",
        tiktok_search: "https://www.tiktok.com/search?q=Single+O",
        instagram_direct: "https://www.instagram.com/",
        google_reviews: "https://maps.google.com/?q=Single+O",
        opentable_search: "https://www.opentable.com/",
        yelp_search: "https://www.yelp.com/",
        zomato_search: "https://www.zomato.com/",
        tripadvisor_search: "https://www.tripadvisor.com/",
        foursquare_search: "https://foursquare.com/",
        resy_search: "https://resy.com/",
        broadsheet_search: "https://www.broadsheet.com.au/",
        goodfood_search: "https://www.goodfood.com.au/",
        timeout_search: "https://www.timeout.com/",
        concrete_playground_search: "https://concreteplayground.com/",
        ubereats_search: "https://www.ubereats.com/",
        doordash_search: "https://www.doordash.com/",
        uber_ride: "https://m.uber.com/",
        osm_map: "https://www.openstreetmap.org/"
      }
    };
    const testList: UserListItem = {
      id: "list-1",
      city: "sydney",
      title: "Morning Coffee Crawl",
      description: "Best filter coffee near ICC",
      authorName: "Ada",
      authorHandle: "@ada",
      venueIds: [testVenue.id],
      isPublic: true,
      upvotes: 4,
      createdAtLabel: "today"
    };

    const collabClose = vi.fn();
    const exportClose = vi.fn();
    const watchClose = vi.fn();
    const sheetClose = vi.fn();

    const { rerender } = render(
      <ListCollabModal
        open
        onClose={collabClose}
        list={testList}
        venues={[testVenue]}
        isSignedIn
        onRequireAuth={vi.fn()}
        onManageCollab={vi.fn()}
        onRemoveCollaborator={vi.fn()}
        onAddSpotToList={vi.fn()}
        onToast={vi.fn()}
      />
    );
    expect(
      screen.getByRole("dialog", { name: "Morning Coffee Crawl" }).className
    ).toContain("z-[70]");
    await user.click(screen.getByRole("button", { name: "Close collaboration settings" }));
    await user.click(
      screen.getByLabelText( "Close Collaborate on Morning Coffee Crawl" )
    );
    expect(collabClose).toHaveBeenCalledTimes(2);

    rerender(
      <ListExportModal
        list={testList}
        venues={[testVenue]}
        exportHistory={[]}
        onClose={exportClose}
        onExportTracked={vi.fn()}
      />
    );
    expect(
      screen.getByRole("dialog", { name: "Export Morning Coffee Crawl to Google Maps" })
        .className
    ).toContain("z-[70]");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(
      screen.getByLabelText(
        "Close Export Morning Coffee Crawl to Google Maps"
      )
    );
    expect(exportClose).toHaveBeenCalledTimes(2);

    rerender(
      <WatchListModal
        list={testList}
        venues={[testVenue]}
        savedIds={new Set([testVenue.id])}
        onClose={watchClose}
        onOpenVenue={vi.fn()}
        onExportList={vi.fn()}
      />
    );
    expect(
      screen.getByRole("dialog", { name: "Watch Morning Coffee Crawl" }).className
    ).toContain("z-[70]");
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(
      screen.getByLabelText( "Close Watch Morning Coffee Crawl" )
    );
    expect(watchClose).toHaveBeenCalledTimes(2);

    rerender(
      <VenueSheet
        venue={testVenue}
        saved={false}
        calendarEvents={[]}
        referralOverrides={{ ft: "", ec: "" }}
        onClose={sheetClose}
        onToggleSave={vi.fn()}
        onSaveTried={vi.fn()}
        onOpenCalendarSync={vi.fn()}
        onFilterByCreator={vi.fn()}
        onAttachMedia={vi.fn()}
        onHostMeetupAtVenue={vi.fn()}
      />
    );

    const sheetDialog = screen.getByRole("dialog", { name: "Single O" });
    expect(sheetDialog.className).toContain("z-50");
    expect(sheetDialog.parentElement).toBe(document.body);

    // Open gallery photo -> opens lightbox (z-[60]) above VenueSheet (z-50)
    await user.click(screen.getByAltText("Signature espresso"));
    const lightboxDialog = screen.getByRole("dialog", { name: "Enlarged venue photo" });
    expect(lightboxDialog.className).toContain("z-[60]");

    // Dismissing lightbox via its sibling backdrop button closes only the lightbox
    await user.click(screen.getByLabelText("Close photo preview", { selector: "[data-modal-backdrop]" }));
    expect(screen.queryByRole("dialog", { name: "Enlarged venue photo" })).toBeNull();
    expect(screen.getByRole("dialog", { name: "Single O" })).toBeInTheDocument();
    expect(sheetClose).not.toHaveBeenCalled();

    // Reopen photo and dismiss via foreground close button
    await user.click(screen.getByAltText("Signature espresso"));
    expect(screen.getByRole("dialog", { name: "Enlarged venue photo" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Close photo preview" }));
    expect(screen.queryByRole("dialog", { name: "Enlarged venue photo" })).toBeNull();
    expect(sheetClose).not.toHaveBeenCalled();

    // Now dismiss VenueSheet via close button & backdrop button
    await user.click(screen.getByRole("button", { name: "Close venue details" }));
    await user.click(screen.getByLabelText( "Close Single O" ));
    expect(sheetClose).toHaveBeenCalledTimes(2);

    const bookingClose = vi.fn();
    rerender(
      <BookingModal
        venue={testVenue}
        calendarEvents={[]}
        onClose={bookingClose}
      />
    );
    const bookingDialog = screen.getByRole("dialog", {
      name: "Book Single O"
    });
    expect(bookingDialog.className).toContain("z-[70]");
    expect(bookingDialog.parentElement).toBe(document.body);
    await user.click(screen.getByRole("button", { name: "Close booking dialog" }));
    await user.click(
      screen.getByLabelText( "Close Book table at Single O" )
    );
    expect(bookingClose).toHaveBeenCalledTimes(2);
  });

  it("describes public exposure before entry and offers a safe exit even with a complete draft", async () => {
    const onClose = vi.fn();
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockRejectedValue(new Error("Unexpected request"));
    render(
      <FeedbackModal open onClose={onClose}
        prefill={{ title: "Wrong hours", details: "The venue closes at noon." }} />
    );
    const warning = /report and optional handle may be public on GitHub/i;
    const form = screen.getByRole("form", { name: /Send Feedback/ });
    expect(form).toHaveAccessibleDescription(warning);
    expect(form).toHaveAccessibleDescription(/confidential complaints or deletion requests/i);
    const guidance = screen.getByRole("region", { name: /private help or data deletion/i });
    expect(guidance).toHaveTextContent(/speak privately with your facilitator/i);
    expect(guidance).toHaveTextContent(/stop and close the trial tabs without sharing results/i);
    expect(guidance.querySelector("a")).toBeNull();
    const exit = screen.getByRole("button", { name: "Close without sending" });
    expect(exit.compareDocumentPosition(screen.getByRole("group", { name: "Category" })) &
      Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const name of [/Summary/, /Details/, /Public Handle/]) {
      expect(screen.getByRole("textbox", { name })).toHaveAccessibleDescription(warning);
    }
    expect(screen.getByRole("textbox", { name: /Details/ })).toHaveAccessibleDescription(/guest links, passwords and codes/i);
    expect(screen.getByRole("textbox", { name: /Private Contact/ })).toHaveAccessibleDescription(
      /stays off GitHub.*does not make your report private or guarantee a reply/i
    );
    expect(screen.getByRole("button", { name: "Submit Feedback" })).toHaveAccessibleDescription(warning);
    await userEvent.setup().click(exit);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("renders FeedbackModal via iOS-safe ModalShell, enforces touchmove guard, and handles pr_opened & queued responses", async () => {
    setNavigatorEnv(IOS_SAFARI_UA, "iPhone", 5);
    const user = userEvent.setup();
    const onClose = vi.fn();
    const onSubmitted = vi.fn();

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            mode: "pr_opened",
            feedbackKey: "fb-20261207-a1b2c3d4",
            prNumber: 77,
            prUrl:
              "https://github.com/SassDude/neurips-2026-sydney-food-map/pull/77"
          }),
          { status: 201, headers: { "Content-Type": "application/json" } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            ok: true,
            mode: "queued",
            feedbackKey: "fb-20261207-deadbeef"
          }),
          { status: 202, headers: { "Content-Type": "application/json" } }
        )
      );

    render(
      <FeedbackModal
        open
        onClose={onClose}
        city="sydney"
        activeTab="timeline"
        onSubmitted={onSubmitted}
      />
    );

    const dialog = screen.getByRole("dialog", { name: /Send Feedback.*Sydney/i });
    expect(dialog.className).toContain("z-[75]");
    expect(dialog.parentElement).toBe(document.body);
    expect(document.documentElement.style.overflow).toBe("");
    expect(document.body.style.overflow).toBe("");

    const scrollArea = dialog.querySelector(
      '[data-modal-scroll="true"]'
    ) as HTMLElement;
    expect(scrollArea).toBeTruthy();
    Object.defineProperty(scrollArea, "scrollHeight", {
      value: 300,
      configurable: true
    });
    Object.defineProperty(scrollArea, "clientHeight", {
      value: 300,
      configurable: true
    });
    const blockedMove = dispatchSingleTouchMove(scrollArea);
    expect(blockedMove.defaultPrevented).toBe(true);

    // Submit PR-opened feedback
    await user.type(
      screen.getByPlaceholderText(/Map pins fail to open/i),
      "Map filter chip clipped on iOS"
    );
    await user.type(
      screen.getByPlaceholderText(/What happened/i),
      "Opening the map filter sheet cuts off the bottom row on iOS Safari."
    );
    await user.click(screen.getByRole("button", { name: "Submit Feedback" }));

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const prLink = await screen.findByRole("link", {
      name: /View GitHub PR #77/i
    });
    expect(prLink).toHaveAttribute(
      "href",
      "https://github.com/SassDude/neurips-2026-sydney-food-map/pull/77"
    );
    expect(onSubmitted).toHaveBeenCalledWith(
      expect.objectContaining({
        mode: "pr_opened",
        feedbackKey: "fb-20261207-a1b2c3d4",
        prNumber: 77
      })
    );

    // Reset and submit queued fallback response
    await user.click(screen.getByRole("button", { name: "Send Another" }));
    await user.type(
      screen.getByPlaceholderText(/Map pins fail to open/i),
      "Add late night ramen filter"
    );
    await user.type(
      screen.getByPlaceholderText(/What happened/i),
      "Would love a quick chip for places open past 11pm near Haymarket."
    );
    await user.click(screen.getByRole("button", { name: "Submit Feedback" }));

    const status = await screen.findByRole("status");
    expect(status).toHaveTextContent("Feedback queued for review");
    expect(status).toHaveTextContent("It may be published on GitHub.");
    expect(status).not.toHaveTextContent(/maintainer alert/i);

    // Dismiss via ×, backdrop button, and Escape
    await user.click(screen.getByRole("button", { name: "Close" }));
    await user.click(screen.getByLabelText( "Close Send Feedback" ));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(3);
  });
});
