import { WEBHOOK_MAX_BODY_BYTES, readLimitedBody } from "@/lib/erp/payments/gateway/webhook/ingest";
import { confirmPodEvent } from "@/lib/erp/pod/webhook/confirm";
import { ingestPodWebhook } from "@/lib/erp/pod/webhook/ingest";
import {
  POD_CONFIRM_INLINE_TIMEOUT_MS,
  PodWebhookEnv,
  PodWebhookOutcome,
  PodWebhookStatus,
  type PodProviderResolver,
  type PodWebhookRpc,
  type PodWebhookVerifier,
} from "@/lib/erp/pod/webhook/types";
import {
  createSharedSecretVerifier,
  resolvePodWebhookConfig,
} from "@/lib/erp/pod/webhook/verifier";
import { logError } from "@/lib/shared/logger";

const LOG_TAG = "pod_webhook_route";
const DIGITS = /^\d+$/;
const METHOD_NOT_ALLOWED = 405;
const ALLOWED_METHOD = "POST";

export type PodWebhookHandlerDeps = {
  readEnv: (name: string) => string | undefined;
  rpc: PodWebhookRpc;
  resolveProvider?: PodProviderResolver;
  createVerifier?: (secret: string) => PodWebhookVerifier;
};

const reply = (status: number, headers?: Record<string, string>) =>
  new Response(null, { status, ...(headers ? { headers } : {}) });

export async function handleGelatoWebhook(
  request: Request,
  deps: PodWebhookHandlerDeps,
): Promise<Response> {
  if (request.method !== ALLOWED_METHOD) {
    return reply(METHOD_NOT_ALLOWED, { Allow: ALLOWED_METHOD });
  }
  const declared = request.headers.get("content-length");
  if (declared !== null && !DIGITS.test(declared)) return reply(PodWebhookStatus.BadRequest);
  if (declared !== null && Number(declared) > WEBHOOK_MAX_BODY_BYTES) {
    return reply(PodWebhookStatus.TooLarge);
  }
  const config = resolvePodWebhookConfig(deps.readEnv);
  if (!config.ok) {
    logError(LOG_TAG, PodWebhookOutcome.ConfigInvalid);
    return reply(PodWebhookStatus.Unauthorized);
  }
  const rawBody = await readLimitedBody(request.body, WEBHOOK_MAX_BODY_BYTES);
  if (rawBody === null) return reply(PodWebhookStatus.TooLarge);
  const verifier = (deps.createVerifier ?? createSharedSecretVerifier)(config.secret);
  const result = await ingestPodWebhook(
    {
      verifier,
      expectedLivemode: config.expectedLivemode,
      rpc: deps.rpc,
      confirm: (eventId) =>
        confirmPodEvent(
          {
            rpc: deps.rpc,
            resolveProvider: deps.resolveProvider ?? (() => null),
            timeoutMs: POD_CONFIRM_INLINE_TIMEOUT_MS,
            expectedStoreId: deps.readEnv(PodWebhookEnv.StoreId)?.trim() || undefined,
          },
          eventId,
        ),
    },
    { rawBody, headers: request.headers },
  );
  return reply(result.status);
}
