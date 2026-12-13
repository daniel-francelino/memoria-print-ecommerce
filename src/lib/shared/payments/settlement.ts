import type { GatewayProvider, Money } from "@/lib/shared/payments/types";

export const SettlementKind = { Payment: "payment", Refund: "refund", Dispute: "dispute" } as const;
export type SettlementKind = (typeof SettlementKind)[keyof typeof SettlementKind];

export type PresentmentToSettledRate = string;
export type SettledToPresentmentRateMicro = number;

export type GatewaySettlement = {
  balanceTransactionId: string;
  presentment: Money;
  settled: Money;
  feeCents: number;
  netCents: number;
  providerRatePresToSettled: PresentmentToSettledRate | null;
  occurredAt: Date;
};

export interface SettlementReader {
  readonly provider: GatewayProvider;
  readPayment(paymentId: string): Promise<GatewaySettlement | null>;
  readRefund(refundId: string): Promise<GatewaySettlement | null>;
  readDisputes(disputeId: string): Promise<GatewaySettlement[]>;
}
