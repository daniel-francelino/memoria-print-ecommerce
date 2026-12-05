import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";
import {
  EmailEnv,
  EmailProviderName,
  providerNameOf,
  type ReadEnv,
} from "@/lib/shared/email/config";
import {
  BREVO_WEBHOOK_PROVIDER,
  createBrevoWebhookVerifier,
} from "@/lib/shared/jobs/email-webhook-brevo";
import { createResendWebhookVerifier } from "@/lib/shared/jobs/email-webhook-resend";
import {
  EMAIL_RECIPIENT_SECRET_ENV,
  type EmailEventType,
  emailRecipientSecretOf,
  recipientDomainOf,
  recipientHashOf,
  type EmailRpc,
} from "@/lib/shared/jobs/email-suppression";
import { logError } from "@/lib/shared/logger";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

export const EMAIL_WEBHOOK_MAX_BODY_BYTES = 262_144;
export const EMAIL_WEBHOOK_MAX_EVENTS = 100;
export const EMAIL_WEBHOOK_ALLOWED_METHOD = "POST";
const LOG_TAG = "email_webhook";
const DIGITS = /^\d+$/;

export const EmailWebhookStatus = {
  Ok: 200,
  BadRequest: 400,
  Unauthorized: 401,
  MethodNotAllowed: 405,
  TooLarge: 413,
  ServerError: 500,
  Unavailable: 503,
} as const;

export const EmailWebhookOutcome = {
  Processed: "processed",
  NoProvider: "no_provider",
  ConfigInvalid: "config_invalid",
  Unauthorized: "unauthorized",
  PayloadRejected: "payload_rejected",
  TooLarge: "too_large",
  InboxFailed: "inbox_failed",
  ProcessingFailed: "processing_failed",
} as const;
export type EmailWebhookOutcome = ValueOf<typeof EmailWebhookOutcome>;

export type EmailWebhookRequest = { rawBody: string; headers: Headers };

export type ParsedEmailEvent = {
  eventId: string;
  type: EmailEventType;
  recipient: string;
  occurredAt: string | null;
};

export type EmailWebhookVerifier = {
  provider: string;
  verify: (request: EmailWebhookRequest) => Promise<boolean>;
  parse: (rawBody: string, headers: Headers) => ParsedEmailEvent[] | null;
};

export type EmailWebhookVerifierFactory = (readEnv: ReadEnv) => EmailWebhookVerifier | null;

export const EMAIL_WEBHOOK_VERIFIERS: Readonly<Record<string, EmailWebhookVerifierFactory>> = {
  [EmailProviderName.Http]: createResendWebhookVerifier,
};

export const resolveEmailWebhookVerifier = (
  readEnv: ReadEnv,
  registry: Readonly<Record<string, EmailWebhookVerifierFactory>> = EMAIL_WEBHOOK_VERIFIERS,
): EmailWebhookVerifier | null => {
  const provider = providerNameOf(readEnv(EmailEnv.Provider));
  if (provider === null) return null;
  const factory = Object.hasOwn(registry, provider) ? registry[provider] : undefined;
  return factory ? factory(readEnv) : null;
};

const ingestAnswerSchema = z.object({
  event_id: z.string().uuid(),
  state: z.string(),
  duplicate: z.boolean(),
});

const STATE_PROCESSED = "processed";

export type EmailWebhookDeps = {
  readEnv: ReadEnv;
  rpc: EmailRpc;
  verifiers?: Readonly<Record<string, EmailWebhookVerifierFactory>>;
  production?: boolean;
};

export const EMAIL_WEBHOOK_PROVIDER_PARAM = "provider";

const isMarketingWebhook = (request: Request) => {
  try {
    return (
      new URL(request.url).searchParams.get(EMAIL_WEBHOOK_PROVIDER_PARAM) === BREVO_WEBHOOK_PROVIDER
    );
  } catch {
    return false;
  }
};

const reply = (status: number, headers?: Record<string, string>) =>
  new Response(null, { status, ...(headers ? { headers } : {}) });

