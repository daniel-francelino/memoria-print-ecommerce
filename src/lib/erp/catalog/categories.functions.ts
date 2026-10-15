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

import { applyCategoryStructure, updateCategoryRow } from "./catalog-writes";
import {
  categoryFormSchema,
  idSchema,
  listCategoriesSchema,
  moveSchema,
  reorderSchema,
  saveAttributeSchema,
  saveOptionSchema,
  setStatusSchema,
  saveCategorySchema,
} from "./schemas";
import type { ActiveStatus, Attribute, Category, CategoryDetail } from "./types";
import { ALL } from "@/lib/shared/enums";

const countOf = (value: unknown) => {
  const first = Array.isArray(value) ? (value[0] as { count?: number } | undefined) : undefined;
  return first?.count ?? 0;
};

export const listCategories = createServerFn({ method: "GET" })
  .validator(listCategoriesSchema)
  .handler(async ({ data }): Promise<Result<Page<Category>>> => {
    const caller = await requireActionServer(["categories.view", "products.view"]);
    if (!caller) return denied;

    const [from, to] = rangeOf(data.page, data.pageSize);
    let query = caller.supabase
      .from("product_categories")
      .select("id, name, slug, description, status, product_attributes(count), products(count)", {
        count: "exact",
      })
      .range(from, to);

    if (data.status !== ALL) query = query.eq("status", data.status);
    query = applySort(query, data, { name: "name", status: "status" })
      .order("sort_order")
      .order("name");
    const search = cleanSearch(data.search);
    if (search) query = query.ilike("name", `%${search}%`);

    const { data: rows, count, error } = await query;
    if (error) return fail(error, "Não foi possível carregar as categorias.");

    const canSeeProducts =
      (await caller.supabase.rpc("has_action", { p_action: "products.view" })).data === true;

    return {
      ok: true,
      total: count ?? 0,
      rows: rows.map((row) => ({
        id: row.id as string,
        name: row.name as string,
        slug: row.slug as string,
        description: row.description as string | null,
        status: row.status as ActiveStatus,
        attributeCount: countOf(row.product_attributes),
        productCount: canSeeProducts ? countOf(row.products) : null,
      })),
    };
  });

export const getCategory = createServerFn({ method: "GET" })
  .validator(idSchema)
  .handler(async ({ data }): Promise<Result<{ category: CategoryDetail }>> => {
    const caller = await requireActionServer("categories.view");
    if (!caller) return denied;

    const { data: row, error } = await caller.supabase
      .from("product_categories")
      .select(
        "id, name, slug, description, status, products(count), product_attributes(id, category_id, name, required, status, sort_order, product_attribute_options(id, attribute_id, name, short_code, swatch, status, sort_order))",
      )
      .eq("id", data.id)
      .maybeSingle();

    if (error) return fail(error, "Não foi possível carregar a categoria.");
    if (!row) return { ok: false, message: "Categoria não encontrada." };

    const canSeeProducts =
      (await caller.supabase.rpc("has_action", { p_action: "products.view" })).data === true;

    type RawOption = Record<string, unknown>;
    type RawAttribute = Record<string, unknown> & { product_attribute_options: RawOption[] };
    const bySort = (a: RawOption, b: RawOption) =>
      Number(a["sort_order"]) - Number(b["sort_order"]);

    const attributes: Attribute[] = (row.product_attributes as RawAttribute[])
      .sort(bySort)
      .map((attribute) => ({
        id: attribute["id"] as string,
        categoryId: attribute["category_id"] as string,
        name: attribute["name"] as string,
        required: attribute["required"] as boolean,
        status: attribute["status"] as ActiveStatus,
        options: [...attribute.product_attribute_options].sort(bySort).map((option) => ({
          id: option["id"] as string,
          attributeId: option["attribute_id"] as string,
          name: option["name"] as string,
          shortCode: option["short_code"] as string | null,
          swatch: option["swatch"] as string | null,
          status: option["status"] as ActiveStatus,
        })),
      }));

    return {
      ok: true,
      category: {
        id: row.id as string,
        name: row.name as string,
        slug: row.slug as string,
        description: row.description as string | null,
        status: row.status as ActiveStatus,
        productCount: canSeeProducts ? countOf(row.products) : null,
        attributes,
      },
    };
  });

