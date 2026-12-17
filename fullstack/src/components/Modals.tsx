"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { BrandLogo } from "./BrandLogo";
import type { PasswordAuthArgs } from "./ConvexBridge";
import { isConvexConfigured } from "./ConvexClientProvider";
import { formatAuthError, type AuthModalMode } from "@/lib/auth-errors";
import { detectInAppBrowser } from "@/lib/feedback";
import { NEURIPS_RESEARCH_TRACKS } from "@/lib/matching";
import { blurActiveElement } from "@/lib/modal-lock";
import { normalizeSocialLinks } from "@/lib/socials";
import type { ShareIntentPayload } from "@/lib/share-intent";
import type {
  SocialLinks,
  UserProfile,
  Venue,
  VenueInstagramReel,
  VenueTikTokVideo
} from "@/lib/types";
import { ModalShell } from "./ModalShell";
import { SocialLinksBadges } from "./SocialLinksBadges";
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

function useFieldFocusScroll() {
  const focusTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (focusTimerRef.current !== null) {
        window.clearTimeout(focusTimerRef.current);
        focusTimerRef.current = null;
      }
    };
  }, []);

  return useCallback((e: React.FocusEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    if (focusTimerRef.current !== null) {
      window.clearTimeout(focusTimerRef.current);
      focusTimerRef.current = null;
    }
    focusTimerRef.current = window.setTimeout(() => {
      focusTimerRef.current = null;
      if (typeof el?.scrollIntoView === "function" && el.isConnected) {
        const prefersReduced =
          typeof window !== "undefined" &&
          window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({
          block: "nearest",
          behavior: prefersReduced ? "auto" : "smooth"
        });
      }
    }, 120);
  }, []);
}

async function withAuthTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 16_000
): Promise<T> {
  // Suppress unhandled rejections if the timeout wins before the promise settles.
  Promise.resolve(promise).catch(() => {});
  let timerId: number | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timerId = window.setTimeout(() => {
      reject(new Error("Request timed out"));
    }, timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
    }
  }
}

