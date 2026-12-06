"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { BrandLogo } from "./BrandLogo";
import { isConvexConfigured } from "./ConvexClientProvider";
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
  const [pendingAutoSave, setPendingAutoSave] = useState<{
    venueId: string;
    venueName: string;
    embed: ShareMediaEmbed;
    meta: { sourceLink?: string; note?: string };
  } | null>(null);
  const [offlineFallback, setOfflineFallback] = useState(false);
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
    setPickerOpen(false);
    setPendingAutoSave(null);
    setOfflineFallback(false);
    setLoading(false);
    lastAutoParsedRef.current = null;
  }, [open]);

  useEffect(() => {
    if (!open || saveReady || !pendingAutoSave) return;
    const t = setTimeout(() => setOfflineFallback(true), 3500);
    return () => clearTimeout(t);
  }, [open, saveReady, pendingAutoSave]);

  const effectiveSaveReady = saveReady || offlineFallback;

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
    if (!open || !effectiveSaveReady || !pendingAutoSave) return;
    const item = pendingAutoSave;
    setPendingAutoSave(null);
    void commitSave(item.venueId, item.venueName, item.embed, item.meta);
  }, [open, effectiveSaveReady, pendingAutoSave, commitSave]);

  const runParse = useCallback(
    async (targetUrl: string, targetNote: string, targetTitle?: string) => {
      const cleanUrl = targetUrl.trim();
      const cleanNote = targetNote.trim();
      const cleanTitle = targetTitle?.trim() || "";
      if (!cleanUrl && !cleanNote && !cleanTitle) return;

      setLoading(true);
      setErrorMsg(null);
      setSavedVenue(null);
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
          if (effectiveSaveReady) {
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
          setPickerOpen(true);
        }
      } catch {
        setErrorMsg("Could not reach /api/parse-social.");
      } finally {
        setLoading(false);
      }
    },
    [effectiveSaveReady, commitSave]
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
      initialPayload.rawTitle
    );
  }, [open, initialPayload, runParse]);

  if (!open) return null;

  const handleParse = async (e: React.FormEvent) => {
    e.preventDefault();
    await runParse(url, note);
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

        {parsedData && !savedVenue && (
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

        {(pickerOpen || (parsedData && !savedVenue)) && venues.length > 0 && (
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
