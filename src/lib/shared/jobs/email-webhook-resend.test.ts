import { describe, expect, it } from "vitest";
import { EmailEnv } from "@/lib/shared/email/config";
import { EmailEventType } from "@/lib/shared/jobs/email-suppression";
import { createResendWebhookVerifier } from "@/lib/shared/jobs/email-webhook-resend";

const KEY_BYTES = new Uint8Array(24).map((_, index) => index + 1);
const SECRET = `whsec_${btoa(String.fromCharCode(...KEY_BYTES))}`;
const NOW_MS = 1_800_000_000_000;
const TIMESTAMP = String(NOW_MS / 1000);
const MESSAGE_ID = "msg_1";

const sign = async (id: string, timestamp: string, body: string) => {
  const key = await crypto.subtle.importKey(
    "raw",
    KEY_BYTES,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = new Uint8Array(
    await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)),
  );
  return `v1,${btoa(String.fromCharCode(...mac))}`;
};

const verifier = () => {
  const built = createResendWebhookVerifier(
    (name) => (name === EmailEnv.WebhookSecret ? SECRET : undefined),
    () => NOW_MS,
  );
  if (built === null) throw new Error("verifier missing");
  return built;
};

const headersOf = (signature: string, timestamp = TIMESTAMP) =>
  new Headers({ "svix-id": MESSAGE_ID, "svix-timestamp": timestamp, "svix-signature": signature });

const body = (type: string, extra: Record<string, unknown> = {}, to = ["ana@example.pt"]) =>
  JSON.stringify({
    type,
    created_at: "2027-01-01T10:00:00Z",
    data: { to, ...extra },
  });

describe("resend webhook verifier", () => {
  it("is absent without a secret", () => {
    expect(createResendWebhookVerifier(() => undefined)).toBeNull();
  });

  it("accepts a valid signature, also among several", async () => {
    const raw = body("email.delivered");
    const good = await sign(MESSAGE_ID, TIMESTAMP, raw);
    const headers = headersOf(`v1,AAAA ${good}`);
    expect(await verifier().verify({ rawBody: raw, headers })).toBe(true);
  });

  it("rejects a tampered body, a wrong signature and missing headers", async () => {
    const raw = body("email.delivered");
    const good = await sign(MESSAGE_ID, TIMESTAMP, raw);
    expect(await verifier().verify({ rawBody: `${raw} `, headers: headersOf(good) })).toBe(false);
    expect(await verifier().verify({ rawBody: raw, headers: headersOf("v1,AAAA") })).toBe(false);
    expect(await verifier().verify({ rawBody: raw, headers: new Headers() })).toBe(false);
  });

  it("rejects a stale timestamp even if correctly signed", async () => {
    const raw = body("email.delivered");
    const stale = String(NOW_MS / 1000 - 3600);
    const signature = await sign(MESSAGE_ID, stale, raw);
    expect(await verifier().verify({ rawBody: raw, headers: headersOf(signature, stale) })).toBe(
      false,
    );
  });

  it("maps event types, one event per recipient, id from svix-id", () => {
    const headers = headersOf("v1,x");
    const parse = (raw: string) => verifier().parse(raw, headers);
    expect(parse(body("email.bounced", { bounce: { type: "Permanent" } }))?.[0]?.type).toBe(
      EmailEventType.HardBounce,
    );
    expect(parse(body("email.bounced", { bounce: { type: "Transient" } }))?.[0]?.type).toBe(
      EmailEventType.SoftBounce,
    );
    expect(parse(body("email.bounced"))?.[0]?.type).toBe(EmailEventType.SoftBounce);
    expect(parse(body("email.complained"))?.[0]?.type).toBe(EmailEventType.Complaint);
    expect(parse(body("email.opened"))?.[0]?.type).toBe(EmailEventType.Other);
    const many = parse(body("email.delivered", {}, ["a@x.pt", "b@x.pt"]));
    expect(many?.map((item) => item.eventId)).toEqual([`${MESSAGE_ID}:0`, `${MESSAGE_ID}:1`]);
  });

  it("rejects a malformed payload", () => {
    const headers = headersOf("v1,x");
    expect(verifier().parse(JSON.stringify({ type: "email.bounced" }), headers)).toBeNull();
    expect(verifier().parse(body("email.delivered"), new Headers())).toBeNull();
  });
});