export const createCategory = createServerFn({ method: "POST" })
  .validator(categoryFormSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("categories.create");
    if (!caller) return denied;

    const { data: last } = await caller.supabase
      .from("product_categories")
      .select("sort_order")
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: row, error } = await caller.supabase
      .from("product_categories")
      .insert({
        name: data.name,
        description: data.description ?? null,
        sort_order: ((last?.sort_order as number | undefined) ?? 0) + 1,
      })
      .select("id")
      .single();

    if (error) return fail(error);
    return { ok: true, id: row.id as string };
  });

/**
 * Saves a category: its fields and, when sent, its whole attribute tree. One request does it
 * all; the tree is applied with a delete and an insert per table and only the changed rows
 * are updated.
 */
export const saveCategory = createServerFn({ method: "POST" })
  .validator(saveCategorySchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("categories.update");
    if (!caller) return denied;

    const saved = await updateCategoryRow(caller, data);
    if (!saved.ok || !data.attributes) return saved;
    return applyCategoryStructure(caller, data.id, data.attributes);
  });

/** Inactivating and reactivating needs `categories.delete` (enforced again by the database). */
export const setCategoryStatus = createServerFn({ method: "POST" })
  .validator(setStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("categories.delete");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("product_categories")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Categoria não encontrada." };
    return { ok: true };
  });

/** Only categories that were never used can be deleted; the database refuses the rest. */
export const deleteCategory = createServerFn({ method: "POST" })
  .validator(idSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("categories.delete");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("product_categories")
      .delete()
      .eq("id", data.id)
      .select("id");

    if (error) return fail(error, "Não foi possível excluir a categoria.");
    if (!rows?.length) return { ok: false, message: "Categoria não encontrada." };
    return { ok: true };
  });

// Attributes and options ------------------------------------------------------

export const saveAttribute = createServerFn({ method: "POST" })
  .validator(saveAttributeSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("categories.update");
    if (!caller) return denied;

    if (data.id) {
      const { data: rows, error } = await caller.supabase
        .from("product_attributes")
        .update({ name: data.name, required: data.required })
        .eq("id", data.id)
        .select("id");
      if (error) return fail(error);
      if (!rows?.length) return { ok: false, message: "Atributo não encontrado." };
      return { ok: true, id: data.id };
    }

    const { data: last } = await caller.supabase
      .from("product_attributes")
      .select("sort_order")
      .eq("category_id", data.categoryId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: row, error } = await caller.supabase
      .from("product_attributes")
      .insert({
        category_id: data.categoryId,
        name: data.name,
        required: data.required,
        sort_order: ((last?.sort_order as number | undefined) ?? 0) + 1,
      })
      .select("id")
      .single();

    if (error) return fail(error);
    return { ok: true, id: row.id as string };
  });

export const setAttributeStatus = createServerFn({ method: "POST" })
  .validator(setStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("categories.update");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("product_attributes")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");
    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Atributo não encontrado." };
    return { ok: true };
  });

export const deleteAttribute = createServerFn({ method: "POST" })
  .validator(idSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("categories.update");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("product_attributes")
      .delete()
      .eq("id", data.id)
      .select("id");
    if (error) return fail(error, "Não foi possível excluir o atributo.");
    if (!rows?.length) return { ok: false, message: "Atributo não encontrado." };
    return { ok: true };
  });

