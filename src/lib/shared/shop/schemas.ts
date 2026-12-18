import { z } from "zod";
import { MARKET_REASON_MAX } from "@/lib/shared/markets/types";
import {
  CHECKOUT_MAX_TTL_MINUTES,
  CHECKOUT_MIN_TTL_MINUTES,
  LEGAL_HASH_LENGTH,
  LEGAL_SOURCE_REF_MAX,
  LEGAL_VERSION_LABEL_MAX,
  LegalDocumentKind,
  SHOP_DEFAULT_MAX_CART_LINES,
  SHOP_TECHNICAL_MAX_QUANTITY,
} from "@/lib/shared/shop/types";

export const shopSettingsPatch = z
  .object({
    max_quantity_per_item: z.number().int().min(1).max(SHOP_TECHNICAL_MAX_QUANTITY),
    max_cart_lines: z.number().int().min(1).max(SHOP_DEFAULT_MAX_CART_LINES),
    cart_ttl_days: z.number().int().min(1).max(365),
    checkout_ttl_minutes: z
      .number()
      .int()
      .min(CHECKOUT_MIN_TTL_MINUTES)
      .max(CHECKOUT_MAX_TTL_MINUTES),
    daily_order_cap: z.number().int().min(1).max(100000).nullable(),
    weekly_order_cap_default: z.number().int().min(1).max(100000),
    weekly_order_cap_active: z.boolean(),
    checkout_retention_days: z.number().int().min(1).max(3650),
    checkout_retention_active: z.boolean(),
    pii_retention_days: z.number().int().min(1).max(36500).nullable(),
    pod_auto_send: z.boolean(),
    customer_cancellation_enabled: z.boolean(),
    customer_invoices_enabled: z.boolean(),
    order_before_payment_enabled: z.boolean(),
  })
  .partial()
  .strict()
  .refine((patch) => Object.keys(patch).length > 0);
export type ShopSettingsPatch = z.infer<typeof shopSettingsPatch>;

export const shopSettingsInput = z.object({
  patch: shopSettingsPatch,
  version: z.number().int().min(1),
});
export type ShopSettingsInput = z.infer<typeof shopSettingsInput>;

export const storePauseInput = z.object({
  paused: z.boolean(),
  reason: z.string().trim().min(1).max(MARKET_REASON_MAX),
  version: z.number().int().min(1),
});
export type StorePauseInput = z.infer<typeof storePauseInput>;

export const marginFloorInput = z.object({
  currency: z.string().regex(/^[A-Z]{3}$/),
  cents: z.number().int().min(0).max(100000000),
  reason: z.string().trim().min(1).max(MARKET_REASON_MAX),
  version: z.number().int().min(1).nullable(),
});
export type MarginFloorInput = z.infer<typeof marginFloorInput>;

export const fxBufferInput = z.object({
  bps: z.number().int().min(0).max(10000),
  reason: z.string().trim().min(1).max(MARKET_REASON_MAX),
});
export type FxBufferInput = z.infer<typeof fxBufferInput>;

export const methodFeeCurrencyInput = z.object({
  method: z.string().trim().min(1).max(40),
  currency: z.string().regex(/^[A-Z]{3}$/),
  feeBps: z.number().int().min(0).max(10000),
  feeFixedCents: z.number().int().min(0).max(100000000),
  version: z.number().int().min(1).nullable(),
});
export type MethodFeeCurrencyInput = z.infer<typeof methodFeeCurrencyInput>;

export const legalDocumentPublishInput = z.object({
  kind: z.nativeEnum(LegalDocumentKind),
  locale: z.string().regex(/^[a-z]{2}(-[A-Z]{2})?$/),
  label: z.string().trim().min(1).max(LEGAL_VERSION_LABEL_MAX),
  contentHash: z
    .string()
    .length(LEGAL_HASH_LENGTH)
    .regex(/^[0-9a-f]+$/),
  sourceRef: z.string().trim().min(1).max(LEGAL_SOURCE_REF_MAX).nullable(),
});
export type LegalDocumentPublishInput = z.infer<typeof legalDocumentPublishInput>;
