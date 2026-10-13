import { useNavigate, useRouter } from "@tanstack/react-router";
import { FilePlus, FilePlus2, FileText, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { TextField } from "@/components/admin/form-fields";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { translatableErrors, useCmsForm } from "@/hooks/use-setting-form";
import { useServerAction } from "@/hooks/use-server-action";
import { GENERIC_BLOCKS } from "@/lib/site/blocks";
import {
  addSiteBlock,
  createSitePage,
  deleteSitePage,
  saveSitePage,
} from "@/lib/site/pages.functions";
import { createPageSchema, savePageSchema } from "@/lib/site/schemas";
import { emptyTranslatable, type Language, type SitePage } from "@/lib/site/types";

import { SettingFormCard } from "./setting-form";
import { TranslatableField } from "./translatable-field";

/** Suggests an address from a title: «Sobre nós» → «sobre-nos». */
const slugFrom = (title: string) =>
  title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

/** Creates a new page (title and address) and opens its editor. */
export function CreatePageButton({ activeLanguages }: { activeLanguages: Language[] }) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(emptyTranslatable());
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useServerAction();

  const reset = () => {
    setTitle(emptyTranslatable());
    setSlug("");
    setSlugTouched(false);
    setErrors({});
  };

  async function create() {
    const parsed = createPageSchema.safeParse({ slug, title });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[issue.path.join(".")] ??= issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    let created = "";
    await run(() => createSitePage({ data: parsed.data }), {
      success: (result) => {
        created = result.key;
        return "Página criada. Adicione os blocos e marque-a para o site quando estiver pronta.";
      },
      after: async () => {
        setOpen(false);
        reset();
        await navigate({
          to: "/admin/site/pages/$pageKey",
          params: { pageKey: created },
          search: {},
        });
      },
    });
  }

  return (
    <>
      <Button type="button" variant="outline" onClick={() => setOpen(true)}>
        <FilePlus2 aria-hidden />
        Nova página
      </Button>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (busy) return;
          setOpen(next);
          if (!next) reset();
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FilePlus className="size-5 text-muted-foreground" aria-hidden="true" />
              Nova página
            </DialogTitle>
            <DialogDescription>
              Uma página feita de blocos (texto, imagens, perguntas, feiras…), com o seu próprio
              endereço. Só vai para o site quando for marcada e publicada.
            </DialogDescription>
          </DialogHeader>
          <form
            className="space-y-5"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
          >
            <TranslatableField
              id="new-page-title"
              label="Título"
              required
              maxLength={80}
              value={title}
              onChange={(lang, text) => {
                setTitle((current) => ({ ...current, [lang]: text }));
                if (lang === "pt" && !slugTouched) setSlug(slugFrom(text));
              }}
              activeLanguages={activeLanguages}
              errors={translatableErrors(errors, "title")}
              disabled={busy}
            />
            <TextField
              id="new-page-slug"
              label="Endereço"
              required
              value={slug}
              onValueChange={(value) => {
                setSlug(value);
                setSlugTouched(true);
              }}
              maxLength={60}
              placeholder="sobre-nos"
              hint={
                slug ? `O endereço no site será /${slug}` : "Letras minúsculas, números e hífens."
              }
              error={errors["slug"]}
              disabled={busy}
            />
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                disabled={busy}
                onClick={() => setOpen(false)}
              >
                <X aria-hidden="true" />
                Cancelar
              </Button>
              <Button type="submit" disabled={busy}>
                <FilePlus aria-hidden="true" />
                {busy ? "Criando…" : "Criar página"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** Title, address, SEO and «no site» of a new page, and deleting it. */
export function PageSettingsCard({
  page,
  activeLanguages,
  canEdit,
}: {
  page: SitePage;
  activeLanguages: Language[];
  canEdit: boolean;
}) {
  const navigate = useNavigate();
  const [confirm, setConfirm] = useState(false);
  const { busy: deleting, run } = useServerAction();
  const form = useCmsForm({
    initial: {
      page: page.key,
      slug: page.slug ?? "",
      title: page.title ?? emptyTranslatable(),
      seo: page.seo,
      published: page.published,
      version: page.version,
    },
    schema: savePageSchema,
    save: (value) => saveSitePage({ data: value }),
  });
  const disabled = !canEdit || form.busy;
  const seoChange = (field: "title" | "description") => (lang: Language, text: string) =>
    form.update({
      seo: { ...form.value.seo, [field]: { ...form.value.seo[field], [lang]: text } },
    });

  return (
    <>
      <SettingFormCard
        form={form}
        icon={FileText}
        title="Página"
        description="Título, endereço e SEO. A página só vai para o site quando está marcada e você publica."
        canEdit={canEdit}
        languages={activeLanguages}
        readOnlyText="Somente leitura: seu perfil não permite editar as páginas do site."
      >
        <div className="flex min-h-11 items-center gap-3">
          <Switch
            id="page-published"
            checked={form.value.published}
            disabled={disabled}
            onCheckedChange={(published) => form.update({ published })}
          />
          <Label htmlFor="page-published" className="font-normal">
            {form.value.published
              ? "No site (a partir da próxima publicação)"
              : "Fora do site (rascunho)"}
          </Label>
        </div>
        <TranslatableField
          id="page-title"
          label="Título"
          required
          maxLength={80}
          value={form.value.title}
          onChange={(lang, text) => form.update({ title: { ...form.value.title, [lang]: text } })}
          activeLanguages={activeLanguages}
          errors={translatableErrors(form.errors, "title")}
          disabled={disabled}
        />
        <TextField
          id="page-slug"
          label="Endereço"
          required
          value={form.value.slug}
          onValueChange={(slug) => form.update({ slug })}
          maxLength={60}
          hint={`No site: /${form.value.slug || "…"}. Mudar o endereço de uma página publicada quebra os links antigos: crie um redirecionamento.`}
          error={form.errors["slug"]}
          disabled={disabled}
        />
        <TranslatableField
          id="page-seo-title"
          label="Título para buscadores (opcional)"
          maxLength={70}
          value={form.value.seo.title}
          onChange={seoChange("title")}
          activeLanguages={activeLanguages}
          errors={translatableErrors(form.errors, "seo.title")}
          hint="Em branco: usa o título da página."
          disabled={disabled}
        />
        <TranslatableField
          id="page-seo-description"
          label="Descrição para buscadores (opcional)"
          rows={2}
          maxLength={160}
          value={form.value.seo.description}
          onChange={seoChange("description")}
          activeLanguages={activeLanguages}
          errors={translatableErrors(form.errors, "seo.description")}
          hint="Em branco: usa a descrição geral do site."
          disabled={disabled}
        />
        {canEdit ? (
          <div className="border-t border-border pt-4">
            <Button
              type="button"
              variant="outline"
              className="text-destructive"
              disabled={form.busy || deleting}
              onClick={() => setConfirm(true)}
            >
              <Trash2 aria-hidden />
              Excluir página
            </Button>
          </div>
        ) : null}
      </SettingFormCard>
      <ConfirmDialog
        open={confirm}
        onOpenChange={setConfirm}
        title={`Excluir a página «${page.title?.pt || page.slug}»?`}
        description={
          page.published
            ? "Os blocos são excluídos do conteúdo em edição. Se a página já está no site, sai na próxima publicação (e pode voltar restaurando uma versão anterior)."
            : "A página e os seus blocos são excluídos do conteúdo em edição."
        }
        confirmLabel="Excluir"
        destructive
        busy={deleting}
        onConfirm={() =>
          run(() => deleteSitePage({ data: { page: page.key } }), {
            success: "Página excluída.",
            after: () => navigate({ to: "/admin/site/pages" }),
          })
        }
      />
    </>
  );
}

/** Adds a generic block at the end of a new page and selects it. */
export function AddBlockMenu({ page, disabled }: { page: string; disabled: boolean }) {
  const router = useRouter();
  const navigate = useNavigate();
  const { busy, run } = useServerAction();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="w-full"
          disabled={disabled || busy}
        >
          <Plus aria-hidden />
          Adicionar bloco
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-72">
        <DropdownMenuLabel>Tipo de bloco</DropdownMenuLabel>
        {GENERIC_BLOCKS.map((block) => (
          <DropdownMenuItem
            key={block.type}
            className="flex-col items-start gap-0.5"
            onSelect={() => {
              let added = "";
              void run(() => addSiteBlock({ data: { page, type: block.type } }), {
                success: (result) => {
                  added = result.id;
                  return `Bloco «${block.label}» adicionado. Preencha os campos e salve.`;
                },
                after: async () => {
                  await router.invalidate();
                  await navigate({
                    to: "/admin/site/pages/$pageKey",
                    params: { pageKey: page },
                    search: { block: added },
                    replace: true,
                  });
                },
              });
            }}
          >
            <span className="font-medium">{block.label}</span>
            <span className="text-xs text-muted-foreground">{block.description}</span>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
