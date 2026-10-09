import type { SaleCatalogVariant, SaleVariantOption } from "./types";

/** A row of `search_sale_variants` / `search_fair_variants`. */
export const toSaleCatalogVariant = (row: Record<string, unknown>): SaleCatalogVariant => ({
  id: row["id"] as string,
  sku: row["sku"] as string,
  productId: row["product_id"] as string,
  productName: row["product_name"] as string,
  label: row["label"] as string,
  priceCents: Number(row["price_cents"] ?? 0),
  available: Number(row["available"] ?? 0),
  categoryId: row["category_id"] as string,
  categoryName: row["category_name"] as string,
  collectionId: (row["collection_id"] as string | null) ?? null,
  collectionName: (row["collection_name"] as string | null) ?? null,
  options: (row["options"] ?? []) as SaleVariantOption[],
});
