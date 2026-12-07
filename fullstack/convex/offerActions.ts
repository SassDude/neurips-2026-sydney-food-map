"use node";

import * as webpush from "web-push";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { v } from "convex/values";
import {
  escapeHtmlBasic,
  formatOfferRuleSummaryServer,
  isValidResendApiKey,
  resolveResendFromAddress
} from "./validation";

const RESEND_TIMEOUT_MS = 10_000;

async function sendOfferEmail(args: {
  to: string;
  subject: string;
  html: string;
  text: string;
}): Promise<boolean> {
  if (!isValidResendApiKey(process.env.RESEND_API_KEY)) {
    return false;
  }
  const apiKey = process.env.RESEND_API_KEY!.trim();
  const from = resolveResendFromAddress(process.env.RESEND_EMAIL_DOMAIN);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), RESEND_TIMEOUT_MS);
  try {
    const resp = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        from,
        to: [args.to],
        subject: args.subject,
        html: args.html,
        text: args.text
      }),
      signal: controller.signal
    });
    return resp.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

function formatDistanceText(distanceKm: number | null): string | null {
  if (distanceKm === null || !Number.isFinite(distanceKm)) return null;
  if (distanceKm < 1) {
    return `${Math.max(10, Math.round(distanceKm * 1000))}m`;
  }
  return `${distanceKm.toFixed(1)} km`;
}

function buildOfferEmailHtml(args: {
  cityLabel: string;
  venueName: string;
  neighborhood: string;
  title: string;
  description?: string;
  couponCode: string;
  badgeLabel?: string;
  ruleSummary?: string | null;
  distanceLabel: string | null;
  expiresLabel: string | null;
  offerUrl: string;
  unsubscribeUrl: string;
}): string {
  const safeCity = escapeHtmlBasic(args.cityLabel);
  const safeVenue = escapeHtmlBasic(args.venueName);
  const safeNeighborhood = escapeHtmlBasic(args.neighborhood);
  const safeTitle = escapeHtmlBasic(args.title);
  const safeDesc = args.description ? escapeHtmlBasic(args.description) : "";
  const safeCode = escapeHtmlBasic(args.couponCode);
  const safeBadge = args.badgeLabel ? escapeHtmlBasic(args.badgeLabel) : "Shop Offer";
  const safeRuleHtml = args.ruleSummary
    ? `<div style="margin:0 0 12px;display:inline-block;background:#EFF3F0;border:1px solid #D1DDD5;border-radius:8px;padding:6px 10px;font-size:12px;font-weight:700;color:#141B17;">${escapeHtmlBasic(args.ruleSummary)}</div>`
    : "";
  const safeDistance = args.distanceLabel
    ? escapeHtmlBasic(`~${args.distanceLabel} from your selected area`)
    : escapeHtmlBasic(`${args.cityLabel} shop offer`);
  const safeExpires = args.expiresLabel
    ? `<div style="margin-top:8px;font-size:12px;color:#4E5E55;">Valid until ${escapeHtmlBasic(args.expiresLabel)}</div>`
    : "";

  return `<!doctype html>
<html lang="en">
<body style="margin:0;padding:24px;background:#EFF3F0;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#141B17;">
  <div style="max-width:500px;margin:0 auto;background:#FFFFFF;border:1px solid #D1DDD5;border-radius:16px;padding:26px;">
    <div style="font-size:15px;font-weight:700;letter-spacing:-0.01em;margin-bottom:10px;">
      wheresgood<span style="color:#C8286B;">.food</span>
      <span style="margin-left:8px;font-size:11px;font-weight:700;color:#854D0E;background:#FEF3C7;border:1px solid #FCD34D;border-radius:999px;padding:2px 8px;text-transform:uppercase;">${safeBadge}</span>
    </div>
    <div style="font-size:12px;font-weight:700;color:#0E5333;margin-bottom:4px;">${safeDistance} · ${safeCity}</div>
    <h1 style="margin:0 0 6px;font-size:20px;line-height:1.25;color:#141B17;">${safeVenue} — ${safeTitle}</h1>
    <p style="margin:0 0 12px;font-size:13px;line-height:1.5;color:#4E5E55;">
      ${safeNeighborhood}${safeDesc ? ` · ${safeDesc}` : ""}
    </p>
    ${safeRuleHtml}
    <div style="background:#FEF3C7;border:1px solid #FCD34D;border-radius:12px;padding:14px 16px;text-align:center;">
      <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:0.08em;color:#854D0E;margin-bottom:4px;">Show or mention coupon code</div>
      <div style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:24px;font-weight:800;letter-spacing:0.14em;color:#141B17;">${safeCode}</div>
      ${safeExpires}
    </div>
    <div style="margin-top:18px;">
      <a href="${escapeHtmlBasic(args.offerUrl)}" style="display:inline-block;background:#141B17;color:#FFFFFF;text-decoration:none;font-size:13px;font-weight:700;padding:10px 18px;border-radius:10px;">Open Venue &amp; Directions</a>
    </div>
    <p style="margin:18px 0 0;font-size:11px;line-height:1.5;color:#6A7B71;">
      You opted in to nearby &amp; shop offer alerts on wheresgood.food. <a href="${escapeHtmlBasic(args.unsubscribeUrl)}" style="color:#4E5E55;">Unsubscribe or pause alerts</a>.
    </p>
  </div>
</body>
</html>`;
}

