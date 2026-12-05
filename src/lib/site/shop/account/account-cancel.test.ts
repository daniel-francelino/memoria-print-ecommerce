import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { PaymentRefundState } from "@/lib/shared/payments/records";
import { createFakePaymentGateway, FakeFailure } from "@/lib/shared/payments/fake";
import { RefundStatus } from "@/lib/shared/payments/types";
import {
  ServiceRpc,
  ServiceRpcError,
  ServiceRpcErrorCode,
} from "@/lib/shared/supabase/service.server";
import {
  runCancelAccountOrder,
  runGetAccountCancelState,
  type AccountCancelDeps,
} from "@/lib/site/shop/account/account-cancel";
import {
  AccountCancelFailure,
  AccountCancelKind,
  AccountCancelRefundState,
  accountCancelStateSchema,
  cancelAccountOrderSchema,
} from "@/lib/site/shop/account/account-cancel-types";

const IP = "ab".repeat(32);
const RECEIVABLE = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const ORIGINAL = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";
const REFUND = "5b1c2d3e-4f5a-4b6c-8d7e-9f0a1b2c3d4e";
const TOTAL = 4590;
const input = { number: "MP-1" };

type Options = {
  enabled?: boolean;
  eligible?: boolean;
  prepare?: unknown;
  failure?: (typeof FakeFailure)[keyof typeof FakeFailure];
  refundStatus?: RefundStatus;
  hasGateway?: boolean;
  deadlocks?: number;
  refundState?: string;
};

const setup = async (options: Options = {}) => {
  const { enabled = true, eligible = true, hasGateway = true } = options;
  const gateway = createFakePaymentGateway({
    now: () => new Date(0),
    ...(options.refundStatus ? { refundStatus: options.refundStatus } : {}),
  });
  const created = await gateway.createCheckoutSession({
    reference: { kind: "checkout", id: "c-1" },
    idempotencyKey: "s-1",
    currency: "EUR",
    lines: [{ name: "Print", unitAmountCents: TOTAL, quantity: 1 }],
    shipping: null,
    customerEmail: null,
    allowedMethods: ["card"],
    locale: null,
    expiresAt: new Date(3_600_000),
    successUrl: "https://example.com/ok",
    cancelUrl: "https://example.com/no",
  });
  gateway.markPaid(created.externalId);
  const broken = options.failure ? createFakePaymentGateway({ failure: options.failure }) : null;
  const used = broken
    ? { ...gateway, refund: broken.refund, findRefund: broken.findRefund }
    : gateway;
  const refundSpy = vi.spyOn(used, "refund");
  let deadlocksLeft = options.deadlocks ?? 0;
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const prepared = options.prepare ?? {
    status: "ok",
    replay: false,
    refund: {
      refund_id: REFUND,
      state: "requested",
      receivable_id: RECEIVABLE,
      original_payment_id: ORIGINAL,
      payment_external_ref: "pi_fake_cs_test_fake1",
      amount_cents: TOTAL,
      currency: "EUR",
    },
  };
  const rpc = vi.fn(async (name: string, args: Record<string, unknown>) => {
    calls.push({ name, args });
    if (name === ServiceRpc.CustomerOrderCancelState) {
      return {
        status: "ok",
        eligible: enabled && eligible,
        refund_state: options.refundState ?? "none",
      };
    }
    if (name === ServiceRpc.CustomerCancelPrepare) return prepared;
    if (name === ServiceRpc.PaymentRefundConfirm && deadlocksLeft > 0) {
      deadlocksLeft -= 1;
      throw new ServiceRpcError(ServiceRpcErrorCode.Failed, "deadlock detected", "40P01");
    }
    if (name === ServiceRpc.PaymentRefundConfirm) return { state: args["p_state"] };
    return {};
  });
  const deps: AccountCancelDeps = {
    rpc,
    allowed: vi.fn(async () => true),
    tokenHash: async (token) => `\\xhash-${token}`,
    fail: vi.fn(),
    gateway: () => (hasGateway ? used : null),
    now: () => new Date(0),
  };
  const names = () => calls.map((call) => call.name);
  return { deps, calls, names, refundSpy, rpc };
};

