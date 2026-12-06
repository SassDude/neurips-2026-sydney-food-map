/**
 * Unwrap ConvexError validation/rate-limit payloads from community spot
 * mutations before falling back to backend-sync or generic error messages.
 */
export function formatCommunityVenueError(err: unknown): string {
  const errObj =
    typeof err === "object" && err !== null
      ? (err as { data?: unknown; message?: unknown })
      : null;

  if (errObj && typeof errObj.data === "string" && errObj.data.trim()) {
    return errObj.data.trim();
  }

  const msg =
    err instanceof Error
      ? err.message
      : errObj && typeof errObj.message === "string"
        ? errObj.message
        : typeof err === "string"
          ? err
          : "";

  const convexErrorMatch = msg.match(
    /Uncaught ConvexError:\s*(?:"([^"]+)"|([^\n]+))/i
  );
  if (convexErrorMatch) {
    const rawExtracted = (convexErrorMatch[1] ?? convexErrorMatch[2] ?? "")
      .split(/\s+at\s+(?:async\s+)?[A-Za-z0-9_$.[\]<>]+\s*\(/)[0]
      .replace(/\s*Called by client\.?$/i, "")
      .trim()
      .replace(/^"([\s\S]*)"$/, "$1")
      .trim();
    if (rawExtracted) {
      return rawExtracted;
    }
  }

  if (
    msg.includes("Server Error") ||
    msg.includes("Could not find public function")
  ) {
    return "Community spot submission is temporarily unavailable while the backend syncs. Please try again in a few minutes.";
  }

  return msg.trim() || "Could not submit spot right now.";
}
