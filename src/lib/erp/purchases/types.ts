import type { ValueOf } from "@/lib/shared/enums";

export const SupplierKind = {
  Printer: "printer",
  Stationery: "stationery",
  Textile: "textile",
  Packaging: "packaging",
  Online: "online",
  Other: "other",
} as const;
export type SupplierKind = ValueOf<typeof SupplierKind>;
export const supplierKindLabels: Record<SupplierKind, string> = {
  [SupplierKind.Printer]: "Gráfica",
  [SupplierKind.Stationery]: "Papelaria",
  [SupplierKind.Textile]: "Têxtil",
  [SupplierKind.Packaging]: "Embalagens",
  [SupplierKind.Online]: "Loja online",
  [SupplierKind.Other]: "Outro",
};

export const SupplierStatus = {
  Active: "active",
  Inactive: "inactive",
} as const;
export type SupplierStatus = ValueOf<typeof SupplierStatus>;
export const supplierStatusLabels: Record<SupplierStatus, string> = {
  [SupplierStatus.Active]: "Ativo",
  [SupplierStatus.Inactive]: "Inativo",
};

export type Supplier = {
  id: string;
  name: string;
  kind: SupplierKind;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  address: string | null;
  website: string | null;
  taxId: string | null;
  leadTimeDays: number | null;
  minOrderCents: number | null;
  freeShippingCents: number | null;
  paymentTermsDays: number | null;
  notes: string | null;
  status: SupplierStatus;
  createdAt: string;
};

export type SupplierListItem = Pick<
  Supplier,
  "id" | "name" | "kind" | "email" | "phone" | "leadTimeDays" | "status"
> & { openPurchases: number };

export type SupplierOption = { id: string; name: string; leadTimeDays: number | null };

/** What a supplier sells, as a stock item when there is one. */
export type SupplierItem = {
  id: string;
  supplierId: string;
  supplierName: string | null;
  stockItemId: string | null;
  stockItemName: string | null;
  name: string;
  code: string | null;
  url: string | null;
  unitLabel: string;
  /** Stock units in one purchase unit. */
  unitFactor: number;
  priceCents: number | null;
  lastPriceCents: number | null;
  lastPaidOn: string | null;
  minOrderQty: number | null;
  leadTimeDays: number | null;
  preferred: boolean;
  status: SupplierStatus;
};

/** A material or packaging item that can be bought, with every supplier that sells it. */
export type PurchasableItem = {
  id: string;
  name: string;
  kind: "material" | "packaging";
  unit: string;
  tracked: boolean;
  suppliers: SupplierItem[];
};

export const PurchaseState = {
  Draft: "draft",
  Ordered: "ordered",
  Partial: "partial",
  Received: "received",
  Cancelled: "cancelled",
} as const;
export type PurchaseState = ValueOf<typeof PurchaseState>;
export const purchaseStateLabels: Record<PurchaseState, string> = {
  [PurchaseState.Draft]: "Rascunho",
  [PurchaseState.Ordered]: "Pedida",
  [PurchaseState.Partial]: "Parcialmente recebida",
  [PurchaseState.Received]: "Recebida",
  [PurchaseState.Cancelled]: "Cancelada",
};

export const PlacedVia = {
  Shop: "shop",
  Phone: "phone",
  Email: "email",
  Online: "online",
  Other: "other",
} as const;
export type PlacedVia = ValueOf<typeof PlacedVia>;
export const placedViaLabels: Record<PlacedVia, string> = {
  [PlacedVia.Shop]: "Na loja",
  [PlacedVia.Phone]: "Telefone",
  [PlacedVia.Email]: "Email",
  [PlacedVia.Online]: "Online",
  [PlacedVia.Other]: "Outro",
};

export type PurchaseListItem = {
  id: string;
  number: string;
  supplierId: string;
  supplierName: string;
  state: PurchaseState;
  orderedOn: string | null;
  expectedOn: string | null;
  overdue: boolean;
  lineCount: number;
  openLines: number;
  totalCents: number;
};

export type PurchaseLine = {
  id: string;
  lineNo: number;
  stockItemId: string | null;
  stockItemName: string | null;
  tracked: boolean;
  supplierItemId: string | null;
  description: string;
  unitLabel: string;
  unitFactor: number;
  quantity: number;
  unitPriceCents: number | null;
  received: number;
  cancelled: number;
};

export type PurchaseReceipt = {
  id: string;
  receivedOn: string;
  note: string | null;
  reversed: boolean;
  reverseReason: string | null;
  lines: { lineId: string; description: string; quantity: number; unitPriceCents: number | null }[];
};

export type PurchaseInvoice = {
  id: string;
  description: string;
  status: "draft" | "confirmed" | "voided";
  amountCents: number;
};

export type PurchaseDetail = PurchaseListItem & {
  placedVia: PlacedVia | null;
  supplierRef: string | null;
  shippingCents: number;
  notes: string | null;
  cancelReason: string | null;
  version: number;
  lines: PurchaseLine[];
  receipts: PurchaseReceipt[];
  invoices: PurchaseInvoice[];
};

/** What still has to be bought, from the stock and from the "I need to buy this" flags. */
export type Need = {
  itemId: string;
  name: string;
  kind: "material" | "packaging";
  unit: string;
  minQuantity: number;
  tracked: boolean;
  available: number | null;
  incoming: number;
  shortage: number;
  flaggedAt: string | null;
  supplierId: string | null;
  supplierName: string | null;
  supplierItemId: string | null;
  supplierItemName: string | null;
  unitLabel: string;
  unitFactor: number;
  priceCents: number | null;
  /** Purchase units to ask for. */
  suggested: number;
};

/** The line of the purchase form. */
export type LineDraft = {
  key: string;
  stockItemId: string | null;
  supplierItemId: string | null;
  description: string;
  unitLabel: string;
  unitFactor: string;
  quantity: string;
  price: string;
};

export const purchaseStateOf = (status: string, effective: string): PurchaseState =>
  (status === "ordered" ? effective : status) as PurchaseState;
