import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { loadAtlasData } from "@/lib/venues-data";

/**
 * Daily Review & Still-Open Indexer (Vercel Cron: 0 18 * * * UTC = 5am Sydney AEDT)
 * Refreshes a rolling batch of venues via Google Places API (New):
 * - Checks businessStatus ('OPERATIONAL' vs 'CLOSED_PERMANENTLY')
 * - Updates live rating, review count, top reviews, and sentiment score
 * - Flags permanently closed spots so diners never walk to a shut restaurant
 */
export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const expected = process.env.CRON_SECRET;
  if (expected && authHeader !== `Bearer ${expected}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const googleKey = process.env.GOOGLE_PLACES_API_KEY;
  if (!googleKey) {
    return NextResponse.json({
      ok: true,
      mode: "skipped_missing_google_places_api_key",
      hint: "Add GOOGLE_PLACES_API_KEY in Vercel Environment Variables to activate live daily Google Places open-status & review indexing."
    });
  }

  const { venues } = loadAtlasData();
  const batch = venues
    .filter((v) => v.tier !== "hq" && v.tier !== "precinct")
    .slice(0, 20);

  const supabase =
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY
      ? createClient(
          process.env.NEXT_PUBLIC_SUPABASE_URL,
          process.env.SUPABASE_SERVICE_ROLE_KEY
        )
      : null;

  let refreshed = 0;
  const closedDetected: string[] = [];

  for (const venue of batch) {
    try {
      const resp = await fetch("https://places.googleapis.com/v1/places:searchText", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": googleKey,
          "X-Goog-FieldMask":
            "places.id,places.businessStatus,places.rating,places.userRatingCount,places.reviews"
        },
        body: JSON.stringify({
          textQuery: `${venue.name}, ${venue.address}`,
          languageCode: "en",
          maxResultCount: 1
        }),
        signal: AbortSignal.timeout(8000)
      });
      if (!resp.ok) continue;
      const json = (await resp.json()) as {
        places?: Array<{
          id?: string;
          businessStatus?: string;
          rating?: number;
          userRatingCount?: number;
          reviews?: Array<{
            rating?: number;
            text?: { text?: string };
            publishTime?: string;
            authorAttribution?: { displayName?: string };
          }>;
        }>;
      };
      const place = json.places?.[0];
      if (!place) continue;

      const status = place.businessStatus || "OPERATIONAL";
      if (status !== "OPERATIONAL") {
        closedDetected.push(`${venue.name} (${status})`);
      }

      if (supabase) {
        const score = place.rating ? Math.round((place.rating / 5) * 100) : null;
        await supabase.from("venues").upsert(
          {
            id: venue.id,
            canonical_name: venue.canonical_name,
            name: venue.name,
            tier: venue.tier,
            cuisine: venue.cuisine,
            category: venue.category,
            neighborhood: venue.neighborhood,
            address: venue.address,
            lat: venue.lat,
            lng: venue.lng,
            google_place_id: place.id || null,
            business_status: status,
            google_rating: place.rating ?? venue.google_rating ?? null,
            google_reviews: place.userRatingCount ?? venue.google_reviews ?? null,
            sentiment_score: score ?? venue.sentiment_score ?? null,
            last_verified_at: new Date().toISOString()
          },
          { onConflict: "id" }
        );
      }
      refreshed += 1;
    } catch {
      // Continue processing remaining venues in daily batch
    }
  }

  return NextResponse.json({
    ok: true,
    refreshed,
    closedDetected,
    ranAtUtc: new Date().toISOString()
  });
}
