"use client";

import React, { useEffect, useState } from "react";
import { isConvexConfigured } from "./ConvexClientProvider";
import type {
  SocialLinks,
  UserProfile,
  VenueInstagramReel,
  VenueTikTokVideo
} from "@/lib/types";
import { normalizeSocialLinks } from "@/lib/socials";
import { SocialLinksBadges } from "./SocialLinksBadges";

export function AuthModal({
  open,
  onClose,
  user,
  socials,
  onPasswordAuth,
  onUpdateProfile,
  onLocalSignIn,
  onSignOut
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  socials?: SocialLinks;
  onPasswordAuth?: (args: {
    email: string;
    password: string;
    displayName?: string;
    flow: "signIn" | "signUp";
  }) => Promise<void>;
  onUpdateProfile?: (updates: {
    displayName?: string;
    socials: SocialLinks;
  }) => Promise<void> | void;
  onLocalSignIn: (profile: UserProfile) => void;
  onSignOut: () => void;
}) {
  const [flow, setFlow] = useState<"signIn" | "signUp">("signUp");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [editName, setEditName] = useState("");
  const [affiliation, setAffiliation] = useState("");
  const [xHandle, setXHandle] = useState("");
  const [scholarUrl, setScholarUrl] = useState("");
  const [githubUrl, setGithubUrl] = useState("");
  const [linkedinUrl, setLinkedinUrl] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [showSignupSocials, setShowSignupSocials] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [profileSavedMsg, setProfileSavedMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);

  const resolvedSocials = user?.socials || socials;

  useEffect(() => {
    if (!open) return;
    setEditName(user?.displayName || "");
    setAffiliation(resolvedSocials?.affiliation || "");
    setXHandle(resolvedSocials?.xHandle || "");
    setScholarUrl(resolvedSocials?.scholarUrl || "");
    setGithubUrl(resolvedSocials?.githubUrl || "");
    setLinkedinUrl(resolvedSocials?.linkedinUrl || "");
    setWebsiteUrl(resolvedSocials?.websiteUrl || "");
    setProfileSavedMsg(null);
  }, [open, user, resolvedSocials]);

  if (!open) return null;

  const cloudReady = isConvexConfigured() && Boolean(onPasswordAuth);

  const previewSocials = normalizeSocialLinks({
    affiliation,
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
        if (previewSocials && onUpdateProfile) {
          await onUpdateProfile({
            displayName: displayName.trim() || undefined,
            socials: previewSocials
          });
        }
        setLoading(false);
        onClose();
      } catch (err) {
        setLoading(false);
        setStatusMsg(
          err instanceof Error
            ? err.message
            : "Authentication failed. Check your email and password."
        );
      }
      return;
    }

    const fallbackName = displayName.trim() || email.split("@")[0];
    onLocalSignIn({
      id: `local-${email.trim().toLowerCase()}`,
      email: email.trim(),
      displayName: fallbackName,
      handle: `@${fallbackName.toLowerCase().replace(/[^a-z0-9]/g, "")}`,
      socials: previewSocials
    });
    setLoading(false);
    onClose();
  };

  const socialFieldsGrid = (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <label className="block space-y-1 text-xs sm:col-span-2">
        <span className="font-semibold text-ink">
          Affiliation / Lab / Company
        </span>
        <input
          type="text"
          value={affiliation}
          onChange={(e) => setAffiliation(e.target.value)}
          placeholder="e.g. Stanford AI Lab, Mila, Google DeepMind"
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs sm:col-span-2">
        <span className="font-semibold text-ink">
          Research Scholar Page (Google Scholar / Semantic Scholar / ORCID / OpenReview)
        </span>
        <input
          type="text"
          value={scholarUrl}
          onChange={(e) => setScholarUrl(e.target.value)}
          placeholder="https://scholar.google.com/citations?user=..."
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">X / Twitter Handle</span>
        <input
          type="text"
          value={xHandle}
          onChange={(e) => setXHandle(e.target.value)}
          placeholder="@yourhandle"
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">GitHub</span>
        <input
          type="text"
          value={githubUrl}
          onChange={(e) => setGithubUrl(e.target.value)}
          placeholder="github.com/handle or @handle"
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">LinkedIn</span>
        <input
          type="text"
          value={linkedinUrl}
          onChange={(e) => setLinkedinUrl(e.target.value)}
          placeholder="linkedin.com/in/handle"
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
        />
      </label>

      <label className="block space-y-1 text-xs">
        <span className="font-semibold text-ink">Website / Bluesky / HF</span>
        <input
          type="text"
          value={websiteUrl}
          onChange={(e) => setWebsiteUrl(e.target.value)}
          placeholder="https://yourlab.org or bsky.app/..."
          className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
        />
      </label>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Account sign in"
    >
      <div
        className="w-full max-w-md max-h-[90vh] overflow-y-auto rounded-2xl border border-line bg-white p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <span className="font-script text-2xl text-rose-maple">wheres.good</span>
            <h2 className="text-lg font-bold text-ink">
              {user ? "Your Profile & Socials" : "Sign In & Sync Live via Convex"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full border border-line text-ink hover:bg-paper"
          >
            x
          </button>
        </div>

        <div
          className={`rounded-xl px-3 py-2 text-[11px] font-medium ${
            cloudReady
              ? "bg-emerald-50 text-emerald-900 border border-emerald-200"
              : "bg-amber-50 text-amber-950 border border-amber-200"
          }`}
        >
          {cloudReady
            ? "Convex Real-Time Sync is active. Saved Places, Meetups, RSVPs, Profile Socials, and Table Drops sync instantaneously across phone & laptop."
            : "Preview Mode: Run `npx convex dev` + `npx @convex-dev/auth` to activate live Convex Auth & cross-device sync."}
        </div>

        {user ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-line bg-paper p-3.5 text-xs space-y-1">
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
                  placeholder="Your name"
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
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

            <button
              type="button"
              onClick={() => {
                onSignOut();
                onClose();
              }}
              className="w-full rounded-xl border border-line py-2.5 text-xs font-semibold text-ink hover:bg-paper"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
            {cloudReady && (
              <div className="grid grid-cols-2 gap-1 rounded-xl bg-paper p-1 border border-line text-xs font-semibold">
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
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
                />
              </label>
            )}
            <label className="block space-y-1 text-xs">
              <span className="font-semibold text-ink">Email Address</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@university.edu"
                className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
              />
            </label>
            {cloudReady && (
              <label className="block space-y-1 text-xs">
                <span className="font-semibold text-ink">Password</span>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
                />
              </label>
            )}

            {(flow === "signUp" || !cloudReady) && (
              <div className="rounded-xl border border-line bg-paper/50 p-3 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowSignupSocials((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-semibold text-ink"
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

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-ink py-2.5 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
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
              <p className="text-xs font-medium text-rose-maple">{statusMsg}</p>
            )}
          </form>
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
          `Geocoded "${data.geocodedCandidate.name}" (${data.geocodedCandidate.address}) inside Sydney. Ready to review & add to the atlas.`
        );
      } else {
        setResultMsg(
          "Link parsed! Add the Sydney restaurant name in the note box so we can pin it to your Saved Places automatically."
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Sync TikTok or Instagram Save"
    >
      <div
        className="w-full max-w-lg rounded-2xl border border-line bg-white p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <span className="text-[11px] font-bold uppercase tracking-wider text-rose-maple">
              Rodeo / Corner Style Import
            </span>
            <h2 className="text-lg font-bold text-ink">
              Drop a TikTok or Instagram Reel to Pin &amp; Save
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-8 w-8 rounded-full border border-line text-ink hover:bg-paper"
          >
            x
          </button>
        </div>

        <p className="text-xs text-muted leading-relaxed">
          TikTok and Instagram do not expose private Saved folders via OAuth, so just paste any TikTok video or Instagram Reel URL here. Our server resolves TikTok oEmbed metadata, matches or geocodes the Sydney venue, saves it to your account, and embeds the video directly on the venue card.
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
              className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
            />
          </label>
          <label className="block space-y-1 text-xs">
            <span className="font-semibold text-ink">
              Venue Name Hint (optional if already in caption)
            </span>
            <input
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Single O, Bistecca, Ho Jiak Haymarket"
              className="w-full rounded-xl border border-line bg-paper px-3 py-2 text-xs text-ink"
            />
          </label>
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-rose-maple py-2.5 text-xs font-semibold text-white hover:opacity-95 disabled:opacity-50"
          >
            {loading ? "Parsing & Matching..." : "Parse, Pin & Embed Video"}
          </button>
        </form>

        {resultMsg && (
          <div className="rounded-xl bg-paper border border-line p-3 text-xs font-medium text-ink">
            {resultMsg}
          </div>
        )}

        {/* 1-Tap iOS Share-Sheet Shortcut Recipe */}
        <div className="rounded-xl border border-line bg-paper/80 p-3.5 space-y-1.5 text-[11px]">
          <div className="font-bold text-ink">
            iPhone 1-Tap Share-Sheet Shortcut (Rodeo / Corner workflow)
          </div>
          <p className="text-muted leading-relaxed">
            In Apple Shortcuts: create a shortcut enabled for &ldquo;Show in Share Sheet (URLs)&rdquo; with 1 action: <strong>Get Contents of URL</strong> (Method: <code>POST</code>, JSON body <code>&#123;&quot;url&quot;: Shortcut Input&#125;</code>) pointed at <code>https://your-vercel-app.vercel.app/api/parse-social</code>. Then share any TikTok or IG Reel straight to your Sydney map while scrolling.
          </p>
        </div>
      </div>
    </div>
  );
}
