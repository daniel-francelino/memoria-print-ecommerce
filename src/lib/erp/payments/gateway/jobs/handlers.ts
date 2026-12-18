import {
  createFxRefreshHandler,
  FX_REFRESH_JOB_KIND,
} from "@/lib/erp/payments/gateway/jobs/fx-refresh";
import {
  createFxRecordHandler,
  FX_RECORD_JOB_KIND,
} from "@/lib/erp/payments/gateway/jobs/fx-record";
import { expireSiblingSessions } from "@/lib/erp/payments/gateway/expire-siblings";
import { REFUND_ORPHANS_JOB_KIND, sweepRefundOrphans } from "@/lib/shared/jobs/refund-execute";
import {
  createDueCheckoutsStep,
  createShopExpireHandler,
  createShopExpireStaleHandler,
  SHOP_EXPIRE_JOB_KIND,
  SHOP_EXPIRE_STALE_JOB_KIND,
} from "@/lib/erp/payments/gateway/jobs/shop-expire";
import {
  createReviewDispatchHandler,
  REVIEW_DISPATCH_JOB_KIND,
} from "@/lib/erp/payments/gateway/jobs/review-dispatch";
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
import { sweepOrphanSupportUploads } from "@/lib/shared/jobs/support-sweep";
import { supportStorage as guardedSupportStorage } from "@/lib/shared/jobs/support-storage.server";
import { errorLabel, logError } from "@/lib/shared/logger";
import { createEmailSender } from "@/lib/shared/email/factory";
import type { JobContext, JobHandler, JobHandlers, JobRpc } from "@/lib/shared/jobs/runner";
import type { ServerStorage } from "@/lib/shared/storage/types";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import type { SettlementReader } from "@/lib/shared/payments/settlement";
import { createStripeSettlementReader } from "@/lib/shared/payments/stripe/settlement";
import { ServiceRpc, type ServiceRpcName } from "@/lib/shared/supabase/service.server";

const SWEEP_LIMIT = 20;
const EXPIRE_LIMIT = 50;
const EXPIRE_GRACE = "1 hour";
const RATE_LIMIT_RETENTION = "2 days";
const CART_PURGE_LIMIT = 1000;
const CHECKOUT_EXPIRE_LIMIT = 500;
const PURGE_BUDGET_MS = 20_000;
const PURGE_LOG_TAG = "shop-purge";
const PURGE_STEP_FAILED = "failed";
const PURGE_FAILED_ERROR = "shop_purge_failed";

type PurgeStep = (job: JobContext, rpc: JobRpc) => Promise<unknown>;

export const GatewayJobKind = {
  Sweep: "gateway.sweep",
  RefundOrphans: REFUND_ORPHANS_JOB_KIND,
  Expire: "payment.expire",
  Reconcile: "payment.reconcile",
  ShopPurge: "shop.purge",
  ShopExpire: SHOP_EXPIRE_JOB_KIND,
  ShopExpireStale: SHOP_EXPIRE_STALE_JOB_KIND,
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

const batchedPurge =
  (name: ServiceRpcName, now: () => number, deadline: number, guaranteed = true): PurgeStep =>
  async (job, rpc) => {
    let purged = guaranteed ? 0 : CART_PURGE_LIMIT;
    let first = guaranteed;
    while (first || (purged >= CART_PURGE_LIMIT && now() < deadline)) {
      first = false;
      job.signal.throwIfAborted();
      purged = Number(await rpc(name, { p_limit: CART_PURGE_LIMIT }));
    }
  };

export const createShopPurgeHandler =
  (
    now: () => number = Date.now,
    supportStorage: () => ServerStorage | null = () => guardedSupportStorage()?.storage ?? null,
    dueCheckouts: PurgeStep = (_job, rpc) =>
      rpc(ServiceRpc.ShopCheckoutsExpireDue, { p_limit: CHECKOUT_EXPIRE_LIMIT }),
  ): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const deadline = now() + PURGE_BUDGET_MS;
    const steps: [string, PurgeStep][] = [
      ["rate_limit", () => rpc(ServiceRpc.RateLimitPurge, { p_older_than: RATE_LIMIT_RETENTION })],
      ["checkouts_expire", () => dueCheckouts(job, rpc)],
      ["unpaid_orders_scrub", batchedPurge(ServiceRpc.ShopOrdersUnpaidScrub, now, deadline)],
      [
        "tracking_codes",
        () => rpc(ServiceRpc.ShopTrackingCodesPurge, { p_limit: CART_PURGE_LIMIT }),
      ],
      ["customer_auth", () => rpc(ServiceRpc.CustomerAuthPurge, { p_limit: CART_PURGE_LIMIT })],
      ["waitlist", batchedPurge(ServiceRpc.ShopWaitlistPurge, now, deadline)],
      ["newsletter", batchedPurge(ServiceRpc.NewsletterPurge, now, deadline)],
      ["email_events", batchedPurge(ServiceRpc.EmailEventsPurge, now, deadline)],
      ["jobs", batchedPurge(ServiceRpc.JobsPurge, now, deadline)],
      ["analytics", batchedPurge(ServiceRpc.ShopAnalyticsPurge, now, deadline)],
      ["carts", batchedPurge(ServiceRpc.ShopCartsPurgeExpired, now, deadline, false)],
      ["support_attachments", () => purgeSupportAttachments(rpc, supportStorage(), job.signal)],
      ["support_orphans", () => sweepOrphanSupportUploads(rpc, supportStorage(), job.signal)],
    ];
    let failed = false;
    for (const [label, step] of steps) {
      job.signal.throwIfAborted();
      try {
        await step(job, rpc);
      } catch (error) {
        if (job.signal.aborted) throw error;
        failed = true;
        logError(PURGE_LOG_TAG, `${label}_${PURGE_STEP_FAILED}`, errorLabel(error));
      }
    }
    if (failed) throw new Error(PURGE_FAILED_ERROR);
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
  createSettlementReader: (secretKey: string) => SettlementReader = (secretKey) =>
    createStripeSettlementReader({ secretKey }),
): JobHandlers => ({
  [GatewayJobKind.Sweep]: createGatewaySweepHandler(readEnv, createGateway),
  [GatewayJobKind.RefundOrphans]: createRefundOrphansHandler(readEnv, createGateway),
  [GatewayJobKind.Expire]: createPaymentExpireHandler(),
  [GatewayJobKind.Reconcile]: createPaymentReconcileHandler(readEnv, createGateway),
  [GatewayJobKind.ShopPurge]: createShopPurgeHandler(
    Date.now,
    undefined,
    createDueCheckoutsStep(readEnv, createGateway),
  ),
  [GatewayJobKind.ShopExpireStale]: createShopExpireStaleHandler(readEnv, createGateway),
  [GatewayJobKind.ShopExpire]: createShopExpireHandler(readEnv, createGateway),
  [POD_RESUME_JOB_KIND]: createPodResumeHandler(async (code) =>
    podProviderFor(code, { active: true }),
  ),
  [POD_SUBMIT_JOB_KIND]: createPodSubmitHandler({
    resolveProvider: async (code) => podProviderFor(code, { active: true }),
    signUrl: signPrintUrl,
  }),
  [POD_EVENTS_JOB_KIND]: createPodEventsHandler(readEnv),
  [REVIEW_DISPATCH_JOB_KIND]: createReviewDispatchHandler(),
  [FX_REFRESH_JOB_KIND]: createFxRefreshHandler(),
  [FX_RECORD_JOB_KIND]: createFxRecordHandler(readEnv, createSettlementReader),
  ...createEmailHandlers({ sender: createEmailSender({ readEnv }), readEnv }),
});
