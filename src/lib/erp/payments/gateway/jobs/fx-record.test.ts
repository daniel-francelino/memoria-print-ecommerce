import { describe, expect, it, vi } from "vitest";
import { createFxRecordHandler } from "@/lib/erp/payments/gateway/jobs/fx-record";
import type { JobContext, JobRpc } from "@/lib/shared/jobs/runner";
import type { GatewaySettlement, SettlementReader } from "@/lib/shared/payments/settlement";
import { ServiceRpc } from "@/lib/shared/supabase/service.server";

const ENV: Record<string, string> = {
  STRIPE_SECRET_KEY: "rk_test_SUPERSECRETKEYVALUE123",
};
const readEnv = (name: string) => ENV[name];

const PAYMENT = "11111111-1111-4111-8111-111111111111";
const REFUND = "22222222-2222-4222-8222-222222222222";
const DISPUTE = "33333333-3333-4333-8333-333333333333";

const job = (signal = new AbortController().signal): JobContext => ({
  id: "j1",
  kind: "payment.fx_record",
  attempts: 1,
  signal,
});

const settlement = (overrides: Partial<GatewaySettlement> = {}): GatewaySettlement => ({
  balanceTransactionId: "txn_1",
  presentment: { amountCents: 2000, currency: "USD" },
  settled: { amountCents: 1830, currency: "EUR" },
  feeCents: 90,
  netCents: 1740,
  providerRatePresToSettled: "0.915",
  occurredAt: new Date("2026-12-02T12:00:00Z"),
  ...overrides,
});

const candidate = (overrides: Record<string, unknown> = {}) => ({
  kind: "payment",
  provider: "stripe",
  payment_id: PAYMENT,
  refund_id: null,
  dispute_id: null,
  external_id: "pi_1",
  currency: "USD",
  amount_cents: 2000,
  ...overrides,
});

const fakeReader = (overrides: Partial<SettlementReader> = {}): SettlementReader => ({
  provider: "stripe",
  readPayment: vi.fn(async () => settlement()),
  readRefund: vi.fn(async () => settlement({ settled: { amountCents: -458, currency: "EUR" } })),
  readDisputes: vi.fn(async () => [settlement()]),
  ...overrides,
});

const makeRpc = (list: unknown[], failRecord = false) => {
  const calls: { name: string; args: Record<string, unknown> }[] = [];
  const rpc: JobRpc = async (name, args) => {
    calls.push({ name, args });
    if (name === ServiceRpc.PaymentFxPending) return list;
    if (failRecord) throw new Error("db");
    return 1;
  };
  return { rpc, calls };
};

