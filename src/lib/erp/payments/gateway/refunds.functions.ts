import { createServerFn } from "@tanstack/react-start";
import { executeGatewayRefund, RefundErrorKey } from "@/lib/erp/payments/gateway/refunds/execute";
import type { RefundSummary } from "@/lib/erp/payments/gateway/refunds/execute";
import { resolveStripeSecretKey } from "@/lib/erp/payments/gateway/webhook/ingest";
import { gatewayIndicatorSchema, gatewayRefundSchema } from "@/lib/erp/payments/schemas";
import type { GatewayRefundableRow, GatewayRefundRow, RefundBlock } from "@/lib/erp/payments/types";
import { Action } from "@/lib/shared/auth/actions";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import type { PaymentRefundState } from "@/lib/shared/payments/records";
import { createStripeGateway } from "@/lib/shared/payments/stripe/stripe-gateway";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { readProcessEnv, serviceRpc } from "@/lib/shared/supabase/service.server";

export const requestGatewayRefund = createServerFn({ method: "POST" })
  .validator(gatewayRefundSchema)
  .handler(async ({ data }): Promise<Result<RefundSummary>> => {
    const caller = await requireActionServer(Action.Payments.Refund);
    if (!caller) return denied;

    let secretKey: string;
    try {
      secretKey = resolveStripeSecretKey(readProcessEnv);
    } catch {
      return fail({ message: RefundErrorKey.GatewayUnavailable });
    }
    return executeGatewayRefund(
      {
        gateway: createStripeGateway({ secretKey, keepOtherLivemode: true }),
        rpc: (name, args) => serviceRpc(name, args),
        actorId: caller.userId,
        now: () => new Date(),
      },
      data,
    );
  });

export const listGatewayRefundables = createServerFn({ method: "GET" })
  .validator(gatewayIndicatorSchema)
  .handler(
    async ({
      data,
    }): Promise<Result<{ payments: GatewayRefundableRow[]; refunds: GatewayRefundRow[] }>> => {
      const caller = await requireActionServer(Action.Payments.View);
      if (!caller) return denied;

      const [payments, refunds] = await Promise.all([
        caller.supabase.rpc("payment_refundable_list", { p_receivable: data.receivableId }),
        caller.supabase.rpc("payment_refunds_list", { p_receivable: data.receivableId }),
      ]);
      if (payments.error) return fail(payments.error, "Não foi possível carregar os reembolsos.");
      if (refunds.error) return fail(refunds.error, "Não foi possível carregar os reembolsos.");
      return {
        ok: true,
        payments: (payments.data ?? []).map((row) => ({
          paymentId: row.payment_id,
          method: row.method,
          currency: row.currency,
          amountCents: Number(row.amount_cents),
          refundedCents: Number(row.refunded_cents),
          openCents: Number(row.open_cents),
          refundableCents: Number(row.refundable_cents),
          blocked: (row.blocked as RefundBlock | null) ?? null,
        })),
        refunds: (refunds.data ?? []).map((row) => ({
          id: row.refund_id,
          state: row.state as PaymentRefundState,
          amountCents: Number(row.amount_cents),
          currency: row.currency,
          reason: row.reason,
          originalPaymentId: row.original_payment_id,
          createdAt: row.created_at,
        })),
      };
    },
  );
