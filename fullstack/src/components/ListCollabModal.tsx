"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import type { SpotVoteChoice, UserListItem, Venue } from "@/lib/types";
import { useBottomSheetDrag } from "@/hooks/useBottomSheetDrag";
import { ModalShell } from "./ModalShell";

export function ListCollabModal({
  open,
  onClose,
  list,
  venues,
  isSignedIn,
  onRequireAuth,
  onManageCollab,
  onRemoveCollaborator,
  onAddSpotToList,
  onVoteSpot,
  onHostTableFromList,
  pushEnabled,
  onEnablePushAlerts,
  onOpenFullEditor,
  onToast
}: {
  open: boolean;
  onClose: () => void;
  list: UserListItem | null;
  venues: Venue[];
  isSignedIn: boolean;
  onRequireAuth: () => void;
  onManageCollab: (args: {
    listId: string;
    action: "enable" | "disable" | "rotate_invite";
  }) => Promise<{ collaborative: boolean; inviteCode?: string } | void>;
  onRemoveCollaborator: (args: {
    listId: string;
    collaboratorId?: string;
    handle?: string;
  }) => Promise<boolean | void>;
  onAddSpotToList: (args: {
    listId: string;
    venueId: string;
  }) => Promise<boolean | void>;
  onVoteSpot?: (args: {
    listId: string;
    spotKey: string;
    vote: SpotVoteChoice | null;
    note?: string;
  }) => Promise<void>;
  onHostTableFromList?: (list: UserListItem, preferredVenue?: Venue) => void;
  pushEnabled?: boolean;
  onEnablePushAlerts?: () => Promise<void> | void;
  onOpenFullEditor?: (list: UserListItem) => void;
  onToast: (msg: string) => void;
}) {
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [spotQuery, setSpotQuery] = useState("");
  const [noteDrafts, setNoteDrafts] = useState<Record<string, string>>({});
  const [editingNoteKey, setEditingNoteKey] = useState<string | null>(null);
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [sheetEl, setSheetEl] = useState<HTMLDivElement | null>(null);
  const [grabberEl, setGrabberEl] = useState<HTMLDivElement | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => setIsMobileViewport(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  useBottomSheetDrag({
    enabled: open && Boolean(list) && isMobileViewport,
    sheetRef,
    sheetEl,
    scrollRef,
    dragEls: [grabberEl],
    onDismiss: onClose
  });

  useEffect(() => {
    if (!open) {
      setSpotQuery("");
      setBusyAction(null);
      setNoteDrafts({});
      setEditingNoteKey(null);
    }
  }, [open]);

  const venueById = useMemo(() => {
    const map = new Map<string, Venue>();
    for (const v of venues) map.set(v.id, v);
    return map;
  }, [venues]);

  const rankedSpots = useMemo(() => {
    if (!list) return [];
    const items: Array<{
      key: string;
      name: string;
      sub: string;
      venue?: Venue;
      order: number;
    }> = [];
    list.venueIds.forEach((vid, idx) => {
      const v = venueById.get(vid);
      items.push({
        key: vid,
        name: v?.name ?? vid,
        sub: v ? `${v.cuisine} · ${v.neighborhood}` : "Atlas spot",
        venue: v,
        order: idx
      });
    });
    const baseOffset = list.venueIds.length;
    (list.customPlaces ?? []).forEach((cp, idx) => {
      items.push({
        key: cp.id,
        name: cp.name,
        sub: cp.neighborhood ? `${cp.neighborhood} · Custom pin` : "Custom pin",
        venue: undefined,
        order: baseOffset + idx
      });
    });
    return items.sort((a, b) => {
      const sa = list.spotVotes?.[a.key]?.score ?? 0;
      const sb = list.spotVotes?.[b.key]?.score ?? 0;
      if (sb !== sa) return sb - sa;
      return a.order - b.order;
    });
  }, [list, venueById]);

  const topAtlasVenue = useMemo(() => {
    return rankedSpots.find((s) => Boolean(s.venue))?.venue;
  }, [rankedSpots]);

  const availableSpots = useMemo(() => {
    if (!list) return [];
    const existingSet = new Set(list.venueIds);
    const q = spotQuery.trim().toLowerCase();
    return venues
      .filter(
        (v) =>
          v.tier !== "hq" &&
          v.tier !== "precinct" &&
          v.business_status !== "CLOSED_PERMANENTLY" &&
          !existingSet.has(v.id) &&
          (!q ||
            v.name.toLowerCase().includes(q) ||
            v.neighborhood.toLowerCase().includes(q) ||
            v.cuisine.toLowerCase().includes(q))
      )
      .slice(0, 12);
  }, [list, venues, spotQuery]);

  if (!open || !list) return null;

  const isOwner =
    Boolean(list.isOwner) ||
    (!list.id.startsWith("seed-") && list.id.startsWith("list-"));
  const canEdit = Boolean(list.canEdit ?? isOwner);
  const collaborative = Boolean(list.collaborative);
  const collaborators = list.collaborators ?? [];
  const totalSpots = list.venueIds.length + (list.customPlaces?.length ?? 0);

  const origin =
    typeof window !== "undefined" ? window.location.origin : "https://wheresgood.food";
  const inviteLink =
    isOwner && list.inviteCode
      ? `${origin}/?list=${encodeURIComponent(list.id)}&join=${encodeURIComponent(list.inviteCode)}`
      : null;

  const handleCopyInvite = async () => {
    if (!inviteLink) return;
    try {
      await navigator.clipboard.writeText(inviteLink);
      onToast("Copied collaborative invite link");
    } catch {
      onToast(`Invite link: ${inviteLink}`);
    }
  };

  const handleCollabAction = async (
    action: "enable" | "disable" | "rotate_invite"
  ) => {
    if (!isSignedIn && !list.id.startsWith("list-")) {
      onRequireAuth();
      return;
    }
    setBusyAction(action);
    try {
      await onManageCollab({ listId: list.id, action });
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <ModalShell
      open={open && Boolean(list)}
      onClose={onClose}
      ariaLabel={`Collaborate on ${list.title}`}
      ariaLabelledBy="list-collab-modal-heading"
      layer="modal"
      placement="bottom-sheet"
      backdropClassName="bg-ink/55 dark:bg-black/75 sm:bg-ink/45 sm:dark:bg-black/75 sm:backdrop-blur-[3px]"
    >
      {({ maxCardHeight, handleClose }) => (
        <div
          ref={(el) => {
            sheetRef.current = el;
            setSheetEl(el);
          }}
          style={
            maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
          }
          className="anim-modal-fade relative z-10 flex w-full sm:max-w-lg max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-line bg-surface text-ink shadow-float"
        >
          <div
            ref={setGrabberEl}
            className="sm:hidden flex min-h-[44px] w-full shrink-0 items-center justify-center touch-none cursor-grab active:cursor-grabbing"
          >
            <span className="h-1 w-10 rounded-full bg-line-strong/60" />
          </div>
          <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-1 pb-3 sm:px-6 sm:pt-6">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-matcha-ink">
                Collaborative Group List · {totalSpots} spots
              </span>
              <h2
                id="list-collab-modal-heading"
                className="font-display text-lg font-bold text-ink mt-0.5"
              >
                {list.title}
              </h2>
              <p className="text-xs text-muted mt-0.5">
                Owned by {list.authorHandle}
                {list.lastEditedByHandle
                  ? ` · Last edited by ${list.lastEditedByHandle}${
                      list.lastEditedAtLabel ? ` (${list.lastEditedAtLabel})` : ""
                    }`
                  : ""}
              </p>
              {(onHostTableFromList || onEnablePushAlerts || pushEnabled) && (
                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                  {onHostTableFromList && topAtlasVenue && (
                    <button
                      type="button"
                      onClick={() => onHostTableFromList(list, topAtlasVenue)}
                      className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-matcha px-3 py-1.5 text-[11px] font-bold text-white hover:bg-matcha-hover transition"
                    >
                      Host Table at {topAtlasVenue.name}
                    </button>
                  )}
                  {pushEnabled ? (
                    <span className="rounded-xl border border-matcha-border bg-matcha-soft px-2.5 py-1 text-[10.5px] font-semibold text-matcha-ink">
                      Push alerts active
                    </span>
                  ) : (
                    onEnablePushAlerts && (
                      <button
                        type="button"
                        onClick={() => void onEnablePushAlerts()}
                        className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line-strong bg-subtle px-2.5 py-1 text-[10.5px] font-semibold text-ink hover:border-ink"
                      >
                        Enable co-edit push alerts
                      </button>
                    )
                  )}
                </div>
              )}
            </div>
            <button
              type="button"
              onClick={handleClose}
              aria-label="Close collaboration settings"
              className="btn-press min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] shrink-0 inline-flex items-center justify-center rounded-full border border-line-strong bg-subtle text-ink cursor-pointer touch-manipulation hover:border-ink"
            >
              ×
            </button>
          </div>

          <div
            ref={scrollRef}
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:px-6 sm:pb-6 space-y-5 [-webkit-overflow-scrolling:touch]"
          >

        {/* Owner Collaboration Controls */}
        {isOwner && (
          <div className="rounded-2xl border border-line bg-subtle p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-ink">
                  Co-Editing Access
                </div>
                <p className="text-[11px] text-muted">
                  {collaborative
                    ? "Anyone with your secret invite link can join and add/edit spots."
                    : "Paused — only you can edit right now."}
                </p>
              </div>
              <button
                type="button"
                aria-pressed={collaborative}
                disabled={busyAction !== null}
                onClick={() =>
                  void handleCollabAction(collaborative ? "disable" : "enable")
                }
                className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                  collaborative
                    ? "border border-honey-border bg-honey-soft text-honey-ink hover:border-honey"
                    : "bg-matcha text-white hover:bg-matcha-hover"
                }`}
              >
                {busyAction === "enable" || busyAction === "disable"
                  ? "Saving..."
                  : collaborative
                    ? "Pause Co-Editing"
                    : "Enable Co-Editing"}
              </button>
            </div>

            {collaborative && inviteLink && (
              <div className="space-y-2 pt-2 border-t border-line">
                <div className="text-[11px] font-semibold text-ink">
                  Secret Co-Editor Invite Link (max 25 editors)
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    readOnly
                    value={inviteLink}
                    aria-label="Collaborative invite link"
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 min-w-[200px] rounded-xl border border-line-strong bg-surface px-3 py-2 font-mono text-base sm:text-[11px] text-matcha-ink"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite()}
                    className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl bg-ink px-3.5 py-2 text-xs font-bold text-ink-fg hover:bg-ink-2"
                  >
                    Copy Link
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleCollabAction("rotate_invite")}
                    className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line-strong bg-surface px-3 py-2 text-xs font-semibold text-ink hover:border-ink disabled:opacity-50"
                  >
                    {busyAction === "rotate_invite" ? "Rotating..." : "Rotate Link"}
                  </button>
                </div>
                <p className="text-[10.5px] text-muted">
                  Rotating immediately invalidates older invite URLs without removing current co-editors.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Group Spot Votes & Consensus */}
        {rankedSpots.length > 0 && (
          <div className="rounded-2xl border border-line bg-subtle p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-ink">
                  Group Voting &amp; Consensus ({rankedSpots.length})
                </div>
                <p className="text-[11px] text-muted">
                  Vote Must-Go (+3), Maybe (+1), or Pass (-2) to bubble up the group&apos;s top pick.
                </p>
              </div>
            </div>

            <div
              data-modal-scroll="true"
              className="space-y-2 sm:max-h-72 sm:overflow-y-auto overscroll-contain touch-pan-y pr-0.5 [-webkit-overflow-scrolling:touch]"
            >
              {rankedSpots.map((spot, idx) => {
                const summary = list.spotVotes?.[spot.key];
                const myVote = summary?.myVote;
                const draft =
                  noteDrafts[spot.key] ?? summary?.myNote ?? "";
                const showNoteInput = editingNoteKey === spot.key;
                const isTopConsensus = idx === 0 && (summary?.score ?? 0) > 0;

                const submitVote = async (
                  choice: SpotVoteChoice | null,
                  explicitNote?: string
                ) => {
                  if (!onVoteSpot) return;
                  if (!isSignedIn && !list.id.startsWith("list-")) {
                    onRequireAuth();
                    return;
                  }
                  setBusyAction(`vote:${spot.key}`);
                  try {
                    const noteVal =
                      explicitNote !== undefined ? explicitNote : draft.trim();
                    await onVoteSpot({
                      listId: list.id,
                      spotKey: spot.key,
                      vote: choice,
                      ...(noteVal ? { note: noteVal } : {})
                    });
                    if (choice === null) setEditingNoteKey(null);
                  } finally {
                    setBusyAction(null);
                  }
                };

                return (
                  <div
                    key={spot.key}
                    className={`rounded-xl border p-3 space-y-2 ${
                      isTopConsensus
                        ? "border-matcha-border bg-matcha-soft/55"
                        : "border-line bg-surface"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-ink truncate">
                            {spot.name}
                          </span>
                          {isTopConsensus && (
                            <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase text-matcha-ink">
                              #1 Top Pick
                            </span>
                          )}
                          {summary && (
                            <span className="font-mono text-[10px] text-muted">
                              {summary.score >= 0 ? `+${summary.score}` : summary.score} pts ·{" "}
                              {summary.mustGo} must · {summary.maybe} maybe · {summary.pass} pass
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-muted truncate">
                          {spot.sub}
                        </div>
                      </div>
                      {onHostTableFromList && spot.venue && (
                        <button
                          type="button"
                          onClick={() => onHostTableFromList(list, spot.venue)}
                          className="btn-press min-h-[44px] sm:min-h-[36px] shrink-0 rounded-lg border border-matcha-border bg-matcha-soft px-2.5 py-1 text-[10.5px] font-semibold text-matcha-ink hover:border-matcha"
                        >
                          Host Here
                        </button>
                      )}
                    </div>

                    {canEdit && onVoteSpot && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ["must_go", "Must-Go", "bg-matcha text-white border-matcha"],
                            ["maybe", "Maybe", "bg-honey text-white border-honey"],
                            ["pass", "Pass", "bg-closed text-white border-closed"]
                          ] as const
                        ).map(([choice, label, activeCls]) => {
                          const active = myVote === choice;
                          return (
                            <button
                              key={choice}
                              type="button"
                              aria-pressed={active}
                              disabled={busyAction !== null}
                              onClick={() =>
                                void submitVote(active ? null : choice)
                              }
                              className={`btn-press min-h-[44px] sm:min-h-[36px] rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition disabled:opacity-50 ${
                                active
                                  ? activeCls
                                  : "border-line-strong bg-subtle text-ink hover:border-ink"
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          aria-expanded={showNoteInput}
                          onClick={() =>
                            setEditingNoteKey((cur) =>
                              cur === spot.key ? null : spot.key
                            )
                          }
                          className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg border border-line-strong bg-subtle px-2.5 py-1 text-[10.5px] font-semibold text-muted hover:text-ink"
                        >
                          {summary?.myNote || showNoteInput ? "Edit note" : "+ 1-line note"}
                        </button>
                      </div>
                    )}

                    {showNoteInput && canEdit && onVoteSpot && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={120}
                          value={draft}
                          aria-label={`Note for ${spot.name}`}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [spot.key]: e.target.value
                            }))
                          }
                          placeholder="Why this spot? (e.g. Great for 6 people)"
                          className="flex-1 min-w-0 rounded-lg border border-line-strong bg-subtle px-2.5 py-1.5 text-base sm:text-[11px] text-ink placeholder:text-muted"
                        />
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={async () => {
                            await submitVote(myVote ?? "must_go", draft.trim());
                            setEditingNoteKey(null);
                          }}
                          className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg bg-accent px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-accent-hover disabled:opacity-50"
                        >
                          Save
                        </button>
                      </div>
                    )}

                    {summary && (summary.notes?.length ?? 0) > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {(summary.notes ?? []).slice(0, 3).map((n, nIdx) => (
                          <span
                            key={`${n.handle}-${nIdx}`}
                            className="rounded-lg border border-line bg-subtle px-2 py-0.5 text-[10.5px] text-muted"
                          >
                            <span className="font-semibold text-ink">
                              {n.handle}
                            </span>
                            : {n.note}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Quick-Add Spot (for Owner or Joined Co-Editor) */}
        {canEdit && (
          <div className="rounded-2xl border border-line bg-subtle p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-ink">
                  Quick-Add Spot to Shared List
                </div>
                <p className="text-[11px] text-muted">
                  Add a spot immediately for everyone in this list.
                </p>
              </div>
              {onOpenFullEditor && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenFullEditor(list);
                  }}
                  className="btn-press min-h-[44px] sm:min-h-[36px] rounded-xl border border-line-strong bg-surface px-2.5 py-1.5 text-[11px] font-semibold text-ink hover:border-ink"
                >
                  Open Full Editor
                </button>
              )}
            </div>

            <input
              type="search"
              value={spotQuery}
              aria-label="Search Atlas spots to add to shared list"
              onChange={(e) => setSpotQuery(e.target.value)}
              placeholder="Search Atlas spots by name, suburb, or cuisine..."
              className="w-full rounded-xl border border-line-strong bg-surface px-3 py-2 text-base sm:text-xs text-ink placeholder:text-muted"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:max-h-44 sm:overflow-y-auto sm:overscroll-contain">
              {availableSpots.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  disabled={busyAction !== null}
                  onClick={async () => {
                    if (!isSignedIn && !list.id.startsWith("list-")) {
                      onRequireAuth();
                      return;
                    }
                    setBusyAction(`add:${v.id}`);
                    try {
                      await onAddSpotToList({ listId: list.id, venueId: v.id });
                    } finally {
                      setBusyAction(null);
                    }
                  }}
                  className="btn-press min-h-[44px] flex items-center justify-between gap-2 rounded-xl border border-line-strong bg-surface px-3 py-2 text-left hover:border-matcha hover:bg-matcha-soft/50 disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-ink truncate">
                      {v.name}
                    </div>
                    <div className="text-[10.5px] text-muted truncate">
                      {v.cuisine} · {v.neighborhood}
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] font-bold text-matcha-ink">
                    {busyAction === `add:${v.id}` ? "..." : "+ Add"}
                  </span>
                </button>
              ))}
              {availableSpots.length === 0 && (
                <div className="col-span-full text-xs text-muted py-2">
                  No matching un-added Atlas spots found.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Co-Editors Roster */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-muted">
              Editors ({collaborators.length + 1})
            </span>
            {list.isCollaborator && !isOwner && (
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={async () => {
                  setBusyAction("leave");
                  try {
                    await onRemoveCollaborator({ listId: list.id });
                    onClose();
                  } finally {
                    setBusyAction(null);
                  }
                }}
                className="btn-press min-h-[44px] sm:min-h-[36px] rounded-lg border border-closed-border bg-closed-soft px-2.5 py-1 text-[11px] font-semibold text-closed-ink hover:border-closed disabled:opacity-50"
              >
                {busyAction === "leave" ? "Leaving..." : "Leave List"}
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between rounded-xl border border-line bg-subtle px-3 py-2 text-xs">
              <div>
                <span className="font-semibold text-ink">{list.authorName}</span>{" "}
                <span className="text-muted">{list.authorHandle}</span>
              </div>
              <span className="rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-bold uppercase text-ink">
                Owner
              </span>
            </div>

            {collaborators.map((c) => (
              <div
                key={c.id ?? c.handle}
                className="flex items-center justify-between rounded-xl border border-line bg-subtle px-3 py-2 text-xs gap-2"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-ink">{c.displayName}</span>{" "}
                  <span className="text-muted">{c.handle}</span>
                  <span className="text-[10px] text-muted ml-1.5">
                    · Joined {c.joinedAtLabel}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="rounded-full bg-matcha-soft border border-matcha-border px-2 py-0.5 text-[10px] font-bold uppercase text-matcha-ink">
                    Co-Editor
                  </span>
                  {isOwner && (
                    <button
                      type="button"
                      aria-label={`Remove ${c.displayName}`}
                      disabled={busyAction !== null}
                      onClick={async () => {
                        setBusyAction(`kick:${c.id ?? c.handle}`);
                        try {
                          await onRemoveCollaborator({
                            listId: list.id,
                            ...(c.id ? { collaboratorId: c.id } : {}),
                            handle: c.handle
                          });
                        } finally {
                          setBusyAction(null);
                        }
                      }}
                      className="min-h-[44px] sm:min-h-[36px] text-[11px] font-semibold text-closed-ink hover:underline disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}

            {collaborators.length === 0 && (
              <p className="text-xs text-muted px-1">
                No co-editors have joined yet. Share the invite link above to plan together!
              </p>
            )}
          </div>
        </div>
          </div>
        </div>
      )}
    </ModalShell>
  );
}
