import { z } from "zod";
import { EmailEnv, type ReadEnv } from "@/lib/shared/email/config";
import { EmailEventType } from "@/lib/shared/jobs/email-suppression";
import type {
  EmailWebhookRequest,
  EmailWebhookVerifier,
  ParsedEmailEvent,
} from "@/lib/shared/jobs/email-webhook";

export const RESEND_WEBHOOK_PROVIDER = "resend";
export const RESEND_SECRET_PREFIX = "whsec_";
export const RESEND_TOLERANCE_SECONDS = 300;
const SIGNATURE_VERSION = "v1";
const HEADER_ID = "svix-id";
const HEADER_TIMESTAMP = "svix-timestamp";
const HEADER_SIGNATURE = "svix-signature";
const DIGITS = /^\d+$/;
const MAX_RECIPIENTS = 50;

const ResendEventName = {
  Delivered: "email.delivered",
  Bounced: "email.bounced",
  Complained: "email.complained",
} as const;

const ResendBounceType = { Permanent: "Permanent" } as const;

const eventSchema = z.object({
  type: z.string().min(1).max(100),
  created_at: z.string().max(64).optional(),
  data: z.object({
    to: z.array(z.string().min(3).max(320)).min(1).max(MAX_RECIPIENTS),
    bounce: z
      .object({ type: z.string().max(40).optional() })
      .passthrough()
      .optional(),
  }),
});

const base64Bytes = (value: string): Uint8Array<ArrayBuffer> | null => {
  try {
    const binary = atob(value);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return bytes;
  } catch {
    return null;
  }
};

const signatureCandidates = (header: string): Uint8Array<ArrayBuffer>[] =>
  header
    .split(" ")
    .map((part) => part.split(","))
    .filter(([version, value]) => version === SIGNATURE_VERSION && value !== undefined)
    .map(([, value]) => base64Bytes(value ?? ""))
    .filter((bytes): bytes is Uint8Array<ArrayBuffer> => bytes !== null);

const isFresh = (timestamp: string, nowMs: number) =>
  DIGITS.test(timestamp) && Math.abs(nowMs / 1000 - Number(timestamp)) <= RESEND_TOLERANCE_SECONDS;

const typeOf = (name: string, bounceType: string | undefined): EmailEventType => {
  if (name === ResendEventName.Delivered) return EmailEventType.Delivered;
  if (name === ResendEventName.Complained) return EmailEventType.Complaint;
  if (name === ResendEventName.Bounced) {
    return bounceType === ResendBounceType.Permanent
      ? EmailEventType.HardBounce
      : EmailEventType.SoftBounce;
  }
  return EmailEventType.Other;
};

const occurredAtOf = (raw: string | undefined) =>
  raw !== undefined && !Number.isNaN(Date.parse(raw)) ? raw : null;

export const createResendWebhookVerifier = (
  readEnv: ReadEnv,
  now: () => number = Date.now,
): EmailWebhookVerifier | null => {
  const raw = readEnv(EmailEnv.WebhookSecret)?.trim();
  if (!raw) return null;
  const key = base64Bytes(raw.startsWith(RESEND_SECRET_PREFIX) ? raw.slice(6) : raw);
  if (key === null || key.length === 0) return null;
  return {
    provider: RESEND_WEBHOOK_PROVIDER,
    verify: async ({ rawBody, headers }: EmailWebhookRequest) => {
      const id = headers.get(HEADER_ID);
      const timestamp = headers.get(HEADER_TIMESTAMP);
      const signature = headers.get(HEADER_SIGNATURE);
      if (!id || !timestamp || !signature || !isFresh(timestamp, now())) return false;
      const hmac = await crypto.subtle.importKey(
        "raw",
        key,
        { name: "HMAC", hash: "SHA-256" },
        false,
        ["verify"],
      );
      const signed = new TextEncoder().encode(`${id}.${timestamp}.${rawBody}`);
      for (const candidate of signatureCandidates(signature)) {
        if (await crypto.subtle.verify("HMAC", hmac, candidate, signed)) return true;
      }
      return false;
    },
    parse: (rawBody, headers) => {
      const id = headers.get(HEADER_ID);
      if (!id) return null;
      const parsed = eventSchema.safeParse(JSON.parse(rawBody));
      if (!parsed.success) return null;
      const { type, created_at, data } = parsed.data;
      const kind = typeOf(type, data.bounce?.type);
      const occurredAt = occurredAtOf(created_at);
      return data.to.map((recipient, index): ParsedEmailEvent => ({
        eventId: `${id}:${index}`,
        type: kind,
        recipient,
        occurredAt,
      }));
    },
  };
};
