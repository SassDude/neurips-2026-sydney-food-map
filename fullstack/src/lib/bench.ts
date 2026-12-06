import type { Venue, VenueReviewStats } from "./types";

export interface BenchResult {
  score: number;
  grade: "S" | "A" | "B" | "C";
  tier: "Must Visit" | "Need to Try" | "Strong Pick" | "Local Gem";
  baseScore: number;
  userDelta: number;
  reviewCount: number;
  avgUserRating?: number;
  photoReviewCount: number;
  breakdown: {
    consensus: number; // max 30
    google: number;    // max 30
    sentiment: number; // max 20
    buzz: number;      // max 10
    access: number;    // max 10
  };
}

function classifyScore(score: number): {
  grade: BenchResult["grade"];
  tier: BenchResult["tier"];
} {
  if (score >= 82) return { grade: "S", tier: "Must Visit" };
  if (score >= 70) return { grade: "A", tier: "Need to Try" };
  if (score >= 58) return { grade: "B", tier: "Strong Pick" };
  return { grade: "C", tier: "Local Gem" };
}

/**
 * Aggregate local/offline tried entries into per-venue review telemetry.
 */
export function summarizeTriedEntries(
  entries: Array<{
    venueId: string;
    rating: number;
    note?: string;
    photoUrl?: string;
  }>
): Record<string, VenueReviewStats> {
  const accum = new Map<
    string,
    {
      count: number;
      ratingSum: number;
      positiveCount: number;
      negativeCount: number;
      photoCount: number;
      commentCount: number;
    }
  >();

  for (const entry of entries) {
    if (!entry.venueId) continue;
    const rating = Math.max(1, Math.min(5, Math.round(entry.rating || 5)));
    const cur = accum.get(entry.venueId) ?? {
      count: 0,
      ratingSum: 0,
      positiveCount: 0,
      negativeCount: 0,
      photoCount: 0,
      commentCount: 0
    };
    cur.count += 1;
    cur.ratingSum += rating;
    if (rating >= 4) cur.positiveCount += 1;
    if (rating <= 2) cur.negativeCount += 1;
    if (entry.photoUrl && entry.photoUrl.trim()) cur.photoCount += 1;
    if (entry.note && entry.note.trim()) cur.commentCount += 1;
    accum.set(entry.venueId, cur);
  }

  const out: Record<string, VenueReviewStats> = {};
  for (const [venueId, agg] of accum.entries()) {
    out[venueId] = {
      count: agg.count,
      avgRating: Number((agg.ratingSum / agg.count).toFixed(2)),
      positiveCount: agg.positiveCount,
      negativeCount: agg.negativeCount,
      photoCount: agg.photoCount,
      commentCount: agg.commentCount
    };
  }
  return out;
}

/**
 * RestaurantBench (wheresgood.food composite benchmark 0-100):
 * Transparently combines community citations, Bayesian Google rating x volume,
 * online sentiment, 30-day social momentum, walkability/deal value, and
 * live diner reviews + photos.
 */
