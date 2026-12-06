import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearPendingRsvp,
  PENDING_RSVP_STORAGE_KEY,
  PENDING_RSVP_TTL_MS,
  readPendingRsvp,
  savePendingRsvp
} from "@/lib/pending-rsvp";

describe("pending-rsvp storage helper", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("saves, reads, and clears a valid pending RSVP intent", () => {
    const now = 1_765_000_000_000;
    savePendingRsvp({
      meetupId: "k57meetup_99",
      status: "going",
      createdAt: now
    });

    expect(readPendingRsvp(now + 1000)).toEqual({
      meetupId: "k57meetup_99",
      status: "going",
      createdAt: now
    });

    clearPendingRsvp();
    expect(readPendingRsvp(now + 1000)).toBeNull();
  });

  it("expires intents older than 15 minutes and clears storage", () => {
    const now = 1_765_000_000_000;
    savePendingRsvp({
      meetupId: "k57meetup_99",
      status: "interested",
      createdAt: now
    });

    expect(readPendingRsvp(now + PENDING_RSVP_TTL_MS)).not.toBeNull();
    expect(readPendingRsvp(now + PENDING_RSVP_TTL_MS + 1)).toBeNull();
    expect(window.sessionStorage.getItem(PENDING_RSVP_STORAGE_KEY)).toBeNull();
  });

  it("rejects invalid meetup IDs, invalid statuses, and tampered storage payloads", () => {
    savePendingRsvp({
      meetupId: "../evil?x=1",
      status: "going",
      createdAt: Date.now()
    });
    expect(window.sessionStorage.getItem(PENDING_RSVP_STORAGE_KEY)).toBeNull();

    window.sessionStorage.setItem(
      PENDING_RSVP_STORAGE_KEY,
      JSON.stringify({
        meetupId: "valid-id",
        status: "admin",
        createdAt: Date.now()
      })
    );
    expect(readPendingRsvp()).toBeNull();
    expect(window.sessionStorage.getItem(PENDING_RSVP_STORAGE_KEY)).toBeNull();

    window.sessionStorage.setItem(PENDING_RSVP_STORAGE_KEY, "{bad-json");
    expect(readPendingRsvp()).toBeNull();
  });

  it("degrades safely when sessionStorage throws", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("SecurityError");
    });

    expect(() =>
      savePendingRsvp({
        meetupId: "safe-id",
        status: "going",
        createdAt: Date.now()
      })
    ).not.toThrow();
    expect(readPendingRsvp()).toBeNull();
    expect(() => clearPendingRsvp()).not.toThrow();
  });
});
