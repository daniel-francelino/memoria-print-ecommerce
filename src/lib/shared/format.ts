import type { Language } from "@/lib/shared/language";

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

const LOCALE_BY_LANGUAGE: Record<Language, string> = {
  pt: "pt-PT",
  en: "en-GB",
  es: "es-ES",
};

const MS_PER_MINUTE = 60_000;
const MINUTES_PER_HOUR = 60;
const HOURS_PER_DAY = 24;
const RELATIVE_DAYS_LIMIT = 7;

const relativeFormatsByLanguage = new Map<Language, Intl.RelativeTimeFormat>();
const zonedFormats = new Map<string, Intl.DateTimeFormat>();

const CACHE_KEY_SEPARATOR = "|";
const DAY_KEY_LOCALE = "en-CA";

const FormatKind = {
  DateTime: "dateTime",
  Day: "day",
  Time: "time",
  DayKey: "dayKey",
} as const;
type FormatKind = (typeof FormatKind)[keyof typeof FormatKind];

const OPTIONS_BY_KIND: Record<FormatKind, Intl.DateTimeFormatOptions> = {
  [FormatKind.DateTime]: { dateStyle: "medium", timeStyle: "short" },
  [FormatKind.Day]: { dateStyle: "long" },
  [FormatKind.Time]: { timeStyle: "short" },
  [FormatKind.DayKey]: { year: "numeric", month: "2-digit", day: "2-digit" },
};

const isInvalidDate = (date: Date) => Number.isNaN(date.getTime());

const zonedFormatOf = (kind: FormatKind, locale: string, timeZone: string | undefined) => {
  const key = [kind, locale, timeZone ?? ""].join(CACHE_KEY_SEPARATOR);
  let format = zonedFormats.get(key);
  if (!format) {
    format = new Intl.DateTimeFormat(locale, {
      ...OPTIONS_BY_KIND[kind],
      ...(timeZone ? { timeZone } : {}),
    });
    zonedFormats.set(key, format);
  }
  return format;
};

const formatZoned = (
  kind: FormatKind,
  value: string | Date,
  locale: string,
  timeZone: string | undefined,
) => {
  const date = new Date(value);
  return isInvalidDate(date) ? "" : zonedFormatOf(kind, locale, timeZone).format(date);
};

export const formatDateTimeIn = (value: string | Date, language: Language, timeZone?: string) =>
  formatZoned(FormatKind.DateTime, value, LOCALE_BY_LANGUAGE[language], timeZone);

export const formatDayIn = (value: string | Date, language: Language, timeZone?: string) =>
  formatZoned(FormatKind.Day, value, LOCALE_BY_LANGUAGE[language], timeZone);

export const formatTimeIn = (value: string | Date, language: Language, timeZone?: string) =>
  formatZoned(FormatKind.Time, value, LOCALE_BY_LANGUAGE[language], timeZone);

export const dayKeyOf = (value: string | Date, timeZone?: string) =>
  formatZoned(FormatKind.DayKey, value, DAY_KEY_LOCALE, timeZone);

export const formatRelative = (
  value: string | Date,
  language: Language,
  justNow: string,
  now: number = Date.now(),
  timeZone?: string,
) => {
  const time = new Date(value).getTime();
  if (Number.isNaN(time)) return justNow;
  const elapsedMinutes = Math.floor(Math.max(0, now - time) / MS_PER_MINUTE);
  if (elapsedMinutes < 1) return justNow;
  let format = relativeFormatsByLanguage.get(language);
  if (!format) {
    format = new Intl.RelativeTimeFormat(LOCALE_BY_LANGUAGE[language], { numeric: "auto" });
    relativeFormatsByLanguage.set(language, format);
  }
  if (elapsedMinutes < MINUTES_PER_HOUR) return format.format(-elapsedMinutes, "minute");
  const elapsedHours = Math.floor(elapsedMinutes / MINUTES_PER_HOUR);
  if (elapsedHours < HOURS_PER_DAY) return format.format(-elapsedHours, "hour");
  const elapsedDays = Math.floor(elapsedHours / HOURS_PER_DAY);
  if (elapsedDays < RELATIVE_DAYS_LIMIT) return format.format(-elapsedDays, "day");
  return formatDateTimeIn(value, language, timeZone);
};
