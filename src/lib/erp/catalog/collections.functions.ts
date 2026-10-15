import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import {
  applySort,
  cleanSearch,
  denied,
  fail,
  rangeOf,
  type Page,
  type Result,
} from "@/lib/shared/server-utils";

import { assignProductRows, updateCollectionRow } from "./catalog-writes";
import {
  assignProductsSchema,
  collectionFormSchema,
  idSchema,
  listCollectionsSchema,
  saveCollectionSchema,
  searchProductsSchema,
  setCollectionStatusSchema,
  updateCollectionSchema,
} from "./schemas";
import type { Collection, CollectionStatus, ProductRef } from "./types";
import { ALL } from "@/lib/shared/enums";

const countOf = (value: unknown) => {
  const first = Array.isArray(value) ? (value[0] as { count?: number } | undefined) : undefined;
  return first?.count ?? 0;
};

const canSee = async (
  caller: NonNullable<Awaited<ReturnType<typeof requireActionServer>>>,
  action: string,
) => (await caller.supabase.rpc("has_action", { p_action: action })).data === true;

const toCollection = (row: Record<string, unknown>, productCount: number | null): Collection => ({
  id: row["id"] as string,
  name: row["name"] as string,
  slug: row["slug"] as string,
  description: row["description"] as string | null,
  launchDate: row["launch_date"] as string | null,
  status: row["status"] as CollectionStatus,
  productCount,
});

export const listCollections = createServerFn({ method: "GET" })
  .validator(listCollectionsSchema)
  .handler(async ({ data }): Promise<Result<Page<Collection>>> => {
    const caller = await requireActionServer(["collections.view", "products.view"]);
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("collections")
      .select("id, name, slug, description, launch_date, status, products(count)", {
        count: "exact",
      })
      .range(from, to);

    if (data.status !== ALL) query = query.eq("status", data.status);
    query = applySort(query, data, {
      name: "name",
      launchDate: "launch_date",
      status: "status",
    }).order("name");
    const search = cleanSearch(data.search);
    if (search) query = query.ilike("name", `%${search}%`);

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar as coleções.");

    const seeProducts = await canSee(caller, "products.view");
    return {
      ok: true,
      total: count ?? 0,
      rows: rows.map((row) => toCollection(row, seeProducts ? countOf(row.products) : null)),
    };
  });

/** Collections that can be picked for a product (active ones). */
export const listActiveCollections = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ collections: ProductRef[] }>> => {
    const caller = await requireActionServer(["collections.view", "products.view"]);
    if (!caller) return denied;

    const { data, error } = await caller.supabase
      .from("collections")
      .select("id, name")
      .eq("status", "active")
      .order("name");
    if (error) return fail(error);
    return {
      ok: true,
      collections: data.map((row) => ({ id: row.id as string, name: row.name as string })),
    };
  },
);

export const getCollection = createServerFn({ method: "GET" })
  .validator(idSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{
        collection: Collection;
        products: { id: string; name: string; status: string; category: string | null }[];
      }>
    > => {
      const caller = await requireActionServer("collections.view");
      if (!caller) return denied;

      const { data: row, error } = await caller.supabase
        .from("collections")
        .select("id, name, slug, description, launch_date, status")
        .eq("id", data.id)
        .maybeSingle();
      if (error) return fail(error, "Não foi possível carregar a coleção.");
      if (!row) return { ok: false, message: "Coleção não encontrada." };

      // Product names are only shown to people who can see products.
      const seeProducts = await canSee(caller, "products.view");
      let products: { id: string; name: string; status: string; category: string | null }[] = [];
      let count: number | null = null;

      if (seeProducts) {
        const { data: items, count: total } = await caller.supabase
          .from("products")
          .select("id, name, status, product_categories(name)", { count: "exact" })
          .eq("collection_id", data.id)
          .order("name")
          .limit(100);
        count = total ?? 0;
        products = (items ?? []).map((item) => ({
          id: item.id as string,
          name: item.name as string,
          status: item.status as string,
          category:
            ((item.product_categories as unknown as { name: string } | null)?.name as
              string | undefined) ?? null,
        }));
      }

      return { ok: true, collection: toCollection(row, count), products };
    },
  );

export const createCollection = createServerFn({ method: "POST" })
  .validator(collectionFormSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("collections.create");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("collections")
      .insert({
        name: data.name,
        description: data.description ?? null,
        launch_date: data.launchDate ?? null,
        status: "active",
      })
      .select("id")
      .single();

    if (error) return fail(error);
    return { ok: true, id: row.id as string };
  });

export const updateCollection = createServerFn({ method: "POST" })
  .validator(updateCollectionSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("collections.update");
    if (!caller) return denied;
    return updateCollectionRow(caller, data);
  });

/**
 * Saves a collection and its product list in one request: the fields, then every product to
 * add with a single update and every product to remove with another.
 */
export const saveCollection = createServerFn({ method: "POST" })
  .validator(saveCollectionSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("collections.update");
    if (!caller) return denied;
    const changesProducts = data.addProductIds.length + data.removeProductIds.length > 0;
    if (changesProducts && !(await canSee(caller, "products.update"))) return denied;

    const saved = await updateCollectionRow(caller, data);
    if (!saved.ok) return saved;

    const note = "Os dados da coleção foram salvos, mas os produtos não: ";
    for (const [mode, ids] of [
      ["add", data.addProductIds],
      ["remove", data.removeProductIds],
    ] as const) {
      if (ids.length === 0) continue;
      const result = await assignProductRows(caller, data.id, mode, ids);
      if (!result.ok) return { ok: false, message: note + result.message };
    }
    return { ok: true };
  });

/** Activating needs `collections.update`; archiving or restoring needs `collections.delete`. */
export const setCollectionStatus = createServerFn({ method: "POST" })
  .validator(setCollectionStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(["collections.update", "collections.delete"]);
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("collections")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Coleção não encontrada." };
    return { ok: true };
  });

export const deleteCollection = createServerFn({ method: "POST" })
  .validator(idSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("collections.delete");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("collections")
      .delete()
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error, "Não foi possível excluir a coleção.");
    if (!rows?.length) return { ok: false, message: "Coleção não encontrada." };
    return { ok: true };
  });

/** Products that could be added to a collection: any product, with its current collection. */
export const searchProductsToAssign = createServerFn({ method: "GET" })
  .validator(searchProductsSchema)
  .handler(
    async ({
      data,
    }): Promise<
      Result<{ products: { id: string; name: string; collection: string | null }[] }>
    > => {
      const caller = await requireActionServer(["collections.update"]);
      if (!caller) return denied;
      if (!(await canSee(caller, "products.view"))) return denied;

      let query = caller.supabase
        .from("products")
        .select("id, name, collections(name)")
        .neq("status", "archived")
        .order("name")
        .limit(20);

      const search = cleanSearch(data.search);
      if (search) query = query.ilike("name", `%${search}%`);

      const { data: rows, error } = await query;
      if (error) return fail(error);
      return {
        ok: true,
        products: rows.map((row) => ({
          id: row.id as string,
          name: row.name as string,
          collection: ((row.collections as unknown as { name: string } | null)?.name ?? null) as
            string | null,
        })),
      };
    },
  );

/** Adds products to, or removes them from, a collection (needs products.update as well). */
export const assignProducts = createServerFn({ method: "POST" })
  .validator(assignProductsSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("collections.update");
    if (!caller) return denied;
    if (!(await canSee(caller, "products.update"))) return denied;
    return assignProductRows(caller, data.collectionId, data.mode, data.productIds);
  });
