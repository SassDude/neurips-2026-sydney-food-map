export const PENDING_RSVP_STORAGE_KEY = "wg_pending_rsvp_v1";
export const PENDING_RSVP_TTL_MS = 15 * 60_000;

const MEETUP_ID_RE = /^[A-Za-z0-9_-]{1,100}$/;

export interface PendingRsvpIntent {
  meetupId: string;
  status: "going" | "interested";
  createdAt: number;
}

function isValidPendingRsvpShape(raw: unknown): raw is PendingRsvpIntent {
  if (!raw || typeof raw !== "object") return false;
  const candidate = raw as Record<string, unknown>;
  return (
    typeof candidate.meetupId === "string" &&
    MEETUP_ID_RE.test(candidate.meetupId) &&
    (candidate.status === "going" || candidate.status === "interested") &&
    typeof candidate.createdAt === "number" &&
    Number.isFinite(candidate.createdAt)
  );
}

export function savePendingRsvp(intent: PendingRsvpIntent): void {
  if (!isValidPendingRsvpShape(intent)) return;
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    window.sessionStorage.setItem(
      PENDING_RSVP_STORAGE_KEY,
      JSON.stringify({
        meetupId: intent.meetupId,
        status: intent.status,
        createdAt: intent.createdAt
      })
    );
  } catch {
    // Ignore storage errors in restricted browsing modes
  }
}

export function readPendingRsvp(
  now: number = Date.now()
): PendingRsvpIntent | null {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(PENDING_RSVP_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isValidPendingRsvpShape(parsed)) {
      clearPendingRsvp();
      return null;
    }
    if (
      now - parsed.createdAt > PENDING_RSVP_TTL_MS ||
      parsed.createdAt > now + 60_000
    ) {
      clearPendingRsvp();
      return null;
    }
    return {
      meetupId: parsed.meetupId,
      status: parsed.status,
      createdAt: parsed.createdAt
    };
  } catch {
    return null;
  }
}

export function clearPendingRsvp(): void {
  try {
    if (typeof window === "undefined" || !window.sessionStorage) return;
    window.sessionStorage.removeItem(PENDING_RSVP_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
