import { TICK_SECRET_ENV } from "@/lib/shared/jobs/tick";
import { logError } from "@/lib/shared/logger";
import { AppEnv } from "@/lib/shared/payments/stripe/environment";
import { constantTimeEqual } from "@/lib/shared/payments/stripe/signature";
import {
  POD_WEBHOOK_SECRET_HEADER,
  PodWebhookEnv,
  type PodWebhookVerifier,
} from "@/lib/erp/pod/webhook/types";

export const PodWebhookConfigIssue = {
  SecretMissing: "gelato_webhook_secret_missing",
  AppEnvRequired: "app_env_required_in_production",
  UnknownAppEnv: "app_env_unrecognized",
  SecretWeak: "gelato_webhook_secret_too_short",
  SecretReused: "gelato_webhook_secret_reused",
} as const;

export const POD_WEBHOOK_SECRET_MIN_LENGTH = 32;
const STRIPE_SECRETS_ENV = "STRIPE_WEBHOOK_SECRETS";
const STRIPE_SECRET_ENV = "STRIPE_WEBHOOK_SECRET";

function collidesWithOtherSecret(
  secret: string,
  readEnv: (name: string) => string | undefined,
): boolean {
  const others = [
    readEnv(TICK_SECRET_ENV),
    readEnv(STRIPE_SECRET_ENV),
    ...(readEnv(STRIPE_SECRETS_ENV) ?? "").split(","),
  ].map((value) => (value ?? "").trim());
  return others.some((other) => other !== "" && other === secret);
}

export type PodWebhookConfig =
  { ok: true; secret: string; expectedLivemode: boolean } | { ok: false; issue: string };

const LOG_TAG = "pod_webhook_config";

const encoder = new TextEncoder();

async function digest(text: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(text)));
}

export function createSharedSecretVerifier(secret: string): PodWebhookVerifier {
  return {
    verify: async ({ headers }) => {
      const received = headers.get(POD_WEBHOOK_SECRET_HEADER);
      if (secret === "" || received === null || received === "") return false;
      return constantTimeEqual(await digest(received), await digest(secret));
    },
  };
}

function reject(issue: string): { ok: false; issue: string } {
  logError(LOG_TAG, issue);
  return { ok: false, issue };
}

function livemodeOf(appEnv: string | undefined, requireAppEnv: boolean): boolean | string {
  if (appEnv === AppEnv.Live) return true;
  if (appEnv === AppEnv.Test) return false;
  if (appEnv !== undefined) return PodWebhookConfigIssue.UnknownAppEnv;
  return requireAppEnv ? PodWebhookConfigIssue.AppEnvRequired : false;
}

export function resolveExpectedPodLivemode(
  readEnv: (name: string) => string | undefined,
  requireAppEnv: boolean = import.meta.env.PROD,
): { ok: true; livemode: boolean } | { ok: false; issue: string } {
  const livemode = livemodeOf(readEnv(PodWebhookEnv.AppEnv), requireAppEnv);
  if (typeof livemode === "string") return reject(livemode);
  return { ok: true, livemode };
}

export function resolvePodWebhookConfig(
  readEnv: (name: string) => string | undefined,
  requireAppEnv: boolean = import.meta.env.PROD,
): PodWebhookConfig {
  const secret = (readEnv(PodWebhookEnv.Secret) ?? "").trim();
  if (secret === "") return reject(PodWebhookConfigIssue.SecretMissing);
  if (secret.length < POD_WEBHOOK_SECRET_MIN_LENGTH) {
    return reject(PodWebhookConfigIssue.SecretWeak);
  }
  if (collidesWithOtherSecret(secret, readEnv)) {
    return reject(PodWebhookConfigIssue.SecretReused);
  }
  const livemode = resolveExpectedPodLivemode(readEnv, requireAppEnv);
  if (!livemode.ok) return livemode;
  return { ok: true, secret, expectedLivemode: livemode.livemode };
}
