import { describe, expect, it } from "vitest";
import {
  BLUESKY_INTENT_COMPOSE_BASE,
  BLUESKY_MAX_POST_CHARS,
  buildBlueskyPostIntentUrl,
  buildMeetupInviteUrl,
  buildMeetupShortUrl,
  buildMeetupXPostDraft,
  buildTableMatchXPostDraft,
  buildXPostIntentUrl,
  estimateXPostLength,
  sanitizeXViaHandle,
  X_DEFAULT_VIA_HANDLE,
  X_INTENT_POST_BASE,
  X_MAX_POST_CHARS,
  X_MAX_TEXT_WITH_URL_CHARS
} from "@/lib/x-post-intent";

describe("x-post-intent helpers", () => {
  it("builds canonical meetup invite URLs across Sydney and Melbourne", () => {
    expect(
      buildMeetupInviteUrl({
        meetupId: "k57live123",
        venueId: "ho-jiak-haymarket",
        city: "sydney",
        origin: "https://wheresgood.food/"
      })
    ).toBe(
      "https://wheresgood.food/?tab=meetups&table=k57live123&venue=ho-jiak-haymarket"
    );

    expect(
      buildMeetupInviteUrl({
        meetupId: "melb-table-9",
        city: "melbourne",
        origin: "javascript:alert(1)"
      })
    ).toBe("https://wheresgood.food/?tab=meetups&table=melb-table-9&city=melbourne");

    expect(
      buildMeetupShortUrl({
        meetupId: "k57live123",
        city: "sydney",
        origin: "https://wheresgood.food/"
      })
    ).toBe("https://wheresgood.food/t/k57live123");

    expect(
      buildMeetupShortUrl({
        meetupId: "melb-table-9",
        city: "melbourne",
        origin: "https://wheresgood.food"
      })
    ).toBe("https://wheresgood.food/t/melb-table-9?city=melbourne");

    expect(
      buildMeetupShortUrl({
        meetupId: "../evil?x=1",
        city: "sydney",
        origin: "https://user:pass@evil.example/"
      })
    ).toBe("https://wheresgood.food/?tab=meetups");
  });

  it("builds safe Bluesky compose URLs within 300 characters on drafts and helper", () => {
    const bsky = new URL(
      buildBlueskyPostIntentUrl(
        "Looking for 2 people for dinner!",
        "https://wheresgood.food/t/k57live123"
      )
    );
    expect(`${bsky.origin}${bsky.pathname}`).toBe(BLUESKY_INTENT_COMPOSE_BASE);
    expect(bsky.searchParams.get("text")).toBe(
      "Looking for 2 people for dinner!\nhttps://wheresgood.food/t/k57live123"
    );

    const longBsky = new URL(
      buildBlueskyPostIntentUrl(
        "Long message ".repeat(40),
        "https://wheresgood.food/t/k57live123"
      )
    );
    const composed = longBsky.searchParams.get("text") ?? "";
    expect(composed.length).toBeLessThanOrEqual(BLUESKY_MAX_POST_CHARS);
    expect(composed).toContain("https://wheresgood.food/t/k57live123");

    const unsafeBsky = new URL(
      buildBlueskyPostIntentUrl("Dinner", "javascript:alert(1)")
    );
    expect(unsafeBsky.searchParams.get("text")).toBe("Dinner");
  });

  it("rejects unsafe URLs, strips control chars, and enforces X length limits", () => {
    const intent = buildXPostIntentUrl(
      "Hello\x00   world\n\n\nlet's eat!",
      "javascript:alert(1)"
    );
    const parsed = new URL(intent);
    expect(`${parsed.origin}${parsed.pathname}`).toBe(X_INTENT_POST_BASE);
    expect(parsed.searchParams.get("url")).toBeNull();
    expect(parsed.searchParams.get("text")).toBe("Hello world\n\nlet's eat!");

    const credUrlIntent = buildXPostIntentUrl(
      "Check this table",
      "https://user:pass@evil.example/steal"
    );
    expect(new URL(credUrlIntent).searchParams.get("url")).toBeNull();

    const longText = "A".repeat(400);
    const withUrl = new URL(
      buildXPostIntentUrl(longText, "https://wheresgood.food/?tab=meetups")
    );
    const bodyText = withUrl.searchParams.get("text") ?? "";
    expect(bodyText.length).toBeLessThanOrEqual(X_MAX_TEXT_WITH_URL_CHARS);
    expect(bodyText.endsWith("…")).toBe(true);
    expect(
      estimateXPostLength(bodyText, "https://wheresgood.food/?tab=meetups")
    ).toBeLessThanOrEqual(X_MAX_POST_CHARS);

    expect(sanitizeXViaHandle("@wheresgoodfood")).toBe(X_DEFAULT_VIA_HANDLE);
    expect(sanitizeXViaHandle("bad handle!")).toBeNull();
    expect(sanitizeXViaHandle("handle_over_fifteen_chars")).toBeNull();

    const withVia = new URL(
      buildXPostIntentUrl(longText, "https://wheresgood.food/t/abc", {
        via: "@wheresgoodfood"
      })
    );
    const viaBody = withVia.searchParams.get("text") ?? "";
    expect(withVia.searchParams.get("via")).toBe(X_DEFAULT_VIA_HANDLE);
    expect(
      estimateXPostLength(
        viaBody,
        "https://wheresgood.food/t/abc",
        X_DEFAULT_VIA_HANDLE
      )
    ).toBeLessThanOrEqual(X_MAX_POST_CHARS);
    expect(
      estimateXPostLength("Hi", "https://wheresgood.food/t/abc", "wheresgoodfood")
    ).toBe(2 + 1 + 23 + 6 + 14);
  });

  it("formats open-seat, singular/plural, full-table, official side-event, and Melbourne drafts without duplicating venue names", () => {
    const pluralDraft = buildMeetupXPostDraft({
      title: "RL & Agents Table",
      venueName: "Ho Jiak",
      neighborhood: "Haymarket",
      dateGroup: "Tue Dec 8",
      timeLabel: "6:00 PM",
      seatsTotal: 4,
      goingCount: 1,
      bookingMode: "host_first_table",
      city: "sydney",
      inviteUrl: "https://wheresgood.food/?tab=meetups&table=abc123&venue=ho-jiak-haymarket"
    });
    expect(pluralDraft.seatsLeft).toBe(3);
    expect(pluralDraft.text).toContain("Looking for 3 people");
    expect(pluralDraft.text).toContain("RL & Agents Table at Ho Jiak (Haymarket)");
    expect(pluralDraft.text).toContain("(50% off First Table)");
    expect(pluralDraft.text).toContain("#NeurIPS2026");
    expect(new URL(pluralDraft.intentUrl).searchParams.get("via")).toBe(
      X_DEFAULT_VIA_HANDLE
    );
    expect(pluralDraft.charCount).toBeLessThanOrEqual(X_MAX_POST_CHARS);

    const noViaDraft = buildMeetupXPostDraft({
      title: "RL & Agents Table",
      venueName: "Ho Jiak",
      neighborhood: "Haymarket",
      dateGroup: "Tue Dec 8",
      timeLabel: "6:00 PM",
      seatsTotal: 4,
      goingCount: 1,
      bookingMode: "host_first_table",
      city: "sydney",
      inviteUrl: "https://wheresgood.food/t/abc123",
      via: null
    });
    expect(new URL(noViaDraft.intentUrl).searchParams.get("via")).toBeNull();
    const pluralBsky = new URL(pluralDraft.blueskyIntentUrl);
    expect(`${pluralBsky.origin}${pluralBsky.pathname}`).toBe(
      BLUESKY_INTENT_COMPOSE_BASE
    );
    expect(
      (pluralBsky.searchParams.get("text") ?? "").length
    ).toBeLessThanOrEqual(BLUESKY_MAX_POST_CHARS);

    const singularNoDup = buildMeetupXPostDraft({
      title: "NeurIPS Table at Ho Jiak",
      venueName: "Ho Jiak",
      neighborhood: "Haymarket",
      dateGroup: "Tue Dec 8",
      timeLabel: "6:00 PM",
      seatsTotal: 4,
      goingCount: 3,
      bookingMode: "host_eatclub",
      city: "sydney",
      inviteUrl: "https://wheresgood.food/?tab=meetups&table=abc123"
    });
    expect(singularNoDup.seatsLeft).toBe(1);
    expect(singularNoDup.text).toContain("Looking for 1 person to join NeurIPS Table at Ho Jiak (Haymarket)");
    expect(singularNoDup.text).not.toContain("Ho Jiak at Ho Jiak");
    expect(singularNoDup.text).toContain("(EatClub deal)");

    const fullDraft = buildMeetupXPostDraft({
      title: "Melbourne Bakery Run",
      venueName: "Lune Croissanterie",
      neighborhood: "Fitzroy",
      dateGroup: "Wed Dec 9",
      timeLabel: "9:00 AM",
      seatsTotal: 4,
      goingCount: 4,
      bookingMode: "standard",
      city: "melbourne",
      inviteUrl: "https://wheresgood.food/?tab=meetups&table=melb1&city=melbourne"
    });
    expect(fullDraft.seatsLeft).toBe(0);
    expect(fullDraft.text).toContain("Table's full right now");
    expect(fullDraft.text).toContain("#MelbourneFood");

    const officialDraft = buildMeetupXPostDraft({
      title: "Matcha Monday",
      venueName: "Paramount Coffee Project",
      neighborhood: "Surry Hills",
      dateGroup: "Mon Dec 7",
      timeLabel: "9:00 AM",
      seatsTotal: 120,
      goingCount: 40,
      bookingMode: "official_side_event",
      isOfficialSideEvent: true,
      city: "sydney",
      inviteUrl: "https://wheresgood.food/?tab=meetups&table=matcha-monday-neurips"
    });
    expect(officialDraft.text).toContain("Going to Matcha Monday");
    expect(officialDraft.text).toContain("Anyone else from #NeurIPS2026 heading there?");
  });

  it("truncates oversized meetup titles while keeping the city hashtag and total <= 280 weighted chars", () => {
    const draft = buildMeetupXPostDraft({
      title: "Super Long NeurIPS Workshop Afterparty & Research Networking Dinner ".repeat(4),
      venueName: "Firedoor",
      neighborhood: "Surry Hills",
      dateGroup: "Thu Dec 10",
      timeLabel: "7:30 PM",
      seatsTotal: 6,
      goingCount: 2,
      bookingMode: "host_first_table",
      city: "sydney",
      inviteUrl: "https://wheresgood.food/?tab=meetups&table=longtable"
    });
    expect(draft.text.length).toBeLessThanOrEqual(X_MAX_TEXT_WITH_URL_CHARS);
    expect(draft.charCount).toBeLessThanOrEqual(X_MAX_POST_CHARS);
    expect(draft.text.endsWith("#NeurIPS2026")).toBe(true);
  });

  it("formats Table Match drafts safely for secret unrevealed vs revealed tables", () => {
    const secretDraft = buildTableMatchXPostDraft({
      timeWindow: "Thu Dec 10 · 7:30 PM Late Dinner Drop",
      area: "Haymarket",
      openSeats: 2,
      targetSeats: 4,
      cuisines: ["Malaysian & SE Asian", "Thai", "Ramen"],
      firstTableEligible: true,
      city: "sydney",
      inviteUrl: "https://wheresgood.food/?tab=match"
    });
    expect(secretDraft.text).toContain("Looking for 2 more people");
    expect(secretDraft.text).toContain("Secret spot reveals 2h prior");
    expect(secretDraft.text).toContain("(50% off First Table)");
    expect(secretDraft.text).toContain("#NeurIPS2026");

    const revealedDraft = buildTableMatchXPostDraft({
      timeWindow: "Thu Dec 10 · 7:30 PM Late Dinner Drop",
      area: "Haymarket",
      openSeats: 1,
      targetSeats: 4,
      cuisines: ["Malaysian & SE Asian"],
      revealedVenueName: "Ho Jiak Haymarket",
      firstTableEligible: false,
      city: "sydney",
      inviteUrl: "https://wheresgood.food/?tab=meetups&table=live123&venue=ho-jiak-haymarket"
    });
    expect(revealedDraft.text).toContain("Looking for 1 more person");
    expect(revealedDraft.text).toContain("at Ho Jiak Haymarket (Haymarket)");
    expect(new URL(revealedDraft.intentUrl).searchParams.get("via")).toBe(
      X_DEFAULT_VIA_HANDLE
    );
    expect(revealedDraft.charCount).toBeLessThanOrEqual(X_MAX_POST_CHARS);
    expect(revealedDraft.blueskyIntentUrl.startsWith(BLUESKY_INTENT_COMPOSE_BASE)).toBe(true);

    const fullMatchDraft = buildTableMatchXPostDraft({
      timeWindow: "Wed Dec 9 · 7:00 PM Dinner Drop",
      area: "Surry Hills",
      openSeats: 0,
      targetSeats: 4,
      cuisines: ["Italian"],
      revealedVenueName: "Pellegrino 2000",
      city: "sydney",
      inviteUrl: "https://wheresgood.food/?tab=match"
    });
    expect(fullMatchDraft.text).toContain("locked in at Pellegrino 2000");
  });
});
