import { createHash, randomBytes } from "node:crypto";
import { ConvexHttpClient } from "convex/browser";
import { NextResponse } from "next/server";
import { z } from "zod";
import { api } from "../../../../convex/_generated/api";
import {
  FEEDBACK_CATEGORIES,
  sanitizeForPublicPr,
  type FeedbackArtifactInput
} from "@/lib/feedback";
import {
  createFeedbackGitHubPr,
  isAllowedAppOrigin,
  notifyT3FeedbackWebhook
} from "@/lib/feedback-server";
import { checkRateLimitDistributed, getClientIp } from "@/lib/rate-limit";
import { readRequestTextBounded } from "@/lib/ssrf";
import { normalizeConvexUrl } from "@/lib/url-safety";

export const runtime = "nodejs";

const MAX_BODY_BYTES = 16_384;
const IP_LIMIT_MAX = 3;
const IP_LIMIT_WINDOW_MS = 15 * 60_000;
const IP_DAILY_LIMIT_MAX = 5;
const IP_DAILY_WINDOW_MS = 24 * 60 * 60_000;
const GLOBAL_LIMIT_MAX = 20;
const GLOBAL_LIMIT_WINDOW_MS = 60 * 60_000;
const GLOBAL_DAILY_LIMIT_MAX = 150;
const GLOBAL_DAILY_WINDOW_MS = 24 * 60 * 60_000;

const FeedbackBodySchema = z.object({
  category: z.enum(FEEDBACK_CATEGORIES),
  rating: z.number().int().min(1).max(5).optional(),
  title: z.string().trim().min(4).max(120),
  details: z.string().trim().min(10).max(2000),
  city: z.enum(["sydney", "melbourne"]).default("sydney"),
  activeTab: z.string().trim().max(40).optional(),
  pagePath: z.string().trim().max(160).optional(),
  venueId: z.string().trim().max(80).optional(),
  venueName: z.string().trim().max(120).optional(),
  viewport: z.enum(["mobile", "desktop"]).optional(),
  inAppBrowser: z.string().trim().max(40).optional(),
  authorHandle: z.string().trim().max(40).optional(),
  privateContact: z.string().trim().max(160).optional(),
  website: z.string().max(200).optional(),
  openedAtMs: z.number().finite().optional()
});

function generateFeedbackKey(now = new Date()): string {
  const ymd = now.toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = randomBytes(4).toString("hex");
  return `fb-${ymd}-${suffix}`;
}

