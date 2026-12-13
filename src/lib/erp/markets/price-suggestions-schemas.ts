import { z } from "zod";
import { PRICE_CENTS_MAX } from "@/lib/shared/markets/pricing-types";

export const DEFAULT_ENDING_CENTS = 90;
export const DEFAULT_WARNING_BPS = 1000;
export const SAVE_DRAFTS_MAX = 200;

const uuid = z.string().uuid();
const currency = z.string().regex(/^[A-Z]{3}$/);
const endingCents = z.number().int().min(0).max(99);

export const priceSuggestionsInput = z.object({
  marketId: uuid,
  currency,
  endingCents: endingCents.default(DEFAULT_ENDING_CENTS),
});
export type PriceSuggestionsInput = z.infer<typeof priceSuggestionsInput>;

export const priceDriftInput = z.object({
  marketId: uuid,
  currency,
  warningBps: z.number().int().min(0).max(10000).default(DEFAULT_WARNING_BPS),
  endingCents: endingCents.default(DEFAULT_ENDING_CENTS),
});
export type PriceDriftInput = z.infer<typeof priceDriftInput>;

export const saveDraftsInput = z.object({
  marketId: uuid,
  currency,
  items: z
    .array(
      z.object({
        variantId: uuid,
        priceCents: z.number().int().min(1).max(PRICE_CENTS_MAX),
        version: z.number().int().min(1).nullable(),
      }),
    )
    .min(1)
    .max(SAVE_DRAFTS_MAX),
});
export type SaveDraftsInput = z.infer<typeof saveDraftsInput>;
