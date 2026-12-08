import { readStreamTextBounded } from "./ssrf";
import type {
  AttachAppFeedbackPrArgs,
  BotPersistenceAdapter,
  ClaimMentionResult,
  CompleteMentionArgs,
  CreateAppFeedbackFromXArgs,
  CreateMeetupFromXArgs,
  CreatePlaceRequestFromXArgs,
  CreateTableDropFromXArgs
} from "./twitter-bot";
import {
  XApiHttpError,
  hasXOAuth1Credentials,
  type XBotEnvConfig
} from "./x-api";

const MAX_BRIDGE_RESPONSE_BYTES = 128 * 1024;
const OAUTH_BRIDGE_TIMEOUT_MS = 15_000;

export interface OAuthStartResult {
  authorizeUrl: string;
  expiresAt: number;
  scopes: string;
  expectedBotHandle: string;
  redirectUri: string;
}

export type OAuthCallbackResult =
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
    };

export type OAuthTokenSource = "oauth2_store" | "env" | "none";

export interface OAuthAccessTokenResult {
  configured: boolean;
  accessToken?: string;
  botUserId?: string;
  expiresAt?: number;
  source: OAuthTokenSource;
  error?: string;
}

export function resolveConvexHttpSiteUrl(
  env: Record<string, string | undefined> = process.env
): string | null {
  const candidates = [
    env.CONVEX_SITE_URL,
    env.NEXT_PUBLIC_CONVEX_SITE_URL,
    env.NEXT_PUBLIC_CONVEX_URL
  ];
  for (const raw of candidates) {
    if (!raw || !raw.trim()) continue;
    try {
      const parsed = new URL(raw.trim());
      if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
        continue;
      }
      const host = parsed.hostname.toLowerCase();
      if (host.endsWith(".convex.site")) {
        return parsed.origin;
      }
      if (host.endsWith(".convex.cloud")) {
        return `https://${host.slice(0, -".convex.cloud".length)}.convex.site`;
      }
    } catch {
      // ignore invalid URL
    }
  }
  return null;
}

export interface ConvexXBotBridge extends BotPersistenceAdapter {
  getState(): Promise<{
    sinceId: string | null;
    botUserId: string | null;
    oauthConnected?: boolean;
    oauthHasRefreshToken?: boolean;
    oauthExpiresAt?: number | null;
    oauthBotHandle?: string | null;
  }>;
  setState(args: { sinceId?: string; botUserId?: string }): Promise<void>;
  startOAuth(args: {
    redirectUri: string;
    expectedBotHandle?: string;
    includeMediaWrite?: boolean;
  }): Promise<OAuthStartResult>;
  completeOAuth(args: {
    state: string;
    code: string;
  }): Promise<OAuthCallbackResult>;
  getAccessToken(args?: {
    forceRefresh?: boolean;
  }): Promise<OAuthAccessTokenResult>;
}

