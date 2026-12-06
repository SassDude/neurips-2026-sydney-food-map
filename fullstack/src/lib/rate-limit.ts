import { isIP } from "node:net";

const MAX_KEYS = 2000;

// In-memory per-instance sliding-window defense-in-depth; pair with ingress/edge
// or distributed rate limiting (e.g., Vercel WAF / Upstash) for global cross-instance quotas.
const buckets = new Map<string, number[]>();

function parseValidIp(raw: string | null): string | null {
  if (!raw) return null;
  const first = raw.split(",")[0]?.trim();
  if (!first || first.length > 64) return null;
  return isIP(first) !== 0 ? first : null;
}

export function getClientIp(
  request: Request,
  env?: { vercel?: boolean; trustProxy?: boolean }
): string {
  const isVercel = env?.vercel ?? process.env.VERCEL === "1";
  const trustProxy =
    env?.trustProxy ?? process.env.TRUST_PROXY_HEADERS === "1";

  if (isVercel) {
    return (
      parseValidIp(request.headers.get("x-vercel-forwarded-for")) ??
      parseValidIp(request.headers.get("x-real-ip")) ??
      parseValidIp(request.headers.get("x-forwarded-for")) ??
      "anonymous"
    );
  }

  if (trustProxy) {
    return (
      parseValidIp(request.headers.get("cf-connecting-ip")) ??
      parseValidIp(request.headers.get("x-real-ip")) ??
      parseValidIp(request.headers.get("x-forwarded-for")) ??
      "anonymous"
    );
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
  redisUrl?: string;
  redisToken?: string;
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
}

function parseTrustedRedisOrigin(rawUrl: unknown): string | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function resolveRedisCredentials(
  opts?: DistributedRateLimitOptions
): { origin: string; token: string } | null {
  const hasExplicitCredOpts = Boolean(
    opts &&
      ("kvUrl" in opts ||
        "kvToken" in opts ||
        "redisUrl" in opts ||
        "redisToken" in opts)
  );
  if (hasExplicitCredOpts && opts) {
    const origin = parseTrustedRedisOrigin(opts.kvUrl ?? opts.redisUrl);
    const rawToken = opts.kvToken ?? opts.redisToken;
    const token =
      typeof rawToken === "string" && rawToken.trim() ? rawToken.trim() : null;
    return origin && token ? { origin, token } : null;
  }

  const pairs: Array<[string | undefined, string | undefined]> = [
    [process.env.KV_REST_API_URL, process.env.KV_REST_API_TOKEN],
    [process.env.UPSTASH_REDIS_REST_URL, process.env.UPSTASH_REDIS_REST_TOKEN]
  ];
  for (const [rawUrl, rawToken] of pairs) {
    const origin = parseTrustedRedisOrigin(rawUrl);
    const token =
      typeof rawToken === "string" && rawToken.trim() ? rawToken.trim() : null;
    if (origin && token) {
      return { origin, token };
    }
  }
  return null;
}

/**
 * Distributed fixed-window limiter backed by Vercel KV / Upstash REST pipeline,
 * falling back seamlessly to per-instance in-memory LRU when KV is unconfigured,
 * invalid, or unreachable.
 */
export async function checkRateLimitDistributed(
  key: string,
  maxRequests: number,
  windowMs: number,
  opts?: DistributedRateLimitOptions
): Promise<{
  allowed: boolean;
  retryAfterSec: number;
  backend: "redis" | "memory";
}> {
  const now = opts?.now ?? Date.now();
  const creds = resolveRedisCredentials(opts);
  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const timeoutMs = opts?.timeoutMs ?? 1500;

  if (!creds || typeof fetchImpl !== "function") {
    return {
      ...checkRateLimit(key, maxRequests, windowMs, now),
      backend: "memory"
    };
  }

  const windowId = Math.floor(now / windowMs);
  const safeKey = key.replace(/[^a-zA-Z0-9:._-]/g, "_").slice(0, 128);
  const redisKey = `wg:rl:${safeKey}:${windowId}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetchImpl(`${creds.origin}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([
        ["INCR", redisKey],
        ["PEXPIRE", redisKey, windowMs + 5000]
      ]),
      signal: controller.signal
    });
    if (!res.ok) {
      return {
        ...checkRateLimit(key, maxRequests, windowMs, now),
        backend: "memory"
      };
    }
    const payload = (await res.json()) as unknown;
    if (!Array.isArray(payload) || payload.length < 2) {
      return {
        ...checkRateLimit(key, maxRequests, windowMs, now),
        backend: "memory"
      };
    }
    const incrEntry = payload[0] as { result?: unknown; error?: unknown } | null;
    const expireEntry = payload[1] as { result?: unknown; error?: unknown } | null;
    if (
      !incrEntry ||
      typeof incrEntry !== "object" ||
      "error" in incrEntry ||
      !expireEntry ||
      typeof expireEntry !== "object" ||
      "error" in expireEntry
    ) {
      return {
        ...checkRateLimit(key, maxRequests, windowMs, now),
        backend: "memory"
      };
    }
    const count = incrEntry.result;
    if (typeof count !== "number" || !Number.isInteger(count) || count < 1) {
      return {
        ...checkRateLimit(key, maxRequests, windowMs, now),
        backend: "memory"
      };
    }
    if (count > maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil(((windowId + 1) * windowMs - now) / 1000)
      );
      return { allowed: false, retryAfterSec, backend: "redis" };
    }
    return { allowed: true, retryAfterSec: 0, backend: "redis" };
  } catch {
    return {
      ...checkRateLimit(key, maxRequests, windowMs, now),
      backend: "memory"
    };
  } finally {
    clearTimeout(timer);
  }
}
