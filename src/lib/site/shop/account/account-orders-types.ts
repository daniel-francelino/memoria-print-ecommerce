import { z } from "zod";
import { shopImageSchema } from "@/lib/site/shop/catalog-types";
import { trackingLineSchema, trackingOrderObjectSchema } from "@/lib/site/shop/tracking-types";

export const ACCOUNT_ORDERS_PAGE_MAX = 20;
export const ACCOUNT_ORDER_NUMBER_MAX = 40;
const CURSOR_PATTERN = /^[0-9T:.|\-a-f]{1,80}$/;

export const ACCOUNT_ORDERS_ERROR_MESSAGE =
  "Não foi possível carregar os pedidos. Tente novamente.";
export const ACCOUNT_ORDER_NOT_FOUND_MESSAGE = "Pedido não encontrado.";
export const ACCOUNT_PREFERENCES_ERROR_MESSAGE = "Não foi possível guardar as preferências.";
export const ACCOUNT_PREFERENCES_CONFLICT_MESSAGE =
  "As preferências mudaram noutro lugar. Recarregue a página e tente novamente.";

export const AccountOrdersStatus = { Ok: "ok", None: "none", Invalid: "invalid" } as const;
export const AccountOrderStatus = { Ok: "ok", None: "none", NotFound: "not_found" } as const;
export const AccountPreferencesStatus = {
  Ok: "ok",
  None: "none",
  Invalid: "invalid",
  Conflict: "conflict",
} as const;

export const AccountOrdersFailure = {
  ListFailed: "account_orders_list_failed",
  GetFailed: "account_order_get_failed",
  PreferencesFailed: "account_preferences_failed",
  RateLimited: "account_orders_rate_limited",
} as const;

export const listAccountOrdersSchema = z.object({
  cursor: z.string().regex(CURSOR_PATTERN).nullable(),
  limit: z.number().int().min(1).max(ACCOUNT_ORDERS_PAGE_MAX),
});
export type ListAccountOrders = z.infer<typeof listAccountOrdersSchema>;

export const getAccountOrderSchema = z.object({
  number: z.string().trim().min(1).max(ACCOUNT_ORDER_NUMBER_MAX),
});
export type GetAccountOrder = z.infer<typeof getAccountOrderSchema>;

export const ACCOUNT_PREFERENCE_LOCALES = ["pt", "en", "es"] as const;

export const updateAccountPreferencesSchema = z.object({
  locale: z.enum(ACCOUNT_PREFERENCE_LOCALES),
  version: z.number().int().min(1),
});
export type UpdateAccountPreferences = z.infer<typeof updateAccountPreferencesSchema>;

export const ACCOUNT_CURRENCY_PATTERN = /^[A-Z]{3}$/;

export const updateAccountCurrencySchema = z.object({
  currency: z.string().regex(ACCOUNT_CURRENCY_PATTERN),
});
export type UpdateAccountCurrency = z.infer<typeof updateAccountCurrencySchema>;

export const ACCOUNT_ORDER_LIST_ITEMS_MAX = 6;

const orderLineBase = {
  productId: z.string().uuid(),
  variantId: z.string().uuid(),
  name: z.string(),
  sizeLabel: z.string().nullable().default(null),
  quantity: z.number().int(),
  image: shopImageSchema.nullable().default(null),
};

export const orderSummaryItemSchema = z.object(orderLineBase);
export type OrderSummaryItem = z.infer<typeof orderSummaryItemSchema>;

export const orderLineSchema = trackingLineSchema.extend({
  ...orderLineBase,
  unitCents: z.number().int(),
});
export type OrderLine = z.infer<typeof orderLineSchema>;

export const orderDeliveryAddressSchema = z.object({
  name: z.string().nullable(),
  line1: z.string(),
  line2: z.string().nullable(),
  city: z.string(),
  region: z.string().nullable(),
  postalCode: z.string(),
  country: z.string(),
});
export type OrderDeliveryAddress = z.infer<typeof orderDeliveryAddressSchema>;

export const orderPaymentSchema = z.object({
  method: z.string().nullable(),
  brand: z.string().nullable(),
  last4: z.string().nullable(),
});
export type OrderPayment = z.infer<typeof orderPaymentSchema>;

export const orderSummarySchema = z
  .object({
    code: z.string(),
    status: z.string(),
    stage: z.string().optional(),
    createdAt: z.string(),
    currency: z.string(),
    totalCents: z.number().int(),
    itemCount: z.number().int(),
    shipToName: z.string().nullable().default(null),
    items: z.array(orderSummaryItemSchema).default([]),
  })
  .strict()
  .transform((order) => ({ ...order, number: order.code }));
export type OrderSummary = z.infer<typeof orderSummarySchema>;

export const accountOrdersAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountOrdersStatus.Ok),
    items: z.array(orderSummarySchema),
    next: z.string().nullable(),
  }),
  z.object({ status: z.literal(AccountOrdersStatus.None) }),
  z.object({ status: z.literal(AccountOrdersStatus.Invalid) }),
]);

export const accountOrderSchema = trackingOrderObjectSchema
  .extend({
    deliveryAddress: orderDeliveryAddressSchema.nullable().default(null),
    subtotalCents: z.number().int(),
    shippingCents: z.number().int(),
    taxCents: z.number().int(),
    payment: orderPaymentSchema.nullable().default(null),
    lines: z.array(orderLineSchema),
  })
  .transform((order) => ({ ...order, number: order.code }));
export type AccountOrder = z.infer<typeof accountOrderSchema>;

export const accountOrderAnswerSchema = z.union([
  z.object({ status: z.literal(AccountOrderStatus.Ok), order: accountOrderSchema }),
  z.object({ status: z.literal(AccountOrderStatus.None) }),
  z.object({ status: z.literal(AccountOrderStatus.NotFound) }),
]);

export const accountPreferencesAnswerSchema = z.union([
  z.object({ status: z.literal(AccountPreferencesStatus.Ok), version: z.number().int() }),
  z.object({ status: z.literal(AccountPreferencesStatus.Conflict), version: z.number().int() }),
  z.object({ status: z.literal(AccountPreferencesStatus.None) }),
  z.object({ status: z.literal(AccountPreferencesStatus.Invalid) }),
]);

export const accountCurrencyAnswerSchema = z.object({
  status: z.enum([
    AccountPreferencesStatus.Ok,
    AccountPreferencesStatus.None,
    AccountPreferencesStatus.Invalid,
  ]),
});

export type AccountOrdersOutcome =
  { ok: true; items: OrderSummary[]; next: string | null } | { ok: false; message: string };

export type AccountOrderOutcome =
  { ok: true; order: AccountOrder } | { ok: false; notFound: boolean; message: string };

export type AccountPreferencesOutcome =
  { ok: true; version: number } | { ok: false; conflict: boolean; message: string };

export type AccountCurrencyOutcome = { ok: boolean };
