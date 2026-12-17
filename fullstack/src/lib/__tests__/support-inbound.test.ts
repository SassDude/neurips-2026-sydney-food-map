// @vitest-environment node
import { createHmac, randomBytes } from "node:crypto";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import * as route from "@/app/api/support-inbound/route";

const key = randomBytes(32);
const apiKey = randomBytes(24).toString("hex");
const inbox = "private@example.org";
const support = "support@wheresgood.food";
const relay = "inbox-relay@wheresgood.food";
const mail = {
  id: "email_123", from: "Sam <sam@example.net>", to: [support],
  subject: "Help\r\nBcc: other@example.net", text: "Café", html: "<script>bad()</script>",
  attachments: [{ filename: "file.pdf" }]
};
const event = {
  type: "email.received",
  data: { email_id: mail.id, from: mail.from, to: mail.to }
};
const provider = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.stubEnv("RESEND_API_KEY", apiKey);
  vi.stubEnv("SUPPORT_WEBHOOK_SECRET", "whsec_" + key.toString("base64"));
  vi.stubEnv("SUPPORT_FORWARD_TO", inbox);
  vi.stubGlobal("fetch", provider);
});

afterEach(() => {
  provider.mockReset();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function signed(payload: unknown = event, offset = 0, id = "msg_1") {
  const body = JSON.stringify(payload, null, 2);
  const time = Math.floor(Date.now() / 1000) + offset;
  const signature = createHmac("sha256", key).update([id, time, body].join(".")).digest("base64");
  return new Request("https://example.org/api/support-inbound", {
    method: "POST", body,
    headers: {
      "svix-id": id, "svix-timestamp": String(time),
      "svix-signature": "v1,invalid v1," + signature
    }
  });
}

it("exposes only POST and retries with the same source key across webhook deliveries", async () => {
  expect(Object.keys(route).filter(k => /^[A-Z]+$/.test(k))).toEqual(["POST"]);
  for (const id of ["msg_a", "msg_b"]) {
    provider.mockResolvedValueOnce(Response.json(mail)).mockResolvedValueOnce(Response.json({ id: "sent" }));
    expect((await route.POST(signed(event, 0, id))).status).toBe(200);
  }
  expect(provider).toHaveBeenCalledTimes(4);
  expect(provider).toHaveBeenCalledWith("https://api.resend.com/emails/receiving/" + mail.id,
    expect.objectContaining({ method: "GET", headers: { Authorization: "Bearer " + apiKey } }));
  for (const index of [1, 3]) {
    const [url, options] = provider.mock.calls[index];
    expect(url).toBe("https://api.resend.com/emails");
    expect(options?.method).toBe("POST");
    expect(options?.headers).toMatchObject({ "Idempotency-Key": "support/" + mail.id });
    expect(JSON.parse(String(options?.body))).toEqual({
      from: relay, to: [inbox], reply_to: "sam@example.net",
      subject: "[Support] Help  Bcc: other@example.net",
      text: expect.stringContaining("Resend source ID: email_123\nAttachments omitted: 1\n\nCafé")
    });
  }
});

it("rejects missing signatures, altered bytes, stale and future deliveries", async () => {
  const unsigned = signed();
  unsigned.headers.delete("svix-signature");
  const changed = new Request(signed(), { body: JSON.stringify(event) });
  for (const request of [unsigned, changed, signed(event, -310), signed(event, 310)]) {
    expect((await route.POST(request)).status).toBe(401);
  }
  expect(provider).not.toHaveBeenCalled();
});

it("ignores unrelated events, lookalikes and self delivery", async () => {
  for (const payload of [
    { ...event, type: "email.sent" },
    { ...event, data: { ...event.data, to: [support + ".evil", "x" + support, relay] } },
    ...[support, inbox, "Relay <" + relay + ">"].map(from => ({ ...event, data: { ...event.data, from } }))
  ]) {
    expect((await route.POST(signed(payload))).status).toBe(200);
  }
  expect(provider).not.toHaveBeenCalled();
});

it("omits unsafe reply addresses and HTML-only content", async () => {
  provider.mockResolvedValueOnce(Response.json({ ...mail, text: null, from: "a@example.net\r\nBcc: x@example.net" }))
    .mockResolvedValueOnce(Response.json({ id: "sent" }));
  expect((await route.POST(signed())).status).toBe(200);
  const sent = JSON.parse(String(provider.mock.calls[1][1]?.body));
  expect(sent).not.toHaveProperty("reply_to");
  expect(sent.text).toContain("No plain text");
  expect(sent.text).not.toContain(mail.html);
});

it("requests retries without exposing provider errors", async () => {
  provider.mockRejectedValueOnce(new Error(apiKey))
    .mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json(mail))
    .mockResolvedValueOnce(new Response(apiKey, { status: 500 }));
  for (let i = 0; i < 3; i++) {
    const result = await route.POST(signed());
    expect(result.status).toBe(503);
    expect(await result.text()).toBe("");
  }
});

it.each([support, relay, undefined, "a@example.org,b@example.org"])("fails closed for invalid destination %s", async value => {
  vi.stubEnv("SUPPORT_FORWARD_TO", value);
  expect((await route.POST(signed())).status).toBe(503);
  expect(provider).not.toHaveBeenCalled();
});
