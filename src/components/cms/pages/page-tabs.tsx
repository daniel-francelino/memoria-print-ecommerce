import { useNavigate, useRouter } from "@tanstack/react-router";
import { Copy, FileSearch, FileText, LayoutTemplate, Settings2, Trash2, X } from "lucide-react";
import { useState } from "react";
import type { z } from "zod";

import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { InfoTip } from "@/components/shared/admin/info-tip";
import { Button } from "@/components/shared/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/shared/ui/dialog";
import { Label } from "@/components/shared/ui/label";
import { Switch } from "@/components/shared/ui/switch";
import { translatableErrors, useCmsForm } from "@/hooks/cms/settings/use-setting-form";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { LANGUAGE_LABELS } from "@/lib/shared/language";
import { deleteSitePage, duplicateSitePage, saveSitePage } from "@/lib/cms/pages/pages.functions";
import { pageTree } from "@/lib/shared/content/paths";
import { savePageSchema } from "@/lib/shared/content/schemas";
import { emptyTranslatable, type Language, type SiteLayout, type SitePage } from "@/lib/shared/content/types";

import { slugFrom } from "./page-parts";
import { OgImageField, SearchPreview } from "@/components/cms/seo/seo-parts";
import { SettingFormCard } from "@/components/cms/settings/setting-form";
import { TranslatableField } from "@/components/cms/editor/translatable-field";
import { SectionCard } from "@/components/shared/admin/section-card";

const metaSchema = savePageSchema.omit({ pageId: true, version: true });
type Meta = z.infer<typeof metaSchema>;

/** The form behind the tabs Layout, SEO and Definições: each saves the whole page, changing its part. */
function usePageMeta(page: SitePage) {
  return useCmsForm<Meta, Meta>({
    initial: {
      slug: page.slug,
      title: page.title,
      seo: {
        title: page.seo.title,
        description: page.seo.description,
        ogImage: page.seo.ogImage ?? null,
        noindex: page.seo.noindex ?? false,
      },
      parentId: page.parentId,
      headerId: page.headerId,
      footerId: page.footerId,
      marked: page.marked,
    },
    schema: metaSchema as never,
    save: (value) => saveSitePage({ data: { ...value, pageId: page.id, version: page.version } }),
  });
}

const DEFAULT = "default";

/** Which header and which footer this page uses (or the site's default). */
export function LayoutTab({
  page,
  layouts,
  canEdit,
}: {
  page: SitePage;
  layouts: SiteLayout[];
  canEdit: boolean;
}) {
  const form = usePageMeta(page);
  const disabled = !canEdit || form.busy;
  const options = (region: "header" | "footer") => {
    const own = layouts.filter((layout) => layout.region === region);
    const fallback = own.find((layout) => layout.isDefault);
    return [
      { value: DEFAULT, label: `Padrão do site${fallback ? ` (${fallback.name})` : ""}` },
      ...own
        .filter((layout) => !layout.isDefault)
        .map((layout) => ({ value: layout.id, label: layout.name })),
    ];
  };
  return (
    <SettingFormCard
      form={form}
      icon={LayoutTemplate}
      title="Cabeçalho e rodapé"
      description="O que aparece no topo e no fim desta página. Os layouts criam-se e editam-se em «Cabeçalhos e rodapés»."
      canEdit={canEdit}
      readOnlyText="Somente leitura: seu perfil não permite mudar a estrutura do site."
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField
          id="page-header"
          label="Cabeçalho"
          value={form.value.headerId ?? DEFAULT}
          onValueChange={(value) => form.update({ headerId: value === DEFAULT ? null : value })}
          options={options("header")}
          disabled={disabled}
        />
        <SelectField
          id="page-footer"
          label="Rodapé"
          value={form.value.footerId ?? DEFAULT}
          onValueChange={(value) => form.update({ footerId: value === DEFAULT ? null : value })}
          options={options("footer")}
          disabled={disabled}
        />
      </div>
    </SettingFormCard>
  );
}

