import { z } from "zod";
import {
  AccountRoute,
  REVIEW_TOKEN_PARAM,
  accountPath,
  reviewPagePath,
} from "@/lib/shared/content/store-paths";
import { DEFAULT_LANGUAGE_CODE, languageFromLocale } from "@/lib/shared/language";
import {
  renderEmail,
  NEWSLETTER_CONFIRM_PATH,
  NEWSLETTER_UNSUBSCRIBE_PATH,
  WAITLIST_CONFIRM_PATH,
  WAITLIST_FORGET_PATH,
  type TemplateInput,
} from "@/lib/shared/email/templates";
import { buildListUnsubscribeHeaders, isSafeHeaderValue } from "@/lib/shared/email/headers";
import {
  buildNewsletterUnsubscribeToken,
  NEWSLETTER_ONE_CLICK_PATH,
  newsletterUnsubscribeSecretOf,
} from "@/lib/shared/email/newsletter-unsubscribe-token";
import {
  EMAIL_JOB_KIND,
  EMAIL_MAX_ATTEMPTS,
  EmailKind,
  EmailNotConfiguredError,
  EmailPermanentError,
  EmailProviderConfigError,
  EmailAccountCodePurpose,
  EmailSecurityEvent,
  EmailTemplate,
  LatePaymentDecision,
  type EmailSender,
} from "@/lib/shared/email/types";
import {
  EMAIL_RECIPIENT_SECRET_ENV,
  EMAIL_RECIPIENT_SECRET_MISSING,
  EMAIL_SUPPRESSED_LOG_TAG,
  checkSuppression,
  emailRecipientSecretOf,
} from "@/lib/shared/jobs/email-suppression";
import { logError } from "@/lib/shared/logger";
import {
  JobDeferred,
  JobPermanentFailure,
  type JobContext,
  type JobHandler,
  type JobRpc,
} from "@/lib/shared/jobs/runner";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

export const SITE_URL_ENV = "SITE_URL";
export const SITE_URL_MISSING = "site_url_missing";
export const UNSUBSCRIBE_SECRET_ENV = "IP_HASH_SECRET";
export const UNSUBSCRIBE_SECRET_MISSING = "unsubscribe_secret_missing";
export const EMAIL_PROVIDER_CONFIG_LOG_TAG = "email_provider_config";
export const EMAIL_SCRUB_FAILED_LOG_TAG = "email_scrub_failed";
export const EMAIL_SCRUB_FAILED = "email_scrub_failed";

const languageOf = (locale: string) => languageFromLocale(locale) ?? DEFAULT_LANGUAGE_CODE;

const recipient = {
  to: z.string().max(254).email(),
  locale: z.string().min(2).max(10),
};
const orderCode = z.string().min(1).max(40);
const REVIEW_PRODUCT_NAME_MAX = 200;
const REVIEW_IDEMPOTENCY_PREFIX = "review_request:";
const REVIEW_TOKEN_PATTERN = /^[0-9a-f]{64}$/;

export const emailPayloadSchema = z.discriminatedUnion("template", [
  z.object({
    template: z.literal(EmailTemplate.OrderConfirmation),
    ...recipient,
    orderCode,
    totalCents: z.number().int().nonnegative(),
    currency: z.string().length(3),
  }),
  z.object({
    template: z.literal(EmailTemplate.TrackingCode),
    ...recipient,
    orderCode,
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
    orderCode,
    trackingUrl: z
      .string()
      .url()
      .refine((value) => value.startsWith("https://"))
      .nullable()
      .default(null),
    trackingCode: z.string().min(1).max(120).nullable().default(null),
  }),
  z.object({
    template: z.literal(EmailTemplate.ProductionNotice),
    ...recipient,
    orderCode,
  }),
  z.object({
    template: z.literal(EmailTemplate.DeliveryNotice),
    ...recipient,
    orderCode,
  }),
  z.object({
    template: z.literal(EmailTemplate.OrderCancelled),
    ...recipient,
    orderCode,
  }),
  z.object({
    template: z.literal(EmailTemplate.PaymentReminder),
    ...recipient,
    orderCode,
    checkoutId: z.string().uuid(),
    totalCents: z.number().int().positive(),
    currency: z.string().length(3),
  }),
  z.object({
    template: z.literal(EmailTemplate.LatePaymentDecision),
    ...recipient,
    orderCode,
    amountCents: z.number().int().positive(),
    currency: z.string().length(3),
    decision: z.nativeEnum(LatePaymentDecision),
  }),
  z.object({
    template: z.literal(EmailTemplate.ReviewRequest),
    ...recipient,
    productName: z.string().min(1).max(REVIEW_PRODUCT_NAME_MAX).refine(isSafeHeaderValue),
    token: z.string().regex(REVIEW_TOKEN_PATTERN),
    subscriberId: z.string().uuid().optional(),
    orderItemId: z.string().uuid().optional(),
  }),
]);
export type EmailPayload = z.infer<typeof emailPayloadSchema>;

