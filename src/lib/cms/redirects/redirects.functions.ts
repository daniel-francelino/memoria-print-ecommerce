import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";

import { parsePublishedSite } from "@/lib/shared/content/published";
import { redirectIdSchema, saveRedirectSchema } from "@/lib/shared/content/schemas";
import { buildRobots, buildSitemap } from "@/lib/shared/content/sitemap";
import type { SiteRedirect } from "@/lib/shared/content/types";

/** Every redirect of the working copy (few by nature: no pagination). */
export const listSiteRedirects = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ redirects: SiteRedirect[] }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const { data, error } = await caller.supabase
      .from("site_redirects")
      .select("id, from_path, to_target, status_code, note, version, updated_at")
      .order("from_path");
    if (error) return fail(error, "Não foi possível carregar os redirecionamentos.");
    return {
      ok: true,
      redirects: (data ?? []).map((row) => ({
        id: row.id as string,
        from: row.from_path as string,
        to: row.to_target as string,
        status: row.status_code as 301 | 302,
        note: (row.note as string | null) ?? null,
        version: Number(row.version),
        updatedAt: row.updated_at as string,
      })),
    };
  },
);

export const saveSiteRedirect = createServerFn({ method: "POST" })
  .validator(saveRedirectSchema)
  .handler(async ({ data }): Promise<Result<{ id: string }>> => {
    const caller = await requireActionServer("site.settings");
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
    return { ok: true, id: id as string };
  });

export const deleteSiteRedirect = createServerFn({ method: "POST" })
  .validator(redirectIdSchema)
  .handler(async ({ data }): Promise<Result> => {
    const caller = await requireActionServer("site.settings");
    if (!caller) return denied;
    const { error } = await caller.supabase.rpc("site_delete_redirect", { p_id: data.id });
    if (error) return fail(error, "Não foi possível excluir o redirecionamento.");
    return { ok: true };
  });

/** sitemap.xml and robots.txt as the latest release would serve them (for the backoffice). */
export const getSeoFilesPreview = createServerFn({ method: "GET" }).handler(
  async (): Promise<
    Result<{ files: { sitemap: string; robots: string; number: number } | null }>
  > => {
    const caller = await requireActionServer("site.view");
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
    if (!site) return { ok: false, message: "A versão publicada não pôde ser lida." };
    return {
      ok: true,
      files: { sitemap: buildSitemap(site), robots: buildRobots(site), number: site.number },
    };
  },
);
