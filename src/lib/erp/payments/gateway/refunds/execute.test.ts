import { describe, expect, it } from "vitest";
import {
  executeGatewayRefund,
  sweepRefundOrphans,
  type RefundRpc,
} from "@/lib/erp/payments/gateway/refunds/execute";
import {
  paymentErrorFromStatus,
  PaymentError,
  PaymentErrorCode,
} from "@/lib/shared/payments/errors";
import { PaymentRefundState } from "@/lib/shared/payments/records";
import {
  createFakePaymentGateway,
  FakeFailure,
  type FakePaymentOptions,
} from "@/lib/shared/payments/fake";
import { RefundStatus } from "@/lib/shared/payments/types";
import { ServiceRpcError, ServiceRpcErrorCode } from "@/lib/shared/supabase/service.server";

const RECEIVABLE = "7d3f0c1e-2b4a-4c5d-8e6f-0a1b2c3d4e5f";
const ORIGINAL = "9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d";
const ACTOR = "11111111-2222-4333-8444-555555555555";
const HOUR = 3_600_000;
const MAX_CENTS = 5300;
const PAYMENT_REF = "pi_fake_cs_test_fake1";

async function setup(options: FakePaymentOptions = {}, allowed = true) {
  const { failure, ...rest } = options;
  const gateway = createFakePaymentGateway({ now: () => new Date(0), ...rest });
  const broken = failure ? createFakePaymentGateway({ failure }) : null;
  const created = await gateway.createCheckoutSession({
    reference: { kind: "checkout", id: "c-1" },
    idempotencyKey: "s-1",
    currency: "EUR",
    lines: [{ name: "Print", unitAmountCents: MAX_CENTS, quantity: 1 }],
    shipping: null,
    customerEmail: null,
    allowedMethods: ["card"],
    locale: null,
    expiresAt: new Date(HOUR),
    successUrl: "https://example.com/ok",
    cancelUrl: "https://example.com/no",
  });
  gateway.markPaid(created.externalId);
  const paymentRef = PAYMENT_REF;
  const rows = new Map<
    string,
    { id: string; key: string; amount: number; state: string; external: string | null }
  >();
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const guardRequest = (found: unknown, amount: number) => {
    if (!allowed) throw new ServiceRpcError(ServiceRpcErrorCode.Failed, "forbidden");
    const exceeds = !found && amount > MAX_CENTS;
    if (exceeds) throw new ServiceRpcError(ServiceRpcErrorCode.Failed, "refund_exceeds");
  };
  const requestRefund = (args: Record<string, unknown>) => {
    const key = String(args["p_idempotency_key"]);
    const found = [...rows.values()].find((row) => row.key === key);
    const amount = Number(args["p_amount_cents"]);
    guardRequest(found, amount);
    const row = found ?? {
      id: crypto.randomUUID(),
      key,
      amount,
      state: "requested",
      external: null,
    };
    rows.set(row.id, row);
    return {
      refund_id: row.id,
      state: row.state,
      receivable_id: RECEIVABLE,
      original_payment_id: ORIGINAL,
      payment_external_ref: paymentRef,
      amount_cents: row.amount,
      currency: "EUR",
    };
  };
  const confirmRefund = (args: Record<string, unknown>) => {
    const row = rows.get(String(args["p_refund"]));
    if (!row) throw new Error("missing");
    row.state = String(args["p_state"]);
    row.external = (args["p_external_id"] as string | null) ?? row.external;
    return { state: row.state };
  };
  const listOrphans = () =>
    [...rows.values()]
      .filter((row) => row.state === "requested")
      .map((row) => ({
        refund_id: row.id,
        payment_external_ref: paymentRef,
        amount_cents: row.amount,
        currency: "EUR",
      }));
  const handlers: Record<string, (args: Record<string, unknown>) => unknown> = {
    payment_refund_request: requestRefund,
    payment_refund_confirm: confirmRefund,
    payment_refund_orphans_list: listOrphans,
  };
  const rpc: RefundRpc = async (name, args) => {
    calls.push({ name, args });
    const handler = handlers[name];
    return handler ? handler(args) : {};
  };
  const used = broken
    ? { ...gateway, refund: broken.refund, findRefund: broken.findRefund }
    : gateway;
  const deps = { gateway: used, rpc, actorId: ACTOR, now: () => new Date(0) };
  const input = {
    receivableId: RECEIVABLE,
    originalPaymentId: ORIGINAL,
    amountCents: 1000,
    reason: "cortesia",
    idempotencyKey: "key-12345",
  };
  return { gateway, rows, calls, deps, input };
}

const names = (calls: { name: string }[]) => calls.map((call) => call.name);