export function createConvexXBotBridge(opts?: {
  siteUrl?: string;
  internalSecret?: string;
  fetchImpl?: typeof fetch;
}): ConvexXBotBridge | null {
  const siteUrl = opts?.siteUrl ?? resolveConvexHttpSiteUrl(process.env);
  const secret =
    opts?.internalSecret?.trim() ??
    process.env.X_BOT_INTERNAL_SECRET?.trim() ??
    "";
  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;

  if (!siteUrl || secret.length < 16) {
    return null;
  }

  let parsedEndpoint: URL;
  try {
    parsedEndpoint = new URL(`${siteUrl.replace(/\/+$/, "")}/internal/x-bot`);
    if (
      parsedEndpoint.protocol !== "https:" ||
      parsedEndpoint.username ||
      parsedEndpoint.password
    ) {
      return null;
    }
  } catch {
    return null;
  }

  async function callBridge<T>(
    op: string,
    args: Record<string, unknown> = {},
    timeoutMs = 8000
  ): Promise<T> {
    const resp = await fetchImpl(parsedEndpoint.toString(), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${secret}`,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      body: JSON.stringify({ op, args }),
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs)
    });

    const text = await readStreamTextBounded(resp, MAX_BRIDGE_RESPONSE_BYTES);
    let parsed: { ok?: boolean; data?: T; error?: string };
    try {
      parsed = JSON.parse(text) as { ok?: boolean; data?: T; error?: string };
    } catch {
      throw new Error(`Convex X bot bridge returned invalid JSON (HTTP ${resp.status}).`);
    }

    if (!resp.ok || !parsed.ok) {
      throw new Error(
        parsed.error || `Convex X bot bridge failed (HTTP ${resp.status}).`
      );
    }
    return parsed.data as T;
  }

  return {
    async getState() {
      return await callBridge<{
        sinceId: string | null;
        botUserId: string | null;
        oauthConnected?: boolean;
        oauthHasRefreshToken?: boolean;
        oauthExpiresAt?: number | null;
        oauthBotHandle?: string | null;
      }>("getState");
    },
    async setState(args) {
      await callBridge("setState", args);
    },
    async startOAuth(args) {
      return await callBridge<OAuthStartResult>(
        "startOAuth",
        args,
        OAUTH_BRIDGE_TIMEOUT_MS
      );
    },
    async completeOAuth(args) {
      return await callBridge<OAuthCallbackResult>(
        "completeOAuth",
        args,
        OAUTH_BRIDGE_TIMEOUT_MS
      );
    },
    async getAccessToken(args) {
      return await callBridge<OAuthAccessTokenResult>(
        "getAccessToken",
        { forceRefresh: Boolean(args?.forceRefresh) },
        OAUTH_BRIDGE_TIMEOUT_MS
      );
    },
    async claimMention(args) {
      return await callBridge<ClaimMentionResult>("claimMention", args);
    },
    async completeMention(args: CompleteMentionArgs) {
      await callBridge("completeMention", { ...args });
    },
    async createMeetup(args: CreateMeetupFromXArgs) {
      return await callBridge<{
        meetupId: string;
        alreadyExisted: boolean;
        url: string;
      }>("createMeetup", { ...args });
    },
    async createTableDrop(args: CreateTableDropFromXArgs) {
      return await callBridge<{
        dropId: string;
        updated: boolean;
        url: string;
      }>("createTableDrop", { ...args });
    },
    async createPlaceRequest(args: CreatePlaceRequestFromXArgs) {
      return await callBridge<{
        requestId: string;
        alreadyRequested: boolean;
        requestCount: number;
        status: string;
      }>("createPlaceRequest", { ...args });
    },
    async createAppFeedback(args: CreateAppFeedbackFromXArgs) {
      return await callBridge<{
        feedbackKey: string;
        status: string;
        alreadyRecorded: boolean;
        prNumber?: number;
        prUrl?: string;
      }>("createAppFeedback", { ...args });
    },
    async attachAppFeedbackPr(args: AttachAppFeedbackPrArgs) {
      await callBridge("attachAppFeedbackPr", { ...args });
    }
  };
}

export async function hydrateXOAuth2AccessToken(
  config: XBotEnvConfig,
  bridge: ConvexXBotBridge | null
): Promise<OAuthTokenSource> {
  if (hasXOAuth1Credentials(config) || !bridge) {
    return "none";
  }
  const tokenRes = await bridge.getAccessToken();
  if (tokenRes.configured && tokenRes.accessToken) {
    config.userAccessToken = tokenRes.accessToken;
    if (!config.botUserId && tokenRes.botUserId) {
      config.botUserId = tokenRes.botUserId;
    }
  }
  return tokenRes.source;
}

export async function runWithXOAuth2Retry<T>(
  config: XBotEnvConfig,
  tokenSource: OAuthTokenSource,
  bridge: ConvexXBotBridge | null,
  fn: () => Promise<T>
): Promise<T> {
  try {
    return await fn();
  } catch (err) {
    if (
      err instanceof XApiHttpError &&
      err.status === 401 &&
      tokenSource === "oauth2_store" &&
      bridge
    ) {
      const refreshed = await bridge.getAccessToken({ forceRefresh: true });
      if (refreshed.configured && refreshed.accessToken) {
        config.userAccessToken = refreshed.accessToken;
        if (!config.botUserId && refreshed.botUserId) {
          config.botUserId = refreshed.botUserId;
        }
        return await fn();
      }
    }
    throw err;
  }
}
