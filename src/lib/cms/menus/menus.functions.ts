import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";

import { loadStructure } from "@/lib/cms/pages/pages.functions";
import { createMenuSchema, deleteMenuSchema, saveMenuSchema } from "@/lib/shared/content/schemas";
import type { SiteMenu } from "@/lib/shared/content/types";

import { z } from "zod";

export const listSiteMenus = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ menus: SiteMenu[] }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const structure = await loadStructure(caller);
    if ("error" in structure) return fail(structure.error, "Não foi possível carregar os menus.");
    return { ok: true, menus: structure.menus };
  },
);

export const getSiteMenu = createServerFn({ method: "GET" })
  .validator(z.object({ menuId: z.string().uuid() }))
  .handler(async ({ data }): Promise<Result<{ menu: SiteMenu }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const structure = await loadStructure(caller);
    if ("error" in structure) return fail(structure.error, "Não foi possível carregar o menu.");
    const menu = structure.menus.find((item) => item.id === data.menuId);
    if (!menu) return { ok: false, message: "Menu não encontrado." };
    return { ok: true, menu };
  });

export const createSiteMenu = createServerFn({ method: "POST" })
  .validator(createMenuSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("site.menus");
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("site_create_menu", {
      p_name: data.name,
    });
    if (error) return fail(error, "Não foi possível criar o menu.");
    return { ok: true, id: id as string };
  });

/** Saves the name and replaces all the items of a menu (the editor sends the whole tree). */
export const saveSiteMenu = createServerFn({ method: "POST" })
  .validator(saveMenuSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer("site.menus");
    if (!caller) return denied;

    // A link nested more than two levels deep, or under an item that is not in the list, is refused.
    const ids = new Set(data.items.map((item) => item.id));
    if (ids.size !== data.items.length) {
      return { ok: false, message: "Há links repetidos no menu." };
    }
    const parentOf = new Map(data.items.map((item) => [item.id, item.parentId]));
    for (const item of data.items) {
      if (item.parentId && (!ids.has(item.parentId) || parentOf.get(item.parentId))) {
        return { ok: false, message: "Um menu só pode ter dois níveis de links." };
      }
    }

    const { data: version, error } = await caller.supabase.rpc("site_save_menu", {
      p_menu: data.menuId,
      p_name: data.name,
      p_items: data.items,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o menu.");
    return { ok: true, version: Number(version) };
  });

export const deleteSiteMenu = createServerFn({ method: "POST" })
  .validator(deleteMenuSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.menus");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_delete_menu", { p_menu: data.menuId });
    if (error) return fail(error, "Não foi possível excluir o menu.");
    return { ok: true };
  });
