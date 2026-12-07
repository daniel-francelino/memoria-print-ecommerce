import { z } from "zod";

const tolerant = <T extends z.ZodTypeAny>(schema: T) => schema.optional().catch(undefined);

const measureSchema = z
  .object({ value: z.number().finite(), measureUnit: z.string() })
  .passthrough();

export const gelatoProductSchema = z
  .object({
    productUid: z.string().min(1),
    title: z.string().optional(),
    attributes: tolerant(z.record(z.unknown())),
    dimensions: tolerant(z.record(tolerant(measureSchema))),
    supportedCountries: tolerant(z.array(z.string())),
    notSupportedCountries: tolerant(z.array(z.string())),
    isStockable: tolerant(z.boolean()),
  })
  .passthrough();

export const gelatoProductSearchSchema = z.object({ products: z.array(z.unknown()) }).passthrough();

export const gelatoAvailabilityResponseSchema = z
  .object({ productsAvailability: z.array(z.unknown()) })
  .passthrough();

export const gelatoProductAvailabilitySchema = z
  .object({
    productUid: z.string().min(1),
    availability: z.array(z.unknown()),
  })
  .passthrough();

export const gelatoRegionAvailabilitySchema = z
  .object({
    stockRegionUid: z.string().min(1),
    status: z.string(),
    replenishmentDate: z.string().nullable().optional().catch(undefined),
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
