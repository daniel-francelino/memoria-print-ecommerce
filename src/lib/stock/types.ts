export type StockKind = "finished_product" | "packaging" | "material";
export type StockUnit = "unit" | "sheet" | "meter" | "milliliter";
export type StockStatus = "active" | "inactive";
export type MovementKind = "entry" | "exit" | "adjustment" | "reversal";

export const stockKindLabels: Record<StockKind, string> = {
  finished_product: "Produto acabado",
  packaging: "Embalagem",
  material: "Material",
};

export const stockUnitLabels: Record<StockUnit, string> = {
  unit: "unidade",
  sheet: "folha",
  meter: "metro",
  milliliter: "mililitro",
};

const unitSuffix: Record<StockUnit, string> = {
  unit: "un.",
  sheet: "folhas",
  meter: "m",
  milliliter: "ml",
};

export const movementKindLabels: Record<MovementKind, string> = {
  entry: "Entrada",
  exit: "Saída",
  adjustment: "Contagem",
  reversal: "Estorno",
};

export const stockStatusLabels: Record<StockStatus, string> = {
  active: "Ativo",
  inactive: "Inativo",
};

/** Whole units and sheets; meters and milliliters take up to three decimals. */
export const isWholeUnit = (unit: StockUnit) => unit === "unit" || unit === "sheet";

const numberFormat = new Intl.NumberFormat("pt-PT", { maximumFractionDigits: 3 });
export const formatQuantity = (value: number, unit: StockUnit) =>
  `${numberFormat.format(value)} ${unitSuffix[unit]}`;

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
  /** Quantities are counted; `false` for what is only bought (business cards, tape…). */
  tracked: boolean;
  /** Someone said "I need to buy this". */
  buyFlaggedAt: string | null;
};

/** Availability as text (never only a colour). */
export const availabilityLabel = (
  item: Pick<StockItem, "isEmpty" | "isLow" | "status" | "tracked" | "buyFlaggedAt">,
) =>
  item.status === "inactive"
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
  /** Signed: positive adds to the stock, negative takes from it. */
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
