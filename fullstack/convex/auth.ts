import { convexAuth, retrieveAccount } from "@convex-dev/auth/server";
import Google from "@auth/core/providers/google";
import { Email } from "@convex-dev/auth/providers/Email";
import { Password } from "@convex-dev/auth/providers/Password";
import { ConvexError } from "convex/values";
import { internal } from "./_generated/api";
import type { ActionCtx } from "./_generated/server";
import {
  cleanBoundedText,
  createOrUpdateIsolatedUser,
  escapeHtmlBasic,
  generateNumericOtp,
  isValidResendApiKey,
  mapGoogleOAuthProfile,
  normalizeOtpCode,
  resolveResendFromAddress,
  validateEmail,
  verifyCredentialsSafely,
  wrapUniformResetAuthorize
} from "./validation";

function validatePasswordStrength(password: unknown): void {
  if (
    typeof password !== "string" ||
    password.trim().length === 0 ||
    password.length < 10 ||
    password.length > 128
  ) {
    throw new ConvexError("Password must be between 10 and 128 characters.");
  }
}

const OTP_MAX_AGE_SECONDS = 15 * 60;
const RESEND_TIMEOUT_MS = 10_000;
const UNKNOWN_EMAIL_PADDING_MS = 250;

// Track action contexts that already passed pre-lookup rate limiting so
// registered accounts are never charged twice while unknown emails hit the same limits.
const preCheckedResetCtx = new WeakSet<object>();
const preCheckedVerifyCtx = new WeakSet<object>();

