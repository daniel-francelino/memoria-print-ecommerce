import type { ValueOf } from "@/lib/shared/enums";

/** Postal codes the address lookup understands: a Brazilian CEP or a Portuguese código postal. */
export const PostalKind = { Brazil: "br", Portugal: "pt" } as const;
export type PostalKind = ValueOf<typeof PostalKind>;

const MAX_DIGITS = 8;

/** Only the digits of what was typed, at most as many as the longest code has. */
export const postalDigits = (typed: string) => typed.replace(/\D/g, "").slice(0, MAX_DIGITS);

/** Which country a complete code belongs to (CEP: 8 digits, código postal: 7), `null` while incomplete. */
export const postalKindOf = (typed: string): PostalKind | null => {
  const digits = postalDigits(typed);
  if (digits.length === 8) return PostalKind.Brazil;
  if (digits.length === 7) return PostalKind.Portugal;
  return null;
};

/**
 * Mask for the postal code field: digits only, and once the code is complete it gets its dash
 * (`01001-000` for a CEP, `4000-322` for a Portuguese code). Until then the digits stay as typed,
 * because the first five could be either.
 */
export const maskPostalCode = (typed: string) => {
  const digits = postalDigits(typed);
  const kind = postalKindOf(digits);
  if (kind === PostalKind.Brazil) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  if (kind === PostalKind.Portugal) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return digits;
};

/** What a lookup fills in the address form. */
export type PostalAddress = { street: string; city: string; country: string };