/** The SEO of this page; empty texts use the general ones. */
export function SeoTab({
  page,
  active,
  siteUrl,
  defaults,
  canEdit,
}: {
  page: SitePage;
  active: Language[];
  siteUrl: string;
  defaults: {
    title: Record<Language, string>;
    description: Record<Language, string>;
    ogImage?: { versionId: string } | null | undefined;
  };
  canEdit: boolean;
}) {
  const form = usePageMeta(page);
  const disabled = !canEdit || form.busy;
  const seo = form.value.seo;
  const change = (field: "title" | "description") => (lang: Language, text: string) =>
    form.update({ seo: { ...seo, [field]: { ...seo[field], [lang]: text } } });
  const merged = {
    title: {
      pt: seo.title.pt || defaults.title.pt,
      en: seo.title.en || defaults.title.en,
      es: seo.title.es || defaults.title.es,
    },
    description: {
      pt: seo.description.pt || defaults.description.pt,
      en: seo.description.en || defaults.description.en,
      es: seo.description.es || defaults.description.es,
    },
  };
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
      <SettingFormCard
        form={form}
        icon={FileSearch}
        title="SEO da página"
        description="Em branco: usa o título e a descrição gerais."
        canEdit={canEdit}
        languages={active}
      >
        <TranslatableField
          id="seo-title"
          label="Título"
          maxLength={70}
          value={seo.title}
          placeholders={defaults.title}
          onChange={change("title")}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "seo.title")}
          disabled={disabled}
        />
        <TranslatableField
          id="seo-description"
          label="Descrição"
          rows={3}
          maxLength={160}
          value={seo.description}
          placeholders={defaults.description}
          onChange={change("description")}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "seo.description")}
          disabled={disabled}
        />
        <OgImageField
          value={seo.ogImage ?? null}
          onChange={(ogImage) => form.update({ seo: { ...seo, ogImage } })}
          disabled={disabled}
        />
        <div className="space-y-1">
          <div className="flex min-h-11 items-center gap-3">
            <Switch
              id="seo-noindex"
              checked={seo.noindex}
              disabled={disabled}
              onCheckedChange={(noindex) => form.update({ seo: { ...seo, noindex } })}
            />
            <Label htmlFor="seo-noindex" className="font-normal">
              Esconder esta página dos buscadores
            </Label>
            <InfoTip label="Sobre esconder dos buscadores">
              A página continua acessível a quem tem o link, mas não entra no sitemap nem nos
              resultados de busca.
            </InfoTip>
          </div>
        </div>
      </SettingFormCard>
      <SearchPreview
        seo={merged}
        siteUrl={siteUrl}
        image={seo.ogImage ?? defaults.ogImage ?? null}
        path={page.paths.pt === "/" ? "" : page.paths.pt}
      />
    </div>
  );
}

/** Title, address per language, place in the tree and «on the site»; duplicate and delete. */
export function SettingsTab({
  page,
  pages,
  active,
  canEdit,
  canStructure,
}: {
  page: SitePage;
  pages: SitePage[];
  active: Language[];
  canEdit: boolean;
  canStructure: boolean;
}) {
  const form = usePageMeta(page);
  const system = page.systemKey !== null;
  const structural = canStructure && !form.busy;
  const disabled = !canEdit || form.busy;

  // A page can go inside any other that is not itself, one of its descendants or already two deep.
  const descendants = new Set<string>();
  const collect = (id: string) => {
    for (const child of pages.filter((item) => item.parentId === id)) {
      descendants.add(child.id);
      collect(child.id);
    }
  };
  collect(page.id);
  const parents = pageTree(pages).filter(
    (item) => item.id !== page.id && !descendants.has(item.id) && item.depth < 2,
  );

  return (
    <div className="space-y-6">
      <SettingFormCard
        form={form}
        icon={Settings2}
        title="Definições da página"
        description="O título, o endereço em cada idioma e se a página entra no site."
        canEdit={canEdit}
        languages={active}
      >
        <TranslatableField
          id="page-title"
          label="Título"
          required
          maxLength={80}
          value={form.value.title}
          onChange={(lang, text) => form.update({ title: { ...form.value.title, [lang]: text } })}
          activeLanguages={active}
          errors={translatableErrors(form.errors, "title")}
          disabled={disabled}
        />

        <fieldset className="space-y-2 rounded-2xl border border-border px-4 pb-4 pt-1">
          <legend className="px-1 text-sm font-semibold text-foreground">
            <span className="inline-flex items-center gap-1.5">
              Slug
              <InfoTip label="Sobre o slug">
                {page.systemKey === "home"
                  ? "Em branco, a página inicial fica na raiz do site (/). Se lhe der um slug, a raiz passa a levar para ele."
                  : "Use letras minúsculas, números e hífens. Em branco em inglês ou espanhol, usa o português."}
              </InfoTip>
            </span>
          </legend>
          <div className="grid gap-3 sm:grid-cols-3">
            {(["pt", "en", "es"] as const)
              .filter((lang) => active.includes(lang))
              .map((lang) => (
                <TextField
                  key={lang}
                  id={`page-slug-${lang}`}
                  label={LANGUAGE_LABELS[lang]}
                  required={lang === "pt" && page.systemKey !== "home"}
                  value={form.value.slug[lang]}
                  onValueChange={(value) =>
                    form.update({ slug: { ...form.value.slug, [lang]: value.toLowerCase() } })
                  }
                  maxLength={60}
                  placeholder={lang === "pt" ? "" : form.value.slug.pt}
                  error={form.errors[`slug.${lang}`]}
                  disabled={!structural}
                />
              ))}
          </div>
          <SelectField
            id="page-parent"
            label="Dentro de"
            value={form.value.parentId ?? "root"}
            onValueChange={(value) => form.update({ parentId: value === "root" ? null : value })}
            options={[
              { value: "root", label: "Nenhuma (primeiro nível)" },
              ...parents.map((item) => ({
                value: item.id,
                label: `${"— ".repeat(item.depth)}${item.title.pt || item.paths.pt}`,
              })),
            ]}
            disabled={!structural || page.systemKey === "home"}
          />
          <p className="text-xs text-muted-foreground">
            Slug atual: <code className="rounded bg-areia-escura px-1">{page.paths.pt}</code>
          </p>
        </fieldset>

        <div className="space-y-1">
          <div className="flex min-h-11 items-center gap-3">
            <Switch
              id="page-marked"
              checked={form.value.marked}
              disabled={!structural}
              onCheckedChange={(marked) => form.update({ marked })}
            />
            <Label htmlFor="page-marked" className="font-normal">
              {form.value.marked ? "Entra no site na próxima publicação" : "Fora do site"}
            </Label>
            <InfoTip label="Sobre entrar no site">
              Nada vai para o site antes de «Publicar». Uma página fora do site continua guardada
              aqui.
            </InfoTip>
          </div>
        </div>
      </SettingFormCard>

      {!system && canStructure ? <PageActions page={page} active={active} /> : null}
    </div>
  );
}