export const withCurrentOrderKey = (payload: unknown): unknown => {
  if (typeof payload !== "object" || payload === null) return payload;
  const { orderNumber, ...rest } = payload as Record<string, unknown>;
  if (orderNumber === undefined || "orderCode" in rest) return payload;
  return { ...rest, orderCode: orderNumber };
};

export type EmailHandlerDeps = {
  sender: EmailSender;
  readEnv: (name: string) => string | undefined;
  now?: () => number;
  kindOf?: (template: EmailTemplate) => EmailKind;
};

const siteUrlOf = (readEnv: EmailHandlerDeps["readEnv"]) => {
  const raw = readEnv(SITE_URL_ENV)?.trim().replace(/\/+$/, "");
  if (!raw) throw new Error(SITE_URL_MISSING);
  return raw;
};

const optionalSiteUrlOf = (readEnv: EmailHandlerDeps["readEnv"]) =>
  readEnv(SITE_URL_ENV)?.trim().replace(/\/+$/, "") || undefined;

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
        ticketUrl: `${siteUrlOf(readEnv)}${accountPath(languageOf(payload.locale), AccountRoute.Support)}/${payload.ticketNumber}`,
      };
    case EmailTemplate.OrderCancelled:
      return {
        template: payload.template,
        orderCode: payload.orderCode,
        orderUrl: `${siteUrlOf(readEnv)}${accountPath(languageOf(payload.locale), AccountRoute.Orders)}/${encodeURIComponent(payload.orderCode)}`,
      };
    case EmailTemplate.PaymentReminder:
      return {
        template: payload.template,
        orderCode: payload.orderCode,
        totalCents: payload.totalCents,
        currency: payload.currency,
        payUrl: `${siteUrlOf(readEnv)}${accountPath(languageOf(payload.locale), AccountRoute.Orders)}/${encodeURIComponent(payload.orderCode)}`,
      };
    case EmailTemplate.ReviewRequest: {
      const reviewUrl = `${siteUrlOf(readEnv)}${reviewPagePath(languageOf(payload.locale))}#${REVIEW_TOKEN_PARAM}=${encodeURIComponent(payload.token)}`;
      if (!payload.subscriberId) throw new EmailPermanentError("review_unsubscribe_missing");
      const unsubscribeToken = await buildNewsletterUnsubscribeToken(
        unsubscribeSecretOf(readEnv),
        payload.subscriberId,
      );
      return {
        template: payload.template,
        productName: payload.productName,
        reviewUrl,
        unsubscribeUrl: `${siteUrlOf(readEnv)}${NEWSLETTER_UNSUBSCRIBE_PATH}?token=${encodeURIComponent(unsubscribeToken)}`,
      };
    }
    case EmailTemplate.AccountSecurityNotice:
    case EmailTemplate.ShippingNotice:
    case EmailTemplate.ProductionNotice:
    case EmailTemplate.DeliveryNotice:
    case EmailTemplate.LatePaymentDecision:
      return payload;
  }
};

export const HTML_TEMPLATES: ReadonlySet<EmailTemplate> = new Set([
  EmailTemplate.AccountCode,
  EmailTemplate.TrackingCode,
  EmailTemplate.AccountSecurityNotice,
  EmailTemplate.NewsletterConfirm,
  EmailTemplate.WaitlistConfirmation,
  EmailTemplate.SupportReceived,
  EmailTemplate.SupportReply,
  EmailTemplate.PaymentReminder,
  EmailTemplate.ReviewRequest,
]);

const unsubscribeHeadersOf = (unsubscribeUrl: string) =>
  buildListUnsubscribeHeaders({
    httpsUrl: unsubscribeUrl.replace(NEWSLETTER_UNSUBSCRIBE_PATH, NEWSLETTER_ONE_CLICK_PATH),
    oneClick: true,
  });

const DEFER_SECONDS = 3600;

const defaultKindOf = (template: EmailTemplate): EmailKind =>
  template === EmailTemplate.ReviewRequest ? EmailKind.Marketing : EmailKind.Transactional;

const recipientSecretOf = (readEnv: EmailHandlerDeps["readEnv"]) => {
  const secret = emailRecipientSecretOf(readEnv(EMAIL_RECIPIENT_SECRET_ENV), import.meta.env.PROD);
  if (!secret) throw new Error(EMAIL_RECIPIENT_SECRET_MISSING);
  return secret;
};

const scrub = (rpc: JobRpc, job: JobContext) =>
  rpc(ServiceRpc.JobsScrubPayload, { p_id: job.id, p_token: job.claimToken });

const scrubSurfacingFailure = async (
  rpc: JobRpc,
  job: JobContext,
  template: string | undefined,
) => {
  try {
    await scrub(rpc, job);
    return true;
  } catch {
    logError(EMAIL_SCRUB_FAILED_LOG_TAG, EMAIL_SCRUB_FAILED, template);
    return false;
  }
};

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

const isReviewLive = async (
  payload: Extract<EmailPayload, { template: typeof EmailTemplate.ReviewRequest }>,
  rpc: JobRpc,
) =>
  Boolean(payload.subscriberId && payload.orderItemId) &&
  (await rpc(ServiceRpc.ReviewRequestLive, {
    p_item: payload.orderItemId,
    p_token: payload.token,
  })) === true;

