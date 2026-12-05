import { z } from "zod";
import { fromStripeCurrency } from "@/lib/shared/payments/stripe/currency";
import { idOf, idOrObjectSchema, moneyOrNull } from "@/lib/shared/payments/stripe/shared";
import {
  GatewayEventKind,
  GatewayIgnoreReason,
  GatewayPaymentMethod,
  GatewayProvider,
  GatewayReferenceKind,
  SessionPaymentStatus,
  type CurrencyCode,
  type GatewayEventRefs,
  type GatewayReference,
  type Money,
  type NormalizedGatewayEvent,
} from "@/lib/shared/payments/types";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";

export const StripeEventType = {
  SessionCompleted: "checkout.session.completed",
  SessionExpired: "checkout.session.expired",
  SessionAsyncSucceeded: "checkout.session.async_payment_succeeded",
  SessionAsyncFailed: "checkout.session.async_payment_failed",
  PaymentIntentFailed: "payment_intent.payment_failed",
  ChargeRefunded: "charge.refunded",
  ChargeRefundUpdated: "charge.refund.updated",
  RefundCreated: "refund.created",
  RefundUpdated: "refund.updated",
  RefundFailed: "refund.failed",
  DisputeCreated: "charge.dispute.created",
  DisputeUpdated: "charge.dispute.updated",
  DisputeClosed: "charge.dispute.closed",
} as const;

const KNOWN_TYPES: ReadonlySet<string> = new Set(Object.values(StripeEventType));

const metadataSchema = z.record(z.string(), z.string()).nullish();

const envelopeSchema = z.object({
  id: z.string().min(1),
  type: z.string().min(1),
  api_version: z.string().nullish(),
  created: z.number().int().nonnegative().optional(),
  livemode: z.boolean().optional(),
  data: z.object({ object: z.unknown().optional() }).nullish(),
});

const sessionObjectSchema = z.object({
  id: z.string().min(1),
  payment_status: z.nativeEnum(SessionPaymentStatus),
  amount_total: z.number().int().nonnegative().nullish(),
  currency: z.string().nullish(),
  client_reference_id: z.string().nullish(),
  metadata: metadataSchema,
  payment_intent: idOrObjectSchema,
  payment_method_types: z.array(z.string()).nullish(),
});

const paymentIntentObjectSchema = z.object({
  id: z.string().min(1),
  amount: z.number().int().nonnegative(),
  currency: z.string(),
  metadata: metadataSchema,
});

const chargeObjectSchema = z.object({
  id: z.string().min(1),
  amount_refunded: z.number().int().nonnegative(),
  currency: z.string(),
  payment_intent: idOrObjectSchema,
  metadata: metadataSchema,
});

const refundObjectSchema = z.object({
  id: z.string().min(1),
  amount: z.number().int().nonnegative(),
  currency: z.string(),
  status: z.string().nullish(),
  charge: idOrObjectSchema,
  payment_intent: idOrObjectSchema,
  metadata: metadataSchema,
});

const disputeObjectSchema = z.object({
  id: z.string().min(1),
  amount: z.number().int().nonnegative(),
  currency: z.string(),
  status: z.string().nullish(),
  reason: z.string().nullish(),
  evidence_details: z.object({ due_by: z.number().int().positive().nullish() }).nullish(),
  charge: idOrObjectSchema,
  payment_intent: idOrObjectSchema,
});

const MS_PER_SECOND = 1000;
const REFUND_ROW_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const METHOD_TYPE_PATTERN = /^[a-z][a-z0-9_]{0,39}$/;

const STRIPE_METHOD_TYPES: Readonly<Record<string, GatewayPaymentMethod>> = {
  card: GatewayPaymentMethod.Card,
  mb_way: GatewayPaymentMethod.Mbway,
  customer_balance: GatewayPaymentMethod.Transfer,
  multibanco: GatewayPaymentMethod.Transfer,
};

function methodOf(
  types: readonly string[] | null | undefined,
): Pick<Mapped, "method" | "methodDetail"> {
  const only = types?.length === 1 ? types[0] : undefined;
  if (only === undefined || !METHOD_TYPE_PATTERN.test(only)) {
    return { method: GatewayPaymentMethod.Other };
  }
  return {
    method: STRIPE_METHOD_TYPES[only] ?? GatewayPaymentMethod.Other,
    methodDetail: { type: only },
  };
}

class Unmappable extends Error {}

