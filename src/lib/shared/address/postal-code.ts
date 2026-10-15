import type { ValueOf } from "@/lib/shared/enums";

export const PostalKind = { Brazil: "br", Portugal: "pt" } as const;
export type PostalKind = ValueOf<typeof PostalKind>;

const MAX_DIGITS = 8;

export const postalDigits = (typed: string) => typed.replace(/\D/g, "").slice(0, MAX_DIGITS);

export const postalKindOf = (typed: string): PostalKind | null => {
  const digits = postalDigits(typed);
  if (digits.length === 8) return PostalKind.Brazil;
  if (digits.length === 7) return PostalKind.Portugal;
  return null;
};

export const maskPostalCode = (typed: string) => {
  const digits = postalDigits(typed);
  const kind = postalKindOf(digits);
  if (kind === PostalKind.Brazil) return `${digits.slice(0, 5)}-${digits.slice(5)}`;
  if (kind === PostalKind.Portugal) return `${digits.slice(0, 4)}-${digits.slice(4)}`;
  return digits;
};

export type PostalAddress = { street: string; city: string; country: string };
