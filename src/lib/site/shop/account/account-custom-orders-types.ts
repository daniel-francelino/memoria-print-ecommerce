import { z } from "zod";

export const ACCOUNT_CUSTOM_ORDERS_ERROR_MESSAGE =
  "Não foi possível carregar os pedidos personalizados. Tente novamente.";

export const AccountCustomOrdersStatus = { Ok: "ok", None: "none" } as const;

export const AccountCustomOrdersFailure = {
  ListFailed: "account_custom_orders_list_failed",
  RateLimited: "account_custom_orders_rate_limited",
} as const;

export const customOrderSummarySchema = z
  .object({
    number: z.string(),
    status: z.string(),
    createdAt: z.string(),
    dueDate: z.string().nullable(),
    awaitingApproval: z.boolean(),
    hasPortalLink: z.boolean(),
  })
  .strict();
export type CustomOrderSummary = z.infer<typeof customOrderSummarySchema>;

export const accountCustomOrdersAnswerSchema = z.union([
  z.object({
    status: z.literal(AccountCustomOrdersStatus.Ok),
    items: z.array(customOrderSummarySchema),
  }),
  z.object({ status: z.literal(AccountCustomOrdersStatus.None) }),
]);

export type AccountCustomOrdersOutcome =
  { ok: true; items: CustomOrderSummary[] } | { ok: false; message: string };
