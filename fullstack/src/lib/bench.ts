import type { Venue } from "./types";

export interface BenchResult {
  score: number;
  grade: "S" | "A" | "B" | "C";
  tier: "Must Visit" | "Need to Try" | "Strong Pick" | "Local Gem";
  breakdown: {
    consensus: number; // max 30
    google: number;    // max 30
    sentiment: number; // max 20
    buzz: number;      // max 10
    access: number;    // max 10
  };
}

/**
 * RestaurantBench (wheresgood.food composite benchmark 0-100):
 * Transparently combines community citations, Bayesian Google rating x volume,
 * online sentiment, 30-day social momentum, and walkability/deal value.
 */
export function computeBench(venue: Venue): BenchResult {
  if (venue.business_status === "CLOSED_PERMANENTLY") {
    return {
      score: 0,
      grade: "C",
      tier: "Local Gem",
      breakdown: { consensus: 0, google: 0, sentiment: 0, buzz: 0, access: 0 }
    };
  }

  // 1. Community Consensus (0-30 pts)
  const cites = venue.citations || 0;
  const consensus = Math.min(30, cites >= 5 ? 30 : cites === 4 ? 27 : cites === 3 ? 24 : cites === 2 ? 19 : cites === 1 ? 12 : 8);

  // 2. Google / External Platform Rating x Review Volume Bayesian score (0-30 pts)
  let google = 16;
  const fallbackYelp = venue.integrations?.yelp?.rating;
  const fallbackTa = venue.integrations?.tripadvisor?.rating;
  const fallbackFsq =
    typeof venue.integrations?.foursquare?.rating === "number"
      ? venue.integrations.foursquare.maxRating === 10
        ? venue.integrations.foursquare.rating / 2
        : venue.integrations.foursquare.rating
      : undefined;
  const effectiveRating =
    venue.google_rating ?? fallbackYelp ?? fallbackTa ?? fallbackFsq;
  const effectiveReviews =
    venue.google_reviews ??
    venue.integrations?.yelp?.reviewCount ??
    venue.integrations?.tripadvisor?.reviewCount ??
    venue.integrations?.foursquare?.reviewCount ??
    250;

  if (effectiveRating) {
    const ratingNorm = Math.max(0, Math.min(1, (effectiveRating - 3.2) / 1.7));
    const volBoost = Math.min(1, Math.log10(Math.max(10, effectiveReviews)) / 3.8);
    google = Math.round((ratingNorm * 0.72 + volBoost * 0.28) * 30);
  }

  // 3. Online Sentiment (0-20 pts)
  const sentiment = venue.sentiment_score
    ? Math.round((Math.max(40, Math.min(100, venue.sentiment_score)) / 100) * 20)
    : 13;

  // 4. 30-Day Viral Momentum & Media (0-10 pts)
  let buzz = 2;
  if (venue.hot_30d) buzz += 4;
  if (venue.sources.includes("tiktok")) buzz += 2;
  if (venue.sources.includes("instagram") || venue.instagram_handle) buzz += 1;
  if (
    venue.youtube_videos.length +
      venue.tiktok_videos.length +
      venue.instagram_reels.length >
    0
  ) {
    buzz += 1;
  }
  buzz = Math.min(10, buzz);

  // 5. ICC Walkability & Deal Value (0-10 pts)
  let access = venue.walk_min <= 10 ? 8 : venue.walk_min <= 18 ? 6 : venue.walk_min <= 30 ? 4 : 3;
  if (venue.deal) access = Math.min(10, access + 2);
  if (venue.hours_verified) access = Math.min(10, access + 1);

  const score = Math.min(99, consensus + google + sentiment + buzz + access);

  let grade: BenchResult["grade"] = "C";
  let tier: BenchResult["tier"] = "Local Gem";
  if (score >= 82) {
    grade = "S";
    tier = "Must Visit";
  } else if (score >= 70) {
    grade = "A";
    tier = "Need to Try";
  } else if (score >= 58) {
    grade = "B";
    tier = "Strong Pick";
  }

  return {
    score,
    grade,
    tier,
    breakdown: { consensus, google, sentiment, buzz, access }
  };
}
