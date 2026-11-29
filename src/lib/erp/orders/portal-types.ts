import type { DeliveryMethod, OrderChargeLine, OrderStatus } from "@/lib/erp/orders/types";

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
  money: {
    totalCents: number;
    currency: string;
    charges: OrderChargeLine[];
    depositCents: number;
    receivedCents: number;
    toCollectCents: number;
  } | null;
};

export type PortalResult =
  { state: "ok"; order: PortalOrder } | { state: "password_required" | "locked" | "unavailable" };

export type PortalUnlockResult = {
  state: "ok" | "wrong" | "locked" | "unavailable";
};

export type OrderPortalLink = {
  id: string;
  token: string;
  password: string;
  showPrices: boolean;
  createdAt: string;
  lastAccessedAt: string | null;
};

export const portalUrlOf = (origin: string, token: string) => `${origin}/o/${token}`;

export const portalDeliveryLabels: Record<DeliveryMethod, string> = {
  pickup: "Retirada",
  shipping: "Envio",
};
