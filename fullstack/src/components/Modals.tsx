"use client";

import React, { useState } from "react";
import { getSupabaseBrowserClient, isSupabaseConfigured } from "@/lib/supabase/client";
import type { UserProfile, VenueInstagramReel, VenueTikTokVideo } from "@/lib/types";

export function AuthModal({
  open,
  onClose,
  user,
  onLocalSignIn,
  onSignOut
}: {
  open: boolean;
  onClose: () => void;
  user: UserProfile | null;
  onLocalSignIn: (profile: UserProfile) => void;
  onSignOut: () => void;
}) {
  const [email, setEmail] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  if (!open) return null;

  const cloudReady = isSupabaseConfigured();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setStatusMsg(null);

    const supabase = getSupabaseBrowserClient();
    if (supabase) {
      const { error } = await supabase.auth.signInWithOtp({
        email: email.trim(),
        options: {
          data: {
            full_name: displayName.trim() || email.split("@")[0]
          }
        }
      });
      setLoading(false);
      if (error) {
        setStatusMsg(error.message);
      } else {
        setStatusMsg(
          "Magic sign-in link sent to your email. Open it on any device to sync your Saved Places, RSVPs, and Snapshots."
        );
      }
      return;
    }

    // Local device profile fallback when Supabase env vars are not yet set
    const fallbackName = displayName.trim() || email.split("@")[0];
    onLocalSignIn({
      id: `local-${email.trim().toLowerCase()}`,
      email: email.trim(),
      displayName: fallbackName,
      handle: `@${fallbackName.toLowerCase().replace(/[^a-z0-9]/g, "")}`
    });
    setLoading(false);
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Account sign in"
    >
      <div
        className="w-full max-w-md rounded-2xl border border-line bg-white p-6 shadow-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between">
          <div>
            <span className="font-script text-2xl text-rose-maple">sydney table</span>
            <h2 className="text-lg font-bold text-ink">
              {user ? "Your Synced Account" : "Sign In & Sync Across Devices"}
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
            ? "Supabase Cloud Sync is active. Saved Places, Meetups, RSVPs, and Snapshots sync automatically across phone & laptop."
            : "Preview Mode: Add NEXT_PUBLIC_SUPABASE_URL & ANON_KEY in Vercel/.env.local to activate cross-device Supabase Auth sync."}
        </div>

        {user ? (
          <div className="space-y-3">
            <div className="rounded-xl border border-line bg-paper p-3.5 text-xs">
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
              className="w-full rounded-xl border border-line py-2.5 text-xs font-semibold text-ink hover:bg-paper"
            >
              Sign Out
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-3">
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
            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-ink py-2.5 text-xs font-semibold text-white hover:bg-black disabled:opacity-50"
            >
              {loading
                ? "Sending..."
                : cloudReady
                  ? "Send Magic Sign-In Link"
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
