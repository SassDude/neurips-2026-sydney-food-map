import type { SocialLinks } from "./types";

export interface SocialLinkItem {
  key: "scholar" | "x" | "github" | "linkedin" | "website";
  label: string;
  href: string;
}

/**
 * Strictly validates an external URL so only https: / http: links are ever rendered.
 * Rejects javascript:, data:, vbscript:, file:, and malformed values.
 */
export function sanitizeExternalUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  // Reject any explicit non-http(s) scheme before adding https:// fallback
  const schemeMatch = trimmed.match(/^([a-zA-Z][a-zA-Z0-9+.-]*):/);
  if (schemeMatch) {
    const scheme = schemeMatch[1].toLowerCase();
    if (scheme !== "http" && scheme !== "https") {
      return undefined;
    }
  } else if (!trimmed.includes(".") || /\s/.test(trimmed)) {
    return undefined;
  }

  const candidate = schemeMatch ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return undefined;
    }
    if (parsed.username || parsed.password) {
      return undefined;
    }
    if (!parsed.hostname || !parsed.hostname.includes(".")) {
      return undefined;
    }
    return parsed.toString();
  } catch {
    return undefined;
  }
}

export function normalizeXHandle(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  let candidate = trimmed;
  if (/^(https?:\/\/)?(www\.)?(x\.com|twitter\.com)\//i.test(trimmed)) {
    const safeUrl = sanitizeExternalUrl(trimmed);
    if (!safeUrl) return undefined;
    try {
      const parsed = new URL(safeUrl);
      const seg = parsed.pathname.split("/").filter(Boolean)[0];
      if (!seg) return undefined;
      candidate = seg;
    } catch {
      return undefined;
    }
  }

  const clean = candidate.replace(/^@+/, "");
  if (!/^[A-Za-z0-9_]{1,20}$/.test(clean)) {
    return undefined;
  }
  return `@${clean}`;
}

export function normalizeGithubUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const bareMatch = trimmed.match(/^@?([A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?)$/);
  if (bareMatch) {
    return `https://github.com/${bareMatch[1]}`;
  }

  const safeUrl = sanitizeExternalUrl(trimmed);
  if (!safeUrl) return undefined;
  try {
    const parsed = new URL(safeUrl);
    if (
      parsed.hostname === "github.com" ||
      parsed.hostname.endsWith(".github.com")
    ) {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function normalizeLinkedinUrl(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;

  const slugMatch = trimmed.match(
    /^(?:\/?(?:in|company)\/)?@?([A-Za-z0-9_-]{2,100})\/?$/
  );
  if (slugMatch && !trimmed.includes(".")) {
    const prefix = trimmed.replace(/^\/+/, "").startsWith("company/")
      ? "company"
      : "in";
    return `https://www.linkedin.com/${prefix}/${slugMatch[1]}`;
  }

  const safeUrl = sanitizeExternalUrl(trimmed);
  if (!safeUrl) return undefined;
  try {
    const parsed = new URL(safeUrl);
    if (
      parsed.hostname === "linkedin.com" ||
      parsed.hostname.endsWith(".linkedin.com")
    ) {
      return parsed.toString();
    }
    return undefined;
  } catch {
    return undefined;
  }
}

export function normalizeAffiliation(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return undefined;
  return trimmed.slice(0, 80);
}

export function normalizeResearchTrack(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim().replace(/\s+/g, " ");
  if (!trimmed) return undefined;
  return trimmed.slice(0, 60);
}

export function normalizeSocialLinks(
  raw?: SocialLinks
): SocialLinks | undefined {
  if (!raw) return undefined;
  const normalized: SocialLinks = {
    affiliation: normalizeAffiliation(raw.affiliation),
    researchTrack: normalizeResearchTrack(raw.researchTrack),
    xHandle: normalizeXHandle(raw.xHandle),
    scholarUrl: sanitizeExternalUrl(raw.scholarUrl),
    githubUrl: normalizeGithubUrl(raw.githubUrl),
    linkedinUrl: normalizeLinkedinUrl(raw.linkedinUrl),
    websiteUrl: sanitizeExternalUrl(raw.websiteUrl)
  };

  const cleaned: SocialLinks = {};
  if (normalized.affiliation) cleaned.affiliation = normalized.affiliation;
  if (normalized.researchTrack) cleaned.researchTrack = normalized.researchTrack;
  if (normalized.xHandle) cleaned.xHandle = normalized.xHandle;
  if (normalized.scholarUrl) cleaned.scholarUrl = normalized.scholarUrl;
  if (normalized.githubUrl) cleaned.githubUrl = normalized.githubUrl;
  if (normalized.linkedinUrl) cleaned.linkedinUrl = normalized.linkedinUrl;
  if (normalized.websiteUrl) cleaned.websiteUrl = normalized.websiteUrl;

  return Object.keys(cleaned).length > 0 ? cleaned : undefined;
}

export function hasAnySocials(socials?: SocialLinks): boolean {
  return Boolean(normalizeSocialLinks(socials));
}

function matchesHost(host: string, domain: string): boolean {
  return host === domain || host.endsWith(`.${domain}`);
}

function getHostname(href: string): string {
  try {
    return new URL(href).hostname.toLowerCase();
  } catch {
    return "";
  }
}

function detectScholarLabel(href: string): string {
  const host = getHostname(href);
  if (!host) return "Scholar";
  if (/^scholar\.google\.(?:com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2,3})$/.test(host)) {
    return "Google Scholar";
  }
  if (matchesHost(host, "semanticscholar.org")) return "Semantic Scholar";
  if (matchesHost(host, "orcid.org")) return "ORCID";
  if (matchesHost(host, "openreview.net")) return "OpenReview";
  if (matchesHost(host, "arxiv.org")) return "arXiv";
  return "Scholar";
}

function detectWebsiteLabel(href: string): string {
  const host = getHostname(href);
  if (!host) return "Website";
  if (matchesHost(host, "huggingface.co")) return "Hugging Face";
  if (matchesHost(host, "bsky.app")) return "Bluesky";
  if (matchesHost(host, "instagram.com")) return "Instagram";
  return "Website";
}

export function getSocialLinkItems(socials?: SocialLinks): SocialLinkItem[] {
  const clean = normalizeSocialLinks(socials);
  if (!clean) return [];
  const items: SocialLinkItem[] = [];

  if (clean.scholarUrl) {
    items.push({
      key: "scholar",
      label: detectScholarLabel(clean.scholarUrl),
      href: clean.scholarUrl
    });
  }
  if (clean.xHandle) {
    items.push({
      key: "x",
      label: clean.xHandle,
      href: `https://x.com/${encodeURIComponent(clean.xHandle.slice(1))}`
    });
  }
  if (clean.githubUrl) {
    items.push({
      key: "github",
      label: "GitHub",
      href: clean.githubUrl
    });
  }
  if (clean.linkedinUrl) {
    items.push({
      key: "linkedin",
      label: "LinkedIn",
      href: clean.linkedinUrl
    });
  }
  if (clean.websiteUrl) {
    items.push({
      key: "website",
      label: detectWebsiteLabel(clean.websiteUrl),
      href: clean.websiteUrl
    });
  }

  return items;
}
