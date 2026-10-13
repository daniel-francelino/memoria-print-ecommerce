import { createFileRoute } from "@tanstack/react-router";
import { Search } from "lucide-react";

import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { LoaderError } from "@/components/cms/loader-error";
import { EditingLanguageSelect } from "@/components/cms/editing-language-select";
import { PublishButton } from "@/components/cms/publish-dialog";
import { OgImageField, SearchPreview } from "@/components/cms/seo-parts";
import { SettingFormCard } from "@/components/cms/setting-form";
import { TranslatableField } from "@/components/cms/translatable-field";
import { translatableErrors, useSettingForm } from "@/hooks/use-setting-form";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { getSiteSettings } from "@/lib/site/site.functions";
import type { Language, SettingRecord } from "@/lib/site/types";

export const Route = createFileRoute("/admin/_app/site/seo")({
  head: adminHead("SEO do site"),
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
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
          canEdit={can(auth, "site.settings")}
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
        <OgImageField
          value={form.value.ogImage ?? null}
          onChange={(ogImage) => form.update({ ogImage })}
          emptyText="Imagem atual do site (fotografia da sala)"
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
