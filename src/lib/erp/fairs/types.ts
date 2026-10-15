import type { ValueOf } from "@/lib/shared/enums";

export const FairStatus = {
  Evaluating: "evaluating",
  Applied: "applied",
  Confirmed: "confirmed",
  Held: "held",
  Cancelled: "cancelled",
  Rejected: "rejected",
} as const;
export type FairStatus = ValueOf<typeof FairStatus>;
export const fairStatusLabels: Record<FairStatus, string> = {
  [FairStatus.Evaluating]: "Em avaliação",
  [FairStatus.Applied]: "Candidatura enviada",
  [FairStatus.Confirmed]: "Confirmada",
  [FairStatus.Held]: "Realizada",
  [FairStatus.Cancelled]: "Cancelada",
  [FairStatus.Rejected]: "Recusada",
};

export const FairKind = {
  Fair: "fair",
  Market: "market",
  Other: "other",
} as const;
export type FairKind = ValueOf<typeof FairKind>;
export const fairKindLabels: Record<FairKind, string> = {
  [FairKind.Fair]: "Feira",
  [FairKind.Market]: "Mercado",
  [FairKind.Other]: "Outro",
};

export type FairListItem = {
  id: string;
  name: string;
  edition: string | null;
  seriesName: string | null;
  kind: FairKind;
  venueName: string | null;
  startsOn: string | null;
  endsOn: string | null;
  status: FairStatus;
  archived: boolean;
  balancePending: boolean;
};

export type FairTask = {
  id: string;
  title: string;
  assigneeId: string | null;
  dueDate: string | null;
  done: boolean;
};

export type BudgetItem = {
  id: string;
  category: string;
  description: string | null;
  /** `null` means "still unknown", which is not the same as zero. */
  amountCents: number | null;
};

export type PackingItem = {
  id: string;
  stockItemId: string;
  name: string;
  unit: string;
  variantId: string | null;
  planned: number;
  atFair: number;
  carried: number;
  reinforced: number;
  sold: number;
  customerReturns: number;
  returned: number;
  lost: number;
  isCarried: boolean;
  isReserved: boolean;
};

export type FairEventRow = { id: number; action: string; detail: string | null; createdAt: string };

export type FairDetail = {
  id: string;
  name: string;
  edition: string | null;
  seriesName: string | null;
  kind: FairKind;
  organizer: string | null;
  contact: string | null;
  signupUrl: string | null;
  venueName: string | null;
  address: string | null;
  startsOn: string | null;
  endsOn: string | null;
  applicationDue: string | null;
  setupOn: string | null;
  teardownOn: string | null;
  responsibleId: string | null;
  standSize: string | null;
  power: string | null;
  accessNotes: string | null;
  rules: string | null;
  notes: string | null;
  finalNotes: string | null;
  status: FairStatus;
  cancelReason: string | null;
  balanceClosedAt: string | null;
  archived: boolean;
  version: number;
  tasks: FairTask[];
  /** Only for people with costs.view. */
  budget: BudgetItem[] | null;
  packing: PackingItem[];
  events: FairEventRow[];
};

export type FairBalance =
  | { commercial: false; status: FairStatus }
  | {
      commercial: true;
      status: FairStatus;
      balanceClosedAt: string | null;
      generatedAt: string;
      sales: {
        count: number;
        netCents: number;
        units: number;
        averageCents: number | null;
        duringEventCount: number;
        duringEventCents: number;
        fromOrdersCount: number;
        fromOrdersCents: number;
      };
      openOrders: { count: number; agreedCents: number } | null;
      topItems: { label: string; units: number }[];
      payments: { toCollectCents: number; receivedCents: number } | null;
      profit: {
        costCents: number;
        costState: "definitive" | "estimated" | "pending";
        marginCents: number;
        fairExpensesCents: number | null;
        deliveryExpensesCents: number | null;
        resultCents: number | null;
        provisional: boolean;
      } | null;
      expensesCents: number | null;
    };

export type FairOption = { id: string; name: string; edition: string | null; status: FairStatus };

export const fairTitle = (fair: { name: string; edition: string | null }) =>
  fair.edition ? `${fair.name} — ${fair.edition}` : fair.name;

export const eventLabels: Record<string, string> = {
  created: "Edição criada",
  status: "Estado alterado",
  dates_changed: "Datas alteradas",
  reserved: "Estoque reservado",
  carried: "Quantidades levadas confirmadas",
  returned: "Regresso registrado",
  balance_closed: "Balanço concluído",
  duplicated: "Criada por duplicação",
};

/** Difference that must be zero: carried + customer returns = sold + returned + lost + still at the fair. */
export const packingDifference = (item: PackingItem) =>
  item.carried + item.customerReturns - (item.sold + item.returned + item.lost + item.atFair);
