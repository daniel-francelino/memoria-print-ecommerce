import { z } from "zod";
import {
  renderEmail,
  NEWSLETTER_CONFIRM_PATH,
  NEWSLETTER_UNSUBSCRIBE_PATH,
  SUPPORT_TICKET_PATH,
  WAITLIST_CONFIRM_PATH,
  WAITLIST_FORGET_PATH,
  type TemplateInput,
} from "@/lib/shared/email/templates";
import {
  buildNewsletterUnsubscribeToken,
  newsletterUnsubscribeSecretOf,
} from "@/lib/shared/email/newsletter-unsubscribe-token";
import {
  EMAIL_JOB_KIND,
  EMAIL_MAX_ATTEMPTS,
  EmailNotConfiguredError,
  EmailAccountCodePurpose,
  EmailSecurityEvent,
  EmailTemplate,
  type EmailSender,
} from "@/lib/shared/email/types";
import {
  JobDeferred,
  type JobContext,
  type JobHandler,
  type JobRpc,
} from "@/lib/shared/jobs/runner";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

export const SITE_URL_ENV = "SITE_URL";
export const SITE_URL_MISSING = "site_url_missing";
export const UNSUBSCRIBE_SECRET_ENV = "IP_HASH_SECRET";
export const UNSUBSCRIBE_SECRET_MISSING = "unsubscribe_secret_missing";

const recipient = {
  to: z.string().max(254).email(),
  locale: z.string().min(2).max(10),
};
const orderNumber = z.string().min(1).max(40);

export const emailPayloadSchema = z.discriminatedUnion("template", [
  z.object({
    template: z.literal(EmailTemplate.OrderConfirmation),
    ...recipient,
    orderNumber,
    totalCents: z.number().int().nonnegative(),
    currency: z.string().length(3),
  }),
  z.object({
    template: z.literal(EmailTemplate.TrackingCode),
    ...recipient,
    orderNumber,
    codeId: z.string().uuid(),
    code: z.string().regex(/^[0-9]{6}$/),
    expiresAt: z.string().datetime({ offset: true }),
    ttlMinutes: z.number().int().positive(),
  }),
  z.object({
    template: z.literal(EmailTemplate.AccountCode),
    ...recipient,
    codeId: z.string().uuid(),
    code: z.string().regex(/^[0-9]{6}$/),
    expiresAt: z.string().datetime({ offset: true }),
    ttlMinutes: z.number().int().positive(),
    purpose: z
      .enum([EmailAccountCodePurpose.LinkGoogle, EmailAccountCodePurpose.ChangeEmail])
      .optional(),
  }),
  z.object({
    template: z.literal(EmailTemplate.AccountSecurityNotice),
    ...recipient,
    event: z.nativeEnum(EmailSecurityEvent),
    expiresAt: z.string().datetime({ offset: true }).optional(),
  }),
  z.object({
    template: z.literal(EmailTemplate.WaitlistConfirmation),
    ...recipient,
    token: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
  }),
  z.object({
    template: z.literal(EmailTemplate.NewsletterConfirm),
    ...recipient,
    token: z.string().regex(/^[A-Za-z0-9_-]{16,128}$/),
    subscriberId: z.string().uuid(),
  }),
  z.object({
    template: z.enum([EmailTemplate.SupportReceived, EmailTemplate.SupportReply]),
    ...recipient,
    ticketNumber: z.number().int().positive(),
  }),
  z.object({
    template: z.literal(EmailTemplate.ShippingNotice),
    ...recipient,
    orderNumber,
    trackingUrl: z
      .string()
      .url()
      .refine((value) => value.startsWith("https://"))
      .nullable()
      .default(null),
    trackingCode: z.string().min(1).max(120).nullable().default(null),
  }),
  z.object({
    template: z.literal(EmailTemplate.DeliveryNotice),
    ...recipient,
    orderNumber,
  }),
]);
export type EmailPayload = z.infer<typeof emailPayloadSchema>;

export type EmailHandlerDeps = {
  sender: EmailSender;
  readEnv: (name: string) => string | undefined;
  now?: () => number;
};

const siteUrlOf = (readEnv: EmailHandlerDeps["readEnv"]) => {
  const raw = readEnv(SITE_URL_ENV)?.trim().replace(/\/+$/, "");
  if (!raw) throw new Error(SITE_URL_MISSING);
  return raw;
};

const unsubscribeSecretOf = (readEnv: EmailHandlerDeps["readEnv"]) => {
  const secret = newsletterUnsubscribeSecretOf(
    readEnv(UNSUBSCRIBE_SECRET_ENV),
    import.meta.env.PROD,
  );
  if (!secret) throw new Error(UNSUBSCRIBE_SECRET_MISSING);
  return secret;
};