export const readLimitedEmailBody = async (
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<string | null> => {
  if (body === null) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(joined);
};

const isVerified = async (verifier: EmailWebhookVerifier, request: EmailWebhookRequest) => {
  try {
    return await verifier.verify(request);
  } catch {
    return false;
  }
};

const parsedEvents = (verifier: EmailWebhookVerifier, rawBody: string, headers: Headers) => {
  try {
    const events = verifier.parse(rawBody, headers);
    return events !== null && events.length <= EMAIL_WEBHOOK_MAX_EVENTS ? events : null;
  } catch {
    return null;
  }
};

const storeAndProcess = async (
  rpc: EmailRpc,
  provider: string,
  secret: string,
  event: ParsedEmailEvent,
): Promise<EmailWebhookOutcome> => {
  let stored: z.infer<typeof ingestAnswerSchema> | null = null;
  try {
    const answer = ingestAnswerSchema.safeParse(
      await rpc(ServiceRpc.EmailEventIngest, {
        p_provider: provider,
        p_event_id: event.eventId,
        p_type: event.type,
        p_recipient_hash: await recipientHashOf(secret, event.recipient),
        p_recipient_domain: recipientDomainOf(event.recipient),
        p_occurred_at: event.occurredAt,
      }),
    );
    stored = answer.success ? answer.data : null;
  } catch {
    stored = null;
  }
  if (stored === null) return EmailWebhookOutcome.InboxFailed;
  if (stored.state === STATE_PROCESSED) return EmailWebhookOutcome.Processed;
  try {
    await rpc(ServiceRpc.EmailEventProcess, { p_event: stored.event_id });
    return EmailWebhookOutcome.Processed;
  } catch {
    return EmailWebhookOutcome.ProcessingFailed;
  }
};

export async function handleEmailWebhook(
  request: Request,
  deps: EmailWebhookDeps,
): Promise<Response> {
  const verifier = isMarketingWebhook(request)
    ? createBrevoWebhookVerifier(deps.readEnv)
    : resolveEmailWebhookVerifier(deps.readEnv, deps.verifiers);
  if (verifier === null) return reply(EmailWebhookStatus.Unavailable);
  const secret = emailRecipientSecretOf(
    deps.readEnv(EMAIL_RECIPIENT_SECRET_ENV),
    deps.production ?? import.meta.env.PROD,
  );
  if (secret === null) {
    logError(LOG_TAG, EmailWebhookOutcome.ConfigInvalid);
    return reply(EmailWebhookStatus.Unavailable);
  }
  if (request.method !== EMAIL_WEBHOOK_ALLOWED_METHOD) {
    return reply(EmailWebhookStatus.MethodNotAllowed, { Allow: EMAIL_WEBHOOK_ALLOWED_METHOD });
  }
  const declared = request.headers.get("content-length");
  if (declared !== null && !DIGITS.test(declared)) return reply(EmailWebhookStatus.BadRequest);
  if (declared !== null && Number(declared) > EMAIL_WEBHOOK_MAX_BODY_BYTES) {
    return reply(EmailWebhookStatus.TooLarge);
  }
  const rawBody = await readLimitedEmailBody(request.body, EMAIL_WEBHOOK_MAX_BODY_BYTES);
  if (rawBody === null) return reply(EmailWebhookStatus.TooLarge);
  if (!(await isVerified(verifier, { rawBody, headers: request.headers }))) {
    logError(LOG_TAG, EmailWebhookOutcome.Unauthorized);
    return reply(EmailWebhookStatus.Unauthorized);
  }
  const events = parsedEvents(verifier, rawBody, request.headers);
  if (events === null) {
    logError(LOG_TAG, EmailWebhookOutcome.PayloadRejected);
    return reply(EmailWebhookStatus.BadRequest);
  }
  let failed: EmailWebhookOutcome | null = null;
  for (const event of events) {
    const outcome = await storeAndProcess(deps.rpc, verifier.provider, secret, event);
    if (outcome !== EmailWebhookOutcome.Processed) failed = outcome;
  }
  if (failed !== null) {
    logError(LOG_TAG, failed);
    return reply(EmailWebhookStatus.ServerError);
  }
  return reply(EmailWebhookStatus.Ok);
}