export function AuthModal({
  open,
  onClose,
  user,
  socials,
  savedCount = 0,
  onViewSaved,
  googleAuthEnabled,
  onGoogleSignIn,
  onPasswordAuth,
  onUpdateProfile,
  onLocalSignIn,
  onSignOut,
  promptMessage
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  socials?: SocialLinks;
  savedCount?: number;
  onViewSaved?: () => void;
  googleAuthEnabled?: boolean;
  onGoogleSignIn?: () => Promise<void>;
  onPasswordAuth?: (args: PasswordAuthArgs) => Promise<{ signingIn: boolean }>;
  onUpdateProfile?: (updates: {
    displayName?: string;
    socials: SocialLinks;
  }) => Promise<void> | void;
  onLocalSignIn: (profile: UserProfile) => void;
  onSignOut: () => void | Promise<void>;
  promptMessage?: string | null;
}) {
  const [mode, setMode] = useState<AuthModalMode>("signUp");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [editName, setEditName] = useState("");
  const [affiliation, setAffiliation] = useState("");
  const [researchTrack, setResearchTrack] = useState("Any / Open");
  const [xHandle, setXHandle] = useState("");
  const [scholarUrl, setScholarUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [showSignupSocials, setShowSignupSocials] = useState(false);
  const [code, setCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [profileSavedIsError, setProfileSavedIsError] = useState(false);
  const [resendCooldown, setResendCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [pendingAction, setPendingAction] = useState<"google" | "password" | null>(
    null
  );
  const [inAppBrowser, setInAppBrowser] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const openEpochRef = useRef(0);
  const wasAnonymousWhileOpenRef = useRef(false);
  const autoClosedRef = useRef(false);
  const dirtyProfileRef = useRef(false);
  const savingProfileRef = useRef(false);
  const submittingRef = useRef(false);
  const handleFieldFocus = useFieldFocusScroll();

  useEffect(() => {
    if (typeof navigator !== "undefined") {
      setInAppBrowser(detectInAppBrowser(navigator.userAgent || "") !== "none");
    }
  }, []);

  const clearPending = useCallback(() => {
    submittingRef.current = false;
    setLoading(false);
    setPendingAction(null);
  }, []);

  const handleDismiss = useCallback(() => {
    blurActiveElement();
    openEpochRef.current += 1;
    clearPending();
    onClose();
  }, [clearPending, onClose]);

  const resolvedSocials = user?.socials || socials;

  useEffect(() => {
    if (!open) {
      wasAnonymousWhileOpenRef.current = false;
      autoClosedRef.current = false;
      return;
    }
    if (!user) {
      wasAnonymousWhileOpenRef.current = true;
      autoClosedRef.current = false;
    } else if (wasAnonymousWhileOpenRef.current && !autoClosedRef.current) {
      autoClosedRef.current = true;
      clearPending();
      onClose();
    }
  }, [open, user, clearPending, onClose]);

  useEffect(() => {
    if (!open) {
      dirtyProfileRef.current = false;
      return;
    }
    if (dirtyProfileRef.current) return;
    setEditName(user?.displayName || "");
    setAffiliation(resolvedSocials?.affiliation || "");
    setResearchTrack(resolvedSocials?.researchTrack || "Any / Open");
    setXHandle(resolvedSocials?.xHandle || "");
    setScholarUrl(resolvedSocials?.scholarUrl || "");
    setGithubUrl(resolvedSocials?.githubUrl || "");
    setLinkedinUrl(resolvedSocials?.linkedinUrl || "");
    setWebsiteUrl(resolvedSocials?.websiteUrl || "");
    setProfileSavedMsg(null);
    setProfileSavedIsError(false);
  }, [open, user, resolvedSocials]);

  useEffect(() => {
    if (!open) return;
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) {
        clearPending();
      }
    };
    const onVisibilityChange = () => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "visible" &&
        pendingAction === "google"
      ) {
        clearPending();
      }
    };
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [open, pendingAction, clearPending]);

  const hasResendCooldown = resendCooldown > 0;
  useEffect(() => {
    if (!open || !hasResendCooldown) return;
    const timer = window.setInterval(() => {
      setResendCooldown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [open, hasResendCooldown]);

  useEffect(() => {
    openEpochRef.current += 1;
    submittingRef.current = false;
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
    savingProfileRef.current = false;
    setSavingProfile(false);
    clearPending();
    setShowPassword(false);
  }, [open, clearPending]);

  if (!open) return null;
  if (user && wasAnonymousWhileOpenRef.current) return null;

  const cloudReady = isConvexConfigured() && Boolean(onPasswordAuth);

  const previewSocials = normalizeSocialLinks({
    affiliation,
    researchTrack: researchTrack !== "Any / Open" ? researchTrack : undefined,
    xHandle,
    scholarUrl,
    githubUrl,
    linkedinUrl,
    websiteUrl
  });

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onUpdateProfile || savingProfileRef.current) return;
    const reqEpoch = openEpochRef.current;
    savingProfileRef.current = true;
    setSavingProfile(true);
    setProfileSavedMsg(null);
    setProfileSavedIsError(false);
    try {
      await onUpdateProfile({
        displayName: editName.trim() || user?.displayName,
        socials: previewSocials || {}
      });
      if (openEpochRef.current !== reqEpoch) return;
      dirtyProfileRef.current = false;
      setProfileSavedIsError(false);
      setProfileSavedMsg("Profile socials & research page saved!");
    } catch (err) {
      if (openEpochRef.current !== reqEpoch) return;
      setProfileSavedIsError(true);
      setProfileSavedMsg(
        err instanceof Error ? err.message : "Could not save profile links."
      );
    } finally {
      savingProfileRef.current = false;
      if (openEpochRef.current === reqEpoch) {
        setSavingProfile(false);
      }
    }
  };

  const switchMode = (nextMode: AuthModalMode, nextInfo: string | null = null) => {
    openEpochRef.current += 1;
    clearPending();
    setMode(nextMode);
    setStatusMsg(null);
    setInfoMsg(nextInfo);
    setPassword("");
    setCode("");
    setNewPassword("");
    setShowPassword(false);
  };

  const handleResend = async () => {
    if (
      !cloudReady ||
      !onPasswordAuth ||
      mode !== "reset-verification" ||
      resendCooldown > 0 ||
      loading ||
      submittingRef.current
    ) {
      return;
    }
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) return;
    submittingRef.current = true;
    const reqEpoch = openEpochRef.current;
    setLoading(true);
    setPendingAction("password");
    setStatusMsg(null);
    try {
      await withAuthTimeout(
        onPasswordAuth({ flow: "reset", email: trimmedEmail })
      );
      if (openEpochRef.current !== reqEpoch) return;
      clearPending();
      setResendCooldown(30);
      setInfoMsg(
        `If an account exists for ${trimmedEmail}, we sent a fresh 8-digit reset code.`
      );
    } catch (err) {
      if (openEpochRef.current !== reqEpoch) return;
      clearPending();
      setStatusMsg(formatAuthError(err, mode));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading || submittingRef.current) return;
    const trimmedEmail = email.trim().toLowerCase();

    if (
      mode === "signUp" ||
      mode === "signIn" ||
      mode === "forgot-password" ||
      !cloudReady
    ) {
      if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
        setStatusMsg("Please enter a valid email address.");
        return;
      }
    } else if (!trimmedEmail) {
      return;
    }

    if (cloudReady && mode === "signUp") {
      if (
        password.trim().length === 0 ||
        password.length < 10 ||
        password.length > 128
      ) {
        setStatusMsg("Password must be between 10 and 128 characters.");
        return;
      }
    }
    if (cloudReady && mode === "signIn" && !password) {
      setStatusMsg("Please enter your password.");
      return;
    }
    if (cloudReady && mode === "verify-email") {
      const cleanedCode = code.replace(/\s+/g, "");
      if (!/^\d{8}$/.test(cleanedCode)) {
        setStatusMsg("Please enter the 8-digit code from your email.");
        return;
      }
    }
    if (cloudReady && mode === "reset-verification") {
      const cleanedCode = code.replace(/\s+/g, "");
      if (!/^\d{8}$/.test(cleanedCode)) {
        setStatusMsg("Please enter the 8-digit reset code from your email.");
        return;
      }
      if (
        newPassword.trim().length === 0 ||
        newPassword.length < 10 ||
        newPassword.length > 128
      ) {
        setStatusMsg("Password must be between 10 and 128 characters.");
        return;
      }
    }

    submittingRef.current = true;
    const reqEpoch = openEpochRef.current;
    setLoading(true);
    setPendingAction("password");
    setStatusMsg(null);
    setInfoMsg(null);

    if (cloudReady && onPasswordAuth) {
      try {
        if (mode === "signUp") {
          const res = await withAuthTimeout(
            onPasswordAuth({
              flow: "signUp",
              email: trimmedEmail,
              password,
              displayName: displayName.trim() || undefined
            })
          );
          if (openEpochRef.current !== reqEpoch) return;
          clearPending();
          if (res.signingIn) {
            if (previewSocials && onUpdateProfile) {
              void Promise.resolve(
                onUpdateProfile({
                  displayName: displayName.trim() || undefined,
                  socials: previewSocials
                })
              ).catch(() => {});
            }
            onClose();
          } else {
            setEmail(trimmedEmail);
            setResendCooldown(30);
            switchMode(
              "verify-email",
              `We sent an 8-digit verification code to ${trimmedEmail}. Enter it below (expires in 15 minutes).`
            );
          }
          return;
        }

        if (mode === "signIn") {
          const res = await withAuthTimeout(
            onPasswordAuth({
              flow: "signIn",
              email: trimmedEmail,
              password
            })
          );
          if (openEpochRef.current !== reqEpoch) return;
          clearPending();
          if (res.signingIn) {
            onClose();
          } else {
            setEmail(trimmedEmail);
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
            clearPending();
            setStatusMsg("Please enter the 8-digit code from your email.");
            return;
          }
          const res = await withAuthTimeout(
            onPasswordAuth({
              flow: "email-verification",
              email: trimmedEmail,
              code: cleanedCode
            })
          );
          if (openEpochRef.current !== reqEpoch) return;
          clearPending();
          if (res?.signingIn !== false && previewSocials && onUpdateProfile) {
            void Promise.resolve(
              onUpdateProfile({
                displayName: displayName.trim() || undefined,
                socials: previewSocials
              })
            ).catch(() => {});
          }
          onClose();
          return;
        }

        if (mode === "forgot-password") {
          await withAuthTimeout(
            onPasswordAuth({
              flow: "reset",
              email: trimmedEmail
            })
          );
          if (openEpochRef.current !== reqEpoch) return;
          clearPending();
          setEmail(trimmedEmail);
          setResendCooldown(30);
          switchMode(
            "reset-verification",
            `If an account exists for ${trimmedEmail}, we sent an 8-digit reset code. Enter it below with your new password.`
          );
          return;
        }

        const cleanedCode = code.replace(/\s+/g, "");
        if (!/^\d{8}$/.test(cleanedCode)) {
          clearPending();
          setStatusMsg("Please enter the 8-digit reset code from your email.");
          return;
        }
        await withAuthTimeout(
          onPasswordAuth({
            flow: "reset-verification",
            email: trimmedEmail,
            code: cleanedCode,
            newPassword
          })
        );
        if (openEpochRef.current !== reqEpoch) return;
        setEmail("");
        setPassword("");
        setNewPassword("");
        setCode("");
        setDisplayName("");
        setStatusMsg(null);
        clearPending();
        setShowPassword(false);
        onClose();
      } catch (err) {
        if (openEpochRef.current !== reqEpoch) return;
        clearPending();
        setStatusMsg(formatAuthError(err, mode));
      }
      return;
    }

    const fallbackName = displayName.trim() || trimmedEmail.split("@")[0];
    onLocalSignIn({
      id: `local-${trimmedEmail}`,
      email: trimmedEmail,
      displayName: fallbackName,
      handle: `@${fallbackName.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      socials: previewSocials
    });
    setEmail("");
    setPassword("");
    setDisplayName("");
    setStatusMsg(null);
    clearPending();
    setShowPassword(false);
    onClose();
  };

  const socialFieldsGrid = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">
          Affiliation / Lab / Company
        </span>
        <input
          type="text"
          value={affiliation}
          onChange={(e) => { dirtyProfileRef.current = true; setAffiliation(e.target.value); }}
          onFocus={handleFieldFocus}
          placeholder="e.g. Stanford AI Lab, Mila, Google DeepMind"
          className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">NeurIPS Research Track</span>
        <select
          value={researchTrack}
          onChange={(e) => { dirtyProfileRef.current = true; setResearchTrack(e.target.value); }}
          className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        >
          {NEURIPS_RESEARCH_TRACKS.map((track) => (
            <option key={track} value={track}>
              {track}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1 text-xs sm:col-span-2">
        <span className="font-semibold text-ink">
          Research Scholar Page (Google Scholar / Semantic Scholar / ORCID / OpenReview)
        </span>
        <input
          type="text"
          value={scholarUrl}
          onChange={(e) => { dirtyProfileRef.current = true; setScholarUrl(e.target.value); }}
          onFocus={handleFieldFocus}
          placeholder="https://scholar.google.com/citations?user=..."
          className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">X / Twitter Handle</span>
        <input
          type="text"
          value={xHandle}
          onChange={(e) => { dirtyProfileRef.current = true; setXHandle(e.target.value); }}
          onFocus={handleFieldFocus}
          placeholder="@yourhandle"
          className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">GitHub</span>
        <input
          type="text"
          value={githubUrl}
          onChange={(e) => { dirtyProfileRef.current = true; setGithubUrl(e.target.value); }}
          onFocus={handleFieldFocus}
          placeholder="github.com/handle or @handle"
          className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">LinkedIn</span>
        <input
          type="text"
          value={linkedinUrl}
          onChange={(e) => { dirtyProfileRef.current = true; setLinkedinUrl(e.target.value); }}
          onFocus={handleFieldFocus}
          placeholder="linkedin.com/in/handle"
          className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">Website / Bluesky / HF</span>
        <input
          type="text"
          value={websiteUrl}
          onChange={(e) => { dirtyProfileRef.current = true; setWebsiteUrl(e.target.value); }}
          onFocus={handleFieldFocus}
          placeholder="https://yourlab.org or bsky.app/..."
          className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>
    </div>
  );

  const headingText = user
    ? "Your Profile & Socials"
    : mode === "verify-email"
      ? "Verify Your Email"
      : mode === "forgot-password"
        ? "Reset Your Password"
        : mode === "reset-verification"
          ? "Enter 8-Digit Reset Code"
          : "Sign In & Sync Live via Convex";

  const authDialogLabel = user
    ? "Your Profile & Socials"
    : mode === "verify-email"
      ? "Verify Your Email"
      : mode === "forgot-password" || mode === "reset-verification"
        ? "Reset Your Password"
        : "Account sign in";

  return (
    <ModalShell
      open={open}
      onClose={handleDismiss}
      ariaLabel={authDialogLabel}
      ariaLabelledBy="auth-modal-heading"
      layer="auth"
      placement="center"
      dismissDisabled={loading}
      backdropClassName="bg-ink/55 dark:bg-black/70 sm:bg-ink/45 sm:dark:bg-black/70 sm:backdrop-blur-[3px]"
    >
      {({ maxCardHeight }) => (
        <div
          style={
            maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
          }
          className="anim-modal-fade relative z-10 flex max-h-[calc(100dvh-2rem)] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-float"
        >
          <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
            <div>
              <BrandLogo size="sm" />
              <h2
                id="auth-modal-heading"
                className="font-display text-lg font-bold text-ink mt-1"
              >
                {headingText}
              </h2>
            </div>
            <button
              type="button"
              onClick={handleDismiss}
              aria-label="Close"
              className="h-11 w-11 [@media(pointer:fine)]:sm:h-10 [@media(pointer:fine)]:sm:w-10 shrink-0 inline-flex items-center justify-center rounded-full border border-line-strong bg-surface text-lg leading-none text-ink cursor-pointer touch-manipulation hover:bg-subtle active:scale-95"
            >
              ×
            </button>
          </div>

          <div
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-6 space-y-4 [-webkit-overflow-scrolling:touch]"
          >

        <div
          className={`rounded-xl px-3 py-2 text-[11px] font-semibold border ${
            cloudReady
              ? "bg-accent-soft text-accent-ink border-accent/25"
              : "bg-subtle text-ink border-line"
          }`}
        >
          {cloudReady
            ? "Convex Real-Time Sync is active. Saved Places, Meetups, RSVPs, Profile Socials, and Table Drops sync across phone & laptop."
            : "Local Mode: Configure Convex environment variables (`npx convex dev`) for cross-device sync."}
        </div>

        {!user && promptMessage && (
          <div
            role="status"
            className="rounded-xl border border-ink/20 bg-subtle px-3.5 py-2.5 text-xs font-semibold text-ink"
          >
            {promptMessage}
          </div>
        )}

        {user ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-subtle p-3.5 text-xs space-y-1">
              <div className="font-bold text-ink">{user.displayName}</div>
              <div className="text-muted">
                {user.handle} · {user.email}
              </div>
              <SocialLinksBadges socials={previewSocials} showAffiliation />
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <div className="text-xs font-bold text-ink">
                Socials &amp; Research Scholar Page
              </div>
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Display Name</span>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => { dirtyProfileRef.current = true; setEditName(e.target.value); }}
                  onFocus={handleFieldFocus}
                  placeholder="Your name"
                  className="w-full rounded-xl border border-line-strong bg-paper px-3 py-2 text-base sm:text-sm text-ink"
                />
              </label>

              {socialFieldsGrid}

              <button
                type="submit"
                disabled={savingProfile}
                className="min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] w-full rounded-xl bg-ink py-2.5 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
              >
                {savingProfile ? "Saving..." : "Save Profile Links"}
              </button>
              {profileSavedMsg && (
                <p
                  role={profileSavedIsError ? "alert" : "status"}
                  aria-live={profileSavedIsError ? "assertive" : "polite"}
                  className={
                    profileSavedIsError
                      ? "rounded-xl border border-closed-border bg-closed-soft px-3 py-2 text-xs font-semibold text-closed-ink"
                      : "text-xs font-semibold text-matcha-ink"
                  }
                >
                  {profileSavedMsg}
                </p>
              )}
            </form>

            {onViewSaved && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewSaved();
                }}
                className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] w-full rounded-xl bg-ink py-2.5 text-xs font-semibold text-white hover:bg-ink-2"
              >
                View My Saved Places ({savedCount})
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                if (loading || submittingRef.current) return;
                submittingRef.current = true;
                setLoading(true);
                void Promise.resolve(onSignOut()).catch(() => {});
                onClose();
              }}
              className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] w-full rounded-xl border border-line-strong py-2.5 text-xs font-semibold text-ink hover:bg-subtle disabled:opacity-50"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <div className="space-y-3">
            {onViewSaved && savedCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onViewSaved();
                }}
                className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] w-full rounded-xl border border-line-strong bg-subtle py-2 text-xs font-semibold text-ink hover:border-ink"
              >
                View Your Saved Places ({savedCount})
              </button>
            )}
            {cloudReady &&
              googleAuthEnabled &&
              onGoogleSignIn &&
              (mode === "signUp" || mode === "signIn") && (
                <>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={async () => {
                      if (loading || submittingRef.current) return;
                      submittingRef.current = true;
                      const reqEpoch = openEpochRef.current;
                      setLoading(true);
                      setPendingAction("google");
                      setStatusMsg(null);
                      try {
                        await withAuthTimeout(onGoogleSignIn());
                        if (openEpochRef.current !== reqEpoch) return;
                        clearPending();
                      } catch (err) {
                        if (openEpochRef.current !== reqEpoch) return;
                        clearPending();
                        const formatted = formatAuthError(err, mode);
                        const isTimeoutOrNetwork =
                          formatted.startsWith("Connection timed out") ||
                          formatted.startsWith("Network error");
                        setStatusMsg(
                          isTimeoutOrNetwork
                            ? formatted
                            : "Unable to sign in with Google right now. Please try again."
                        );
                      }
                    }}
                    className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] w-full flex items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface py-2.5 text-xs font-semibold text-ink hover:border-ink transition disabled:opacity-50"
                  >
                    <span>
                      {loading && pendingAction === "google"
                        ? "Redirecting to Google..."
                        : "Continue with Google"}
                    </span>
                  </button>
                  {inAppBrowser && (
                    <p className="rounded-lg border border-honey-border bg-honey-soft px-2.5 py-1.5 text-[11px] font-medium text-honey-ink">
                      In-app browsers (X/Instagram) block Google Sign-In — use Email below or open in Safari/Chrome.
                    </p>
                  )}
                  <div className="flex items-center gap-2 text-[10px] uppercase tracking-wider text-muted">
                    <span className="h-px flex-1 bg-line" />
                    <span>or email</span>
                    <span className="h-px flex-1 bg-line" />
                  </div>
                </>
              )}
            <form onSubmit={handleSubmit} noValidate className="space-y-3">
              {cloudReady && (mode === "signUp" || mode === "signIn") && (
                <div className="grid grid-cols-2 gap-1 rounded-xl bg-subtle p-1 border border-line text-xs font-semibold">
                  <button
                    type="button"
                    aria-pressed={mode === "signUp"}
                    disabled={loading}
                    onClick={() => switchMode("signUp")}
                    className={`min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-lg py-1.5 transition disabled:opacity-50 ${
                      mode === "signUp"
                        ? "bg-ink text-white"
                        : "text-muted hover:text-ink"
                    }`}
                  >
                    Create Account
                  </button>
                  <button
                    type="button"
                    aria-pressed={mode === "signIn"}
                    disabled={loading}
                    onClick={() => switchMode("signIn")}
                    className={`min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-lg py-1.5 transition disabled:opacity-50 ${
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
                <div
                  role="status"
                  className="rounded-xl border border-matcha-border bg-matcha-soft px-3 py-2 text-xs font-medium text-matcha-ink"
                >
                  {infoMsg}
                </div>
              )}

              {(mode === "signUp" || !cloudReady) && (
                <div className="space-y-1 text-xs">
                  <label htmlFor="auth-display-name" className="block font-semibold text-ink">
                    Display Name
                  </label>
                  <input
                    id="auth-display-name"
                    name="displayName"
                    type="text"
                    maxLength={80}
                    disabled={loading}
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    onFocus={handleFieldFocus}
                    placeholder="e.g. Pat / NeurIPS Researcher"
                    className="w-full rounded-xl border border-line-strong bg-subtle px-3.5 py-2.5 text-base sm:text-sm text-ink"
                  />
                </div>
              )}
              {(mode === "signUp" ||
                mode === "signIn" ||
                mode === "forgot-password" ||
                !cloudReady) && (
                <div className="space-y-1 text-xs">
                  <label htmlFor="auth-email" className="block font-semibold text-ink">
                    Email Address
                  </label>
                  <input
                    id="auth-email"
                    name="email"
                    type="email"
                    required
                    autoComplete="email"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    disabled={loading}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onFocus={handleFieldFocus}
                    placeholder="you@university.edu"
                    className="w-full rounded-xl border border-line-strong bg-subtle px-3.5 py-2.5 text-base sm:text-sm text-ink"
                  />
                </div>
              )}

              {cloudReady && (mode === "signUp" || mode === "signIn") && (
                <div className="space-y-1 text-xs">
                  <label htmlFor="auth-password" className="block font-semibold text-ink">
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="auth-password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={10}
                      maxLength={128}
                      autoComplete={
                        mode === "signIn" ? "current-password" : "new-password"
                      }
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      disabled={loading}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      onFocus={handleFieldFocus}
                      placeholder="Minimum 10 characters"
                      className="w-full rounded-xl border border-line-strong bg-subtle px-3.5 py-2.5 pr-16 text-base sm:text-sm text-ink"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] items-center justify-center rounded-lg px-2 py-1 text-[11px] font-semibold text-muted hover:text-ink disabled:opacity-50"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                  {mode === "signUp" && (
                    <p className="text-[11px] text-muted">
                      Use at least 10 characters.
                    </p>
                  )}
                </div>
              )}

              {(mode === "signUp" || !cloudReady) && (
                <div className="rounded-xl border border-line bg-paper/50 p-3 space-y-2.5">
                  <button
                    type="button"
                    aria-expanded={showSignupSocials}
                    aria-controls={
                      showSignupSocials ? "auth-socials-panel" : undefined
                    }
                    disabled={loading}
                    onClick={() => setShowSignupSocials((v) => !v)}
                    className="min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] w-full flex items-center justify-between text-xs font-semibold text-ink disabled:opacity-50"
                  >
                    <span>Add Socials &amp; Research Scholar Page (optional)</span>
                    <span className="text-accent-ink">
                      {showSignupSocials ? "Hide" : "Add links"}
                    </span>
                  </button>
                  {showSignupSocials && (
                    <div id="auth-socials-panel" className="space-y-2">
                      {socialFieldsGrid}
                      <SocialLinksBadges socials={previewSocials} showAffiliation />
                    </div>
                  )}
                </div>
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
                    <div className="space-y-1 text-xs">
                      <label htmlFor="auth-otp-code" className="block font-semibold text-ink">
                        8-Digit Code
                      </label>
                      <input
                        id="auth-otp-code"
                        name="code"
                        type="text"
                        required
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        autoCapitalize="none"
                        autoCorrect="off"
                        spellCheck={false}
                        disabled={loading}
                        maxLength={12}
                        value={code}
                        onChange={(e) => setCode(e.target.value)}
                        onFocus={handleFieldFocus}
                        placeholder="12345678"
                        className="w-full rounded-xl border border-line-strong bg-subtle px-3.5 py-2.5 text-base font-mono tracking-widest text-ink"
                      />
                    </div>
                  </>
                )}

              {cloudReady && mode === "reset-verification" && (
                <div className="space-y-1 text-xs">
                  <label htmlFor="auth-new-password" className="block font-semibold text-ink">
                    New Password
                  </label>
                  <div className="relative">
                    <input
                      id="auth-new-password"
                      name="newPassword"
                      type={showPassword ? "text" : "password"}
                      required
                      minLength={10}
                      maxLength={128}
                      autoComplete="new-password"
                      autoCapitalize="none"
                      autoCorrect="off"
                      spellCheck={false}
                      disabled={loading}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      onFocus={handleFieldFocus}
                      placeholder="Minimum 10 characters"
                      className="w-full rounded-xl border border-line-strong bg-subtle px-3.5 py-2.5 pr-16 text-base sm:text-sm text-ink"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 inline-flex min-h-[44px] min-w-[44px] [@media(pointer:fine)]:sm:min-h-[32px] [@media(pointer:fine)]:sm:min-w-[32px] items-center justify-center rounded-lg px-2 py-1 text-[11px] font-semibold text-muted hover:text-ink disabled:opacity-50"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted">
                    Use at least 10 characters.
                  </p>
                </div>
              )}

              {statusMsg && (
                <p
                  role="alert"
                  className="rounded-xl border border-accent/25 bg-accent-soft px-3 py-2 text-xs font-semibold text-accent-ink"
                >
                  {statusMsg}
                </p>
              )}

              <button
                type="submit"
                disabled={loading}
                className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] w-full rounded-xl bg-ink py-2.5 text-xs font-semibold text-white hover:bg-ink-2 disabled:opacity-50"
              >
                {loading && pendingAction !== "google"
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
                    className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center text-xs font-semibold text-accent hover:underline disabled:opacity-50"
                  >
                    Forgot password?
                  </button>
                </div>
              )}

              {cloudReady &&
                (mode === "verify-email" || mode === "reset-verification") && (
                  <div className="flex items-center justify-between text-xs">
                    {mode === "reset-verification" ? (
                      <button
                        type="button"
                        disabled={loading || resendCooldown > 0}
                        onClick={handleResend}
                        className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center font-semibold text-accent hover:underline disabled:text-muted disabled:no-underline"
                      >
                        {resendCooldown > 0
                          ? `Resend code (${resendCooldown}s)`
                          : "Resend code"}
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() =>
                          switchMode(
                            "signIn",
                            "Sign in with your email and password to send a fresh 8-digit verification code."
                          )
                        }
                        className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center font-semibold text-accent hover:underline disabled:opacity-50"
                      >
                        Need a new code?
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() =>
                        switchMode(mode === "verify-email" ? "signUp" : "signIn")
                      }
                      className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center font-semibold text-muted hover:text-ink disabled:opacity-50"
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
                    className="inline-flex min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] items-center text-xs font-semibold text-muted hover:text-ink disabled:opacity-50"
                  >
                    Back to Sign In
                  </button>
                </div>
              )}
            </form>
          </div>
        )}
          </div>
        </div>
      )}
    </ModalShell>
  );
}

