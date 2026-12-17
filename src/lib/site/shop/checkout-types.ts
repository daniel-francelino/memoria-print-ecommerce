import { z } from "zod";
import {
  ADDRESS_CITY_MAX,
  ADDRESS_LINE_MAX,
  ADDRESS_NAME_MAX,
  ADDRESS_PHONE_MAX,
  ADDRESS_POSTAL_MAX,
  ADDRESS_REGION_MAX,
  isRegionRequired,
  REGION_REQUIRED_ISSUE,
} from "@/lib/shared/address/recipient-rules";
import { SUPPORTED_LANGUAGES } from "@/lib/shared/language";

export const ATTEMPT_EXPIRED_DIAGNOSTIC = "attempt_expired";
import { PaymentSessionState } from "@/lib/shared/payments/records";
import { CheckoutState } from "@/lib/shared/shop/types";

export const CheckoutBeginStatus = { Ok: "ok", CapReached: "cap_reached" } as const;

const CHECKOUT_PHONE_MIN = 3;

const hasControl = (value: string) =>
  [...value].some((char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127;
  });
const clean = (schema: z.ZodString) =>
  schema.refine((value) => !hasControl(value), "invalid_characters");
const text = (max: number) => clean(z.string().trim().min(1).max(max));

export const checkoutAddressShape = {
  line1: text(ADDRESS_LINE_MAX),
  line2: clean(z.string().trim().max(ADDRESS_LINE_MAX)).optional(),
  city: text(ADDRESS_CITY_MAX),
  region: clean(z.string().trim().max(ADDRESS_REGION_MAX)).optional(),
  postalCode: text(ADDRESS_POSTAL_MAX),
  country: clean(z.string().trim().length(2)),
};

export const checkoutShipToShape = {
  firstName: text(ADDRESS_NAME_MAX),
  lastName: text(ADDRESS_NAME_MAX),
  ...checkoutAddressShape,
};

export const refineRegionRequired = (
  value: { country: string; region?: string | undefined },
  context: z.RefinementCtx,
) => {
  if (!isRegionRequired(value.country) || value.region?.trim()) return;
  context.addIssue({ code: "custom", path: ["region"], message: REGION_REQUIRED_ISSUE });
};

export const checkoutShipToSchema = z.object(checkoutShipToShape).superRefine(refineRegionRequired);

export const checkoutCustomerSchema = z.object({
  phone: clean(z.string().trim().min(CHECKOUT_PHONE_MIN).max(ADDRESS_PHONE_MAX)).optional(),
});

const CHECKOUT_SHIPMENT_METHOD_MAX = 200;
const CHECKOUT_SHIPPING_CENTS_MAX = 2_147_483_647;

export const checkoutShipmentSchema = z.object({
  method: clean(z.string().trim().min(1).max(CHECKOUT_SHIPMENT_METHOD_MAX)),
  expectedShippingCents: z.number().int().min(0).max(CHECKOUT_SHIPPING_CENTS_MAX),
});

export const checkoutStartSchema = z.object({
  attemptId: z.string().uuid(),
  language: z.enum(SUPPORTED_LANGUAGES),
  termsVersionId: z.string().uuid(),
  termsAccepted: z.literal(true),
  shipTo: checkoutShipToSchema,
  customer: checkoutCustomerSchema,
  shipment: checkoutShipmentSchema.optional(),
});
export type CheckoutStart = z.infer<typeof checkoutStartSchema>;

const checkoutLineSchema = z.object({
  name: z.string().min(1),
  unitCents: z.number().int().min(1),
  quantity: z.number().int().min(1),
});

export const checkoutSnapshotSchema = z.object({
  status: z.literal(CheckoutBeginStatus.Ok),
  replayed: z.boolean(),
  checkoutId: z.string().uuid(),
  sessionId: z.string().uuid(),
  sessionState: z.nativeEnum(PaymentSessionState),
  sessionExternalId: z.string().nullable(),
  sessionIdempotencyKey: z.string().min(1),
  state: z.nativeEnum(CheckoutState),
  orderState: z.string().nullish(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  subtotalCents: z.number().int().min(1),
  shippingCents: z.number().int().min(0),
  taxCents: z.number().int().min(0),
  taxIncluded: z.boolean(),
  totalCents: z.number().int().min(1),
  expiresAt: z.string(),
  customerEmail: z.string().min(1),
  locale: z.string().min(2),
  allowedMethods: z.array(z.string().min(1)).min(1),
  lines: z.array(checkoutLineSchema).min(1),
  staleExternalIds: z.array(z.string().min(1)).default([]),
});
export type CheckoutSnapshot = z.infer<typeof checkoutSnapshotSchema>;

export const checkoutBeginSchema = z.discriminatedUnion("status", [
  checkoutSnapshotSchema,
  z.object({ status: z.literal(CheckoutBeginStatus.CapReached) }),
]);
