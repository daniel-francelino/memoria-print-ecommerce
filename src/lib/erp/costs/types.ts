import type { ValueOf } from "@/lib/shared/enums";

export const ExpenseNature = {
  StockPurchase: "stock_purchase",
  DirectProduction: "direct_production",
  General: "general",
  Fair: "fair",
  SaleDelivery: "sale_delivery",
} as const;
export type ExpenseNature = ValueOf<typeof ExpenseNature>;
export const expenseNatureLabels: Record<ExpenseNature, string> = {
  [ExpenseNature.StockPurchase]: "Aquisição de estoque",
  [ExpenseNature.DirectProduction]: "Produção direta",
  [ExpenseNature.General]: "Despesa geral",
  [ExpenseNature.Fair]: "Feira",
  [ExpenseNature.SaleDelivery]: "Venda / entrega",
};

export const ExpenseStatus = {
  Draft: "draft",
  Confirmed: "confirmed",
  Voided: "voided",
} as const;
export type ExpenseStatus = ValueOf<typeof ExpenseStatus>;
export const expenseStatusLabels: Record<ExpenseStatus, string> = {
  [ExpenseStatus.Draft]: "Rascunho",
  [ExpenseStatus.Confirmed]: "Confirmada",
  [ExpenseStatus.Voided]: "Anulada",
};

export const Settlement = {
  Unpaid: "unpaid",
  Partial: "partial",
  Paid: "paid",
} as const;
export type Settlement = ValueOf<typeof Settlement>;
export const settlementLabels: Record<Settlement, string> = {
  [Settlement.Unpaid]: "Por pagar",
  [Settlement.Partial]: "Parcial",
  [Settlement.Paid]: "Paga",
};

export const CostComponent = {
  Material: "material",
  External: "external",
  Packaging: "packaging",
  Labor: "labor",
  Other: "other",
} as const;
export type CostComponent = ValueOf<typeof CostComponent>;
export const costComponentLabels: Record<CostComponent, string> = {
  [CostComponent.Material]: "Material",
  [CostComponent.External]: "Produção externa",
  [CostComponent.Packaging]: "Embalagem",
  [CostComponent.Labor]: "Trabalho",
  [CostComponent.Other]: "Outro",
};

export type Expense = {
  id: string;
  description: string;
  nature: ExpenseNature;
  categoryId: string | null;
  categoryName: string | null;
  amountCents: number;
  occurredOn: string;
  dueOn: string | null;
  supplier: string | null;
  supplierId: string | null;
  reference: string | null;
  status: ExpenseStatus;
  voidReason: string | null;
  paidCents: number;
  settlement: Settlement;
};

export type ExpenseAllocation = {
  id: string;
  amountCents: number;
  nature: ExpenseNature;
  component: CostComponent | null;
  orderId: string | null;
  orderNumber: string | null;
  orderItemId: string | null;
  saleId: string | null;
  fairId: string | null;
  targetLabel: string | null;
};

export type ExpensePayment = {
  id: string;
  kind: "payment" | "refund";
  amountCents: number;
  method: "cash" | "mbway" | "transfer" | "card" | "other";
  paidOn: string;
  reason: string | null;
};

export type ExpenseInstallment = {
  id: string;
  number: number;
  amountCents: number;
  dueOn: string;
  paymentId: string | null;
  paidOn: string | null;
};

export type ExpenseDetail = Expense & {
  allocations: ExpenseAllocation[];
  installments: ExpenseInstallment[];
  payments: ExpensePayment[];
};

export const CostQuality = {
  Missing: "missing",
  Estimated: "estimated",
  Partial: "partial",
  Actual: "actual",
} as const;
export type CostQuality = ValueOf<typeof CostQuality>;

export type OrderCostSummary = {
  orderId: string;
  number: string;
  status: string;
  customerName: string | null;
  estimatedCents: number | null;
  estimateIncomplete: boolean;
  actualCents: number;
  effectiveCents: number | null;
  lines: number;
  closedLines: number;
  quality: CostQuality;
};

export type CostEntry = {
  id: string;
  component: CostComponent;
  amountCents: number | null;
  quantity: number | null;
  note: string | null;
  fromStock: boolean;
};

export type OrderLineCost = {
  itemId: string;
  variantId: string;
  lineNo: number;
  description: string;
  quantity: number;
  estimatedCents: number | null;
  actualCents: number;
  effectiveCents: number | null;
  pendingEntries: number;
  closed: boolean;
  quality: CostQuality;
  entries: CostEntry[];
};

export type MaterialOption = { id: string; name: string; unit: string; costCents: number | null };

export type SaleMarginRow = {
  saleId: string;
  number: string;
  saleDate: string;
  channel: string;
  netCents: number;
  currency: string;
  costCents: number | null;
  marginCents: number | null;
  provisional: boolean;
};
