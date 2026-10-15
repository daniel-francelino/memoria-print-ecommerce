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
const numberFormats = new Map<number, Intl.NumberFormat>();
const compactFormat = new Intl.NumberFormat(LOCALE, {
  notation: "compact",
  maximumFractionDigits: 1,
});

export const formatDate = (value: string | Date) => dateFormat.format(new Date(value));
export const formatDateTime = (value: string | Date) => dateTimeFormat.format(new Date(value));

/** A number with up to `maxDecimals` decimals, in the locale of the app. */
export const formatNumber = (value: number, maxDecimals = 3) => {
  let format = numberFormats.get(maxDecimals);
  if (!format) {
    format = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: maxDecimals });
    numberFormats.set(maxDecimals, format);
  }
  return format.format(value);
};

/** «1,2 mil»: large numbers on a chart axis. */
export const formatCompact = (value: number) => compactFormat.format(value);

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

/**
 * Mask for money fields, "bank app" style: only digits are typed and they fill from the right, so 1 -> "0,01",
 * 125 -> "1,25", 12500 -> "125,00". Use it in the `onChange` of a text input whose value is a euro string
 * (the same "12,50" that `parseEurosToCents` and `centsToEurosInput` use):
 *
 *   onChange={(event) => setPrice(maskMoney(event.target.value, price))}
 *
 * `previous` is the value before the keystroke: deleting down to zero clears the field (so an optional amount
 * can be left empty), while typing keeps "0,00". Capped at 7 whole digits, as `parseEurosToCents` accepts.
 */
export const maskMoney = (typed: string, previous = "") => {
  const digits = typed.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9);
  if (digits === "") return typed.length < previous.length ? "" : "0,00";
  const padded = digits.padStart(3, "0");
  return `${padded.slice(0, -2)},${padded.slice(-2)}`;
};

/** Mask for email fields: no spaces and no capitals, which no address has. */
export const maskEmail = (typed: string) => typed.replace(/\s/g, "").toLowerCase();

/** Mask for an Instagram handle: no `@`, spaces or links, only what a handle can hold. */
export const maskInstagram = (typed: string) =>
  typed
    .replace(/^.*instagram\.com\//i, "")
    .replace(/^@+/, "")
    .replace(/[^A-Za-z0-9._]/g, "")
    .slice(0, 30);

/**
 * Mask for quantity fields: only digits are accepted, and, when `decimals` is above zero, one comma
 * followed by at most that many digits ("12,5" or "12.5" -> "12,5"). Use it in the `onChange` of a
 * text input whose value is a quantity string, with `decimals` 0 for whole units.
 */
export const maskQuantity = (typed: string, decimals: number) => {
  const cleaned = typed.replace(/[^\d.,]/g, "");
  if (decimals <= 0) return cleaned.replace(/\D/g, "").slice(0, 9);
  const [whole = "", ...rest] = cleaned.split(/[.,]/);
  const wholeDigits = whole.slice(0, 9);
  if (rest.length === 0) return wholeDigits;
  return `${wholeDigits},${rest.join("").slice(0, decimals)}`;
};
