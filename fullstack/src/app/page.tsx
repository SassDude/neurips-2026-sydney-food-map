import React from "react";
import {
  getInitialSnapshots,
  getInitialTableMatches,
  loadAtlasData
} from "@/lib/venues-data";
import { SydneyTableShell } from "@/components/ConvexBridge";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const { venues, realEvents, lastSyncedLabel } = loadAtlasData();
  const initialSnapshots = getInitialSnapshots(venues);
  const initialMatches = getInitialTableMatches();

  return (
    <SydneyTableShell
      initialVenues={venues}
      initialMeetups={realEvents}
      initialSnapshots={initialSnapshots}
      initialMatches={initialMatches}
      lastSyncedLabel={lastSyncedLabel}
    />
  );
}
