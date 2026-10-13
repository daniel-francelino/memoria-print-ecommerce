import { useQuery } from "@tanstack/react-query";
import { Eye, FileSearch, Search } from "lucide-react";
import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";

import { EmptyState } from "@/components/admin/empty-state";
import { LoaderError } from "@/components/cms/loader-error";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { ImagePickField } from "@/components/cms/image-pick-field";
import { PublishButton } from "@/components/cms/publish-dialog";
import { SettingFormCard } from "@/components/cms/setting-form";
import { TranslatableField } from "@/components/cms/translatable-field";
import { translatableErrors, useCmsForm, useSettingForm } from "@/hooks/use-setting-form";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { LANGUAGE_LABELS } from "@/lib/language";
import { pageLabels, pagePaths } from "@/lib/site/blocks";
import { getSiteImagePictures } from "@/lib/site/media.functions";
import { listSitePages, saveSitePageSeo } from "@/lib/site/pages.functions";
import { pageSeoSchema } from "@/lib/site/schemas";
import { getSiteSettings } from "@/lib/site/site.functions";
import {
  isFixedPage,
  type Language,
  type SettingRecord,
  type SeoSettings,
  type SitePage,
  type SitePageKey,
} from "@/lib/site/types";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/admin/_app/site/seo")({
  head: adminHead("SEO do site"),
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  loader: async () => {
    const [settings, pages] = await Promise.all([getSiteSettings(), listSitePages()]);
    return { settings, pages };
  },
  pendingComponent: () => <PageSkeleton rows={2} />,
  component: SiteSeoPage,
});

function SiteSeoPage() {
  const { settings: result, pages } = Route.useLoaderData();
  const { auth } = Route.useRouteContext();

  return (
    <div className="space-y-6">
      <PageHeader
        title="SEO"
        description="Como o site aparece nos resultados de busca e quando é compartilhado."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "SEO" }]}
        actions={<PublishButton />}
      />
      {!result.ok ? (
        <LoaderError title="Não foi possível carregar o SEO" message={result.message} />
      ) : (
        <SeoForm
          key={result.settings.seo_defaults.version}
          record={result.settings.seo_defaults}
          active={result.settings.languages.value.active}
          siteUrl={result.settings.contacts.value.siteUrl}
          canEdit={can(auth, "site.settings")}
        />
      )}
      {result.ok && pages.ok
        ? pages.pages
            // New pages have their SEO in their own settings (Páginas).
            .filter((page): page is SitePage & { key: SitePageKey } => isFixedPage(page.key))
            .sort((a, b) => (a.key === "home" ? -1 : b.key === "home" ? 1 : 0))
            .map((page) => (
              <PageSeoForm
                key={`${page.key}-${page.version}`}
                page={page}
                defaults={result.settings.seo_defaults.value}
                siteUrl={result.settings.contacts.value.siteUrl}
                active={result.settings.languages.value.active}
                canEdit={can(auth, "site.settings")}
              />
            ))
        : null}
    </div>
  );
}

function SeoForm({
  record,
  active,
  siteUrl,
  canEdit,
}: {
  record: SettingRecord<"seo_defaults">;
  active: Language[];
  siteUrl: string;
  canEdit: boolean;
}) {
  const form = useSettingForm(record);
  const disabled = !canEdit || form.busy;
  const change = (field: "title" | "description") => (lang: Language, text: string) =>
    form.update({ [field]: { ...form.value[field], [lang]: text } });
  const ogImage = form.value.ogImage ?? null;
  const [pickedUrl, setPickedUrl] = useState<Record<string, string | null>>({});
  const picture = useQuery({
    queryKey: ["site-image-pictures", ogImage?.versionId ?? ""],
    queryFn: () => getSiteImagePictures({ data: { ids: ogImage ? [ogImage.versionId] : [] } }),
    enabled: Boolean(ogImage && !(ogImage.versionId in pickedUrl)),
  });
  const ogUrl = ogImage
    ? (pickedUrl[ogImage.versionId] ??
      (picture.isLoading
        ? undefined
        : picture.data?.ok
          ? picture.data.pictures[ogImage.versionId]?.thumbUrl
          : null))
    : null;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <SettingFormCard
        form={form}
        icon={Search}
        title="Título e descrição"
        description="Valores usados por todas as páginas do site enquanto elas não tiverem valores próprios."
        canEdit={canEdit}
        languages={active}
      >
        <TranslatableField
          id="title"
          label="Título"
          hint="Até 70 caracteres; os buscadores cortam o que passar."
          required
          maxLength={70}
          value={form.value.title}
          onChange={change("title")}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "title")}
          disabled={disabled}
        />
        <TranslatableField
          id="description"
          label="Descrição"
          hint="Até 160 caracteres: uma frase que convide a entrar."
          required
          rows={3}
          maxLength={160}
          value={form.value.description}
          onChange={change("description")}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "description")}
          disabled={disabled}
        />
        <ImagePickField
          label="Imagem de compartilhamento"
          hint="Mostrada quando uma página é compartilhada (redes, mensagens). Ideal: 1200 × 630 px."
          value={ogImage}
          pictureUrl={ogUrl}
          emptyText="Imagem atual do site (fotografia da sala)"
          onChange={(next, url) => {
            if (next && url !== undefined)
              setPickedUrl((current) => ({ ...current, [next.versionId]: url }));
            form.update({ ogImage: next });
          }}
          disabled={disabled}
        />
        <p className="text-xs text-muted-foreground">
          Enquanto o idioma não fizer parte do endereço do site, os buscadores veem apenas a versão
          em português.
        </p>
      </SettingFormCard>

      <SearchPreview seo={form.value} active={active} siteUrl={siteUrl} />
    </div>
  );
}

