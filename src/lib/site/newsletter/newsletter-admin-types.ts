import { z } from "zod";
import { pageField, pageSizeField } from "@/lib/shared/pagination";
import { NewsletterSource } from "./newsletter-types";

export const NEWSLETTER_ADMIN_STATUSES = ["pending", "active", "unsubscribed"] as const;
export const NEWSLETTER_ADMIN_LOCALES = ["pt-PT", "en", "es"] as const;

export type NewsletterAdminStatus = (typeof NEWSLETTER_ADMIN_STATUSES)[number];
export type NewsletterAdminLocale = (typeof NEWSLETTER_ADMIN_LOCALES)[number];

export const NEWSLETTER_ADMIN_PAGE_SIZE = 20;

export const newsletterStatusLabels: Record<NewsletterAdminStatus, string> = {
  pending: "Pendente",
  active: "Ativo",
  unsubscribed: "Cancelado",
};

export const newsletterLocaleLabels: Record<NewsletterAdminLocale, string> = {
  "pt-PT": "Português (PT)",
  en: "Inglês",
  es: "Espanhol",
};

const newsletterSourceLabels: Record<string, string> = {
  [NewsletterSource.Home]: "Página inicial",
  [NewsletterSource.Account]: "Conta",
};

export const newsletterSourceLabel = (source: string) => newsletterSourceLabels[source] ?? source;

export const newsletterAdminFiltersSchema = z
  .object({
    status: z.enum(NEWSLETTER_ADMIN_STATUSES).optional(),
    locale: z.enum(NEWSLETTER_ADMIN_LOCALES).optional(),
    page: pageField.default(1),
    pageSize: pageSizeField().default(NEWSLETTER_ADMIN_PAGE_SIZE),
  })
  .strict();

export const newsletterAdminExportSchema = z
  .object({
    status: z.enum(NEWSLETTER_ADMIN_STATUSES).optional(),
    locale: z.enum(NEWSLETTER_ADMIN_LOCALES).optional(),
  })
  .strict();

export type NewsletterAdminFilters = z.infer<typeof newsletterAdminFiltersSchema>;
export type NewsletterAdminExportFilters = z.infer<typeof newsletterAdminExportSchema>;

export type NewsletterSubscriberRow = {
  email: string;
  status: NewsletterAdminStatus;
  locale: NewsletterAdminLocale;
  source: string;
  createdAt: string;
};

export const newsletterRowOutputSchema = z.object({
  email: z.string(),
  status: z.enum(NEWSLETTER_ADMIN_STATUSES),
  locale: z.enum(NEWSLETTER_ADMIN_LOCALES),
  source: z.string(),
  created_at: z.string(),
  total: z.coerce.number().optional(),
});

export const newsletterRowsOutputSchema = z.array(newsletterRowOutputSchema);

export type NewsletterExportRow = NewsletterSubscriberRow & {
  consentTextVersion: string;
  consentedAt: string;
  confirmedAt: string | null;
};

export const newsletterExportOutputSchema = z.array(
  z.object({
    email: z.string(),
    status: z.enum(NEWSLETTER_ADMIN_STATUSES),
    locale: z.enum(NEWSLETTER_ADMIN_LOCALES),
    source: z.string(),
    consent_text_version: z.string(),
    consented_at: z.string(),
    confirmed_at: z.string().nullable(),
    created_at: z.string(),
    total: z.coerce.number(),
  }),
);

export const newsletterCountsOutputSchema = z.array(
  z.object({
    status: z.enum(NEWSLETTER_ADMIN_STATUSES),
    locale: z.enum(NEWSLETTER_ADMIN_LOCALES),
    total: z.coerce.number(),
  }),
);

export type NewsletterCountRow = z.infer<typeof newsletterCountsOutputSchema>[number];
