import { z } from "zod";
import { Offer } from "@/lib/shared/enums";
import {
  CRITERION_CODES,
  CRITERION_EVIDENCE_MAX,
  CriterionStatus,
  DutyMode,
  MARKET_REASON_MAX,
  MarginKind,
  MarketState,
  ShippingMode,
  TaxMode,
} from "@/lib/shared/markets/types";

const uuid = z.string().uuid();

export const marketStateInput = z.object({
  marketId: uuid,
  to: z.nativeEnum(MarketState),
  reason: z.string().trim().min(1).max(MARKET_REASON_MAX),
  version: z.number().int().min(1),
});
export type MarketStateInput = z.infer<typeof marketStateInput>;

export const marketCriterionInput = z.object({
  marketId: uuid,
  code: z.enum(CRITERION_CODES),
  status: z.nativeEnum(CriterionStatus),
  evidence: z.string().trim().max(CRITERION_EVIDENCE_MAX).nullable(),
});
export type MarketCriterionInput = z.infer<typeof marketCriterionInput>;

export const marketPatch = z
  .object({
    name: z.string().trim().min(1).max(80),
    currency: z.string().regex(/^[A-Z]{3}$/),
    default_locale: z
      .string()
      .regex(/^[a-z]{2}(-[A-Z]{2})?$/)
      .nullable(),
    locales: z.array(z.string()).max(10),
    url_prefix: z
      .string()
      .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/)
      .nullable(),
    offers: z.array(z.nativeEnum(Offer)),
    tax_mode: z.nativeEnum(TaxMode).nullable(),
    duty_mode: z.nativeEnum(DutyMode).nullable(),
    shipping_mode: z.nativeEnum(ShippingMode).nullable(),
    min_margin_kind: z.nativeEnum(MarginKind).nullable(),
    min_margin_value: z.number().int().min(0).nullable(),
    weekly_order_cap: z.number().int().min(1).nullable(),
    payment_methods: z.array(z.string()).max(20),
    notes: z.string().trim().max(1000).nullable(),
  })
  .partial();
export type MarketPatch = z.infer<typeof marketPatch>;

export const marketUpsertInput = z.object({
  id: uuid.nullable(),
  patch: marketPatch.extend({
    country_code: z
      .string()
      .regex(/^[A-Z]{2}$/)
      .optional(),
  }),
  version: z.number().int().min(1).nullable(),
});
export type MarketUpsertInput = z.infer<typeof marketUpsertInput>;
