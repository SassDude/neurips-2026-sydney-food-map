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

export default crons;
