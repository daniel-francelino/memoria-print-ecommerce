export const NEWSLETTER_EXPORT_PAGE = 1000;
export const NEWSLETTER_EXPORT_MAX = 100000;

export type ExportPage<T> = { rows: T[]; total: number };

export const collectExportPages = async <T>(
  fetchPage: (limit: number, offset: number) => Promise<ExportPage<T> | null>,
): Promise<T[] | null> => {
  const collected: T[] = [];
  let total = NEWSLETTER_EXPORT_MAX;
  while (collected.length < Math.min(total, NEWSLETTER_EXPORT_MAX)) {
    const page = await fetchPage(NEWSLETTER_EXPORT_PAGE, collected.length);
    if (!page) return null;
    if (collected.length === 0) total = page.total;
    if (page.rows.length === 0) break;
    collected.push(...page.rows);
  }
  return collected.slice(0, NEWSLETTER_EXPORT_MAX);
};
