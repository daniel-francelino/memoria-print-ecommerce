export type ExpenseNature =
  "stock_purchase" | "direct_production" | "general" | "fair" | "sale_delivery";
export const expenseNatureLabels: Record<ExpenseNature, string> = {
  stock_purchase: "Aquisição de stock",
  direct_production: "Produção direta",
  general: "Despesa geral",
  fair: "Feira",
  sale_delivery: "Venda / entrega",
};

export type ExpenseStatus = "draft" | "confirmed" | "voided";
export const expenseStatusLabels: Record<ExpenseStatus, string> = {
  draft: "Rascunho",
  confirmed: "Confirmada",
  voided: "Anulada",
};

export type Settlement = "unpaid" | "partial" | "paid";
export const settlementLabels: Record<Settlement, string> = {
  unpaid: "Por pagar",
  partial: "Parcial",
  paid: "Paga",
};

export type CostComponent = "material" | "external" | "packaging" | "labor" | "other";
export const costComponentLabels: Record<CostComponent, string> = {
  material: "Material",
  external: "Produção externa",
  packaging: "Embalagem",
  labor: "Trabalho",
  other: "Outro",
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

export type ExpenseDetail = Expense & {
  allocations: ExpenseAllocation[];
  payments: ExpensePayment[];
};

export type CostQuality = "missing" | "estimated" | "partial" | "actual";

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
  costCents: number | null;
  marginCents: number;
  provisional: boolean;
};
