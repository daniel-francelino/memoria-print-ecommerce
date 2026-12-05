import { z } from "zod";
import { isSafeHeaderValue, sanitizeEmailHeaders } from "@/lib/shared/email/headers";
import { EMAIL_DISPLAY_NAME, EmailEnv, type ReadEnv } from "@/lib/shared/email/config";
import {
  EmailPermanentError,
  EmailProviderConfigError,
  EmailRetryableError,
  type EmailKind,
  type EmailMessage,
  type EmailSender,
} from "@/lib/shared/email/types";

export const HTTP_IDEMPOTENCY_HEADER = "Idempotency-Key";
export const HTTP_TIMEOUT_MS = 10_000;
export const HTTP_RETRYABLE_STATUSES: ReadonlySet<number> = new Set([408, 425, 429]);
export const HTTP_PAYLOAD_REJECTED_STATUSES: ReadonlySet<number> = new Set([400, 413]);

export const HttpFailure = {
  Status: "email_http_status",
  Network: "email_http_network",
  Timeout: "email_http_timeout",
  BadResponse: "email_http_bad_response",
  UnsafeField: "email_http_unsafe_field",
  UnsafeConfigAddress: "email_http_unsafe_config_address",
} as const;

export type EmailFetch = (input: string, init: RequestInit) => Promise<Response>;

export type HttpEmailConfig = {
  endpoint: string;
  apiKey: string;
  from: Readonly<Record<EmailKind, string>>;
  replyTo?: string | undefined;
  fetchImpl?: EmailFetch;
  timeoutMs?: number;
};

export type HttpEmailRequest = {
  url: string;
  init: {
    method: "POST";
    redirect: "error";
    headers: Record<string, string>;
    body: string;
  };
};

const responseSchema = z.object({ id: z.string().min(1).max(200) }).passthrough();

export const formatFromAddress = (address: string) => `${EMAIL_DISPLAY_NAME} <${address}>`;

export const readHttpFromAddresses = (readEnv: ReadEnv) => {
  const transactional = readEnv(EmailEnv.FromTransactional)?.trim();
  const marketing = readEnv(EmailEnv.FromMarketing)?.trim();
  return { transactional, marketing };
};

const assertSafeFields = (config: HttpEmailConfig, message: EmailMessage) => {
  if (
    !isSafeHeaderValue(config.from[message.kind]) ||
    (config.replyTo !== undefined && !isSafeHeaderValue(config.replyTo))
  ) {
    throw new EmailProviderConfigError(HttpFailure.UnsafeConfigAddress);
  }
  const payloadFields = [message.to, message.subject, message.replyTo];
  if (payloadFields.some((field) => field !== undefined && !isSafeHeaderValue(field))) {
    throw new EmailPermanentError(HttpFailure.UnsafeField);
  }
};

export const buildHttpEmailRequest = (
  config: HttpEmailConfig,
  message: EmailMessage,
): HttpEmailRequest => {
  const replyTo = message.replyTo ?? config.replyTo;
  assertSafeFields(config, message);
  const body = {
    from: formatFromAddress(config.from[message.kind]),
    to: [message.to],
    subject: message.subject,
    text: message.text,
    ...(message.html ? { html: message.html } : {}),
    ...(replyTo ? { reply_to: replyTo } : {}),
    headers: sanitizeEmailHeaders(message.headers),
    tags: Object.entries(message.tags ?? {}).map(([name, value]) => ({ name, value })),
  };
  return {
    url: config.endpoint,
    init: {
      method: "POST",
      redirect: "error",
      headers: {
        "content-type": "application/json",
        authorization: `Bearer ${config.apiKey}`,
        [HTTP_IDEMPOTENCY_HEADER]: message.idempotencyKey,
      },
      body: JSON.stringify(body),
    },
  };
};

export const classifyHttpStatus = (status: number) => {
  const reason = `${HttpFailure.Status}:${status}`;
  if (HTTP_RETRYABLE_STATUSES.has(status) || status >= 500) return new EmailRetryableError(reason);
  if (HTTP_PAYLOAD_REJECTED_STATUSES.has(status)) return new EmailPermanentError(reason);
  return new EmailProviderConfigError(reason);
};

const withTimeout = (signal: AbortSignal | undefined, ms: number) => {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
};

export const createHttpEmailSender = (config: HttpEmailConfig): EmailSender => ({
  send: async (message, signal) => {
    const request = buildHttpEmailRequest(config, message);
    const doFetch = config.fetchImpl ?? fetch;
    let response: Response;
    try {
      response = await doFetch(request.url, {
        ...request.init,
        signal: withTimeout(signal, config.timeoutMs ?? HTTP_TIMEOUT_MS),
      });
    } catch (error) {
      signal?.throwIfAborted();
      const timedOut = error instanceof Error && error.name === "TimeoutError";
      throw new EmailRetryableError(timedOut ? HttpFailure.Timeout : HttpFailure.Network);
    }
    if (!response.ok) throw classifyHttpStatus(response.status);
    const parsed = await response
      .json()
      .then((value: unknown) => responseSchema.safeParse(value))
      .catch(() => null);
    return { providerMessageId: parsed?.success ? parsed.data.id : null };
  },
});
