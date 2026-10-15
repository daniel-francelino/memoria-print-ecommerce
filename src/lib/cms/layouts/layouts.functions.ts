import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { invalid, notFound, denied, fail, type Result } from "@/lib/shared/server-utils";

import { blockSchema, componentDef, emptyBlock } from "@/lib/shared/content/blocks";
import { loadStructure } from "@/lib/cms/pages/pages.functions";
import { createLayoutSchema, layoutIdSchema, saveLayoutSchema } from "@/lib/shared/content/schemas";
import type { SiteLayout } from "@/lib/shared/content/types";
import type { Json } from "@/lib/shared/supabase/types";

export const listSiteLayouts = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ layouts: SiteLayout[] }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const structure = await loadStructure(caller);
    if ("error" in structure) return fail(structure.error, "Não foi possível carregar os layouts.");
    return { ok: true, layouts: structure.layouts };
  },
);

export const getSiteLayout = createServerFn({ method: "GET" })
  .validator(layoutIdSchema)
  .handler(async ({ data }): Promise<Result<{ layout: SiteLayout }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const structure = await loadStructure(caller);
    if ("error" in structure) return fail(structure.error, "Não foi possível carregar o layout.");
    const layout = structure.layouts.find((item) => item.id === data.layoutId);
    if (!layout) return notFound("Layout não encontrado.");
    return { ok: true, layout };
  });

export const createSiteLayout = createServerFn({ method: "POST" })
  .validator(createLayoutSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("site.layouts");
    if (!caller) return denied;
    const def = componentDef(data.component);
    if (!def || def.region !== data.region) {
      return invalid("Este componente não serve para esse lugar.");
    }
    const { data: id, error } = await caller.supabase.rpc("site_create_layout", {
      p_region: data.region,
      p_component: data.component,
      p_name: data.name,
      p_content: emptyBlock(data.component) as Json,
    });
    if (error) return fail(error, "Não foi possível criar o layout.");
    return { ok: true, id: id };
  });

/** Saves a layout after checking its content against the fields of its component. */
export const saveSiteLayout = createServerFn({ method: "POST" })
  .validator(saveLayoutSchema)
  .handler(async ({ data }): Promise<Result<{ version: number }>> => {
    const caller = await requireActionServer("site.layouts");
    if (!caller) return denied;

    const { data: layout, error: readError } = await caller.supabase
      .from("site_layouts")
      .select("component")
      .eq("id", data.layoutId)
      .maybeSingle();
    if (readError) return fail(readError, "Não foi possível salvar o layout.");
    if (!layout) return notFound("Layout não encontrado.");

    const component = layout["component"];
    const def = componentDef(component);
    const parsed = blockSchema(component)?.safeParse(data.content);
    if (!def || !parsed?.success) {
      return invalid("O conteúdo do layout não é válido. Reveja os campos.");
    }
    const { data: version, error } = await caller.supabase.rpc("site_save_layout", {
      p_layout: data.layoutId,
      p_name: data.name,
      p_content: parsed.data,
      p_schema: def.schemaVersion,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o layout.");
    return { ok: true, version: Number(version) };
  });

export const setDefaultSiteLayout = createServerFn({ method: "POST" })
  .validator(layoutIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.layouts");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_set_default_layout", {
      p_layout: data.layoutId,
    });
    if (error) return fail(error, "Não foi possível definir o padrão.");
    return { ok: true };
  });

export const deleteSiteLayout = createServerFn({ method: "POST" })
  .validator(layoutIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.layouts");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_delete_layout", { p_layout: data.layoutId });
    if (error) return fail(error, "Não foi possível excluir o layout.");
    return { ok: true };
  });