/** Duplicating and deleting a page. */
function PageActions({ page, active }: { page: SitePage; active: Language[] }) {
  const router = useRouter();
  const navigate = useNavigate();
  const { busy, run } = useServerAction();
  const [confirm, setConfirm] = useState(false);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState({ ...page.title, pt: `${page.title.pt} (cópia)` });
  const [slug, setSlug] = useState({ ...emptyTranslatable(), pt: `${page.slug.pt}-copia` });
  const [error, setError] = useState<string | null>(null);

  async function duplicate() {
    setError(null);
    let created = "";
    const done = await run(
      async () => {
        const result = await duplicateSitePage({
          data: { pageId: page.id, slug, title },
        });
        if (result.ok) created = result.id;
        return result;
      },
      {
        success: "Página duplicada. A cópia fica fora do site até ser marcada.",
        after: async () => {
          setOpen(false);
          await navigate({
            to: "/admin/site/pages/$pageId",
            params: { pageId: created },
            search: {},
          });
        },
      },
    );
    if (!done) setError("Não foi possível duplicar: confirme o título e o endereço.");
  }

  return (
    <SectionCard className="space-y-3">
      <h2 className="flex items-center gap-2 heading-card text-foreground">
        <FileText className="size-5 text-muted-foreground" aria-hidden="true" />
        Duplicar ou excluir
        <InfoTip label="Sobre duplicar e excluir">
          Duplicar copia os blocos próprios (os partilhados continuam partilhados). Excluir apaga a
          página e os seus blocos próprios; links que apontem para ela passam a ser avisados ao
          publicar.
        </InfoTip>
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="outline" onClick={() => setOpen(true)}>
          <Copy aria-hidden />
          Duplicar a página
        </Button>
        <Button
          type="button"
          variant="outline"
          className="text-destructive"
          onClick={() => setConfirm(true)}
        >
          <Trash2 aria-hidden />
          Excluir a página
        </Button>
      </div>

      <Dialog open={open} onOpenChange={(next) => !busy && setOpen(next)}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Copy className="size-5 text-muted-foreground" aria-hidden="true" />
              Duplicar «{page.title.pt}»
            </DialogTitle>
            <DialogDescription>Dê à cópia um título e um endereço próprios.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <TranslatableField
              id="copy-title"
              label="Título"
              required
              maxLength={80}
              value={title}
              onChange={(lang, text) => {
                setTitle((current) => ({ ...current, [lang]: text }));
                if (lang === "pt") setSlug((current) => ({ ...current, pt: slugFrom(text) }));
              }}
              activeLanguages={active}
              disabled={busy}
            />
            <TextField
              id="copy-slug"
              label="Endereço em português"
              required
              value={slug.pt}
              onValueChange={(value) => setSlug((current) => ({ ...current, pt: value }))}
              maxLength={60}
              disabled={busy}
            />
            {error ? <p className="text-sm text-destructive">{error}</p> : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>
              <X aria-hidden="true" />
              Cancelar
            </Button>
            <Button type="button" loading={busy} onClick={() => void duplicate()} loadingLabel="Duplicando…">
              <Copy aria-hidden="true" />
              Duplicar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Excluir a página «${page.title.pt}»?`}
        description="A página e os seus blocos próprios são excluídos. Se já está no site, sai na próxima publicação."
        confirmLabel="Excluir"
        destructive
        busy={busy}
        onConfirm={() =>
          run(() => deleteSitePage({ data: { pageId: page.id } }), {
            success: "Página excluída.",
            after: async () => {
              await navigate({ to: "/admin/site/pages" });
              await router.invalidate();
            },
          })
        }
      />
    </SectionCard>
  );
}