export const saveOption = createServerFn({ method: "POST" })
  .validator(saveOptionSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("categories.update");
    if (!caller) return denied;

    const values = {
      name: data.name,
      short_code: data.shortCode ?? null,
      swatch: data.swatch ?? null,
    };

    if (data.id) {
      const { data: rows, error } = await caller.supabase
        .from("product_attribute_options")
        .update(values)
        .eq("id", data.id)
        .select("id");
      if (error) return fail(error);
      if (!rows?.length) return { ok: false, message: "Opção não encontrada." };
      return { ok: true, id: data.id };
    }

    const { data: last } = await caller.supabase
      .from("product_attribute_options")
      .select("sort_order")
      .eq("attribute_id", data.attributeId)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();

    const { data: row, error } = await caller.supabase
      .from("product_attribute_options")
      .insert({
        ...values,
        attribute_id: data.attributeId,
        sort_order: ((last?.sort_order as number | undefined) ?? 0) + 1,
      })
      .select("id")
      .single();

    if (error) return fail(error);
    return { ok: true, id: row.id as string };
  });

export const setOptionStatus = createServerFn({ method: "POST" })
  .validator(setStatusSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("categories.update");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("product_attribute_options")
      .update({ status: data.status })
      .eq("id", data.id)
      .select("id");
    if (error) return fail(error);
    if (!rows?.length) return { ok: false, message: "Opção não encontrada." };
    return { ok: true };
  });

export const deleteOption = createServerFn({ method: "POST" })
  .validator(idSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("categories.update");
    if (!caller) return denied;

    const { data: rows, error } = await caller.supabase
      .from("product_attribute_options")
      .delete()
      .eq("id", data.id)
      .select("id");
    if (error) return fail(error, "Não foi possível excluir a opção.");
    if (!rows?.length) return { ok: false, message: "Opção não encontrada." };
    return { ok: true };
  });

/** Moves an attribute or option one place up/down among its siblings. */
export const moveItem = createServerFn({ method: "POST" })
  .validator(moveSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("categories.update");
    if (!caller) return denied;

    const table = data.kind === "attribute" ? "product_attributes" : "product_attribute_options";
    const parentColumn = data.kind === "attribute" ? "category_id" : "attribute_id";

    const { data: item } = await caller.supabase
      .from(table)
      .select(`id, ${parentColumn}`)
      .eq("id", data.id)
      .maybeSingle();
    if (!item) return { ok: false, message: "Registro não encontrado." };

    const { data: siblings, error } = await caller.supabase
      .from(table)
      .select("id")
      .eq(parentColumn, (item as unknown as Record<string, string>)[parentColumn] as string)
      .order("sort_order")
      .order("created_at");
    if (error) return fail(error);

    const ids = siblings.map((row) => row.id as string);
    const index = ids.indexOf(data.id);
    const target = data.direction === "up" ? index - 1 : index + 1;
    if (index < 0 || target < 0 || target >= ids.length) return { ok: true };

    [ids[index], ids[target]] = [ids[target] as string, ids[index] as string];
    for (const [position, id] of ids.entries()) {
      const { error: updateError } = await caller.supabase
        .from(table)
        .update({ sort_order: position + 1 })
        .eq("id", id);
      if (updateError) return fail(updateError);
    }
    return { ok: true };
  });

/** Persists a drag-and-drop order after confirming all submitted rows share the same parent. */
export const reorderItems = createServerFn({ method: "POST" })
  .validator(reorderSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("categories.update");
    if (!caller) return denied;

    const table = data.kind === "attribute" ? "product_attributes" : "product_attribute_options";
    const parentColumn = data.kind === "attribute" ? "category_id" : "attribute_id";
    const { data: siblings, error } = await caller.supabase
      .from(table)
      .select("id")
      .eq(parentColumn, data.parentId);
    if (error) return fail(error);

    const siblingIds = new Set(siblings.map((row) => row.id as string));
    if (
      siblingIds.size !== data.orderedIds.length ||
      data.orderedIds.some((id) => !siblingIds.has(id))
    ) {
      return { ok: false, message: "A lista foi alterada. Atualize a página e tente novamente." };
    }

    for (const [position, id] of data.orderedIds.entries()) {
      const { error: updateError } = await caller.supabase
        .from(table)
        .update({ sort_order: position + 1 })
        .eq("id", id)
        .eq(parentColumn, data.parentId);
      if (updateError) return fail(updateError);
    }
    return { ok: true };
  });
