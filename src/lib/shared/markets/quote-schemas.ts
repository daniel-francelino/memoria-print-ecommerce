import { z } from "zod";
import {
  PublicLineStatus,
  PublicQuoteBlocker,
  QUOTE_MAX_LINES,
  QUOTE_MAX_QUANTITY,
  QUOTE_REGION_MAX,
  QuoteBlocker,
  QuoteLineStatus,
  QuoteShippingStatus,
  QuoteStatus,
  QuoteTaxStatus,
} from "@/lib/shared/markets/quote-types";

const uuid = z.string().uuid();
const cents = z.number().int().min(0);

export const quoteInput = z.object({
  marketId: uuid,
  country: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{2}$/)
    .transform((value) => value.toUpperCase()),
  region: z.string().trim().max(QUOTE_REGION_MAX).nullable(),
  lines: z
    .array(
      z.object({
        variantId: uuid,
        quantity: z.number().int().min(1).max(QUOTE_MAX_QUANTITY),
      }),
    )
    .min(1)
    .max(QUOTE_MAX_LINES),
});
export type QuoteInput = z.infer<typeof quoteInput>;

const money = {
  subtotalCents: cents.nullable(),
  shippingStatus: z.nativeEnum(QuoteShippingStatus),
  shippingCents: cents.nullable(),
  tax: z.object({ status: z.nativeEnum(QuoteTaxStatus), cents: z.null() }),
  totalCents: cents.nullable(),
  paymentMethods: z.array(z.string()),
  quotedAt: z.string().min(1),
};

export const quoteOutput = z.object({
  status: z.nativeEnum(QuoteStatus),
  blockers: z.array(z.nativeEnum(QuoteBlocker)),
  maxQuantityPerItem: z.number().int().min(1).max(QUOTE_MAX_QUANTITY),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable(),
  lines: z.array(
    z.object({
      variantId: uuid,
      quantity: z.number().int().min(1).max(QUOTE_MAX_QUANTITY).nullable(),
      unitPriceCents: cents.nullable(),
      lineTotalCents: cents.nullable(),
      status: z.nativeEnum(QuoteLineStatus),
    }),
  ),
  ...money,
});
export type QuoteOutput = z.infer<typeof quoteOutput>;

export const publicQuoteOutput = z.object({
  status: z.nativeEnum(QuoteStatus),
  blockers: z.array(z.nativeEnum(PublicQuoteBlocker)),
  maxQuantityPerItem: z.number().int().min(1).max(QUOTE_MAX_QUANTITY),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable(),
  lines: z.array(
    z.object({
      variantId: uuid,
      quantity: z.number().int().min(1).max(QUOTE_MAX_QUANTITY).nullable(),
      unitPriceCents: cents.nullable(),
      lineTotalCents: cents.nullable(),
      status: z.nativeEnum(PublicLineStatus),
    }),
  ),
  ...money,
});
export type PublicQuoteOutput = z.infer<typeof publicQuoteOutput>;