const isSendable = async (payload: EmailPayload, rpc: JobRpc, now: number) => {
  if (payload.template === EmailTemplate.ReviewRequest) return isReviewLive(payload, rpc);
  if (payload.template === EmailTemplate.PaymentReminder) {
    return (
      (await rpc(ServiceRpc.ShopPaymentReminderLive, { p_checkout: payload.checkoutId })) === true
    );
  }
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

const ReviewRelease = { Failed: "failed", Dropped: "dropped", Suppressed: "suppressed" } as const;
type ReviewRelease = (typeof ReviewRelease)[keyof typeof ReviewRelease];

const releaseReview = async (
  rpc: JobRpc,
  payload: EmailPayload | undefined,
  outcome: ReviewRelease,
) => {
  if (payload?.template !== EmailTemplate.ReviewRequest || !payload.orderItemId) return;
  try {
    await rpc(ServiceRpc.ReviewRequestSendFailed, {
      p_item: payload.orderItemId,
      p_token: payload.token,
      p_outcome: outcome,
    });
  } catch {
    logError(EMAIL_SCRUB_FAILED_LOG_TAG, EMAIL_SCRUB_FAILED, payload.template);
  }
};

type FailContext = {
  rpc: JobRpc;
  job: JobContext;
  payload: EmailPayload | undefined;
  now: number;
};

const failPermanent = async ({ rpc, job, payload }: FailContext) => {
  await releaseReview(rpc, payload, ReviewRelease.Dropped);
  const scrubbed = await scrubSurfacingFailure(rpc, job, payload?.template);
  throw scrubbed ? new JobPermanentFailure() : new Error(EMAIL_SCRUB_FAILED);
};

const failHandler = async (error: unknown, context: FailContext): Promise<void> => {
  const { rpc, job, payload, now } = context;
  if (error instanceof EmailProviderConfigError) {
    logError(EMAIL_PROVIDER_CONFIG_LOG_TAG, error.reason, payload?.template);
  }
  if (error instanceof EmailNotConfiguredError) return deferOrScrub(rpc, job, payload, now);
  if (error instanceof EmailPermanentError) return failPermanent(context);
  if (job.attempts >= (job.maxAttempts ?? EMAIL_MAX_ATTEMPTS)) {
    await releaseReview(rpc, payload, ReviewRelease.Failed);
    await scrubSurfacingFailure(rpc, job, payload?.template);
  }
  throw error;
};

const idempotencyKeyOf = (payload: EmailPayload, jobId: string): string =>
  payload.template === EmailTemplate.ReviewRequest && payload.orderItemId
    ? `${REVIEW_IDEMPOTENCY_PREFIX}${payload.orderItemId}`
    : jobId;

export const createEmailSendHandler = ({
  sender,
  readEnv,
  now = Date.now,
  kindOf = defaultKindOf,
}: EmailHandlerDeps): JobHandler => {
  const deliver = async (payload: EmailPayload, job: JobContext, rpc: JobRpc) => {
    const input = await inputOf(payload, readEnv);
    const { subject, text, html } = renderEmail(payload.locale, input, {
      siteUrl: optionalSiteUrlOf(readEnv),
    });
    const headers =
      input.template === EmailTemplate.NewsletterConfirm
        ? unsubscribeHeadersOf(input.unsubscribeUrl)
        : input.template === EmailTemplate.ReviewRequest && input.unsubscribeUrl
          ? unsubscribeHeadersOf(input.unsubscribeUrl)
          : {};
    const kind = kindOf(payload.template);
    const decision = await checkSuppression(rpc, recipientSecretOf(readEnv), payload.to, kind);
    if (decision.suppressed) {
      logError(EMAIL_SUPPRESSED_LOG_TAG, decision.reason, payload.template);
      await releaseReview(rpc, payload, ReviewRelease.Suppressed);
      return;
    }
    await sender.send(
      {
        to: payload.to,
        idempotencyKey: idempotencyKeyOf(payload, job.id),
        kind,
        tags: { template: payload.template },
        subject,
        text,
        ...(HTML_TEMPLATES.has(payload.template) ? { html } : {}),
        ...(Object.keys(headers).length > 0 ? { headers } : {}),
      },
      job.signal,
    );
  };
  return async (job, rpc) => {
    job.signal.throwIfAborted();
    if (!hasPayload(job)) return;
    let payload: EmailPayload | undefined;
    try {
      payload = emailPayloadSchema.parse(withCurrentOrderKey(job.payload));
      if (await isSendable(payload, rpc, now())) await deliver(payload, job, rpc);
      else await releaseReview(rpc, payload, ReviewRelease.Dropped);
      await scrub(rpc, job);
    } catch (error) {
      return failHandler(error, { rpc, job, payload, now: now() });
    }
  };
};

export const createEmailHandlers = (deps: EmailHandlerDeps) => ({
  [EMAIL_JOB_KIND]: createEmailSendHandler(deps),
});
