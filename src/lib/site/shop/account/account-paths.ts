import { toPublicPath } from "@/lib/shared/content/store-paths";

export const ACCOUNT_PATH = "/account";
export const ACCOUNT_SIGN_IN_PATH = `${ACCOUNT_PATH}/sign-in`;
export const ACCOUNT_SIGN_IN_CODE_PATH = `${ACCOUNT_SIGN_IN_PATH}/code`;
export const ACCOUNT_SIGN_IN_PASSWORD_PATH = `${ACCOUNT_SIGN_IN_PATH}/password`;
export const ACCOUNT_SIGN_UP_PATH = `${ACCOUNT_PATH}/sign-up`;
export const ACCOUNT_FORGOT_PASSWORD_PATH = `${ACCOUNT_PATH}/forgot-password`;
export const ACCOUNT_RESET_PASSWORD_PATH = `${ACCOUNT_PATH}/reset-password`;
export const ACCOUNT_ORDERS_PATH = ACCOUNT_PATH;
export const ACCOUNT_SETTINGS_PATH = `${ACCOUNT_PATH}/settings`;
export const ACCOUNT_ADDRESSES_PATH = `${ACCOUNT_PATH}/addresses`;
export const accountHref = (path: string): string => toPublicPath(path);
export const isAccountPath = (pathname: string): boolean => {
  const publicPathname = toPublicPath(pathname);
  return publicPathname === ACCOUNT_PATH || publicPathname.startsWith(`${ACCOUNT_PATH}/`);
};
export const accountOrderPath = (number: string) =>
  `${ACCOUNT_PATH}/orders/${encodeURIComponent(number)}`;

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
  const inAccount =
    parsed.pathname === ACCOUNT_PATH || parsed.pathname.startsWith(`${ACCOUNT_PATH}/`);
  if (!inAccount) return null;
  const toSignIn =
    parsed.pathname === ACCOUNT_SIGN_IN_PATH ||
    parsed.pathname.startsWith(`${ACCOUNT_SIGN_IN_PATH}/`);
  return toSignIn ? null : `${parsed.pathname}${parsed.search}`;
};

export const resolveReturnTo = (value: unknown, fallback: string = ACCOUNT_PATH): string =>
  safeReturnTo(value) ?? fallback;
