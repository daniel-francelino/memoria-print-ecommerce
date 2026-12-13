import type {
  CreateSessionInput,
  FindRefundInput,
  GatewayProvider,
  GatewayRefund,
  GatewaySession,
  GatewaySessionState,
  NormalizedGatewayEvent,
  RefundInput,
} from "@/lib/shared/payments/types";

export interface PaymentGateway {
  readonly provider: GatewayProvider;
  createCheckoutSession(input: CreateSessionInput): Promise<GatewaySession>;
  retrieveSession(externalId: string): Promise<GatewaySessionState>;
  expireSession(externalId: string, idempotencyKey: string): Promise<void>;
  refund(input: RefundInput): Promise<GatewayRefund>;
  findRefund(input: FindRefundInput): Promise<GatewayRefund | null>;
  retrieveReceiptUrl(paymentId: string): Promise<string | null>;
  verifyWebhook(
    rawBody: string,
    signatureHeader: string | null | undefined,
    secrets: readonly string[],
    now: Date,
  ): Promise<NormalizedGatewayEvent>;
}
