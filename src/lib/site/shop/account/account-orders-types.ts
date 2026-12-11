import { z } from "zod";
import { trackingOrderSchema, type TrackingOrder } from "@/lib/site/shop/tracking-types";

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

export const orderSummarySchema = z
  .object({
    number: z.string(),
    status: z.string(),
    createdAt: z.string(),
    currency: z.string(),
    totalCents: z.number().int(),
    itemCount: z.number().int(),
  })
  .strict();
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

export const accountOrderAnswerSchema = z.union([
  z.object({ status: z.literal(AccountOrderStatus.Ok), order: trackingOrderSchema }),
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
  { ok: true; order: TrackingOrder } | { ok: false; notFound: boolean; message: string };

export type AccountPreferencesOutcome =
  { ok: true; version: number } | { ok: false; conflict: boolean; message: string };

export type AccountCurrencyOutcome = { ok: boolean };
