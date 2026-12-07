"use client";

import React, { useEffect, useMemo, useState } from "react";
import type { SpotVoteChoice, UserListItem, Venue } from "@/lib/types";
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
      layer="modal"
      placement="bottom-sheet"
      backdropClassName="bg-black/75 sm:backdrop-blur-[3px]"
    >
      {({ maxCardHeight, handleClose }) => (
        <div
          style={
            maxCardHeight ? { maxHeight: `${maxCardHeight}px` } : undefined
          }
          className="anim-modal-fade relative z-10 flex w-full sm:max-w-lg max-h-[88dvh] flex-col overflow-hidden rounded-t-3xl sm:rounded-2xl border border-white/10 bg-[#0d0d10] text-white shadow-2xl"
        >
          <div className="shrink-0 flex items-start justify-between gap-3 px-5 pt-5 pb-3 sm:px-6 sm:pt-6">
            <div>
              <span className="font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                Collaborative Group List · {totalSpots} spots
              </span>
              <h2 className="font-display text-lg font-bold text-white mt-0.5">
                {list.title}
              </h2>
              <p className="text-xs text-white/60 mt-0.5">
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
                      className="rounded-xl bg-emerald-500 px-3 py-1.5 text-[11px] font-bold text-black hover:bg-emerald-400 transition"
                    >
                      Host Table at {topAtlasVenue.name}
                    </button>
                  )}
                  {pushEnabled ? (
                    <span className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 text-[10.5px] font-semibold text-emerald-200">
                      Push alerts active
                    </span>
                  ) : (
                    onEnablePushAlerts && (
                      <button
                        type="button"
                        onClick={() => void onEnablePushAlerts()}
                        className="rounded-xl border border-white/15 bg-white/5 px-2.5 py-1 text-[10.5px] font-semibold text-white/80 hover:bg-white/10"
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
              className="h-10 w-10 shrink-0 inline-flex items-center justify-center rounded-full border border-white/15 bg-white/5 text-white/80 cursor-pointer touch-manipulation hover:bg-white/10"
            >
              ×
            </button>
          </div>

          <div
            data-modal-scroll="true"
            className="flex-1 overflow-y-auto overscroll-contain touch-pan-y px-5 pb-5 sm:px-6 sm:pb-6 space-y-5 [-webkit-overflow-scrolling:touch]"
          >

        {/* Owner Collaboration Controls */}
        {isOwner && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-bold text-white">
                  Co-Editing Access
                </div>
                <p className="text-[11px] text-white/60">
                  {collaborative
                    ? "Anyone with your secret invite link can join and add/edit spots."
                    : "Paused — only you can edit right now."}
                </p>
              </div>
              <button
                type="button"
                disabled={busyAction !== null}
                onClick={() =>
                  void handleCollabAction(collaborative ? "disable" : "enable")
                }
                className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                  collaborative
                    ? "border border-amber-400/35 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
                    : "bg-emerald-500 text-black hover:bg-emerald-400"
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
              <div className="space-y-2 pt-2 border-t border-white/10">
                <div className="text-[11px] font-semibold text-white/75">
                  Secret Co-Editor Invite Link (max 25 editors)
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    readOnly
                    value={inviteLink}
                    aria-label="Collaborative invite link"
                    onFocus={(e) => e.currentTarget.select()}
                    className="flex-1 min-w-[200px] rounded-xl border border-white/15 bg-black/50 px-3 py-2 font-mono text-[11px] text-emerald-200"
                  />
                  <button
                    type="button"
                    onClick={() => void handleCopyInvite()}
                    className="rounded-xl bg-white px-3.5 py-2 text-xs font-bold text-black hover:bg-white/90"
                  >
                    Copy Link
                  </button>
                  <button
                    type="button"
                    disabled={busyAction !== null}
                    onClick={() => void handleCollabAction("rotate_invite")}
                    className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white/80 hover:bg-white/10 disabled:opacity-50"
                  >
                    {busyAction === "rotate_invite" ? "Rotating..." : "Rotate Link"}
                  </button>
                </div>
                <p className="text-[10.5px] text-white/45">
                  Rotating immediately invalidates older invite URLs without removing current co-editors.
                </p>
              </div>
            )}
          </div>
        )}

        {/* Group Spot Votes & Consensus */}
        {rankedSpots.length > 0 && (
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-white">
                  Group Voting &amp; Consensus ({rankedSpots.length})
                </div>
                <p className="text-[11px] text-white/60">
                  Vote Must-Go (+3), Maybe (+1), or Pass (-2) to bubble up the group&apos;s top pick.
                </p>
              </div>
            </div>

            <div className="space-y-2 max-h-72 overflow-y-auto pr-0.5">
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
                        ? "border-emerald-400/40 bg-emerald-500/[0.07]"
                        : "border-white/10 bg-black/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-xs font-bold text-white truncate">
                            {spot.name}
                          </span>
                          {isTopConsensus && (
                            <span className="rounded-full bg-emerald-500/20 border border-emerald-400/40 px-2 py-0.5 font-mono text-[9.5px] font-bold uppercase text-emerald-200">
                              #1 Top Pick
                            </span>
                          )}
                          {summary && (
                            <span className="font-mono text-[10px] text-white/65">
                              {summary.score >= 0 ? `+${summary.score}` : summary.score} pts ·{" "}
                              {summary.mustGo} must · {summary.maybe} maybe · {summary.pass} pass
                            </span>
                          )}
                        </div>
                        <div className="text-[10.5px] text-white/50 truncate">
                          {spot.sub}
                        </div>
                      </div>
                      {onHostTableFromList && spot.venue && (
                        <button
                          type="button"
                          onClick={() => onHostTableFromList(list, spot.venue)}
                          className="shrink-0 rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2 py-1 text-[10.5px] font-semibold text-emerald-200 hover:bg-emerald-500/25"
                        >
                          Host Here
                        </button>
                      )}
                    </div>

                    {canEdit && onVoteSpot && (
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ["must_go", "Must-Go", "bg-emerald-500 text-black border-emerald-400"],
                            ["maybe", "Maybe", "bg-amber-400 text-black border-amber-300"],
                            ["pass", "Pass", "bg-rose-500 text-white border-rose-400"]
                          ] as const
                        ).map(([choice, label, activeCls]) => {
                          const active = myVote === choice;
                          return (
                            <button
                              key={choice}
                              type="button"
                              disabled={busyAction !== null}
                              onClick={() =>
                                void submitVote(active ? null : choice)
                              }
                              className={`rounded-lg border px-2.5 py-1 text-[10.5px] font-bold transition disabled:opacity-50 ${
                                active
                                  ? activeCls
                                  : "border-white/15 bg-white/5 text-white/75 hover:bg-white/10"
                              }`}
                            >
                              {label}
                            </button>
                          );
                        })}
                        <button
                          type="button"
                          onClick={() =>
                            setEditingNoteKey((cur) =>
                              cur === spot.key ? null : spot.key
                            )
                          }
                          className="rounded-lg border border-white/15 bg-white/5 px-2 py-1 text-[10.5px] font-semibold text-white/65 hover:text-white"
                        >
                          {summary?.myNote || showNoteInput ? "Edit note" : "+ 1-line note"}
                        </button>
                      </div>
                    )}

                    {showNoteInput && canEdit && onVoteSpot && (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          maxLength={120}
                          value={draft}
                          onChange={(e) =>
                            setNoteDrafts((prev) => ({
                              ...prev,
                              [spot.key]: e.target.value
                            }))
                          }
                          placeholder="Why this spot? (e.g. Great for 6 people)"
                          className="flex-1 rounded-lg border border-white/15 bg-black/60 px-2.5 py-1.5 text-[11px] text-white placeholder:text-white/35"
                        />
                        <button
                          type="button"
                          disabled={busyAction !== null}
                          onClick={async () => {
                            await submitVote(myVote ?? "must_go", draft.trim());
                            setEditingNoteKey(null);
                          }}
                          className="rounded-lg bg-white px-2.5 py-1.5 text-[11px] font-bold text-black hover:bg-white/90 disabled:opacity-50"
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
                            className="rounded-lg border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10.5px] text-white/75"
                          >
                            <span className="font-semibold text-white/90">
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
          <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-xs font-bold text-white">
                  Quick-Add Spot to Shared List
                </div>
                <p className="text-[11px] text-white/60">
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
                  className="rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-semibold text-white/85 hover:bg-white/10"
                >
                  Open Full Editor
                </button>
              )}
            </div>

            <input
              type="search"
              value={spotQuery}
              onChange={(e) => setSpotQuery(e.target.value)}
              placeholder="Search Atlas spots by name, suburb, or cuisine..."
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white placeholder:text-white/40"
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-44 overflow-y-auto">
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
                  className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/40 px-3 py-2 text-left hover:border-emerald-400/50 hover:bg-emerald-500/10 disabled:opacity-50"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-white truncate">
                      {v.name}
                    </div>
                    <div className="text-[10.5px] text-white/50 truncate">
                      {v.cuisine} · {v.neighborhood}
                    </div>
                  </div>
                  <span className="shrink-0 text-[11px] font-bold text-emerald-300">
                    {busyAction === `add:${v.id}` ? "..." : "+ Add"}
                  </span>
                </button>
              ))}
              {availableSpots.length === 0 && (
                <div className="col-span-full text-xs text-white/50 py-2">
                  No matching un-added Atlas spots found.
                </div>
              )}
            </div>
          </div>
        )}

        {/* Co-Editors Roster */}
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="font-mono text-[10.5px] font-bold uppercase tracking-wider text-white/60">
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
                className="rounded-lg border border-rose-400/35 bg-rose-500/10 px-2.5 py-1 text-[11px] font-semibold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
              >
                {busyAction === "leave" ? "Leaving..." : "Leave List"}
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs">
              <div>
                <span className="font-semibold text-white">{list.authorName}</span>{" "}
                <span className="text-white/50">{list.authorHandle}</span>
              </div>
              <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold uppercase text-white/80">
                Owner
              </span>
            </div>

            {collaborators.map((c) => (
              <div
                key={c.id ?? c.handle}
                className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2 text-xs gap-2"
              >
                <div className="min-w-0">
                  <span className="font-semibold text-white">{c.displayName}</span>{" "}
                  <span className="text-white/50">{c.handle}</span>
                  <span className="text-[10px] text-white/40 ml-1.5">
                    · Joined {c.joinedAtLabel}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="rounded-full bg-emerald-500/15 border border-emerald-400/30 px-2 py-0.5 text-[10px] font-bold uppercase text-emerald-200">
                    Co-Editor
                  </span>
                  {isOwner && (
                    <button
                      type="button"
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
                      className="text-[11px] font-semibold text-rose-300 hover:underline disabled:opacity-50"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            ))}

            {collaborators.length === 0 && (
              <p className="text-xs text-white/45 px-1">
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
