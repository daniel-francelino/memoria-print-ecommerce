import { z } from "zod";

export const gelatoProductSchema = z
  .object({
    productUid: z.string().min(1),
    title: z.string().optional(),
  })
  .passthrough();

const shipmentMethodSchema = z
  .object({
    shipmentMethodUid: z.string().min(1).optional(),
    price: z.number().nonnegative().finite(),
    currency: z.string().length(3),
    minDeliveryDays: z.number().int().nonnegative().optional(),
    maxDeliveryDays: z.number().int().nonnegative().optional(),
  })
  .passthrough();

const quoteProductSchema = z.object({ price: z.number().nonnegative().finite() }).passthrough();

export const gelatoQuoteResponseSchema = z
  .object({
    quotes: z.array(
      z
        .object({
          id: z.string().optional(),
          products: z.array(quoteProductSchema).optional(),
          shipmentMethods: z.array(shipmentMethodSchema),
        })
        .passthrough(),
    ),
  })
  .passthrough();

export type GelatoProduct = z.infer<typeof gelatoProductSchema>;
export type GelatoShipmentMethod = z.infer<typeof shipmentMethodSchema>;
export type GelatoQuoteResponse = z.infer<typeof gelatoQuoteResponseSchema>;

export const gelatoOrderSchema = z
  .object({
    id: z.string().min(1),
    orderReferenceId: z.string().min(1),
    fulfillmentStatus: z.string().optional(),
    status: z.string().optional(),
  })
  .passthrough();

export const gelatoOrderSearchSchema = z
  .object({ orders: z.array(gelatoOrderSchema) })
  .passthrough();

export type GelatoOrder = z.infer<typeof gelatoOrderSchema>;
