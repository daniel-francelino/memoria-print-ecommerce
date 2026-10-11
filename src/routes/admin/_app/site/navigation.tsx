import { createFileRoute } from "@tanstack/react-router";
import { Navigation } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { PublishButton } from "@/components/cms/publish-dialog";
import { SettingFormCard } from "@/components/cms/setting-form";
import { TranslatableField } from "@/components/cms/translatable-field";
import { translatableErrors, useSettingForm } from "@/hooks/use-setting-form";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { getSiteSettings } from "@/lib/site/site.functions";
import type { Language, SettingRecord, Translatable } from "@/lib/site/types";

export const Route = createFileRoute("/admin/_app/site/navigation")({
  head: adminHead("Navegação e rodapé"),
  beforeLoad: ({ context }) => requireAction(context, "site.view"),
  loader: () => getSiteSettings(),
  pendingComponent: () => <PageSkeleton rows={3} />,
  component: NavigationPage,
});

function NavigationPage() {
  const result = Route.useLoaderData();
  const { auth } = Route.useRouteContext();
  const canEdit = can(auth, "site.settings");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Navegação e rodapé"
        description="Textos do menu do cabeçalho, do rodapé e de botões usados em todo o site."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Navegação e rodapé" }]}
        actions={<PublishButton />}
      />
      {!result.ok ? (
        <EmptyState title="Não foi possível carregar a navegação" description={result.message} />
      ) : (
        <>
          <TextsForm
            key={`navigation-${result.settings.navigation.version}`}
            record={result.settings.navigation}
            active={result.settings.languages.value.active}
            canEdit={canEdit}
            title="Menu do cabeçalho"
            description="Os destinos são fixos (catálogo e secções da página inicial); muda só o texto."
            fields={[
              { key: "collections", label: "Coleções (vai para o catálogo)", max: 30 },
              { key: "custom", label: "Personalizado (#custom)", max: 30 },
              { key: "brand", label: "A marca (#values)", max: 30 },
              { key: "story", label: "A história (#story)", max: 30 },
              { key: "headerCta", label: "Botão do cabeçalho (#paths)", max: 30 },
            ]}
          />
          <TextsForm
            key={`footer-${result.settings.footer.version}`}
            record={result.settings.footer}
            active={result.settings.languages.value.active}
            canEdit={canEdit}
            title="Rodapé"
            description="Os contatos do rodapé vêm das configurações; os links repetem o menu."
            fields={[{ key: "tagline", label: "Frase da marca", max: 160, rows: 2 }]}
          />
          <TextsForm
            key={`labels-${result.settings.labels.version}`}
            record={result.settings.labels}
            active={result.settings.languages.value.active}
            canEdit={canEdit}
            title="Textos gerais"
            description="Usados em todo o site."
            fields={[
              { key: "printCta", label: "Botão de cada print", max: 40 },
              { key: "close", label: "Fechar (imagem ampliada)", max: 20 },
            ]}
          />
        </>
      )}
    </div>
  );
}

/** A settings group made only of translatable texts. */
function TextsForm<K extends "navigation" | "footer" | "labels">({
  record,
  active,
  canEdit,
  title,
  description,
  fields,
}: {
  record: SettingRecord<K>;
  active: Language[];
  canEdit: boolean;
  title: string;
  description: string;
  fields: { key: string; label: string; max: number; rows?: number }[];
}) {
  const form = useSettingForm(record);
  const value = form.value as Record<string, Translatable>;
  return (
    <SettingFormCard
      form={form}
      icon={Navigation}
      title={title}
      description={description}
      canEdit={canEdit}
    >
      {fields.map((field) => (
        <TranslatableField
          key={field.key}
          id={field.key}
          label={field.label}
          required
          maxLength={field.max}
          {...(field.rows ? { rows: field.rows } : {})}
          value={value[field.key] ?? { pt: "", en: "", es: "" }}
          onChange={(lang, text) =>
            form.setValue({
              ...value,
              [field.key]: { ...value[field.key], [lang]: text },
            } as typeof form.value)
          }
          activeLanguages={active}
          errors={translatableErrors(form.errors, field.key)}
          disabled={!canEdit || form.busy}
        />
      ))}
    </SettingFormCard>
  );
}