function buildAuthOtpEmailHtml(args: {
  heading: string;
  intro: string;
  token: string;
}): string {
  const safeHeading = escapeHtmlBasic(args.heading);
  const safeIntro = escapeHtmlBasic(args.intro);
  const safeToken = escapeHtmlBasic(args.token);
  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#EFF3F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#141B17;">
  <div style="max-width:460px;margin:0 auto;background:#FFFFFF;border:1px solid #D1DDD5;border-radius:16px;padding:28px;">
    <div style="font-size:15px;font-weight:700;letter-spacing:-0.01em;margin-bottom:14px;">
      wheresgood<span style="color:#C8286B;">.food</span>
    </div>
    <h1 style="margin:0 0 10px;font-size:20px;line-height:1.25;color:#141B17;">${safeHeading}</h1>
    <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#4E5E55;">${safeIntro}</p>
    <div style="background:#F6F9F7;border:1px solid #D1DDD5;border-radius:12px;padding:14px 18px;text-align:center;font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:28px;font-weight:700;letter-spacing:0.18em;color:#141B17;">
      ${safeToken}
    </div>
    <p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:#4E5E55;">
      This code expires in 15 minutes. If you did not request this, you can safely ignore this email.
    </p>
  </div>
</body>
</html>`;
}

function createResendOtpProvider(kind: "verify" | "reset") {
  const isReset = kind === "reset";
  const preCheckedSet = isReset ? preCheckedResetCtx : preCheckedVerifyCtx;
  return Email({
    id: isReset ? "resend-otp-reset" : "resend-otp-verify",
    maxAge: OTP_MAX_AGE_SECONDS,
    async generateVerificationToken() {
      return generateNumericOtp(8);
    },
    async authorize(params, account) {
      const normalizedEmail = validateEmail(params.email);
      params.code = normalizeOtpCode(params.code);
      if (account.providerAccountId !== normalizedEmail) {
        throw new ConvexError(
          "Verification code does not match this email address."
        );
      }
    },
    async sendVerificationRequest(params, ...extra: unknown[]) {
      const to = validateEmail(params.identifier);
      const ctx = extra[0] as ActionCtx | undefined;
      if (
        !ctx ||
        typeof ctx !== "object" ||
        typeof ctx.runMutation !== "function"
      ) {
        throw new ConvexError(
          "Email delivery is temporarily unavailable. Please try again shortly."
        );
      }
      if (!isValidResendApiKey(process.env.RESEND_API_KEY)) {
        throw new ConvexError(
          "Email delivery is temporarily unavailable. Please try again shortly."
        );
      }
      const apiKey = process.env.RESEND_API_KEY!.trim();

      if (!preCheckedSet.has(ctx)) {
        const rl = await ctx.runMutation(
          internal.authHelpers.consumeAuthEmailRateLimit,
          { email: to, purpose: kind, scope: "both" }
        );
        if (!rl.allowed) {
          throw new ConvexError(
            `Please wait ${rl.retryAfterSec}s before requesting another code.`
          );
        }
      }

      const from = resolveResendFromAddress(process.env.RESEND_EMAIL_DOMAIN);
      const heading = isReset
        ? "Reset your wheresgood.food password"
        : "Verify your wheresgood.food email";
      const intro = isReset
        ? "Enter this 8-digit code in the password reset form to choose a new password:"
        : "Enter this 8-digit code in wheresgood.food to confirm your email and finish signing in:";
      const subject = isReset
        ? `${params.token} is your wheresgood.food password reset code`
        : `${params.token} is your wheresgood.food verification code`;
      const text = `${heading}\n\n${intro}\n\n${params.token}\n\nThis code expires in 15 minutes. If you did not request this, you can safely ignore this email.`;
      const html = buildAuthOtpEmailHtml({
        heading,
        intro,
        token: params.token
      });

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
      try {
        const res = await fetch("https://api.resend.com/emails", {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            from,
            to: [to],
            subject,
            text,
            html
          }),
          signal: controller.signal
        });
        if (!res.ok) {
          console.error("[auth-email] Resend HTTP status:", res.status);
          throw new ConvexError(
            "Unable to send verification email right now. Please try again shortly."
          );
        }
      } catch (err) {
        if (
          err instanceof Error &&
          err.message.includes("Unable to send verification email")
        ) {
          throw err;
        }
        console.error("[auth-email] Resend request failed");
        throw new ConvexError(
          "Unable to send verification email right now. Please try again shortly."
        );
      } finally {
        clearTimeout(timer);
      }
    }
  });
}

const basePassword = Password({
  profile(params) {
    const email = validateEmail(params.email);
    params.email = email;
    if (typeof params.code === "string") {
      params.code = params.code.replace(/\s+/g, "");
    }
    const rawName =
      typeof params.name === "string" && params.name.trim()
        ? params.name
        : "Member";
    let name: string;
    try {
      name = cleanBoundedText(rawName, 80, "Display name", 1);
    } catch (err) {
      if (err instanceof ConvexError) throw err;
      throw new ConvexError(
        err instanceof Error
          ? err.message
          : "Display name must be at least 1 character(s)."
      );
    }
    return { email, name };
  },
  validatePasswordRequirements(password: string) {
    validatePasswordStrength(password);
  },
  verify: createResendOtpProvider("verify"),
  reset: createResendOtpProvider("reset")
});

const passwordProvider = wrapUniformResetAuthorize(basePassword, {
  consumeRateLimit: async (email, purpose, ctx) =>
    await ctx.runMutation(internal.authHelpers.consumeAuthEmailRateLimit, {
      email,
      purpose,
      scope: "recipient"
    }),
  consumeGlobalRateLimit: async (email, purpose, ctx) =>
    await ctx.runMutation(internal.authHelpers.consumeAuthEmailRateLimit, {
      email,
      purpose,
      scope: "global"
    }),
  consumeBothRateLimit: async (email, purpose, ctx) =>
    await ctx.runMutation(internal.authHelpers.consumeAuthEmailRateLimit, {
      email,
      purpose,
      scope: "both"
    }),
  inspectAccount: async (email, ctx) =>
    await ctx.runQuery(internal.authHelpers.inspectPasswordAccount, { email }),
  verifyPasswordCredentials: async (email, secret, ctx) =>
    await verifyCredentialsSafely(() =>
      retrieveAccount(ctx as never, {
        provider: "password",
        account: { id: email, secret }
      })
    ),
  isResendConfigured: () => isValidResendApiKey(process.env.RESEND_API_KEY),
  validatePassword: validatePasswordStrength,
  preCheckedResetCtx,
  preCheckedVerifyCtx,
  unknownEmailPaddingMs: UNKNOWN_EMAIL_PADDING_MS
});

// Password authentication with mandatory Resend OTP email verification
// and self-service OTP password reset (auth@wheresgood.food), plus optional
// 1-tap Google Sign-In when AUTH_GOOGLE_ID and AUTH_GOOGLE_SECRET are set.
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    passwordProvider,
    Google({
      allowDangerousEmailAccountLinking: false,
      profile(profile) {
        return mapGoogleOAuthProfile(profile);
      }
    })
  ],
  callbacks: {
    async createOrUpdateUser(ctx, args) {
      return await createOrUpdateIsolatedUser(ctx, args);
    }
  }
});
