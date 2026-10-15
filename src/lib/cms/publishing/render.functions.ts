import { createServerFn } from "@tanstack/react-start";

import { requireActionServer } from "@/lib/shared/auth/server-guards";
import { denied, fail, type Result } from "@/lib/shared/server-utils";

import { blockImages, normalizeContent } from "@/lib/shared/content/blocks";
import { publishedFairsFrom } from "@/lib/cms/fairs/fairs.functions";
import type { Link } from "@/lib/shared/content/link";
import { loadStructure } from "@/lib/cms/pages/pages.functions";
import {
  buildLinkContext,
  renderShowcaseFrom,
  type JsonObject,
  type RenderModel,
} from "@/lib/shared/content/render-model";
import { pageIdSchema, publishedShowcaseSchema } from "@/lib/shared/content/schemas";
import { loadSettings } from "@/lib/cms/settings/site.functions";
import { versionPictures } from "@/lib/cms/showcase/showcase.functions";
import {
  emptyTranslatable,
  type PublishedFair,
  type SiteFairListing,
  type SiteSettingsMap,
  type SiteSettingsRecords,
} from "@/lib/shared/content/types";

const settingsOf = (records: SiteSettingsRecords) =>
  Object.fromEntries(
    Object.values(records).map((record) => [record.key, record.value]),
  ) as SiteSettingsMap;

/** Collections of the showcase by id (name and slug); empty without access to the showcase. */
const loadCollectionNames = async (
  caller: NonNullable<Awaited<ReturnType<typeof requireActionServer>>>,
) => {
  const { data, error } = await caller.supabase.rpc("site_showcase_collections");
  if (error) return {} as Record<string, { name: string; slug: string }>;
  return Object.fromEntries(
    ((data ?? []) as { item: { id: string; name: string; slug: string } }[]).map((row) => [
      row.item.id,
      { name: row.item.name, slug: row.item.slug },
    ]),
  );
};

/**
 * A page of the working copy ready to draw: the page, the layouts and menus it uses, where links
 * lead and the pictures. The editor starts from this and swaps in what is being typed, so the
 * preview follows the form without asking the server again.
 */
