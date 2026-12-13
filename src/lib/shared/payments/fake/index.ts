import type { ValueOf } from "@/lib/shared/enums";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import { mapStripeEvent } from "@/lib/shared/payments/stripe/events";
import {
  assertIdempotencyKey,
  buildRefundForm,
  buildSessionForm,
} from "@/lib/shared/payments/stripe/requests";
import {
  SESSION_ID_PATTERN,
  assertExternalId,
  PAYMENT_ID_PATTERN,
} from "@/lib/shared/payments/stripe/shared";
import {
  assertTolerance,
  bytesToHex,
  computeStripeSignature,
  verifyStripeSignature,
} from "@/lib/shared/payments/stripe/signature";
import {
  GatewayProvider,
  RefundStatus,
  SessionPaymentStatus,
  SessionStatus,
  WEBHOOK_DEFAULT_TOLERANCE_SECONDS,
  type CreateSessionInput,
  type FindRefundInput,
  type GatewayRefund,
  type GatewaySession,
  type GatewaySessionState,
  type NormalizedGatewayEvent,
  type RefundInput,
} from "@/lib/shared/payments/types";

export const FakeFailure = {
  ClientError: "client_error",
  ServerError: "server_error",
  Malformed: "malformed",
  Timeout: "timeout",
} as const;
export type FakeFailure = ValueOf<typeof FakeFailure>;

export type FakePaymentOptions = {
  failure?: FakeFailure;
  now?: () => Date;
  toleranceSeconds?: number;
  keepOtherLivemode?: boolean;
  refundStatus?: RefundStatus;
};

export const FAKE_WEBHOOK_SECRET = "whsec_fake_0123456789abcdef";
export const FAKE_SESSION_URL = "https://fake.payments.test/pay/";

type StoredSession = {
  session: GatewaySession;
  input: CreateSessionInput;
  paid: boolean;
  expired: boolean;
  refundedCents: number;
  totalCents: number;
};

export async function signFakeWebhook(
  rawBody: string,
  secret: string,
  timestampSeconds: number,
): Promise<string> {
  const signature = await computeStripeSignature(secret, timestampSeconds, rawBody);
  return `t=${timestampSeconds},v1=${bytesToHex(signature)}`;
}

