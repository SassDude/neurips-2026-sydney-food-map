import { createHmac } from "node:crypto";
import {
  buildFeedbackMarkdown,
  buildFeedbackPrBody,
  buildFeedbackSubmissionPath,
  FEEDBACK_CATEGORY_META,
  isValidFeedbackKey,
  isValidFeedbackRepo,
  sanitizeForPublicPr,
  type FeedbackArtifactInput
} from "./feedback.ts";
import { readStreamTextBounded } from "./ssrf.ts";
import { isSafeHttpUrl } from "./url-safety.ts";

const GITHUB_API_TIMEOUT_MS = 8_000;
const WEBHOOK_TIMEOUT_MS = 2_500;
const MAX_GITHUB_RESPONSE_BYTES = 256_000;

const ALLOWED_APP_ORIGINS = new Set<string>([
  "https://wheresgood.food",
  "https://www.wheresgood.food",
  "https://whereisgood.food",
  "https://www.whereisgood.food",
  "https://wheresgood.bar",
  "https://www.wheresgood.bar",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

export function isAllowedAppOrigin(request: Request): boolean {
  const rawOrigin = request.headers.get("origin");
  if (!rawOrigin) return true;
  let originUrl: URL;
  try {
    originUrl = new URL(rawOrigin);
  } catch {
    return false;
  }
  const normalizedOrigin = originUrl.origin;
  if (ALLOWED_APP_ORIGINS.has(normalizedOrigin)) {
    return true;
  }
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl && normalizedOrigin === `https://${vercelUrl}`) {
    return true;
  }
  const hostHeader = request.headers.get("host")?.trim();
  if (hostHeader) {
    const expectedHttps = `https://${hostHeader}`;
    const expectedHttp =
      hostHeader.startsWith("localhost") || hostHeader.startsWith("127.0.0.1")
        ? `http://${hostHeader}`
        : null;
    if (
      normalizedOrigin === expectedHttps ||
      (expectedHttp && normalizedOrigin === expectedHttp)
    ) {
      return true;
    }
  }
  return false;
}

export function signWebhookPayload(secret: string, body: string): string {
  const hex = createHmac("sha256", secret).update(body).digest("hex");
  return `sha256=${hex}`;
}

export interface CreateFeedbackPrResult {
  prNumber: number;
  prUrl: string;
  branchName: string;
}

async function githubApiJson<T>(
  fetchImpl: typeof fetch,
  url: string,
  token: string,
  init: { method: "GET" | "POST" | "PUT"; body?: unknown }
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GITHUB_API_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, {
      method: init.method,
      redirect: "error",
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "wheresgood-food-feedback-bot/1.0",
        ...(init.body !== undefined
          ? { "Content-Type": "application/json" }
          : {})
      },
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
      signal: controller.signal
    });

    const text = await readStreamTextBounded(res, MAX_GITHUB_RESPONSE_BYTES);
    if (!res.ok) {
      throw new Error(`GitHub API ${res.status}: ${text.slice(0, 200)}`);
    }
    return JSON.parse(text) as T;
  } finally {
    clearTimeout(timer);
  }
}

