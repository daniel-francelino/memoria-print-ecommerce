import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";
import { logError } from "@/lib/shared/logger";
import { expireSiblingSessions } from "@/lib/erp/payments/gateway/expire-siblings";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import { GatewayEventState } from "@/lib/shared/payments/records";
import {
  STRIPE_KEY_LIVE_PREFIX,
  STRIPE_KEY_TEST_PREFIX,
} from "@/lib/shared/payments/stripe/endpoints";
import type { NormalizedGatewayEvent } from "@/lib/shared/payments/types";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";

export const STRIPE_SIGNATURE_HEADER = "stripe-signature";
export const WEBHOOK_MAX_BODY_BYTES = 262_144;

export const AppEnv = { Test: "test", Live: "live" } as const;
export type AppEnv = ValueOf<typeof AppEnv>;

export const WebhookEnv = {
  SecretKey: "STRIPE_SECRET_KEY",
  Secrets: "STRIPE_WEBHOOK_SECRETS",
  AppEnv: "APP_ENV",
} as const;

export const IngestOutcome = {
  Processed: "processed",
  AlreadyHandled: "already_handled",
  ProcessingFailed: "processing_failed",
  SignatureRejected: "signature_rejected",
  PayloadRejected: "payload_rejected",
  TooLarge: "too_large",
  InboxFailed: "inbox_failed",
  ConfigInvalid: "config_invalid",
} as const;
export type IngestOutcome = ValueOf<typeof IngestOutcome>;

export const IngestStatus = {
  Ok: 200,
  BadRequest: 400,
  TooLarge: 413,
  ServerError: 500,
} as const;

export type IngestResult = { status: number; outcome: IngestOutcome };

export type IngestRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export type IngestDeps = {
  gateway: PaymentGateway;
  secrets: readonly string[];
  expectedLivemode: boolean;
  now: () => Date;
  rpc: IngestRpc;
};

export type IngestInput = {
  rawBody: string;
  signatureHeader: string | null | undefined;
};

export type WebhookConfig = {
  secretKey: string;
  secrets: string[];
  expectedLivemode: boolean;
};

const LOG_TAG = "stripe_webhook";

const SIGNATURE_CODES: ReadonlySet<string> = new Set([
  PaymentErrorCode.SignatureInvalid,
  PaymentErrorCode.SignatureExpired,
  PaymentErrorCode.SignatureMissing,
]);

const inboxResultSchema = z.object({
  event_id: z.string().uuid(),
  state: z.string(),
  duplicate: z.boolean(),
});

const processStateSchema = z.object({ state: z.string() });
const UNSETTLED_STATES: ReadonlySet<string> = new Set([GatewayEventState.Failed, "retry"]);

export async function readLimitedBody(
  body: ReadableStream<Uint8Array> | null,
  maxBytes: number,
): Promise<string | null> {
  if (body === null) return "";
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const joined = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(joined);
}

function fail(outcome: IngestOutcome, status: number): IngestResult {
  return { status, outcome };
}

function livemodeOfKey(secretKey: string): boolean | null {
  if (secretKey.startsWith(STRIPE_KEY_LIVE_PREFIX)) return true;
  if (secretKey.startsWith(STRIPE_KEY_TEST_PREFIX)) return false;
  return null;
}