function unmappable(): never {
  throw new Unmappable();
}

function moneyOf(amountCents: number, currency: string): Money {
  return moneyOrNull(amountCents, currency) ?? unmappable();
}

function currencyOf(currency: string): CurrencyCode {
  return fromStripeCurrency(currency) ?? unmappable();
}

export function encodeReference(reference: GatewayReference): string {
  return `${reference.kind}_${reference.id}`;
}

const REFERENCE_KINDS: ReadonlySet<string> = new Set(Object.values(GatewayReferenceKind));

function referenceOf(
  kind: string | null | undefined,
  id: string | null | undefined,
): GatewayReference | undefined {
  if (!kind || !id || !REFERENCE_KINDS.has(kind)) return undefined;
  const checkout = kind === GatewayReferenceKind.Checkout;
  return { kind: checkout ? GatewayReferenceKind.Checkout : GatewayReferenceKind.Receivable, id };
}

export function decodeReference(
  clientReferenceId: string | null | undefined,
  metadata?: Record<string, string> | null,
): GatewayReference | undefined {
  const separator = clientReferenceId?.indexOf("_") ?? -1;
  const fromClient =
    clientReferenceId && separator > 0
      ? referenceOf(clientReferenceId.slice(0, separator), clientReferenceId.slice(separator + 1))
      : undefined;
  return fromClient ?? referenceOf(metadata?.["reference_kind"], metadata?.["reference_id"]);
}

function withReference(refs: GatewayEventRefs, reference?: GatewayReference): GatewayEventRefs {
  return reference ? { ...refs, reference } : refs;
}

type Mapped = Pick<NormalizedGatewayEvent, "kind" | "refs"> &
  Partial<
    Pick<
      NormalizedGatewayEvent,
      | "money"
      | "refundedTotalCents"
      | "currency"
      | "paymentStatus"
      | "objectStatus"
      | "dispute"
      | "method"
      | "methodDetail"
    >
  >;

function parseObject<T extends z.ZodTypeAny>(schema: T, object: unknown): z.infer<T> {
  const parsed = schema.safeParse(object);
  return parsed.success ? parsed.data : unmappable();
}

function mapSession(type: string, object: unknown): Mapped {
  const session = parseObject(sessionObjectSchema, object);
  const paymentId = idOf(session.payment_intent);
  const refs = withReference(
    { sessionId: session.id, ...(paymentId ? { paymentId } : {}) },
    decodeReference(session.client_reference_id, session.metadata),
  );
  const hasMoney =
    session.amount_total !== null && session.amount_total !== undefined && !!session.currency;
  const money = hasMoney ? moneyOf(session.amount_total ?? 0, session.currency ?? "") : undefined;
  const base = { refs, paymentStatus: session.payment_status, ...(money ? { money } : {}) };
  if (type === StripeEventType.SessionExpired) {
    return { ...base, kind: GatewayEventKind.SessionExpired };
  }
  if (type === StripeEventType.SessionAsyncFailed) {
    return { ...base, kind: GatewayEventKind.PaymentFailed };
  }
  const settled =
    type === StripeEventType.SessionAsyncSucceeded ||
    session.payment_status !== SessionPaymentStatus.Unpaid;
  const kind = settled ? GatewayEventKind.PaymentSucceeded : GatewayEventKind.PaymentProcessing;
  return kind === GatewayEventKind.PaymentSucceeded
    ? { ...base, kind, ...methodOf(session.payment_method_types) }
    : { ...base, kind };
}

function mapPaymentIntent(object: unknown): Mapped {
  const intent = parseObject(paymentIntentObjectSchema, object);
  return {
    kind: GatewayEventKind.PaymentAttemptFailed,
    refs: withReference({ paymentId: intent.id }, decodeReference(null, intent.metadata)),
    money: moneyOf(intent.amount, intent.currency),
  };
}

function mapCharge(object: unknown): Mapped {
  const charge = parseObject(chargeObjectSchema, object);
  const paymentId = idOf(charge.payment_intent);
  return {
    kind: GatewayEventKind.ChargeRefunded,
    refs: withReference(
      { chargeId: charge.id, ...(paymentId ? { paymentId } : {}) },
      decodeReference(null, charge.metadata),
    ),
    refundedTotalCents: charge.amount_refunded,
    currency: currencyOf(charge.currency),
  };
}

