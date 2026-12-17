"use client";

import { BrandLogo } from "./BrandLogo";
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
import { PrivateSupport } from "./PrivateSupport";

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
  const wasOpenRef = useRef(false);
  const handleDirtyRef = useRef(false);
  const submitAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      submitAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!open) {
      wasOpenRef.current = false;
      handleDirtyRef.current = false;
      submitAbortRef.current?.abort();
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

    if (!wasOpenRef.current) {
      wasOpenRef.current = true;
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
    } else if (!handleDirtyRef.current && user?.handle) {
      setAuthorHandle(user.handle);
    }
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

    submitAbortRef.current?.abort();
    const controller = new AbortController();
    submitAbortRef.current = controller;

    try {
      const resp = await fetch("/api/feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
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

      if (!mountedRef.current || controller.signal.aborted) return;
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
    } catch (err) {
      if ((err as Error)?.name === "AbortError" || controller.signal.aborted || !mountedRef.current) {
        return;
      }
      setErrorMsg("We couldn’t confirm receipt. Your report may already be public. You can close this form without sending again.");
    } finally {
      if (mountedRef.current && submitAbortRef.current === controller) {
        setBusy(false);
      }
    }
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      ariaLabel="Send Feedback"
      ariaLabelledBy="feedback-modal-heading"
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
              <BrandLogo size="sm" />
              <h2
                id="feedback-modal-heading"
                className="font-display text-lg font-bold text-ink mt-0.5"
              >
                Send Feedback · {cfg.name}
              </h2>
              {!result && (
                <p id="feedback-public" className="mt-1 text-sm font-bold text-accent-ink">
                  Your report and optional handle may be public on GitHub.
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={handleClose}
              disabled={busy}
              aria-label="Close"
              className="h-11 w-11 shrink-0 inline-flex items-center justify-center rounded-full border border-line-strong bg-surface text-lg leading-none text-ink cursor-pointer touch-manipulation hover:bg-subtle active:scale-95 disabled:opacity-50"
            >
              ×
            </button>
          </div>

          <div
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-6 space-y-4 [-webkit-overflow-scrolling:touch]"
          >
            {result ? (
              <div
                role="status"
                aria-live="polite"
                className="rounded-2xl border border-matcha-border bg-matcha-soft p-4 space-y-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="rounded-full bg-matcha text-white px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase">
                    {result.mode === "pr_opened" ? "PR Opened" : "Queued"}
                  </span>
                  <span className="font-mono text-[11px] text-matcha-ink">
                    {result.feedbackKey}
                  </span>
                </div>
                <p className="text-sm font-bold text-ink">
                  {result.mode === "pr_opened"
                    ? `Pull Request${result.prNumber ? ` #${result.prNumber}` : ""} opened for review`
                    : "Feedback queued for review"}
                </p>
                <p className="text-xs text-ink-2 leading-relaxed">
                  {result.mode === "pr_opened"
                    ? "Your report was published as a GitHub pull request."
                    : "Your report was saved for review. It may be published on GitHub."}
                </p>
                {result.prUrl && isSafeHttpUrl(result.prUrl) && (
                  <a
                    href={result.prUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[44px] sm:min-h-[36px] items-center gap-1.5 rounded-xl bg-ink px-3.5 py-2 text-xs font-semibold text-white hover:bg-ink-2"
                  >
                    View GitHub PR #{result.prNumber ?? ""} ↗
                  </a>
                )}
                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleResetForAnother}
                    className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line-strong bg-surface px-3.5 py-2 text-xs font-semibold text-ink hover:border-ink"
                  >
                    Send Another
                  </button>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-4 py-2 text-xs font-semibold text-white hover:bg-ink-2"
                  >
                    Done
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmit} aria-labelledby="feedback-modal-heading" aria-describedby="feedback-public feedback-stop" className="space-y-3.5">
                <section aria-labelledby="feedback-help" className="space-y-2 rounded-xl border border-line-strong bg-subtle p-3 text-sm text-ink">
                  <h3 id="feedback-help" className="font-bold">Need private help or data deletion?</h3>
                  <p id="feedback-stop">
                    Close this form without submitting. This form, GitHub issues and public X posts
                    are unsuitable for confidential complaints or deletion requests.
                  </p>
                  <PrivateSupport />
                  <button
                    type="button"
                    onClick={handleClose}
                    disabled={busy}
                    className="min-h-11 rounded-xl border border-line-strong bg-surface px-3 font-semibold hover:border-ink disabled:opacity-50"
                  >
                    Close without sending
                  </button>
                </section>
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
                  <div role="group" aria-label="Category" className="flex flex-wrap gap-1.5">
                    {FEEDBACK_CATEGORIES.map((cat) => {
                      const active = category === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setCategory(cat)}
                          className={`min-h-[44px] sm:min-h-[36px] rounded-full px-3 py-1.5 text-xs font-semibold border transition cursor-pointer ${
                            active
                              ? "bg-ink border-ink text-white"
                              : "bg-subtle border-line-strong text-ink hover:border-ink"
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
                      className="min-h-[44px] sm:min-h-[36px] text-[11px] font-semibold text-muted hover:text-ink shrink-0"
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
                        aria-pressed={rating === n}
                        aria-label={`Rate experience ${n} out of 5`}
                        onClick={() =>
                          setRating((prev) => (prev === n ? undefined : n))
                        }
                        className={`min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] inline-flex items-center justify-center rounded-lg font-mono text-xs font-bold border ${
                          rating === n
                            ? "bg-accent border-accent text-white"
                            : "bg-surface border-line-strong text-ink hover:border-ink"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                </div>

                <p id="feedback-sensitive" className="text-sm text-ink">
                  Report bugs or venue updates here. Leave out personal details, guest links, passwords and codes.
                </p>
                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">Summary *</span>
                  <input
                    aria-describedby="feedback-public feedback-sensitive"
                    type="text"
                    required
                    minLength={4}
                    maxLength={120}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={FEEDBACK_CATEGORY_META[category].placeholderTitle}
                    className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                  />
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="font-semibold text-ink">Details *</span>
                  <textarea
                    aria-describedby="feedback-public feedback-sensitive"
                    required
                    minLength={10}
                    maxLength={2000}
                    rows={4}
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    placeholder="What happened, what felt confusing, or what should we change?"
                    className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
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
                      aria-describedby="feedback-public"
                      value={authorHandle}
                      onChange={(e) => {
                        handleDirtyRef.current = true;
                        setAuthorHandle(e.target.value);
                      }}
                      placeholder="@yourhandle"
                      className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                    />
                  </label>

                  <label className="block space-y-1 text-xs">
                    <span className="font-semibold text-ink">
                      Private Contact (optional)
                    </span>
                    <input
                      type="text"
                      maxLength={160}
                      aria-describedby="feedback-contact-help"
                      value={privateContact}
                      onChange={(e) => setPrivateContact(e.target.value)}
                      placeholder="Email for a possible reply"
                      className="w-full rounded-xl border border-line-strong bg-subtle px-3 py-2 text-base sm:text-xs text-ink"
                    />
                  </label>
                </div>

                <p id="feedback-contact-help" className="text-sm text-ink">
                  Only the Private Contact field stays off GitHub. Adding an email does not make
                  your report private or guarantee a reply.
                </p>

                {errorMsg && (
                  <p
                    role="alert"
                    aria-live="assertive"
                    className="text-xs font-semibold text-accent-ink bg-accent-soft border border-accent/25 rounded-xl px-3 py-2"
                  >
                    {errorMsg}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <span id="feedback-check" className="text-sm font-semibold text-ink">
                    Check that your report is safe to publish. Clear your handle to leave it out.
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleClose}
                      disabled={busy}
                      className="btn-press min-h-[44px] sm:min-h-[36px] cursor-pointer touch-manipulation rounded-xl border border-line-strong bg-surface px-4 py-2 text-xs font-semibold text-ink disabled:opacity-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      aria-describedby="feedback-public feedback-check"
                      disabled={busy}
                      className="btn-press min-h-[44px] sm:min-h-[36px] cursor-pointer touch-manipulation rounded-xl bg-accent px-5 py-2 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
                    >
                      {busy ? "Submitting…" : "Submit Feedback"}
                    </button>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3 text-xs text-ink">
                  Public updates on X
                  <OfficialXLink variant="subtle" size="xs" />
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </ModalShell>
  );
}
