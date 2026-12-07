"use client";

import React, { useEffect, useRef, useState } from "react";
import { CITY_CONFIGS, type CitySlug } from "@/lib/cities";
import {
  detectInAppBrowser,
  FEEDBACK_CATEGORIES,
  FEEDBACK_CATEGORY_META,
  type FeedbackCategory
} from "@/lib/feedback";
import type { UserProfile } from "@/lib/types";
import { isSafeHttpUrl } from "@/lib/url-safety";
import { ModalShell } from "./ModalShell";
import { OfficialXLink } from "./OfficialXLink";

export interface FeedbackPrefill {
  category?: FeedbackCategory;
  rating?: number;
  title?: string;
  details?: string;
  venueId?: string;
  venueName?: string;
}

export interface FeedbackSubmissionResult {
  mode: "pr_opened" | "queued";
  feedbackKey: string;
  category: FeedbackCategory;
  prNumber?: number;
  prUrl?: string;
}

export function FeedbackModal({
  open,
  onClose,
  city = "sydney",
  activeTab = "timeline",
  user,
  prefill,
  onSubmitted
}: {
  open: boolean;
  onClose: () => void;
  city?: CitySlug;
  activeTab?: string;
  user?: UserProfile | null;
  prefill?: FeedbackPrefill | null;
  onSubmitted?: (result: FeedbackSubmissionResult) => void;
}) {
  const cfg = CITY_CONFIGS[city];
  const [category, setCategory] = useState<FeedbackCategory>("bug");
  const [rating, setRating] = useState<number | undefined>(undefined);
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [venueId, setVenueId] = useState<string | undefined>(undefined);
  const [venueName, setVenueName] = useState<string | undefined>(undefined);
  const [authorHandle, setAuthorHandle] = useState("");
  const [privateContact, setPrivateContact] = useState("");
  const [website, setWebsite] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [result, setResult] = useState<FeedbackSubmissionResult | null>(null);
  const openedAtRef = useRef<number>(Date.now());

  useEffect(() => {
    if (!open) {
      setCategory("bug");
      setRating(undefined);
      setTitle("");
      setDetails("");
      setVenueId(undefined);
      setVenueName(undefined);
      setAuthorHandle("");
      setPrivateContact("");
      setWebsite("");
      setBusy(false);
      setErrorMsg(null);
      setResult(null);
      return;
    }

    openedAtRef.current = Date.now();
    setCategory(prefill?.category ?? "bug");
    setRating(
      prefill?.rating && prefill.rating >= 1 && prefill.rating <= 5
        ? prefill.rating
        : undefined
    );
    setTitle(prefill?.title ?? "");
    setDetails(prefill?.details ?? "");
    setVenueId(prefill?.venueId);
    setVenueName(prefill?.venueName);
    setAuthorHandle(user?.handle ?? "");
    setPrivateContact("");
    setWebsite("");
    setErrorMsg(null);
    setResult(null);
  }, [open, prefill, user?.handle]);

  const handleResetForAnother = () => {
    openedAtRef.current = Date.now();
    setCategory("bug");
    setRating(undefined);
    setTitle("");
    setDetails("");
    setVenueId(undefined);
    setVenueName(undefined);
    setErrorMsg(null);
    setResult(null);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmedTitle = title.trim();
    const trimmedDetails = details.trim();
    if (trimmedTitle.length < 4) {
      setErrorMsg("Please enter a short summary (at least 4 characters).");
      return;
    }
    if (trimmedDetails.length < 10) {
      setErrorMsg("Please include a few details (at least 10 characters).");
      return;
    }

    setBusy(true);
    setErrorMsg(null);

    const viewport: "mobile" | "desktop" =
      typeof window !== "undefined" && window.innerWidth < 768
        ? "mobile"
        : "desktop";
    const inAppBrowser =
      typeof navigator !== "undefined"
        ? detectInAppBrowser(navigator.userAgent || "")
        : "none";
    const pagePath =
      typeof window !== "undefined"
        ? `${window.location.pathname}${window.location.search}`.slice(0, 160)
        : "/";

    try {
      const resp = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          category,
          ...(rating !== undefined ? { rating } : {}),
          title: trimmedTitle,
          details: trimmedDetails,
          city,
          activeTab,
          pagePath,
          ...(venueId ? { venueId } : {}),
          ...(venueName ? { venueName } : {}),
          viewport,
          inAppBrowser,
          ...(authorHandle.trim() ? { authorHandle: authorHandle.trim() } : {}),
          ...(privateContact.trim()
            ? { privateContact: privateContact.trim() }
            : {}),
          ...(website ? { website } : {}),
          openedAtMs: openedAtRef.current
        })
      });

      const data = (await resp.json().catch(() => ({}))) as {
        ok?: boolean;
        mode?: "pr_opened" | "queued";
        feedbackKey?: string;
        prNumber?: number;
        prUrl?: string;
        error?: string;
      };

      if (!resp.ok || !data.ok || !data.feedbackKey) {
        setErrorMsg(
          data.error || "Could not submit feedback right now. Please try again."
        );
        return;
      }

      const submission: FeedbackSubmissionResult = {
        mode: data.mode === "pr_opened" ? "pr_opened" : "queued",
        feedbackKey: data.feedbackKey,
        category,
        ...(typeof data.prNumber === "number" ? { prNumber: data.prNumber } : {}),
        ...(typeof data.prUrl === "string" && isSafeHttpUrl(data.prUrl)
          ? { prUrl: data.prUrl }
          : {})
      };
      setResult(submission);
      onSubmitted?.(submission);
    } catch {
      setErrorMsg("Network error sending feedback. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      ariaLabel="Send Feedback"
      layer="priority"
      placement="center"
      dismissDisabled={busy}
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
              <span className="font-display text-lg font-bold tracking-tight text-ink">
                wheresgood<span className="text-accent">.food</span>
              </span>
              <h2 className="font-display text-lg font-bold text-ink mt-0.5">
                Send Feedback · {cfg.name}
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Report a bug, wrong hours, missing spot, or UX friction. Filed as a review PR for the maintainer.
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <OfficialXLink variant="subtle" size="xs" />
                <span className="text-[11px] text-muted">
                  or tag us directly on X
                </span>
              </div>
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close"
              className="h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full border border-line bg-surface text-lg leading-none text-ink cursor-pointer touch-manipulation hover:bg-subtle active:scale-95"
            >
              ×
            </button>
          </div>

          <div
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-5 sm:px-6 sm:pb-6 space-y-4 [-webkit-overflow-scrolling:touch]"
          >
            {result ? (
              <div className="rounded-2xl border border-matcha-border bg-matcha-soft p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-matcha text-white px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                    {result.mode === "pr_opened" ? "PR Opened" : "Queued"}
                  </span>
                  <span className="font-mono text-[11px] text-matcha-ink">
                    {result.feedbackKey}
                  </span>
                </div>
                <p className="text-sm font-bold text-ink">
                  {result.mode === "pr_opened" && result.prNumber
                    ? `Pull Request #${result.prNumber} opened for review`
                    : "Feedback logged — review PR & maintainer alert queued"}
                </p>
                <p className="text-xs text-ink-2 leading-relaxed">
                  {result.mode === "pr_opened"
                    ? "Your sanitized report has been filed directly as a GitHub Pull Request and the maintainer has been alerted."
                    : "Your report is safely stored in Convex and queued for automated GitHub PR creation and maintainer review."}
                </p>
                {result.prUrl && isSafeHttpUrl(result.prUrl) && (
                  <a
                    href={result.prUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink-2"
                  >
                    View GitHub PR #{result.prNumber ?? ""} ↗
                  </a>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleResetForAnother}
                    className="btn-press rounded-xl border border-line bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
                  >
                    Send Another
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="btn-press rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="space-y-3.5">
                {/* Honeypot anti-spam field */}
                <input
                  type="text"
                  name="website"
                  value={website}
                  onChange={(e) => setWebsite(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="hidden"
                />

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-ink">
                    Category
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {FEEDBACK_CATEGORIES.map((cat) => {
                      const active = category === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategory(cat)}
                          className={`rounded-full px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                            active
                              ? "bg-ink border-ink text-white"
                              : "bg-subtle border-line text-ink hover:border-ink"
                          }`}
                        >
                          {FEEDBACK_CATEGORY_META[cat].label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {(venueName || venueId) && (
                  <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-subtle px-3 py-2 text-xs">
                    <span className="truncate text-ink font-medium">
                      Spot: <strong>{venueName || venueId}</strong>
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setVenueId(undefined);
                        setVenueName(undefined);
                      }}
                      className="text-[11px] font-semibold text-muted hover:text-ink shrink-0"
                    >
                      Remove
                    </button>
                  </div>
                )}

                <div className="flex items-center justify-between gap-2 flex-wrap rounded-xl border border-line bg-subtle px-3 py-2">
                  <span className="text-xs font-semibold text-ink">
                    Quick Experience Rating (optional)
                  </span>
                  <div className="flex gap-1" role="group" aria-label="Experience rating">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() =>
                          setRating((prev) => (prev === n ? undefined : n))
                        }
                        className={`w-7 h-7 rounded-lg font-mono text-xs font-bold border ${
                          rating === n
                            ? "bg-accent border-accent text-white"
                            : "bg-surface border-line text-ink hover:border-ink"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">Summary *</span>
                  <input
                    type="text"
                    required
                    minLength={4}
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={FEEDBACK_CATEGORY_META[category].placeholderTitle}
                    className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">Details *</span>
                  <textarea
                    required
                    minLength={10}
                    maxLength={2000}
                    rows={4}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="What happened, what felt confusing, or what should we change?"
                    className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-ink">
                      Public Handle (optional)
                    </span>
                    <input
                      type="text"
                      maxLength={40}
                      value={authorHandle}
                      onChange={(e) => setAuthorHandle(e.target.value)}
                      placeholder="@yourhandle"
                      className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                    />
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-ink">
                      Private Contact (optional · off PR)
                    </span>
                    <input
                      type="text"
                      maxLength={160}
                      value={privateContact}
                      onChange={(e) => setPrivateContact(e.target.value)}
                      placeholder="Email if you'd like a reply (never on GitHub)"
                      className="w-full rounded-xl border border-line bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                    />
                  </label>
                </div>

                {errorMsg && (
                  <p
                    role="alert"
                    className="text-xs font-semibold text-accent-ink bg-accent-soft border border-accent/25 rounded-xl px-3 py-2"
                  >
                    {errorMsg}
                  </p>
                )}

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-[11px] text-muted">
                    No account needed · files a review PR
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleClose}
                      className="btn-press cursor-pointer touch-manipulation rounded-xl border border-line bg-surface px-4 py-2 text-xs font-semibold text-ink"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={busy}
                      className="btn-press cursor-pointer touch-manipulation rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                    >
                      {busy ? "Filing PR..." : "Submit Feedback"}
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </ModalShell>
  );
}
