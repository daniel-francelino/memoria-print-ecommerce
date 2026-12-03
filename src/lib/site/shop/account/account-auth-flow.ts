import { z } from "zod";
import {
  ACCOUNT_ORDERS_PATH,
  ACCOUNT_RESET_PASSWORD_PATH,
  safeReturnTo,
} from "@/lib/site/shop/account/account-paths";
import { AccountCodePurpose, AccountNext } from "@/lib/site/shop/account/account-types";

export const RESEND_COOLDOWN_SECONDS = 60;
export const GOOGLE_SIGN_IN_INTENT = "signin";
export const OAUTH_ERROR_PARAM = "oauth";
export const FLOW_EMAIL_STORAGE_KEY = "memoria-account-flow-email";

export const AccountCodeFlow = {
  Login: AccountCodePurpose.Login,
  Reset: AccountCodePurpose.Reset,
} as const;
export type AccountCodeFlow = (typeof AccountCodeFlow)[keyof typeof AccountCodeFlow];

const MASK_FILL = "***";
const AT = "@";
const emailSchema = z.string().trim().email();

export const isEmailAddress = (value: string): boolean => emailSchema.safeParse(value).success;

export const maskEmail = (value: string): string => {
  const email = value.trim();
  const at = email.lastIndexOf(AT);
  if (at < 1) return MASK_FILL;
  const first = Array.from(email.slice(0, at))[0] ?? "";
  return `${first}${MASK_FILL}${email.slice(at)}`;
};

export const codeFlowOf = (value: unknown): AccountCodeFlow =>
  value === AccountCodeFlow.Reset ? AccountCodeFlow.Reset : AccountCodeFlow.Login;

export type ReturnToSearch = { returnTo?: string };
export type SignInSearch = ReturnToSearch & { error?: typeof OAUTH_ERROR_PARAM };
export type CodeSearch = ReturnToSearch & { purpose: AccountCodeFlow };

const returnToOf = (search: Record<string, unknown>): ReturnToSearch => {
  const returnTo = safeReturnTo(search["returnTo"]);
  return returnTo ? { returnTo } : {};
};

export const parseReturnToSearch = (search: Record<string, unknown>): ReturnToSearch =>
  returnToOf(search);

export const parseSignInSearch = (search: Record<string, unknown>): SignInSearch => ({
  ...returnToOf(search),
  ...(search["error"] === OAUTH_ERROR_PARAM ? { error: OAUTH_ERROR_PARAM } : {}),
});

export const parseCodeSearch = (search: Record<string, unknown>): CodeSearch => ({
  ...returnToOf(search),
  purpose: codeFlowOf(search["purpose"]),
});

export const searchWithReturnTo = (returnTo: string | undefined): ReturnToSearch =>
  returnTo ? { returnTo } : {};

export const destinationAfterVerify = (
  purpose: AccountCodeFlow,
  next: AccountNext,
  returnTo: string | undefined,
): string => {
  const safe = safeReturnTo(returnTo);
  if (purpose === AccountCodeFlow.Reset || next === AccountNext.SetPassword) {
    return safe
      ? `${ACCOUNT_RESET_PASSWORD_PATH}?returnTo=${encodeURIComponent(safe)}`
      : ACCOUNT_RESET_PASSWORD_PATH;
  }
  return safe ?? ACCOUNT_ORDERS_PATH;
};
