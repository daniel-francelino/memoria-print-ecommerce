import { Offer, offerLabels } from "@/lib/shared/enums";
import type { ValueOf } from "@/lib/shared/enums";

export const AttributeTarget = {
  Attribute: "attribute",
  Option: "option",
} as const;
export type AttributeTarget = ValueOf<typeof AttributeTarget>;

export { Offer, offerLabels };

export const ActiveStatus = {
  Active: "active",
  Inactive: "inactive",
} as const;
export type ActiveStatus = ValueOf<typeof ActiveStatus>;
export const CollectionStatus = {
  Draft: "draft",
  Active: "active",
  Archived: "archived",
} as const;
export type CollectionStatus = ValueOf<typeof CollectionStatus>;
export const ProductStatus = {
  Draft: "draft",
  Active: "active",
  Archived: "archived",
} as const;
export type ProductStatus = ValueOf<typeof ProductStatus>;
export const Supply = {
  Stock: "stock",
  MadeToOrder: "made_to_order",
  External: "external",
} as const;
export type Supply = ValueOf<typeof Supply>;

export const activeStatusLabels: Record<ActiveStatus, string> = {
  [ActiveStatus.Active]: "Ativa",
  [ActiveStatus.Inactive]: "Inativa",
};
export const collectionStatusLabels: Record<CollectionStatus, string> = {
  [CollectionStatus.Draft]: "Rascunho",
  [CollectionStatus.Active]: "Ativa",
  [CollectionStatus.Archived]: "Arquivada",
};
export const productStatusLabels: Record<ProductStatus, string> = {
  [ProductStatus.Draft]: "Rascunho",
  [ProductStatus.Active]: "Ativo",
  [ProductStatus.Archived]: "Arquivado",
};
export const supplyLabels: Record<Supply, string> = {
  [Supply.Stock]: "Em estoque",
  [Supply.MadeToOrder]: "Por encomenda",
  [Supply.External]: "Produção externa",
};

export type Category = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  status: ActiveStatus;
  attributeCount: number;
  productCount: number | null;
};

export type AttributeOption = {
  id: string;
  attributeId: string;
  name: string;
  shortCode: string | null;
  swatch: string | null;
  status: ActiveStatus;
};

export type Attribute = {
  id: string;
  categoryId: string;
  name: string;
  required: boolean;
  status: ActiveStatus;
  options: AttributeOption[];
};

export type CategoryDetail = Omit<Category, "attributeCount"> & { attributes: Attribute[] };

export type Collection = {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  launchDate: string | null;
  status: CollectionStatus;
  productCount: number | null;
};

export type ProductRef = { id: string; name: string };

export type ProductLink = ProductRef & { status: string };

export type Product = {
  id: string;
  name: string;
  artCode: string;
  description: string | null;
  customizationNotes: string | null;
  requiresArtApproval: boolean;
  offer: Offer;
  status: ProductStatus;
  category: ProductLink | null;
  collection: ProductLink | null;
  attributeIds: string[];
};

export type ProductListItem = Product & {
  variantCount: number | null;
  priceRange: { min: number; max: number } | null;
};

export type CategoryAttribute = {
  id: string;
  name: string;
  required: boolean;
  optionCount: number;
};

export type Variant = {
  id: string;
  productId: string;
  productName: string;
  productStatus: ProductStatus;
  sku: string;
  label: string;
  optionIds: string[];
  priceCents: number;
  costCents?: number | null;
  supply: Supply;
  leadTimeDays: number | null;
  status: ActiveStatus;
  version: number;
};

export type VariantAttribute = {
  id: string;
  name: string;
  required: boolean;
  options: { id: string; name: string; shortCode: string | null; status: ActiveStatus }[];
};

export type VariantChange = {
  id: number;
  field: string;
  oldValue: string | null;
  newValue: string | null;
  changedAt: string;
};
