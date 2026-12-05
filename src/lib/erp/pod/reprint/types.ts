import { z } from "zod";
import type { ValueOf } from "@/lib/shared/enums";

export const PodReprintReason = {
  ProductionDefect: "production_defect",
  ShippingDamage: "shipping_damage",
  WrongItem: "wrong_item",
  Other: "other",
} as const;
export type PodReprintReason = ValueOf<typeof PodReprintReason>;

export const PodReprintBearer = {
  GelatoClaim: "gelato_claim",
  Brand: "brand",
  Customer: "customer",
} as const;
export type PodReprintBearer = ValueOf<typeof PodReprintBearer>;

export const podReprintReasonLabels: Record<PodReprintReason, string> = {
  [PodReprintReason.ProductionDefect]: "Defeito de produção",
  [PodReprintReason.ShippingDamage]: "Dano no transporte",
  [PodReprintReason.WrongItem]: "Item errado",
  [PodReprintReason.Other]: "Outro motivo",
};

export const podReprintBearerLabels: Record<PodReprintBearer, string> = {
  [PodReprintBearer.GelatoClaim]: "Gelato (reclamação)",
  [PodReprintBearer.Brand]: "Marca",
  [PodReprintBearer.Customer]: "Cliente",
};

export const podReprintPreviewSchema = z.object({
  eligible: z.boolean(),
  pod_order_id: z.string().uuid().optional(),
  version: z.number().int().positive().optional(),
  reference_id: z.string().min(1).optional(),
  currency: z.string().length(3).optional(),
  estimated_cents: z.number().int().nonnegative().nullable().optional(),
  reprints_used: z.number().int().nonnegative(),
  reprint_limit: z.number().int().nonnegative(),
  blockers: z.array(z.string()),
});

export type PodReprintPreview = {
  eligible: boolean;
  podOrderId: string | null;
  version: number | null;
  referenceId: string | null;
  currency: string | null;
  estimatedCents: number | null;
  used: number;
  limit: number;
  blockers: string[];
};
