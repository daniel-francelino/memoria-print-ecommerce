import {
  ServiceRpc,
  type ServiceRpcArgs,
  type ServiceRpcName,
} from "@/lib/shared/supabase/service.server";
import { returnRefundLinkSchema, returnRefundTargetSchema, type ReturnRefundTarget } from "./types";

export type ReturnRpc = (name: ServiceRpcName, args: ServiceRpcArgs) => Promise<unknown>;

export type ReturnRefundInput = {
  receivableId: string;
  originalPaymentId: string;
  amountCents: number;
  reason: string;
  idempotencyKey: string;
};

type RefundResult = { ok: boolean; refundId?: string };

export type ReturnRefundDeps<R extends RefundResult> = {
  rpc: ReturnRpc;
  refund: (input: ReturnRefundInput) => Promise<R>;
  actorId: string;
};

export type ReturnRefundOutcome<R> = {
  refund: R;
  target: ReturnRefundTarget;
  linkedState: string | null;
};

export async function runReturnRefund<R extends RefundResult>(
  deps: ReturnRefundDeps<R>,
  returnId: string,
): Promise<ReturnRefundOutcome<R>> {
  const target = returnRefundTargetSchema.parse(
    await deps.rpc(ServiceRpc.ReturnRefundTarget, { p_return: returnId, p_actor: deps.actorId }),
  );
  const refund = await deps.refund({
    receivableId: target.receivable_id,
    originalPaymentId: target.original_payment_id,
    amountCents: target.amount_cents,
    reason: target.reason,
    idempotencyKey: target.idempotency_key,
  });
  if (!refund.ok || !refund.refundId) return { refund, target, linkedState: null };
  const linked = returnRefundLinkSchema.parse(
    await deps.rpc(ServiceRpc.ReturnRequestRefundLink, {
      p_return: returnId,
      p_refund: refund.refundId,
      p_actor: deps.actorId,
    }),
  );
  return { refund, target, linkedState: linked.state };
}
