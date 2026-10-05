/** Display standards for the whole backoffice (see docs/admin-layout-and-standards.md). */
export const LOCALE = "pt-PT";
export const TIME_ZONE = "Europe/Lisbon";
export const CURRENCY = "EUR";

const dateFormat = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "short",
});
const moneyFormat = new Intl.NumberFormat(LOCALE, { style: "currency", currency: CURRENCY });

export const formatDate = (value: string | Date) => dateFormat.format(new Date(value));
export const formatDateTime = (value: string | Date) => dateTimeFormat.format(new Date(value));

/** Money is stored in cents (integers) to avoid rounding errors; this shows it in euros. */
export const formatMoney = (cents: number) => moneyFormat.format(cents / 100);

/** "12,50" or "12.5" -> 1250 cents; empty -> null; invalid -> undefined. */
export const parseEurosToCents = (text: string) => {
  const trimmed = text.trim().replace(/\s/g, "").replace(",", ".");
  if (trimmed === "") return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(trimmed)) return undefined;
  return Math.round(Number(trimmed) * 100);
};

/** 1250 -> "12,50" for editing in a text field. */
export const centsToEurosInput = (cents: number | null | undefined) =>
  cents === null || cents === undefined ? "" : (cents / 100).toFixed(2).replace(".", ",");
