import { z } from "zod";
import { PaymentError, PaymentErrorCode } from "@/lib/shared/payments/errors";
import { fromStripeCurrency } from "@/lib/shared/payments/stripe/currency";
import type { Money } from "@/lib/shared/payments/types";

export const SESSION_ID_PATTERN = /^cs_(test|live)_[A-Za-z0-9]+$/;
export const PAYMENT_ID_PATTERN = /^pi_[A-Za-z0-9_]+$/;
export const REFUND_ID_PATTERN = /^re_[A-Za-z0-9_]+$/;
export const DISPUTE_ID_PATTERN = /^(dp|du)_[A-Za-z0-9_]+$/;
export const BALANCE_TRANSACTION_ID_PATTERN = /^txn_[A-Za-z0-9_]+$/;

export const idOrObjectSchema = z.union([z.string(), z.object({ id: z.string() })]).nullish();

export function idOf(value: z.infer<typeof idOrObjectSchema>): string | undefined {
  if (value === null || value === undefined) return undefined;
  return typeof value === "string" ? value : value.id;
}

export function moneyOrNull(
  amountCents: number | null | undefined,
  currency: string | null | undefined,
): Money | null {
  if (amountCents === null || amountCents === undefined || !currency) return null;
  const iso = fromStripeCurrency(currency);
  return iso === null ? null : { amountCents, currency: iso };
}

export function assertExternalId(value: string, pattern: RegExp): void {
  if (!pattern.test(value)) throw new PaymentError(PaymentErrorCode.InvalidRequest);
}
