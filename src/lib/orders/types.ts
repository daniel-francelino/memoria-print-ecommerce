import type { ValueOf } from "@/lib/enums";

export const OrderStatus = {
  Draft: "draft",
  Confirmed: "confirmed",
  InProgress: "in_progress",
  Ready: "ready",
  Delivering: "delivering",
  Completed: "completed",
  Cancelled: "cancelled",
} as const;
export type OrderStatus = ValueOf<typeof OrderStatus>;

export const orderStatusLabels: Record<OrderStatus, string> = {
  draft: "Rascunho",
  confirmed: "Confirmada",
  in_progress: "Em execução",
  ready: "Pronta",
  delivering: "Em entrega",
  completed: "Concluída",
  cancelled: "Cancelada",
};

export const Channel = {
  Direct: "direct",
  Fair: "fair",
  Site: "site",
  Social: "social",
  Other: "other",
} as const;
export type Channel = ValueOf<typeof Channel>;
export const channelLabels: Record<Channel, string> = {
  direct: "Direto",
  fair: "Feira",
  site: "Site",
  social: "Redes sociais",
  other: "Outro",
};

export const Priority = {
  Normal: "normal",
  High: "high",
} as const;
export type Priority = ValueOf<typeof Priority>;
export const priorityLabels: Record<Priority, string> = { normal: "Normal", high: "Alta" };

export const DeliveryMethod = {
  Pickup: "pickup",
  Shipping: "shipping",
} as const;
export type DeliveryMethod = ValueOf<typeof DeliveryMethod>;
export const deliveryMethodLabels: Record<DeliveryMethod, string> = {
  pickup: "Recolha",
  shipping: "Envio",
};

export const PaymentTerms = {
  OnDelivery: "on_delivery",
  Deferred: "deferred",
} as const;
export type PaymentTerms = ValueOf<typeof PaymentTerms>;
export const paymentTermsLabels: Record<PaymentTerms, string> = {
  on_delivery: "Pagamento na entrega",
  deferred: "A prazo (acordado)",
};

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
  pending: "Por iniciar",
  briefing: "Briefing",
  creation: "Criação",
  approval: "Aprovação",
  production: "Produção",
  preparation: "Preparação",
};

export const TaskStatus = {
  Todo: "todo",
  Doing: "doing",
  Done: "done",
} as const;
export type TaskStatus = ValueOf<typeof TaskStatus>;
export const taskStatusLabels: Record<TaskStatus, string> = {
  todo: "Por fazer",
  doing: "Em curso",
  done: "Concluída",
};

export type OrderLine = {
  id: string;
  lineNo: number;
  variantId: string;
  sku: string;
  productName: string;
  description: string;
  offer: "authorial" | "custom";
  supply: "stock" | "made_to_order";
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
  supply: "stock" | "made_to_order";
  offer: "authorial" | "custom";
  /** Stock available for lines supplied from stock; `null` when the user cannot see stock. */
  available: number | null;
};

export type Assignee = { id: string; name: string };

/** Quantities still to be handled on a line (what was not cancelled). */
export const activeQuantity = (line: Pick<OrderLine, "quantity" | "cancelled">) =>
  line.quantity - line.cancelled;

export const lineTotalCents = (
  line: Pick<OrderLine, "quantity" | "unitPriceCents" | "discountCents">,
) => line.quantity * line.unitPriceCents - line.discountCents;

/** Delivery indicator, separate from the work and from payment. */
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
  status === "confirmed" ||
  status === "in_progress" ||
  status === "ready" ||
  status === "delivering";
