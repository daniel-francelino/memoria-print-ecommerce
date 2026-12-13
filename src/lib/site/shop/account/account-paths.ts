import {
  AccountRoute,
  accountPath,
  checkoutPath,
  publicAccountLocation,
} from "@/lib/shared/content/store-paths";
import type { Language } from "@/lib/shared/content/types";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";

export const accountOrderPath = (language: Language, number: string) =>
  `${accountPath(language, AccountRoute.Orders)}/${encodeURIComponent(number)}`;

const RETURN_TO_MAX_LENGTH = 512;
const PLACEHOLDER_ORIGIN = "https://account.invalid";
const BACKSLASH = "\\";
const LAST_CONTROL_CODE = 0x1f;
const DELETE_CODE = 0x7f;

const hasUnsafeCharacter = (value: string): boolean =>
  Array.from(value).some((character) => {
    const code = character.charCodeAt(0);
    return character === BACKSLASH || code <= LAST_CONTROL_CODE || code === DELETE_CODE;
  });
const PATH_SEPARATOR = "/";
const CHECKOUT_PATHS: ReadonlySet<string> = new Set(SUPPORTED_LANGUAGES.map(checkoutPath));

export const checkoutSignInHref = (language: Language): string =>
  `${accountPath(language, AccountRoute.SignIn)}?returnTo=${encodeURIComponent(checkoutPath(language))}`;

export const isCheckoutReturnTo = (value: string | null | undefined): boolean =>
  value !== null && value !== undefined && CHECKOUT_PATHS.has(value);

export const safeReturnTo = (value: unknown): string | null => {
  if (typeof value !== "string") return null;
  if (value.length === 0 || value.length > RETURN_TO_MAX_LENGTH) return null;
  if (!value.startsWith(PATH_SEPARATOR) || value.startsWith("//")) return null;
  if (hasUnsafeCharacter(value)) return null;
  let parsed: URL;
  try {
    parsed = new URL(value, PLACEHOLDER_ORIGIN);
  } catch {
    return null;
  }
  if (parsed.origin !== PLACEHOLDER_ORIGIN) return null;
  if (CHECKOUT_PATHS.has(value)) return value;
  const location = publicAccountLocation(parsed.pathname);
  if (!location) return null;
  return location.rest[0] === AccountRoute.SignIn ? null : `${parsed.pathname}${parsed.search}`;
};

export const resolveReturnTo = (value: unknown, fallback: string): string =>
  safeReturnTo(value) ?? fallback;
