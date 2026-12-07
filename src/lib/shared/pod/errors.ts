import type { ValueOf } from "@/lib/shared/enums";

export const PodErrorCode = {
  InvalidRequest: "invalid_request",
  Auth: "auth",
  NotFound: "not_found",
  RateLimited: "rate_limited",
  Unavailable: "unavailable",
  Timeout: "timeout",
  Network: "network",
  UnexpectedResponse: "unexpected_response",
  MultipleOrders: "multiple_orders",
  MultipleProducts: "multiple_products",
  NotConfigured: "not_configured",
} as const;

export type PodErrorCode = ValueOf<typeof PodErrorCode>;

const RETRYABLE: ReadonlySet<PodErrorCode> = new Set([
  PodErrorCode.RateLimited,
  PodErrorCode.Unavailable,
  PodErrorCode.Timeout,
  PodErrorCode.Network,
]);

export class PodError extends Error {
  readonly code: PodErrorCode;
  readonly retryable: boolean;
  readonly status: number | null;

  constructor(code: PodErrorCode, status: number | null = null) {
    super(status === null ? code : `${code} (${status})`);
    this.name = "PodError";
    this.code = code;
    this.status = status;
    this.retryable = RETRYABLE.has(code);
  }
}

export function podErrorFromStatus(status: number): PodError {
  if (status === 401 || status === 403) return new PodError(PodErrorCode.Auth, status);
  if (status === 404) return new PodError(PodErrorCode.NotFound, status);
  if (status === 408) return new PodError(PodErrorCode.Timeout, status);
  if (status === 429) return new PodError(PodErrorCode.RateLimited, status);
  if (status >= 500) return new PodError(PodErrorCode.Unavailable, status);
  return new PodError(PodErrorCode.InvalidRequest, status);
}

export function isPodError(error: unknown): error is PodError {
  return error instanceof PodError;
}
