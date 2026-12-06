"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { BrandLogo } from "./BrandLogo";
import type { PasswordAuthArgs } from "./ConvexBridge";
import { isConvexConfigured } from "./ConvexClientProvider";
import { formatAuthError, type AuthModalMode } from "@/lib/auth-errors";
import type { ShareIntentPayload } from "@/lib/share-intent";
import type { UserProfile, Venue } from "@/lib/types";
import type { SubmitSpotPrefill } from "./SubmitSpotModal";
import {
  buildMediaEmbedFromParsed,
  buildSubmitPrefillFromParsed,
  formatPlatformBadge,
  PhoneDirectShareCard,
  ShareVenuePicker,
  type ParsedSocialApiResponse,
  type ShareMediaEmbed
} from "./ShareImportBlocks";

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
    openEpochRef.current += 1;
    setLoading(false);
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
                        if (openEpochRef.current !== reqEpoch) return;
                        setLoading(false);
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
                  disabled={loading}
                  onClick={() => switchMode("signUp")}
                  className={`rounded-lg py-1.5 transition disabled:opacity-50 ${
                    mode === "signUp"
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => switchMode("signIn")}
                  className={`rounded-lg py-1.5 transition disabled:opacity-50 ${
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
                  disabled={loading}
                  onClick={() => switchMode("forgot-password")}
                  className="text-xs font-semibold text-accent hover:underline disabled:opacity-50"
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
                    disabled={loading}
                    onClick={() =>
                      switchMode(mode === "verify-email" ? "signUp" : "signIn")
                    }
                    className="font-semibold text-muted hover:text-ink disabled:opacity-50"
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
                  disabled={loading}
                  onClick={() => switchMode("signIn")}
                  className="text-xs font-semibold text-muted hover:text-ink disabled:opacity-50"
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
  initialPayload,
  venues = [],
  saveReady = true,
  onMatchedVenueSave,
  onOpenVenue,
  onSubmitMissingSpot
}: {
  open: boolean;
  onClose: () => void;
  initialPayload?: ShareIntentPayload | null;
  venues?: Venue[];
  saveReady?: boolean;
  onMatchedVenueSave: (
    venueId: string,
    embed?: ShareMediaEmbed,
    meta?: { sourceLink?: string; note?: string }
  ) => void | Promise<void>;
  onOpenVenue?: (venueId: string) => void;
  onSubmitMissingSpot?: (prefill: SubmitSpotPrefill) => void;
}) {
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [parsedData, setParsedData] = useState<ParsedSocialApiResponse | null>(
    null
  );
  const [savedVenue, setSavedVenue] = useState<{
    id: string;
    name: string;
    embed: ShareMediaEmbed;
  } | null>(null);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [matchedPreview, setMatchedPreview] = useState<{
    venueId: string;
    venueName: string;
    embed: ShareMediaEmbed;
    meta: { sourceLink?: string; note?: string };
  } | null>(null);
  const [pendingAutoSave, setPendingAutoSave] = useState<{
    venueId: string;
    venueName: string;
    embed: ShareMediaEmbed;
    meta: { sourceLink?: string; note?: string };
  } | null>(null);
  const lastAutoParsedRef = useRef<ShareIntentPayload | null>(null);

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
    setErrorMsg(null);
    setParsedData(null);
    setSavedVenue(null);
    setMatchedPreview(null);
    setPickerOpen(false);
    setPendingAutoSave(null);
    setLoading(false);
    lastAutoParsedRef.current = null;
  }, [open]);

  const commitSave = useCallback(
    async (
      venueId: string,
      venueName: string,
      embed: ShareMediaEmbed,
      meta?: { sourceLink?: string; note?: string }
    ) => {
      try {
        await onMatchedVenueSave(venueId, embed, meta);
        setSavedVenue({ id: venueId, name: venueName, embed });
        setMatchedPreview(null);
        setPickerOpen(false);
        setUrl("");
        setNote("");
      } catch (err) {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Could not save this spot right now."
        );
      }
    },
    [onMatchedVenueSave]
  );

  useEffect(() => {
    if (!open || !saveReady || !pendingAutoSave) return;
    const item = pendingAutoSave;
    setPendingAutoSave(null);
    void commitSave(item.venueId, item.venueName, item.embed, item.meta);
  }, [open, saveReady, pendingAutoSave, commitSave]);

  const runParse = useCallback(
    async (
      targetUrl: string,
      targetNote: string,
      targetTitle?: string,
      autoCommit = false
    ) => {
      const cleanUrl = targetUrl.trim();
      const cleanNote = targetNote.trim();
      const cleanTitle = targetTitle?.trim() || "";
      if (!cleanUrl && !cleanNote && !cleanTitle) return;

      setLoading(true);
      setErrorMsg(null);
      setSavedVenue(null);
      setMatchedPreview(null);
      setPendingAutoSave(null);
      try {
        const resp = await fetch("/api/parse-social", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            url: cleanUrl || undefined,
            note: cleanNote || undefined,
            title: cleanTitle || undefined
          })
        });
        const data = (await resp.json()) as ParsedSocialApiResponse;
        if (!resp.ok) {
          setErrorMsg(data.error || "Unable to parse link.");
          setParsedData(null);
          return;
        }
        setParsedData(data);
        if (data.matchedVenueId) {
          const embed = buildMediaEmbedFromParsed(data, data.matchedVenueName);
          const meta = {
            sourceLink: data.sourceUrl || cleanUrl || undefined,
            note: (data.caption || cleanNote || undefined)?.slice(0, 280)
          };
          const vName = data.matchedVenueName || "Sydney Spot";
          if (autoCommit) {
            if (saveReady) {
              await commitSave(data.matchedVenueId, vName, embed, meta);
            } else {
              setPendingAutoSave({
                venueId: data.matchedVenueId,
                venueName: vName,
                embed,
                meta
              });
            }
          } else {
            setPickerOpen(false);
            setMatchedPreview({
              venueId: data.matchedVenueId,
              venueName: vName,
              embed,
              meta
            });
          }
        } else {
          setPickerOpen(true);
        }
      } catch {
        setErrorMsg("Could not reach /api/parse-social.");
      } finally {
        setLoading(false);
      }
    },
    [saveReady, commitSave]
  );

  useEffect(() => {
    if (!open || !initialPayload || !initialPayload.hasPayload) return;
    if (lastAutoParsedRef.current === initialPayload) return;
    lastAutoParsedRef.current = initialPayload;
    setUrl(initialPayload.rawUrl);
    setNote(initialPayload.hintText);
    void runParse(
      initialPayload.rawUrl,
      initialPayload.hintText,
      initialPayload.rawTitle,
      false
    );
  }, [open, initialPayload, runParse]);

  if (!open) return null;

  const handleParse = async (e: React.FormEvent) => {
    e.preventDefault();
    await runParse(url, note, undefined, true);
  };

  const handlePasteClipboard = async () => {
    try {
      const clip = (await navigator.clipboard?.readText())?.trim();
      if (clip) {
        if (/^https?:\/\//i.test(clip)) {
          setUrl(clip);
        } else {
          const urlInClip = clip.match(/https?:\/\/[^\s<>"']+/i)?.[0];
          if (urlInClip) {
            setUrl(urlInClip);
            const remainder = clip.replace(urlInClip, "").trim();
            if (remainder && !note.trim()) setNote(remainder);
          } else {
            setNote(clip);
          }
        }
      }
    } catch {
      // Clipboard permission may be denied; user can paste manually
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
        className="anim-arc-in w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-float space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
              Rodeo / Corner Style Import
            </span>
            <h2 className="font-display text-lg font-bold text-ink mt-0.5">
              Drop a Reel, TikTok, X, YouTube or Maps Pin
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 rounded-full border border-line text-ink hover:bg-subtle shrink-0"
          >
            ×
          </button>
        </div>

        <p className="text-xs text-muted leading-relaxed">
          Paste any TikTok, Instagram Reel, YouTube Short, X post, or Google/Apple Maps link. We auto-match the Sydney venue, save it to your profile, and embed the video directly on its card.
        </p>

        <form onSubmit={handleParse} className="space-y-3">
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">
              Social or Maps URL (optional if entering place name)
            </span>
            <div className="flex gap-1.5">
              <input
                type="url"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://www.tiktok.com/... or https://maps.app.goo.gl/..."
                className="flex-1 min-w-0 rounded-xl border border-line bg-subtle px-3 py-2 text-xs text-ink"
              />
              <button
                type="button"
                onClick={() => void handlePasteClipboard()}
                className="btn-press rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink shrink-0"
              >
                Paste
              </button>
            </div>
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
            disabled={loading || (!url.trim() && !note.trim())}
            className="btn-press w-full rounded-xl bg-accent py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
          >
            {loading ? "Resolving & Matching..." : "Parse, Pin & Save Spot"}
          </button>
        </form>

        {errorMsg && (
          <div className="rounded-xl bg-accent-soft border border-accent/25 p-3 text-xs font-semibold text-accent-ink">
            {errorMsg}
          </div>
        )}

        {savedVenue && (
          <div className="rounded-xl bg-matcha-soft border border-matcha-border p-3.5 space-y-2 text-xs">
            <div className="font-bold text-matcha-ink">
              Saved &ldquo;{savedVenue.name}&rdquo; to your Saved Places
              {savedVenue.embed.tiktok ||
              savedVenue.embed.reel ||
              savedVenue.embed.youtube
                ? " and embedded the video on its card."
                : "."}
            </div>
            <div className="flex flex-wrap gap-2">
              {onOpenVenue && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenVenue(savedVenue.id);
                    onClose();
                  }}
                  className="btn-press rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white"
                >
                  Inspect Spot →
                </button>
              )}
              {venues.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPickerOpen((p) => !p)}
                  className="btn-press rounded-lg border border-line bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink"
                >
                  {pickerOpen ? "Hide picker" : "Wrong spot? Change venue"}
                </button>
              )}
            </div>
          </div>
        )}

        {matchedPreview && !savedVenue && !loading && !pickerOpen && (
          <div className="rounded-xl border border-matcha-border bg-matcha-soft p-3.5 space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-matcha-ink">
                Matched Spot — Confirm to Save
              </span>
              {parsedData && (
                <span className="rounded-full bg-surface border border-line px-2 py-0.5 font-mono text-[10px] font-bold text-muted">
                  {formatPlatformBadge(parsedData.platform)}
                </span>
              )}
            </div>
            <div className="font-bold text-ink text-sm">
              {matchedPreview.venueName}
            </div>
            {matchedPreview.meta.note && (
              <p className="text-muted line-clamp-2">{matchedPreview.meta.note}</p>
            )}
            {(matchedPreview.embed.tiktok ||
              matchedPreview.embed.reel ||
              matchedPreview.embed.youtube) && (
              <p className="text-[11px] font-medium text-matcha-ink">
                Includes an embeddable video — confirming attaches it to this venue&apos;s card.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={loading || !saveReady}
                onClick={() =>
                  void commitSave(
                    matchedPreview.venueId,
                    matchedPreview.venueName,
                    matchedPreview.embed,
                    matchedPreview.meta
                  )
                }
                className="btn-press rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {saveReady ? "Confirm & Save Spot" : "Syncing Account..."}
              </button>
              {venues.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMatchedPreview(null);
                    setPickerOpen(true);
                  }}
                  className="btn-press rounded-lg border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink"
                >
                  Wrong spot? Pick another
                </button>
              )}
            </div>
          </div>
        )}

        {parsedData && !matchedPreview && !savedVenue && (
          <div className="rounded-xl border border-line bg-surface p-3 space-y-1 text-xs">
            <div className="flex items-center gap-2">
              <span className="rounded-full bg-subtle border border-line px-2 py-0.5 font-mono text-[10px] font-bold text-ink">
                {formatPlatformBadge(parsedData.platform)}
              </span>
              <span className="font-semibold text-ink truncate">
                {parsedData.placeQuery ||
                  parsedData.caption ||
                  "Parsed — pick a Sydney spot below"}
              </span>
            </div>
          </div>
        )}

        {(pickerOpen || (parsedData && !matchedPreview && !savedVenue)) &&
          venues.length > 0 && (
          <ShareVenuePicker
            venues={venues}
            suggestedVenues={parsedData?.suggestedVenues}
            geocodedCandidate={parsedData?.geocodedCandidate}
            busy={loading}
            onPickVenue={(picked) => {
              const embed = parsedData
                ? buildMediaEmbedFromParsed(parsedData, picked.name)
                : {};
              void commitSave(picked.id, picked.name, embed, {
                sourceLink: parsedData?.sourceUrl || url.trim() || undefined,
                note: (parsedData?.caption || note.trim() || undefined)?.slice(
                  0,
                  280
                )
              });
            }}
            onSubmitMissingSpot={
              onSubmitMissingSpot
                ? () => {
                    const prefill = buildSubmitPrefillFromParsed(
                      parsedData,
                      url.trim(),
                      note.trim(),
                      initialPayload?.rawTitle
                    );
                    onClose();
                    onSubmitMissingSpot(prefill);
                  }
                : undefined
            }
          />
        )}

        <PhoneDirectShareCard compact />
      </div>
    </div>
  );
}
