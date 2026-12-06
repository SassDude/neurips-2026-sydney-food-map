import React from "react";
import {
  getInitialSnapshots,
  getInitialTableMatches,
  loadAtlasData
} from "@/lib/venues-data";
import { SydneyTableApp } from "@/components/SydneyTableApp";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const { venues, realEvents, lastSyncedLabel } = loadAtlasData();
  const initialSnapshots = getInitialSnapshots(venues);
  const initialMatches = getInitialTableMatches();

  return (
    <SydneyTableApp
      initialVenues={venues}
      initialMeetups={realEvents}
      initialSnapshots={initialSnapshots}
      initialMatches={initialMatches}
      lastSyncedLabel={lastSyncedLabel}
    />
  );
}
