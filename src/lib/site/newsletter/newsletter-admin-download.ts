import { newsletterCsvFileName } from "./newsletter-admin-csv";

const CSV_MIME = "text/csv;charset=utf-8";

export const buildNewsletterCsvBlob = (csv: string, now: Date) => ({
  url: URL.createObjectURL(new Blob([csv], { type: CSV_MIME })),
  fileName: newsletterCsvFileName(now),
});
