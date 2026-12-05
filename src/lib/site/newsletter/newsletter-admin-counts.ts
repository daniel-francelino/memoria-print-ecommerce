import {
  NEWSLETTER_ADMIN_LOCALES,
  NEWSLETTER_ADMIN_STATUSES,
  type NewsletterAdminExportFilters,
  type NewsletterAdminLocale,
  type NewsletterAdminStatus,
  type NewsletterCountRow,
} from "./newsletter-admin-types";

export type NewsletterCounts = {
  byStatus: Record<NewsletterAdminStatus, number>;
  byLocale: Record<NewsletterAdminLocale, number>;
};

const zeroed = <K extends string>(keys: readonly K[]) =>
  Object.fromEntries(keys.map((key) => [key, 0])) as Record<K, number>;

export const summarizeNewsletterCounts = (
  rows: NewsletterCountRow[],
  filters: NewsletterAdminExportFilters,
): NewsletterCounts => {
  const byStatus = zeroed(NEWSLETTER_ADMIN_STATUSES);
  const byLocale = zeroed(NEWSLETTER_ADMIN_LOCALES);
  for (const row of rows) {
    if (!filters.locale || filters.locale === row.locale) byStatus[row.status] += row.total;
    if (!filters.status || filters.status === row.status) byLocale[row.locale] += row.total;
  }
  return { byStatus, byLocale };
};
