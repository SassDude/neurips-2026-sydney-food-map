export interface MatchableVenue {
  id: string;
  name: string;
  neighborhood: string;
  cuisine: string;
  tier: string;
  business_status?: string;
  instagram_handle?: string;
  lat: number;
  lng: number;
}

export interface VenueMatchCandidate {
  id: string;
  name: string;
  neighborhood: string;
  cuisine: string;
  score: number;
}

const MATCH_STOPWORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "from",
  "that",
  "this",
  "bar",
  "cafe",
  "coffee",
  "restaurant",
  "dining",
  "kitchen",
  "house",
  "roasters",
  "bakery",
  "hotel",
  "tavern",
  "bistro",
  "eatery",
  "sydney",
  "cbd",
  "nsw",
  "australia"
]);

export function normalizeMatchText(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['’`]+/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6_371_000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function extractHashtagSlugs(rawText: string): Set<string> {
  const out = new Set<string>();
  const matches = rawText.match(/#[A-Za-z0-9_\u00C0-\u024F]{3,60}/g);
  if (!matches) return out;
  for (const tag of matches) {
    const norm = normalizeMatchText(tag.slice(1)).replace(/\s+/g, "");
    if (norm.length >= 5) out.add(norm);
  }
  return out;
}

function hasWordBoundaryMatch(paddedHaystack: string, needleNorm: string): boolean {
  if (!needleNorm || needleNorm.length < 3) return false;
  return paddedHaystack.includes(` ${needleNorm} `);
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function getSignificantTokens(norm: string): string[] {
  return norm
    .split(" ")
    .filter((tok) => tok.length >= 3 && !MATCH_STOPWORDS.has(tok));
}

export function matchVenuesFromShare(args: {
  venues: MatchableVenue[];
  text?: string;
  url?: string;
  lat?: number;
  lng?: number;
}): {
  matchedVenue?: VenueMatchCandidate;
  suggestions: VenueMatchCandidate[];
} {
  const rawCombined = [args.text ?? "", args.url ?? ""].filter(Boolean).join(" ");
  const hayNorm = normalizeMatchText(rawCombined);
  const paddedHay = hayNorm ? ` ${hayNorm} ` : "";
  const hayTokens = new Set(getSignificantTokens(hayNorm));
  const hashtags = extractHashtagSlugs(args.text ?? "");
  const hasCoords =
    typeof args.lat === "number" &&
    typeof args.lng === "number" &&
    Number.isFinite(args.lat) &&
    Number.isFinite(args.lng);

  const rawLower = rawCombined.toLowerCase();
  const scored: VenueMatchCandidate[] = [];

  for (const v of args.venues) {
    if (
      v.tier === "hq" ||
      v.tier === "precinct" ||
      v.business_status === "CLOSED_PERMANENTLY"
    ) {
      continue;
    }

    let score = 0;

    const fullNorm = normalizeMatchText(v.name);
    const fullTokens = getSignificantTokens(fullNorm);
    const hasAnyTokenOverlap =
      fullTokens.length > 0 && fullTokens.some((t) => hayTokens.has(t));

    // 1. Coordinate proximity match (<= 75m)
    if (hasCoords && Number.isFinite(v.lat) && Number.isFinite(v.lng)) {
      const distM = haversineMeters(args.lat!, args.lng!, v.lat, v.lng);
      if (distM <= 75) {
        const proximityBonus = Math.round((75 - distM) / 15);
        score = Math.max(
          score,
          (hasAnyTokenOverlap ? 140 : 100) + proximityBonus
        );
      }
    }

    // 2. Exact Instagram handle match
    if (v.instagram_handle) {
      const cleanHandle = v.instagram_handle.trim().replace(/^@+/, "").toLowerCase();
      if (cleanHandle.length >= 3) {
        const handleRe = new RegExp(
          `(?:^|[^a-z0-9._])@?${escapeRegExp(cleanHandle)}(?:$|[^a-z0-9._])`
        );
        if (handleRe.test(rawLower)) {
          score = Math.max(score, 95);
        }
      }
    }

    // 3. Word-boundary full normalized venue name match
    if (paddedHay && hasWordBoundaryMatch(paddedHay, fullNorm)) {
      score = Math.max(score, 85 + Math.min(fullNorm.length, 25));
    }

    // 4. Word-boundary base-name alias match (strip trailing parentheticals like "(CBD)")
    const baseRaw = v.name.replace(/\s*\([^)]*\)\s*$/, "").trim();
    const baseNorm = baseRaw !== v.name ? normalizeMatchText(baseRaw) : "";
    if (paddedHay && baseNorm.length >= 4 && hasWordBoundaryMatch(paddedHay, baseNorm)) {
      score = Math.max(score, 75 + Math.min(baseNorm.length, 20));
    }

    // 5. Hashtag compact slug match (e.g. #singleo, #bartottis, #hojiak)
    const compactFull = fullNorm.replace(/\s+/g, "");
    const compactBase = baseNorm.replace(/\s+/g, "");
    if (
      (compactFull.length >= 5 && hashtags.has(compactFull)) ||
      (compactBase.length >= 5 && hashtags.has(compactBase))
    ) {
      score = Math.max(score, 70);
    }

    // 6. Token overlap for suggestion chips (capped below auto-match threshold 70)
    if (score === 0 && fullTokens.length > 0 && hayTokens.size > 0) {
      let hits = 0;
      for (const tok of fullTokens) {
        if (hayTokens.has(tok)) hits += 1;
      }
      if (hits > 0) {
        const ratio = hits / fullTokens.length;
        const overlapScore = Math.min(55, Math.round(25 + ratio * 25 + (hits > 1 ? 5 : 0)));
        score = overlapScore;
      }
    }

    if (score >= 25) {
      scored.push({
        id: v.id,
        name: v.name,
        neighborhood: v.neighborhood,
        cuisine: v.cuisine,
        score
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));

  const top = scored[0];
  const matchedVenue = top && top.score >= 70 ? top : undefined;
  const suggestions = scored
    .filter((item) => item.id !== matchedVenue?.id)
    .slice(0, 4);

  return {
    ...(matchedVenue ? { matchedVenue } : {}),
    suggestions
  };
}
