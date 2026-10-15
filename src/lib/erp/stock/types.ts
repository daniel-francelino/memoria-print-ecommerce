import type { ValueOf } from "@/lib/shared/enums";
import { formatNumber } from "@/lib/shared/format";

export const StockKind = {
  FinishedProduct: "finished_product",
  Packaging: "packaging",
  Material: "material",
} as const;
export type StockKind = ValueOf<typeof StockKind>;

export const MATERIALS = "materials" as const;

export const StockUnit = {
  Unit: "unit",
  Sheet: "sheet",
  Meter: "meter",
  Milliliter: "milliliter",
} as const;
export type StockUnit = ValueOf<typeof StockUnit>;

export const StockStatus = { Active: "active", Inactive: "inactive" } as const;
export type StockStatus = ValueOf<typeof StockStatus>;

export const MovementKind = {
  Entry: "entry",
  Exit: "exit",
  Adjustment: "adjustment",
  Reversal: "reversal",
} as const;
export type MovementKind = ValueOf<typeof MovementKind>;

export type RegisterableMovementKind = Exclude<MovementKind, typeof MovementKind.Reversal>;

export const StockAvailability = { Low: "low", Empty: "empty", Ok: "ok" } as const;
export type StockAvailability = ValueOf<typeof StockAvailability>;

export const stockKindLabels: Record<StockKind, string> = {
  [StockKind.FinishedProduct]: "Produto acabado",
  [StockKind.Packaging]: "Embalagem",
  [StockKind.Material]: "Material",
};

export const stockUnitLabels: Record<StockUnit, string> = {
  [StockUnit.Unit]: "unidade",
  [StockUnit.Sheet]: "folha",
  [StockUnit.Meter]: "metro",
  [StockUnit.Milliliter]: "mililitro",
};

const unitSuffix: Record<StockUnit, string> = {
  [StockUnit.Unit]: "un.",
  [StockUnit.Sheet]: "folhas",
  [StockUnit.Meter]: "m",
  [StockUnit.Milliliter]: "ml",
};

export const movementKindLabels: Record<MovementKind, string> = {
  [MovementKind.Entry]: "Entrada",
  [MovementKind.Exit]: "Saída",
  [MovementKind.Adjustment]: "Contagem",
  [MovementKind.Reversal]: "Estorno",
};

export const stockStatusLabels: Record<StockStatus, string> = {
  [StockStatus.Active]: "Ativo",
  [StockStatus.Inactive]: "Inativo",
};

export const isWholeUnit = (unit: StockUnit) => unit === StockUnit.Unit || unit === StockUnit.Sheet;

export const formatQuantity = (value: number, unit: StockUnit) =>
  `${formatNumber(value)} ${unitSuffix[unit]}`;

export type StockItem = {
  id: string;
  kind: StockKind;
  variantId: string | null;
  name: string;
  unit: StockUnit;
  minQuantity: number;
  status: StockStatus;
  physical: number;
  reserved: number;
  available: number;
  isLow: boolean;
  isEmpty: boolean;
  tracked: boolean;
  buyFlaggedAt: string | null;
};

export const availabilityLabel = (
  item: Pick<StockItem, "isEmpty" | "isLow" | "status" | "tracked" | "buyFlaggedAt">,
) =>
  item.status === StockStatus.Inactive
    ? "Inativo"
    : !item.tracked
      ? item.buyFlaggedAt
        ? "A comprar"
        : "Sem contagem"
      : item.isEmpty
        ? "Sem disponibilidade"
        : item.isLow
          ? "Estoque baixo"
          : "Disponível";

export type Movement = {
  id: string;
  kind: MovementKind;
  quantity: number;
  countedQuantity: number | null;
  reason: string;
  originType: string | null;
  occurredAt: string;
  createdAt: string;
  isReversed: boolean;
};

export type Reservation = {
  id: string;
  originType: string;
  originId: string;
  quantityInitial: number;
  quantityRemaining: number;
  createdAt: string;
};
