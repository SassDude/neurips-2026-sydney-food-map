export type AuthModalMode =
  | "signUp"
  | "signIn"
  | "verify-email"
  | "forgot-password"
  | "reset-verification";

/**
 * Unwrap ConvexError / standard Error wrappers into user-friendly, mode-aware messages
 * without exposing raw server error scaffolding or account-existence oracles.
 */
export function formatAuthError(err: unknown, mode: AuthModalMode): string {
  const errObj =
    typeof err === "object" && err !== null
      ? (err as { data?: unknown; message?: unknown })
      : null;
  const raw =
    errObj && typeof errObj.data === "string"
      ? errObj.data
      : err instanceof Error
        ? err.message
        : errObj && typeof errObj.message === "string"
          ? errObj.message
          : "";

  const strippedStack = raw
    .replace(/^\[CONVEX[^\]]*\]\s*/i, "")
    .replace(/^\[Request ID:[^\]]*\]\s*/i, "")
    .replace(/^Server Error\s*/i, "")
    .replace(/^Uncaught (?:Convex)?Error:\s*/i, "")
    .split(/\s+at\s+(?:async\s+)?[A-Za-z0-9_$.[\]<>]+\s*\(/)[0]
    .replace(/\s*Called by client\.?$/i, "")
    .trim();
  const cleaned = strippedStack.replace(/^"([\s\S]*)"$/, "$1").trim();

  if (/InvalidAccountId/i.test(cleaned)) {
    if (mode === "verify-email") {
      return "That verification code is invalid or expired. Check the 8 digits or request a new code.";
    }
    if (mode === "reset-verification") {
      return "That reset code is invalid or expired. Request a new code if needed.";
    }
    if (mode === "forgot-password") {
      return "Unable to send a reset code right now. Please try again shortly.";
    }
    return "Incorrect email or password.";
  }
  if (/InvalidSecret|Invalid credentials/i.test(cleaned)) {
    return "Incorrect email or password.";
  }
  if (/TooManyFailedAttempts/i.test(cleaned)) {
    return "Too many failed attempts. Please wait a few minutes or reset your password.";
  }
  if (/already exists/i.test(cleaned)) {
    return "An account with that email already exists. Try Sign In or Forgot password.";
  }
  if (/Could not verify code|Invalid code|Expired verification code/i.test(cleaned)) {
    return mode === "verify-email"
      ? "That verification code is invalid or expired. Check the 8 digits or request a new code."
      : "That reset code is invalid or expired. Request a new code if needed.";
  }
  if (/Connection lost while action was in flight/i.test(cleaned)) {
    return "Connection was interrupted. Please try again.";
  }
  if (/Request timed out|timed out/i.test(cleaned)) {
    return "Connection timed out. Please check your connection and try again.";
  }
  if (
    /Failed to fetch|NetworkError|Load failed|network request failed|AbortError/i.test(
      cleaned
    )
  ) {
    return "Network error — please check your connection and try again.";
  }
  if (/Invalid auth flow/i.test(cleaned)) {
    return "Invalid sign-in request. Please refresh and try again.";
  }
  if (/Please wait \d+s/i.test(cleaned)) {
    return cleaned;
  }
  if (
    /valid email|Display name|Invalid password|between 10 and 128 characters|8-digit|Verification code does not match|temporarily unavailable|Unable to send verification email/i.test(
      cleaned
    )
  ) {
    return cleaned;
  }
  return "Authentication failed. Please check your details and try again.";
}