describe("payment fx record handler", () => {
  it("records the settlement of each pending payment, refund and dispute", async () => {
    const reader = fakeReader();
    const { rpc, calls } = makeRpc([
      candidate(),
      candidate({ kind: "refund", refund_id: REFUND, external_id: "re_1", amount_cents: 2000 }),
      candidate({ kind: "dispute", dispute_id: DISPUTE, external_id: "dp_1" }),
    ]);
    await createFxRecordHandler(readEnv, () => reader)(job(), rpc);
    expect(reader.readPayment).toHaveBeenCalledWith("pi_1");
    expect(reader.readRefund).toHaveBeenCalledWith("re_1");
    expect(reader.readDisputes).toHaveBeenCalledWith("dp_1");
    const recorded = calls.filter((item) => item.name === ServiceRpc.PaymentFxRecordService);
    expect(recorded).toHaveLength(3);
    expect(recorded[0]?.args).toEqual({
      p_payment: PAYMENT,
      p_kind: "payment",
      p_refund: null,
      p_dispute: null,
      p_provider: "stripe",
      p_balance_transaction: "txn_1",
      p_presentment_currency: "USD",
      p_presentment_amount_cents: 2000,
      p_settled_currency: "EUR",
      p_settled_gross_cents: 1830,
      p_stripe_fee_cents: 90,
      p_settled_net_cents: 1740,
      p_provider_rate_pres_to_settled: "0.915",
      p_occurred_at: "2026-12-02T12:00:00.000Z",
    });
  });

  it("records every balance transaction of a dispute", async () => {
    const reader = fakeReader({
      readDisputes: vi.fn(async () => [
        settlement({ balanceTransactionId: "txn_d1" }),
        settlement({
          balanceTransactionId: "txn_d2",
          settled: { amountCents: 1830, currency: "EUR" },
        }),
      ]),
    });
    const { rpc, calls } = makeRpc([
      candidate({ kind: "dispute", dispute_id: DISPUTE, external_id: "dp_1" }),
    ]);
    await createFxRecordHandler(readEnv, () => reader)(job(), rpc);
    const recorded = calls.filter((item) => item.name === ServiceRpc.PaymentFxRecordService);
    expect(recorded.map((item) => item.args["p_balance_transaction"])).toEqual([
      "txn_d1",
      "txn_d2",
    ]);
  });

  it("rejects a Stripe key that conflicts with APP_ENV", async () => {
    const { rpc, calls } = makeRpc([candidate()]);
    const conflict = (name: string) => (name === "APP_ENV" ? "live" : ENV[name]);
    await expect(createFxRecordHandler(conflict, () => fakeReader())(job(), rpc)).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it("leaves the item pending without failing when the balance transaction is not ready", async () => {
    const reader = fakeReader({ readPayment: vi.fn(async () => null) });
    const { rpc, calls } = makeRpc([candidate()]);
    await createFxRecordHandler(readEnv, () => reader)(job(), rpc);
    expect(calls.map((item) => item.name)).toEqual([ServiceRpc.PaymentFxPending]);
  });

  it("does not record when the provider amount or currency differs from our record", async () => {
    const reader = fakeReader({
      readPayment: vi.fn(async () =>
        settlement({ presentment: { amountCents: 1999, currency: "USD" } }),
      ),
    });
    const { rpc, calls } = makeRpc([candidate()]);
    await expect(createFxRecordHandler(readEnv, () => reader)(job(), rpc)).rejects.toThrow(
      "fx_record_failed",
    );
    expect(calls.some((item) => item.name === ServiceRpc.PaymentFxRecordService)).toBe(false);
  });

  it("keeps going after one failure and then fails the job for a retry", async () => {
    const readPayment = vi
      .fn()
      .mockRejectedValueOnce(new Error("network"))
      .mockResolvedValueOnce(settlement());
    const { rpc, calls } = makeRpc([candidate(), candidate({ external_id: "pi_2" })]);
    await expect(
      createFxRecordHandler(readEnv, () => fakeReader({ readPayment }))(job(), rpc),
    ).rejects.toThrow("fx_record_failed");
    expect(calls.filter((item) => item.name === ServiceRpc.PaymentFxRecordService)).toHaveLength(1);
  });

  it("fails the job when the database rejects a record", async () => {
    const { rpc } = makeRpc([candidate()], true);
    await expect(createFxRecordHandler(readEnv, () => fakeReader())(job(), rpc)).rejects.toThrow(
      "fx_record_failed",
    );
  });

  it("skips other providers and rejects malformed pending rows", async () => {
    const reader = fakeReader();
    const { rpc, calls } = makeRpc([candidate({ provider: "other" })]);
    await createFxRecordHandler(readEnv, () => reader)(job(), rpc);
    expect(reader.readPayment).not.toHaveBeenCalled();
    expect(calls).toHaveLength(1);
    const bad = makeRpc([candidate({ amount_cents: 0 })]);
    await expect(createFxRecordHandler(readEnv, () => reader)(job(), bad.rpc)).rejects.toThrow();
  });

  it("fails closed without a Stripe key and does nothing after an abort", async () => {
    const { rpc, calls } = makeRpc([candidate()]);
    await expect(
      createFxRecordHandler(
        () => undefined,
        () => fakeReader(),
      )(job(), rpc),
    ).rejects.toThrow();
    const controller = new AbortController();
    controller.abort();
    await expect(
      createFxRecordHandler(readEnv, () => fakeReader())(job(controller.signal), rpc),
    ).rejects.toThrow();
    expect(calls).toEqual([]);
  });
});
