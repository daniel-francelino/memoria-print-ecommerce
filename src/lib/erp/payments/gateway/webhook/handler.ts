import {
  IngestOutcome,
  IngestStatus,
  STRIPE_SIGNATURE_HEADER,
  WEBHOOK_MAX_BODY_BYTES,
  ingestStripeWebhook,
  readLimitedBody,
  resolveWebhookConfig,
  type IngestRpc,
} from "@/lib/erp/payments/gateway/webhook/ingest";
import { logError } from "@/lib/shared/logger";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";

export const WEBHOOK_ALLOWED_METHOD = "POST";
const LOG_TAG = "stripe_webhook_route";
const DIGITS = /^\d+$/;

export type WebhookHandlerDeps = {
  readEnv: (name: string) => string | undefined;
  rpc: IngestRpc;
  now: () => Date;
  createGateway: (secretKey: string) => PaymentGateway;
};

const reply = (status: number, headers?: Record<string, string>) =>
  new Response(null, { status, ...(headers ? { headers } : {}) });

export async function handleStripeWebhook(
  request: Request,
  deps: WebhookHandlerDeps,
): Promise<Response> {
  if (request.method !== WEBHOOK_ALLOWED_METHOD) {
    return reply(405, { Allow: WEBHOOK_ALLOWED_METHOD });
  }
  const declared = request.headers.get("content-length");
  if (declared !== null && !DIGITS.test(declared)) return reply(IngestStatus.BadRequest);
  if (declared !== null && Number(declared) > WEBHOOK_MAX_BODY_BYTES) {
    return reply(IngestStatus.TooLarge);
  }
  let config: ReturnType<typeof resolveWebhookConfig>;
  try {
    config = resolveWebhookConfig(deps.readEnv);
  } catch {
    logError(LOG_TAG, IngestOutcome.ConfigInvalid);
    return reply(IngestStatus.ServerError);
  }
  const rawBody = await readLimitedBody(request.body, WEBHOOK_MAX_BODY_BYTES);
  if (rawBody === null) return reply(IngestStatus.TooLarge);
  const result = await ingestStripeWebhook(
    {
      gateway: deps.createGateway(config.secretKey),
      secrets: config.secrets,
      expectedLivemode: config.expectedLivemode,
      now: deps.now,
      rpc: deps.rpc,
    },
    { rawBody, signatureHeader: request.headers.get(STRIPE_SIGNATURE_HEADER) },
  );
  return reply(result.status);
}
