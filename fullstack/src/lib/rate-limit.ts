const MAX_KEYS = 2000;

// In-memory per-instance sliding-window defense-in-depth; pair with ingress/edge
// or distributed rate limiting (e.g., Vercel WAF / Upstash) for global cross-instance quotas.
const buckets = new Map<string, number[]>();

export function getClientIp(
  request: Request,
  env?: { vercel?: boolean; trustProxy?: boolean }
): string {
  const isVercel = env?.vercel ?? Boolean(process.env.VERCEL);
  const trustProxy =
    env?.trustProxy ?? process.env.TRUST_PROXY_HEADERS === "1";

  if (isVercel) {
    const vercelXff = request.headers.get("x-vercel-forwarded-for");
    if (vercelXff) {
      const first = vercelXff.split(",")[0]?.trim();
      if (first) return first.slice(0, 64);
    }
    const realIp = request.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp.slice(0, 64);
    const xff = request.headers.get("x-forwarded-for");
    if (xff) {
      const first = xff.split(",")[0]?.trim();
      if (first) return first.slice(0, 64);
    }
    return "anonymous";
  }

  if (trustProxy) {
    const cfIp = request.headers.get("cf-connecting-ip")?.trim();
    if (cfIp) return cfIp.slice(0, 64);
    const realIp = request.headers.get("x-real-ip")?.trim();
    if (realIp) return realIp.slice(0, 64);
    const xff = request.headers.get("x-forwarded-for");
    if (xff) {
      const first = xff.split(",")[0]?.trim();
      if (first) return first.slice(0, 64);
    }
  }

  return "anonymous";
}

export function checkRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  now = Date.now(),
  maxKeys = MAX_KEYS
): { allowed: boolean; retryAfterSec: number } {
  const cutoff = now - windowMs;
  const existing = buckets.get(key) ?? [];
  const active = existing.filter((ts) => ts > cutoff);

  if (active.length >= maxRequests) {
    buckets.delete(key);
    buckets.set(key, active);
    const oldest = active[0];
    const retryAfterSec = Math.max(
      1,
      Math.ceil((oldest + windowMs - now) / 1000)
    );
    return { allowed: false, retryAfterSec };
  }

  active.push(now);
  buckets.delete(key);
  if (buckets.size >= maxKeys) {
    const oldestKey = buckets.keys().next().value;
    if (oldestKey) buckets.delete(oldestKey);
  }
  buckets.set(key, active);
  return { allowed: true, retryAfterSec: 0 };
}