describe("gateway refund server flow", () => {
  it("succeeds: request, gateway with row id, confirm succeeded", async () => {
    const { deps, input, calls, rows } = await setup();
    const result = await executeGatewayRefund(deps, input);
    expect(result).toMatchObject({ ok: true, state: PaymentRefundState.Succeeded });
    expect(names(calls)).toEqual(["payment_refund_request", "payment_refund_confirm"]);
    expect(calls[0]?.args["p_actor"]).toBe(ACTOR);
    const [row] = [...rows.values()];
    expect(row?.external).toBe("re_fake1");
  });

  it("sends refund_row_id to the gateway and finds it back by it", async () => {
    const { deps, input, gateway, rows } = await setup();
    await executeGatewayRefund(deps, input);
    const [row] = [...rows.values()];
    const found = await gateway.findRefund({
      paymentId: PAYMENT_REF,
      refundRowId: row?.id ?? "",
    });
    expect(found?.externalId).toBe("re_fake1");
  });

  it("keeps pending when the gateway answers pending", async () => {
    const { deps, input } = await setup({ refundStatus: RefundStatus.Pending });
    expect(await executeGatewayRefund(deps, input)).toMatchObject({
      ok: true,
      state: PaymentRefundState.Pending,
    });
  });

  it("confirms failed when the gateway answers failed", async () => {
    const { deps, input } = await setup({ refundStatus: RefundStatus.Failed });
    expect(await executeGatewayRefund(deps, input)).toMatchObject({
      ok: true,
      state: PaymentRefundState.Failed,
    });
  });

  it("confirms failed on a definite gateway rejection", async () => {
    const { deps, input, rows } = await setup({ failure: FakeFailure.ClientError });
    const result = await executeGatewayRefund(deps, input);
    expect(result).toMatchObject({ ok: true, state: PaymentRefundState.Failed, verifying: false });
    expect([...rows.values()][0]?.state).toBe("failed");
  });

  it("treats an HTTP 408 on the write as unknown: stays requested and schedules the sweep", async () => {
    const { deps, input, calls, rows } = await setup();
    const gateway = {
      ...deps.gateway,
      refund: async () => {
        throw paymentErrorFromStatus(408, { write: true });
      },
    };
    const result = await executeGatewayRefund({ ...deps, gateway }, input);
    expect(result).toMatchObject({ ok: true, state: "requested", verifying: true });
    expect([...rows.values()][0]?.state).toBe("requested");
    expect(names(calls)).toEqual(["payment_refund_request", "jobs_enqueue"]);
  });

  it("leaves requested and schedules the sweep on timeout, never confirming", async () => {
    const { deps, input, calls, rows } = await setup({ failure: FakeFailure.Timeout });
    const result = await executeGatewayRefund(deps, input);
    expect(result).toMatchObject({ ok: true, state: "requested", verifying: true });
    expect([...rows.values()][0]?.state).toBe("requested");
    expect(names(calls)).toEqual(["payment_refund_request", "jobs_enqueue"]);
    expect(calls[1]?.args["p_kind"]).toBe("payments.refund_orphans");
  });

  it("is idempotent: the same key does not create or send a second refund", async () => {
    const { deps, input, rows, gateway } = await setup();
    await executeGatewayRefund(deps, input);
    const again = await executeGatewayRefund(deps, input);
    expect(again).toMatchObject({ ok: true, state: PaymentRefundState.Succeeded });
    expect(rows.size).toBe(1);
    expect(gateway.provider).toBe("stripe");
  });

  it("maps the SQL error for an amount above the maximum", async () => {
    const { deps, input } = await setup();
    const result = await executeGatewayRefund(deps, { ...input, amountCents: MAX_CENTS + 1 });
    expect(result).toMatchObject({ ok: false });
    expect(result.ok ? "" : result.message).toContain("ultrapassa");
  });

  it("denies without permission and never reaches the gateway", async () => {
    const { deps, input, calls } = await setup({}, false);
    const result = await executeGatewayRefund(deps, input);
    expect(result).toMatchObject({ ok: false, code: "denied" });
    expect(names(calls)).toEqual(["payment_refund_request"]);
  });
});

describe("refund orphan sweep", () => {
  const signal = new AbortController().signal;

  it("flags the refund and does not cancel when the lookup fails", async () => {
    const { deps, input, rows, calls } = await setup({ failure: FakeFailure.Timeout });
    await executeGatewayRefund(deps, input);
    await sweepRefundOrphans({ gateway: deps.gateway, rpc: deps.rpc, signal });
    expect(names(calls)).toContain("payment_refund_lookup_failed");
    expect([...rows.values()][0]?.state).toBe("requested");
  });

  it("cancels only after a lookup that found nothing", async () => {
    const { deps, input, rows } = await setup({ failure: FakeFailure.Timeout });
    await executeGatewayRefund(deps, input);
    await sweepRefundOrphans({ gateway: createFakePaymentGateway(), rpc: deps.rpc, signal });
    expect([...rows.values()][0]?.state).toBe("canceled");
  });

  it("confirms the refund the gateway already has", async () => {
    const { deps, input, rows } = await setup();
    await executeGatewayRefund(deps, input);
    const [row] = [...rows.values()];
    if (row) {
      row.state = "requested";
      row.external = null;
    }
    await sweepRefundOrphans({ gateway: deps.gateway, rpc: deps.rpc, signal });
    expect(row?.state).toBe("succeeded");
    expect(row?.external).toBe("re_fake1");
  });

  it("keeps settling the others when one lookup keeps failing", async () => {
    const { deps, input, rows, calls } = await setup({ failure: FakeFailure.Timeout });
    await executeGatewayRefund(deps, input);
    await executeGatewayRefund(deps, { ...input, idempotencyKey: "key-67890" });
    const [first] = [...rows.values()];
    const gateway = {
      ...createFakePaymentGateway(),
      findRefund: async (lookup: { refundRowId: string }) => {
        if (lookup.refundRowId === first?.id) {
          throw new PaymentError(PaymentErrorCode.Timeout);
        }
        return null;
      },
    };
    await sweepRefundOrphans({ gateway, rpc: deps.rpc, signal });
    const flagged = calls.filter((call) => call.name === "payment_refund_lookup_failed");
    expect(flagged).toHaveLength(1);
    expect(flagged[0]?.args["p_refund"]).toBe(first?.id);
    expect([...rows.values()].map((row) => row.state)).toEqual(["requested", "canceled"]);
  });
});
