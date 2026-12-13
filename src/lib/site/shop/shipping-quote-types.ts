import { z } from "zod";
import {
  ADDRESS_CITY_MAX,
  ADDRESS_LINE_MAX,
  ADDRESS_NAME_MAX,
  ADDRESS_POSTAL_MAX,
  ADDRESS_REGION_MAX,
  isRegionRequired,
  REGION_REQUIRED_ISSUE,
} from "@/lib/shared/address/recipient-rules";
import { hasControlCharacters } from "@/lib/site/shop/shipping-quote-text";

export const SHIPPING_OPTIONS_MAX = 3;
export const SHIPPING_QUOTE_TIMEOUT_MS = 6000;
export const SHIPPING_PROVIDER_TIMEOUT_MS = 4000;
export const SHIPPING_QUOTE_CACHE_TTL_MS = 60_000;
export const SHIPPING_QUOTE_CACHE_MAX_ENTRIES = 200;
export const SHIPPING_QUOTE_TTL_MINUTES = 15;

const SHIPPING_METHOD_MAX = 200;
export const SHIPPING_NAME_MAX = 120;
const SHIPPING_CENTS_MAX = 2_147_483_647;
const SHIPPING_ETA_MAX = 365;

export const ShippingQuoteStatus = {
  Ok: "ok",
  Disabled: "disabled",
  Unavailable: "unavailable",
} as const;
export type ShippingQuoteStatus = (typeof ShippingQuoteStatus)[keyof typeof ShippingQuoteStatus];

export const ShippingUnavailableReason = {
  NoOptions: "no_options",
  NoSingleQuote: "no_single_quote",
  Provider: "provider_unavailable",
  CartBlocked: "cart_blocked",
} as const;
export type ShippingUnavailableReason =
  (typeof ShippingUnavailableReason)[keyof typeof ShippingUnavailableReason];

const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    .refine((value) => !hasControlCharacters(value), "invalid_characters");
const blankToUndefined = (value: unknown) =>
  typeof value === "string" && value.trim().length === 0 ? undefined : value;
const optionalText = (max: number) => z.preprocess(blankToUndefined, text(max).optional());

export const shippingQuoteInputSchema = z
  .object({
    country: z
      .string()
      .trim()
      .regex(/^[A-Za-z]{2}$/)
      .transform((value) => value.toUpperCase()),
    firstName: text(ADDRESS_NAME_MAX),
    lastName: text(ADDRESS_NAME_MAX),
    postalCode: text(ADDRESS_POSTAL_MAX),
    city: text(ADDRESS_CITY_MAX),
    line1: text(ADDRESS_LINE_MAX),
    region: optionalText(ADDRESS_REGION_MAX),
  })
  .superRefine((value, context) => {
    if (!isRegionRequired(value.country) || value.region) return;
    context.addIssue({ code: "custom", path: ["region"], message: REGION_REQUIRED_ISSUE });
  });
export type ShippingQuoteInput = z.infer<typeof shippingQuoteInputSchema>;

export const shippingOptionSchema = z.object({
  method: z.string().min(1).max(SHIPPING_METHOD_MAX),
  name: z.string().max(SHIPPING_NAME_MAX).nullable().default(null),
  shippingCents: z.number().int().min(0).max(SHIPPING_CENTS_MAX),
  etaMin: z.number().int().min(0).max(SHIPPING_ETA_MAX).nullable(),
  etaMax: z.number().int().min(0).max(SHIPPING_ETA_MAX).nullable(),
});
export type ShippingOption = z.infer<typeof shippingOptionSchema>;

export const shippingQuoteViewSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal(ShippingQuoteStatus.Ok),
    currency: z.string().regex(/^[A-Z]{3}$/),
    subtotalCents: z.number().int().min(1),
    options: z.array(shippingOptionSchema).min(1).max(SHIPPING_OPTIONS_MAX),
    expiresAt: z.string().min(1),
  }),
  z.object({ status: z.literal(ShippingQuoteStatus.Disabled) }),
  z.object({
    status: z.literal(ShippingQuoteStatus.Unavailable),
    reason: z.nativeEnum(ShippingUnavailableReason),
  }),
]);
export type ShippingQuoteView = z.infer<typeof shippingQuoteViewSchema>;

export const liveContextSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ok"),
    cartHash: z.string().min(1),
    currency: z.string().regex(/^[A-Z]{3}$/),
    country: z.string().regex(/^[A-Z]{2}$/),
    provider: z.string().min(1),
    lines: z
      .array(
        z.object({
          variantId: z.string().uuid(),
          quantity: z.number().int().min(1),
          productUid: z.string().min(1),
        }),
      )
      .min(1),
  }),
  z.object({ status: z.literal("disabled") }),
  z.object({ status: z.literal("blocked") }),
]);
export type LiveContext = z.infer<typeof liveContextSchema>;

export const liveRecordSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("ok"),
    currency: z.string().regex(/^[A-Z]{3}$/),
    subtotalCents: z.number().int().min(1),
    expiresAt: z.string().min(1),
    options: z.array(shippingOptionSchema).min(1).max(SHIPPING_OPTIONS_MAX),
  }),
  z.object({ status: z.literal("unavailable") }),
]);
