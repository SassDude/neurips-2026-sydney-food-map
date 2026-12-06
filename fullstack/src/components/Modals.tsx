"use client";

import React, { useEffect, useRef, useState } from "react";
import { BrandLogo } from "./BrandLogo";
import type { PasswordAuthArgs } from "./ConvexBridge";
import { isConvexConfigured } from "./ConvexClientProvider";
import type { UserProfile, VenueInstagramReel, VenueTikTokVideo } from "@/lib/types";

type AuthModalMode =
  | "signUp"
  | "signIn"
  | "verify-email"
  | "forgot-password"
  | "reset-verification";

function formatAuthError(err: unknown, mode: AuthModalMode): string {
  const raw = err instanceof Error ? err.message : "";
  const cleaned = raw
    .replace(/^\[CONVEX[^\]]*\]\s*/i, "")
    .replace(/^Uncaught Error:\s*/i, "")
    .split(/\s+at\s+(?:async\s+)?[A-Za-z0-9_$.[\]<>]+\s*\(/)[0]
    .trim();

  if (/InvalidSecret|InvalidAccountId|Invalid credentials/i.test(cleaned)) {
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

export function AuthModal({
  open,
  onClose,
  user,
  googleAuthEnabled,
  onGoogleSignIn,
  onPasswordAuth,
  onLocalSignIn,
  onSignOut
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  googleAuthEnabled?: boolean;
  onGoogleSignIn?: () => Promise<void>;
  onPasswordAuth?: (args: PasswordAuthArgs) => Promise<{ signingIn: boolean }>;
  onLocalSignIn: (profile: UserProfile) => void;
  onSignOut: () => void;
}) {
  const [mode, setMode] = useState<AuthModalMode>("signUp");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [code, setCode] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const openEpochRef = useRef(0);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (!open || resendCooldown <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, resendCooldown]);

  useEffect(() => {
    openEpochRef.current += 1;
    if (open) return;
    setEmail("");
    setPassword("");
    setDisplayName("");
    setNewPassword("");
    setCode("");
    setStatusMsg(null);
    setInfoMsg(null);
    setResendCooldown(0);
    setMode("signUp");
    setLoading(false);
  }, [open]);

  if (!open) return null;

  const cloudReady = isConvexConfigured() && Boolean(onPasswordAuth);

  const switchMode = (nextMode: AuthModalMode, nextInfo: string | null = null) => {
    setMode(nextMode);
    setStatusMsg(null);
    setInfoMsg(nextInfo);
    setCode("");
    setNewPassword("");
  };

  const handleResend = async (targetFlow: "email-verification" | "reset") => {
    if (!cloudReady || !onPasswordAuth || resendCooldown > 0 || loading) return;
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) return;
    const reqEpoch = openEpochRef.current;
    setLoading(true);
    setStatusMsg(null);
    try {
      await onPasswordAuth({ flow: targetFlow, email: trimmedEmail });
      if (openEpochRef.current !== reqEpoch) return;
      setLoading(false);
      setResendCooldown(30);
      setInfoMsg(
        targetFlow === "email-verification"
          ? `Sent a fresh 8-digit verification code to ${trimmedEmail}.`
          : `If an account exists for ${trimmedEmail}, we sent a fresh 8-digit reset code.`
      );
    } catch (err) {
      if (openEpochRef.current !== reqEpoch) return;
      setLoading(false);
      setStatusMsg(formatAuthError(err, mode));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) return;
    const reqEpoch = openEpochRef.current;
    setLoading(true);
    setStatusMsg(null);
    setInfoMsg(null);

    if (cloudReady && onPasswordAuth) {
      try {
        if (mode === "signUp") {
          const res = await onPasswordAuth({
            flow: "signUp",
            email: trimmedEmail,
            password,
            displayName: displayName.trim() || undefined
          });
          if (openEpochRef.current !== reqEpoch) return;
          setLoading(false);
          if (res.signingIn) {
            onClose();
          } else {
            setResendCooldown(30);
            switchMode(
              "verify-email",
              `We sent an 8-digit verification code to ${trimmedEmail}. Enter it below (expires in 15 minutes).`
            );
          }
          return;
        }

        if (mode === "signIn") {
          const res = await onPasswordAuth({
            flow: "signIn",
            email: trimmedEmail,
            password
          });
          if (openEpochRef.current !== reqEpoch) return;
          setLoading(false);
          if (res.signingIn) {
            onClose();
          } else {
            setResendCooldown(30);
            switchMode(
              "verify-email",
              `Please verify your email before signing in. We sent an 8-digit code to ${trimmedEmail} (expires in 15 minutes).`
            );
          }
          return;
        }

        if (mode === "verify-email") {
          const cleanedCode = code.replace(/\s+/g, "");
          if (!/^\d{8}$/.test(cleanedCode)) {
            setLoading(false);
            setStatusMsg("Please enter the 8-digit code from your email.");
            return;
          }
          await onPasswordAuth({
            flow: "email-verification",
            email: trimmedEmail,
            code: cleanedCode
          });
          if (openEpochRef.current !== reqEpoch) return;
          setLoading(false);
          onClose();
          return;
        }

        if (mode === "forgot-password") {
          await onPasswordAuth({
            flow: "reset",
            email: trimmedEmail
          });
          if (openEpochRef.current !== reqEpoch) return;
          setLoading(false);
          setResendCooldown(30);
          switchMode(
            "reset-verification",
            `If an account exists for ${trimmedEmail}, we sent an 8-digit reset code. Enter it below with your new password.`
          );
          return;
        }

        const cleanedCode = code.replace(/\s+/g, "");
        if (!/^\d{8}$/.test(cleanedCode)) {
          setLoading(false);
          setStatusMsg("Please enter the 8-digit reset code from your email.");
          return;
        }
        await onPasswordAuth({
          flow: "reset-verification",
          email: trimmedEmail,
          code: cleanedCode,
          newPassword
        });
        if (openEpochRef.current !== reqEpoch) return;
        setEmail("");
        setPassword("");
        setNewPassword("");
        setCode("");
        setDisplayName("");
        setStatusMsg(null);
        setLoading(false);
        onClose();
      } catch (err) {
        if (openEpochRef.current !== reqEpoch) return;
        setLoading(false);
        setStatusMsg(formatAuthError(err, mode));
      }
      return;
    }

    const fallbackName = displayName.trim() || trimmedEmail.split("@")[0];
    onLocalSignIn({
      id: `local-${trimmedEmail}`,
      email: trimmedEmail,
      displayName: fallbackName,
      handle: `@${fallbackName.toLowerCase().replace(/[^a-z0-9]/g, "")}`
    });
    setEmail("");
    setPassword("");
    setDisplayName("");
    setStatusMsg(null);
    setLoading(false);
    onClose();
  };

  const headingText = user
    ? "Your Convex Synced Account"
    : mode === "verify-email"
      ? "Verify Your Email"
      : mode === "forgot-password"
        ? "Reset Your Password"
        : mode === "reset-verification"
          ? "Enter 8-Digit Reset Code"
          : "Sign In & Sync Live via Convex";

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Account sign in"
    >
      <div
        className="anim-arc-in w-full max-w-md rounded-2xl border border-line bg-surface p-6 shadow-float space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <BrandLogo size="sm" />
            <h2 className="font-display text-lg font-bold text-ink mt-1">
              {headingText}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-full border border-line text-ink hover:bg-subtle"
          >
            ×
          </button>
        </div>

        <div
          className={`rounded-xl px-3 py-2 text-[11px] font-semibold border ${
            cloudReady
              ? "bg-accent-soft text-accent-ink border-accent/25"
              : "bg-subtle text-ink border-line"
          }`}
        >
          {cloudReady
            ? "Convex Real-Time Sync is active. Saved Places, Meetups, RSVPs, Snapshots, and Table Drops sync across phone & laptop."
            : "Local Mode: Configure Convex environment variables (`npx convex dev`) for cross-device sync."}
        </div>

        {user ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-subtle p-3.5 text-xs">
              <div className="font-bold text-ink">{user.displayName}</div>
              <div className="text-muted">
                {user.handle} · {user.email}
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                onSignOut();
                onClose();
              }}
              className="btn-press w-full rounded-xl border border-line py-2.5 text-xs font-semibold text-ink hover:bg-subtle"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {cloudReady &&
              googleAuthEnabled &&
              onGoogleSignIn &&
              (mode === "signUp" || mode === "signIn") && (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      const reqEpoch = openEpochRef.current;
                      setLoading(true);
                      setStatusMsg(null);
                      try {
                        await onGoogleSignIn();
                      } catch {
                        if (openEpochRef.current !== reqEpoch) return;
                        setLoading(false);
                        setStatusMsg(
                          "Unable to sign in with Google right now. Please try again."
                        );
                      }
                    }}
                    className="btn-press w-full flex items-center justify-center gap-2 rounded-xl border border-line bg-surface py-2.5 text-xs font-semibold text-ink hover:border-ink transition"
                  >
                    <span>Continue with Google</span>
                  </button>
                  <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-muted">
                    <span className="h-px flex-1 bg-line" />
                    <span>or email</span>
                    <span className="h-px flex-1 bg-line" />
                  </div>
                </>
              )}
            <form onSubmit={handleSubmit} className="space-y-3">
              {cloudReady && (mode === "signUp" || mode === "signIn") && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-subtle p-1 border border-line text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => switchMode("signUp")}
                  className={`rounded-lg py-1.5 transition ${
                    mode === "signUp"
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => switchMode("signIn")}
                  className={`rounded-lg py-1.5 transition ${
                    mode === "signIn"
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Sign In
                </button>
              </div>
            )}

            {infoMsg && (
              <div className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2 text-xs font-medium text-matcha-ink">
                {infoMsg}
              </div>
            )}

            {(mode === "signUp" || !cloudReady) && (
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Display Name</span>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Pat / NeurIPS Researcher"
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
                />
              </label>
            )}
            {(mode === "signUp" ||
              mode === "signIn" ||
              mode === "forgot-password" ||
              !cloudReady) && (
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Email Address</span>
                <input
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@university.edu"
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
                />
              </label>
            )}

            {cloudReady && (mode === "signUp" || mode === "signIn") && (
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Password</span>
                <input
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete={mode === "signIn" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 10 characters"
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
                />
              </label>
            )}

            {cloudReady &&
              (mode === "verify-email" || mode === "reset-verification") && (
                <>
                  <div className="rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-muted">
                    Email:{" "}
                    <span className="font-semibold text-ink">
                      {email.trim().toLowerCase()}
                    </span>
                  </div>
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-ink">
                      8-Digit Code
                    </span>
                    <input
                      type="text"
                      required
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={12}
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      placeholder="12345678"
                      className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-sm font-mono tracking-widest text-ink"
                    />
                  </label>
                </>
              )}

            {cloudReady && mode === "reset-verification" && (
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">New Password</span>
                <input
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 10 characters"
                  className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
                />
              </label>
            )}

            <button
              type="submit"
              disabled={loading}
              className="btn-press w-full rounded-xl bg-ink py-2.5 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
            >
              {loading
                ? "Connecting..."
                : !cloudReady
                  ? "Continue with Local Profile"
                  : mode === "signUp"
                    ? "Create Convex Account"
                    : mode === "signIn"
                      ? "Sign In with Convex"
                      : mode === "verify-email"
                        ? "Verify & Sign In"
                        : mode === "forgot-password"
                          ? "Send 8-Digit Reset Code"
                          : "Reset Password & Sign In"}
            </button>

            {cloudReady && mode === "signIn" && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => switchMode("forgot-password")}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  Forgot password?
                </button>
              </div>
            )}

            {cloudReady &&
              (mode === "verify-email" || mode === "reset-verification") && (
                <div className="flex items-center justify-between text-xs">
                  <button
                    type="button"
                    disabled={loading || resendCooldown > 0}
                    onClick={() =>
                      handleResend(
                        mode === "verify-email"
                          ? "email-verification"
                          : "reset"
                      )
                    }
                    className="font-semibold text-accent hover:underline disabled:text-muted disabled:no-underline"
                  >
                    {resendCooldown > 0
                      ? `Resend code (${resendCooldown}s)`
                      : "Resend code"}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      switchMode(mode === "verify-email" ? "signUp" : "signIn")
                    }
                    className="font-semibold text-muted hover:text-ink"
                  >
                    {mode === "verify-email"
                      ? "Use a different email"
                      : "Back to Sign In"}
                  </button>
                </div>
              )}

            {cloudReady && mode === "forgot-password" && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => switchMode("signIn")}
                  className="text-xs font-semibold text-muted hover:text-ink"
                >
                  Back to Sign In
                </button>
              </div>
            )}

            {statusMsg && (
              <p className="text-xs font-semibold text-accent-ink">{statusMsg}</p>
            )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
}

