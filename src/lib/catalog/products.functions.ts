import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/auth/server-guards";
import { cleanSearch, denied, fail, rangeOf, type Page, type Result } from "@/lib/server-utils";

import {
  idSchema,
  listProductsSchema,
  productFormSchema,
  setProductStatusSchema,
  updateProductSchema,
} from "./schemas";
import type { Offer, Product, ProductListItem, ProductRef, ProductStatus } from "./types";

const countOf = (value: unknown) => {
  const first = Array.isArray(value) ? (value[0] as { count?: number } | undefined) : undefined;
  return first?.count ?? 0;
};

const ref = (value: unknown): ProductRef | null => {
  const row = (Array.isArray(value) ? value[0] : value) as { id: string; name: string } | null;
  return row ? { id: row.id, name: row.name } : null;
};

const SELECT =
  "id, name, description, customization_notes, offer, status, product_categories(id, name), collections(id, name)";

const toProduct = (row: Record<string, unknown>): Product => ({
  id: row["id"] as string,
  name: row["name"] as string,
  description: row["description"] as string | null,
  customizationNotes: row["customization_notes"] as string | null,
  offer: row["offer"] as Offer,
  status: row["status"] as ProductStatus,
  category: ref(row["product_categories"]),
  collection: ref(row["collections"]),
});

export const listProducts = createServerFn({ method: "GET" })
  .validator(listProductsSchema)
  .handler(async ({ data }): Promise<Result<Page<ProductListItem>>> => {
    const caller = await requireActionServer("products.view");
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("products")
      .select(`${SELECT}, product_variants(count)`, { count: "exact" })
      .order("name")
      .order("id")
      .range(from, to);

    if (data.status !== "all") query = query.eq("status", data.status);
    if (data.categoryId) query = query.eq("category_id", data.categoryId);
    const search = cleanSearch(data.search);
    if (search) query = query.ilike("name", `%${search}%`);

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar os produtos.");

    const seeVariants =
      (await caller.supabase.rpc("has_action", { p_action: "variants.view" })).data === true;

    return {
      ok: true,
      total: count ?? 0,
      rows: rows.map((row) => ({
        ...toProduct(row),
        variantCount: seeVariants ? countOf(row.product_variants) : null,
      })),
    };
  });

/** Active categories and collections, for the product form selectors. */
export const listProductFormOptions = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ categories: ProductRef[]; collections: ProductRef[] }>> => {
    const caller = await requireActionServer("products.view");
    if (!caller) return denied;

    const [categories, collections] = await Promise.all([
      caller.supabase
        .from("product_categories")
        .select("id, name")
        .eq("status", "active")
        .order("name"),
      caller.supabase.from("collections").select("id, name").eq("status", "active").order("name"),
    ]);
    if (categories.error) return fail(categories.error);

    const toRefs = (rows: { id: unknown; name: unknown }[] | null) =>
      (rows ?? []).map((row) => ({ id: row.id as string, name: row.name as string }));
    return { ok: true, categories: toRefs(categories.data), collections: toRefs(collections.data) };
  },
);

export const getProduct = createServerFn({ method: "GET" })
  .validator(idSchema)
  .handler(async ({ data }): Promise<Result<{ product: Product; variantCount: number | null }>> => {
    const caller = await requireActionServer("products.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("products")
      .select(`${SELECT}, product_variants(count)`)
      .eq("id", data.id)
      .maybeSingle();

    if (error) return fail(error, "Não foi possível carregar o produto.");
    if (!row) return { ok: false, message: "Produto não encontrado." };

    const seeVariants =
      (await caller.supabase.rpc("has_action", { p_action: "variants.view" })).data === true;
    return {
      ok: true,
      product: toProduct(row),
      variantCount: seeVariants ? countOf(row.product_variants) : null,
    };
  });

export const createProduct = createServerFn({ method: "POST" })
  .validator(productFormSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("products.create");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("products")
      .insert({
        name: data.name,
        category_id: data.categoryId,
        collection_id: data.collectionId ?? null,
        offer: data.offer,
        description: data.description ?? null,
        customization_notes: data.customizationNotes ?? null,
      })
      .select("id")
      .single();

    if (error) return fail(error);
    return { ok: true, id: row.id as string };
  });

export const updateProduct = createServerFn({ method: "POST" })
  .validator(updateProductSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("products.update");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("products")
      .update({
        name: data.name,
        category_id: data.categoryId,
        collection_id: data.collectionId ?? null,
        offer: data.offer,
        description: data.description ?? null,
        customization_notes: data.customizationNotes ?? null,
      })
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Produto não encontrado." };
    return { ok: true };
  });

/** Activating or going back to draft needs `products.update`; archiving needs `products.delete`. */
export const setProductStatus = createServerFn({ method: "POST" })
  .validator(setProductStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(["products.update", "products.delete"]);
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("products")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Produto não encontrado." };
    return { ok: true };
  });

export const deleteProduct = createServerFn({ method: "POST" })
  .validator(idSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("products.delete");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("products")
      .delete()
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error, "Não foi possível eliminar o produto.");
    if (!rows?.length) return { ok: false, message: "Produto não encontrado." };
    return { ok: true };
  });