function same(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function rejected(status: number): PaymentError {
  return new PaymentError(PaymentErrorCode.Api4xx, { status });
}

export type FakePaymentGateway = PaymentGateway & {
  markPaid(externalId: string): void;
  readonly sessionCount: number;
  readonly captured: readonly CreateSessionInput[];
};

export function createFakePaymentGateway(options: FakePaymentOptions = {}): FakePaymentGateway {
  const now = options.now ?? (() => new Date(0));
  const tolerance = assertTolerance(options.toleranceSeconds ?? WEBHOOK_DEFAULT_TOLERANCE_SECONDS);
  const sessions = new Map<string, StoredSession>();
  const sessionKeys = new Map<string, string>();
  const refunds = new Map<string, { input: RefundInput; refund: GatewayRefund }>();

  function failIfConfigured(write: boolean) {
    if (options.failure === FakeFailure.ClientError) throw rejected(400);
    if (options.failure === FakeFailure.ServerError) {
      throw new PaymentError(PaymentErrorCode.Api5xx, { status: 503, outcomeUnknown: write });
    }
    if (options.failure === FakeFailure.Timeout) {
      throw new PaymentError(PaymentErrorCode.Timeout, { outcomeUnknown: write });
    }
    if (options.failure === FakeFailure.Malformed) {
      throw new PaymentError(PaymentErrorCode.UnexpectedResponse, { status: 200 });
    }
  }

  function stored(externalId: string): StoredSession {
    assertExternalId(externalId, SESSION_ID_PATTERN);
    const found = sessions.get(externalId);
    if (!found) throw rejected(404);
    return found;
  }

  function statusOf(entry: StoredSession) {
    if (entry.paid) return SessionStatus.Complete;
    const lapsed = entry.session.expiresAt !== null && entry.session.expiresAt <= now();
    return entry.expired || lapsed ? SessionStatus.Expired : SessionStatus.Open;
  }

  function paymentIdOf(externalId: string): string {
    return `pi_fake_${externalId}`;
  }

  return {
    provider: GatewayProvider.Stripe,
    get sessionCount() {
      return sessions.size;
    },
    get captured() {
      return [...sessions.values()].map((entry) => entry.input);
    },
    markPaid(externalId: string) {
      const entry = stored(externalId);
      if (statusOf(entry) === SessionStatus.Expired) throw rejected(400);
      entry.paid = true;
    },
    async createCheckoutSession(input: CreateSessionInput): Promise<GatewaySession> {
      failIfConfigured(true);
      buildSessionForm(input, { now: now() });
      const existingId = sessionKeys.get(input.idempotencyKey);
      const existing = existingId ? sessions.get(existingId) : undefined;
      if (existing && !same(existing.input, input)) {
        throw new PaymentError(PaymentErrorCode.IdempotencyConflict, { status: 400 });
      }
      if (existing) return existing.session;
      const externalId = `cs_test_fake${sessions.size + 1}`;
      const session: GatewaySession = {
        externalId,
        url: `${FAKE_SESSION_URL}${externalId}`,
        expiresAt: input.expiresAt,
        status: SessionStatus.Open,
      };
      const lines = input.lines.reduce((sum, l) => sum + l.unitAmountCents * l.quantity, 0);
      const totalCents = lines + (input.shipping?.amountCents ?? 0);
      sessions.set(externalId, {
        session,
        input,
        paid: false,
        expired: false,
        refundedCents: 0,
        totalCents,
      });
      sessionKeys.set(input.idempotencyKey, externalId);
      return session;
    },
    async retrieveSession(externalId: string): Promise<GatewaySessionState> {
      failIfConfigured(false);
      const entry = stored(externalId);
      return {
        externalId,
        status: statusOf(entry),
        paymentStatus: entry.paid ? SessionPaymentStatus.Paid : SessionPaymentStatus.Unpaid,
        money: { amountCents: entry.totalCents, currency: entry.input.currency },
        reference: entry.input.reference,
        paymentId: entry.paid ? paymentIdOf(externalId) : null,
        paymentMethodTypes:
          entry.input.allowedMethods.length > 0 ? entry.input.allowedMethods : null,
        livemode: false,
      };
    },
    async expireSession(externalId: string, idempotencyKey: string): Promise<void> {
      failIfConfigured(true);
      assertIdempotencyKey(idempotencyKey);
      const entry = stored(externalId);
      if (statusOf(entry) !== SessionStatus.Open) throw rejected(400);
      entry.expired = true;
    },
    async refund(input: RefundInput): Promise<GatewayRefund> {
      failIfConfigured(true);
      buildRefundForm(input);
      const previous = refunds.get(input.idempotencyKey);
      if (previous && !same(previous.input, input)) {
        throw new PaymentError(PaymentErrorCode.IdempotencyConflict, { status: 400 });
      }
      if (previous) return previous.refund;
      assertExternalId(input.paymentId, PAYMENT_ID_PATTERN);
      const owner = [...sessions.entries()].find(
        ([id, entry]) => entry.paid && paymentIdOf(id) === input.paymentId,
      );
      if (!owner) throw rejected(404);
      const [, entry] = owner;
      const refundable = entry.totalCents - entry.refundedCents;
      const valid =
        entry.input.currency === input.money.currency && input.money.amountCents <= refundable;
      if (!valid) throw rejected(400);
      const status = options.refundStatus ?? RefundStatus.Succeeded;
      const settled = status !== RefundStatus.Failed && status !== RefundStatus.Canceled;
      if (settled) entry.refundedCents += input.money.amountCents;
      const refund: GatewayRefund = {
        externalId: `re_fake${refunds.size + 1}`,
        status,
        money: input.money,
        paymentId: input.paymentId,
      };
      refunds.set(input.idempotencyKey, { input, refund });
      return refund;
    },
    async findRefund(input: FindRefundInput): Promise<GatewayRefund | null> {
      failIfConfigured(false);
      const found = [...refunds.values()].find(
        (item) =>
          item.input.refundRowId === input.refundRowId && item.input.paymentId === input.paymentId,
      );
      return found ? found.refund : null;
    },
    async retrieveReceiptUrl(paymentId: string): Promise<string | null> {
      failIfConfigured(false);
      return `https://pay.stripe.com/receipts/fake/${paymentId}`;
    },
    async verifyWebhook(
      rawBody: string,
      signatureHeader: string | null | undefined,
      secrets: readonly string[],
      at: Date,
    ): Promise<NormalizedGatewayEvent> {
      await verifyStripeSignature({
        rawBody,
        header: signatureHeader,
        secrets,
        now: at,
        toleranceSeconds: tolerance,
      });
      return mapStripeEvent(rawBody, options.keepOtherLivemode ? {} : { expectedLivemode: false });
    },
  };
}
