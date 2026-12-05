import { z } from "zod";
import { EMAIL_DISPLAY_NAME } from "@/lib/shared/email/config";
import { sanitizeEmailHeaders, isSafeHeaderValue } from "@/lib/shared/email/headers";
import {
  HTTP_TIMEOUT_MS,
  HttpFailure,
  classifyHttpStatus,
  type EmailFetch,
} from "@/lib/shared/email/http-sender";
import {
  EmailPermanentError,
  EmailProviderConfigError,
  EmailRetryableError,
  type EmailMessage,
  type EmailSender,
} from "@/lib/shared/email/types";

export const BREVO_API_KEY_HEADER = "api-key";

export type BrevoEmailConfig = {
  endpoint: string;
  apiKey: string;
  from: string;
  replyTo?: string | undefined;
  fetchImpl?: EmailFetch;
  timeoutMs?: number;
};

const responseSchema = z.object({ messageId: z.string().min(1).max(200) }).passthrough();

const assertSafeFields = (config: BrevoEmailConfig, message: EmailMessage) => {
  if (
    !isSafeHeaderValue(config.from) ||
    (config.replyTo !== undefined && !isSafeHeaderValue(config.replyTo))
  ) {
    throw new EmailProviderConfigError(HttpFailure.UnsafeConfigAddress);
  }
  const payloadFields = [message.to, message.subject, message.replyTo];
  if (payloadFields.some((field) => field !== undefined && !isSafeHeaderValue(field))) {
    throw new EmailPermanentError(HttpFailure.UnsafeField);
  }
};

export const buildBrevoRequest = (config: BrevoEmailConfig, message: EmailMessage) => {
  assertSafeFields(config, message);
  const replyTo = message.replyTo ?? config.replyTo;
  const headers = sanitizeEmailHeaders(message.headers);
  const tags = Object.values(message.tags ?? {});
  const body = {
    sender: { name: EMAIL_DISPLAY_NAME, email: config.from },
    to: [{ email: message.to }],
    subject: message.subject,
    textContent: message.text,
    ...(message.html ? { htmlContent: message.html } : {}),
    ...(replyTo ? { replyTo: { email: replyTo } } : {}),
    ...(Object.keys(headers).length > 0 ? { headers } : {}),
    ...(tags.length > 0 ? { tags } : {}),
  };
  return {
    url: config.endpoint,
    init: {
      method: "POST" as const,
      redirect: "error" as const,
      headers: {
        "content-type": "application/json",
        accept: "application/json",
        [BREVO_API_KEY_HEADER]: config.apiKey,
      },
      body: JSON.stringify(body),
    },
  };
};

const withTimeout = (signal: AbortSignal | undefined, ms: number) => {
  const timeout = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, timeout]) : timeout;
};

export const createBrevoEmailSender = (config: BrevoEmailConfig): EmailSender => ({
  send: async (message, signal) => {
    const request = buildBrevoRequest(config, message);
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
    return { providerMessageId: parsed?.success ? parsed.data.messageId : null };
  },
});
