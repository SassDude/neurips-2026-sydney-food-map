import { createHmac, timingSafeEqual } from "node:crypto";
import { supportEmail } from "@/lib/support-email";

export const runtime = "nodejs";

const support = "support@wheresgood.food";
const relay = "inbox-relay@wheresgood.food";
const status = (code: number) => new Response(null, { status: code });

function verified(headers: Headers, raw: Buffer, key: Buffer) {
  const id = headers.get("svix-id");
  const timestamp = headers.get("svix-timestamp");
  if (!id || !timestamp || !/^\d+$/.test(timestamp) ||
      Math.abs(Math.floor(Date.now() / 1000) - Number(timestamp)) > 300) return false;

  const expected = createHmac("sha256", key)
    .update(id + "." + timestamp + ".")
    .update(raw)
    .digest("base64");
  return headers.get("svix-signature")?.split(/\s+/).some(signature => {
    if (!signature.startsWith("v1,")) return false;
    const candidate = Buffer.from(signature.slice(3));
    return candidate.length === expected.length && timingSafeEqual(candidate, Buffer.from(expected));
  });
}

function mailbox(value: unknown) {
  if (typeof value !== "string" || /[\r\n\0]/.test(value)) return null;
  const named = /^[^<>,;@]*<([^<>]+)>$/.exec(value.trim());
  return supportEmail(named ? named[1] : value.trim());
}

function addressedToSupport(to: unknown) {
  return Array.isArray(to) && to.some(address => mailbox(address)?.toLowerCase() === support);
}

function singleLine(value: string) {
  return value.replace(/[\x00-\x1f\x7f-\x9f\u2028\u2029]/g, " ").trim().slice(0, 180);
}

export async function POST(request: Request) {
  const apiKey = process.env.RESEND_API_KEY;
  const secret = process.env.SUPPORT_WEBHOOK_SECRET;
  const destination = supportEmail(process.env.SUPPORT_FORWARD_TO);
  if (!apiKey || !secret || !/^whsec_[A-Za-z0-9+/]+={0,2}$/.test(secret) ||
      !destination || [support, relay].includes(destination.toLowerCase())) return status(503);
  const key = Buffer.from(secret.slice(6), "base64");
  if (!key.length || key.toString("base64").replace(/=+$/, "") !== secret.slice(6).replace(/=+$/, "")) {
    return status(503);
  }

  const raw = Buffer.from(await request.arrayBuffer());
  if (!verified(request.headers, raw, key)) return status(401);
  let event;
  try {
    event = JSON.parse(raw.toString("utf8"));
  } catch {
    return status(400);
  }
  const data = event?.data;
  if (event?.type !== "email.received" || !addressedToSupport(data?.to)) return status(200);
  const isLoop = (from: unknown) =>
    [support, relay, destination.toLowerCase()].includes(mailbox(from)?.toLowerCase() ?? "");
  if (isLoop(data.from)) return status(200);
  const id = data.email_id;
  if (typeof id !== "string" || !/^[a-zA-Z0-9_-]{1,128}$/.test(id)) return status(400);

  const headers = { Authorization: "Bearer " + apiKey };
  try {
    const received = await fetch("https://api.resend.com/emails/receiving/" + id, {
      method: "GET", headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(8000)
    });
    if (!received.ok) return status(503);
    const mail = await received.json();
    if (mail?.id !== id || typeof mail.from !== "string") return status(503);
    if (!addressedToSupport(mail.to) || isLoop(mail.from)) return status(200);

    const count = mail.attachments?.length ?? data.attachments?.length ?? 0;
    const text = [
      "Original sender: " + singleLine(mail.from),
      "Resend source ID: " + id,
      "Attachments omitted: " + count,
      "",
      mail.text?.trim() || "[No plain text available. View the original in Resend.]"
    ].join("\n");
    const sent = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json", "Idempotency-Key": "support/" + id },
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        from: relay,
        to: [destination],
        reply_to: mailbox(mail.from) ?? undefined,
        subject: "[Support] " + (singleLine(mail.subject ?? "") || "(no subject)"),
        text
      })
    });
    if (!sent.ok || !(await sent.json())?.id) return status(503);
    return status(200);
  } catch {
    return status(503);
  }
}
