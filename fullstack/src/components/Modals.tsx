"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import { BrandLogo } from "./BrandLogo";
import type { PasswordAuthArgs } from "./ConvexBridge";
import { isConvexConfigured } from "./ConvexClientProvider";
import { formatAuthError, type AuthModalMode } from "@/lib/auth-errors";
import { NEURIPS_RESEARCH_TRACKS } from "@/lib/matching";
import { normalizeSocialLinks } from "@/lib/socials";
import type { ShareIntentPayload } from "@/lib/share-intent";
import type {
  SocialLinks,
  UserProfile,
  Venue,
  VenueInstagramReel,
  VenueTikTokVideo
} from "@/lib/types";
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

function useModalViewportLock(open: boolean): { top: number; height: number } | null {
  const [vpBounds, setVpBounds] = useState<{ top: number; height: number } | null>(
    null
  );

  useEffect(() => {
    if (!open || typeof window === "undefined") {
      setVpBounds(null);
      return;
    }

    const prevHtmlOverflow = document.documentElement.style.overflow;
    const prevBodyOverflow = document.body.style.overflow;
    document.documentElement.style.overflow = "hidden";
    document.body.style.overflow = "hidden";

    const vp = window.visualViewport;
    const syncViewport = () => {
      if (!vp) {
        setVpBounds(null);
        return;
      }
      const keyboardOpen = vp.height < window.innerHeight - 80;
      const viewportShifted = vp.offsetTop > 0;
      if (!keyboardOpen && !viewportShifted) {
        setVpBounds((prev) => (prev === null ? prev : null));
        return;
      }
      const nextTop = Math.max(0, Math.round(vp.offsetTop));
      const nextHeight = Math.max(200, Math.round(vp.height));
      setVpBounds((prev) =>
        prev && prev.top === nextTop && prev.height === nextHeight
          ? prev
          : { top: nextTop, height: nextHeight }
      );
    };

    syncViewport();
    if (vp) {
      vp.addEventListener("resize", syncViewport);
      vp.addEventListener("scroll", syncViewport);
    }

    return () => {
      document.documentElement.style.overflow = prevHtmlOverflow;
      document.body.style.overflow = prevBodyOverflow;
      if (vp) {
        vp.removeEventListener("resize", syncViewport);
        vp.removeEventListener("scroll", syncViewport);
      }
    };
  }, [open]);

  return vpBounds;
}

