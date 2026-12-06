export interface ShareIntentPayload {
  rawUrl: string;
  hintText: string;
  rawTitle: string;
  hasPayload: boolean;
}

const HTTP_URL_IN_TEXT_RE = /https?:\/\/[^\s<>"']+/gi;
const TRAILING_PUNCT_RE = /[).,\]!?;:'"]+$/;

const APP_BOILERPLATE_PATTERNS: RegExp[] = [
  /check out this video on tiktok!?/gi,
  /\bshared (?:via|from) google maps\b/gi,
  /\|\s*tiktok\b/gi,
  /\bon instagram\s*:?/gi,
  /\|\s*instagram\b/gi,
  /(?:\||-)\s*youtube\b/gi
];

function sanitizeSafeHttpUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 800) return null;
  try {
    const parsed = new URL(trimmed);
    if (
      (parsed.protocol !== "https:" && parsed.protocol !== "http:") ||
      parsed.username ||
      parsed.password
    ) {
      return null;
    }
    return parsed.toString().slice(0, 800);
  } catch {
    return null;
  }
}

function extractFirstUrlFromText(text: string): string | null {
  if (!text) return null;
  const matches = text.match(HTTP_URL_IN_TEXT_RE);
  if (!matches) return null;
  for (const rawCandidate of matches) {
    const cleaned = rawCandidate.replace(TRAILING_PUNCT_RE, "");
    const safe = sanitizeSafeHttpUrl(cleaned);
    if (safe) return safe;
  }
  return null;
}

function cleanShareTextSegment(raw: string): string {
  if (!raw) return "";
  let out = raw.replace(HTTP_URL_IN_TEXT_RE, " ");
  for (const pattern of APP_BOILERPLATE_PATTERNS) {
    out = out.replace(pattern, " ");
  }
  out = out
    .replace(/\(\s*\)/g, " ")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s·\-|:,;)\]]+|[\s·\-|:,;(\[]+$/g, "")
    .trim();
  return out;
}

export function extractSharePayload(input: {
  url?: string | null;
  text?: string | null;
  title?: string | null;
  share_url?: string | null;
  share_text?: string | null;
  share_title?: string | null;
}): ShareIntentPayload {
  const urlField = input.url ?? input.share_url ?? "";
  const textField = input.text ?? input.share_text ?? "";
  const titleField = input.title ?? input.share_title ?? "";

  const explicitUrl = sanitizeSafeHttpUrl(urlField);
  const rawUrl =
    explicitUrl ||
    extractFirstUrlFromText(textField) ||
    extractFirstUrlFromText(titleField) ||
    "";

  const rawTitle = cleanShareTextSegment(titleField).slice(0, 200);
  const cleanedText = cleanShareTextSegment(textField);

  let combinedHint = "";
  if (rawTitle && cleanedText) {
    const lowerTitle = rawTitle.toLowerCase();
    const lowerText = cleanedText.toLowerCase();
    if (lowerText.includes(lowerTitle)) {
      combinedHint = cleanedText;
    } else if (lowerTitle.includes(lowerText)) {
      combinedHint = rawTitle;
    } else {
      combinedHint = `${rawTitle} · ${cleanedText}`;
    }
  } else {
    combinedHint = rawTitle || cleanedText;
  }

  const hintText = combinedHint.slice(0, 300).trim();
  return {
    rawUrl,
    hintText,
    rawTitle,
    hasPayload: Boolean(rawUrl || hintText)
  };
}
