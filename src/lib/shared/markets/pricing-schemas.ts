import { z } from "zod";
import {
  PRICE_CENTS_MAX,
  PaymentMethodCode,
  SHIPPING_RATE_CENTS_MAX,
  ShippingRateMode,
  TAX_RULE_CONFIRM_MARKER,
  TAX_RULE_NOTES_MAX,
  TaxRuleDutyMode,
  TaxRuleKind,
} from "@/lib/shared/markets/pricing-types";
import { TaxMode } from "@/lib/shared/markets/types";

const uuid = z.string().uuid();
const slug = z.string().regex(/^[a-z0-9][a-z0-9_-]{0,39}$/);

export const marketPriceSetInput = z.object({
  marketId: uuid,
  variantId: uuid,
  priceCents: z.number().int().min(1).max(PRICE_CENTS_MAX),
  version: z.number().int().min(1).nullable(),
});
export type MarketPriceSetInput = z.infer<typeof marketPriceSetInput>;

export const marketPriceVersionInput = z.object({
  priceId: uuid,
  version: z.number().int().min(1),
});
export type MarketPriceVersionInput = z.infer<typeof marketPriceVersionInput>;

export const marketShippingRateInput = z
  .object({
    marketId: uuid,
    zone: slug,
    method: slug,
    mode: z.nativeEnum(ShippingRateMode),
    amountCents: z.number().int().min(0).max(SHIPPING_RATE_CENTS_MAX).nullable(),
    active: z.boolean(),
    version: z.number().int().min(1).nullable(),
  })
  .refine((value) => (value.mode === ShippingRateMode.Fixed) === (value.amountCents !== null), {
    path: ["amountCents"],
  })
  .refine((value) => !value.active || value.mode === ShippingRateMode.Fixed, {
    path: ["active"],
  });
export type MarketShippingRateInput = z.infer<typeof marketShippingRateInput>;

export const marketPaymentMethodInput = z.object({
  marketId: uuid,
  method: z.nativeEnum(PaymentMethodCode),
  enabled: z.boolean(),
  position: z.number().int().min(0).max(1000),
  version: z.number().int().min(1).nullable(),
});
export type MarketPaymentMethodInput = z.infer<typeof marketPaymentMethodInput>;

export const paymentMethodFeeInput = z.object({
  code: z.nativeEnum(PaymentMethodCode),
  feeBps: z.number().int().min(0).max(10000),
  feeFixedCents: z.number().int().min(0).max(PRICE_CENTS_MAX),
  feeCurrency: z.string().regex(/^[A-Z]{3}$/),
  version: z.number().int().min(1),
});
export type PaymentMethodFeeInput = z.infer<typeof paymentMethodFeeInput>;

export const marketTaxRuleInput = z.object({
  marketId: uuid,
  code: z.string().regex(/^[a-z][a-z0-9_]{1,39}$/),
  kind: z.nativeEnum(TaxRuleKind),
  rateBps: z.number().int().min(0).max(10000).nullable(),
  taxMode: z.nativeEnum(TaxMode).nullable(),
  dutyMode: z.nativeEnum(TaxRuleDutyMode),
  notes: z
    .string()
    .trim()
    .max(TAX_RULE_NOTES_MAX)
    .refine((value) => value.includes(TAX_RULE_CONFIRM_MARKER)),
  version: z.number().int().min(1).nullable(),
});
export type MarketTaxRuleInput = z.infer<typeof marketTaxRuleInput>;
