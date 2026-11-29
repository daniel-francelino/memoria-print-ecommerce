import { z } from "zod";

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

export const cartAddSchema = z.object({
  marketId: z.string().uuid(),
  variantId: z.string().uuid(),
  quantity: quantitySchema,
});

export const cartSetQuantitySchema = z.object({
  variantId: z.string().uuid(),
  quantity: quantitySchema,
});

export const cartRemoveSchema = z.object({ variantId: z.string().uuid() });
