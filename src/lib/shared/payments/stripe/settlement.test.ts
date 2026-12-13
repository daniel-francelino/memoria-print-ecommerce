import { describe, expect, it } from "vitest";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import type { StripeFetch } from "@/lib/shared/payments/stripe/http";
import { createStripeSettlementReader } from "@/lib/shared/payments/stripe/settlement";

const KEY = "rk_test_SUPERSECRETKEYVALUE123";
const CREATED = 1_780_000_000;

const balance = (overrides: Record<string, unknown> = {}) => ({
  id: "txn_1",
  amount: 1830,
  currency: "eur",
  fee: 90,
  net: 1740,
  exchange_rate: 0.915,
  created: CREATED,
  ...overrides,
});

function readerFor(body: unknown, status = 200) {
  const urls: string[] = [];
  const fetchFn: StripeFetch = async (url) => {
    urls.push(url);
    return new Response(JSON.stringify(body), { status });
  };
  return { reader: createStripeSettlementReader({ secretKey: KEY, fetch: fetchFn }), urls };
}

const intent = (charge: unknown) => ({ id: "pi_1", livemode: false, latest_charge: charge });
const charge = (bt: unknown) => ({
  amount: 2000,
  currency: "usd",
  balance_transaction: bt,
});

describe("stripe settlement reader", () => {
  it("maps a converted payment with fee, net and applied rate", async () => {
    const { reader, urls } = readerFor(intent(charge(balance())));
    const result = await reader.readPayment("pi_1");
    expect(urls[0]).toContain(
      "/v1/payment_intents/pi_1?expand%5B%5D=latest_charge.balance_transaction",
    );
    expect(result).toEqual({
      balanceTransactionId: "txn_1",
      presentment: { amountCents: 2000, currency: "USD" },
      settled: { amountCents: 1830, currency: "EUR" },
      feeCents: 90,
      netCents: 1740,
      providerRatePresToSettled: "0.915",
      occurredAt: new Date(CREATED * 1000),
    });
  });

  it("keeps no rate when currencies match", async () => {
    const { reader } = readerFor(
      intent({ amount: 1830, currency: "eur", balance_transaction: balance() }),
    );
    expect((await reader.readPayment("pi_1"))?.providerRatePresToSettled).toBeNull();
  });

  it("returns null while the charge or balance transaction is not there yet", async () => {
    expect(await readerFor(intent(null)).reader.readPayment("pi_1")).toBeNull();
    expect(await readerFor(intent(charge(null))).reader.readPayment("pi_1")).toBeNull();
  });

  it("fails closed on unexpanded, inconsistent or unknown data", async () => {
    const cases = [
      intent(charge("txn_1")),
      intent("ch_1"),
      intent(charge(balance({ net: 1700 }))),
      intent(charge(balance({ amount: -1830, net: -1920 }))),
      intent(charge(balance({ currency: "jpy" }))),
      intent(charge(balance({ exchange_rate: "1,5" }))),
      intent(charge(balance({ exchange_rate: -1 }))),
      intent(charge(balance({ id: "bad" }))),
      { id: "pi_other", livemode: false, latest_charge: charge(balance()) },
      { id: "pi_1", livemode: true, latest_charge: charge(balance()) },
      { id: "pi_1", livemode: false, latest_charge: { amount: 0, currency: "usd" } },
    ];
    for (const body of cases) {
      await expect(readerFor(body).reader.readPayment("pi_1")).rejects.toMatchObject({
        code: PaymentErrorCode.UnexpectedResponse,
      });
    }
  });

  it("rejects malformed ids without calling the network", async () => {
    const { reader, urls } = readerFor({});
    await expect(reader.readPayment("x")).rejects.toBeInstanceOf(PaymentError);
    await expect(reader.readRefund("pi_1")).rejects.toBeInstanceOf(PaymentError);
    await expect(reader.readDisputes("re_1")).rejects.toBeInstanceOf(PaymentError);
    expect(urls).toEqual([]);
  });

  it("maps a succeeded refund as money leaving and waits for other states", async () => {
    const refund = (extra: Record<string, unknown>) => ({
      id: "re_1",
      livemode: false,
      amount: 500,
      currency: "usd",
      status: "succeeded",
      balance_transaction: balance({ id: "txn_r", amount: -458, net: -458, fee: 0 }),
      ...extra,
    });
    const done = await readerFor(refund({})).reader.readRefund("re_1");
    expect(done).toMatchObject({
      balanceTransactionId: "txn_r",
      presentment: { amountCents: 500, currency: "USD" },
      settled: { amountCents: -458, currency: "EUR" },
      netCents: -458,
    });
    expect(await readerFor(refund({ status: "pending" })).reader.readRefund("re_1")).toBeNull();
    expect(
      await readerFor(refund({ balance_transaction: null })).reader.readRefund("re_1"),
    ).toBeNull();
    await expect(
      readerFor(refund({ balance_transaction: balance() })).reader.readRefund("re_1"),
    ).rejects.toBeInstanceOf(PaymentError);
  });

  it("rejects a key that is not a Stripe secret key", () => {
    expect(() => createStripeSettlementReader({ secretKey: "nope" })).toThrow(PaymentError);
  });

  it("maps every dispute balance transaction in order", async () => {
    const dispute = (list: unknown[]) => ({
      id: "dp_1",
      livemode: false,
      amount: 2000,
      currency: "usd",
      balance_transactions: list,
    });
    const first = balance({ id: "txn_d1", amount: -1830, net: -1830 - 1500 + 1500, fee: 0 });
    const later = balance({
      id: "txn_d2",
      created: CREATED + 100,
      amount: 1830,
      net: 1830,
      fee: 0,
    });
    const result = await readerFor(dispute([later, first])).reader.readDisputes("dp_1");
    expect(result.map((item) => item.balanceTransactionId)).toEqual(["txn_d1", "txn_d2"]);
    expect(result[1]?.settled.amountCents).toBe(1830);
    expect(await readerFor(dispute([])).reader.readDisputes("dp_1")).toEqual([]);
    const live = { ...dispute([first]), livemode: true };
    await expect(readerFor(live).reader.readDisputes("dp_1")).rejects.toBeInstanceOf(PaymentError);
  });

  it("propagates API errors", async () => {
    const { reader } = readerFor({ error: { type: "api_error" } }, 500);
    await expect(reader.readPayment("pi_1")).rejects.toMatchObject({
      code: PaymentErrorCode.Api5xx,
      retryable: true,
    });
  });
});
