import type { Offer, Supply } from "@/lib/erp/catalog/types";
import type { ValueOf } from "@/lib/shared/enums";

export const OrderStatus = {
  Draft: "draft",
  Confirmed: "confirmed",
  InProgress: "in_progress",
  Ready: "ready",
  Delivering: "delivering",
  Completed: "completed",
  Cancelled: "cancelled",
  AwaitingPayment: "awaiting_payment",
  Expired: "expired",
  Failed: "failed",
} as const;
export type OrderStatus = ValueOf<typeof OrderStatus>;

export const orderStatusLabels: Record<OrderStatus, string> = {
  [OrderStatus.Draft]: "Rascunho",
  [OrderStatus.Confirmed]: "Confirmada",
  [OrderStatus.InProgress]: "Em execução",
  [OrderStatus.Ready]: "Pronta",
  [OrderStatus.Delivering]: "Em entrega",
  [OrderStatus.Completed]: "Concluída",
  [OrderStatus.Cancelled]: "Cancelada",
  [OrderStatus.AwaitingPayment]: "Aguardando pagamento",
  [OrderStatus.Expired]: "Expirada",
  [OrderStatus.Failed]: "Falhou",
};

export const UNPAID_ORDER_STATUSES: readonly OrderStatus[] = [
  OrderStatus.AwaitingPayment,
  OrderStatus.Expired,
  OrderStatus.Failed,
];

export const isUnpaidOrderStatus = (status: string): boolean =>
  (UNPAID_ORDER_STATUSES as readonly string[]).includes(status);

export const unpaidOrderStatusesFilter = (...extra: OrderStatus[]): string =>
  `(${[...extra, ...UNPAID_ORDER_STATUSES].join(",")})`;

export const Channel = {
  Direct: "direct",
  Fair: "fair",
  Site: "site",
  Social: "social",
  Other: "other",
} as const;
export type Channel = ValueOf<typeof Channel>;
export const channelLabels: Record<Channel, string> = {
  [Channel.Direct]: "Direto",
  [Channel.Fair]: "Feira",
  [Channel.Site]: "Site",
  [Channel.Social]: "Redes sociais",
  [Channel.Other]: "Outro",
};

export const Priority = {
  Normal: "normal",
  High: "high",
} as const;
export type Priority = ValueOf<typeof Priority>;
export const priorityLabels: Record<Priority, string> = {
  [Priority.Normal]: "Normal",
  [Priority.High]: "Alta",
};

export const DeliveryMethod = {
  Pickup: "pickup",
  Shipping: "shipping",
} as const;
export type DeliveryMethod = ValueOf<typeof DeliveryMethod>;
export const deliveryMethodLabels: Record<DeliveryMethod, string> = {
  [DeliveryMethod.Pickup]: "Recolha",
  [DeliveryMethod.Shipping]: "Envio",
};

export const PaymentTerms = {
  OnDelivery: "on_delivery",
  Deferred: "deferred",
  Prepaid: "prepaid",
} as const;
export type PaymentTerms = ValueOf<typeof PaymentTerms>;
export const paymentTermsLabels: Record<PaymentTerms, string> = {
  [PaymentTerms.OnDelivery]: "Pagamento na entrega",
  [PaymentTerms.Deferred]: "A prazo (acordado)",
  [PaymentTerms.Prepaid]: "Pago antecipadamente",
};
export const staffPaymentTermsLabels = {
  [PaymentTerms.OnDelivery]: paymentTermsLabels[PaymentTerms.OnDelivery],
  [PaymentTerms.Deferred]: paymentTermsLabels[PaymentTerms.Deferred],
};

export const ChargeKind = {
  Shipping: "shipping",
  Tax: "tax",
  Duty: "duty",
} as const;
export type ChargeKind = ValueOf<typeof ChargeKind>;
export const chargeKindLabels: Record<ChargeKind, string> = {
  [ChargeKind.Shipping]: "Frete",
  [ChargeKind.Tax]: "Imposto",
  [ChargeKind.Duty]: "Taxa",
};
export type OrderChargeLine = { kind: ChargeKind; amountCents: number };

