"use node";

import { createHash, randomBytes } from "node:crypto";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction } from "./_generated/server";

const X_OAUTH2_AUTHORIZE_URL = "https://x.com/i/oauth2/authorize";
const X_OAUTH2_TOKEN_URL = "https://api.x.com/2/oauth2/token";
const X_USERS_ME_URL = "https://api.x.com/2/users/me";
const OAUTH2_PENDING_TTL_MS = 10 * 60_000;
const OAUTH2_REFRESH_BUFFER_MS = 5 * 60_000;
const OAUTH2_HTTP_TIMEOUT_MS = 12_000;
const MAX_OAUTH2_RESPONSE_BYTES = 256 * 1024;
const X_USERNAME_RE = /^[A-Za-z0-9_]{1,15}$/;
const NUMERIC_ID_RE = /^[0-9]{1,20}$/;

function readCleanEnv(name: string): string | undefined {
  const val = process.env[name];
  if (typeof val !== "string") return undefined;
  if (/[\r\n]/.test(val)) return undefined;
  const trimmed = val.trim();
  return trimmed || undefined;
}

function getXOAuth2ClientCreds(): { clientId: string; clientSecret: string } | null {
  const clientId = readCleanEnv("X_CLIENT_ID") || readCleanEnv("X_OAUTH2_CLIENT_ID");
  const clientSecret =
    readCleanEnv("X_CLIENT_SECRET") || readCleanEnv("X_OAUTH2_CLIENT_SECRET");
  if (!clientId || !clientSecret) return null;
  return { clientId, clientSecret };
}

function cleanOAuthError(raw: string): string {
  return raw
    .replace(/[\x00-\x1F\x7F]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 180);
}

