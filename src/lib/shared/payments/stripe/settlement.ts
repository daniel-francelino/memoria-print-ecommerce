import { z } from "zod";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import { livemodeOfKey } from "@/lib/shared/payments/stripe/environment";
import type { GatewaySettlement, SettlementReader } from "@/lib/shared/payments/settlement";
import {
  STRIPE_DISPUTES_PATH,
  STRIPE_EXPAND_BALANCE,
  STRIPE_EXPAND_CHARGE_BALANCE,
  STRIPE_EXPAND_FIELD,
  STRIPE_PAYMENT_INTENTS_PATH,
  STRIPE_REFUNDS_PATH,
} from "@/lib/shared/payments/stripe/endpoints";
import {
  createStripeRequest,
  unexpected,
  type StripeRequest,
  type StripeRequestConfig,
} from "@/lib/shared/payments/stripe/http";
import {
  BALANCE_TRANSACTION_ID_PATTERN,
  DISPUTE_ID_PATTERN,
  PAYMENT_ID_PATTERN,
  REFUND_ID_PATTERN,
  assertExternalId,
  moneyOrNull,
} from "@/lib/shared/payments/stripe/shared";
import { GatewayProvider, type Money } from "@/lib/shared/payments/types";

const FX_RATE_PATTERN = /^[0-9]{1,6}(\.[0-9]{1,12})?$/;
const FX_RATE_FRACTION_DIGITS = 12;
const REFUND_SUCCEEDED = "succeeded";

const balanceTransactionSchema = z.object({
  id: z.string().regex(BALANCE_TRANSACTION_ID_PATTERN),
  amount: z.number().int(),
  currency: z.string().min(1),
  fee: z.number().int(),
  net: z.number().int(),
  exchange_rate: z.union([z.number(), z.string()]).nullish(),
  created: z.number().int().positive(),
});

const expandableBalanceSchema = z.union([z.string(), balanceTransactionSchema]).nullish();

const chargeSchema = z.object({
  amount: z.number().int().positive(),
  currency: z.string().min(1),
  balance_transaction: expandableBalanceSchema,
});

const paymentIntentSchema = z.object({
  id: z.string().regex(PAYMENT_ID_PATTERN),
  livemode: z.boolean(),
  latest_charge: z.union([z.string(), chargeSchema]).nullish(),
});

const refundSchema = z.object({
  id: z.string().regex(REFUND_ID_PATTERN),
  livemode: z.boolean(),
  amount: z.number().int().positive(),
  currency: z.string().min(1),
  status: z.string().nullish(),
  balance_transaction: expandableBalanceSchema,
});

const disputeSchema = z.object({
  id: z.string().regex(DISPUTE_ID_PATTERN),
  livemode: z.boolean(),
  amount: z.number().int().positive(),
  currency: z.string().min(1),
  balance_transactions: z.array(balanceTransactionSchema).nullish(),
});

type BalanceTransaction = z.infer<typeof balanceTransactionSchema>;

const Direction = { In: "in", Out: "out", Any: "any" } as const;
type Direction = (typeof Direction)[keyof typeof Direction];

function numberRateText(value: number): string {
  if (!Number.isFinite(value) || value <= 0) throw unexpected(false);
  return value.toFixed(FX_RATE_FRACTION_DIGITS).replace(/0+$/, "").replace(/\.$/, "");
}

function normalizeRate(value: BalanceTransaction["exchange_rate"]): string | null {
  if (value === null || value === undefined) return null;
  const text = typeof value === "number" ? numberRateText(value) : value.trim();
  if (!FX_RATE_PATTERN.test(text)) throw unexpected(false);
  return text;
}

