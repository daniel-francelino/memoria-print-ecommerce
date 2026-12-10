import { z } from "zod";
import { shopImageSchema } from "@/lib/site/shop/catalog-types";

export const CART_MAX_QUANTITY = 999;

export const cartItemSchema = z.object({
  variantId: z.string().uuid(),
  productId: z.string().uuid(),
  productName: z.string(),
  sku: z.string(),
  quantity: z.number().int().min(1).max(CART_MAX_QUANTITY),
  available: z.boolean(),
  unitPriceCents: z.number().int().min(1).nullable(),
  lineCents: z.number().int().min(1).nullable(),
  leadTimeDays: z.number().int().nullable().default(null),
  options: z.array(z.object({ attribute: z.string(), option: z.string() })).default([]),
  image: shopImageSchema.nullable().default(null),
});
export type CartItem = z.infer<typeof cartItemSchema>;

export const cartSchema = z.object({
  marketId: z.string().uuid(),
  countryCode: z.string().regex(/^[A-Z]{2}$/),
  currency: z.string().regex(/^[A-Z]{3}$/),
  revision: z.number().int().min(1),
  expiresAt: z.string(),
  items: z.array(cartItemSchema),
});
export type Cart = z.infer<typeof cartSchema>;

const quantitySchema = z.number().int().min(1).max(CART_MAX_QUANTITY);

export const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);

export const cartSetCurrencySchema = z.object({ currency: currencyCodeSchema });

export const cartAddSchema = z.object({
  marketId: z.string().uuid(),
  currency: currencyCodeSchema.nullish(),
  variantId: z.string().uuid(),
  quantity: quantitySchema,
});

export const cartClaimSchema = z.object({ viaGate: z.boolean() });

export const cartSetQuantitySchema = z.object({
  variantId: z.string().uuid(),
  quantity: quantitySchema,
});

export const cartRemoveSchema = z.object({ variantId: z.string().uuid() });
