import { z } from "zod";
import {
  PaymentError,
  PaymentErrorCode,
  paymentErrorFromStatus,
} from "@/lib/shared/payments/errors";
import type { PaymentGateway } from "@/lib/shared/payments/gateway";
import {
  STRIPE_API_BASE_URL,
  STRIPE_API_VERSION,
  STRIPE_CHECKOUT_SESSIONS_PATH,
  STRIPE_DEFAULT_TIMEOUT_MS,
  STRIPE_EXPIRE_SESSION_PATH,
  STRIPE_IDEMPOTENCY_HEADER,
  STRIPE_KEY_LIVE_PREFIX,
  STRIPE_KEY_TEST_PREFIX,
  STRIPE_MIN_KEY_LENGTH,
  STRIPE_REFUNDS_PATH,
  STRIPE_REFUND_LIST_LIMIT,
  STRIPE_VERSION_HEADER,
} from "@/lib/shared/payments/stripe/endpoints";
import { decodeReference, mapStripeEvent } from "@/lib/shared/payments/stripe/events";
import {
  assertIdempotencyKey,
  assertRefundRowId,
  buildRefundForm,
  buildSessionForm,
} from "@/lib/shared/payments/stripe/requests";
import {
  PAYMENT_ID_PATTERN,
  REFUND_ID_PATTERN,
  SESSION_ID_PATTERN,
  assertExternalId,
  idOf,
  idOrObjectSchema,
  moneyOrNull,
} from "@/lib/shared/payments/stripe/shared";
import { assertTolerance, verifyStripeSignature } from "@/lib/shared/payments/stripe/signature";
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
  type Money,
  type NormalizedGatewayEvent,
  type RefundInput,
} from "@/lib/shared/payments/types";

export type StripeFetch = (input: string, init: RequestInit) => Promise<Response>;

export type StripeGatewayConfig = {
  secretKey: string;
  fetch?: StripeFetch;
  timeoutMs?: number;
  webhookToleranceSeconds?: number;
  now?: () => Date;
  allowLocalhostUrls?: boolean;
  keepOtherLivemode?: boolean;
};

const sessionSchema = z.object({
  id: z.string().regex(SESSION_ID_PATTERN),
  url: z.string().min(1).nullish(),
  status: z.nativeEnum(SessionStatus),
  payment_status: z.nativeEnum(SessionPaymentStatus),
  expires_at: z.number().int().nonnegative().nullish(),
  amount_total: z.number().int().nonnegative().nullish(),
  currency: z.string().nullish(),
  client_reference_id: z.string().nullish(),
  metadata: z.record(z.string(), z.string()).nullish(),
  payment_intent: idOrObjectSchema,
  payment_method_types: z.array(z.string()).nullish(),
  livemode: z.boolean(),
});

const refundSchema = z.object({
  id: z.string().regex(REFUND_ID_PATTERN),
  amount: z.number().int().nonnegative(),
  currency: z.string().min(1),
  status: z.nativeEnum(RefundStatus),
  payment_intent: idOrObjectSchema,
  metadata: z.record(z.string(), z.string()).nullish(),
});

const refundListSchema = z.object({
  data: z.array(refundSchema),
  has_more: z.boolean(),
});

const errorBodySchema = z.object({ error: z.object({ type: z.string() }) });

const IDEMPOTENCY_ERROR_TYPE = "idempotency_error";

function unexpected(outcomeUnknown: boolean, status = 200): PaymentError {
  return new PaymentError(PaymentErrorCode.UnexpectedResponse, { status, outcomeUnknown });
}

function livemodeOfKey(secretKey: string): boolean {
  const long = secretKey.length >= STRIPE_MIN_KEY_LENGTH;
  if (long && secretKey.startsWith(STRIPE_KEY_LIVE_PREFIX)) return true;
  if (long && secretKey.startsWith(STRIPE_KEY_TEST_PREFIX)) return false;
  throw new PaymentError(PaymentErrorCode.ConfigInvalid);
}

function toRefund(data: z.infer<typeof refundSchema>, expected: Money): GatewayRefund | null {
  const money = moneyOrNull(data.amount, data.currency);
  const matches =
    money !== null &&
    money.currency === expected.currency &&
    money.amountCents === expected.amountCents;
  if (!matches) return null;
  return {
    externalId: data.id,
    status: data.status,
    money,
    paymentId: idOf(data.payment_intent) ?? null,
  };
}

function toFoundRefund(data: z.infer<typeof refundSchema>): GatewayRefund | null {
  const money = moneyOrNull(data.amount, data.currency);
  if (money === null) return null;
  return {
    externalId: data.id,
    status: data.status,
    money,
    paymentId: idOf(data.payment_intent) ?? null,
  };
}

