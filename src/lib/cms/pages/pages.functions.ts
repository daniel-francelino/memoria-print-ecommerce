import { createServerFn } from "@tanstack/react-start";

import { requireActionServer, type Caller } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";

import { blockSchema, componentDef, normalizeContent } from "@/lib/shared/content/blocks";
import { computePaths } from "@/lib/shared/content/paths";
import {
  addBlockSchema,
  createPageSchema,
  deleteSharedBlockSchema,
  deletePageSchema,
  duplicateBlockSchema,
  duplicatePageSchema,
  pageIdSchema,
  removeBlockSchema,
  reorderBlocksSchema,
  saveBlockSchema,
  savePageSchema,
  setBlockVisibleSchema,
  shareBlockSchema,
  unshareBlockSchema,
} from "@/lib/shared/content/schemas";
import {
  emptyTranslatable,
  pageSeo,
  type JsonValue,
  type PlacedBlock,
  type SiteBlock,
  type SiteLayout,
  type SiteMenu,
  type SitePage,
  type Translatable,
} from "@/lib/shared/content/types";

// Reading the working copy --------------------------------------------------------------------------------

const toBlock = (row: Record<string, unknown>): SiteBlock => ({
  id: row["id"] as string,
  component: row["component"] as string,
  schemaVersion: Number(row["schema_version"] ?? 1),
  name: (row["name"] as string | null) ?? null,
  scope: row["scope"] === "shared" ? "shared" : "page",
  content: (row["content"] ?? {}) as SiteBlock["content"],
  appearance: (row["appearance"] ?? {}) as SiteBlock["appearance"],
  anchor: (row["anchor"] as string | null) ?? null,
  version: Number(row["version"]),
  updatedAt: row["updated_at"] as string,
});

/** Everything the structure screens need: pages, their blocks, menus and layouts. */
export type Structure = {
  pages: SitePage[];
  /** The blocks placed on each page (by page id), in order, hidden ones included. */
  blocks: Record<string, PlacedBlock[]>;
  /** Every block of the library (shared), with the number of pages that use it. */
  shared: (SiteBlock & { usedIn: number })[];
  menus: SiteMenu[];
  layouts: SiteLayout[];
};

export const loadStructure = async (caller: Caller) => {
  const [pages, blocks, placements, menus, items, layouts] = await Promise.all([
    caller.supabase.from("site_pages").select("*").order("sort_order"),
    caller.supabase
      .from("site_blocks")
      .select(
        "id, component, schema_version, name, scope, content, appearance, anchor, version, updated_at",
      ),
    caller.supabase.from("site_page_blocks").select("page_id, block_id, sort_order, visible"),
    caller.supabase.from("site_menus").select("id, name, version, updated_at").order("created_at"),
    caller.supabase
      .from("site_menu_items")
      .select("id, menu_id, parent_id, sort_order, label, link, visible")
      .order("sort_order"),
    caller.supabase.from("site_layouts").select("*").order("created_at"),
  ]);
  for (const result of [pages, blocks, placements, menus, items, layouts]) {
    if (result.error) return { error: result.error };
  }

  const blockById = new Map((blocks.data ?? []).map((row) => [row["id"] as string, toBlock(row)]));
  const used = new Map<string, number>();
  for (const row of placements.data ?? []) {
    used.set(row["block_id"] as string, (used.get(row["block_id"] as string) ?? 0) + 1);
  }
  const byPage: Record<string, PlacedBlock[]> = {};
  for (const row of placements.data ?? []) {
    const block = blockById.get(row["block_id"] as string);
    if (!block) continue;
    const pageId = row["page_id"] as string;
    (byPage[pageId] ??= []).push({
      ...block,
      visible: Boolean(row["visible"]),
      sortOrder: Number(row["sort_order"]),
      usedIn: used.get(block.id) ?? 1,
    });
  }
  for (const list of Object.values(byPage)) list.sort((a, b) => a.sortOrder - b.sortOrder);

  const rows = pages.data ?? [];
  const paths = computePaths(
    rows.map((row) => ({
      id: row["id"] as string,
      parentId: (row["parent_id"] as string | null) ?? null,
      slug: row["slug"] as Translatable,
    })),
  );

  const structure: Structure = {
    pages: rows.map((row) => ({
      id: row["id"] as string,
      systemKey: (row["system_key"] as SitePage["systemKey"]) ?? null,
      parentId: (row["parent_id"] as string | null) ?? null,
      slug: row["slug"] as Translatable,
      title: (row["title"] as Translatable) ?? emptyTranslatable(),
      seo: pageSeo(row["seo"] as Partial<SitePage["seo"]>),
      headerId: (row["header_id"] as string | null) ?? null,
      footerId: (row["footer_id"] as string | null) ?? null,
      marked: Boolean(row["marked"]),
      sortOrder: Number(row["sort_order"]),
      version: Number(row["version"]),
      updatedAt: row["updated_at"] as string,
      paths: paths[row["id"] as string] ?? { pt: "/", en: "/", es: "/" },
      blockCount: (byPage[row["id"] as string] ?? []).length,
    })),
    blocks: byPage,
    shared: [...blockById.values()]
      .filter((block) => block.scope === "shared")
      .map((block) => ({ ...block, usedIn: used.get(block.id) ?? 0 }))
      .sort((a, b) => (a.name ?? "").localeCompare(b.name ?? "")),
    menus: (menus.data ?? []).map((row) => ({
      id: row["id"] as string,
      name: row["name"] as string,
      version: Number(row["version"]),
      updatedAt: row["updated_at"] as string,
      items: (items.data ?? [])
        .filter((item) => item["menu_id"] === row["id"])
        .map((item) => ({
          id: item["id"] as string,
          parentId: (item["parent_id"] as string | null) ?? null,
          label: item["label"] as Translatable,
          link: item["link"] as JsonValue,
          visible: Boolean(item["visible"]),
        })),
      usedBy: 0,
    })),
    layouts: (layouts.data ?? []).map((row) => ({
      id: row["id"] as string,
      region: row["region"] as SiteLayout["region"],
      component: row["component"] as string,
      schemaVersion: Number(row["schema_version"] ?? 1),
      name: row["name"] as string,
      content: (row["content"] ?? {}) as SiteLayout["content"],
      isDefault: Boolean(row["is_default"]),
      version: Number(row["version"]),
      updatedAt: row["updated_at"] as string,
      usedBy: rows.filter(
        (page) => page["header_id"] === row["id"] || page["footer_id"] === row["id"],
      ).length,
    })),
  };

  // Menus are used by layouts and blocks that refer to them by id.
  const references = [
    ...structure.layouts.map((layout) => JSON.stringify(layout.content)),
    ...[...blockById.values()].map((block) => JSON.stringify(block.content)),
  ];
  for (const menu of structure.menus) {
    menu.usedBy = references.filter((text) => text.includes(menu.id)).length;
  }
  return structure;
};

