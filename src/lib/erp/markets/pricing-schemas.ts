import { z } from "zod";
import { EconomicsStatus } from "@/lib/shared/markets/pricing-types";

const uuid = z.string().uuid();
const nullableInt = z.number().int().nullable();

export const variantRefInput = z.object({ variantId: uuid });
export type VariantRefInput = z.infer<typeof variantRefInput>;

export const economicsPayloadSchema = z.object({
  status: z.nativeEnum(EconomicsStatus),
  currency: z.string(),
  price_cents: nullableInt,
  total_cents: nullableInt,
  product_cents: nullableInt,
  shipping_cents: nullableInt,
  shipping_mode: z.string(),
  shipping_charged_cents: nullableInt,
  shipping_rate_cents: nullableInt,
  cost_cents: nullableInt,
  tax_status: z.string(),
  fee_cents: nullableInt,
  fee_method: z.string().nullable(),
  margin_required_cents: nullableInt,
  margin_cents: nullableInt,
  min_price_cents: nullableInt,
  shortfall_cents: nullableInt,
  quote_environment: z.string().nullable(),
  quote_source: z.string().nullable(),
});
export type EconomicsPayload = z.infer<typeof economicsPayloadSchema>;