export const Stage = {
  Pending: "pending",
  Briefing: "briefing",
  Creation: "creation",
  Approval: "approval",
  Production: "production",
  Preparation: "preparation",
} as const;
export type Stage = ValueOf<typeof Stage>;
export const stageLabels: Record<Stage, string> = {
  [Stage.Pending]: "Por iniciar",
  [Stage.Briefing]: "Briefing",
  [Stage.Creation]: "Criação",
  [Stage.Approval]: "Aprovação",
  [Stage.Production]: "Produção",
  [Stage.Preparation]: "Preparação",
};

export const TaskStatus = {
  Todo: "todo",
  Doing: "doing",
  Done: "done",
} as const;
export type TaskStatus = ValueOf<typeof TaskStatus>;
export const taskStatusLabels: Record<TaskStatus, string> = {
  [TaskStatus.Todo]: "Por fazer",
  [TaskStatus.Doing]: "Em andamento",
  [TaskStatus.Done]: "Concluída",
};

export type OrderLine = {
  id: string;
  lineNo: number;
  variantId: string;
  sku: string;
  productName: string;
  description: string;
  offer: Offer;
  supply: Supply;
  leadTimeDays: number | null;
  unitPriceCents: number;
  discountCents: number;
  quantity: number;
  prepared: number;
  shipped: number;
  delivered: number;
  cancelled: number;
  briefing: string | null;
  personalization: string | null;
  stage: Stage;
  approvedAt: string | null;
  artApproval: boolean;
};

export type OrderTask = {
  id: string;
  lineId: string | null;
  title: string;
  assigneeName: string | null;
  dueDate: string | null;
  status: TaskStatus;
};

export type Fulfillment = {
  id: string;
  method: DeliveryMethod;
  tracking: string | null;
  shippedAt: string;
  receivedAt: string | null;
  items: { lineNo: number; description: string; quantity: number }[];
};

export type LogEntry = {
  id: number;
  action: string;
  fromStatus: string | null;
  toStatus: string | null;
  reason: string | null;
  createdAt: string;
};

export type Address = {
  recipient?: string;
  line1?: string;
  line2?: string | null;
  postalCode?: string;
  city?: string;
  country?: string;
};

export type OrderDetail = {
  id: string;
  number: string;
  publicCode: string;
  status: OrderStatus;
  version: number;
  customer: { id: string; name: string } | null;
  channel: Channel;
  responsibleId: string | null;
  responsibleName: string | null;
  priority: Priority;
  dueDate: string | null;
  depositCents: number;
  paymentTerms: PaymentTerms | null;
  deliveryMethod: DeliveryMethod;
  deliveryAddress: Address | null;
  notes: string | null;
  blockedReason: string | null;
  cancelReason: string | null;
  confirmedAt: string | null;
  completedAt: string | null;
  createdAt: string;
  lines: OrderLine[];
  tasks: OrderTask[];
  fulfillments: Fulfillment[];
  log: LogEntry[];
  agreedCents: number;
  currentCents: number;
  currency: string;
};

export type OrderListItem = {
  id: string;
  number: string;
  status: OrderStatus;
  customerName: string | null;
  dueDate: string | null;
  priority: Priority;
  channel: Channel;
  responsibleName: string | null;
  blockedReason: string | null;
  totalCents: number;
  currency: string;
  quantity: number;
  prepared: number;
  delivered: number;
};

export type VariantChoice = {
  id: string;
  sku: string;
  productName: string;
  label: string;
  priceCents: number;
  supply: Supply;
  offer: Offer;
  available: number | null;
};

export type Assignee = { id: string; name: string };

export const activeQuantity = (line: Pick<OrderLine, "quantity" | "cancelled">) =>
  line.quantity - line.cancelled;

export const lineTotalCents = (
  line: Pick<OrderLine, "quantity" | "unitPriceCents" | "discountCents">,
) => line.quantity * line.unitPriceCents - line.discountCents;

export const deliveryState = (lines: OrderLine[]) => {
  const active = lines.reduce((sum, line) => sum + activeQuantity(line), 0);
  const shipped = lines.reduce((sum, line) => sum + line.shipped, 0);
  const delivered = lines.reduce((sum, line) => sum + line.delivered, 0);

  if (active > 0 && delivered === active) return "Completa";
  if (shipped > delivered) return "Em transporte";
  if (delivered > 0) return "Parcial";
  return "Nenhuma";
};

export const isOpen = (status: OrderStatus) =>
  status === OrderStatus.Confirmed ||
  status === OrderStatus.InProgress ||
  status === OrderStatus.Ready ||
  status === OrderStatus.Delivering;
