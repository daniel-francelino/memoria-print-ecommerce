import { z } from "zod";
import { logError } from "@/lib/shared/logger";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import { SessionPaymentStatus, type GatewaySessionState } from "@/lib/shared/payments/types";
import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";

export type ReconcileRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export const RECONCILE_BATCH = 20;

const LOG_TAG = "payment_reconcile";

const candidatesSchema = z.array(
  z.object({
    session_id: z.string().uuid(),
    provider: z.string().min(1),
    external_id: z.string().min(1),
  }),
);

export type ReconcileDeps = {
  gateway: PaymentGateway;
  rpc: ReconcileRpc;
  expectedLivemode: boolean;
  signal: AbortSignal;
};

export async function reconcileSessions(deps: ReconcileDeps): Promise<void> {
  const candidates = candidatesSchema.parse(
    await deps.rpc(ServiceRpc.PaymentReconcileCandidates, { p_limit: RECONCILE_BATCH }),
  );
  for (const candidate of candidates) {
    deps.signal.throwIfAborted();
    if (candidate.provider !== deps.gateway.provider) continue;
    let state: GatewaySessionState | null = null;
    try {
      state = await deps.gateway.retrieveSession(candidate.external_id);
    } catch {
      logError(LOG_TAG, "lookup_failed", candidate.session_id);
    }
    const mismatch = state !== null && state.livemode !== deps.expectedLivemode;
    if (mismatch) logError(LOG_TAG, "livemode_mismatch", candidate.session_id);
    const verdict =
      state === null || mismatch ? null : state.paymentStatus === SessionPaymentStatus.Paid;
    await deps.rpc(ServiceRpc.PaymentReconcileRecord, {
      p_session: candidate.session_id,
      p_paid: verdict,
      p_livemode_mismatch: mismatch,
      p_payment_ref: state?.paymentId ?? null,
      p_amount_cents: state?.money?.amountCents ?? null,
      p_currency: state?.money?.currency ?? null,
    });
  }
}
