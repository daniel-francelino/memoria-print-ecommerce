import type { ValueOf } from "@/lib/shared/enums";

/** Counters of what needs attention. A missing key means the person cannot see that module. */
export type Attention = {
  ordersOverdue?: number;
  ordersBlocked?: number;
  ordersApproval?: number;
  ordersStale?: number;
  receivablesOverdue?: number;
  refundsPending?: number;
  stockLow?: number;
  stockEmpty?: number;
  fairsBalance?: number;
  fairsPacking?: number;
  expensesStale?: number;
  purchaseNeeds?: number;
  purchasesLate?: number;
  generatedAt: string;
};

export const WeekKind = {
  OrderDue: "order_due",
  Fair: "fair",
  FairTask: "fair_task",
  Installment: "installment",
  PurchaseArrival: "purchase_arrival",
} as const;
export type WeekKind = ValueOf<typeof WeekKind>;

export type WeekItem = {
  kind: WeekKind;
  refId: string;
  title: string;
  subtitle: string | null;
  onDate: string;
  overdue: boolean;
  link: string;
};

export type Week = { items: WeekItem[]; total: number; generatedAt: string };

export const PipelineStatus = {
  Confirmed: "confirmed",
  InProgress: "in_progress",
  Ready: "ready",
  Delivering: "delivering",
} as const;
export type PipelineStatus = ValueOf<typeof PipelineStatus>;

export type Pipeline = {
  /** Open orders by state; absent without orders.view. */
  orders?: Partial<Record<PipelineStatus, number>>;
  /** Fair on or next; `null` when there is none, absent without fairs.view. */
  fair?: {
    id: string;
    name: string;
    edition: string | null;
    venueName: string | null;
    startsOn: string;
    endsOn: string | null;
    ongoing: boolean;
  } | null;
};

export const weekKindLabels: Record<WeekKind, string> = {
  [WeekKind.OrderDue]: "Entrega",
  [WeekKind.Fair]: "Feira",
  [WeekKind.FairTask]: "Preparação de feira",
  [WeekKind.Installment]: "Vencimento",
  [WeekKind.PurchaseArrival]: "Chegada de material",
};