export function computeBench(
  venue: Venue,
  reviewStats?: VenueReviewStats
): BenchResult {
  if (venue.business_status === "CLOSED_PERMANENTLY") {
    return {
      score: 0,
      grade: "C",
      tier: "Local Gem",
      baseScore: 0,
      userDelta: 0,
      reviewCount: reviewStats?.count ?? 0,
      avgUserRating: reviewStats?.count
        ? Number(reviewStats.avgRating.toFixed(1))
        : undefined,
      photoReviewCount: reviewStats?.photoCount ?? 0,
      breakdown: { consensus: 0, google: 0, sentiment: 0, buzz: 0, access: 0 }
    };
  }

  // 1. Community Consensus (0-30 pts)
  const cites = venue.citations || 0;
  const baseConsensus = Math.min(
    30,
    cites >= 5
      ? 30
      : cites === 4
        ? 27
        : cites === 3
          ? 24
          : cites === 2
            ? 19
            : cites === 1
              ? 12
              : 8
  );

  // 2. Google / External Platform Rating x Review Volume Bayesian score (0-30 pts)
  let baseGoogle = 16;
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
    baseGoogle = Math.round((ratingNorm * 0.72 + volBoost * 0.28) * 30);
  }

  // 3. Online Sentiment (0-20 pts)
  const baseSentPct = venue.sentiment_score
    ? Math.max(40, Math.min(100, venue.sentiment_score))
    : 65;
  const baseSentiment = venue.sentiment_score
    ? Math.round((baseSentPct / 100) * 20)
    : 13;

  // 4. 30-Day Viral Momentum & Media (0-10 pts)
  let baseBuzz = 2;
  if (venue.hot_30d) baseBuzz += 4;
  if (venue.sources.includes("tiktok")) baseBuzz += 2;
  if (venue.sources.includes("instagram") || venue.instagram_handle) baseBuzz += 1;
  if (
    venue.youtube_videos.length +
      venue.tiktok_videos.length +
      venue.instagram_reels.length >
    0
  ) {
    baseBuzz += 1;
  }
  baseBuzz = Math.min(10, baseBuzz);

  // 5. ICC Walkability & Deal Value (0-10 pts)
  let access = venue.walk_min <= 10 ? 8 : venue.walk_min <= 18 ? 6 : venue.walk_min <= 30 ? 4 : 3;
  if (venue.deal) access = Math.min(10, access + 2);
  if (venue.hours_verified) access = Math.min(10, access + 1);

  const baseScore = Math.min(
    99,
    baseConsensus + baseGoogle + baseSentiment + baseBuzz + access
  );

  if (!reviewStats || reviewStats.count <= 0) {
    const { grade, tier } = classifyScore(baseScore);
    return {
      score: baseScore,
      grade,
      tier,
      baseScore,
      userDelta: 0,
      reviewCount: 0,
      photoReviewCount: 0,
      breakdown: {
        consensus: baseConsensus,
        google: baseGoogle,
        sentiment: baseSentiment,
        buzz: baseBuzz,
        access
      }
    };
  }

  const n = reviewStats.count;
  const avg = Math.max(1, Math.min(5, reviewStats.avgRating));
  const netPositive = reviewStats.positiveCount - reviewStats.negativeCount;
  const consensusAdj = Math.round(
    Math.max(-6, Math.min(6, (netPositive / (Math.abs(netPositive) + 2)) * 6))
  );
  const consensus = Math.max(2, Math.min(30, baseConsensus + consensusAdj));

  let google = baseGoogle;
  if (!effectiveRating) {
    const userGgl = Math.round(6 + ((avg - 1) / 4) * 22);
    const w = Math.min(0.4, n / (n + 3));
    google = Math.round(baseGoogle * (1 - w) + userGgl * w);
  }

  const userSentPct = Math.max(15, Math.min(100, avg * 20));
  const sentWeight = Math.min(0.55, n / (n + 3));
  const blendedSentPct = baseSentPct * (1 - sentWeight) + userSentPct * sentWeight;
  const sentiment = Math.round(
    (Math.max(15, Math.min(100, blendedSentPct)) / 100) * 20
  );

  let buzz = baseBuzz;
  if (avg >= 3.5) {
    buzz = Math.min(10, buzz + 1 + (reviewStats.photoCount > 0 ? 1 : 0));
  } else if (avg <= 2.2) {
    buzz = Math.max(0, buzz - 1);
  }

  const score = Math.max(
    1,
    Math.min(99, consensus + google + sentiment + buzz + access)
  );
  const userDelta = score - baseScore;
  const { grade, tier } = classifyScore(score);

  return {
    score,
    grade,
    tier,
    baseScore,
    userDelta,
    reviewCount: n,
    avgUserRating: Number(avg.toFixed(1)),
    photoReviewCount: reviewStats.photoCount,
    breakdown: { consensus, google, sentiment, buzz, access }
  };
}
