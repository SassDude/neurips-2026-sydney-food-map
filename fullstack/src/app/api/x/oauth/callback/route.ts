import { createConvexXBotBridge } from "@/lib/x-convex-bridge";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const OAUTH_STATE_RE = /^[0-9a-f]{32,128}$/;
const OAUTH_CODE_RE = /^[!-~]{8,512}$/;

const CALLBACK_HTML_HEADERS = {
  "Content-Type": "text/html; charset=utf-8",
  "Cache-Control": "no-store",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'"
};

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function renderCallbackHtml(args: {
  ok: boolean;
  title: string;
  body: string;
  detail?: string;
}): string {
  const safeTitle = escapeHtml(args.title);
  const safeBody = escapeHtml(args.body);
  const badgeBg = args.ok ? "#E6F4EC" : "#FDECEF";
  const badgeColor = args.ok ? "#166534" : "#9F1239";
  const badgeText = args.ok ? "Connected" : "Authorization Failed";
  const detailBlock = args.detail
    ? `<p style="margin:12px 0 0;padding:10px 12px;background:#FFF9F3;border:1px solid #E8D4C9;border-radius:10px;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;line-height:1.45;color:#391B2A;">${escapeHtml(args.detail)}</p>`
    : "";

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width,initial-scale=1" />
  <title>${safeTitle} | wheresgood.food</title>
</head>
<body style="margin:0;padding:24px;background:#FFDFB9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#391B2A;">
  <div style="max-width:480px;margin:48px auto;background:#FFFFFF;border:1px solid #E8D4C9;border-radius:16px;padding:26px;">
    <div style="font-size:15px;font-weight:700;margin-bottom:12px;">
      <img src="/logo.svg" width="128" alt="wheresgood" style="vertical-align:middle;">
      <span style="margin-left:8px;padding:3px 8px;border-radius:999px;font-size:11px;font-weight:700;background:${badgeBg};color:${badgeColor};">${badgeText}</span>
    </div>
    <h1 style="margin:0 0 8px;font-size:20px;line-height:1.3;color:#391B2A;">${safeTitle}</h1>
    <p style="margin:0;font-size:13.5px;line-height:1.55;color:#755968;">${safeBody}</p>
    ${detailBlock}
    <div style="margin-top:18px;">
      <a href="https://wheresgood.food" style="display:inline-block;background:#391B2A;color:#FFFFFF;text-decoration:none;border-radius:10px;padding:10px 18px;font-size:13px;font-weight:700;">Back to wheresgood.food</a>
    </div>
  </div>
</body>
</html>`;
}

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const oauthError = searchParams.get("error")?.trim();
  const oauthErrorDesc = searchParams.get("error_description")?.trim();
  if (oauthError) {
    const cleanErr = `${oauthError}${oauthErrorDesc ? `: ${oauthErrorDesc}` : ""}`.slice(
      0,
      200
    );
    return new Response(
      renderCallbackHtml({
        ok: false,
        title: "X authorization cancelled or declined",
        body: "X returned an error during app authorization. Make sure you are signed into @wheresgoodfood and approved the requested permissions.",
        detail: cleanErr
      }),
      { status: 400, headers: CALLBACK_HTML_HEADERS }
    );
  }

  const state = searchParams.get("state")?.trim() ?? "";
  const code = searchParams.get("code")?.trim() ?? "";
  if (!OAUTH_STATE_RE.test(state) || !OAUTH_CODE_RE.test(code)) {
    return new Response(
      renderCallbackHtml({
        ok: false,
        title: "Invalid X OAuth callback parameters",
        body: "Missing or malformed OAuth state/authorization code. Generate a fresh authorization link from /api/x/oauth/start and try again."
      }),
      { status: 400, headers: CALLBACK_HTML_HEADERS }
    );
  }

  const bridge = createConvexXBotBridge();
  if (!bridge) {
    return new Response(
      renderCallbackHtml({
        ok: false,
        title: "Backend bridge unavailable",
        body: "Convex X bot bridge environment variables are not configured on this deployment."
      }),
      { status: 503, headers: CALLBACK_HTML_HEADERS }
    );
  }

  try {
    const result = await bridge.completeOAuth({ state, code });
    if (!result.ok) {
      return new Response(
        renderCallbackHtml({
          ok: false,
          title: "Could not complete X OAuth connection",
          body: "Please return to your terminal/assistant to generate a fresh authorization link and try again.",
          detail: result.error
        }),
        { status: 400, headers: CALLBACK_HTML_HEADERS }
      );
    }

    const expiryIso = new Date(result.expiresAt).toISOString();
    return new Response(
      renderCallbackHtml({
        ok: true,
        title: `${result.botHandle} is now connected`,
        body: "OAuth 2.0 tokens and offline refresh credentials are stored securely in Convex. You can close this window now.",
        detail: `Account: ${result.botHandle} (ID ${result.botUserId}) | Scopes: ${result.scope} | Token refresh enabled (expires ${expiryIso})`
      }),
      { status: 200, headers: CALLBACK_HTML_HEADERS }
    );
  } catch (err) {
    return new Response(
      renderCallbackHtml({
        ok: false,
        title: "Unexpected OAuth callback error",
        body: "An error occurred while saving your X OAuth 2.0 session.",
        detail: err instanceof Error ? err.message.slice(0, 180) : "Unknown error"
      }),
      { status: 500, headers: CALLBACK_HTML_HEADERS }
    );
  }
}
