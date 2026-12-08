import { timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { jsonApiResponse } from "@/lib/agent-live";
import { readRequestTextBounded } from "@/lib/ssrf";
import { createConvexXBotBridge } from "@/lib/x-convex-bridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_PINNED_SITE_ORIGIN = "https://wheresgood.food";
const OAUTH_CALLBACK_PATH = "/api/x/oauth/callback";

const StartOAuthSchema = z.object({
  includeMediaWrite: z.boolean().optional()
});

function verifyBearerSecret(authHeader: string | null, expected: string): boolean {
  if (!authHeader) return false;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const provided = match?.[1]?.trim() ?? "";
  if (!provided) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

function resolvePinnedOAuthRedirectUri(): string {
  const raw = process.env.SITE_URL?.trim();
  if (!raw) {
    return `${DEFAULT_PINNED_SITE_ORIGIN}${OAUTH_CALLBACK_PATH}`;
  }
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
    if (
      parsed.protocol === "https:" &&
      !parsed.username &&
      !parsed.password &&
      host &&
      host !== "localhost" &&
      !host.endsWith(".localhost") &&
      !host.endsWith(".local") &&
      !host.endsWith(".internal") &&
      !host.startsWith("127.") &&
      !host.startsWith("10.") &&
      !host.startsWith("169.254.") &&
      !host.startsWith("192.168.") &&
      !/^172\.(?:1[6-9]|2\d|3[01])\./.test(host) &&
      host !== "::1"
    ) {
      return `${parsed.origin}${OAUTH_CALLBACK_PATH}`;
    }
  } catch {
    // Fall back to default pinned production origin
  }
  return `${DEFAULT_PINNED_SITE_ORIGIN}${OAUTH_CALLBACK_PATH}`;
}

export async function POST(request: Request) {
  const cronSecret = process.env.X_BOT_CRON_SECRET?.trim() ?? "";
  if (cronSecret.length < 16) {
    return jsonApiResponse(
      { error: "X OAuth admin secret is not configured." },
      { status: 503, cacheControl: "no-store" }
    );
  }

  if (!verifyBearerSecret(request.headers.get("authorization"), cronSecret)) {
    return jsonApiResponse(
      { error: "Unauthorized" },
      { status: 401, cacheControl: "no-store" }
    );
  }

  let rawBody = "";
  try {
    rawBody = await readRequestTextBounded(request, 4096);
  } catch {
    return jsonApiResponse(
      { error: "Request body exceeds 4096 byte limit." },
      { status: 413, cacheControl: "no-store" }
    );
  }

  let parsedBody: Record<string, unknown> = {};
  if (rawBody.trim()) {
    try {
      const json = JSON.parse(rawBody) as unknown;
      if (!json || typeof json !== "object" || Array.isArray(json)) {
        return jsonApiResponse(
          { error: "Request body must be a JSON object." },
          { status: 400, cacheControl: "no-store" }
        );
      }
      parsedBody = json as Record<string, unknown>;
    } catch {
      return jsonApiResponse(
        { error: "Invalid JSON body." },
        { status: 400, cacheControl: "no-store" }
      );
    }
  }

  const parsedInput = StartOAuthSchema.safeParse(parsedBody);
  if (!parsedInput.success) {
    return jsonApiResponse(
      {
        error: "Invalid OAuth start parameters.",
        details: parsedInput.error.issues.map((i) => i.message)
      },
      { status: 400, cacheControl: "no-store" }
    );
  }

  const bridge = createConvexXBotBridge();
  if (!bridge) {
    return jsonApiResponse(
      {
        error:
          "Convex X bot bridge is not configured (CONVEX_SITE_URL / X_BOT_INTERNAL_SECRET)."
      },
      { status: 503, cacheControl: "no-store" }
    );
  }

  const redirectUri = resolvePinnedOAuthRedirectUri();

  try {
    const started = await bridge.startOAuth({
      redirectUri,
      includeMediaWrite: parsedInput.data.includeMediaWrite
    });
    return jsonApiResponse(
      {
        ok: true,
        authorizeUrl: started.authorizeUrl,
        expiresAt: started.expiresAt,
        scopes: started.scopes,
        expectedBotHandle: started.expectedBotHandle,
        redirectUri: started.redirectUri
      },
      { status: 200, cacheControl: "no-store" }
    );
  } catch (err) {
    return jsonApiResponse(
      {
        error:
          err instanceof Error
            ? err.message
            : "Failed to initialize X OAuth flow."
      },
      { status: 500, cacheControl: "no-store" }
    );
  }
}
