import { lookup as dnsLookup } from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";

export interface PublicFetchOptions {
  timeoutMs?: number;
  maxBytes?: number;
  maxRedirects?: number;
  userAgent?: string;
  allowedHostCheck?: (hostname: string) => boolean;
}

export class SsrfBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SsrfBlockedError";
  }
}

function ipv4ToUint32(ip: string): number | null {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let val = 0;
  for (const part of parts) {
    if (!/^\d{1,3}$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    val = (val << 8) | n;
  }
  return val >>> 0;
}

function isPrivateOrReservedIpv4(ip: string): boolean {
  const num = ipv4ToUint32(ip);
  if (num === null) return true;
  const o1 = (num >>> 24) & 0xff;
  const o2 = (num >>> 16) & 0xff;
  const o3 = (num >>> 8) & 0xff;

  if (o1 === 0) return true; // 0.0.0.0/8 ("this network")
  if (o1 === 10) return true; // 10.0.0.0/8 (RFC1918)
  if (o1 === 100 && o2 >= 64 && o2 <= 127) return true; // 100.64.0.0/10 (CGNAT)
  if (o1 === 127) return true; // 127.0.0.0/8 (loopback)
  if (o1 === 169 && o2 === 254) return true; // 169.254.0.0/16 (link-local & cloud metadata)
  if (o1 === 172 && o2 >= 16 && o2 <= 31) return true; // 172.16.0.0/12 (RFC1918)
  if (o1 === 192 && o2 === 0 && o3 === 0) return true; // 192.0.0.0/24 (IETF protocol)
  if (o1 === 192 && o2 === 0 && o3 === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
  if (o1 === 192 && o2 === 168) return true; // 192.168.0.0/16 (RFC1918)
  if (o1 === 198 && (o2 === 18 || o2 === 19)) return true; // 198.18.0.0/15 (benchmarking)
  if (o1 === 198 && o2 === 51 && o3 === 100) return true; // 198.51.100.0/24 (TEST-NET-2)
  if (o1 === 203 && o2 === 0 && o3 === 113) return true; // 203.0.113.0/24 (TEST-NET-3)
  if (o1 >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast
  return false;
}

function expandIpv6(ip: string): number[] | null {
  const noZone = ip.split("%")[0].toLowerCase();
  const dblIdx = noZone.indexOf("::");
  let head: string[] = [];
  let tail: string[] = [];

  if (dblIdx !== -1) {
    if (noZone.indexOf("::", dblIdx + 2) !== -1) return null;
    const left = noZone.slice(0, dblIdx);
    const right = noZone.slice(dblIdx + 2);
    head = left ? left.split(":") : [];
    tail = right ? right.split(":") : [];
  } else {
    head = noZone.split(":");
  }

  const expandGroup = (arr: string[]): number[] | null => {
    const res: number[] = [];
    for (const seg of arr) {
      if (seg.includes(".")) {
        const v4 = ipv4ToUint32(seg);
        if (v4 === null) return null;
        res.push((v4 >>> 16) & 0xffff, v4 & 0xffff);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(seg)) return null;
        res.push(parseInt(seg, 16));
      }
    }
    return res;
  };

  const h = expandGroup(head);
  const t = expandGroup(tail);
  if (!h || !t) return null;
  if (dblIdx === -1) {
    return h.length === 8 ? h : null;
  }
  const missing = 8 - (h.length + t.length);
  if (missing < 1) return null;
  return [...h, ...new Array<number>(missing).fill(0), ...t];
}

function hextetsToIpv4(hi: number, lo: number): string {
  return `${(hi >>> 8) & 0xff}.${hi & 0xff}.${(lo >>> 8) & 0xff}.${lo & 0xff}`;
}

export function isPrivateOrReservedIp(rawIp: string): boolean {
  const cleaned = rawIp.trim().replace(/^\[|\]$/g, "").split("%")[0];
  const ver = net.isIP(cleaned);
  if (ver === 4) {
    return isPrivateOrReservedIpv4(cleaned);
  }
  if (ver !== 6) {
    return true;
  }

  const h = expandIpv6(cleaned);
  if (!h || h.length !== 8) return true;

  const isZeroPrefix = (n: number) => h.slice(0, n).every((x) => x === 0);

  // ::/128 (unspecified) & ::1/128 (loopback)
  if (isZeroPrefix(7) && (h[7] === 0 || h[7] === 1)) return true;

  // ::ffff:0:0/96 (IPv4-mapped) & ::/96 (IPv4-compatible)
  if (isZeroPrefix(5) && (h[5] === 0xffff || h[5] === 0)) {
    return isPrivateOrReservedIpv4(hextetsToIpv4(h[6], h[7]));
  }

  // 64:ff9b::/96 (NAT64) & 64:ff9b:1::/48
  if (h[0] === 0x0064 && h[1] === 0xff9b) {
    if (h[2] === 0 && h[3] === 0 && h[4] === 0 && h[5] === 0) {
      return isPrivateOrReservedIpv4(hextetsToIpv4(h[6], h[7]));
    }
    if (h[2] === 1) return true;
  }

  // fc00::/7 (Unique Local Addresses)
  if ((h[0] & 0xfe00) === 0xfc00) return true;
  // fe80::/10 (Link-local) & fec0::/10 (deprecated site-local)
  if ((h[0] & 0xffc0) === 0xfe80 || (h[0] & 0xffc0) === 0xfec0) return true;
  // ff00::/8 (Multicast)
  if ((h[0] & 0xff00) === 0xff00) return true;
  // 2001:db8::/32 (Documentation) & 2001::/32 (Teredo)
  if (h[0] === 0x2001 && (h[1] === 0x0db8 || h[1] === 0x0000)) return true;
  // 2002::/16 (6to4 embedding IPv4)
  if (h[0] === 0x2002) {
    return isPrivateOrReservedIpv4(hextetsToIpv4(h[1], h[2]));
  }
  // 100::/64 (Discard-only)
  if (h[0] === 0x0100 && h[1] === 0 && h[2] === 0 && h[3] === 0) return true;

  return false;
}

export type DnsResolver = (
  hostname: string
) => Promise<Array<{ address: string; family: number }>>;

export async function validatePublicHttpTarget(
  rawUrl: string,
  resolveHost: DnsResolver = (host) => dnsLookup(host, { all: true, verbatim: true }),
  timeoutMs = 8000
): Promise<{ url: URL; resolved: { address: string; family: number } }> {
  if (timeoutMs <= 0) {
    throw new Error("Upstream fetch timed out.");
  }

  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new SsrfBlockedError("Invalid destination URL.");
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new SsrfBlockedError("Unsupported URL scheme.");
  }
  if (parsed.username || parsed.password) {
    throw new SsrfBlockedError("Embedded URL credentials are not permitted.");
  }

  const host = parsed.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "")
    .toLowerCase();
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".arpa")
  ) {
    throw new SsrfBlockedError("Disallowed destination hostname.");
  }

  if (net.isIP(host)) {
    if (isPrivateOrReservedIp(host)) {
      throw new SsrfBlockedError("Private or reserved IP address blocked.");
    }
    return {
      url: parsed,
      resolved: { address: host, family: net.isIP(host) }
    };
  }

  const dnsPromise = resolveHost(host);
  dnsPromise.catch(() => {});
  let dnsTimer: ReturnType<typeof setTimeout> | undefined;
  const records = await Promise.race([
    dnsPromise,
    new Promise<never>((_, reject) => {
      dnsTimer = setTimeout(() => {
        reject(new Error("Upstream DNS resolution timed out."));
      }, Math.max(1, timeoutMs));
    })
  ]).finally(() => {
    if (dnsTimer !== undefined) {
      clearTimeout(dnsTimer);
    }
  });
  if (!records || records.length === 0) {
    throw new SsrfBlockedError("Destination DNS returned no addresses.");
  }
  for (const rec of records) {
    if (!rec.address || isPrivateOrReservedIp(rec.address)) {
      throw new SsrfBlockedError("Resolved private or reserved IP address blocked.");
    }
  }

  return {
    url: parsed,
    resolved: {
      address: records[0].address,
      family: records[0].family || net.isIP(records[0].address)
    }
  };
}

