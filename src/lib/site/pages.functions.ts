import { createServerFn } from "@tanstack/react-start";

import { requireActionServer, type Caller } from "@/lib/auth/server-guards";
import { denied, fail, type Result } from "@/lib/server-utils";

import { blockSchema } from "./blocks";
import {
  pageSchema,
  reorderBlocksSchema,
  saveBlockSchema,
  savePageSeoSchema,
  setBlockVisibleSchema,
} from "./schemas";
import type { SiteBlock, SitePage, SitePageKey } from "./types";

const toPage = (row: Record<string, unknown>): SitePage => ({
  key: row["key"] as SitePageKey,
  seo: row["seo"] as SitePage["seo"],
  version: Number(row["version"]),
  updatedAt: row["updated_at"] as string,
});

const toBlock = (row: Record<string, unknown>): SiteBlock => ({
  id: row["id"] as string,
  page: row["page_key"] as SitePageKey,
  type: row["type"] as string,
  content: (row["content"] ?? {}) as SiteBlock["content"],
  visible: Boolean(row["visible"]),
  sortOrder: Number(row["sort_order"]),
  version: Number(row["version"]),
  updatedAt: row["updated_at"] as string,
});

/** Every page and block (the working copy). Used by the editor and the publication checks. */
export const loadPages = async (caller: Caller) => {
  const [pages, blocks] = await Promise.all([
    caller.supabase.from("site_pages").select("key, seo, version, updated_at"),
    caller.supabase
      .from("site_blocks")
      .select("id, page_key, type, content, visible, sort_order, version, updated_at")
      .order("sort_order"),
  ]);
  if (pages.error) return { error: pages.error };
  if (blocks.error) return { error: blocks.error };
  return {
    pages: (pages.data ?? []).map(toPage),
    blocks: (blocks.data ?? []).map(toBlock),
  };
};

export const listSitePages = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ pages: SitePage[]; blocks: SiteBlock[] }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const result = await loadPages(caller);
    if ("error" in result) return fail(result.error, "Não foi possível carregar as páginas.");
    return { ok: true, ...result };
  },
);

export const getSitePage = createServerFn({ method: "GET" })
  .validator(pageSchema)
  .handler(async ({ data }): Promise<Result<{ page: SitePage; blocks: SiteBlock[] }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const result = await loadPages(caller);
    if ("error" in result) return fail(result.error, "Não foi possível carregar a página.");
    const page = result.pages.find((item) => item.key === data.page);
    if (!page) return { ok: false, message: "Página não encontrada." };
    return {
      ok: true,
      page,
      blocks: result.blocks.filter((block) => block.page === data.page),
    };
  });

/** Saves a block's content after checking it against the fields of its type. */
export const saveSiteBlock = createServerFn({ method: "POST" })
  .validator(saveBlockSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer("site.edit");
    if (!caller) return denied;

    const { data: block, error: readError } = await caller.supabase
      .from("site_blocks")
      .select("type")
      .eq("id", data.blockId)
      .maybeSingle();
    if (readError) return fail(readError, "Não foi possível salvar o bloco.");
    if (!block) return { ok: false, message: "Bloco não encontrado." };

    const parsed = blockSchema(block.type as string)?.safeParse(data.content);
    if (!parsed?.success) {
      return { ok: false, message: "O conteúdo do bloco não é válido. Reveja os campos." };
    }

    const { data: version, error } = await caller.supabase.rpc("site_save_block", {
      p_block: data.blockId,
      p_content: parsed.data,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o bloco.");
    return { ok: true, version: Number(version) };
  });

export const setSiteBlockVisible = createServerFn({ method: "POST" })
  .validator(setBlockVisibleSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.edit");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_set_block_visible", {
      p_block: data.blockId,
      p_visible: data.visible,
    });
    if (error) return fail(error, "Não foi possível alterar o bloco.");
    return { ok: true };
  });

export const reorderSiteBlocks = createServerFn({ method: "POST" })
  .validator(reorderBlocksSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.edit");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_reorder_blocks", {
      p_page: data.page,
      p_ids: data.ids,
    });
    if (error) return fail(error, "Não foi possível salvar a nova ordem.");
    return { ok: true };
  });

export const saveSitePageSeo = createServerFn({ method: "POST" })
  .validator(savePageSeoSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer("site.settings");
    if (!caller) return denied;
    const { data: version, error } = await caller.supabase.rpc("site_save_page_seo", {
      p_page: data.page,
      p_seo: data.seo,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o SEO da página.");
    return { ok: true, version: Number(version) };
  });
