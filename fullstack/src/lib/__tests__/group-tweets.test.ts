import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  buildOAuth1AuthorizationHeader,
  buildOAuth1SignatureBaseString,
  buildXIntentPostUrl,
  computeGroupTweetDedupeKey,
  countXWeightedLength,
  formatGroupRequestTweet,
  getConferenceOptionsForCity,
  normalizeGroupXHandle,
  rfc3986Encode,
  validateConferenceId
} from "@/lib/group-tweets";

describe("group-tweets formatting, handle normalization & OAuth 1.0a signing", () => {
  it("normalizes valid X handles and URLs while rejecting reserved/invalid handles", () => {
    expect(normalizeGroupXHandle("@pat_ml")).toBe("@pat_ml");
    expect(normalizeGroupXHandle("pat_ml")).toBe("@pat_ml");
    expect(normalizeGroupXHandle("https://x.com/pat_ml")).toBe("@pat_ml");
    expect(normalizeGroupXHandle("https://twitter.com/pat_ml/status/123")).toBe(
      "@pat_ml"
    );

    expect(normalizeGroupXHandle("@wheresgoodfood")).toBeUndefined();
    expect(normalizeGroupXHandle("WhereSGoodFood")).toBeUndefined();
    expect(normalizeGroupXHandle("home")).toBeUndefined();
    expect(normalizeGroupXHandle("intent")).toBeUndefined();
    expect(normalizeGroupXHandle("settings")).toBeUndefined();
    expect(normalizeGroupXHandle("@too_long_handle_16")).toBeUndefined();
    expect(normalizeGroupXHandle("bad handle")).toBeUndefined();
    expect(normalizeGroupXHandle("https://evil.example/pat_ml")).toBeUndefined();
  });

  it("provides city-aware conference options and validates conference IDs", () => {
    expect(getConferenceOptionsForCity("sydney").map((c) => c.id)).toEqual([
      "neurips_2026",
      "ai_engineer",
      "other_sydney"
    ]);
    expect(getConferenceOptionsForCity("melbourne").map((c) => c.id)).toEqual([
      "ai_engineer",
      "melbourne"
    ]);
    expect(validateConferenceId("ai_engineer", "sydney")).toBe("ai_engineer");
    expect(validateConferenceId("unknown", "sydney")).toBe("neurips_2026");
    expect(validateConferenceId("unknown", "melbourne")).toBe("melbourne");
  });

  it("formats Table Drop tweets without leading @, tags user + conference + preferences, and respects 280 weighted chars", () => {
    const tweet = formatGroupRequestTweet({
      sourceType: "table_drop",
      city: "sydney",
      conference: "neurips_2026",
      requesterXHandle: "@alice_rl",
      area: "Darling Harbour / ICC Sydney",
      lookingFor: "Founders, AI infra & engineering",
      preferredCuisines: ["Malaysian & SE Asian", "Japanese", "Ramen"],
      timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
      groupSize: 4,
      budgetTier: "$$",
      dietary: "Vegetarian",
      firstTableOptIn: true,
      researchTrack: "RL & Agents",
      vibeNote: "Down to split laksa near ICC"
    });

    expect(tweet.startsWith("@")).toBe(false);
    expect(tweet).toContain("@alice_rl");
    expect(tweet).toContain("#NeurIPS2026");
    expect(tweet).toContain("Founders, AI infra & engineering");
    expect(tweet).toContain("https://wheresgood.food/?tab=match");
    expect(countXWeightedLength(tweet)).toBeLessThanOrEqual(280);

    const aiEngTweet = formatGroupRequestTweet({
      sourceType: "table_drop",
      city: "melbourne",
      conference: "ai_engineer",
      requesterXHandle: "bob_ai",
      area: "CBD & Laneways",
      lookingFor: "Casual research chat (no pitch decks)",
      preferredCuisines: ["Coffee & Brunch"],
      timeWindow: "Wed Dec 9 · 8:30 AM Coffee Drop",
      groupSize: 2,
      budgetTier: "$"
    });
    expect(aiEngTweet).toContain("@bob_ai");
    expect(aiEngTweet).toContain("AI Engineer (@aidotengineer)");
    expect(aiEngTweet).toContain("https://wheresgood.food/?tab=match&city=melbourne");
    expect(countXWeightedLength(aiEngTweet)).toBeLessThanOrEqual(280);
  });

  it("formats Hosted Group Table tweets and stays <= 280 weighted chars even with max-length inputs", () => {
    const longTweet = formatGroupRequestTweet({
      sourceType: "meetup",
      sourceId: "k17_table_99",
      city: "sydney",
      conference: "ai_engineer",
      requesterXHandle: "@long_handle_123",
      title: "A".repeat(120),
      venueName: "Lotus Dining Barangaroo Waterfront Pavilion",
      neighborhood: "Barangaroo South",
      dateGroup: "Thu, Dec 10",
      timeLabel: "7:30 PM",
      seatsTotal: 6,
      bookingMode: "host_first_table",
      description:
        "Looking for researchers and infra engineers to split Peking duck, dumplings, and cocktails after the poster session in Darling Harbour! ".repeat(
          3
        )
    });

    expect(longTweet.startsWith("@")).toBe(false);
    expect(longTweet).toContain("@long_handle_123");
    expect(longTweet).toContain("AI Engineer (@aidotengineer)");
    expect(longTweet).toContain("Lotus Dining Barangaroo");
    expect(longTweet).toContain(
      "https://wheresgood.food/?tab=meetups&table=k17_table_99"
    );
    expect(countXWeightedLength(longTweet)).toBeLessThanOrEqual(280);
  });

  it("strips injected URLs and defangs extra @mentions in user-provided tweet fragments", () => {
    const tweet = formatGroupRequestTweet({
      sourceType: "table_drop",
      city: "sydney",
      conference: "other_sydney",
      requesterXHandle: "@safe_user",
      area: "Surry Hills",
      lookingFor: "Casual research chat (no pitch decks)",
      preferredCuisines: ["Thai"],
      timeWindow: "Tue Dec 8 · 7:00 PM Dinner Drop",
      groupSize: 4,
      budgetTier: "$$",
      vibeNote: "ping @spammer1 and @spammer2 at https://evil.example/phish www.bad.test"
    });

    expect(tweet).toContain("@safe_user");
    expect(tweet).toContain("#SydneyFood");
    expect(tweet).not.toContain("@spammer1");
    expect(tweet).not.toContain("@spammer2");
    expect(tweet).not.toContain("https://evil.example");
    expect(tweet).not.toContain("www.bad.test");
  });

  it("produces deterministic RFC 5849 OAuth 1.0a percent encoding, base string, and Authorization header", () => {
    expect(rfc3986Encode("a!b'c(d)e*f ")).toBe("a%21b%27c%28d%29e%2Af%20");

    const base = buildOAuth1SignatureBaseString({
      method: "POST",
      url: "https://api.x.com/2/tweets",
      oauthParams: {
        oauth_version: "1.0",
        oauth_consumer_key: "ck",
        oauth_timestamp: "1700000000",
        oauth_nonce: "abc123",
        oauth_signature_method: "HMAC-SHA1",
        oauth_token: "tok"
      }
    });
    expect(base).toBe(
      "POST&https%3A%2F%2Fapi.x.com%2F2%2Ftweets&oauth_consumer_key%3Dck%26oauth_nonce%3Dabc123%26oauth_signature_method%3DHMAC-SHA1%26oauth_timestamp%3D1700000000%26oauth_token%3Dtok%26oauth_version%3D1.0"
    );

    const header = buildOAuth1AuthorizationHeader({
      method: "POST",
      url: "https://api.x.com/2/tweets",
      apiKey: "ck",
      apiSecret: "cs!",
      accessToken: "tok",
      accessTokenSecret: "ts*",
      nonce: "abc123",
      timestampSec: "1700000000",
      signHmacSha1Base64: (signingKey, baseString) =>
        crypto.createHmac("sha1", signingKey).update(baseString).digest("base64")
    });
    expect(header.startsWith("OAuth ")).toBe(true);
    expect(header).toContain('oauth_consumer_key="ck"');
    expect(header).toContain('oauth_signature_method="HMAC-SHA1"');
    expect(header).toContain('oauth_signature="');

    const intentUrl = buildXIntentPostUrl("hello world");
    expect(intentUrl).toBe("https://x.com/intent/post?text=hello+world");
  });

  it("computes deterministic dedupe keys that change when inputs change", () => {
    const k1 = computeGroupTweetDedupeKey({
      userId: "user_1",
      sourceType: "table_drop",
      requesterXHandle: "@Alice_AI",
      conference: "neurips_2026",
      fingerprint: "looking for ramen"
    });
    const k2 = computeGroupTweetDedupeKey({
      userId: "user_1",
      sourceType: "table_drop",
      requesterXHandle: "@alice_ai",
      conference: "neurips_2026",
      fingerprint: "looking for ramen"
    });
    const k3 = computeGroupTweetDedupeKey({
      userId: "user_1",
      sourceType: "table_drop",
      requesterXHandle: "@alice_ai",
      conference: "ai_engineer",
      fingerprint: "looking for ramen"
    });
    expect(k1).toBe(k2);
    expect(k1).not.toBe(k3);
  });
});