function handleFieldFocus(e: React.FocusEvent<HTMLInputElement>) {
  const el = e.currentTarget;
  window.setTimeout(() => {
    if (typeof el?.scrollIntoView === "function") {
      el.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }, 120);
}

async function withAuthTimeout<T>(
  promise: Promise<T>,
  timeoutMs = 20_000
): Promise<T> {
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
  onSignOut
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
  const [resendCooldown, setResendCooldown] = useState(0);
  const [loading, setLoading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const openEpochRef = useRef(0);
  const pointerDownOnBackdropRef = useRef(false);
  const wasAnonymousWhileOpenRef = useRef(false);
  const vpBounds = useModalViewportLock(open);

  const handleDismiss = useCallback(() => {
    openEpochRef.current += 1;
    setLoading(false);
    onClose();
  }, [onClose]);

  const resolvedSocials = user?.socials || socials;

  useEffect(() => {
    if (!open) {
      wasAnonymousWhileOpenRef.current = false;
      return;
    }
    if (!user) {
      wasAnonymousWhileOpenRef.current = true;
    } else if (wasAnonymousWhileOpenRef.current) {
      wasAnonymousWhileOpenRef.current = false;
      setLoading(false);
      onClose();
    }
  }, [open, user, onClose]);

  useEffect(() => {
    if (!open) return;
    setEditName(user?.displayName || "");
    setAffiliation(resolvedSocials?.affiliation || "");
    setResearchTrack(resolvedSocials?.researchTrack || "Any / Open");
    setXHandle(resolvedSocials?.xHandle || "");
    setScholarUrl(resolvedSocials?.scholarUrl || "");
    setGithubUrl(resolvedSocials?.githubUrl || "");
    setLinkedinUrl(resolvedSocials?.linkedinUrl || "");
    setWebsiteUrl(resolvedSocials?.websiteUrl || "");
    setProfileSavedMsg(null);
  }, [open, user, resolvedSocials]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") handleDismiss();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, handleDismiss]);

  useEffect(() => {
    if (!open) return;
    const onPageShow = (e: PageTransitionEvent) => {
      if (e.persisted) setLoading(false);
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, [open]);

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
    setShowPassword(false);
  }, [open]);

  if (!open) return null;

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
    if (!onUpdateProfile) return;
    setSavingProfile(true);
    setProfileSavedMsg(null);
    try {
      await onUpdateProfile({
        displayName: editName.trim() || user?.displayName,
        socials: previewSocials || {}
      });
      setProfileSavedMsg("Profile socials & research page saved!");
    } catch (err) {
      setProfileSavedMsg(
        err instanceof Error ? err.message : "Could not save profile links."
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const switchMode = (nextMode: AuthModalMode, nextInfo: string | null = null) => {
    openEpochRef.current += 1;
    setLoading(false);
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
      loading
    ) {
      return;
    }
    const trimmedEmail = email.trim().toLowerCase();
    if (!trimmedEmail) return;
    const reqEpoch = openEpochRef.current;
    setLoading(true);
    setStatusMsg(null);
    try {
      await withAuthTimeout(
        onPasswordAuth({ flow: "reset", email: trimmedEmail })
      );
      if (openEpochRef.current !== reqEpoch) return;
      setLoading(false);
      setResendCooldown(30);
      setInfoMsg(
        `If an account exists for ${trimmedEmail}, we sent a fresh 8-digit reset code.`
      );
    } catch (err) {
      if (openEpochRef.current !== reqEpoch) return;
      setLoading(false);
      setStatusMsg(formatAuthError(err, mode));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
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

    const reqEpoch = openEpochRef.current;
    setLoading(true);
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
          setLoading(false);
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
          setLoading(false);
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
            setLoading(false);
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
          setLoading(false);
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
          setLoading(false);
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
          setLoading(false);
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
        setLoading(false);
        setShowPassword(false);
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
      handle: `@${fallbackName.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      socials: previewSocials
    });
    setEmail("");
    setPassword("");
    setDisplayName("");
    setStatusMsg(null);
    setLoading(false);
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
          onChange={(e) => setAffiliation(e.target.value)}
          onFocus={handleFieldFocus}
          placeholder="e.g. Stanford AI Lab, Mila, Google DeepMind"
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">NeurIPS Research Track</span>
        <select
          value={researchTrack}
          onChange={(e) => setResearchTrack(e.target.value)}
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-base sm:text-sm text-ink"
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
          onChange={(e) => setScholarUrl(e.target.value)}
          onFocus={handleFieldFocus}
          placeholder="https://scholar.google.com/citations?user=..."
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">X / Twitter Handle</span>
        <input
          type="text"
          value={xHandle}
          onChange={(e) => setXHandle(e.target.value)}
          onFocus={handleFieldFocus}
          placeholder="@yourhandle"
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">GitHub</span>
        <input
          type="text"
          value={githubUrl}
          onChange={(e) => setGithubUrl(e.target.value)}
          onFocus={handleFieldFocus}
          placeholder="github.com/handle or @handle"
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">LinkedIn</span>
        <input
          type="text"
          value={linkedinUrl}
          onChange={(e) => setLinkedinUrl(e.target.value)}
          onFocus={handleFieldFocus}
          placeholder="linkedin.com/in/handle"
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-base sm:text-sm text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">Website / Bluesky / HF</span>
        <input
          type="text"
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
          onFocus={handleFieldFocus}
          placeholder="https://yourlab.org or bsky.app/..."
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-base sm:text-sm text-ink"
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

  const modalNode = (
    <div
      style={
        vpBounds
          ? { top: vpBounds.top, left: 0, right: 0, height: vpBounds.height }
          : undefined
      }
      className={`fixed ${vpBounds ? "" : "inset-0 "}z-50 flex justify-center overflow-y-auto overscroll-contain bg-ink/55 sm:bg-ink/45 p-4 sm:backdrop-blur-[3px]`}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const startedOnBackdrop = pointerDownOnBackdropRef.current;
        pointerDownOnBackdropRef.current = false;
        if (startedOnBackdrop && e.target === e.currentTarget && !loading) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Account sign in"
    >
      <div
        className="anim-modal-fade my-auto w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-float space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <BrandLogo size="sm" />
            <h2 className="font-display text-lg font-bold text-ink mt-1">
              {headingText}
            </h2>
          </div>
          <button
            type="button"
            onClick={handleDismiss}
            aria-label="Close"
            className="h-8 w-8 shrink-0 rounded-full border border-line text-ink hover:bg-subtle"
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
            ? "Convex Real-Time Sync is active. Saved Places, Meetups, RSVPs, Profile Socials, and Table Drops sync across phone & laptop."
            : "Local Mode: Configure Convex environment variables (`npx convex dev`) for cross-device sync."}
        </div>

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
                  onChange={(e) => setEditName(e.target.value)}
                  onFocus={handleFieldFocus}
                  placeholder="Your name"
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-base sm:text-sm text-ink"
                />
              </label>

              {socialFieldsGrid}

              <button
                type="submit"
                disabled={savingProfile}
                className="w-full rounded-xl bg-ink py-2.5 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
              >
                {savingProfile ? "Saving..." : "Save Profile Links"}
              </button>
              {profileSavedMsg && (
                <p className="text-xs font-semibold text-sage">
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
                className="btn-press w-full rounded-xl bg-ink py-2.5 text-xs font-semibold text-white hover:bg-ink-2"
              >
                View My Saved Places ({savedCount})
              </button>
            )}
            <button
              type="button"
              disabled={loading}
              onClick={() => {
                if (loading) return;
                setLoading(true);
                void onSignOut();
                onClose();
              }}
              className="btn-press w-full rounded-xl border border-line py-2.5 text-xs font-semibold text-ink hover:bg-subtle disabled:opacity-50"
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
                className="btn-press w-full rounded-xl border border-line bg-subtle py-2 text-xs font-semibold text-ink hover:border-ink"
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
                    className="btn-press w-full flex items-center justify-center gap-2 rounded-xl border border-line bg-surface py-2.5 text-xs font-semibold text-ink hover:border-ink transition disabled:opacity-50"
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
            <form onSubmit={handleSubmit} noValidate className="space-y-3">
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
                    className="w-full rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-base sm:text-sm text-ink"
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
                    className="w-full rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-base sm:text-sm text-ink"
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
                      className="w-full rounded-xl border border-line bg-subtle px-3.5 py-2.5 pr-16 text-base sm:text-sm text-ink"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted hover:text-ink disabled:opacity-50"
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
                    disabled={loading}
                    onClick={() => setShowSignupSocials((v) => !v)}
                    className="w-full flex items-center justify-between text-xs font-semibold text-ink disabled:opacity-50"
                  >
                    <span>Add Socials &amp; Research Scholar Page (optional)</span>
                    <span className="text-rose-maple">
                      {showSignupSocials ? "Hide" : "Add links"}
                    </span>
                  </button>
                  {showSignupSocials && (
                    <div className="space-y-2">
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
                        className="w-full rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-base font-mono tracking-widest text-ink"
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
                      className="w-full rounded-xl border border-line bg-subtle px-3.5 py-2.5 pr-16 text-base sm:text-sm text-ink"
                    />
                    <button
                      type="button"
                      disabled={loading}
                      onClick={() => setShowPassword((prev) => !prev)}
                      aria-label={showPassword ? "Hide password" : "Show password"}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded-lg px-2 py-1 text-[11px] font-semibold text-muted hover:text-ink disabled:opacity-50"
                    >
                      {showPassword ? "Hide" : "Show"}
                    </button>
                  </div>
                  <p className="text-[11px] text-muted">
                    Use at least 10 characters.
                  </p>
                </div>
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
                    {mode === "reset-verification" ? (
                      <button
                        type="button"
                        disabled={loading || resendCooldown > 0}
                        onClick={handleResend}
                        className="font-semibold text-accent hover:underline disabled:text-muted disabled:no-underline"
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
                        className="font-semibold text-accent hover:underline disabled:opacity-50"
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
                <p role="alert" className="text-xs font-semibold text-accent-ink">
                  {statusMsg}
                </p>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== "undefined"
    ? createPortal(modalNode, document.body)
    : modalNode;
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
  const lastAutoParsedRef = useRef<ShareIntentPayload | null>(null);
  const pointerDownOnBackdropRef = useRef(false);
  const vpBounds = useModalViewportLock(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !loading) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, loading, onClose]);

  useEffect(() => {
    if (open) return;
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
      setNoticeMsg(null);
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
            title: cleanTitle || undefined,
            city
          })
        });
        const data = (await resp.json()) as ParsedSocialApiResponse;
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
      } catch {
        setErrorMsg("Could not reach /api/parse-social.");
      } finally {
        setLoading(false);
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

  const modalNode = (
    <div
      style={
        vpBounds
          ? { top: vpBounds.top, left: 0, right: 0, height: vpBounds.height }
          : undefined
      }
      className={`fixed ${vpBounds ? "" : "inset-0 "}z-50 flex justify-center overflow-y-auto overscroll-contain bg-ink/55 sm:bg-ink/45 p-4 sm:backdrop-blur-[3px]`}
      onPointerDown={(e) => {
        pointerDownOnBackdropRef.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        const startedOnBackdrop = pointerDownOnBackdropRef.current;
        pointerDownOnBackdropRef.current = false;
        if (startedOnBackdrop && e.target === e.currentTarget && !loading) {
          onClose();
        }
      }}
      role="dialog"
      aria-modal="true"
      aria-label="Sync TikTok, Instagram Reel, or YouTube Short"
    >
      <div
        className="anim-modal-fade my-auto w-full max-w-lg rounded-2xl border border-line bg-surface p-5 sm:p-6 shadow-float space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-accent">
              Rodeo / Corner Style Import
            </span>
            <h2 className="font-display text-lg font-bold text-ink mt-0.5">
              Drop a Reel, TikTok, X, YouTube Short or Maps Pin
            </h2>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="Close"
            className="h-8 w-8 shrink-0 rounded-full border border-line text-ink hover:bg-subtle disabled:opacity-50"
          >
            ×
          </button>
        </div>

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
                disabled={loading}
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                onFocus={handleFieldFocus}
                placeholder="https://www.tiktok.com/... or youtube.com/shorts/... or maps.app.goo.gl/..."
                className="flex-1 min-w-0 rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-base sm:text-sm text-ink"
              />
              <button
                type="button"
                disabled={loading}
                onClick={() => void handlePasteClipboard()}
                className="btn-press rounded-xl border border-line bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink shrink-0 disabled:opacity-50"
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
              disabled={loading}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              onFocus={handleFieldFocus}
              placeholder={
                city === "melbourne"
                  ? "e.g. Lune, Pellegrino 2000, Cumulus Inc."
                  : "e.g. Single O, Bistecca, Ho Jiak Haymarket"
              }
              className="w-full rounded-xl border border-line bg-subtle px-3.5 py-2.5 text-base sm:text-sm text-ink"
            />
          </div>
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

        {noticeMsg && (
          <div className="rounded-xl bg-matcha-soft border border-matcha-border p-3 text-xs font-semibold text-matcha-ink">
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
                  `Parsed — pick a ${cfg.name} spot below`}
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

  return typeof document !== "undefined"
    ? createPortal(modalNode, document.body)
    : modalNode;
}
