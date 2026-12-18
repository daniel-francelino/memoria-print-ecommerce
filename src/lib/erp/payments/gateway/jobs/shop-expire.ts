import { z } from "zod";
import { resolveStripeSecretKey } from "@/lib/erp/payments/gateway/webhook/ingest";
import { errorLabel, logError } from "@/lib/shared/logger";
import type { JobHandler, JobRpc } from "@/lib/shared/jobs/runner";
import {
  ExpireSessionOutcome,
  expireProviderSession,
  mayCloseLocally,
  SHOP_EXPIRE_STALE_JOB_KIND,
} from "@/lib/shared/payments/expire-session";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

export const SHOP_EXPIRE_JOB_KIND = "shop.expire";
export const SHOP_EXPIRE_GRACE_MINUTES = 15;
export const SHOP_EXPIRE_STALE_EXTRA_MINUTES = 60;
export const SHOP_EXPIRE_LIMIT = 20;
export const SHOP_EXPIRE_BUDGET_MS = 10_000;
export const SHOP_EXPIRE_FAILED_ERROR = "shop_expire_failed";
export const SHOP_EXPIRE_STALE_ERROR = "shop_expire_stale";

const LOG_TAG = "shop-expire";

const candidatesSchema = z.array(
  z.object({
    checkout_id: z.string().uuid(),
    external_id: z.string().nullish(),
  }),
);

const staleSchema = z.object({ externalIds: z.array(z.string().min(1)).min(1) });

const providerOutcome = async (gateway: PaymentGateway, externalId: string | null | undefined) =>
  externalId ? expireProviderSession(gateway, externalId) : ExpireSessionOutcome.Gone;

export { SHOP_EXPIRE_STALE_JOB_KIND };

export type DueSweepDeps = {
  gateway: PaymentGateway;
  rpc: JobRpc;
  signal: AbortSignal;
  now: () => number;
};

export const sweepDueCheckouts = async (deps: DueSweepDeps): Promise<"done" | "partial"> => {
  const { gateway, rpc, signal } = deps;
  const deadline = deps.now() + SHOP_EXPIRE_BUDGET_MS;
  const candidates = candidatesSchema.parse(
    await rpc(ServiceRpc.ShopCheckoutsExpireCandidates, {
      p_limit: SHOP_EXPIRE_LIMIT,
      p_grace_minutes: SHOP_EXPIRE_GRACE_MINUTES,
    }),
  );
  let failed = false;
  let partial = false;
  for (const candidate of candidates) {
    signal.throwIfAborted();
    if (deps.now() >= deadline) {
      partial = true;
      break;
    }
    try {
      const outcome = await providerOutcome(gateway, candidate.external_id);
      if (outcome === ExpireSessionOutcome.Failed) failed = true;
      if (!mayCloseLocally(outcome)) continue;
      await rpc(ServiceRpc.ShopCheckoutExpireChecked, { p_checkout: candidate.checkout_id });
    } catch (error) {
      if (signal.aborted) throw error;
      failed = true;
      logError(LOG_TAG, "expire_failed", errorLabel(error));
    }
  }
  if (failed) throw new Error(SHOP_EXPIRE_FAILED_ERROR);
  return partial || candidates.length >= SHOP_EXPIRE_LIMIT ? "partial" : "done";
};

export const createShopExpireHandler =
  (
    readEnv: (name: string) => string | undefined,
    createGateway: (secretKey: string) => PaymentGateway,
    now: () => number = Date.now,
  ): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const gateway = createGateway(resolveStripeSecretKey(readEnv));
    const status = await sweepDueCheckouts({ gateway, rpc, signal: job.signal, now });
    if (status === "partial") return;
    job.signal.throwIfAborted();
    const stale = candidatesSchema.parse(
      await rpc(ServiceRpc.ShopCheckoutsExpireCandidates, {
        p_limit: 1,
        p_grace_minutes: SHOP_EXPIRE_GRACE_MINUTES + SHOP_EXPIRE_STALE_EXTRA_MINUTES,
      }),
    );
    if (stale.length === 0) return;
    logError(LOG_TAG, "stale_awaiting");
    throw new Error(SHOP_EXPIRE_STALE_ERROR);
  };

export const createDueCheckoutsStep =
  (
    readEnv: (name: string) => string | undefined,
    createGateway: (secretKey: string) => PaymentGateway,
    now: () => number = Date.now,
  ) =>
  async (job: { signal: AbortSignal }, rpc: JobRpc) => {
    const gateway = createGateway(resolveStripeSecretKey(readEnv));
    await sweepDueCheckouts({ gateway, rpc, signal: job.signal, now });
  };

export const createShopExpireStaleHandler =
  (
    readEnv: (name: string) => string | undefined,
    createGateway: (secretKey: string) => PaymentGateway,
  ): JobHandler =>
  async (job) => {
    job.signal.throwIfAborted();
    const payload = staleSchema.parse(job.payload);
    const gateway = createGateway(resolveStripeSecretKey(readEnv));
    let failed = false;
    for (const externalId of payload.externalIds) {
      job.signal.throwIfAborted();
      const outcome = await expireProviderSession(gateway, externalId);
      if (outcome === ExpireSessionOutcome.Failed) failed = true;
      if (outcome === ExpireSessionOutcome.Complete) logError(LOG_TAG, "stale_complete");
    }
    if (failed) throw new Error(SHOP_EXPIRE_FAILED_ERROR);
  };
