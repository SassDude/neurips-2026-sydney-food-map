import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

// Runs daily at 18:00 UTC = 5:00 AM AEDT (Sydney & Melbourne open-status audit)
crons.daily(
  "daily-sydney-open-status-and-reviews",
  { hourUTC: 18, minuteUTC: 0 },
  internal.refreshActions.refreshOpenStatusAndReviews,
  {}
);

// Runs daily at 18:15 UTC = 5:15 AM AEDT (zero-key live Sydney food & social trend discovery)
crons.daily(
  "daily-sydney-trend-discovery",
  { hourUTC: 18, minuteUTC: 15 },
  internal.refreshActions.discoverDailySydneyTrends,
  {}
);

// Runs daily at 18:20 UTC = 5:20 AM AEDT (zero-key live Melbourne food & social trend discovery)
crons.daily(
  "daily-melbourne-trend-discovery",
  { hourUTC: 18, minuteUTC: 20 },
  internal.refreshActions.discoverDailyMelbourneTrends,
  {}
);

// Runs daily at 18:30 UTC = 5:30 AM AEDT (OSM Overpass + Yelp + Foursquare + TripAdvisor + Zomato)
crons.daily(
  "daily-sydney-multi-platform-sync",
  { hourUTC: 18, minuteUTC: 30 },
  internal.refreshActions.refreshMultiPlatformIntegrations,
  {}
);

// Runs every 30 minutes to send 2-hour-before Resend reminders for upcoming group tables
crons.interval(
  "meetup-2h-reminders",
  { minutes: 30 },
  internal.meetupEmails.sendUpcomingTableReminders,
  {}
);

// Runs every 15 minutes to send 2h and 30m Web Push reminders for personal saved bookings
crons.interval(
  "booking-push-reminders",
  { minutes: 15 },
  internal.pushActions.sendUpcomingBookingReminders,
  {}
);

// Runs every 5 minutes when X_BOT_ENABLED=true to poll @wheresgoodfood mentions on X
crons.interval(
  "x-mentions-bot-poll",
  { minutes: 5 },
  internal.xBotActions.pollXMentionsFromCron,
  {}
);

export default crons;