export function SocialImportModal({
  open,
  onClose,
  onMatchedVenueSave
}: {
  open: boolean;
  onClose: () => void;
  onMatchedVenueSave: (
    venueId: string,
    embed?: { tiktok?: VenueTikTokVideo; reel?: VenueInstagramReel }
  ) => void;
}) {
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [resultMsg, setResultMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  useEffect(() => {
    if (open) return;
    setUrl("");
    setNote("");
    setResultMsg(null);
    setLoading(false);
  }, [open]);

  if (!open) return null;

  const handleParse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim()) return;
    setLoading(true);
    setResultMsg(null);
    try {
      const resp = await fetch("/api/parse-social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: url.trim(), note: note.trim() || undefined })
      });
      const data = await resp.json();
      if (!resp.ok) {
        setResultMsg(data.error || "Unable to parse link.");
      } else if (data.matchedVenueId) {
        const embed: { tiktok?: VenueTikTokVideo; reel?: VenueInstagramReel } = {};
        if (data.videoId && data.embedUrl) {
          embed.tiktok = {
            videoId: data.videoId,
            url: data.sourceUrl,
            embedUrl: data.embedUrl,
            author: data.authorName || "TikTok Creator",
            caption: data.caption || data.matchedVenueName,
            thumbnailUrl: data.thumbnailUrl
          };
        } else if (data.reelShortcode && data.embedUrl) {
          embed.reel = {
            shortcode: data.reelShortcode,
            url: data.sourceUrl,
            embedUrl: data.embedUrl,
            author: "Instagram Reel",
            caption: data.caption || data.matchedVenueName
          };
        }
        onMatchedVenueSave(data.matchedVenueId, embed);
        setResultMsg(
          `Matched & saved "${data.matchedVenueName}" to your Saved Places${
            embed.tiktok || embed.reel ? " and embedded the video on its card" : ""
          }.`
        );
        setUrl("");
        setNote("");
      } else if (data.geocodedCandidate) {
        setResultMsg(
          `Geocoded "${data.geocodedCandidate.name}" (${data.geocodedCandidate.address}) inside Sydney.`
        );
      } else {
        setResultMsg(
          "Link parsed! Add the Sydney restaurant name in the hint box so we can pin it automatically."
        );
      }
    } catch {
      setResultMsg("Could not reach /api/parse-social.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[3px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Sync TikTok or Instagram Save"
    >
      <div
        className="anim-arc-in w-full max-w-lg rounded-2xl border border-line bg-surface p-6 shadow-float space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
              Rodeo / Corner Style Import
            </span>
            <h2 className="font-display text-lg font-bold text-ink mt-0.5">
              Drop a TikTok or Instagram Reel to Pin &amp; Save
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-full border border-line text-ink hover:bg-subtle"
          >
            ×
          </button>
        </div>

        <p className="text-xs text-muted leading-relaxed">
          Paste any TikTok video or Instagram Reel URL here. Our server resolves metadata, matches or geocodes the Sydney venue, saves it, and embeds the video directly on the card.
        </p>

        <form onSubmit={handleParse} className="space-y-3">
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">TikTok / Instagram / X URL</span>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.tiktok.com/@creator/video/... or https://www.instagram.com/reel/..."
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">
              Venue Name Hint (optional if in caption)
            </span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Single O, Bistecca, Ho Jiak Haymarket"
              className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="btn-press w-full rounded-xl bg-accent py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
          >
            {loading ? "Parsing & Matching..." : "Parse, Pin & Embed Video"}
          </button>
        </form>

        {resultMsg && (
          <div className="rounded-xl bg-accent-soft border border-accent/25 p-3 text-xs font-semibold text-accent-ink">
            {resultMsg}
          </div>
        )}

        <div className="rounded-xl border border-line bg-subtle p-3.5 space-y-1 text-[11px]">
          <div className="font-bold text-ink">
            iPhone 1-Tap Share-Sheet Shortcut
          </div>
          <p className="text-muted leading-relaxed">
            In Apple Shortcuts: create a shortcut enabled for &ldquo;Show in Share Sheet (URLs)&rdquo; with 1 action: <strong>Get Contents of URL</strong> (Method: <code>POST</code>, JSON body <code>&#123;&quot;url&quot;: Shortcut Input&#125;</code>) pointed at <code>/api/parse-social</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
