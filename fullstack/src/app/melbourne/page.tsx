import type { Metadata } from "next";
import React from "react";
import {
  getInitialSnapshots,
  getInitialTableMatches,
  loadMultiCityAtlasData
} from "@/lib/venues-data";
import { SydneyTableShell } from "@/components/ConvexBridge";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Melbourne Live Food Atlas",
  description:
    "Find where's actually good in Melbourne right now: laneway coffee, viral bakeries, wine bars, RestaurantBench scores, live Melbourne hours, and First Table & EatClub deals.",
  openGraph: {
    type: "website",
    url: "https://wheresgood.food/melbourne",
    siteName: "wheresgood.food",
    title: "wheresgood.food | Melbourne · Open Right Now",
    description:
      "Live Melbourne open-now radar: laneway coffee, viral bakeries, late-night dining & wine bars ranked by RestaurantBench.",
    images: [
      {
        url: "/api/og?city=melbourne",
        width: 1200,
        height: 630,
        alt: "wheresgood.food live Melbourne open-now radar preview"
      }
    ]
  },
  twitter: {
    card: "summary_large_image",
    title: "wheresgood.food | Melbourne · Open Right Now",
    description:
      "Live Melbourne open-now radar: laneway coffee, bakeries & late-night dining ranked by RestaurantBench.",
    images: ["/api/og?city=melbourne"]
  }
};

export default function MelbournePage() {
  const { byCity } = loadMultiCityAtlasData();

  return (
    <SydneyTableShell
      datasetsByCity={byCity}
      initialCity="melbourne"
      initialSnapshotsByCity={{
        sydney: getInitialSnapshots(byCity.sydney.venues, "sydney"),
        melbourne: getInitialSnapshots(byCity.melbourne.venues, "melbourne")
      }}
      initialMatches={getInitialTableMatches()}
      lastSyncedLabel={byCity.melbourne.lastSyncedLabel}
    />
  );
}
