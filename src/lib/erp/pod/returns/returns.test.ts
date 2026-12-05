import { describe, expect, it, vi } from "vitest";
import { runReturnRefund } from "@/lib/erp/pod/returns/refund";
import {
  returnCloseInput,
  returnDecideInput,
  returnOpenInput,
} from "@/lib/erp/pod/returns/schemas";
import { ReturnBearer } from "@/lib/erp/pod/returns/types";
import { ServiceRpc, type ServiceRpcArgs } from "@/lib/shared/supabase/service.server";

const ID = "11111111-1111-4111-8111-111111111111";
const REFUND = "22222222-2222-4222-8222-222222222222";
const ACTOR = "33333333-3333-4333-8333-333333333333";

const target = {
  receivable_id: ID,
  original_payment_id: ID,
  amount_cents: 2500,
  currency: "EUR",
  reason: "Devolução OS-1",
  idempotency_key: `return:${ID}:1`,
  replay: false,
  other_receipts: 0,
  capped: false,
};

describe("return schemas", () => {
  it("requires items and a reason of 3 to 300 characters", () => {
    expect(returnOpenInput.safeParse({ orderId: ID, reason: "ok", items: [] }).success).toBe(false);
    expect(
      returnOpenInput.safeParse({
        orderId: ID,
        reason: "Chegou dobrado",
        items: [{ itemId: ID, quantity: 1 }],
      }).success,
    ).toBe(true);
  });

  it("needs a bearer to approve and a note to reject", () => {
    const base = { returnId: ID, version: 1 };
    const noBearer = { ...base, approve: true, refundCents: null, note: null };
    expect(returnDecideInput.safeParse(noBearer).success).toBe(false);
    const approve = { ...noBearer, bearer: ReturnBearer.Brand };
    expect(returnDecideInput.safeParse(approve).success).toBe(true);
    expect(returnDecideInput.safeParse({ ...base, approve: false }).success).toBe(false);
    expect(returnCloseInput.safeParse({ ...base, note: "x" }).success).toBe(false);
  });
});

describe("runReturnRefund", () => {
  it("asks the target, refunds through the gateway flow and links the refund", async () => {
    const calls: string[] = [];
    const rpc = vi.fn(async (name: string, args: ServiceRpcArgs) => {
      calls.push(name);
      if (name === ServiceRpc.ReturnRefundTarget) {
        expect(args).toEqual({ p_return: ID, p_actor: ACTOR });
        return target;
      }
      expect(args).toEqual({ p_return: ID, p_refund: REFUND, p_actor: ACTOR });
      return { state: "received", refund_state: "pending", replay: false };
    });
    const refund = vi.fn(async () => ({ ok: true, refundId: REFUND }));
    const out = await runReturnRefund({ rpc, refund, actorId: ACTOR }, ID);
    expect(refund).toHaveBeenCalledWith({
      receivableId: ID,
      originalPaymentId: ID,
      amountCents: 2500,
      reason: "Devolução OS-1",
      idempotencyKey: `return:${ID}:1`,
    });
    expect(calls).toEqual([ServiceRpc.ReturnRefundTarget, ServiceRpc.ReturnRequestRefundLink]);
    expect(out.linkedState).toBe("received");
  });

  it("does not link when the gateway refused", async () => {
    const rpc = vi.fn(async () => target);
    const refund = vi.fn(async () => ({ ok: false }));
    const out = await runReturnRefund({ rpc, refund, actorId: ACTOR }, ID);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(out.linkedState).toBeNull();
  });

  it("propagates a target refusal without refunding", async () => {
    const rpc = vi.fn(async () => {
      throw new Error("return_refund_not_ready");
    });
    const refund = vi.fn(async () => ({ ok: true, refundId: REFUND }));
    await expect(runReturnRefund({ rpc, refund, actorId: ACTOR }, ID)).rejects.toThrow(
      "return_refund_not_ready",
    );
    expect(refund).not.toHaveBeenCalled();
  });
});
