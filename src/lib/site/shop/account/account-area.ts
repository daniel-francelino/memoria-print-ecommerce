import {
  ACCOUNT_SIGN_IN_CODE_PATH,
  ACCOUNT_SIGN_IN_PATH,
  safeReturnTo,
} from "@/lib/site/shop/account/account-paths";
import {
  ACCOUNT_PASSWORD_COMMON_MESSAGE,
  ACCOUNT_PASSWORD_EMAIL_MESSAGE,
  ACCOUNT_PASSWORD_TOO_SHORT_MESSAGE,
} from "@/lib/site/shop/account/account-types";

export const RETURN_TO_PARAM = "returnTo";
export const PURPOSE_PARAM = "purpose";
export const RESET_PURPOSE = "reset";
export const PASSWORD_SAVED_PARAM = "passwordSaved";
export const PASSWORD_MIN_LENGTH = 10;
const ORDER_NUMBER_PATTERN = /^[A-Za-z0-9-]{1,40}$/;

export const PasswordFieldIssue = {
  Short: "short",
  Common: "common",
  Email: "email",
  Mismatch: "mismatch",
} as const;
export type PasswordFieldIssue = (typeof PasswordFieldIssue)[keyof typeof PasswordFieldIssue];

export const isOrderNumber = (value: unknown): value is string =>
  typeof value === "string" && ORDER_NUMBER_PATTERN.test(value);

const hrefWith = (path: string, params: Record<string, string | null>): string => {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value) query.set(key, value);
  }
  const text = query.toString();
  return text ? `${path}?${text}` : path;
};

const SIGN_IN_PATH_PATTERN = new RegExp(`^${ACCOUNT_SIGN_IN_PATH}(?:[/?#]|$)`);

const isSignInPath = (path: string | null): boolean =>
  path !== null && SIGN_IN_PATH_PATTERN.test(path);

export const signInHref = (returnTo: unknown): string => {
  const safe = safeReturnTo(returnTo);
  return hrefWith(ACCOUNT_SIGN_IN_PATH, {
    [RETURN_TO_PARAM]: isSignInPath(safe) ? null : safe,
  });
};

export const stepUpHref = (returnTo: unknown): string =>
  hrefWith(ACCOUNT_SIGN_IN_CODE_PATH, {
    [PURPOSE_PARAM]: RESET_PURPOSE,
    [RETURN_TO_PARAM]: safeReturnTo(returnTo),
  });

export const passwordIssueOfMessage = (message: string): PasswordFieldIssue | null => {
  if (message === ACCOUNT_PASSWORD_TOO_SHORT_MESSAGE) return PasswordFieldIssue.Short;
  if (message === ACCOUNT_PASSWORD_COMMON_MESSAGE) return PasswordFieldIssue.Common;
  if (message === ACCOUNT_PASSWORD_EMAIL_MESSAGE) return PasswordFieldIssue.Email;
  return null;
};

export const checkNewPassword = (password: string, confirm: string): PasswordFieldIssue | null => {
  if (Array.from(password).length < PASSWORD_MIN_LENGTH) return PasswordFieldIssue.Short;
  if (password !== confirm) return PasswordFieldIssue.Mismatch;
  return null;
};