describe("customer cancellation: P8 pure scenarios", () => {
  it("P8-01 setting OFF: no prepare, no gateway call, neutral answer", async () => {
    const { deps, names, refundSpy } = await setup({ enabled: false });
    expect(await runCancelAccountOrder(deps, IP, "tok", input)).toEqual({
      kind: AccountCancelKind.NotEligible,
    });
    expect(names()).toEqual([ServiceRpc.CustomerOrderCancelState]);
    expect(refundSpy).not.toHaveBeenCalled();
  });

  it("P8-01 state answer is false when the setting is off", async () => {
    const { deps } = await setup({ enabled: false });
    expect(await runGetAccountCancelState(deps, IP, "tok", input)).toEqual({
      eligible: false,
      refundState: AccountCancelRefundState.None,
    });
  });

  it("state answer carries the server refund state after a reload", async () => {
    const { deps } = await setup({ eligible: false, refundState: "pending" });
    expect(await runGetAccountCancelState(deps, IP, "tok", input)).toEqual({
      eligible: false,
      refundState: AccountCancelRefundState.Pending,
    });
  });

  it("state schema is strict and rejects unknown refund states and extra keys", () => {
    const base = { status: "ok", eligible: true, refund_state: "none" };
    expect(accountCancelStateSchema.safeParse(base).success).toBe(true);
    expect(accountCancelStateSchema.safeParse({ ...base, refund_state: "requested" }).success).toBe(
      false,
    );
    expect(accountCancelStateSchema.safeParse({ ...base, amount_cents: 1 }).success).toBe(false);
    expect(accountCancelStateSchema.safeParse({ status: "ok", eligible: true }).success).toBe(
      false,
    );
  });

  it("malformed state answer fails closed", async () => {
    const { deps } = await setup();
    deps.rpc = vi.fn(async () => ({ status: "ok", eligible: true }));
    expect(await runGetAccountCancelState(deps, IP, "tok", input)).toEqual({
      eligible: false,
      refundState: AccountCancelRefundState.None,
    });
    expect(deps.fail).toHaveBeenCalledWith(AccountCancelFailure.StateInvalid);
  });

  it("P8-02 eligible: full amount in integer cents, explicit currency, refund id key", async () => {
    const { deps, names, refundSpy, calls } = await setup();
    expect(await runCancelAccountOrder(deps, IP, "tok", input)).toEqual({
      kind: AccountCancelKind.Cancelled,
    });
    expect(refundSpy).toHaveBeenCalledTimes(1);
    expect(refundSpy.mock.calls[0]?.[0]).toMatchObject({
      money: { amountCents: TOTAL, currency: "EUR" },
      idempotencyKey: `refund:${REFUND}`,
      refundRowId: REFUND,
    });
    expect(names()).not.toContain(ServiceRpc.PaymentRefundRequest);
    expect(calls[0]?.args).toEqual({ p_token_hash: "\\xhash-tok", p_number: "MP-1" });
    expect(names()).toContain(ServiceRpc.PaymentRefundConfirm);
  });

  it("P8-03 repeat calls reuse the same refund row and the same gateway key", async () => {
    const { deps, refundSpy } = await setup();
    await runCancelAccountOrder(deps, IP, "tok", input);
    await runCancelAccountOrder(deps, IP, "tok", input);
    const keys = refundSpy.mock.calls.map((call) => call[0].idempotencyKey);
    expect(new Set(keys).size).toBe(1);
  });

  it("P8-04..08 every refusal answers the same neutral result without a refund", async () => {
    const { deps, refundSpy } = await setup({ prepare: { status: "not_eligible" } });
    expect(await runCancelAccountOrder(deps, IP, "tok", input)).toEqual({
      kind: AccountCancelKind.NotEligible,
    });
    const ineligible = await setup({ eligible: false });
    expect(await runCancelAccountOrder(ineligible.deps, IP, "tok", input)).toEqual({
      kind: AccountCancelKind.NotEligible,
    });
    expect(refundSpy).not.toHaveBeenCalled();
    expect(ineligible.refundSpy).not.toHaveBeenCalled();
  });

  it("P8-09 a deadlock on the settle call is retried and the cancel completes", async () => {
    const { deps, names } = await setup({ deadlocks: 1 });
    expect(await runCancelAccountOrder(deps, IP, "tok", input)).toEqual({
      kind: AccountCancelKind.Cancelled,
    });
    expect(names().filter((name) => name === ServiceRpc.PaymentRefundConfirm).length).toBe(2);
  });

  it("P8-09 persistent deadlocks stop after the retry budget and answer failed", async () => {
    const { deps, names } = await setup({ deadlocks: 10 });
    expect((await runCancelAccountOrder(deps, IP, "tok", input)).kind).not.toBe(
      AccountCancelKind.Cancelled,
    );
    expect(
      names().filter((name) => name === ServiceRpc.PaymentRefundConfirm).length,
    ).toBeLessThanOrEqual(6);
  });

  it("P8-07 no session token: neutral, no rpc", async () => {
    const { deps, rpc } = await setup();
    expect(await runCancelAccountOrder(deps, IP, null, input)).toEqual({
      kind: AccountCancelKind.NotEligible,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("P8-09 gateway refund fails with an unknown outcome: stays requested, sweep scheduled, no cancel", async () => {
    const { deps, names, calls } = await setup({ failure: FakeFailure.Timeout });
    const result = await runCancelAccountOrder(deps, IP, "tok", input);
    expect(result).toEqual({ kind: AccountCancelKind.Verifying });
    expect(names()).toContain(ServiceRpc.JobsEnqueue);
    expect(calls.some((call) => call.args["p_state"] === PaymentRefundState.Canceled)).toBe(false);
  });

  it("P8-09 gateway rejects: refund confirmed failed, customer sees the neutral failure", async () => {
    const { deps, calls } = await setup({ failure: FakeFailure.ClientError });
    expect(await runCancelAccountOrder(deps, IP, "tok", input)).toEqual({
      kind: AccountCancelKind.Failed,
    });
    expect(calls.some((call) => call.args["p_state"] === "failed")).toBe(true);
  });

  it("pending refund is reported as verifying", async () => {
    const { deps } = await setup({ refundStatus: RefundStatus.Pending });
    expect(await runCancelAccountOrder(deps, IP, "tok", input)).toEqual({
      kind: AccountCancelKind.Verifying,
    });
  });

  it("gateway not configured fails closed before any prepare", async () => {
    const { deps, names } = await setup({ hasGateway: false });
    expect(await runCancelAccountOrder(deps, IP, "tok", input)).toEqual({
      kind: AccountCancelKind.Failed,
    });
    expect(names()).not.toContain(ServiceRpc.CustomerCancelPrepare);
    expect(deps.fail).toHaveBeenCalledWith(AccountCancelFailure.GatewayUnavailable);
  });

  it("rate limit blocks the action without rpc", async () => {
    const { deps, rpc } = await setup();
    deps.allowed = vi.fn(async () => false);
    expect(await runCancelAccountOrder(deps, IP, "tok", input)).toEqual({
      kind: AccountCancelKind.Failed,
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("input carries only the order number", () => {
    expect(cancelAccountOrderSchema.safeParse({ number: "MP-1", amount: 1 }).success).toBe(true);
    expect(Object.keys(cancelAccountOrderSchema.parse({ number: "MP-1", amount: 1 }))).toEqual([
      "number",
    ]);
  });
});

describe("customer_order_cancel_state refund_state output", () => {
  const sql = readFileSync("supabase/migrations/20270202002000_customer_cancel.sql", "utf8")
    .split(String.fromCharCode(13))
    .join("");
  const body = sql.slice(
    sql.indexOf("create function public.customer_order_cancel_state"),
    sql.indexOf("create function public.customer_cancel_prepare"),
  );

  it("derives the state from the live customer-cancel refund key only", () => {
    expect(body).toContain("'^refund:customer_cancel:' || v_order::text || ':[0-9]+$'");
    expect(body).not.toMatch(/idempotency_key like/);
    expect(sql.split("idempotency_key ~ ('^' || v_prefix || '[0-9]+$')").length - 1).toBe(2);
    expect(body).toContain("when v_state in ('requested', 'pending') then 'pending'");
    expect(body).toContain("'refund_state', v_refund");
  });

  it("never exposes ids, amounts or gateway references", () => {
    const output = body.slice(body.indexOf("return jsonb_build_object"));
    expect(output).not.toMatch(/amount|_id|refund_id|external|idempotency|payment_/);
  });

  it("stays read-only and keeps the owner and setting gates", () => {
    expect(body).not.toMatch(/\b(insert|update|delete|perform)\b/i);
    expect(body).toContain("coalesce(v_on, false) and v_order is not null");
  });
});
