import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import { toStripeCurrency } from "@/lib/shared/payments/stripe/currency";
import {
  STRIPE_ALLOWED_PAYMENT_METHODS_FIELD,
  STRIPE_CHECKOUT_LOCALES,
  STRIPE_MAX_EMAIL_LENGTH,
  STRIPE_MAX_IDEMPOTENCY_KEY_LENGTH,
  STRIPE_MAX_LINES,
  STRIPE_MAX_PRODUCT_NAME_LENGTH,
  STRIPE_MAX_REFERENCE_ID_LENGTH,
  STRIPE_MAX_SESSION_LIFETIME_MS,
  STRIPE_MIN_SESSION_LIFETIME_MS,
} from "@/lib/shared/payments/stripe/endpoints";
import { encodeReference } from "@/lib/shared/payments/stripe/events";
import { PAYMENT_ID_PATTERN, assertExternalId } from "@/lib/shared/payments/stripe/shared";
import {
  GatewayReferenceKind,
  type CheckoutLine,
  type CreateSessionInput,
  type GatewayReference,
  type RefundInput,
} from "@/lib/shared/payments/types";

const METHOD_PATTERN = /^[a-z0-9_]{1,40}$/;
const PRINTABLE_PATTERN = /^[\x21-\x7e]+$/;
const REFERENCE_ID_PATTERN = /^[A-Za-z0-9_-]+$/;
const ROW_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+$/;
const LOCAL_HOSTS: ReadonlySet<string> = new Set(["localhost", "127.0.0.1"]);
const REFERENCE_KINDS: ReadonlySet<string> = new Set(Object.values(GatewayReferenceKind));

export type SessionFormOptions = {
  now: Date;
  allowLocalhostUrls?: boolean;
};

function invalid(): never {
  throw new PaymentError(PaymentErrorCode.InvalidRequest);
}

function assertPositiveInteger(value: number): void {
  if (!Number.isSafeInteger(value) || value <= 0) invalid();
}

export function assertIdempotencyKey(key: string): void {
  const valid = key.length <= STRIPE_MAX_IDEMPOTENCY_KEY_LENGTH && PRINTABLE_PATTERN.test(key);
  if (!valid) invalid();
}

export function assertReference(reference: GatewayReference): void {
  const valid =
    REFERENCE_KINDS.has(reference.kind) &&
    reference.id.length <= STRIPE_MAX_REFERENCE_ID_LENGTH &&
    REFERENCE_ID_PATTERN.test(reference.id);
  if (!valid) invalid();
}

function assertUrl(value: string, allowLocalhost: boolean): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return invalid();
  }
  const secure = url.protocol === "https:";
  const local = allowLocalhost && url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
  if (!secure && !local) invalid();
  if (url.username !== "" || url.password !== "") invalid();
}

export function assertExpiresAt(expiresAt: Date, now: Date): void {
  const lifetime = expiresAt.getTime() - now.getTime();
  const valid =
    Number.isFinite(lifetime) &&
    lifetime >= STRIPE_MIN_SESSION_LIFETIME_MS &&
    lifetime <= STRIPE_MAX_SESSION_LIFETIME_MS;
  if (!valid) invalid();
}

function addLine(form: URLSearchParams, index: number, line: CheckoutLine, currency: string) {
  const name = line.name.trim();
  if (name === "" || name.length > STRIPE_MAX_PRODUCT_NAME_LENGTH) invalid();
  assertPositiveInteger(line.unitAmountCents);
  assertPositiveInteger(line.quantity);
  const prefix = `line_items[${index}]`;
  form.append(`${prefix}[price_data][currency]`, currency);
  form.append(`${prefix}[price_data][product_data][name]`, name);
  form.append(`${prefix}[price_data][unit_amount]`, String(line.unitAmountCents));
  form.append(`${prefix}[quantity]`, String(line.quantity));
}

function appendCheckoutId(form: URLSearchParams, checkoutId: string | undefined) {
  if (checkoutId === undefined) return;
  if (!ROW_ID_PATTERN.test(checkoutId)) invalid();
  form.append("metadata[checkout_id]", checkoutId);
  form.append("payment_intent_data[metadata][checkout_id]", checkoutId);
}

export function buildSessionForm(
  input: CreateSessionInput,
  options: SessionFormOptions,
): URLSearchParams {
  assertIdempotencyKey(input.idempotencyKey);
  const currency = toStripeCurrency(input.currency);
  if (input.lines.length === 0 || input.lines.length > STRIPE_MAX_LINES) invalid();
  assertReference(input.reference);
  const allowLocalhost = options.allowLocalhostUrls ?? false;
  assertUrl(input.successUrl, allowLocalhost);
  assertUrl(input.cancelUrl, allowLocalhost);
  assertExpiresAt(input.expiresAt, options.now);
  if (input.shipping !== null && input.shipping.amountCents < 0) invalid();
  const email = input.customerEmail;
  const emailValid =
    email === null || (email.length <= STRIPE_MAX_EMAIL_LENGTH && EMAIL_PATTERN.test(email));
  if (!emailValid) invalid();
  const form = new URLSearchParams();
  form.append("mode", "payment");
  form.append("client_reference_id", encodeReference(input.reference));
  form.append("success_url", input.successUrl);
  form.append("cancel_url", input.cancelUrl);
  form.append("expires_at", String(Math.floor(input.expiresAt.getTime() / 1000)));
  form.append("metadata[reference_kind]", input.reference.kind);
  form.append("metadata[reference_id]", input.reference.id);
  form.append("payment_intent_data[metadata][reference_kind]", input.reference.kind);
  form.append("payment_intent_data[metadata][reference_id]", input.reference.id);
  appendCheckoutId(form, input.checkoutId);
  input.lines.forEach((line, index) => addLine(form, index, line, currency));
  if (input.shipping !== null && input.shipping.amountCents > 0) {
    const shippingLine = { ...input.shipping, unitAmountCents: input.shipping.amountCents };
    addLine(form, input.lines.length, { ...shippingLine, quantity: 1 }, currency);
  }
  if (email) form.append("customer_email", email);
  if (input.locale && STRIPE_CHECKOUT_LOCALES.has(input.locale)) {
    form.append("locale", input.locale);
  }
  input.allowedMethods.forEach((method, index) => {
    if (!METHOD_PATTERN.test(method)) invalid();
    form.append(`${STRIPE_ALLOWED_PAYMENT_METHODS_FIELD}[${index}]`, method);
  });
  return form;
}

export function assertRefundRowId(refundRowId: string): void {
  if (!ROW_ID_PATTERN.test(refundRowId)) invalid();
}

export function buildRefundForm(input: RefundInput): URLSearchParams {
  assertIdempotencyKey(input.idempotencyKey);
  assertRefundRowId(input.refundRowId);
  toStripeCurrency(input.money.currency);
  assertPositiveInteger(input.money.amountCents);
  assertExternalId(input.paymentId, PAYMENT_ID_PATTERN);
  if (input.reference) assertReference(input.reference);
  const form = new URLSearchParams();
  form.append("payment_intent", input.paymentId);
  form.append("amount", String(input.money.amountCents));
  form.append("metadata[refund_row_id]", input.refundRowId);
  if (input.reference) {
    form.append("metadata[reference_kind]", input.reference.kind);
    form.append("metadata[reference_id]", input.reference.id);
  }
  return form;
}