export function createStripeGateway(config: StripeGatewayConfig): PaymentGateway {
  const secretKey = config.secretKey;
  const expectedLivemode = livemodeOfKey(secretKey);
  const send: StripeFetch = config.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = config.timeoutMs ?? STRIPE_DEFAULT_TIMEOUT_MS;
  const now = config.now ?? (() => new Date());
  const tolerance = assertTolerance(
    config.webhookToleranceSeconds ?? WEBHOOK_DEFAULT_TOLERANCE_SECONDS,
  );

  async function readErrorType(response: Response): Promise<string | null> {
    try {
      const parsed = errorBodySchema.safeParse(await response.json());
      return parsed.success ? parsed.data.error.type : null;
    } catch {
      return null;
    }
  }

  async function request(
    method: "GET" | "POST",
    path: string,
    options: { form?: URLSearchParams; idempotencyKey?: string } = {},
  ): Promise<unknown> {
    const write = method === "POST";
    const headers: Record<string, string> = {
      Authorization: `Bearer ${secretKey}`,
      [STRIPE_VERSION_HEADER]: STRIPE_API_VERSION,
    };
    if (write) headers["Content-Type"] = "application/x-www-form-urlencoded";
    if (options.idempotencyKey) headers[STRIPE_IDEMPOTENCY_HEADER] = options.idempotencyKey;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await send(`${STRIPE_API_BASE_URL}${path}`, {
        method,
        headers,
        redirect: "error",
        signal: controller.signal,
        ...(options.form ? { body: options.form.toString() } : {}),
      });
      if (!response.ok) {
        const errorType = await readErrorType(response);
        throw paymentErrorFromStatus(response.status, {
          idempotencyError: errorType === IDEMPOTENCY_ERROR_TYPE,
          write,
        });
      }
      try {
        return await response.json();
      } catch (error) {
        if (controller.signal.aborted) throw error;
        throw unexpected(write, response.status);
      }
    } catch (error) {
      if (error instanceof PaymentError) throw error;
      const aborted =
        controller.signal.aborted || (error instanceof Error && error.name === "AbortError");
      const code = aborted ? PaymentErrorCode.Timeout : PaymentErrorCode.Network;
      throw new PaymentError(code, { outcomeUnknown: write });
    } finally {
      clearTimeout(timer);
    }
  }

  function parseSession(body: unknown, write: boolean) {
    const parsed = sessionSchema.safeParse(body);
    if (!parsed.success) throw unexpected(write);
    return parsed.data;
  }

  return {
    provider: GatewayProvider.Stripe,
    async createCheckoutSession(input: CreateSessionInput): Promise<GatewaySession> {
      const form = buildSessionForm(input, {
        now: now(),
        ...(config.allowLocalhostUrls ? { allowLocalhostUrls: true } : {}),
      });
      const body = await request("POST", STRIPE_CHECKOUT_SESSIONS_PATH, {
        form,
        idempotencyKey: input.idempotencyKey,
      });
      const session = parseSession(body, true);
      if (!session.url) throw unexpected(true);
      return {
        externalId: session.id,
        url: session.url,
        expiresAt: session.expires_at ? new Date(session.expires_at * 1000) : null,
        status: session.status,
      };
    },
    async retrieveSession(externalId: string): Promise<GatewaySessionState> {
      assertExternalId(externalId, SESSION_ID_PATTERN);
      const path = `${STRIPE_CHECKOUT_SESSIONS_PATH}/${externalId}`;
      const session = parseSession(await request("GET", path), false);
      const money = moneyOrNull(session.amount_total, session.currency);
      if (session.currency && session.amount_total != null && money === null) {
        throw unexpected(false);
      }
      return {
        externalId: session.id,
        status: session.status,
        paymentStatus: session.payment_status,
        money,
        reference: decodeReference(session.client_reference_id, session.metadata) ?? null,
        paymentId: idOf(session.payment_intent) ?? null,
        paymentMethodTypes: session.payment_method_types ?? null,
        livemode: session.livemode,
      };
    },
    async expireSession(externalId: string, idempotencyKey: string): Promise<void> {
      assertIdempotencyKey(idempotencyKey);
      assertExternalId(externalId, SESSION_ID_PATTERN);
      const path = STRIPE_EXPIRE_SESSION_PATH.replace("{id}", externalId);
      const form = new URLSearchParams();
      parseSession(await request("POST", path, { form, idempotencyKey }), true);
    },
    async refund(input: RefundInput): Promise<GatewayRefund> {
      assertExternalId(input.paymentId, PAYMENT_ID_PATTERN);
      const form = buildRefundForm(input);
      const body = await request("POST", STRIPE_REFUNDS_PATH, {
        form,
        idempotencyKey: input.idempotencyKey,
      });
      const parsed = refundSchema.safeParse(body);
      const refund = parsed.success ? toRefund(parsed.data, input.money) : null;
      if (refund === null) throw unexpected(true);
      return refund;
    },
    async findRefund(input: FindRefundInput): Promise<GatewayRefund | null> {
      assertExternalId(input.paymentId, PAYMENT_ID_PATTERN);
      assertRefundRowId(input.refundRowId);
      const query = new URLSearchParams({
        payment_intent: input.paymentId,
        limit: String(STRIPE_REFUND_LIST_LIMIT),
      });
      const body = await request("GET", `${STRIPE_REFUNDS_PATH}?${query.toString()}`);
      const parsed = refundListSchema.safeParse(body);
      if (!parsed.success) throw unexpected(false);
      const matches = parsed.data.data.filter(
        (item) => item.metadata?.["refund_row_id"] === input.refundRowId,
      );
      if (matches.length > 1) throw unexpected(false);
      const [match] = matches;
      if (!match && parsed.data.has_more) throw unexpected(false);
      if (!match) return null;
      const found = toFoundRefund(match);
      if (found === null) throw unexpected(false);
      return found;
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
      return mapStripeEvent(rawBody, config.keepOtherLivemode ? {} : { expectedLivemode });
    },
  };
}