/** How the result might look in a search engine, per language (falls back to Portuguese). */
function SearchPreview({
  seo,
  active,
  siteUrl,
  path = "",
  sticky = true,
}: {
  seo: Pick<SeoSettings, "title" | "description">;
  active: Language[];
  siteUrl: string;
  /** Address of the page, shown after the site (the home has none). */
  path?: string;
  sticky?: boolean;
}) {
  const [lang, setLang] = useState<Language>("pt");
  const title = seo.title[lang] || seo.title.pt;
  const description = seo.description[lang] || seo.description.pt;
  const host = siteUrl.replace(/^https?:\/\//, "").replace(/\/$/, "");

  return (
    <aside
      className={cn(
        "h-fit space-y-3 rounded-2xl border border-border bg-card p-5",
        sticky ? "lg:sticky lg:top-20" : "",
      )}
    >
      <h2 className="flex items-center gap-2 font-display text-xl text-foreground">
        <Eye className="size-5 text-muted-foreground" aria-hidden="true" />
        Pré-visualização
      </h2>
      <div role="group" aria-label="Idioma da pré-visualização" className="flex flex-wrap gap-1">
        {active.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={item === lang}
            onClick={() => setLang(item)}
            className={cn(
              "min-h-9 rounded-full border px-3 text-xs",
              item === lang
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border text-foreground hover:bg-accent",
            )}
          >
            {LANGUAGE_LABELS[item]}
          </button>
        ))}
      </div>
      <div className="space-y-1 rounded-xl border border-border bg-background p-4">
        <p className="truncate text-xs text-muted-foreground">
          {host || "memoriaprint.pt"}
          {path}
        </p>
        <p className="line-clamp-2 text-lg leading-snug text-azul">{title || "Sem título"}</p>
        <p className="line-clamp-3 text-sm text-muted-foreground">
          {description || "Sem descrição."}
        </p>
      </div>
      <p className="text-xs text-muted-foreground">
        Aproximação: cada buscador decide como mostra o resultado.
      </p>
    </aside>
  );
}

/** SEO of one page; empty texts use the defaults above. */
function PageSeoForm({
  page,
  defaults,
  active,
  siteUrl,
  canEdit,
}: {
  page: SitePage & { key: SitePageKey };
  defaults: SeoSettings;
  active: Language[];
  siteUrl: string;
  canEdit: boolean;
}) {
  const form = useCmsForm({
    initial: page.seo,
    schema: pageSeoSchema,
    save: (seo) => saveSitePageSeo({ data: { page: page.key, seo, version: page.version } }),
  });
  const disabled = !canEdit || form.busy;
  const change = (field: "title" | "description") => (lang: Language, text: string) =>
    form.update({ [field]: { ...form.value[field], [lang]: text } });

  // Empty texts use the general ones, so the preview shows what the search engine would.
  const merged = {
    title: {
      pt: form.value.title.pt || defaults.title.pt,
      en: form.value.title.en || defaults.title.en,
      es: form.value.title.es || defaults.title.es,
    },
    description: {
      pt: form.value.description.pt || defaults.description.pt,
      en: form.value.description.en || defaults.description.en,
      es: form.value.description.es || defaults.description.es,
    },
  };

  return (
    <div
      id={`seo-${page.key}`}
      className="grid scroll-mt-20 gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]"
    >
      <SettingFormCard
        form={form}
        icon={FileSearch}
        title={`Página «${pageLabels[page.key]}» (${pagePaths[page.key]})`}
        description="Em branco: usa o título e a descrição gerais acima."
        canEdit={canEdit}
        languages={active}
      >
        <TranslatableField
          id={`${page.key}-title`}
          label="Título"
          maxLength={70}
          value={form.value.title}
          placeholders={defaults.title}
          onChange={change("title")}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "title")}
          disabled={disabled}
        />
        <TranslatableField
          id={`${page.key}-description`}
          label="Descrição"
          rows={2}
          maxLength={160}
          value={form.value.description}
          placeholders={defaults.description}
          onChange={change("description")}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "description")}
          disabled={disabled}
        />
      </SettingFormCard>
      <SearchPreview
        seo={merged}
        active={active}
        siteUrl={siteUrl}
        path={page.key === "home" ? "" : pagePaths[page.key]}
        sticky={false}
      />
    </div>
  );
}
