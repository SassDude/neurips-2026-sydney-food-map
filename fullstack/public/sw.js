/* wheresgood.food Service Worker — post-visit review reminders & Web Push */
const VENUE_ID_RE = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,79}$/u;

function safeVenueId(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return VENUE_ID_RE.test(trimmed) ? trimmed : null;
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {};
  if (event.data) {
    try {
      payload = event.data.json();
    } catch {
      payload = { body: event.data.text() };
    }
  }
  const title =
    typeof payload.title === "string" && payload.title.trim()
      ? payload.title.trim().slice(0, 80)
      : "How was your meal?";
  const body =
    typeof payload.body === "string" && payload.body.trim()
      ? payload.body.trim().slice(0, 220)
      : "Tap to leave a quick star rating, photo & dining note on wheresgood.food.";
  const venueId = safeVenueId(payload.venueId);
  const tag = venueId ? `wg-review-${venueId}` : "wg-review-reminder";

  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/icon-192.png",
      badge: "/icon-192.png",
      tag,
      data: { venueId }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const venueId = safeVenueId(event.notification?.data?.venueId);
  const targetUrl = venueId
    ? `/?venue=${encodeURIComponent(venueId)}&review=1`
    : "/?tab=lists";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientsList) => {
        for (const client of clientsList) {
          if (
            client.url &&
            client.url.startsWith(self.location.origin) &&
            "focus" in client
          ) {
            client.postMessage({
              type: "OPEN_REVIEW_PROMPT",
              venueId
            });
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
