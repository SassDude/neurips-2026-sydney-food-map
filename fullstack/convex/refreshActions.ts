"use node";

import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";

// Core Sydney flagship batch audited daily for still-open status, hours, and best reviews
const DAILY_AUDIT_BATCH = [
  { venueId: "single-o", name: "Single O", address: "60-64 Reservoir St, Surry Hills NSW", cuisine: "Coffee & Brunch", neighborhood: "Surry Hills" },
  { venueId: "sydney-fish-market", name: "Sydney Fish Market", address: "Blackwattle Bay, Sydney NSW", cuisine: "Seafood & Oysters", neighborhood: "Pyrmont" },
  { venueId: "ho-jiak-haymarket", name: "Ho Jiak Haymarket", address: "92 Hay St, Haymarket NSW", cuisine: "Malaysian & SE Asian", neighborhood: "Haymarket" },
  { venueId: "bistecca", name: "Bistecca", address: "3 Dalley St, Sydney NSW", cuisine: "Steakhouse & Grill", neighborhood: "Sydney CBD" },
  { venueId: "paramount-coffee-project", name: "Paramount Coffee Project", address: "80 Commonwealth St, Surry Hills NSW", cuisine: "Coffee & Brunch", neighborhood: "Surry Hills" },
  { venueId: "firedoor", name: "Firedoor", address: "23-33 Mary St, Surry Hills NSW", cuisine: "Steakhouse & Grill", neighborhood: "Surry Hills" },
  { venueId: "the-gidley", name: "The Gidley", address: "161 King St, Sydney NSW", cuisine: "Steakhouse & Grill", neighborhood: "Sydney CBD" },
  { venueId: "mr-wong", name: "Mr. Wong", address: "3 Bridge Ln, Sydney NSW", cuisine: "Chinese & Cantonese", neighborhood: "Sydney CBD" },
  { venueId: "restaurant-hubert", name: "Restaurant Hubert", address: "15 Bligh St, Sydney NSW", cuisine: "French & Italian", neighborhood: "Sydney CBD" },
  { venueId: "gelato-messina", name: "Gelato Messina", address: "Darling Square, Sydney NSW", cuisine: "Gelato & Desserts", neighborhood: "Haymarket" },
  { venueId: "chat-thai-haymarket", name: "Chat Thai Haymarket", address: "20 Campbell St, Haymarket NSW", cuisine: "Malaysian & SE Asian", neighborhood: "Haymarket" },
  { venueId: "gumshara", name: "Gumshara", address: "9 Kimber Ln, Haymarket NSW", cuisine: "Japanese", neighborhood: "Haymarket" }
];

export const refreshOpenStatusAndReviews = internalAction({
  args: {},
  handler: async (ctx) => {
    const apiKey = process.env.GOOGLE_PLACES_API_KEY;
    if (!apiKey) {
      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "daily-google-places-open-audit",
        status: "skipped",
        refreshedCount: 0,
        closedDetected: [],
        message: "GOOGLE_PLACES_API_KEY not configured in Convex Dashboard Environment Variables."
      });
      return;
    }

    const updates = [];
    const closedDetected: string[] = [];

    try {
      for (const spot of DAILY_AUDIT_BATCH) {
        const resp = await fetch(
          "https://places.googleapis.com/v1/places:searchText",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-Goog-Api-Key": apiKey,
              "X-Goog-FieldMask":
                "places.id,places.businessStatus,places.rating,places.userRatingCount,places.regularOpeningHours,places.googleMapsUri,places.reviews"
            },
            body: JSON.stringify({
              textQuery: `${spot.name}, ${spot.address}`,
              languageCode: "en",
              maxResultCount: 1
            })
          }
        );

        if (!resp.ok) continue;
        const json = (await resp.json()) as {
          places?: Array<{
            id?: string;
            businessStatus?: string;
            rating?: number;
            userRatingCount?: number;
            googleMapsUri?: string;
            regularOpeningHours?: { weekdayDescriptions?: string[] };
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

        const rawStatus = place.businessStatus || "OPERATIONAL";
        const businessStatus:
          | "OPERATIONAL"
          | "CLOSED_TEMPORARILY"
          | "CLOSED_PERMANENTLY"
          | "UNVERIFIED" =
          rawStatus === "CLOSED_PERMANENTLY" ||
          rawStatus === "CLOSED_TEMPORARILY" ||
          rawStatus === "OPERATIONAL"
            ? rawStatus
            : "UNVERIFIED";

        if (businessStatus !== "OPERATIONAL") {
          closedDetected.push(`${spot.name} (${businessStatus})`);
        }

        const topReviews = (place.reviews || [])
          .filter((r) => Boolean(r.text?.text))
          .slice(0, 3)
          .map((r) => ({
            author: r.authorAttribution?.displayName || "Google Local Guide",
            rating: r.rating,
            snippet: (r.text?.text || "").slice(0, 280),
            publishedAt: r.publishTime || new Date().toISOString(),
            sourceUrl: place.googleMapsUri
          }));

        updates.push({
          venueId: spot.venueId,
          name: spot.name,
          address: spot.address,
          cuisine: spot.cuisine,
          neighborhood: spot.neighborhood,
          googlePlaceId: place.id,
          businessStatus,
          googleRating: place.rating,
          googleReviews: place.userRatingCount,
          sentimentScore: place.rating
            ? Math.round((place.rating / 5) * 100)
            : undefined,
          hoursSummary:
            place.regularOpeningHours?.weekdayDescriptions?.slice(0, 2).join(" · "),
          reviews: topReviews
        });
      }

      await ctx.runMutation(internal.venues.applyRefreshBatch, { updates });
      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "daily-google-places-open-audit",
        status: "ok",
        refreshedCount: updates.length,
        closedDetected,
        message: `Verified ${updates.length} Sydney spots; ${closedDetected.length} flagged non-operational.`
      });
    } catch (err) {
      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "daily-google-places-open-audit",
        status: "error",
        refreshedCount: updates.length,
        closedDetected,
        message: err instanceof Error ? err.message : "Unknown refresh error"
      });
    }
  }
});
