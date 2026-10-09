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

/**
 * Mask for phone fields of an international business: an optional `+` and country code, digits only,
 * grouped the way each country writes them. `+351912345678` -> `+351 912 345 678`,
 * `+5511912345678` -> `+55 11 91234-5678`; without a country code, nine digits are grouped as a
 * Portuguese number (`912 345 678`) and ten or eleven as a Brazilian one (`(11) 91234-5678`). Any
 * other country keeps `+` and its digits. The result passes the phone check of the customer form.
 */
export const maskPhone = (typed: string) => {
  const international = typed.trim().startsWith("+");
  const digits = typed.replace(/\D/g, "").slice(0, 15);
  if (digits === "") return international ? "+" : "";

  const groups = (rest: string, sizes: number[]) => {
    const parts: string[] = [];
    let start = 0;
    for (const size of sizes) {
      if (start >= rest.length) break;
      parts.push(rest.slice(start, start + size));
      start += size;
    }
    return parts.join(" ");
  };
  /** `91234-5678` / `1234-5678`: the last four digits after a dash. */
  const brazilian = (local: string) =>
    local.length > 4 ? `${local.slice(0, local.length - 4)}-${local.slice(-4)}` : local;

  if (international) {
    if (digits.startsWith("351")) return `+351 ${groups(digits.slice(3), [3, 3, 3])}`.trim();
    if (digits.startsWith("55")) {
      const rest = digits.slice(2);
      return `+55 ${rest.slice(0, 2)} ${brazilian(rest.slice(2))}`.trim();
    }
    return `+${digits}`;
  }
  if (digits.length >= 10) {
    return `(${digits.slice(0, 2)}) ${brazilian(digits.slice(2, 11))}`.trim();
  }
  return groups(digits, [3, 3, 3]);
};

/** Mask for email fields: no spaces and no capitals, which no address has. */
export const maskEmail = (typed: string) => typed.replace(/\s/g, "").toLowerCase();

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
