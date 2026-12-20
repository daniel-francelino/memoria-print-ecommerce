import { createServerFn } from "@tanstack/react-start";
import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { invalid, denied, fail, type Result } from "@/lib/shared/server-utils";
import { parsePublishedSite } from "@/lib/shared/content/published";
import { redirectIdSchema, saveRedirectSchema } from "@/lib/shared/content/schemas";
import { getSiteBase } from "@/lib/shared/site-url.server";
import { buildRobots, buildSitemap } from "@/lib/shared/content/sitemap";
import type { SiteRedirect } from "@/lib/shared/content/types";
import { Action } from "@/lib/shared/auth/actions";

export const listSiteRedirects = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ redirects: SiteRedirect[] }>> => {
    const caller = await requireActionServer(Action.Site.View);
    if (!caller) return denied;
    const { data, error } = await caller.supabase
      .from("site_redirects")
      .select("id, from_path, to_target, status_code, note, version, updated_at")
      .order("from_path");
    if (error) return fail(error, "Não foi possível carregar os redirecionamentos.");
    return {
      ok: true,
      redirects: (data ?? []).map((row) => ({
        id: row.id,
        from: row.from_path,
        to: row.to_target,
        status: row.status_code as 301 | 302,
        note: row.note ?? null,
        version: Number(row.version),
        updatedAt: row.updated_at,
      })),
    };
  },
);

export const saveSiteRedirect = createServerFn({ method: "POST" })
  .validator(saveRedirectSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer(Action.Site.Settings);
    if (!caller) return denied;
    const { data: id, error } = await caller.supabase.rpc("site_save_redirect", {
      p_id: data.id,
      p_from: data.from,
      p_to: data.to,
      p_status: data.status,
      p_note: data.note ?? null,
      p_version: data.version,
    });
    if (error) return fail(error, "Não foi possível salvar o redirecionamento.");
    return { ok: true, id };
  });

export const deleteSiteRedirect = createServerFn({ method: "POST" })
  .validator(redirectIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer(Action.Site.Settings);
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_delete_redirect", { p_id: data.id });
    if (error) return fail(error, "Não foi possível excluir o redirecionamento.");
    return { ok: true };
  });

export const getSeoFilesPreview = createServerFn({ method: "GET" }).handler(
  async (): Promise<
    Result<{ files: { sitemap: string; robots: string; number: number } | null }>
  > => {
    const caller = await requireActionServer(Action.Site.View);
    if (!caller) return denied;
    const { data, error } = await caller.supabase
      .from("site_releases")
      .select("number, published_at, snapshot")
      .order("number", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) return fail(error, "Não foi possível ler a versão publicada.");
    if (!data) return { ok: true, files: null };
    const site = parsePublishedSite({
      number: data.number,
      publishedAt: data.published_at,
      content: data.snapshot,
    });
    if (!site) return invalid("A versão publicada não pôde ser lida.");
    const base = getSiteBase();
    return {
      ok: true,
      files: { sitemap: buildSitemap(site, base), robots: buildRobots(base), number: site.number },
    };
  },
);