async function readResponseTextBounded(
  resp: Response,
  maxBytes: number
): Promise<string> {
  if (!resp.body) {
    const text = await resp.text();
    if (Buffer.byteLength(text, "utf8") > maxBytes) {
      throw new Error("OAuth response exceeded maximum allowed size.");
    }
    return text;
  }
  const reader = resp.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel().catch(() => {});
        throw new Error("OAuth response exceeded maximum allowed size.");
      }
      chunks.push(value);
    }
  }
  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function validatePublicHttpsOrigin(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (
      parsed.protocol !== "https:" ||
      parsed.username ||
      parsed.password ||
      !host ||
      host === "localhost" ||
      host.endsWith(".localhost") ||
      host.endsWith(".local") ||
      host.endsWith(".internal") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("169.254.") ||
      host.startsWith("192.168.") ||
      /^172\.(?:1[6-9]|2\d|3[01])\./.test(host) ||
      host === "::1"
    ) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

export const pollXMentionsFromCron = internalAction({
  args: {},
  handler: async (ctx) => {
    if (process.env.X_BOT_ENABLED !== "true") {
      return { skipped: true, reason: "X_BOT_ENABLED is not true" };
    }

    const siteOrigin = validatePublicHttpsOrigin(process.env.SITE_URL);
    const cronSecret = process.env.X_BOT_CRON_SECRET?.trim() ?? "";
    if (!siteOrigin || cronSecret.length < 16) {
      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "x-mentions-bot-poll",
        status: "skipped",
        refreshedCount: 0,
        closedDetected: [],
        message: "Skipped: SITE_URL or X_BOT_CRON_SECRET missing/invalid."
      });
      return { skipped: true, reason: "missing SITE_URL or X_BOT_CRON_SECRET" };
    }

    try {
      const resp = await fetch(`${siteOrigin}/api/x/mentions/poll`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${cronSecret}`,
          "Content-Type": "application/json"
        },
        body: JSON.stringify({ maxMentions: 10 }),
        redirect: "error",
        signal: AbortSignal.timeout(25_000)
      });
      const text = await resp.text();
      let processed = 0;
      try {
        const parsed = JSON.parse(text) as {
          repliedCount?: number;
          processedCount?: number;
        };
        processed = Number(parsed.repliedCount ?? parsed.processedCount ?? 0);
      } catch {
        processed = 0;
      }

      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "x-mentions-bot-poll",
        status: resp.ok ? "ok" : "error",
        refreshedCount: Number.isFinite(processed) ? processed : 0,
        closedDetected: [],
        message: resp.ok
          ? `X poll completed (HTTP ${resp.status}).`
          : `X poll failed with HTTP ${resp.status}.`
      });

      return { skipped: false, ok: resp.ok, status: resp.status };
    } catch (err) {
      await ctx.runMutation(internal.venues.logCronRun, {
        jobName: "x-mentions-bot-poll",
        status: "error",
        refreshedCount: 0,
        closedDetected: [],
        message:
          err instanceof Error ? err.message.slice(0, 180) : "X poll error"
      });
      return { skipped: false, ok: false };
    }
  }
});

interface XOAuthTokenResponse {
  token_type?: unknown;
  expires_in?: unknown;
  access_token?: unknown;
  refresh_token?: unknown;
  scope?: unknown;
  error?: unknown;
  error_description?: unknown;
  title?: unknown;
  detail?: unknown;
}

function extractOAuthErrorDetail(
  parsed: XOAuthTokenResponse | null,
  status: number
): string {
  const detail =
    (typeof parsed?.error_description === "string" && parsed.error_description) ||
    (typeof parsed?.detail === "string" && parsed.detail) ||
    (typeof parsed?.error === "string" && parsed.error) ||
    (typeof parsed?.title === "string" && parsed.title) ||
    `HTTP ${status}`;
  return cleanOAuthError(`X OAuth HTTP ${status}: ${detail}`);
}

export const startOAuth2Flow = internalAction({
  args: {
    redirectUri: v.string(),
    expectedBotHandle: v.optional(v.string()),
    includeMediaWrite: v.optional(v.boolean())
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    authorizeUrl: string;
    expiresAt: number;
    scopes: string;
    expectedBotHandle: string;
    redirectUri: string;
  }> => {
    const creds = getXOAuth2ClientCreds();
    if (!creds) {
      throw new Error(
        "Missing X_CLIENT_ID or X_CLIENT_SECRET in Convex environment variables."
      );
    }

    let parsedRedirect: URL;
    try {
      parsedRedirect = new URL(args.redirectUri.trim());
    } catch {
      throw new Error("Invalid OAuth redirectUri.");
    }
    const validOrigin = validatePublicHttpsOrigin(parsedRedirect.origin);
    if (
      !validOrigin ||
      parsedRedirect.pathname !== "/api/x/oauth/callback" ||
      parsedRedirect.search ||
      parsedRedirect.hash
    ) {
      throw new Error(
        "OAuth redirectUri must use an HTTPS public origin ending in /api/x/oauth/callback."
      );
    }
    const redirectUri = `${validOrigin}/api/x/oauth/callback`;

    const rawHandle = (
      args.expectedBotHandle ||
      readCleanEnv("X_BOT_HANDLE") ||
      "wheresgoodfood"
    )
      .trim()
      .replace(/^@+/, "");
    if (!X_USERNAME_RE.test(rawHandle)) {
      throw new Error("Invalid expected X bot handle.");
    }

    const state = randomBytes(32).toString("hex");
    const codeVerifier = randomBytes(32).toString("base64url");
    const codeChallenge = createHash("sha256")
      .update(codeVerifier)
      .digest("base64url");
    const scopes =
      args.includeMediaWrite === false
        ? "tweet.read tweet.write users.read offline.access"
        : "tweet.read tweet.write users.read media.write offline.access";
    const expiresAt = Date.now() + OAUTH2_PENDING_TTL_MS;

    await ctx.runMutation(internal.xBot.setOAuthPending, {
      state,
      codeVerifier,
      redirectUri,
      expectedBotHandle: rawHandle,
      scopes,
      expiresAt
    });

    const params = new URLSearchParams({
      response_type: "code",
      client_id: creds.clientId,
      redirect_uri: redirectUri,
      scope: scopes,
      state,
      code_challenge: codeChallenge,
      code_challenge_method: "S256"
    });

    return {
      authorizeUrl: `${X_OAUTH2_AUTHORIZE_URL}?${params.toString()}`,
      expiresAt,
      scopes,
      expectedBotHandle: rawHandle,
      redirectUri
    };
  }
});

export const completeOAuth2Callback = internalAction({
  args: {
    state: v.string(),
    code: v.string()
  },
  handler: async (
    ctx,
    args
  ): Promise<
    | {
        ok: true;
        botHandle: string;
        botUserId: string;
        expiresAt: number;
        hasRefreshToken: true;
        scope: string;
      }
    | {
        ok: false;
        error: string;
      }
  > => {
    const creds = getXOAuth2ClientCreds();
    if (!creds) {
      return {
        ok: false as const,
        error: "X_CLIENT_ID or X_CLIENT_SECRET is not configured in Convex."
      };
    }

    const state = args.state.trim();
    const code = args.code.trim();
    if (!/^[0-9a-f]{32,128}$/.test(state) || !/^[!-~]{8,512}$/.test(code)) {
      return {
        ok: false as const,
        error: "Malformed OAuth state or authorization code."
      };
    }

    const consumed = await ctx.runMutation(internal.xBot.consumeOAuthPending, {
      state
    });
    if (!consumed.ok) {
      const msg =
        consumed.reason === "no_pending_flow"
          ? "No pending X OAuth authorization found. Start the flow again."
          : consumed.reason === "expired"
            ? "This X OAuth authorization link expired (10 min limit). Start the flow again."
            : "OAuth state mismatch. Please start a fresh authorization link.";
      return { ok: false as const, error: msg };
    }

    const basicAuth = Buffer.from(
      `${creds.clientId}:${creds.clientSecret}`,
      "utf8"
    ).toString("base64");

    let tokenJson: XOAuthTokenResponse | null = null;
    let tokenRespOk = false;
    let tokenStatus = 0;
    try {
      const tokenResp = await fetch(X_OAUTH2_TOKEN_URL, {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
          "User-Agent": "wheresgood-x-bot/1.0"
        },
        body: new URLSearchParams({
          grant_type: "authorization_code",
          code,
          redirect_uri: consumed.redirectUri,
          code_verifier: consumed.codeVerifier
        }).toString(),
        redirect: "error",
        signal: AbortSignal.timeout(OAUTH2_HTTP_TIMEOUT_MS)
      });
      tokenStatus = tokenResp.status;
      tokenRespOk = tokenResp.ok;
      const rawTokenText = await readResponseTextBounded(
        tokenResp,
        MAX_OAUTH2_RESPONSE_BYTES
      );
      try {
        tokenJson = JSON.parse(rawTokenText) as XOAuthTokenResponse;
      } catch {
        tokenJson = null;
      }
    } catch (err) {
      return {
        ok: false as const,
        error: cleanOAuthError(
          err instanceof Error ? err.message : "OAuth token exchange network error"
        )
      };
    }

    if (!tokenRespOk || !tokenJson) {
      return {
        ok: false as const,
        error: extractOAuthErrorDetail(tokenJson, tokenStatus || 502)
      };
    }

    const accessToken =
      typeof tokenJson.access_token === "string"
        ? tokenJson.access_token.trim()
        : "";
    const refreshToken =
      typeof tokenJson.refresh_token === "string"
        ? tokenJson.refresh_token.trim()
        : "";
    if (!accessToken || !refreshToken) {
      return {
        ok: false as const,
        error:
          "X OAuth response did not include both access_token and refresh_token (check offline.access scope)."
      };
    }

    const rawExpiresIn = Number(tokenJson.expires_in);
    const expiresInSec =
      Number.isFinite(rawExpiresIn) && rawExpiresIn > 60 ? rawExpiresIn : 7200;
    const expiresAt = Date.now() + expiresInSec * 1000;
    const scope =
      typeof tokenJson.scope === "string" && tokenJson.scope.trim()
        ? tokenJson.scope.trim()
        : consumed.scopes;

    let meUsername = "";
    let meId = "";
    try {
      const meResp = await fetch(X_USERS_ME_URL, {
        method: "GET",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/json",
          "User-Agent": "wheresgood-x-bot/1.0"
        },
        redirect: "error",
        signal: AbortSignal.timeout(OAUTH2_HTTP_TIMEOUT_MS)
      });
      const meText = await readResponseTextBounded(
        meResp,
        MAX_OAUTH2_RESPONSE_BYTES
      );
      const meJson = JSON.parse(meText) as {
        data?: { id?: unknown; username?: unknown };
      };
      if (!meResp.ok || !meJson?.data) {
        return {
          ok: false as const,
          error: cleanOAuthError(
            `Failed to verify X account identity (/2/users/me HTTP ${meResp.status}).`
          )
        };
      }
      meId = typeof meJson.data.id === "string" ? meJson.data.id.trim() : "";
      meUsername =
        typeof meJson.data.username === "string"
          ? meJson.data.username.trim().replace(/^@+/, "")
          : "";
    } catch (err) {
      return {
        ok: false as const,
        error: cleanOAuthError(
          err instanceof Error ? err.message : "Failed to verify /2/users/me"
        )
      };
    }

    if (!NUMERIC_ID_RE.test(meId) || !X_USERNAME_RE.test(meUsername)) {
      return {
        ok: false as const,
        error: "X /2/users/me returned an invalid account ID or username."
      };
    }

    if (meUsername.toLowerCase() !== consumed.expectedBotHandle.toLowerCase()) {
      return {
        ok: false as const,
        error: `Authorized as @${meUsername}, expected @${consumed.expectedBotHandle}. Switch X accounts to @${consumed.expectedBotHandle} and retry.`
      };
    }

    await ctx.runMutation(internal.xBot.saveOAuthTokens, {
      accessToken,
      refreshToken,
      expiresAt,
      scope,
      botUserId: meId,
      botHandle: `@${meUsername}`
    });

    return {
      ok: true as const,
      botHandle: `@${meUsername}`,
      botUserId: meId,
      expiresAt,
      hasRefreshToken: true as const,
      scope
    };
  }
});

export const getValidXUserAccessToken = internalAction({
  args: {
    forceRefresh: v.optional(v.boolean())
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    configured: boolean;
    accessToken?: string;
    botUserId?: string;
    expiresAt?: number;
    source: "oauth2_store" | "env" | "none";
    error?: string;
  }> => {
    const stored = await ctx.runQuery(internal.xBot.getOAuthTokensInternal, {});
    if (!stored) {
      const envToken =
        readCleanEnv("X_OAUTH2_ACCESS_TOKEN") ||
        readCleanEnv("X_USER_ACCESS_TOKEN");
      if (envToken) {
        return {
          configured: true,
          accessToken: envToken,
          source: "env" as const
        };
      }
      return {
        configured: false,
        source: "none" as const
      };
    }

    const forceRefresh = Boolean(args.forceRefresh);
    if (
      !forceRefresh &&
      stored.accessToken &&
      stored.expiresAt > Date.now() + OAUTH2_REFRESH_BUFFER_MS
    ) {
      return {
        configured: true,
        accessToken: stored.accessToken,
        botUserId: stored.botUserId,
        expiresAt: stored.expiresAt,
        source: "oauth2_store" as const
      };
    }

    const creds = getXOAuth2ClientCreds();
    if (!creds) {
      if (!forceRefresh && stored.accessToken && stored.expiresAt > Date.now() + 30_000) {
        return {
          configured: true,
          accessToken: stored.accessToken,
          botUserId: stored.botUserId,
          expiresAt: stored.expiresAt,
          source: "oauth2_store" as const
        };
      }
      return {
        configured: false,
        source: "oauth2_store" as const,
        error: "X_CLIENT_ID / X_CLIENT_SECRET missing for OAuth token refresh."
      };
    }

    const holderId = randomBytes(16).toString("hex");
    let lock = await ctx.runMutation(internal.xBot.acquireOAuthRefreshLock, {
      holderId,
      ttlMs: 30_000
    });

    if (!lock.acquired) {
      for (let i = 0; i < 4; i += 1) {
        await sleepMs(1000);
        const waited = await ctx.runQuery(internal.xBot.getOAuthTokensInternal, {});
        if (
          waited &&
          waited.updatedAt > stored.updatedAt &&
          waited.accessToken
        ) {
          return {
            configured: true,
            accessToken: waited.accessToken,
            botUserId: waited.botUserId,
            expiresAt: waited.expiresAt,
            source: "oauth2_store" as const
          };
        }
      }
      lock = await ctx.runMutation(internal.xBot.acquireOAuthRefreshLock, {
        holderId,
        ttlMs: 30_000
      });
      if (!lock.acquired) {
        return {
          configured: false,
          source: "oauth2_store" as const,
          error: "OAuth token refresh lock held by another worker."
        };
      }
    }

    try {
      const latest = await ctx.runQuery(internal.xBot.getOAuthTokensInternal, {});
      if (
        latest &&
        latest.updatedAt > stored.updatedAt &&
        latest.accessToken &&
        latest.expiresAt > Date.now() + OAUTH2_REFRESH_BUFFER_MS
      ) {
        return {
          configured: true,
          accessToken: latest.accessToken,
          botUserId: latest.botUserId,
          expiresAt: latest.expiresAt,
          source: "oauth2_store" as const
        };
      }

      const current = latest ?? stored;
      const basicAuth = Buffer.from(
        `${creds.clientId}:${creds.clientSecret}`,
        "utf8"
      ).toString("base64");

      const resp = await fetch(X_OAUTH2_TOKEN_URL, {
        method: "POST",
        headers: {
          Authorization: `Basic ${basicAuth}`,
          "Content-Type": "application/x-www-form-urlencoded",
          Accept: "application/json",
          "User-Agent": "wheresgood-x-bot/1.0"
        },
        body: new URLSearchParams({
          grant_type: "refresh_token",
          refresh_token: current.refreshToken
        }).toString(),
        redirect: "error",
        signal: AbortSignal.timeout(OAUTH2_HTTP_TIMEOUT_MS)
      });

      const rawText = await readResponseTextBounded(resp, MAX_OAUTH2_RESPONSE_BYTES);
      let parsed: XOAuthTokenResponse | null = null;
      try {
        parsed = JSON.parse(rawText) as XOAuthTokenResponse;
      } catch {
        parsed = null;
      }

      if (!resp.ok || !parsed) {
        return {
          configured: false,
          source: "oauth2_store" as const,
          error: extractOAuthErrorDetail(parsed, resp.status)
        };
      }

      const nextAccess =
        typeof parsed.access_token === "string" ? parsed.access_token.trim() : "";
      const nextRefresh =
        typeof parsed.refresh_token === "string" && parsed.refresh_token.trim()
          ? parsed.refresh_token.trim()
          : current.refreshToken;
      if (!nextAccess || !nextRefresh) {
        return {
          configured: false,
          source: "oauth2_store" as const,
          error: "X refresh response omitted access_token."
        };
      }

      const rawExpiresIn = Number(parsed.expires_in);
      const expiresInSec =
        Number.isFinite(rawExpiresIn) && rawExpiresIn > 60 ? rawExpiresIn : 7200;
      const nextExpiresAt = Date.now() + expiresInSec * 1000;
      const nextScope =
        typeof parsed.scope === "string" && parsed.scope.trim()
          ? parsed.scope.trim()
          : current.scope;

      await ctx.runMutation(internal.xBot.saveOAuthTokens, {
        accessToken: nextAccess,
        refreshToken: nextRefresh,
        expiresAt: nextExpiresAt,
        scope: nextScope,
        botUserId: current.botUserId,
        botHandle: current.botHandle,
        lockHolderId: holderId
      });

      return {
        configured: true,
        accessToken: nextAccess,
        botUserId: current.botUserId,
        expiresAt: nextExpiresAt,
        source: "oauth2_store" as const
      };
    } catch (err) {
      return {
        configured: false,
        source: "oauth2_store" as const,
        error: cleanOAuthError(
          err instanceof Error ? err.message : "OAuth token refresh failed"
        )
      };
    } finally {
      await ctx.runMutation(internal.xBot.releaseOAuthRefreshLock, {
        holderId
      });
    }
  }
});
