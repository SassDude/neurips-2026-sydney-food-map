// Minimal, zero-PII Service Worker for wheresgood.food PWA installability, Web Share Target, and Web Push alerts.
const OFFLINE_FALLBACK_HTML = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>Offline | wheresgood.food</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; background: #EFF3F0; color: #141B17; margin: 0; padding: 32px 20px; display: flex; min-height: 100vh; align-items: center; justify-content: center; }
    .card { max-width: 400px; background: #fff; border: 1px solid #D1DDD5; border-radius: 18px; padding: 24px; box-shadow: 0 8px 24px rgba(20, 27, 23, 0.08); }
    h1 { font-size: 18px; margin: 0 0 8px; }
    p { font-size: 14px; color: #4E5E55; line-height: 1.5; margin: 0 0 16px; }
    button { background: #C8286B; color: #fff; border: 0; border-radius: 12px; padding: 10px 16px; font-weight: 600; font-size: 13px; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>You&apos;re offline</h1>
    <p>wheresgood.food needs a connection to match &amp; save shared Sydney spots. Reconnect and tap retry.</p>
    <button type="button" onclick="window.location.reload()">Retry</button>
  </div>
</body>
</html>`;

const VENUE_ID_RE = /^[\p{L}\p{N}][\p{L}\p{N}_-]{0,79}$/u;
const OFFER_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

function safeVenueId(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return VENUE_ID_RE.test(trimmed) ? trimmed : null;
}

function safeOfferId(raw) {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return OFFER_ID_RE.test(trimmed) ? trimmed : null;
}

function safeRelativeUrl(raw, fallback) {
  if (typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return fallback;
  return trimmed;
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  if (req.mode !== "navigate") return;

  let url;
  try {
    url = new URL(req.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return;

  event.respondWith(
    fetch(req).catch(
      () =>
        new Response(OFFLINE_FALLBACK_HTML, {
          status: 503,
          headers: {
            "Content-Type": "text/html; charset=utf-8",
            "Cache-Control": "no-store"
          }
        })
    )
  );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  let parsed = null;
  try {
    parsed = event.data.json();
  } catch {
    const text = event.data.text();
    if (typeof text === "string" && text.trim()) {
      parsed = { body: text.trim() };
    }
  }

  const kind =
    parsed && typeof parsed === "object" && parsed.kind === "offer"
      ? "offer"
      : null;
  const venueId =
    parsed && typeof parsed === "object" ? safeVenueId(parsed.venueId) : null;
  const offerId =
    parsed && typeof parsed === "object" ? safeOfferId(parsed.offerId) : null;
  const defaultTitle =
    kind === "offer"
      ? "New nearby shop offer"
      : venueId
        ? "How was your meal?"
        : "wheresgood.food";
  const defaultBody =
    kind === "offer"
      ? "Tap to view this coupon on wheresgood.food."
      : venueId
        ? "Tap to leave a quick star rating, photo & dining note on wheresgood.food."
        : "You have a group table update.";
  const defaultUrl =
    kind === "offer" && venueId
      ? `/?venue=${encodeURIComponent(venueId)}${offerId ? `&offer=${encodeURIComponent(offerId)}` : ""}`
      : venueId
        ? `/?venue=${encodeURIComponent(venueId)}&review=1`
        : "/?tab=meetups";
  const defaultTag =
    kind === "offer"
      ? `offer-${offerId || venueId || "alert"}`
      : venueId
        ? `wg-review-${venueId}`
        : "wheresgood-table";

  const payload = {
    title:
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.title === "string" &&
      parsed.title.trim()
        ? parsed.title.trim().slice(0, 100)
        : defaultTitle,
    body:
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.body === "string" &&
      parsed.body.trim()
        ? parsed.body.trim().slice(0, 240)
        : defaultBody,
    url:
      parsed && typeof parsed === "object"
        ? safeRelativeUrl(parsed.url, defaultUrl)
        : defaultUrl,
    tag:
      parsed &&
      typeof parsed === "object" &&
      typeof parsed.tag === "string" &&
      parsed.tag.trim()
        ? parsed.tag.trim().slice(0, 64)
        : defaultTag
  };

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/apple-icon.png",
      badge: "/icon.svg",
      tag: payload.tag,
      renotify: true,
      data: { url: payload.url, venueId, kind, offerId }
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const notifData = event.notification && event.notification.data;
  const kind = notifData && notifData.kind === "offer" ? "offer" : null;
  const venueId = notifData ? safeVenueId(notifData.venueId) : null;
  const offerId = notifData ? safeOfferId(notifData.offerId) : null;
  const fallbackPath =
    kind === "offer" && venueId
      ? `/?venue=${encodeURIComponent(venueId)}${offerId ? `&offer=${encodeURIComponent(offerId)}` : ""}`
      : venueId
        ? `/?venue=${encodeURIComponent(venueId)}&review=1`
        : "/?tab=meetups";
  const safePath = safeRelativeUrl(
    notifData && typeof notifData.url === "string" ? notifData.url : null,
    fallbackPath
  );
  const targetUrl = new URL(safePath, self.location.origin).toString();

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clients) => {
        for (const client of clients) {
          if (
            client.url &&
            client.url.startsWith(self.location.origin) &&
            "focus" in client
          ) {
            if (kind === "offer" && venueId) {
              client.postMessage({
                type: "OPEN_OFFER_VENUE",
                venueId,
                offerId
              });
            } else if (venueId) {
              client.postMessage({
                type: "OPEN_REVIEW_PROMPT",
                venueId
              });
            } else if ("navigate" in client) {
              client.navigate(targetUrl).catch(() => {});
            }
            return client.focus();
          }
        }
        return self.clients.openWindow(targetUrl);
      })
  );
});
