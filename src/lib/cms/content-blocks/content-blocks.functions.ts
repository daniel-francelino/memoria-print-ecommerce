import { createServerFn } from "@tanstack/react-start";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";
import { Action } from "@/lib/shared/auth/actions";
import type { Json } from "@/lib/shared/supabase/database.types";
import {
  deleteContentBlockSchema,
  isContentBlockKind,
  readTranslatable,
  saveContentBlockSchema,
  setCategoryBlocksSchema,
  type BlockCategory,
  type CategoryBlockLinks,
  type ContentBlock,
} from "./content-blocks";

const LOAD_FAILURE = "Não foi possível carregar os blocos de conteúdo.";

export const listContentBlocks = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ blocks: ContentBlock[]; categories: BlockCategory[] }>> => {
    const caller = await requireActionServer(Action.Site.View);
    if (!caller) return denied;

    const [blocks, links, categories] = await Promise.all([
      caller.supabase.rpc("site_content_blocks_list"),
      caller.supabase.rpc("site_category_content_blocks_list"),
      caller.supabase.from("product_categories").select("id, name").order("name"),
    ]);
    if (blocks.error) return fail(blocks.error, LOAD_FAILURE);
    if (links.error) return fail(links.error, LOAD_FAILURE);
    if (categories.error) return fail(categories.error, LOAD_FAILURE);

    const byCategory = new Map<string, CategoryBlockLinks>();
    for (const link of links.data ?? []) {
      if (!isContentBlockKind(link.kind)) continue;
      byCategory.set(link.category_id, {
        ...byCategory.get(link.category_id),
        [link.kind]: link.block_id,
      });
    }

    return {
      ok: true,
      blocks: (blocks.data ?? []).flatMap((row) =>
        isContentBlockKind(row.kind)
          ? [
              {
                id: row.id,
                kind: row.kind,
                name: row.name,
                title: row.title ? readTranslatable(row.title) : null,
                body: row.body,
                imageVersionId: row.image_version_id,
                imageAlt: readTranslatable(row.image_alt),
                version: row.version,
                updatedAt: row.updated_at,
                categoryCount: row.category_count,
              },
            ]
          : [],
      ),
      categories: (categories.data ?? []).map((row) => ({
        id: row.id,
        name: row.name,
        links: byCategory.get(row.id) ?? {},
      })),
    };
  },
);

export const saveContentBlock = createServerFn({ method: "POST" })
  .validator(saveContentBlockSchema)
  .handler(async ({ data }): Promise<Result<{ id: string; version: number }>> => {
    const caller = await requireActionServer(Action.Site.Catalog);
    if (!caller) return denied;
    const { data: saved, error } = await caller.supabase.rpc("site_content_block_save", {
      p_id: data.id,
      p_kind: data.kind,
      p_name: data.name,
      p_title: data.title as Json,
      p_body: JSON.parse(JSON.stringify(data.body)) as Json,
      p_image: data.imageVersionId,
      p_alt: data.imageAlt as Json,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o bloco.");
    const result = saved as { id: string; version: number };
    return { ok: true, id: result.id, version: Number(result.version) };
  });

export const deleteContentBlock = createServerFn({ method: "POST" })
  .validator(deleteContentBlockSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Site.Catalog);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_content_block_delete", { p_id: data.id });
    if (error) return fail(error, "Não foi possível excluir o bloco.");
    return { ok: true };
  });

export const setCategoryBlocks = createServerFn({ method: "POST" })
  .validator(setCategoryBlocksSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Site.Catalog);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_category_blocks_set", {
      p_category: data.categoryId,
      p_details: data.details,
      p_learn_more: data.learnMore,
      p_comparison: data.comparison,
      p_size_guide: data.sizeGuide,
    });
    if (error) return fail(error, "Não foi possível salvar os blocos da categoria.");
    return { ok: true };
  });