export async function createFeedbackGitHubPr(
  input: FeedbackArtifactInput,
  opts?: {
    token?: string;
    repo?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<CreateFeedbackPrResult> {
  const token = (opts?.token ?? process.env.GITHUB_FEEDBACK_TOKEN ?? "").trim();
  if (!token) {
    throw new Error("GITHUB_FEEDBACK_TOKEN is not configured.");
  }

  const repoSlug = (
    opts?.repo ??
    process.env.GITHUB_FEEDBACK_REPO ??
    "SassDude/neurips-2026-sydney-food-map"
  ).trim();
  if (!isValidFeedbackRepo(repoSlug)) {
    throw new Error("Invalid GitHub feedback repository slug.");
  }

  if (!isValidFeedbackKey(input.feedbackKey)) {
    throw new Error("Invalid feedbackKey for GitHub PR.");
  }

  const [owner, repo] = repoSlug.split("/");
  const baseUrl = `https://api.github.com/repos/${owner}/${repo}`;
  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;

  const mainRef = await githubApiJson<{ object: { sha: string } }>(
    fetchImpl,
    `${baseUrl}/git/ref/heads/main`,
    token,
    { method: "GET" }
  );
  const baseSha = mainRef?.object?.sha;
  if (typeof baseSha !== "string" || !/^[0-9a-f]{40}$/i.test(baseSha)) {
    throw new Error("Unexpected main branch SHA from GitHub.");
  }

  const branchName = `feedback/${input.feedbackKey}`;
  await githubApiJson(fetchImpl, `${baseUrl}/git/refs`, token, {
    method: "POST",
    body: {
      ref: `refs/heads/${branchName}`,
      sha: baseSha
    }
  });

  const filePath = buildFeedbackSubmissionPath(
    input.feedbackKey,
    input.submittedAtIso
  );
  const markdown = buildFeedbackMarkdown(input);
  await githubApiJson(fetchImpl, `${baseUrl}/contents/${filePath}`, token, {
    method: "PUT",
    body: {
      message: `feedback(${input.category}): ${sanitizeForPublicPr(input.title, 60)}`,
      content: Buffer.from(markdown, "utf8").toString("base64"),
      branch: branchName
    }
  });

  const prTitle = `feedback(${input.category}): ${sanitizeForPublicPr(input.title, 72)}`;
  const prBody = buildFeedbackPrBody(input);
  const pr = await githubApiJson<{ number: number; html_url: string }>(
    fetchImpl,
    `${baseUrl}/pulls`,
    token,
    {
      method: "POST",
      body: {
        title: prTitle,
        head: branchName,
        base: "main",
        body: prBody
      }
    }
  );

  // Best-effort labeling; non-fatal if repository label permissions differ
  try {
    const categoryLabel = FEEDBACK_CATEGORY_META[input.category].githubLabel;
    await githubApiJson(
      fetchImpl,
      `${baseUrl}/issues/${pr.number}/labels`,
      token,
      {
        method: "POST",
        body: { labels: ["user-feedback", categoryLabel] }
      }
    );
  } catch {
    // Ignore non-fatal label failure
  }

  return {
    prNumber: pr.number,
    prUrl: pr.html_url,
    branchName
  };
}

export interface FeedbackWebhookPayload {
  feedbackKey: string;
  category: string;
  title: string;
  city: "sydney" | "melbourne";
  rating?: number;
  prNumber?: number;
  prUrl?: string;
  mode: "pr_opened" | "queued";
  submittedAt: string;
}

export async function notifyT3FeedbackWebhook(
  payload: FeedbackWebhookPayload,
  opts?: {
    webhookUrl?: string;
    webhookSecret?: string;
    fetchImpl?: typeof fetch;
  }
): Promise<boolean> {
  const rawUrl = (
    opts?.webhookUrl ??
    process.env.T3_FEEDBACK_WEBHOOK_URL ??
    ""
  ).trim();
  if (!rawUrl || !rawUrl.startsWith("https://") || !isSafeHttpUrl(rawUrl)) {
    return false;
  }

  const secret = (
    opts?.webhookSecret ??
    process.env.T3_FEEDBACK_WEBHOOK_SECRET ??
    ""
  ).trim();
  const fetchImpl = opts?.fetchImpl ?? globalThis.fetch;
  const serialized = JSON.stringify(payload);

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "wheresgood-food-feedback-webhook/1.0"
  };
  if (secret) {
    headers["X-WheresGood-Signature"] = signWebhookPayload(secret, serialized);
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), WEBHOOK_TIMEOUT_MS);
  try {
    const res = await fetchImpl(rawUrl, {
      method: "POST",
      redirect: "error",
      headers,
      body: serialized,
      signal: controller.signal
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