function requestWithPinnedIpRaw(
  target: URL,
  pinned: { address: string; family: number },
  userAgent: string,
  maxBytes: number,
  remainingMs: number
): Promise<{ status: number; location?: string; contentType: string; body: Buffer }> {
  if (remainingMs <= 0) {
    return Promise.reject(new Error("Upstream request timed out."));
  }

  return new Promise((resolve, reject) => {
    const client = target.protocol === "https:" ? https : http;
    const rawHost = target.hostname.replace(/^\[|\]$/g, "");
    let settled = false;
    let wallClockTimer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (wallClockTimer !== undefined) {
        clearTimeout(wallClockTimer);
        wallClockTimer = undefined;
      }
    };

    const finishOk = (value: {
      status: number;
      location?: string;
      contentType: string;
      body: Buffer;
    }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const req = client.request(
      target,
      {
        method: "GET",
        headers: {
          "User-Agent": userAgent,
          "Accept-Encoding": "identity"
        },
        lookup: (_hostname, opts, cb) => {
          if (opts && (opts as { all?: boolean }).all) {
            (cb as unknown as (err: null, addrs: Array<{ address: string; family: number }>) => void)(
              null,
              [{ address: pinned.address, family: pinned.family }]
            );
          } else {
            cb(null, pinned.address, pinned.family);
          }
        },
        servername:
          target.protocol === "https:" && !net.isIP(rawHost) ? rawHost : undefined
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const rawLoc = res.headers.location;
        const location = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc;
        const rawCt = res.headers["content-type"];
        const contentType = Array.isArray(rawCt) ? (rawCt[0] ?? "") : (rawCt ?? "");

        if (status >= 300 && status < 400 && location) {
          finishOk({ status, location, contentType, body: Buffer.alloc(0) });
          res.destroy();
          req.destroy();
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;

        res.on("data", (chunk: Buffer) => {
          total += chunk.length;
          if (total > maxBytes) {
            req.destroy();
            res.destroy();
            finishErr(new Error("Upstream response exceeded size limit."));
            return;
          }
          chunks.push(chunk);
        });

        res.on("end", () => {
          finishOk({
            status,
            contentType,
            body: Buffer.concat(chunks, total)
          });
        });

        res.on("error", (err) => finishErr(err));
      }
    );

    wallClockTimer = setTimeout(() => {
      req.destroy(new Error("Upstream request timed out."));
    }, remainingMs);
    req.setTimeout(remainingMs, () => {
      req.destroy(new Error("Upstream request timed out."));
    });
    req.on("error", (err) => finishErr(err));
    req.end();
  });
}

async function fetchPublicRaw(
  rawUrl: string,
  options: PublicFetchOptions & { requireHttps?: boolean },
  resolveHost?: DnsResolver
): Promise<{ status: number; contentType: string; body: Buffer; finalUrl: string }> {
  const timeoutMs = options.timeoutMs ?? 8000;
  const maxBytes = options.maxBytes ?? 1_500_000;
  const maxRedirects = options.maxRedirects ?? 3;
  const userAgent = options.userAgent ?? "WheresGoodBot/1.0";
  const deadline = Date.now() + timeoutMs;

  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    let parsedHop: URL;
    try {
      parsedHop = new URL(currentUrl);
    } catch {
      throw new SsrfBlockedError("Invalid destination URL.");
    }
    if (options.requireHttps && parsedHop.protocol !== "https:") {
      throw new SsrfBlockedError("Only HTTPS target URLs are permitted.");
    }
    if (parsedHop.username || parsedHop.password) {
      throw new SsrfBlockedError("Embedded URL credentials are not permitted.");
    }
    if (options.allowedHostCheck) {
      const hopHost = normalizeHostForAllowlist(parsedHop);
      if (!hopHost || !options.allowedHostCheck(hopHost)) {
        throw new SsrfBlockedError(
          hop === 0
            ? "Target host is not allowlisted."
            : "Redirect target host is not allowlisted."
        );
      }
    }

    const remainingBeforeDns = deadline - Date.now();
    if (remainingBeforeDns <= 0) {
      throw new Error("Upstream fetch timed out.");
    }

    const { url, resolved } = await validatePublicHttpTarget(
      currentUrl,
      resolveHost,
      remainingBeforeDns
    );

    const remainingAfterDns = deadline - Date.now();
    if (remainingAfterDns <= 0) {
      throw new Error("Upstream fetch timed out.");
    }

    const resp = await requestWithPinnedIpRaw(
      url,
      resolved,
      userAgent,
      maxBytes,
      remainingAfterDns
    );

    if (resp.status >= 300 && resp.status < 400 && resp.location) {
      if (hop === maxRedirects) {
        throw new SsrfBlockedError("Too many redirects.");
      }
      currentUrl = new URL(resp.location, url).toString();
      continue;
    }

    return {
      status: resp.status,
      contentType: resp.contentType,
      body: resp.body,
      finalUrl: url.toString()
    };
  }

  throw new SsrfBlockedError("Too many redirects.");
}