export const dispatchOfferBroadcast = internalAction({
  args: {
    offerId: v.id("venueOffers"),
    logId: v.id("offerBroadcastLogs")
  },
  handler: async (
    ctx,
    args
  ): Promise<{ matchedSubscribers: number; pushSent: number; emailsSent: number }> => {
    const bundle = await ctx.runQuery(internal.offers.getOfferBroadcastTargets, {
      offerId: args.offerId
    });
    if (!bundle) {
      await ctx.runMutation(internal.offers.finalizeOfferBroadcast, {
        offerId: args.offerId,
        logId: args.logId,
        matchedSubscribers: 0,
        pushSent: 0,
        emailsSent: 0,
        notifiedSubscriptionIds: []
      });
      return { matchedSubscribers: 0, pushSent: 0, emailsSent: 0 };
    }

    const { offer, recipients } = bundle;
    const cityLabel = offer.city === "melbourne" ? "Melbourne" : "Sydney";
    const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
    const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
    const subject =
      process.env.VAPID_SUBJECT?.trim() || "mailto:hello@wheresgood.food";
    const pushReady = Boolean(publicKey && privateKey);
    if (pushReady && publicKey && privateKey) {
      webpush.setVapidDetails(subject, publicKey, privateKey);
    }

    const rawSiteUrl = process.env.SITE_URL?.trim() || "https://wheresgood.food";
    const siteUrl = rawSiteUrl.startsWith("https://")
      ? rawSiteUrl.replace(/\/+$/, "")
      : "https://wheresgood.food";
    const rawConvexSite = process.env.CONVEX_SITE_URL?.trim();
    const convexSiteUrl =
      rawConvexSite && rawConvexSite.startsWith("https://")
        ? rawConvexSite.replace(/\/+$/, "")
        : null;

    const relativeUrl = `/?venue=${encodeURIComponent(offer.venueId)}&offer=${encodeURIComponent(String(offer._id))}`;
    const offerUrl = `${siteUrl}${relativeUrl}`;
    const expiresLabel = offer.expiresAt
      ? new Date(offer.expiresAt).toLocaleDateString("en-AU", {
          month: "short",
          day: "numeric",
          year: "numeric"
        })
      : null;
    const hasStructuredRule =
      offer.qualifierType === "meal_count" ||
      offer.qualifierType === "spend_threshold" ||
      (offer.rewardType !== undefined && offer.rewardType !== "custom");
    const ruleSummary = hasStructuredRule
      ? formatOfferRuleSummaryServer(offer)
      : null;

    let pushSent = 0;
    let emailsSent = 0;
    const notifiedSubscriptionIds: Id<"offerSubscriptions">[] = [];

    for (const recipient of recipients) {
      const distLabel = formatDistanceText(recipient.distanceKm);
      let deliveredToSubscriber = false;

      if (pushReady && recipient.channelPush && recipient.pushSubs.length > 0) {
        const pushTitle = distLabel
          ? `Offer ${distLabel} away · ${offer.venueName}`
          : `New ${cityLabel} Offer · ${offer.venueName}`;
        const pushBody = ruleSummary
          ? `${ruleSummary} (${offer.title}) · Code: ${offer.couponCode}`
          : `${offer.title} · Code: ${offer.couponCode} (${offer.neighborhood})`;
        const payload = JSON.stringify({
          kind: "offer",
          venueId: offer.venueId,
          offerId: String(offer._id),
          title: pushTitle.slice(0, 100),
          body: pushBody.slice(0, 240),
          url: relativeUrl,
          tag: `offer-${String(offer._id)}`.slice(0, 64)
        });

        for (const sub of recipient.pushSubs) {
          try {
            await webpush.sendNotification(
              {
                endpoint: sub.endpoint,
                keys: { p256dh: sub.p256dh, auth: sub.auth }
              },
              payload,
              { TTL: 3600 }
            );
            pushSent += 1;
            deliveredToSubscriber = true;
          } catch (err: unknown) {
            const statusCode =
              typeof err === "object" &&
              err !== null &&
              "statusCode" in err &&
              typeof (err as { statusCode?: unknown }).statusCode === "number"
                ? (err as { statusCode: number }).statusCode
                : 0;
            if (statusCode === 404 || statusCode === 410) {
              await ctx.runMutation(internal.push.deleteExpiredSubscription, {
                subscriptionId: sub._id
              });
            }
          }
        }
      }

      if (recipient.channelEmail && recipient.email) {
        const unsubscribeUrl = convexSiteUrl
          ? `${convexSiteUrl}/offers/unsubscribe?token=${encodeURIComponent(recipient.unsubscribeToken)}`
          : `${siteUrl}/?tab=deals`;
        const emailSubject = distLabel
          ? `${offer.venueName} (${distLabel} away): ${offer.title}`
          : `${offer.venueName} (${cityLabel}): ${offer.title}`;
        const html = buildOfferEmailHtml({
          cityLabel,
          venueName: offer.venueName,
          neighborhood: offer.neighborhood,
          title: offer.title,
          description: offer.description,
          couponCode: offer.couponCode,
          badgeLabel: offer.badgeLabel,
          ruleSummary,
          distanceLabel: distLabel,
          expiresLabel,
          offerUrl,
          unsubscribeUrl
        });
        const text = `${offer.venueName} (${offer.neighborhood}, ${cityLabel})${distLabel ? ` — ~${distLabel} from your selected area` : ""}\n\nOffer: ${offer.title}${ruleSummary ? `\nLoyalty rule: ${ruleSummary}` : ""}\nCoupon code: ${offer.couponCode}${offer.description ? `\nDetails: ${offer.description}` : ""}\n\nOpen spot: ${offerUrl}\nUnsubscribe: ${unsubscribeUrl}`;

        const ok = await sendOfferEmail({
          to: recipient.email,
          subject: emailSubject,
          html,
          text
        });
        if (ok) {
          emailsSent += 1;
          deliveredToSubscriber = true;
        }
      }

      if (deliveredToSubscriber) {
        notifiedSubscriptionIds.push(recipient.subscriptionId);
      }
    }

    await ctx.runMutation(internal.offers.finalizeOfferBroadcast, {
      offerId: args.offerId,
      logId: args.logId,
      matchedSubscribers: recipients.length,
      pushSent,
      emailsSent,
      notifiedSubscriptionIds
    });

    return {
      matchedSubscribers: recipients.length,
      pushSent,
      emailsSent
    };
  }
});
