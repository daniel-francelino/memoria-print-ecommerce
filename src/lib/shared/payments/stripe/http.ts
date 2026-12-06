import { z } from "zod";
import {
  PaymentError,
  PaymentErrorCode,
  paymentErrorFromStatus,
} from "@/lib/shared/payments/errors";
import {
  STRIPE_API_BASE_URL,
  STRIPE_API_VERSION,
  STRIPE_DEFAULT_TIMEOUT_MS,
  STRIPE_IDEMPOTENCY_HEADER,
  STRIPE_VERSION_HEADER,
} from "@/lib/shared/payments/stripe/endpoints";

export type StripeFetch = (input: string, init: RequestInit) => Promise<Response>;

export type StripeRequestConfig = {
  secretKey: string;
  fetch?: StripeFetch | undefined;
  timeoutMs?: number | undefined;
};

export type StripeRequest = (
  method: "GET" | "POST",
  path: string,
  options?: { form?: URLSearchParams; idempotencyKey?: string },
) => Promise<unknown>;

const errorBodySchema = z.object({ error: z.object({ type: z.string() }) });

const IDEMPOTENCY_ERROR_TYPE = "idempotency_error";

export function unexpected(outcomeUnknown: boolean, status = 200): PaymentError {
  return new PaymentError(PaymentErrorCode.UnexpectedResponse, { status, outcomeUnknown });
}

async function readErrorType(response: Response): Promise<string | null> {
  try {
    const parsed = errorBodySchema.safeParse(await response.json());
    return parsed.success ? parsed.data.error.type : null;
  } catch {
    return null;
  }
}

export function createStripeRequest(config: StripeRequestConfig): StripeRequest {
  const secretKey = config.secretKey;
  const send: StripeFetch = config.fetch ?? ((input, init) => fetch(input, init));
  const timeoutMs = config.timeoutMs ?? STRIPE_DEFAULT_TIMEOUT_MS;

  return async function request(method, path, options = {}) {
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
  };
}
