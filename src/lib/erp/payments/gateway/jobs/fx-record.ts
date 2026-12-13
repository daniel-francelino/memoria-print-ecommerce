import { z } from "zod";
import { resolveStripeSecretKey } from "@/lib/erp/payments/gateway/webhook/ingest";
import type { JobHandler } from "@/lib/shared/jobs/runner";
import { errorLabel, logError } from "@/lib/shared/logger";
import {
  SettlementKind,
  type GatewaySettlement,
  type SettlementReader,
} from "@/lib/shared/payments/settlement";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

export const FX_RECORD_JOB_KIND = "payment.fx_record";
export const FX_RECORD_BATCH = 20;
const LOG_TAG = "payment_fx_record";
const RECORD_FAILED_ERROR = "fx_record_failed";
const MISMATCH_ERROR = "fx_record_mismatch";

const candidatesSchema = z.array(
  z.object({
    kind: z.nativeEnum(SettlementKind),
    provider: z.string().min(1),
    payment_id: z.string().uuid(),
    refund_id: z.string().uuid().nullable(),
    dispute_id: z.string().uuid().nullable(),
    external_id: z.string().min(1),
    currency: z.string().length(3),
    amount_cents: z.number().int().positive(),
  }),
);

type Candidate = z.infer<typeof candidatesSchema>[number];

const readSettlements = async (
  reader: SettlementReader,
  candidate: Candidate,
): Promise<GatewaySettlement[]> => {
  if (candidate.kind === SettlementKind.Dispute) return reader.readDisputes(candidate.external_id);
  const single =
    candidate.kind === SettlementKind.Refund
      ? await reader.readRefund(candidate.external_id)
      : await reader.readPayment(candidate.external_id);
  return single === null ? [] : [single];
};

const matchesCandidate = (settlement: GatewaySettlement, candidate: Candidate): boolean =>
  settlement.presentment.currency === candidate.currency &&
  settlement.presentment.amountCents === candidate.amount_cents;

export const createFxRecordHandler =
  (
    readEnv: (name: string) => string | undefined,
    createReader: (secretKey: string) => SettlementReader,
  ): JobHandler =>
  async (job, rpc) => {
    job.signal.throwIfAborted();
    const reader = createReader(resolveStripeSecretKey(readEnv));
    const candidates = candidatesSchema.parse(
      await rpc(ServiceRpc.PaymentFxPending, { p_limit: FX_RECORD_BATCH }),
    );
    let failed = false;
    for (const candidate of candidates) {
      job.signal.throwIfAborted();
      if (candidate.provider !== reader.provider) continue;
      try {
        const settlements = await readSettlements(reader, candidate);
        if (settlements.some((settlement) => !matchesCandidate(settlement, candidate))) {
          failed = true;
          logError(LOG_TAG, MISMATCH_ERROR, candidate.payment_id, candidate.kind);
          continue;
        }
        for (const settlement of settlements) {
          await rpc(ServiceRpc.PaymentFxRecordService, {
            p_payment: candidate.payment_id,
            p_kind: candidate.kind,
            p_refund: candidate.refund_id,
            p_dispute: candidate.dispute_id,
            p_provider: candidate.provider,
            p_balance_transaction: settlement.balanceTransactionId,
            p_presentment_currency: settlement.presentment.currency,
            p_presentment_amount_cents: settlement.presentment.amountCents,
            p_settled_currency: settlement.settled.currency,
            p_settled_gross_cents: settlement.settled.amountCents,
            p_stripe_fee_cents: settlement.feeCents,
            p_settled_net_cents: settlement.netCents,
            p_provider_rate_pres_to_settled: settlement.providerRatePresToSettled,
            p_occurred_at: settlement.occurredAt.toISOString(),
          });
        }
      } catch (error) {
        if (job.signal.aborted) throw error;
        failed = true;
        logError(LOG_TAG, RECORD_FAILED_ERROR, candidate.payment_id, errorLabel(error));
      }
    }
    if (failed) throw new Error(RECORD_FAILED_ERROR);
  };