const inputOf = async (
  payload: EmailPayload,
  readEnv: EmailHandlerDeps["readEnv"],
): Promise<TemplateInput> => {
  switch (payload.template) {
    case EmailTemplate.OrderConfirmation:
      return payload;
    case EmailTemplate.TrackingCode:
      return { ...payload, minutes: payload.ttlMinutes };
    case EmailTemplate.AccountCode:
      return { ...payload, minutes: payload.ttlMinutes };
    case EmailTemplate.WaitlistConfirmation: {
      const base = siteUrlOf(readEnv);
      const token = encodeURIComponent(payload.token);
      return {
        template: payload.template,
        confirmUrl: `${base}${WAITLIST_CONFIRM_PATH}?token=${token}`,
        forgetUrl: `${base}${WAITLIST_FORGET_PATH}?token=${token}`,
      };
    }
    case EmailTemplate.NewsletterConfirm: {
      const base = siteUrlOf(readEnv);
      const unsubscribeToken = await buildNewsletterUnsubscribeToken(
        unsubscribeSecretOf(readEnv),
        payload.subscriberId,
      );
      return {
        template: payload.template,
        confirmUrl: `${base}${NEWSLETTER_CONFIRM_PATH}?token=${encodeURIComponent(payload.token)}`,
        unsubscribeUrl: `${base}${NEWSLETTER_UNSUBSCRIBE_PATH}?token=${encodeURIComponent(unsubscribeToken)}`,
      };
    }
    case EmailTemplate.SupportReceived:
    case EmailTemplate.SupportReply:
      return {
        template: payload.template,
        ticketNumber: payload.ticketNumber,
        ticketUrl: `${siteUrlOf(readEnv)}${SUPPORT_TICKET_PATH}/${payload.ticketNumber}`,
      };
    case EmailTemplate.AccountSecurityNotice:
    case EmailTemplate.ShippingNotice:
    case EmailTemplate.DeliveryNotice:
      return payload;
  }
};

const DEFER_SECONDS = 3600;

const scrub = (rpc: JobRpc, job: JobContext) =>
  rpc(ServiceRpc.JobsScrubPayload, { p_id: job.id, p_token: job.claimToken });

const hasPayload = (job: JobContext) => Object.keys(job.payload ?? {}).length > 0;

const diesBefore = (payload: EmailPayload, deadline: number) =>
  (payload.template === EmailTemplate.TrackingCode ||
    payload.template === EmailTemplate.AccountCode ||
    (payload.template === EmailTemplate.AccountSecurityNotice &&
      payload.expiresAt !== undefined)) &&
  Date.parse(payload.expiresAt as string) <= deadline;

const deferOrScrub = async (
  rpc: JobRpc,
  job: JobContext,
  payload: EmailPayload | undefined,
  now: number,
) => {
  if (!payload || !diesBefore(payload, now + DEFER_SECONDS * 1000)) {
    throw new JobDeferred(DEFER_SECONDS);
  }
  await scrub(rpc, job);
};

const isSendable = async (payload: EmailPayload, rpc: JobRpc, now: number) => {
  if (payload.template === EmailTemplate.AccountSecurityNotice) {
    return payload.expiresAt === undefined || Date.parse(payload.expiresAt) > now;
  }
  if (
    payload.template !== EmailTemplate.TrackingCode &&
    payload.template !== EmailTemplate.AccountCode
  ) {
    return true;
  }
  if (Date.parse(payload.expiresAt) <= now) return false;
  const liveRpc =
    payload.template === EmailTemplate.TrackingCode
      ? ServiceRpc.ShopTrackingCodeLive
      : ServiceRpc.CustomerLoginCodeLive;
  return (await rpc(liveRpc, { p_id: payload.codeId })) === true;
};

export const createEmailSendHandler =
  ({ sender, readEnv, now = Date.now }: EmailHandlerDeps): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    if (!hasPayload(job)) return;
    let payload: EmailPayload | undefined;
    try {
      payload = emailPayloadSchema.parse(job.payload);
      if (await isSendable(payload, rpc, now())) {
        const rendered = renderEmail(payload.locale, await inputOf(payload, readEnv));
        await sender.send({ to: payload.to, idempotencyKey: job.id, ...rendered }, job.signal);
      }
      await scrub(rpc, job);
    } catch (error) {
      if (error instanceof EmailNotConfiguredError) return deferOrScrub(rpc, job, payload, now());
      const last = job.attempts >= (job.maxAttempts ?? EMAIL_MAX_ATTEMPTS);
      if (last) await scrub(rpc, job).catch(() => undefined);
      throw error;
    }
  };

export const createEmailHandlers = (deps: EmailHandlerDeps) => ({
  [EMAIL_JOB_KIND]: createEmailSendHandler(deps),
});