export function resolveWebhookConfig(readEnv: (name: string) => string | undefined): WebhookConfig {
  const secretKey = readEnv(WebhookEnv.SecretKey) ?? "";
  const secrets = (readEnv(WebhookEnv.Secrets) ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
  const fromKey = livemodeOfKey(secretKey);
  const appEnv = readEnv(WebhookEnv.AppEnv);
  const fromEnv = appEnv === AppEnv.Live ? true : appEnv === AppEnv.Test ? false : null;
  const conflict = fromEnv !== null && fromKey !== null && fromEnv !== fromKey;
  const unknownEnv = appEnv !== undefined && fromEnv === null;
  const expected = fromKey ?? fromEnv;
  if (conflict || unknownEnv || fromKey === null || expected === null || secrets.length === 0) {
    throw new PaymentError(PaymentErrorCode.ConfigInvalid);
  }
  return { secretKey, secrets, expectedLivemode: expected };
}

export function resolveStripeSecretKey(readEnv: (name: string) => string | undefined): string {
  const secretKey = readEnv(WebhookEnv.SecretKey) ?? "";
  if (livemodeOfKey(secretKey) === null) throw new PaymentError(PaymentErrorCode.ConfigInvalid);
  return secretKey;
}

export function toInboxPayload(event: NormalizedGatewayEvent): Record<string, unknown> {
  return {
    kind: event.kind,
    ...(event.apiVersion ? { apiVersion: event.apiVersion } : {}),
    ...(event.reason ? { reason: event.reason } : {}),
    refs: event.refs,
    ...(event.money ? { money: event.money } : {}),
    ...(event.method ? { method: event.method } : {}),
    ...(event.methodDetail ? { methodDetail: event.methodDetail } : {}),
    ...(event.objectStatus ? { objectStatus: event.objectStatus } : {}),
    ...(event.refundedTotalCents !== undefined
      ? { refundedTotalCents: event.refundedTotalCents }
      : {}),
    ...(event.currency ? { currency: event.currency } : {}),
  };
}

async function verify(
  deps: IngestDeps,
  input: IngestInput,
): Promise<NormalizedGatewayEvent | IngestResult> {
  try {
    return await deps.gateway.verifyWebhook(
      input.rawBody,
      input.signatureHeader,
      deps.secrets,
      deps.now(),
    );
  } catch (error) {
    const code = error instanceof PaymentError ? error.code : null;
    if (code !== null && SIGNATURE_CODES.has(code)) {
      logError(LOG_TAG, IngestOutcome.SignatureRejected);
      return fail(IngestOutcome.SignatureRejected, IngestStatus.BadRequest);
    }
    if (code === PaymentErrorCode.PayloadInvalid) {
      logError(LOG_TAG, IngestOutcome.PayloadRejected);
      return fail(IngestOutcome.PayloadRejected, IngestStatus.BadRequest);
    }
    logError(LOG_TAG, IngestOutcome.ConfigInvalid);
    return fail(IngestOutcome.ConfigInvalid, IngestStatus.ServerError);
  }
}

function isResult(value: NormalizedGatewayEvent | IngestResult): value is IngestResult {
  return "outcome" in value;
}

async function store(
  deps: IngestDeps,
  event: NormalizedGatewayEvent,
): Promise<z.infer<typeof inboxResultSchema> | null> {
  try {
    const data = await deps.rpc(ServiceRpc.GatewayEventIngest, {
      p_provider: event.provider,
      p_event_id: event.eventId,
      p_type: event.type,
      p_livemode: event.livemode,
      p_payload: toInboxPayload(event),
    });
    const parsed = inboxResultSchema.safeParse(data);
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export async function ingestStripeWebhook(
  deps: IngestDeps,
  input: IngestInput,
): Promise<IngestResult> {
  if (new TextEncoder().encode(input.rawBody).length > WEBHOOK_MAX_BODY_BYTES) {
    return fail(IngestOutcome.TooLarge, IngestStatus.TooLarge);
  }
  const verified = await verify(deps, input);
  if (isResult(verified)) return verified;

  const stored = await store(deps, verified);
  if (stored === null) {
    logError(LOG_TAG, IngestOutcome.InboxFailed);
    return fail(IngestOutcome.InboxFailed, IngestStatus.ServerError);
  }
  if (stored.state === GatewayEventState.Processed || stored.state === GatewayEventState.Ignored) {
    return fail(IngestOutcome.AlreadyHandled, IngestStatus.Ok);
  }
  try {
    const outcome = await deps.rpc(ServiceRpc.GatewayEventProcess, {
      p_event: stored.event_id,
      p_expected_livemode: deps.expectedLivemode,
    });
    const state = processStateSchema.safeParse(outcome);
    if (state.success && UNSETTLED_STATES.has(state.data.state)) {
      logError(LOG_TAG, IngestOutcome.ProcessingFailed);
      return fail(IngestOutcome.ProcessingFailed, IngestStatus.Ok);
    }
    await expireSiblingSessions(deps.gateway, outcome);
  } catch {
    logError(LOG_TAG, IngestOutcome.ProcessingFailed);
    return fail(IngestOutcome.ProcessingFailed, IngestStatus.Ok);
  }
  return fail(IngestOutcome.Processed, IngestStatus.Ok);
}
