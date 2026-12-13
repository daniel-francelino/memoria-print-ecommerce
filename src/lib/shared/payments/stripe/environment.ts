import type { ValueOf } from "@/lib/shared/enums";
import { logError } from "@/lib/shared/logger";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import {
  STRIPE_KEY_LIVE_PREFIX,
  STRIPE_KEY_TEST_PREFIXES,
} from "@/lib/shared/payments/stripe/endpoints";

export const AppEnv = { Test: "test", Live: "live" } as const;
export type AppEnv = ValueOf<typeof AppEnv>;

export const StripeEnvName = {
  SecretKey: "STRIPE_SECRET_KEY",
  AppEnv: "APP_ENV",
} as const;

export const EnvConfigIssue = {
  UnknownKey: "stripe_key_unrecognized",
  UnknownAppEnv: "app_env_unrecognized",
  KeyEnvConflict: "stripe_key_app_env_conflict",
  AppEnvRequired: "app_env_required_in_production",
} as const;

export type EnvConfigIssue = ValueOf<typeof EnvConfigIssue>;

export type ReadEnv = (name: string) => string | undefined;

const LOG_TAG = "stripe_environment";

export function livemodeOfKey(secretKey: string): boolean | null {
  if (secretKey.startsWith(STRIPE_KEY_LIVE_PREFIX)) return true;
  if (STRIPE_KEY_TEST_PREFIXES.some((prefix) => secretKey.startsWith(prefix))) return false;
  return null;
}

function livemodeOfAppEnv(appEnv: string | undefined): boolean | null {
  if (appEnv === AppEnv.Live) return true;
  if (appEnv === AppEnv.Test) return false;
  return null;
}

function reject(issue: string): never {
  logError(LOG_TAG, issue);
  throw new PaymentError(PaymentErrorCode.ConfigInvalid);
}

export function inspectStripeEnv(
  readEnv: ReadEnv,
  requireAppEnv: boolean = import.meta.env.PROD,
): { secretKey: string; livemode: boolean } | { issue: EnvConfigIssue } {
  const secretKey = readEnv(StripeEnvName.SecretKey) ?? "";
  const fromKey = livemodeOfKey(secretKey);
  if (fromKey === null) return { issue: EnvConfigIssue.UnknownKey };
  const appEnv = readEnv(StripeEnvName.AppEnv);
  if (appEnv === undefined && requireAppEnv) return { issue: EnvConfigIssue.AppEnvRequired };
  if (appEnv === undefined) return { secretKey, livemode: fromKey };
  const fromEnv = livemodeOfAppEnv(appEnv);
  if (fromEnv === null) return { issue: EnvConfigIssue.UnknownAppEnv };
  if (fromEnv !== fromKey) return { issue: EnvConfigIssue.KeyEnvConflict };
  return { secretKey, livemode: fromKey };
}

export function resolveExpectedLivemode(
  readEnv: ReadEnv,
  requireAppEnv: boolean = import.meta.env.PROD,
): {
  secretKey: string;
  livemode: boolean;
} {
  const inspected = inspectStripeEnv(readEnv, requireAppEnv);
  if ("issue" in inspected) return reject(inspected.issue);
  return inspected;
}

export function resolveStripeSecretKey(readEnv: ReadEnv): string {
  return resolveExpectedLivemode(readEnv).secretKey;
}
