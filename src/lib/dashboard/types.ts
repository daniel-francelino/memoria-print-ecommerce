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

export type WeekKind = "order_due" | "fair" | "fair_task" | "installment" | "purchase_arrival";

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

export type PipelineStatus = "confirmed" | "in_progress" | "ready" | "delivering";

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

export type StartSteps = {
  categories?: boolean;
  products?: boolean;
  variants?: boolean;
  stock?: boolean;
  customers?: boolean;
  sales?: boolean;
};

export const weekKindLabels: Record<WeekKind, string> = {
  order_due: "Entrega",
  fair: "Feira",
  fair_task: "Preparação de feira",
  installment: "Vencimento",
  purchase_arrival: "Chegada de material",
};
