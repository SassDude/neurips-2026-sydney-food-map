// @vitest-environment node
import { afterEach, expect, it, vi } from "vitest";
import { POST } from "../../app/api/feedback/route";

const fakes = vi.hoisted(() => ({
  publish: vi.fn(), notify: vi.fn(), save: vi.fn()
}));
vi.mock("convex/browser", () => ({ ConvexHttpClient: class { mutation = fakes.save; } }));
vi.mock("@/lib/feedback-server", () => ({
  isAllowedAppOrigin: () => true,
  createFeedbackGitHubPr: fakes.publish,
  notifyT3FeedbackWebhook: fakes.notify
}));
vi.mock("@/lib/rate-limit", () => ({
  getClientIp: () => "127.0.0.1",
  checkRateLimitDistributed: async () => ({ allowed: true })
}));

afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it.each(["", "https://demo-123.convex.cloud"])("stops publication if private storage is absent or fails (%s)", async url => {
  vi.stubEnv("GITHUB_FEEDBACK_TOKEN", "fixture");
  vi.stubEnv("NEXT_PUBLIC_CONVEX_URL", url);
  fakes.save.mockRejectedValue(new Error("unavailable"));
  const response = await POST(new Request("http://localhost/api/feedback", {
    method: "POST",
    body: JSON.stringify({ category: "ux", title: "Test report", details: "Synthetic report only", privateContact: "guest@example.invalid" })
  }));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ ok: false, error: expect.stringContaining("No public report") });
  expect(fakes.save).toHaveBeenCalledTimes(url ? 1 : 0);
  expect(fakes.publish).not.toHaveBeenCalled();
  expect(fakes.notify).not.toHaveBeenCalled();
});
