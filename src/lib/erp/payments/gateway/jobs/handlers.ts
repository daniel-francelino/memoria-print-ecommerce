import { expireSiblingSessions } from "@/lib/erp/payments/gateway/expire-siblings";
import {
  REFUND_ORPHANS_JOB_KIND,
  sweepRefundOrphans,
} from "@/lib/erp/payments/gateway/refunds/execute";
import { reconcileSessions } from "@/lib/erp/payments/gateway/jobs/reconcile";
import {
  resolveStripeSecretKey,
  resolveWebhookConfig,
} from "@/lib/erp/payments/gateway/webhook/ingest";
import { podProviderFor } from "@/lib/erp/pod/provider-factory.server";
import { signPrintUrl } from "@/lib/erp/pod/print-url.server";
import { createPodResumeHandler, POD_RESUME_JOB_KIND } from "@/lib/erp/pod/send-sweep";
import { createPodSubmitHandler, POD_SUBMIT_JOB_KIND } from "@/lib/erp/pod/submit";
import { createPodEventsHandler, POD_EVENTS_JOB_KIND } from "@/lib/erp/pod/webhook/sweep";
import { createEmailHandlers } from "@/lib/shared/jobs/email-send";
import { purgeSupportAttachments } from "@/lib/shared/jobs/support-purge";
import { mediaPublicStorage } from "@/lib/shared/storage/server";
import { createNotConfiguredEmailSender } from "@/lib/shared/email/sender";
import type { JobHandler, JobHandlers } from "@/lib/shared/jobs/runner";
import type { ServerStorage } from "@/lib/shared/storage/types";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

const SWEEP_LIMIT = 20;
const EXPIRE_LIMIT = 50;
const EXPIRE_GRACE = "1 hour";
const RATE_LIMIT_RETENTION = "2 days";
const CART_PURGE_LIMIT = 1000;
const CHECKOUT_EXPIRE_LIMIT = 500;
const PURGE_BUDGET_MS = 20_000;

export const GatewayJobKind = {
  Sweep: "gateway.sweep",
  RefundOrphans: REFUND_ORPHANS_JOB_KIND,
  Expire: "payment.expire",
  Reconcile: "payment.reconcile",
  ShopPurge: "shop.purge",
} as const;

export const createGatewaySweepHandler =
  (
    readEnv: (name: string) => string | undefined,
    createGateway: (secretKey: string) => PaymentGateway,
  ): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const { expectedLivemode, secretKey } = resolveWebhookConfig(readEnv);
    const outcome = await rpc(ServiceRpc.GatewayEventsSweep, {
      p_expected_livemode: expectedLivemode,
      p_limit: SWEEP_LIMIT,
    });
    await expireSiblingSessions(createGateway(secretKey), outcome);
  };

export const createRefundOrphansHandler =
  (
    readEnv: (name: string) => string | undefined,
    createGateway: (secretKey: string) => PaymentGateway,
  ): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const secretKey = resolveStripeSecretKey(readEnv);
    await sweepRefundOrphans({ gateway: createGateway(secretKey), rpc, signal: job.signal });
  };

export const createPaymentExpireHandler = (): JobHandler => async (job, rpc) => {
  job.signal.throwIfAborted();
  await rpc(ServiceRpc.PaymentSessionsExpireDue, { p_grace: EXPIRE_GRACE, p_limit: EXPIRE_LIMIT });
};

export const createShopPurgeHandler =
  (
    now: () => number = Date.now,
    supportStorage: () => ServerStorage | null = mediaPublicStorage,
  ): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    await rpc(ServiceRpc.RateLimitPurge, { p_older_than: RATE_LIMIT_RETENTION });
    await rpc(ServiceRpc.ShopCheckoutsExpireDue, { p_limit: CHECKOUT_EXPIRE_LIMIT });
    await rpc(ServiceRpc.ShopTrackingCodesPurge, { p_limit: CART_PURGE_LIMIT });
    await rpc(ServiceRpc.CustomerAuthPurge, { p_limit: CART_PURGE_LIMIT });
    const deadline = now() + PURGE_BUDGET_MS;
    let waitlistPurged: number;
    do {
      job.signal.throwIfAborted();
      waitlistPurged = Number(
        await rpc(ServiceRpc.ShopWaitlistPurge, { p_limit: CART_PURGE_LIMIT }),
      );
    } while (waitlistPurged >= CART_PURGE_LIMIT && now() < deadline);
    let newsletterPurged: number;
    do {
      job.signal.throwIfAborted();
      newsletterPurged = Number(
        await rpc(ServiceRpc.NewsletterPurge, { p_limit: CART_PURGE_LIMIT }),
      );
    } while (newsletterPurged >= CART_PURGE_LIMIT && now() < deadline);
    let purged = CART_PURGE_LIMIT;
    while (purged === CART_PURGE_LIMIT && now() < deadline) {
      job.signal.throwIfAborted();
      purged = Number(await rpc(ServiceRpc.ShopCartsPurgeExpired, { p_limit: CART_PURGE_LIMIT }));
    }
    await purgeSupportAttachments(rpc, supportStorage(), job.signal);
  };

export const createPaymentReconcileHandler =
  (
    readEnv: (name: string) => string | undefined,
    createGateway: (secretKey: string) => PaymentGateway,
  ): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const { expectedLivemode } = resolveWebhookConfig(readEnv);
    const secretKey = resolveStripeSecretKey(readEnv);
    await reconcileSessions({
      gateway: createGateway(secretKey),
      rpc,
      expectedLivemode,
      signal: job.signal,
    });
  };

export const createGatewayHandlers = (
  readEnv: (name: string) => string | undefined,
  createGateway: (secretKey: string) => PaymentGateway,
): JobHandlers => ({
  [GatewayJobKind.Sweep]: createGatewaySweepHandler(readEnv, createGateway),
  [GatewayJobKind.RefundOrphans]: createRefundOrphansHandler(readEnv, createGateway),
  [GatewayJobKind.Expire]: createPaymentExpireHandler(),
  [GatewayJobKind.Reconcile]: createPaymentReconcileHandler(readEnv, createGateway),
  [GatewayJobKind.ShopPurge]: createShopPurgeHandler(),
  [POD_RESUME_JOB_KIND]: createPodResumeHandler(async (code) =>
    podProviderFor(code, { active: true }),
  ),
  [POD_SUBMIT_JOB_KIND]: createPodSubmitHandler({
    resolveProvider: async (code) => podProviderFor(code, { active: true }),
    signUrl: signPrintUrl,
  }),
  [POD_EVENTS_JOB_KIND]: createPodEventsHandler(readEnv),
  ...createEmailHandlers({ sender: createNotConfiguredEmailSender(), readEnv }),
});