export function mapBalanceTransaction(
  presentment: Money,
  balance: BalanceTransaction,
  direction: Direction,
): GatewaySettlement {
  const settled = moneyOrNull(balance.amount, balance.currency);
  if (settled === null || balance.net !== balance.amount - balance.fee) throw unexpected(false);
  const signed =
    direction === Direction.Any ||
    (direction === Direction.In ? balance.amount > 0 : balance.amount < 0);
  if (!signed) throw unexpected(false);
  const converted = settled.currency !== presentment.currency;
  return {
    balanceTransactionId: balance.id,
    presentment,
    settled,
    feeCents: balance.fee,
    netCents: balance.net,
    providerRatePresToSettled: converted ? normalizeRate(balance.exchange_rate) : null,
    occurredAt: new Date(balance.created * 1000),
  };
}

function presentmentOf(amount: number, currency: string): Money {
  const money = moneyOrNull(amount, currency);
  if (money === null) throw unexpected(false);
  return money;
}

function parse<T>(schema: z.ZodType<T>, body: unknown): T {
  const parsed = schema.safeParse(body);
  if (!parsed.success) throw unexpected(false);
  return parsed.data;
}

function expandedPath(base: string, id: string, expand: string): string {
  const query = new URLSearchParams([[STRIPE_EXPAND_FIELD, expand]]);
  return `${base}/${id}?${query.toString()}`;
}

function resolvedBalance(
  value: z.infer<typeof expandableBalanceSchema>,
): BalanceTransaction | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") throw unexpected(false);
  return value;
}

export function createStripeSettlementReaderWith(
  request: StripeRequest,
  expectedLivemode: boolean,
): SettlementReader {
  const sameMode = (livemode: boolean): void => {
    if (livemode !== expectedLivemode) throw unexpected(false);
  };
  return {
    provider: GatewayProvider.Stripe,
    async readPayment(paymentId) {
      assertExternalId(paymentId, PAYMENT_ID_PATTERN);
      const path = expandedPath(
        STRIPE_PAYMENT_INTENTS_PATH,
        paymentId,
        STRIPE_EXPAND_CHARGE_BALANCE,
      );
      const intent = parse(paymentIntentSchema, await request("GET", path));
      if (intent.id !== paymentId) throw unexpected(false);
      sameMode(intent.livemode);
      const charge = intent.latest_charge;
      if (charge === null || charge === undefined) return null;
      if (typeof charge === "string") throw unexpected(false);
      const balance = resolvedBalance(charge.balance_transaction);
      if (balance === null) return null;
      return mapBalanceTransaction(
        presentmentOf(charge.amount, charge.currency),
        balance,
        Direction.In,
      );
    },
    async readRefund(refundId) {
      assertExternalId(refundId, REFUND_ID_PATTERN);
      const path = expandedPath(STRIPE_REFUNDS_PATH, refundId, STRIPE_EXPAND_BALANCE);
      const refund = parse(refundSchema, await request("GET", path));
      if (refund.id !== refundId) throw unexpected(false);
      sameMode(refund.livemode);
      if (refund.status !== REFUND_SUCCEEDED) return null;
      const balance = resolvedBalance(refund.balance_transaction);
      if (balance === null) return null;
      return mapBalanceTransaction(
        presentmentOf(refund.amount, refund.currency),
        balance,
        Direction.Out,
      );
    },
    async readDisputes(disputeId) {
      assertExternalId(disputeId, DISPUTE_ID_PATTERN);
      const dispute = parse(
        disputeSchema,
        await request("GET", `${STRIPE_DISPUTES_PATH}/${disputeId}`),
      );
      if (dispute.id !== disputeId) throw unexpected(false);
      sameMode(dispute.livemode);
      const presentment = presentmentOf(dispute.amount, dispute.currency);
      return [...(dispute.balance_transactions ?? [])]
        .sort((left, right) => left.created - right.created || left.id.localeCompare(right.id))
        .map((balance) => mapBalanceTransaction(presentment, balance, Direction.Any));
    },
  };
}

export function createStripeSettlementReader(config: StripeRequestConfig): SettlementReader {
  const livemode = livemodeOfKey(config.secretKey);
  if (livemode === null) throw new PaymentError(PaymentErrorCode.ConfigInvalid);
  return createStripeSettlementReaderWith(createStripeRequest(config), livemode);
}
