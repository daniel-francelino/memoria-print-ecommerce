import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Navigation } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { LoaderError } from "@/components/cms/loader-error";
import { PageHeader } from "@/components/admin/page-header";
import { PageSkeleton } from "@/components/admin/skeletons";
import { PreviewFrame } from "@/components/cms/preview-frame";
import { PublishButton } from "@/components/cms/publish-dialog";
import { SettingFormCard } from "@/components/cms/setting-form";
import { TranslatableField } from "@/components/cms/translatable-field";
import { translatableErrors, useSettingForm } from "@/hooks/use-setting-form";
import { can } from "@/lib/auth/actions";
import { requireAction } from "@/lib/auth/guards";
import { adminHead } from "@/lib/auth/head";
import { getSiteSettings } from "@/lib/site/site.functions";
import type { PreviewSettings } from "@/lib/site/common";
import type { Language, SettingRecord, SiteSettingsMap, Translatable } from "@/lib/site/types";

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
  // What is typed in each group (saved or not), so the preview follows it.
  const [drafts, setDrafts] = useState<
    Partial<Pick<SiteSettingsMap, "navigation" | "footer" | "labels">>
  >({});
  const saved = result.ok ? result.settings : null;
  const previewSettings = useMemo<PreviewSettings | null>(
    () =>
      saved
        ? {
            navigation: drafts.navigation ?? saved.navigation.value,
            footer: drafts.footer ?? saved.footer.value,
            labels: drafts.labels ?? saved.labels.value,
            message_templates: saved.message_templates.value,
          }
        : null,
    [saved, drafts],
  );

  return (
    <div className="space-y-6">
      <PageHeader
        title="Navegação e rodapé"
        description="Textos do menu do cabeçalho, do rodapé e de botões usados em todo o site."
        breadcrumbs={[{ label: "Site", to: "/admin/site" }, { label: "Navegação e rodapé" }]}
        actions={<PublishButton />}
      />
      {!result.ok ? (
        <LoaderError title="Não foi possível carregar a navegação" message={result.message} />
      ) : (
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
          <div className="min-w-0 space-y-6">
            <TextsForm
              key={`navigation-${result.settings.navigation.version}`}
              record={result.settings.navigation}
              onDraft={(value) => setDrafts((current) => ({ ...current, navigation: value }))}
              active={result.settings.languages.value.active}
              canEdit={canEdit}
              title="Menu do cabeçalho"
              description="Os destinos são fixos; muda só o texto de cada item."
              fields={[
                { key: "collections", label: "Coleções", hint: "Leva ao catálogo.", max: 30 },
                {
                  key: "custom",
                  label: "Personalizado",
                  hint: "Leva à secção de prints personalizados da página inicial.",
                  max: 30,
                },
                {
                  key: "brand",
                  label: "A marca",
                  hint: "Leva à secção «A marca» da página inicial.",
                  max: 30,
                },
                {
                  key: "story",
                  label: "A história",
                  hint: "Leva à secção «A história» da página inicial.",
                  max: 30,
                },
                {
                  key: "headerCta",
                  label: "Botão do topo do site",
                  hint: "Leva à secção dos dois caminhos (coleções ou personalizado).",
                  max: 30,
                },
              ]}
            />
            <TextsForm
              key={`footer-${result.settings.footer.version}`}
              record={result.settings.footer}
              onDraft={(value) => setDrafts((current) => ({ ...current, footer: value }))}
              active={result.settings.languages.value.active}
              canEdit={canEdit}
              title="Rodapé"
              description="Os contatos do rodapé vêm das configurações; os links repetem o menu."
              fields={[{ key: "tagline", label: "Frase da marca", max: 160, rows: 2 }]}
            />
            <TextsForm
              key={`labels-${result.settings.labels.version}`}
              record={result.settings.labels}
              onDraft={(value) => setDrafts((current) => ({ ...current, labels: value }))}
              active={result.settings.languages.value.active}
              canEdit={canEdit}
              title="Textos gerais"
              description="Usados em todo o site."
              fields={[
                {
                  key: "printCta",
                  label: "Botão de cada print",
                  hint: "Texto do botão em cada print. A mensagem de WhatsApp que ele abre está em Configurações › Mensagens.",
                  max: 40,
                },
                { key: "close", label: "Fechar (imagem ampliada)", max: 20 },
              ]}
            />
          </div>
          {previewSettings ? (
            <div className="xl:sticky xl:top-20 xl:h-fit">
              <PreviewFrame
                page="home"
                blocks={[]}
                settings={previewSettings}
                activeLanguages={result.settings.languages.value.active}
              />
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}

/** A settings group made only of translatable texts. */
function TextsForm<K extends "navigation" | "footer" | "labels">({
  record,
  onDraft,
  active,
  canEdit,
  title,
  description,
  fields,
}: {
  record: SettingRecord<K>;
  /** Tells the page what the form holds now, for the preview. */
  onDraft: (value: SiteSettingsMap[K]) => void;
  active: Language[];
  canEdit: boolean;
  title: string;
  description: string;
  fields: { key: string; label: string; hint?: string; max: number; rows?: number }[];
}) {
  const form = useSettingForm(record);
  const value = form.value as Record<string, Translatable>;
  useEffect(() => {
    onDraft(form.value);
    // Only the value matters; onDraft changes on every render of the page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.value]);
  return (
    <SettingFormCard
      form={form}
      icon={Navigation}
      title={title}
      description={description}
      canEdit={canEdit}
      languages={active}
    >
      {fields.map((field) => (
        <TranslatableField
          key={field.key}
          id={field.key}
          label={field.label}
          required
          maxLength={field.max}
          {...(field.rows ? { rows: field.rows } : {})}
          {...(field.hint ? { hint: field.hint } : {})}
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
