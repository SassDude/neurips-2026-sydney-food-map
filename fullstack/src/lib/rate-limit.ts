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

export function resetRateLimitBucketsForTests(): void {
  buckets.clear();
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

export interface DistributedRateLimitOptions {
  now?: number;
  kvUrl?: string;
  kvToken?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

/**
 * Distributed fixed-window limiter backed by Vercel KV / Upstash REST pipeline,
 * falling back seamlessly to per-instance in-memory LRU when KV is unconfigured
 * or unreachable.
 */
export async function checkRateLimitDistributed(
  key: string,
  maxRequests: number,
  windowMs: number,
  opts?: DistributedRateLimitOptions
): Promise<{ allowed: boolean; retryAfterSec: number }> {
  const now = opts?.now ?? Date.now();
  const kvUrl = (opts?.kvUrl ?? process.env.KV_REST_API_URL)?.trim();
  const kvToken = (opts?.kvToken ?? process.env.KV_REST_API_TOKEN)?.trim();
  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const timeoutMs = opts?.timeoutMs ?? 1500;

  if (!kvUrl || !kvToken || typeof fetchImpl !== "function") {
    return checkRateLimit(key, maxRequests, windowMs, now);
  }

  const windowId = Math.floor(now / windowMs);
  const safeKey = key.replace(/[^a-zA-Z0-9:._-]/g, "_").slice(0, 128);
  const redisKey = `wg:rl:${safeKey}:${windowId}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(`${kvUrl.replace(/\/+$/, "")}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${kvToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["PEXPIRE", redisKey, windowMs + 5000]
      ]),
      signal: controller.signal
    });
    if (!res.ok) {
      return checkRateLimit(key, maxRequests, windowMs, now);
    }
    const payload = (await res.json()) as unknown;
    const count =
      Array.isArray(payload) &&
      payload[0] &&
      typeof (payload[0] as { result?: unknown }).result === "number"
        ? (payload[0] as { result: number }).result
        : NaN;
    if (!Number.isFinite(count) || count < 1) {
      return checkRateLimit(key, maxRequests, windowMs, now);
    }
    if (count > maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil(((windowId + 1) * windowMs - now) / 1000)
      );
      return { allowed: false, retryAfterSec };
    }
    return { allowed: true, retryAfterSec: 0 };
  } catch {
    return checkRateLimit(key, maxRequests, windowMs, now);
  } finally {
    clearTimeout(timer);
  }
}