export async function safeFetchPublicText(
  rawUrl: string,
  options: PublicFetchOptions = {},
  resolveHost?: DnsResolver
): Promise<{ status: number; text: string; finalUrl: string }> {
  const resp = await fetchPublicRaw(rawUrl, options, resolveHost);
  return {
    status: resp.status,
    text: resp.body.toString("utf8"),
    finalUrl: resp.finalUrl
  };
}

export async function safeFetchPublicBuffer(
  rawUrl: string,
  allowedHostCheck: (hostname: string) => boolean,
  options: PublicFetchOptions = {},
  resolveHost?: DnsResolver
): Promise<{ status: number; contentType: string; body: Buffer; finalUrl: string }> {
  return fetchPublicRaw(
    rawUrl,
    {
      timeoutMs: 7000,
      maxBytes: 512_000,
      maxRedirects: 2,
      ...options,
      allowedHostCheck,
      requireHttps: true
    },
    resolveHost
  );
}

function requestRedirectHeadersOnly(
  target: URL,
  pinned: { address: string; family: number },
  userAgent: string,
  remainingMs: number
): Promise<{ status: number; location?: string }> {
  if (remainingMs <= 0) {
    return Promise.reject(new Error("Upstream redirect resolution timed out."));
  }

  return new Promise((resolve, reject) => {
    const client = target.protocol === "https:" ? https : http;
    const rawHost = target.hostname.replace(/^\[|\]$/g, "");
    let settled = false;
    let wallClockTimer: ReturnType<typeof setTimeout> | undefined;

    const cleanup = () => {
      if (wallClockTimer !== undefined) {
        clearTimeout(wallClockTimer);
        wallClockTimer = undefined;
      }
    };

    const finishOk = (value: { status: number; location?: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(value);
    };

    const finishErr = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    const req = client.request(
      target,
      {
        method: "GET",
        headers: {
          "User-Agent": userAgent,
          "Accept-Encoding": "identity"
        },
        lookup: (_hostname, opts, cb) => {
          if (opts && (opts as { all?: boolean }).all) {
            (cb as unknown as (err: null, addrs: Array<{ address: string; family: number }>) => void)(
              null,
              [{ address: pinned.address, family: pinned.family }]
            );
          } else {
            cb(null, pinned.address, pinned.family);
          }
        },
        servername:
          target.protocol === "https:" && !net.isIP(rawHost) ? rawHost : undefined
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const rawLoc = res.headers.location;
        const location = Array.isArray(rawLoc) ? rawLoc[0] : rawLoc;
        res.on("error", () => {});
        finishOk({ status, location });
        res.destroy();
        req.destroy();
      }
    );

    wallClockTimer = setTimeout(() => {
      req.destroy(new Error("Upstream redirect resolution timed out."));
    }, remainingMs);
    req.setTimeout(remainingMs, () => {
      req.destroy(new Error("Upstream redirect resolution timed out."));
    });
    req.on("error", (err) => finishErr(err));
    req.end();
  });
}

function normalizeHostForAllowlist(url: URL): string {
  return url.hostname
    .replace(/^\[|\]$/g, "")
    .replace(/\.+$/, "")
    .toLowerCase();
}

export async function resolvePublicRedirectLocation(
  rawUrl: string,
  allowedHostCheck: (hostname: string) => boolean,
  options: { maxHops?: number; timeoutMs?: number; userAgent?: string } = {},
  resolveHost?: DnsResolver
): Promise<string> {
  const maxHops = options.maxHops ?? 3;
  const timeoutMs = options.timeoutMs ?? 6000;
  const userAgent = options.userAgent ?? "WheresGoodBot/1.0";
  const deadline = Date.now() + timeoutMs;

  let currentUrl = rawUrl;
  for (let hop = 0; hop <= maxHops; hop += 1) {
    let parsedInitial: URL;
    try {
      parsedInitial = new URL(currentUrl);
    } catch {
      throw new SsrfBlockedError("Invalid destination URL.");
    }
    if (
      (parsedInitial.protocol !== "http:" && parsedInitial.protocol !== "https:") ||
      parsedInitial.username ||
      parsedInitial.password
    ) {
      throw new SsrfBlockedError("Disallowed redirect URL scheme or credentials.");
    }
    const host = normalizeHostForAllowlist(parsedInitial);
    if (!host || !allowedHostCheck(host)) {
      throw new SsrfBlockedError("Redirect target host is not allowlisted.");
    }

    const remainingBeforeDns = deadline - Date.now();
    if (remainingBeforeDns <= 0) {
      throw new Error("Upstream redirect resolution timed out.");
    }

    const { url, resolved } = await validatePublicHttpTarget(
      currentUrl,
      resolveHost,
      remainingBeforeDns
    );

    const remainingAfterDns = deadline - Date.now();
    if (remainingAfterDns <= 0) {
      throw new Error("Upstream redirect resolution timed out.");
    }

    const resp = await requestRedirectHeadersOnly(
      url,
      resolved,
      userAgent,
      remainingAfterDns
    );

    if (resp.status >= 300 && resp.status < 400 && resp.location) {
      if (hop === maxHops) {
        throw new SsrfBlockedError("Too many redirects.");
      }
      const nextParsed = new URL(resp.location, url);
      if (
        (nextParsed.protocol !== "http:" && nextParsed.protocol !== "https:") ||
        nextParsed.username ||
        nextParsed.password
      ) {
        throw new SsrfBlockedError("Disallowed redirect target URL.");
      }
      const nextHost = normalizeHostForAllowlist(nextParsed);
      if (!nextHost || !allowedHostCheck(nextHost)) {
        throw new SsrfBlockedError("Redirect escaped allowlisted host scope.");
      }
      currentUrl = nextParsed.toString();
      continue;
    }

    return url.toString();
  }

  throw new SsrfBlockedError("Too many redirects.");
}

export async function readStreamTextBounded(
  resp: Response,
  maxBytes: number
): Promise<string> {
  if (!resp.body) {
    const text = await resp.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new Error("Response exceeded byte limit.");
    }
    return text;
  }

  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error("Response exceeded byte limit.");
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}

export async function readRequestTextBounded(
  request: Request,
  maxBytes: number
): Promise<string> {
  if (!request.body) {
    const text = await request.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new Error("Request body exceeded byte limit.");
    }
    return text;
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        total += value.byteLength;
        if (total > maxBytes) {
          await reader.cancel();
          throw new Error("Request body exceeded byte limit.");
        }
        chunks.push(value);
      }
    }
  } finally {
    reader.releaseLock();
  }

  const combined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    combined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(combined);
}
