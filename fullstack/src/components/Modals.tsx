"use client";

import React, { useEffect, useState } from "react";
import { BrandLogo } from "./BrandLogo";
import { isConvexConfigured } from "./ConvexClientProvider";
import type {
  UserProfile,
  VenueInstagramReel,
  VenueTikTokVideo,
  VenueYouTubeVideo
} from "@/lib/types";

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
  onPasswordAuth?: (args: {
    email: string;
    password: string;
    displayName?: string;
    flow: "signIn" | "signUp";
  }) => Promise<void>;
  onLocalSignIn: (profile: UserProfile) => void;
  onSignOut: () => void;
}) {
  const [flow, setFlow] = useState<"signIn" | "signUp">("signUp");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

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
    setEmail("");
    setPassword("");
    setDisplayName("");
    setStatusMsg(null);
    setLoading(false);
  }, [open]);

  if (!open) return null;

  const cloudReady = isConvexConfigured() && Boolean(onPasswordAuth);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setStatusMsg(null);

    if (cloudReady && onPasswordAuth) {
      try {
        await onPasswordAuth({
          email: email.trim(),
          password,
          displayName: displayName.trim() || undefined,
          flow
        });
        setEmail("");
        setPassword("");
        setDisplayName("");
        setStatusMsg(null);
        setLoading(false);
        onClose();
      } catch {
        setLoading(false);
        setStatusMsg(
          flow === "signIn"
            ? "Invalid email or password. Please try again."
            : "Unable to create account. Use a valid email and a password of at least 10 characters."
        );
      }
      return;
    }

    const fallbackName = displayName.trim() || email.split("@")[0];
    onLocalSignIn({
      id: `local-${email.trim().toLowerCase()}`,
      email: email.trim(),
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
              {user ? "Your Convex Synced Account" : "Sign In & Sync Live via Convex"}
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
            {cloudReady && googleAuthEnabled && onGoogleSignIn && (
              <>
                <button
                  type="button"
                  disabled={loading}
                  onClick={async () => {
                    setLoading(true);
                    setStatusMsg(null);
                    try {
                      await onGoogleSignIn();
                    } catch {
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
            {cloudReady && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-subtle p-1 border border-line text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => setFlow("signUp")}
                  className={`rounded-lg py-1.5 transition ${
                    flow === "signUp"
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Create Account
                </button>
                <button
                  type="button"
                  onClick={() => setFlow("signIn")}
                  className={`rounded-lg py-1.5 transition ${
                    flow === "signIn"
                      ? "bg-ink text-white"
                      : "text-muted hover:text-ink"
                  }`}
                >
                  Sign In
                </button>
              </div>
            )}
            {(flow === "signUp" || !cloudReady) && (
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
            {cloudReady && (
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Password</span>
                <input
                  type="password"
                  required
                  minLength={10}
                  maxLength={128}
                  autoComplete={flow === "signIn" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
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
                : cloudReady
                  ? flow === "signUp"
                    ? "Create Convex Account"
                    : "Sign In with Convex"
                  : "Continue with Local Profile"}
            </button>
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
    embed?: {
      tiktok?: VenueTikTokVideo;
      reel?: VenueInstagramReel;
      youtube?: VenueYouTubeVideo[];
    }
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
        const embed: {
          tiktok?: VenueTikTokVideo;
          reel?: VenueInstagramReel;
          youtube?: VenueYouTubeVideo[];
        } = {};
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
        } else if (data.platform === "youtube" && data.youtubeVideoId && data.embedUrl) {
          embed.youtube = [
            {
              videoId: data.youtubeVideoId,
              title: data.caption || data.matchedVenueName,
              author: data.authorName || "YouTube Creator",
              url: data.sourceUrl,
              embedUrl: data.embedUrl,
              thumbnailUrl:
                data.thumbnailUrl ||
                `https://i.ytimg.com/vi/${data.youtubeVideoId}/hqdefault.jpg`,
              ...(data.isShort ? { isShort: true } : {})
            }
          ];
        }
        onMatchedVenueSave(data.matchedVenueId, embed);
        setResultMsg(
          `Matched & saved "${data.matchedVenueName}" to your Saved Places${
            embed.tiktok || embed.reel || embed.youtube?.length
              ? " and embedded the video on its card"
              : ""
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
      aria-label="Sync TikTok, Instagram Reel, or YouTube Short"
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
              Drop a TikTok, Instagram Reel, or YouTube Short to Pin &amp; Save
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
          Paste any TikTok video, Instagram Reel, or YouTube Shorts URL here. Our server resolves metadata, matches or geocodes the Sydney venue, saves it, and embeds the video directly on the card.
        </p>

        <form onSubmit={handleParse} className="space-y-3">
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">
              TikTok / Instagram / YouTube Shorts / X URL
            </span>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://www.youtube.com/shorts/... or tiktok.com/@.../video/..."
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
