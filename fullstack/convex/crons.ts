import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Runs daily at 18:00 UTC = 5:00 AM Sydney AEDT (UTC+11)
crons.daily(
  "daily-sydney-open-status-and-reviews",
  { hourUTC: 18, minuteUTC: 0 },
  internal.refreshActions.refreshOpenStatusAndReviews,
  {}
);

// Runs daily at 18:15 UTC = 5:15 AM Sydney AEDT (zero-key live Sydney food trend discovery)
crons.daily(
  "daily-sydney-trend-discovery",
  { hourUTC: 18, minuteUTC: 15 },
  internal.refreshActions.discoverDailySydneyTrends,
  {}
);

export default crons;
