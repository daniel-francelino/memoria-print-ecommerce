import { z } from "zod";
import {
  orderLineSchema,
  orderSummaryItemSchema,
} from "@/lib/site/shop/account/account-orders-types";
import { isOrderCode } from "@/lib/site/shop/order-code";

export const UNPAID_ORDERS_PAGE_MAX = 50;
export const UNPAID_ORDER_CODE_INPUT_MAX = 40;

export const UnpaidAnswerStatus = {
  Ok: "ok",
  None: "none",
  Invalid: "invalid",
  NotFound: "not_found",
  Paid: "paid",
} as const;

export const UnpaidPhase = {
  Awaiting: "awaiting",
  Processing: "processing",
  Review: "review",
  Expired: "expired",
  Failed: "failed",
  Paid: "paid",
} as const;

export const UnpaidOrdersFailure = {
  ListFailed: "unpaid_orders_list_failed",
  GetFailed: "unpaid_order_get_failed",
  StatusFailed: "checkout_status_failed",
  RateLimited: "unpaid_orders_rate_limited",
} as const;

export const listUnpaidOrdersSchema = z.object({
  limit: z.number().int().min(1).max(UNPAID_ORDERS_PAGE_MAX),
});
export type ListUnpaidOrders = z.infer<typeof listUnpaidOrdersSchema>;

export const getUnpaidOrderSchema = z.object({
  code: z.string().trim().min(1).max(UNPAID_ORDER_CODE_INPUT_MAX),
});
export type GetUnpaidOrder = z.infer<typeof getUnpaidOrderSchema>;

export const checkoutStatusInputSchema = z.object({ checkoutId: z.string().uuid().optional() });
export type CheckoutStatusInput = z.infer<typeof checkoutStatusInputSchema>;

const phaseSchema = z.nativeEnum(UnpaidPhase);

const summaryShape = {
  checkoutId: z.string().uuid(),
  publicCode: z.string().refine(isOrderCode),
  phase: phaseSchema,
  currency: z.string().regex(/^[A-Z]{3}$/),
  subtotalCents: z.number().int(),
  shippingCents: z.number().int(),
  totalCents: z.number().int(),
  createdAt: z.string(),
  expiresAt: z.string(),
  closedAt: z.string().nullable(),
  canPay: z.boolean(),
  restartRequired: z.boolean(),
};

export const unpaidOrderItemSchema = z.object({
  ...summaryShape,
  itemCount: z.number().int(),
  items: z.array(orderSummaryItemSchema).default([]),
});
export type UnpaidOrderItem = z.infer<typeof unpaidOrderItemSchema>;

export const unpaidOrderDetailSchema = z.object({
  ...summaryShape,
  shipToName: z.string().nullable().default(null),
  itemCount: z.number().int(),
  lines: z.array(orderLineSchema),
});
export type UnpaidOrderDetail = z.infer<typeof unpaidOrderDetailSchema>;

export const unpaidOrdersAnswerSchema = z.union([
  z.object({ status: z.literal(UnpaidAnswerStatus.Ok), items: z.array(unpaidOrderItemSchema) }),
  z.object({ status: z.literal(UnpaidAnswerStatus.None) }),
  z.object({ status: z.literal(UnpaidAnswerStatus.Invalid) }),
]);

export const unpaidOrderAnswerSchema = z.union([
  z.object({ status: z.literal(UnpaidAnswerStatus.Ok), order: unpaidOrderDetailSchema }),
  z.object({ status: z.literal(UnpaidAnswerStatus.Paid), publicCode: z.string() }),
  z.object({ status: z.literal(UnpaidAnswerStatus.NotFound) }),
  z.object({ status: z.literal(UnpaidAnswerStatus.None) }),
]);

export const checkoutStatusAnswerSchema = z.union([
  z.object({
    status: z.literal(UnpaidAnswerStatus.Ok),
    checkoutId: z.string().uuid(),
    phase: phaseSchema,
  }),
  z.object({ status: z.literal(UnpaidAnswerStatus.NotFound) }),
  z.object({ status: z.literal(UnpaidAnswerStatus.None) }),
]);

export type UnpaidOrdersOutcome =
  { ok: true; items: UnpaidOrderItem[] } | { ok: false; message: string };
export type UnpaidOrderOutcome =
  | { ok: true; order: UnpaidOrderDetail }
  | { ok: false; paidCode: string }
  | { ok: false; notFound: boolean; message: string };
export type CheckoutStatusOutcome =
  { ok: true; checkoutId: string; phase: z.infer<typeof phaseSchema> } | { ok: false };
