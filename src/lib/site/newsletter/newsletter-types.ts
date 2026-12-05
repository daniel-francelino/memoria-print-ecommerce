import { z } from "zod";
import type { Language } from "@/lib/shared/content/types";
import { NEWSLETTER_UNSUBSCRIBE_TOKEN_PATTERN } from "@/lib/shared/email/newsletter-unsubscribe-token";
import type { ValueOf } from "@/lib/shared/enums";

export const NewsletterLocale = { PtPt: "pt-PT", En: "en", Es: "es" } as const;
export type NewsletterLocale = ValueOf<typeof NewsletterLocale>;

const LOCALE_BY_LANGUAGE: Record<Language, NewsletterLocale> = {
  pt: NewsletterLocale.PtPt,
  en: NewsletterLocale.En,
  es: NewsletterLocale.Es,
};

export const newsletterLocaleOf = (language: Language): NewsletterLocale =>
  LOCALE_BY_LANGUAGE[language];

export const NewsletterSource = { Home: "home_newsletter", Account: "account" } as const;

export const NewsletterJoinStatus = {
  Sent: "sent",
  RateLimited: "rate_limited",
  Invalid: "invalid",
} as const;
export const NewsletterConfirmStatus = { Confirmed: "confirmed", Invalid: "invalid" } as const;
export const NewsletterUnsubscribeStatus = {
  Unsubscribed: "unsubscribed",
  Invalid: "invalid",
} as const;
export const NewsletterAccountState = { On: "on", Off: "off", SignedOut: "signed_out" } as const;
export const NewsletterAccountSetStatus = {
  Ok: "ok",
  SignedOut: "signed_out",
  RateLimited: "rate_limited",
  Invalid: "invalid",
} as const;

export const NewsletterFailure = {
  JoinFailed: "newsletter_join_failed",
  ConfirmFailed: "newsletter_confirm_failed",
  UnsubscribeFailed: "newsletter_unsubscribe_failed",
  AccountGetFailed: "newsletter_account_get_failed",
  AccountSetFailed: "newsletter_account_set_failed",
  AccountUnavailable: "newsletter_account_unavailable",
} as const;

export const NEWSLETTER_EMAIL_MAX = 254;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;
const HONEYPOT_MAX = 200;
const INPUT_EMAIL_MAX = 320;

export const newsletterEmailSchema = z.string().trim().email().max(NEWSLETTER_EMAIL_MAX);

export const joinNewsletterSchema = z
  .object({
    email: z.string().max(INPUT_EMAIL_MAX),
    locale: z.nativeEnum(NewsletterLocale),
    consent: z.boolean(),
    website: z.string().max(HONEYPOT_MAX),
  })
  .strict();
export type JoinNewsletterInput = z.infer<typeof joinNewsletterSchema>;

export const joinNewsletterOutputSchema = z.object({
  status: z.nativeEnum(NewsletterJoinStatus),
});
export type JoinNewsletterOutput = z.infer<typeof joinNewsletterOutputSchema>;

export const newsletterTokenSchema = z.object({ token: z.string().regex(TOKEN_PATTERN) }).strict();
export type NewsletterTokenInput = z.infer<typeof newsletterTokenSchema>;

export const newsletterUnsubscribeTokenSchema = z
  .object({ token: z.string().regex(NEWSLETTER_UNSUBSCRIBE_TOKEN_PATTERN) })
  .strict();

export const confirmNewsletterOutputSchema = z.object({
  status: z.nativeEnum(NewsletterConfirmStatus),
});
export type ConfirmNewsletterOutput = z.infer<typeof confirmNewsletterOutputSchema>;

export const unsubscribeNewsletterOutputSchema = z.object({
  status: z.nativeEnum(NewsletterUnsubscribeStatus),
});
export type UnsubscribeNewsletterOutput = z.infer<typeof unsubscribeNewsletterOutputSchema>;

export const getAccountNewsletterOutputSchema = z.object({
  status: z.nativeEnum(NewsletterAccountState),
});
export type GetAccountNewsletterOutput = z.infer<typeof getAccountNewsletterOutputSchema>;

export const setAccountNewsletterSchema = z.object({ on: z.boolean() }).strict();
export type SetAccountNewsletterInput = z.infer<typeof setAccountNewsletterSchema>;

export const setAccountNewsletterOutputSchema = z.object({
  status: z.nativeEnum(NewsletterAccountSetStatus),
});
export type SetAccountNewsletterOutput = z.infer<typeof setAccountNewsletterOutputSchema>;

export const newsletterConfirmAnswerSchema = z.object({ status: z.string() });
export const newsletterAccountGetAnswerSchema = z.union([
  z.object({ status: z.literal("ok"), subscribed: z.boolean() }),
  z.object({ status: z.literal("none") }),
]);
export const NewsletterRpcStatus = { Ok: "ok", None: "none", Invalid: "invalid" } as const;
export const newsletterAccountSetAnswerSchema = z.object({
  status: z.nativeEnum(NewsletterRpcStatus),
});
