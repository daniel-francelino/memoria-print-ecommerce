import { z } from "zod";
import { EmailEnv, type ReadEnv } from "@/lib/shared/email/config";
import { EmailEventType } from "@/lib/shared/jobs/email-suppression";
import type {
  EmailWebhookRequest,
  EmailWebhookVerifier,
  ParsedEmailEvent,
} from "@/lib/shared/jobs/email-webhook";

export const BREVO_WEBHOOK_PROVIDER = "brevo";
const BEARER_PREFIX = "Bearer ";
const MIN_SECRET_LENGTH = 32;
const EVENT_ID_MAX = 190;

const BrevoEventName = {
  Delivered: "delivered",
  HardBounce: "hard_bounce",
  InvalidEmail: "invalid_email",
  SoftBounce: "soft_bounce",
  Blocked: "blocked",
  Deferred: "deferred",
  Spam: "spam",
} as const;

const eventSchema = z
  .object({
    event: z.string().min(1).max(60),
    email: z.string().min(3).max(320),
    id: z.union([z.string().max(100), z.number()]).optional(),
    "message-id": z.string().max(200).optional(),
    ts_epoch: z.number().optional(),
    ts_event: z.number().optional(),
    date: z.string().max(64).optional(),
  })
  .passthrough();

const typeOf = (name: string): EmailEventType => {
  if (name === BrevoEventName.Delivered) return EmailEventType.Delivered;
  if (name === BrevoEventName.HardBounce || name === BrevoEventName.InvalidEmail) {
    return EmailEventType.HardBounce;
  }
  if (
    name === BrevoEventName.SoftBounce ||
    name === BrevoEventName.Blocked ||
    name === BrevoEventName.Deferred
  ) {
    return EmailEventType.SoftBounce;
  }
  if (name === BrevoEventName.Spam) return EmailEventType.Complaint;
  return EmailEventType.Other;
};

const digestOf = async (value: string) =>
  new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));

const sameSecret = async (received: string, expected: string) => {
  const [left, right] = await Promise.all([digestOf(received), digestOf(expected)]);
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) {
    diff |= (left[index] ?? 0) ^ (right[index] ?? 1);
  }
  return diff === 0;
};

const occurredAtOf = (item: z.infer<typeof eventSchema>) => {
  const epoch = item.ts_epoch ?? (item.ts_event !== undefined ? item.ts_event * 1000 : undefined);
  if (epoch !== undefined && Number.isFinite(epoch)) return new Date(epoch).toISOString();
  return item.date !== undefined && !Number.isNaN(Date.parse(item.date)) ? item.date : null;
};

const eventIdOf = (item: z.infer<typeof eventSchema>) =>
  [
    item["message-id"] ?? item.id ?? "",
    item.event,
    item.ts_epoch ?? item.ts_event ?? item.date ?? "",
  ]
    .join("|")
    .slice(0, EVENT_ID_MAX);

export const createBrevoWebhookVerifier = (readEnv: ReadEnv): EmailWebhookVerifier | null => {
  const secret = readEnv(EmailEnv.MarketingWebhookSecret)?.trim();
  if (!secret || secret.length < MIN_SECRET_LENGTH) return null;
  return {
    provider: BREVO_WEBHOOK_PROVIDER,
    verify: async ({ headers }: EmailWebhookRequest) => {
      const authorization = headers.get("authorization");
      if (!authorization?.startsWith(BEARER_PREFIX)) return false;
      return sameSecret(authorization.slice(BEARER_PREFIX.length), secret);
    },
    parse: (rawBody) => {
      const json: unknown = JSON.parse(rawBody);
      const parsed = z
        .array(eventSchema)
        .min(1)
        .safeParse(Array.isArray(json) ? json : [json]);
      if (!parsed.success) return null;
      return parsed.data.map((item): ParsedEmailEvent => ({
        eventId: eventIdOf(item),
        type: typeOf(item.event),
        recipient: item.email,
        occurredAt: occurredAtOf(item),
      }));
    },
  };
};
