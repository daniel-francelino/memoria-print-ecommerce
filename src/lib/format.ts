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
