import { logError } from "@/lib/shared/logger";
import { EMAIL_LOG_TAG, maskEmailDomain } from "@/lib/shared/email/config";
import { EmailTemplate, type EmailMessage, type EmailSender } from "@/lib/shared/email/types";

export const EMAIL_TEMPLATE_TAG = "template";
export const EMAIL_LOG_UNKNOWN_TEMPLATE = "unknown";

const KNOWN_TEMPLATES: ReadonlySet<string> = new Set(Object.values(EmailTemplate));

const templateOf = (message: EmailMessage) => {
  const tag = message.tags?.[EMAIL_TEMPLATE_TAG];
  return tag !== undefined && KNOWN_TEMPLATES.has(tag) ? tag : EMAIL_LOG_UNKNOWN_TEMPLATE;
};

export type EmailLogWriter = (...details: unknown[]) => void;

export const createLogEmailSender = (write: EmailLogWriter = logError): EmailSender => ({
  send: async (message: EmailMessage) => {
    write(EMAIL_LOG_TAG, templateOf(message), message.kind, maskEmailDomain(message.to));
    return { providerMessageId: null };
  },
});
