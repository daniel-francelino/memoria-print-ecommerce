import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";
import { AlertBanner } from "@/components/shared/admin/alert-banner";
import { PageHeader } from "@/components/shared/admin/page-header";
import { PageSkeleton } from "@/components/shared/admin/skeletons";
import { LoaderError } from "@/components/cms/common/loader-error";
import { EditingLanguageSelect } from "@/components/cms/editor/editing-language-select";
import { PublishButton } from "@/components/cms/publishing/publish-dialog";
import { OgImageField, SearchPreview } from "@/components/cms/seo/seo-parts";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import { TranslatableField } from "@/components/cms/editor/translatable-field";
import { translatableErrors, useSettingForm } from "@/hooks/cms/settings/use-setting-form";
import { Action, can } from "@/lib/shared/auth/actions";
import { requireAction } from "@/lib/shared/auth/guards";
import { adminHead } from "@/lib/shared/auth/head";
import { checkPageSeo } from "@/lib/cms/seo/seo-checks";
import { getSiteSettings } from "@/lib/cms/settings/site.functions";
import type { Language, SettingRecord } from "@/lib/shared/content/types";

export const Route = createFileRoute("/admin/_app/(cms)/site/seo")({
  head: adminHead("SEO do site"),
  beforeLoad: ({ context }) => requireAction(context, Action.Site.View),
  loader: () => getSiteSettings(),
  pendingComponent: () => <PageSkeleton rows={2} />,
  component: SiteSeoPage,
});

function SiteSeoPage() {
  const result = Route.useLoaderData();
  const { auth } = Route.useRouteContext();

  return (
    <div className="space-y-6">
      <PageHeader
        title="SEO"
        description="Os valores gerais de como o site aparece nos resultados de busca e quando é compartilhado. Cada página pode ter os seus, no separador SEO do editor da página."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "SEO" }]}
        actions={
          <>
            <EditingLanguageSelect />
            <PublishButton />
          </>
        }
      />
      {!result.ok ? (
        <LoaderError title="Não foi possível carregar o SEO" message={result.message} />
      ) : (
        <SeoForm
          key={result.settings.seo_defaults.version}
          record={result.settings.seo_defaults}
          active={result.settings.languages.value.active}
          siteUrl={result.settings.contacts.value.siteUrl}
          canEdit={can(auth, Action.Site.Settings)}
        />
      )}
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

  const warnings = checkPageSeo(
    { id: "defaults", name: "", title: form.value.title, description: form.value.description },
    [],
    active,
  );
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
        {warnings.length > 0 ? (
          <AlertBanner variant="warning" title="Sugestões para este SEO">
            <ul className="list-disc space-y-1 pl-4">
              {warnings.map((warning) => (
                <li key={`${warning.field}-${warning.language}-${warning.kind}`}>
                  {warning.message}
                </li>
              ))}
            </ul>
          </AlertBanner>
        ) : null}
        <TranslatableField
          id="title"
          label="Título"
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
          required
          rows={3}
          maxLength={160}
          value={form.value.description}
          onChange={change("description")}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "description")}
          disabled={disabled}
        />
        <OgImageField
          value={form.value.ogImage ?? null}
          onChange={(ogImage) => form.update({ ogImage })}
          disabled={disabled}
        />
        <p className="text-xs text-muted-foreground">
          Enquanto o idioma não fizer parte do endereço do site, os buscadores veem apenas a versão
          em português.
        </p>
      </SettingFormCard>

      <SearchPreview seo={form.value} siteUrl={siteUrl} image={form.value.ogImage ?? null} />
    </div>
  );
}
