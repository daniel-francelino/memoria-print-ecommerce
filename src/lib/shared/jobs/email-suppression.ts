import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";
import { maskEmailDomain } from "@/lib/shared/email/config";
import { newsletterUnsubscribeSecretOf } from "@/lib/shared/email/newsletter-unsubscribe-token";
import { EmailKind } from "@/lib/shared/email/types";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";

export const EMAIL_RECIPIENT_SECRET_ENV = "IP_HASH_SECRET";
export const EMAIL_RECIPIENT_SECRET_MISSING = "email_recipient_secret_missing";
export const EMAIL_SUPPRESSION_INVALID_ANSWER = "email_suppression_invalid_answer";
export const EMAIL_SUPPRESSED_LOG_TAG = "email_suppressed";
export const EMAIL_RECIPIENT_HASH_PREFIX = "email-recipient:";
export const EMAIL_DOMAIN_MAX_LENGTH = 80;

export const EmailEventType = {
  Delivered: "delivered",
  HardBounce: "hard_bounce",
  SoftBounce: "soft_bounce",
  Complaint: "complaint",
  Other: "other",
} as const;
export type EmailEventType = ValueOf<typeof EmailEventType>;

export const EmailSuppressionReason = {
  HardBounce: "hard_bounce",
  Complaint: "complaint",
  Manual: "manual",
} as const;
export type EmailSuppressionReason = ValueOf<typeof EmailSuppressionReason>;

export type EmailRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

const checkSchema = z.object({
  suppressed: z.boolean(),
  reason: z.string().nullable(),
});

export const emailRecipientSecretOf = (raw: string | undefined, production: boolean) =>
  newsletterUnsubscribeSecretOf(raw, production);

export const normalizeRecipient = (address: string) => address.trim().toLowerCase();

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

export const recipientHashOf = async (secret: string, address: string): Promise<string> => {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(EMAIL_RECIPIENT_HASH_PREFIX + normalizeRecipient(address)),
  );
  return hex(new Uint8Array(mac));
};

export const recipientDomainOf = (address: string) =>
  maskEmailDomain(normalizeRecipient(address)).slice(0, EMAIL_DOMAIN_MAX_LENGTH);

export type SuppressionDecision = { suppressed: boolean; reason: string | null };

export const checkSuppression = async (
  rpc: EmailRpc,
  secret: string,
  address: string,
  kind: EmailKind = EmailKind.Transactional,
): Promise<SuppressionDecision> => {
  const answer = checkSchema.safeParse(
    await rpc(ServiceRpc.EmailSuppressionCheck, {
      p_recipient_hash: await recipientHashOf(secret, address),
      p_kind: kind,
    }),
  );
  if (!answer.success) throw new Error(EMAIL_SUPPRESSION_INVALID_ANSWER);
  return answer.data;
};