const isError = (
  value: Structure | { error: { message: string } },
): value is { error: { message: string } } => "error" in value;

export const listSitePages = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ structure: Structure }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const structure = await loadStructure(caller);
    if (isError(structure)) return fail(structure.error, "Não foi possível carregar as páginas.");
    return { ok: true, structure };
  },
);

export const getSitePage = createServerFn({ method: "GET" })
  .validator(pageIdSchema)
  .handler(
    async ({
      data,
    }): Promise<Result<{ page: SitePage; blocks: PlacedBlock[]; structure: Structure }>> => {
      const caller = await requireActionServer("site.view");
      if (!caller) return denied;
      const structure = await loadStructure(caller);
      if (isError(structure)) return fail(structure.error, "Não foi possível carregar a página.");
      const page = structure.pages.find((item) => item.id === data.pageId);
      if (!page) return { ok: false, message: "Página não encontrada." };
      return { ok: true, page, blocks: structure.blocks[page.id] ?? [], structure };
    },
  );

// Commands: pages -------------------------------------------------------------------------------------------

export const createSitePage = createServerFn({ method: "POST" })
  .validator(createPageSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("site.structure");
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("site_create_page", {
      p_parent: data.parentId,
      p_slug: data.slug,
      p_title: data.title,
    });
    if (error) return fail(error, "Não foi possível criar a página.");
    return { ok: true, id: id as string };
  });

export const saveSitePage = createServerFn({ method: "POST" })
  .validator(savePageSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    // Title and SEO need `site.edit`; address, parent, layouts and «on the site» need
    // `site.structure` (the database checks which one a given change needs).
    const caller = await requireActionServer("site.edit");
    if (!caller) return denied;
    const { data: version, error } = await caller.supabase.rpc("site_save_page", {
      p_page: data.pageId,
      p_slug: data.slug,
      p_title: data.title,
      p_seo: data.seo,
      p_parent: data.parentId,
      p_header: data.headerId,
      p_footer: data.footerId,
      p_marked: data.marked,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar a página.");
    return { ok: true, version: Number(version) };
  });

export const deleteSitePage = createServerFn({ method: "POST" })
  .validator(deletePageSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.structure");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_delete_page", { p_page: data.pageId });
    if (error) return fail(error, "Não foi possível excluir a página.");
    return { ok: true };
  });

