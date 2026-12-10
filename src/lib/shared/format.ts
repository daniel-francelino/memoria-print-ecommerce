export const LOCALE = "pt-PT";
export const TIME_ZONE = "Europe/Lisbon";
export const CURRENCY = "EUR";

const dateFormat = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, dateStyle: "medium" });
const dateTimeFormat = new Intl.DateTimeFormat(LOCALE, {
  timeZone: TIME_ZONE,
  dateStyle: "medium",
  timeStyle: "short",
});
const timeFormat = new Intl.DateTimeFormat(LOCALE, { timeZone: TIME_ZONE, timeStyle: "short" });
const moneyFormats = new Map<string, Intl.NumberFormat>();
const numberFormats = new Map<number, Intl.NumberFormat>();
const compactFormat = new Intl.NumberFormat(LOCALE, {
  notation: "compact",
  maximumFractionDigits: 1,
});

export const formatDate = (value: string | Date) => dateFormat.format(new Date(value));
export const formatTime = (value: string | Date) => timeFormat.format(new Date(value));
export const formatDateTime = (value: string | Date) => dateTimeFormat.format(new Date(value));

export const formatNumber = (value: number, maxDecimals = 3) => {
  let format = numberFormats.get(maxDecimals);
  if (!format) {
    format = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: maxDecimals });
    numberFormats.set(maxDecimals, format);
  }
  return format.format(value);
};

export const formatCompact = (value: number) => compactFormat.format(value);

export const formatMoney = (cents: number, currency: string = CURRENCY) => {
  let format = moneyFormats.get(currency);
  if (!format) {
    format = new Intl.NumberFormat(LOCALE, { style: "currency", currency });
    moneyFormats.set(currency, format);
  }
  return format.format(cents / 100);
};

export const parseEurosToCents = (text: string) => {
  const trimmed = text.trim().replace(/\s/g, "").replace(",", ".");
  if (trimmed === "") return null;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(trimmed)) return undefined;
  return Math.round(Number(trimmed) * 100);
};

export const centsToEurosInput = (cents: number | null | undefined) =>
  cents === null || cents === undefined ? "" : (cents / 100).toFixed(2).replace(".", ",");

export const maskMoney = (typed: string, previous = "") => {
  const digits = typed.replace(/\D/g, "").replace(/^0+/, "").slice(0, 9);
  if (digits === "") return typed.length < previous.length ? "" : "0,00";
  const padded = digits.padStart(3, "0");
  return `${padded.slice(0, -2)},${padded.slice(-2)}`;
};

export const maskEmail = (typed: string) => typed.replace(/\s/g, "").toLowerCase();

export const maskInstagram = (typed: string) =>
  typed
    .replace(/^.*instagram\.com\//i, "")
    .replace(/^@+/, "")
    .replace(/[^A-Za-z0-9._]/g, "")
    .slice(0, 30);

export const maskQuantity = (typed: string, decimals: number) => {
  const cleaned = typed.replace(/[^\d.,]/g, "");
  if (decimals <= 0) return cleaned.replace(/\D/g, "").slice(0, 9);
  const [whole = "", ...rest] = cleaned.split(/[.,]/);
  const wholeDigits = whole.slice(0, 9);
  if (rest.length === 0) return wholeDigits;
  return `${wholeDigits},${rest.join("").slice(0, decimals)}`;
};

export const plural = (count: number, one: string, many: string) =>
  `${count} ${count === 1 ? one : many}`;

export const clockTime = (iso: string) =>
  iso
    ? new Intl.DateTimeFormat(LOCALE, {
        hour: "2-digit",
        minute: "2-digit",
        timeZone: "Europe/Lisbon",
      }).format(new Date(iso))
    : "";