export function SocialImportModal({
  open,
  city = "sydney",
  onClose,
  initialPayload,
  venues = [],
  saveReady = true,
  onMatchedVenueSave,
  onOpenVenue,
  onSubmitMissingSpot
}: {
  open: boolean;
  city?: CitySlug;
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
  const cfg = CITY_CONFIGS[city];
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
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
  const [committingSave, setCommittingSave] = useState(false);
  const committingSaveRef = useRef(false);
  const lastAutoParsedRef = useRef<ShareIntentPayload | null>(null);
  const parseAbortRef = useRef<AbortController | null>(null);
  const parseSeqRef = useRef(0);
  const handleFieldFocus = useFieldFocusScroll();

  useEffect(() => {
    return () => {
      parseAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (open) return;
    parseAbortRef.current?.abort();
    parseSeqRef.current += 1;
    setUrl("");
    setNote("");
    setErrorMsg(null);
    setNoticeMsg(null);
    setParsedData(null);
    setSavedVenue(null);
    setMatchedPreview(null);
    setPickerOpen(false);
    setPendingAutoSave(null);
    setLoading(false);
    committingSaveRef.current = false;
    setCommittingSave(false);
    lastAutoParsedRef.current = null;
  }, [open]);

  const commitSave = useCallback(
    async (
      venueId: string,
      venueName: string,
      embed: ShareMediaEmbed,
      meta?: { sourceLink?: string; note?: string }
    ) => {
      if (committingSaveRef.current) return;
      committingSaveRef.current = true;
      setCommittingSave(true);
      const seq = parseSeqRef.current;
      try {
        await onMatchedVenueSave(venueId, embed, meta);
        if (seq !== parseSeqRef.current) return;
        setSavedVenue({ id: venueId, name: venueName, embed });
        setMatchedPreview(null);
        setPickerOpen(false);
        setUrl("");
        setNote("");
      } catch (err) {
        if (seq !== parseSeqRef.current) return;
        setErrorMsg(
          err instanceof Error
            ? err.message
            : "Could not save this spot right now."
        );
      } finally {
        committingSaveRef.current = false;
        if (seq === parseSeqRef.current) {
          setCommittingSave(false);
        }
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

      parseAbortRef.current?.abort();
      const controller = new AbortController();
      parseAbortRef.current = controller;
      parseSeqRef.current += 1;
      const seq = parseSeqRef.current;

      setLoading(true);
      setErrorMsg(null);
      setNoticeMsg(null);
      setSavedVenue(null);
      setMatchedPreview(null);
      setPendingAutoSave(null);
      try {
        const resp = await fetch("/api/parse-social", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            url: cleanUrl || undefined,
            note: cleanNote || undefined,
            title: cleanTitle || undefined,
            city
          })
        });
        if (controller.signal.aborted || seq !== parseSeqRef.current) return;
        const data = (await resp.json()) as ParsedSocialApiResponse;
        if (controller.signal.aborted || seq !== parseSeqRef.current) return;
        if (!resp.ok) {
          setErrorMsg(data.error || "Unable to parse link.");
          setParsedData(null);
          return;
        }
        setParsedData(data);
        if (data.isCollection) {
          setPickerOpen(false);
          setNoticeMsg(
            `Detected TikTok collection "${data.collectionName || "Saved List"}" (@${data.collectionOwner || "creator"}). TikTok collection pages require login in the browser — run python scripts/sync_from_social.py --collection "${data.sourceUrl}" locally or upload your TikTok/Instagram GDPR JSON export.`
          );
          return;
        }
        if (data.matchedVenueId) {
          const embed = buildMediaEmbedFromParsed(data, data.matchedVenueName);
          const meta = {
            sourceLink: data.sourceUrl || cleanUrl || undefined,
            note: (data.caption || cleanNote || undefined)?.slice(0, 280)
          };
          const vName = data.matchedVenueName || `${cfg.name} Spot`;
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
      } catch (err) {
        if ((err as Error)?.name === "AbortError" || controller.signal.aborted) return;
        setErrorMsg("Could not reach /api/parse-social.");
      } finally {
        if (seq === parseSeqRef.current) {
          setLoading(false);
        }
      }
    },
    [city, cfg.name, saveReady, commitSave]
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
    <ModalShell
      open={open}
      onClose={onClose}
      ariaLabel="Sync TikTok, Instagram Reel, or YouTube Short"
      ariaLabelledBy="social-import-heading"
      layer="modal"
      placement="center"
      dismissDisabled={loading || committingSave}
      backdropClassName="bg-ink/55 dark:bg-black/70 sm:bg-ink/45 sm:dark:bg-black/70 sm:backdrop-blur-[3px]"
    >
      {({ maxCardHeight, handleClose }) => (
        <div
          style={
            maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
          }
          className="anim-modal-fade relative z-10 flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col overflow-hidden rounded-2xl border border-line bg-surface shadow-float"
        >
          <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
            <div>
              <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
                Rodeo / Corner Style Import
              </span>
              <h2
                id="social-import-heading"
                className="font-display text-lg font-bold text-ink mt-0.5"
              >
                Drop a Reel, TikTok, X, YouTube Short or Maps Pin
              </h2>
            </div>
            <button
              type="button"
              disabled={loading || committingSave}
              onClick={handleClose}
              aria-label="Close"
              className="h-11 w-11 [@media(pointer:fine)]:sm:h-10 [@media(pointer:fine)]:sm:w-10 shrink-0 inline-flex items-center justify-center rounded-full border border-line-strong bg-surface text-lg leading-none text-ink cursor-pointer touch-manipulation hover:bg-subtle active:scale-95 disabled:opacity-50"
            >
              ×
            </button>
          </div>

          <div
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-[calc(2.5rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-6 space-y-4 [-webkit-overflow-scrolling:touch]"
          >

        <p className="text-xs text-muted leading-relaxed">
          Paste any TikTok, Instagram Reel, YouTube Short, X post, Google/Apple Maps link, Yelp, OpenTable, Zomato, Resy, TripAdvisor, or Foursquare URL. Our server resolves metadata, matches or geocodes the {cfg.name} venue, saves it to your profile, and embeds video when supported.
        </p>

        <form onSubmit={handleParse} className="space-y-3">
          <div className="space-y-1 text-xs">
            <label htmlFor="social-import-url" className="block font-semibold text-ink">
              Social, Dining, or Maps URL (optional if entering place name)
            </label>
            <div className="flex gap-1.5">
              <input
                id="social-import-url"
                name="url"
                type="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                disabled={loading || committingSave}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onFocus={handleFieldFocus}
                placeholder="https://www.tiktok.com/... or youtube.com/shorts/... or maps.app.goo.gl/..."
                className="flex-1 min-w-0 rounded-xl border border-line-strong bg-subtle px-3.5 py-2.5 text-base sm:text-sm text-ink"
              />
              <button
                type="button"
                disabled={loading || committingSave}
                onClick={() => void handlePasteClipboard()}
                className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] rounded-xl border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink shrink-0 disabled:opacity-50"
              >
                Paste
              </button>
            </div>
          </div>
          <div className="space-y-1 text-xs">
            <label htmlFor="social-import-note" className="block font-semibold text-ink">
              Place name hint (or backup search)
            </label>
            <input
              id="social-import-note"
              name="note"
              type="text"
              disabled={loading || committingSave}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onFocus={handleFieldFocus}
              placeholder={
                city === "melbourne"
                  ? "e.g. Lune, Pellegrino 2000, Cumulus Inc."
                  : "e.g. Single O, Bistecca, Ho Jiak Haymarket"
              }
              className="w-full rounded-xl border border-line-strong bg-subtle px-3.5 py-2.5 text-base sm:text-sm text-ink"
            />
          </div>
          <button
            type="submit"
            disabled={loading || committingSave || (!url.trim() && !note.trim())}
            className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[36px] w-full rounded-xl bg-accent py-2.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
          >
            {loading ? "Resolving & Matching..." : "Parse, Pin & Save Spot"}
          </button>
        </form>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl bg-accent-soft border border-accent/25 p-3 text-xs font-semibold text-accent-ink"
          >
            {errorMsg}
          </div>
        )}

        {noticeMsg && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl bg-matcha-soft border border-matcha-border p-3 text-xs font-semibold text-matcha-ink"
          >
            {noticeMsg}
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
                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg bg-ink px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-ink-2"
                >
                  Inspect Spot →
                </button>
              )}
              {venues.length > 0 && (
                <button
                  type="button"
                  aria-expanded={pickerOpen}
                  aria-controls={pickerOpen ? "social-venue-picker" : undefined}
                  disabled={loading || committingSave}
                  onClick={() => setPickerOpen((p) => !p)}
                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line-strong bg-surface px-3 py-1.5 text-[11px] font-semibold text-ink disabled:opacity-50"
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
                disabled={loading || committingSave || !saveReady}
                onClick={() =>
                  void commitSave(
                    matchedPreview.venueId,
                    matchedPreview.venueName,
                    matchedPreview.embed,
                    matchedPreview.meta
                  )
                }
                className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg bg-accent px-3.5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
              >
                {committingSave
                  ? "Saving..."
                  : saveReady
                    ? "Confirm & Save Spot"
                    : "Syncing Account..."}
              </button>
              {venues.length > 0 && (
                <button
                  type="button"
                  disabled={loading || committingSave}
                  onClick={() => {
                    setMatchedPreview(null);
                    setPickerOpen(true);
                  }}
                  className="btn-press min-h-[44px] [@media(pointer:fine)]:sm:min-h-[32px] rounded-lg border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50"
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
                  `Parsed — pick a ${cfg.name} spot below`}
              </span>
            </div>
          </div>
        )}

        {(pickerOpen || (parsedData && !matchedPreview && !savedVenue)) &&
          venues.length > 0 && (
          <div id="social-venue-picker">
            <ShareVenuePicker
              venues={venues}
              suggestedVenues={parsedData?.suggestedVenues}
              geocodedCandidate={parsedData?.geocodedCandidate}
              busy={loading || committingSave}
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
          </div>
        )}

        <PhoneDirectShareCard compact />
          </div>
        </div>
      )}
    </ModalShell>
  );
}