export const duplicateSitePage = createServerFn({ method: "POST" })
  .validator(duplicatePageSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("site.structure");
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("site_duplicate_page", {
      p_page: data.pageId,
      p_slug: data.slug,
      p_title: data.title,
    });
    if (error) return fail(error, "Não foi possível duplicar a página.");
    return { ok: true, id: id as string };
  });

// Commands: blocks ------------------------------------------------------------------------------------------

/** Places a new block (of a component) or a shared one on a page. */
export const addSiteBlock = createServerFn({ method: "POST" })
  .validator(addBlockSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("site.structure");
    if (!caller) return denied;
    if (!data.component && !data.sharedId) {
      return { ok: false, message: "Escolha um bloco para acrescentar." };
    }
    const def = data.component ? componentDef(data.component) : undefined;
    if (data.component && (!def || def.region !== "page")) {
      return { ok: false, message: "Este bloco não pode ser usado numa página." };
    }
    const content = data.component
      ? normalizeContent(data.component, (data.content ?? {}) as Record<string, unknown>)
      : {};
    const { data: id, error } = await caller.supabase.rpc("site_add_block", {
      p_page: data.pageId,
      p_component: data.component ?? "shared",
      p_content: data.component ? content : {},
      p_appearance: {},
      p_shared: data.sharedId ?? null,
      p_position: data.position ?? null,
    });
    if (error) return fail(error, "Não foi possível acrescentar o bloco.");
    return { ok: true, id: id as string };
  });

/** Saves a block after checking its content against the fields of its component. */
export const saveSiteBlock = createServerFn({ method: "POST" })
  .validator(saveBlockSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer("site.edit");
    if (!caller) return denied;

    const { data: block, error: readError } = await caller.supabase
      .from("site_blocks")
      .select("component")
      .eq("id", data.blockId)
      .maybeSingle();
    if (readError) return fail(readError, "Não foi possível salvar o bloco.");
    if (!block) return { ok: false, message: "Bloco não encontrado." };

    const component = block["component"] as string;
    const def = componentDef(component);
    const parsed = blockSchema(component)?.safeParse(data.content);
    if (!def || !parsed?.success) {
      return { ok: false, message: "O conteúdo do bloco não é válido. Reveja os campos." };
    }
    const allowed = def.appearance ?? {};
    const appearance = Object.fromEntries(
      Object.entries(data.appearance).filter(([key]) => allowed[key as keyof typeof allowed]),
    );

    const { data: version, error } = await caller.supabase.rpc("site_save_block", {
      p_block: data.blockId,
      p_content: parsed.data,
      p_appearance: appearance,
      p_anchor: data.anchor || null,
      p_name: data.name || null,
      p_schema: def.schemaVersion,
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
      p_page: data.pageId,
      p_block: data.blockId,
      p_visible: data.visible,
    });
    if (error) return fail(error, "Não foi possível alterar o bloco.");
    return { ok: true };
  });

export const reorderSiteBlocks = createServerFn({ method: "POST" })
  .validator(reorderBlocksSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.structure");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_reorder_blocks", {
      p_page: data.pageId,
      p_ids: data.ids,
    });
    if (error) return fail(error, "Não foi possível salvar a nova ordem.");
    return { ok: true };
  });

export const removeSiteBlock = createServerFn({ method: "POST" })
  .validator(removeBlockSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.structure");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_remove_block", {
      p_page: data.pageId,
      p_block: data.blockId,
    });
    if (error) return fail(error, "Não foi possível retirar o bloco.");
    return { ok: true };
  });

export const duplicateSiteBlock = createServerFn({ method: "POST" })
  .validator(duplicateBlockSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("site.structure");
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("site_duplicate_block", {
      p_page: data.pageId,
      p_block: data.blockId,
    });
    if (error) return fail(error, "Não foi possível duplicar o bloco.");
    return { ok: true, id: id as string };
  });

export const shareSiteBlock = createServerFn({ method: "POST" })
  .validator(shareBlockSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.structure");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_share_block", {
      p_block: data.blockId,
      p_name: data.name,
    });
    if (error) return fail(error, "Não foi possível partilhar o bloco.");
    return { ok: true };
  });

export const unshareSiteBlock = createServerFn({ method: "POST" })
  .validator(unshareBlockSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("site.structure");
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("site_unshare_block", {
      p_page: data.pageId,
      p_block: data.blockId,
    });
    if (error) return fail(error, "Não foi possível desvincular o bloco.");
    return { ok: true, id: id as string };
  });

export const deleteSharedBlock = createServerFn({ method: "POST" })
  .validator(deleteSharedBlockSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.structure");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_delete_shared_block", {
      p_block: data.blockId,
    });
    if (error) return fail(error, "Não foi possível excluir o bloco.");
    return { ok: true };
  });