export async function POST(request: Request) {
  if (!isAllowedAppOrigin(request)) {
    return NextResponse.json(
      { ok: false, error: "Forbidden origin." },
      { status: 403, headers: { "Cache-Control": "no-store" } }
    );
  }

  let rawText: string;
  try {
    rawText = await readRequestTextBounded(request, MAX_BODY_BYTES);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Feedback payload too large." },
      { status: 413, headers: { "Cache-Control": "no-store" } }
    );
  }

  let jsonBody: unknown;
  try {
    jsonBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const parsedResult = FeedbackBodySchema.safeParse(jsonBody);
  if (!parsedResult.success) {
    const firstIssue = parsedResult.error.issues[0]?.message;
    return NextResponse.json(
      { ok: false, error: firstIssue || "Please complete all required feedback fields." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }
  const parsed = parsedResult.data;

  // Honeypot trap for automated spam bots
  if (parsed.website && parsed.website.trim().length > 0) {
    return NextResponse.json(
      { ok: true, mode: "queued", feedbackKey: "fb-accepted" },
      { status: 202, headers: { "Cache-Control": "no-store" } }
    );
  }

  // Sub-second timing guard
  if (
    parsed.openedAtMs !== undefined &&
    Date.now() - parsed.openedAtMs < 1000
  ) {
    return NextResponse.json(
      { ok: false, error: "Please take a moment before submitting feedback." },
      { status: 400, headers: { "Cache-Control": "no-store" } }
    );
  }

  const clientIp = getClientIp(request);
  const ipLimit = await checkRateLimitDistributed(
    `feedback:ip:${clientIp}`,
    IP_LIMIT_MAX,
    IP_LIMIT_WINDOW_MS
  );
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Too many feedback submissions. Please wait ${ipLimit.retryAfterSec}s.`
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(ipLimit.retryAfterSec),
          "Cache-Control": "no-store"
        }
      }
    );
  }

  const ipDailyLimit = await checkRateLimitDistributed(
    `feedback:ip-day:${clientIp}`,
    IP_DAILY_LIMIT_MAX,
    IP_DAILY_WINDOW_MS
  );
  if (!ipDailyLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: `Daily limit reached (max ${IP_DAILY_LIMIT_MAX} requests per day). Please try again tomorrow.`
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(ipDailyLimit.retryAfterSec),
          "Cache-Control": "no-store"
        }
      }
    );
  }

  const globalLimit = await checkRateLimitDistributed(
    "feedback:global",
    GLOBAL_LIMIT_MAX,
    GLOBAL_LIMIT_WINDOW_MS
  );
  if (!globalLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Feedback inbox is busy right now. Please try again shortly."
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(globalLimit.retryAfterSec),
          "Cache-Control": "no-store"
        }
      }
    );
  }

  const globalDailyLimit = await checkRateLimitDistributed(
    "feedback:global-day",
    GLOBAL_DAILY_LIMIT_MAX,
    GLOBAL_DAILY_WINDOW_MS
  );
  if (!globalDailyLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        error: "Daily community request capacity reached. Please try again tomorrow."
      },
      {
        status: 429,
        headers: {
          "Retry-After": String(globalDailyLimit.retryAfterSec),
          "Cache-Control": "no-store"
        }
      }
    );
  }

  const nowDate = new Date();
  const submittedAtIso = nowDate.toISOString();
  const feedbackKey = generateFeedbackKey(nowDate);
  const attachToken = randomBytes(32).toString("hex");
  const attachTokenHash = createHash("sha256")
    .update(attachToken)
    .digest("hex");

  const convexUrl = normalizeConvexUrl(
    process.env.NEXT_PUBLIC_CONVEX_URL,
    process.env.NODE_ENV !== "production"
  );
  const githubToken = process.env.GITHUB_FEEDBACK_TOKEN?.trim() || "";

  if (!convexUrl && !githubToken) {
    return NextResponse.json(
      {
        ok: false,
        error:
          "Feedback is unavailable here. Please try again later."
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  let convexClient: ConvexHttpClient | null = null;
  let convexSaved = false;
  if (convexUrl) {
    try {
      convexClient = new ConvexHttpClient(convexUrl);
      await convexClient.mutation(api.venues.submitUserFeedback, {
        feedbackKey,
        category: parsed.category,
        ...(parsed.rating !== undefined ? { rating: parsed.rating } : {}),
        title: parsed.title,
        details: parsed.details,
        city: parsed.city,
        ...(parsed.activeTab ? { activeTab: parsed.activeTab } : {}),
        ...(parsed.pagePath ? { pagePath: parsed.pagePath } : {}),
        ...(parsed.venueId ? { venueId: parsed.venueId } : {}),
        ...(parsed.venueName ? { venueName: parsed.venueName } : {}),
        ...(parsed.viewport ? { viewport: parsed.viewport } : {}),
        ...(parsed.inAppBrowser ? { inAppBrowser: parsed.inAppBrowser } : {}),
        ...(parsed.authorHandle ? { authorHandle: parsed.authorHandle } : {}),
        ...(parsed.privateContact
          ? { privateContact: parsed.privateContact }
          : {}),
        attachTokenHash
      });
      convexSaved = true;
    } catch {
      convexSaved = false;
    }
  }

  // The public report cannot carry private contact details. Never silently drop them.
  if (!convexSaved && parsed.privateContact) {
    return NextResponse.json(
      { ok: false, error: "Could not confirm private contact storage. No public report was filed. Try again later." },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (!convexSaved && !githubToken) {
    return NextResponse.json(
      {
        ok: false,
        error: "Unable to save feedback right now. Please try again shortly."
      },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }

  const artifactInput: FeedbackArtifactInput = {
    feedbackKey,
    category: parsed.category,
    rating: parsed.rating,
    title: parsed.title,
    details: parsed.details,
    city: parsed.city,
    activeTab: parsed.activeTab,
    pagePath: parsed.pagePath,
    venueId: parsed.venueId,
    venueName: parsed.venueName,
    viewport: parsed.viewport,
    inAppBrowser: parsed.inAppBrowser,
    authorHandle: parsed.authorHandle,
    submittedAtIso
  };

  if (githubToken) {
    try {
      const pr = await createFeedbackGitHubPr(artifactInput, {
        token: githubToken
      });
      if (convexClient && convexSaved) {
        try {
          await convexClient.mutation(api.venues.attachFeedbackPr, {
            feedbackKey,
            attachToken,
            prNumber: pr.prNumber,
            prUrl: pr.prUrl,
            branchName: pr.branchName
          });
        } catch {
          // Non-fatal if attach fails; PR is already opened
        }
      }
      await notifyT3FeedbackWebhook({
        feedbackKey,
        category: parsed.category,
        title: sanitizeForPublicPr(parsed.title, 120),
        city: parsed.city,
        rating: parsed.rating,
        prNumber: pr.prNumber,
        prUrl: pr.prUrl,
        mode: "pr_opened",
        submittedAt: submittedAtIso
      });
      return NextResponse.json(
        {
          ok: true,
          mode: "pr_opened",
          feedbackKey,
          prNumber: pr.prNumber,
          prUrl: pr.prUrl
        },
        { status: 201, headers: { "Cache-Control": "no-store" } }
      );
    } catch {
      if (!convexSaved) {
        return NextResponse.json(
          {
            ok: false,
            error: "Could not file feedback PR right now. Please try again."
          },
          { status: 502, headers: { "Cache-Control": "no-store" } }
        );
      }
    }
  }

  await notifyT3FeedbackWebhook({
    feedbackKey,
    category: parsed.category,
    title: sanitizeForPublicPr(parsed.title, 120),
    city: parsed.city,
    rating: parsed.rating,
    mode: "queued",
    submittedAt: submittedAtIso
  });

  return NextResponse.json(
    {
      ok: true,
      mode: "queued",
      feedbackKey
    },
    { status: 202, headers: { "Cache-Control": "no-store" } }
  );
}