export const getRenderModel = createServerFn({ method: "GET" })
  .validator(pageIdSchema)
  .handler(async ({ data }): Promise<Result<{ model: RenderModel }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;

    const [structure, settings, collections, fairs, showcaseRaw] = await Promise.all([
      loadStructure(caller),
      loadSettings(caller),
      loadCollectionNames(caller),
      caller.supabase.rpc("site_fairs_list"),
      caller.supabase.rpc("site_showcase_preview"),
    ]);
    // What the next publication would show in the catalogue; empty if it cannot be read.
    const parsedShowcase = showcaseRaw.error
      ? null
      : publishedShowcaseSchema.safeParse(showcaseRaw.data);
    const showcase = renderShowcaseFrom(
      parsedShowcase?.success ? (parsedShowcase.data as never) : { collections: [], products: [] },
    );
    if ("error" in structure)
      return fail(structure.error, "Não foi possível abrir a pré-visualização.");
    if ("error" in settings)
      return fail(settings.error, "Não foi possível abrir a pré-visualização.");
    const page = structure.pages.find((item) => item.id === data.pageId);
    if (!page) return { ok: false, message: "Página não encontrada." };
    const values = settingsOf(settings.records);

    const blocks = structure.blocks[page.id] ?? [];
    const layoutIds = [
      page.headerId,
      page.footerId,
      ...structure.layouts.filter((layout) => layout.isDefault).map((layout) => layout.id),
    ].filter((id): id is string => Boolean(id));

    const imageIds = [
      ...blocks.flatMap((block) =>
        blockImages(block.component, normalizeContent(block.component, block.content)),
      ),
      ...structure.layouts
        .filter((layout) => layoutIds.includes(layout.id))
        .flatMap((layout) =>
          blockImages(layout.component, normalizeContent(layout.component, layout.content)),
        ),
      ...(page.seo.ogImage ? [page.seo.ogImage.versionId] : []),
      // The prints of the showcase appear in the catalogue and in the collections.
      ...showcase.collections.flatMap((collection) => [
        ...(collection.cover ? [collection.cover.versionId] : []),
        ...collection.prints.map((print) => print.image.versionId),
      ]),
    ];
    const pictures = await versionPictures(caller, imageIds);

    const fairList: SiteFairListing[] = fairs.error
      ? []
      : ((fairs.data ?? []) as Record<string, unknown>[]).map((row) => ({
          fairId: row["fair_id"] as string,
          name: row["name"] as string,
          edition: (row["edition"] as string | null) ?? null,
          startsOn: (row["starts_on"] as string | null) ?? null,
          endsOn: (row["ends_on"] as string | null) ?? null,
          status: row["status"] as string,
          venue: (row["venue"] as string | null) ?? null,
          published: Boolean(row["published"]),
          place: (row["place"] as string | null) ?? null,
          note: (row["note"] as SiteFairListing["note"]) ?? emptyTranslatable(),
          version: Number(row["version"] ?? 0),
          eligible: Boolean(row["eligible"]),
        }));
    const publishedFairs: PublishedFair[] = publishedFairsFrom(fairList);

    const links = buildLinkContext({
      pages: structure.pages.map((item) => ({
        id: item.id,
        systemKey: item.systemKey,
        paths: item.paths,
        anchors: Object.fromEntries(
          (structure.blocks[item.id] ?? []).flatMap((block) =>
            block.anchor ? [[block.id, block.anchor]] : [],
          ),
        ),
      })),
      collections,
      contacts: values.contacts,
      languages: values.languages,
    });

    return {
      ok: true,
      model: {
        page: {
          id: page.id,
          systemKey: page.systemKey,
          title: page.title,
          seo: page.seo,
          headerId: page.headerId,
          footerId: page.footerId,
          blocks: blocks.map((block) => ({
            id: block.id,
            component: block.component,
            content: normalizeContent(block.component, block.content) as JsonObject,
            appearance: block.appearance,
            anchor: block.anchor,
            visible: block.visible,
          })),
        },
        site: {
          links,
          menus: Object.fromEntries(
            structure.menus.map((menu) => [
              menu.id,
              menu.items
                .filter((item) => item.visible)
                .map((item) => ({
                  id: item.id,
                  parentId: item.parentId,
                  label: item.label,
                  link: item.link as unknown as Link | null,
                })),
            ]),
          ),
          layouts: Object.fromEntries(
            structure.layouts.map((layout) => [
              layout.id,
              {
                id: layout.id,
                region: layout.region,
                component: layout.component,
                content: normalizeContent(layout.component, layout.content) as JsonObject,
              },
            ]),
          ),
          defaults: {
            header: structure.layouts.find((l) => l.region === "header" && l.isDefault)?.id ?? null,
            footer: structure.layouts.find((l) => l.region === "footer" && l.isDefault)?.id ?? null,
          },
          contacts: values.contacts,
          social: values.social,
          languages: values.languages,
          messages: values.message_templates,
          pictures: Object.fromEntries(
            Object.entries(pictures).map(([id, picture]) => [
              id,
              picture.displayUrl ?? picture.thumbUrl,
            ]),
          ),
          fairs: publishedFairs,
          collections,
          showcase,
        },
      },
    };
  });

/** Everything a link can point to: pages (with the anchors of their blocks) and collections. */
export type LinkTargets = {
  pages: {
    id: string;
    title: string;
    path: string;
    marked: boolean;
    systemKey: "home" | "catalog" | null;
    blocks: { id: string; label: string; anchor: string | null }[];
  }[];
  collections: { id: string; name: string }[];
};

export const getLinkTargets = createServerFn({ method: "GET" }).handler(
  async (): Promise<Result<{ targets: LinkTargets }>> => {
    const caller = await requireActionServer("site.view");
    if (!caller) return denied;
    const [structure, collections] = await Promise.all([
      loadStructure(caller),
      loadCollectionNames(caller),
    ]);
    if ("error" in structure)
      return fail(structure.error, "Não foi possível carregar os destinos.");
    return {
      ok: true,
      targets: {
        pages: structure.pages.map((page) => ({
          id: page.id,
          title: page.title.pt || page.paths.pt,
          path: page.paths.pt,
          marked: page.marked,
          systemKey: page.systemKey,
          blocks: (structure.blocks[page.id] ?? []).map((block) => ({
            id: block.id,
            label: block.name || block.component,
            anchor: block.anchor,
          })),
        })),
        collections: Object.entries(collections).map(([id, value]) => ({ id, name: value.name })),
      },
    };
  },
);
