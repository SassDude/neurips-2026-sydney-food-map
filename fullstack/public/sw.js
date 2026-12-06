// Minimal, zero-PII Service Worker for wheresgood.food PWA installability & Web Share Target.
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
