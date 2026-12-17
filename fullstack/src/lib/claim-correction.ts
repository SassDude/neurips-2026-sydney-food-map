import type { OwnerClaimSummary } from "./types";
import { isSafeHttpUrl } from "./url-safety";

export const contactTopic = "Manager or work email";
export const correctionTopics = [
  "Branch name or address",
  contactTopic,
  "Authority to represent this branch",
  "Evidence missing or out of date"
];

export function correctionSource(value: string) {
  const url = value.trim();
  if (!isSafeHttpUrl(url) || !/^https?:\/\//i.test(url) || /[?#@\\\s]|%40/i.test(url)) return false;
  const host = new URL(url).hostname;
  return /^[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}$/i.test(host)
    && !/\.(localhost|local|internal|lan|home|invalid)$/i.test(host);
}

export function containsContact(value: string) {
  return /@|%40|(?:\+61|0)[23478](?:[ ()-]*\d){8}\b/i.test(value);
}

export function correctionText(
  claim: Pick<OwnerClaimSummary, "city" | "venueName" | "neighborhood">,
  draft: { topic: string; address: string; role: string; source: string; date: string }
) {
  return [
    "Private correction notes — rejected claim, no changes submitted",
    [claim.venueName, claim.neighborhood, claim.city].filter(Boolean).join(" · "),
    `My correction topic (not a reviewer reason): ${draft.topic}`,
    `Branch address: ${draft.address.trim()}`,
    `Role to document: ${draft.role}`,
    `Venue source (unverified): ${draft.source.trim()}`,
    `Published or updated: ${draft.date}`,
    "Keep manager contact details and proof of authority separate and private."
  ].join("\n");
}
