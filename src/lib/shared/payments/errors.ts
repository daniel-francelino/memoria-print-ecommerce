import type { ValueOf } from "@/lib/shared/enums";

export const PaymentErrorCode = {
  SignatureInvalid: "signature_invalid",
  SignatureExpired: "signature_expired",
  SignatureMissing: "signature_missing",
  SecretInvalid: "secret_invalid",
  ConfigInvalid: "config_invalid",
  PayloadInvalid: "payload_invalid",
  InvalidRequest: "invalid_request",
  UnsupportedCurrency: "unsupported_currency",
  Api4xx: "api_4xx",
  Api5xx: "api_5xx",
  Network: "network",
  Timeout: "timeout",
  RateLimited: "rate_limited",
  UnexpectedResponse: "unexpected_response",
  IdempotencyConflict: "idempotency_conflict",
} as const;

export type PaymentErrorCode = ValueOf<typeof PaymentErrorCode>;

const RETRYABLE: ReadonlySet<PaymentErrorCode> = new Set([
  PaymentErrorCode.Api5xx,
  PaymentErrorCode.Network,
  PaymentErrorCode.Timeout,
  PaymentErrorCode.RateLimited,
]);

export type PaymentErrorOptions = {
  status?: number | null;
  outcomeUnknown?: boolean;
};

export class PaymentError extends Error {
  readonly code: PaymentErrorCode;
  readonly retryable: boolean;
  readonly status: number | null;
  readonly outcomeUnknown: boolean;

  constructor(code: PaymentErrorCode, options: PaymentErrorOptions = {}) {
    const status = options.status ?? null;
    super(status === null ? code : `${code} (${status})`);
    this.name = "PaymentError";
    this.code = code;
    this.status = status;
    this.retryable = RETRYABLE.has(code);
    this.outcomeUnknown = options.outcomeUnknown ?? false;
  }
}

export function isPaymentError(error: unknown): error is PaymentError {
  return error instanceof PaymentError;
}

export function paymentErrorFromStatus(
  status: number,
  options: { idempotencyError?: boolean; write?: boolean } = {},
): PaymentError {
  if (options.idempotencyError) {
    return new PaymentError(PaymentErrorCode.IdempotencyConflict, { status });
  }
  if (status === 409) {
    return new PaymentError(PaymentErrorCode.RateLimited, { status, outcomeUnknown: true });
  }
  if (status === 408) {
    return new PaymentError(PaymentErrorCode.Timeout, {
      status,
      outcomeUnknown: options.write ?? false,
    });
  }
  if (status === 429) return new PaymentError(PaymentErrorCode.RateLimited, { status });
  if (status >= 500) {
    return new PaymentError(PaymentErrorCode.Api5xx, {
      status,
      outcomeUnknown: options.write ?? false,
    });
  }
  if (status >= 400) return new PaymentError(PaymentErrorCode.Api4xx, { status });
  return new PaymentError(PaymentErrorCode.UnexpectedResponse, { status });
}