function mapRefund(object: unknown): Mapped {
  const refund = parseObject(refundObjectSchema, object);
  const paymentId = idOf(refund.payment_intent);
  const chargeId = idOf(refund.charge);
  const rowId = refund.metadata?.["refund_row_id"];
  return {
    kind: GatewayEventKind.RefundUpdated,
    refs: withReference(
      {
        refundId: refund.id,
        ...(rowId && REFUND_ROW_ID_PATTERN.test(rowId) ? { refundRowId: rowId } : {}),
        ...(paymentId ? { paymentId } : {}),
        ...(chargeId ? { chargeId } : {}),
      },
      decodeReference(null, refund.metadata),
    ),
    money: moneyOf(refund.amount, refund.currency),
    ...(refund.status ? { objectStatus: refund.status } : {}),
  };
}

function mapDispute(kind: GatewayEventKind, object: unknown): Mapped {
  const dispute = parseObject(disputeObjectSchema, object);
  const paymentId = idOf(dispute.payment_intent);
  const chargeId = idOf(dispute.charge);
  const dueBy = dispute.evidence_details?.due_by;
  const facts = {
    ...(dispute.reason ? { reason: dispute.reason } : {}),
    ...(dueBy ? { evidenceDueAt: new Date(dueBy * MS_PER_SECOND).toISOString() } : {}),
  };
  return {
    kind,
    refs: {
      disputeId: dispute.id,
      ...(paymentId ? { paymentId } : {}),
      ...(chargeId ? { chargeId } : {}),
    },
    money: moneyOf(dispute.amount, dispute.currency),
    ...(dispute.status ? { objectStatus: dispute.status } : {}),
    ...(Object.keys(facts).length > 0 ? { dispute: facts } : {}),
  };
}

function mapObject(type: string, object: unknown): Mapped {
  switch (type) {
    case StripeEventType.SessionCompleted:
    case StripeEventType.SessionExpired:
    case StripeEventType.SessionAsyncSucceeded:
    case StripeEventType.SessionAsyncFailed:
      return mapSession(type, object);
    case StripeEventType.PaymentIntentFailed:
      return mapPaymentIntent(object);
    case StripeEventType.ChargeRefunded:
      return mapCharge(object);
    case StripeEventType.ChargeRefundUpdated:
    case StripeEventType.RefundCreated:
    case StripeEventType.RefundUpdated:
    case StripeEventType.RefundFailed:
      return mapRefund(object);
    case StripeEventType.DisputeCreated:
      return mapDispute(GatewayEventKind.DisputeOpened, object);
    case StripeEventType.DisputeUpdated:
      return mapDispute(GatewayEventKind.DisputeUpdated, object);
    case StripeEventType.DisputeClosed:
      return mapDispute(GatewayEventKind.DisputeClosed, object);
    default:
      return unmappable();
  }
}

export type MapEventOptions = {
  expectedLivemode?: boolean;
};

export function mapStripeEvent(
  rawBody: string,
  options: MapEventOptions = {},
): NormalizedGatewayEvent {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    throw new PaymentError(PaymentErrorCode.PayloadInvalid);
  }
  const envelope = envelopeSchema.safeParse(json);
  if (!envelope.success) throw new PaymentError(PaymentErrorCode.PayloadInvalid);
  const { id, type, api_version: apiVersion, created, livemode, data } = envelope.data;
  const base = {
    provider: GatewayProvider.Stripe,
    eventId: id,
    type,
    apiVersion: apiVersion ?? null,
    livemode: livemode ?? false,
    occurredAt: new Date((created ?? 0) * 1000),
    raw: json,
  };
  const ignored = (reason: GatewayIgnoreReason): NormalizedGatewayEvent => ({
    ...base,
    kind: GatewayEventKind.Ignored,
    reason,
    refs: {},
  });
  if (livemode === undefined || created === undefined) {
    return ignored(GatewayIgnoreReason.Unmappable);
  }
  if (options.expectedLivemode !== undefined && options.expectedLivemode !== livemode) {
    return ignored(GatewayIgnoreReason.LivemodeMismatch);
  }
  if (!KNOWN_TYPES.has(type)) return ignored(GatewayIgnoreReason.UnknownType);
  try {
    return { ...base, ...mapObject(type, data?.object) };
  } catch (error) {
    if (error instanceof Unmappable) return ignored(GatewayIgnoreReason.Unmappable);
    throw error;
  }
}
