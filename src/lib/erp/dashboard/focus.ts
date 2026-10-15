import { z } from "zod";

import type { ValueOf } from "@/lib/shared/enums";
/**
 * Situations the dashboard counts and the lists can be narrowed to. The database defines each one once
 * (`dashboard_focus_ids`), so a card's number is always the total of the list it opens.
 */
export const orderFocusSchema = z.enum(["overdue", "blocked", "approval", "stale"]);
export type OrderFocus = z.infer<typeof orderFocusSchema>;

export const fairFocusSchema = z.enum(["balance", "packing"]);
export type FairFocus = z.infer<typeof fairFocusSchema>;

export const expenseFocusSchema = z.enum(["stale"]);
export type ExpenseFocus = z.infer<typeof expenseFocusSchema>;

export const purchaseFocusSchema = z.enum(["late"]);
export type PurchaseFocus = z.infer<typeof purchaseFocusSchema>;

export const purchaseFocusLabels: Record<PurchaseFocus, string> = {
  late: "Compras com a chegada em atraso",
};

export const orderFocusLabels: Record<OrderFocus, string> = {
  overdue: "Entregas em atraso",
  blocked: "Encomendas bloqueadas",
  approval: "Arte à espera de aprovação",
  stale: "Rascunhos parados há mais de 14 dias",
};

export const fairFocusLabels: Record<FairFocus, string> = {
  balance: "Feiras sem balanço",
  packing: "Preparação por fechar (próximos 14 dias)",
};

export const expenseFocusLabels: Record<ExpenseFocus, string> = {
  stale: "Rascunhos parados há mais de 7 dias",
};

/** Kind understood by `dashboard_focus_ids`. */
export const FocusKind = {
  OrdersOverdue: "orders_overdue",
  OrdersBlocked: "orders_blocked",
  OrdersApproval: "orders_approval",
  OrdersStale: "orders_stale",
  ExpensesStale: "expenses_stale",
  FairsBalance: "fairs_balance",
  FairsPacking: "fairs_packing",
  PurchasesLate: "purchases_late",
} as const;
export type FocusKind = ValueOf<typeof FocusKind>;

type Rpc = {
  rpc: (
    fn: "dashboard_focus_ids",
    args: { p_kind: FocusKind },
  ) => PromiseLike<{ data: unknown; error: { message: string } | null }>;
};

/** Ids of the records in a situation; `null` when the database refused the question. */
export const focusIds = async (supabase: Rpc, kind: FocusKind): Promise<string[] | null> => {
  const { data, error } = await supabase.rpc("dashboard_focus_ids", { p_kind: kind });
  if (error) return null;
  return ((data ?? []) as string[]).slice(0, 500);
};
