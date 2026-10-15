import type { DeliveryMethod, OrderStatus } from "@/lib/erp/orders/types";

/** The step of an item as the customer reads it, in the order they happen. */
export const PortalStep = {
  Received: "received",
  Briefing: "briefing",
  Creation: "creation",
  Approval: "approval",
  Production: "production",
  Preparation: "preparation",
  Delivering: "delivering",
  Delivered: "delivered",
} as const;
export type PortalStep = (typeof PortalStep)[keyof typeof PortalStep];

export const portalStepOrder: PortalStep[] = Object.values(PortalStep);

/** What the customer reads for each step of one item. */
export const portalStepText: Record<PortalStep, string> = {
  [PortalStep.Received]: "Recebemos o seu pedido.",
  [PortalStep.Briefing]: "Recebemos o seu pedido e vamos entender o que você imagina.",
  [PortalStep.Creation]: "Estamos criando a sua arte.",
  [PortalStep.Approval]: "A arte está pronta para você conferir.",
  [PortalStep.Production]: "Estamos produzindo.",
  [PortalStep.Preparation]: "Está quase: estamos embalando.",
  [PortalStep.Delivering]: "A caminho.",
  [PortalStep.Delivered]: "Entregue. Obrigada por levar um pedaço de memória com você.",
};

/** The overall progress shown on the timeline: four steps the customer understands. */
export const portalPhases = [
  { key: "received", label: "Pedido recebido" },
  { key: "creating", label: "Criando a arte" },
  { key: "producing", label: "Produzindo" },
  { key: "delivering", label: "A caminho" },
  { key: "delivered", label: "Entregue" },
] as const;
export type PortalPhaseKey = (typeof portalPhases)[number]["key"];

export const phaseOfStep: Record<PortalStep, PortalPhaseKey> = {
  [PortalStep.Received]: "received",
  [PortalStep.Briefing]: "received",
  [PortalStep.Creation]: "creating",
  [PortalStep.Approval]: "creating",
  [PortalStep.Production]: "producing",
  [PortalStep.Preparation]: "producing",
  [PortalStep.Delivering]: "delivering",
  [PortalStep.Delivered]: "delivered",
};

export type PortalLine = {
  lineNo: number;
  name: string;
  description: string;
  quantity: number;
  step: PortalStep;
  /** `null` when the link hides prices. */
  totalCents: number | null;
};

export type PortalOrder = {
  number: string;
  status: OrderStatus;
  firstName: string | null;
  createdAt: string;
  dueDate: string | null;
  deliveryMethod: DeliveryMethod;
  lines: PortalLine[];
  fulfillments: {
    method: DeliveryMethod;
    shippedAt: string;
    tracking: string | null;
    receivedAt: string | null;
  }[];
  /** `null` when the link hides prices. */
  money: {
    totalCents: number;
    depositCents: number;
    receivedCents: number;
    toCollectCents: number;
  } | null;
};

export type PortalResult =
  { state: "ok"; order: PortalOrder } | { state: "password_required" | "locked" | "unavailable" };

/** The answer to the password the customer typed. */
export type PortalUnlockResult = {
  state: "ok" | "wrong" | "locked" | "unavailable";
};

/** The link of an order as the team sees it. */
export type OrderPortalLink = {
  id: string;
  token: string;
  /** The password the customer types to open the page; the team can read and change it. */
  password: string;
  showPrices: boolean;
  createdAt: string;
  lastAccessedAt: string | null;
};

export const portalUrlOf = (origin: string, token: string) => `${origin}/o/${token}`;

/** The way the order reaches the customer, as the customer reads it. */
export const portalDeliveryLabels: Record<DeliveryMethod, string> = {
  pickup: "Retirada",
  shipping: "Envio",
};
