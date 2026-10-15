import { useNavigate } from "@tanstack/react-router";
import { FilePlus, FilePlus2 } from "lucide-react";
import { useState } from "react";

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
import { useServerAction } from "@/hooks/shared/use-server-action";
import { addSiteBlock, createSitePage } from "@/lib/cms/pages/pages.functions";
import { pageTree } from "@/lib/shared/content/paths";
import { createPageSchema } from "@/lib/shared/content/schemas";
import { emptyTranslatable, type Language, type SitePage } from "@/lib/shared/content/types";
import { LANGUAGE_LABELS } from "@/lib/shared/language";
import { X } from "lucide-react";

import { TranslatableField } from "@/components/cms/editor/translatable-field";
import { translatableErrors } from "@/hooks/cms/settings/use-setting-form";

/** Suggests an address from a title: «Sobre nós» → «sobre-nos». */
export const slugFrom = (title: string) =>
  title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);

/** Starting points: they only put blocks on the page; after that every page works the same way. */
const TEMPLATES = [
  { value: "blank", label: "Em branco", blocks: [] as string[] },
  { value: "text", label: "Página de texto", blocks: ["richText"] },
  { value: "contact", label: "Contacto", blocks: ["richText", "contactBlock"] },
  { value: "faq", label: "Perguntas frequentes", blocks: ["faq", "contactBlock"] },
  {
    value: "custom-request",
    label: "Pedido personalizado",
    blocks: ["richText", "customRequestForm"],
  },
] as const;

/** Creates a page (title, address per language, place in the tree, starting point) and opens it. */
export function CreatePageButton({
  pages,
  activeLanguages,
  parentId = null,
}: {
  pages: SitePage[];
  activeLanguages: Language[];
  /** Pre-selected parent (a «new page inside this one» shortcut). */
  parentId?: string | null;
}) {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(emptyTranslatable());
  const [slug, setSlug] = useState(emptyTranslatable());
  const [slugTouched, setSlugTouched] = useState(false);
  const [parent, setParent] = useState<string | null>(parentId);
  const [template, setTemplate] = useState<string>("blank");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const { busy, run } = useServerAction();

  const reset = () => {
    setTitle(emptyTranslatable());
    setSlug(emptyTranslatable());
    setSlugTouched(false);
    setParent(parentId);
    setTemplate("blank");
    setErrors({});
  };

  // A page can sit up to three levels deep: only pages of the first two can be a parent.
  const parents = pageTree(pages).filter((page) => page.depth < 2);

  async function create() {
    const parsed = createPageSchema.safeParse({ parentId: parent, slug, title });
    if (!parsed.success) {
      const next: Record<string, string> = {};
      for (const issue of parsed.error.issues) next[issue.path.join(".")] ??= issue.message;
      setErrors(next);
      return;
    }
    setErrors({});
    let created = "";
    await run(
      async () => {
        const result = await createSitePage({ data: parsed.data });
        if (!result.ok) return result;
        created = result.id;
        // The starting point: its blocks, empty, in order.
        const blocks = TEMPLATES.find((item) => item.value === template)?.blocks ?? [];
        for (const component of blocks) {
          const added = await addSiteBlock({ data: { pageId: created, component } });
          if (!added.ok) return added;
        }
        return result;
      },
      {
        success: "Página criada. Preencha os blocos e marque-a para o site quando estiver pronta.",
        after: async () => {
          setOpen(false);
          reset();
          await navigate({
            to: "/admin/site/pages/$pageId",
            params: { pageId: created },
            search: {},
          });
        },
      },
    );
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
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FilePlus className="size-5 text-muted-foreground" aria-hidden="true" />
              Nova página
            </DialogTitle>
            <DialogDescription>
              Uma página feita de blocos, com o seu endereço em cada idioma. Só vai para o site
              quando for marcada e publicada.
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
                if (lang === "pt" && !slugTouched)
                  setSlug((current) => ({ ...current, pt: slugFrom(text) }));
              }}
              activeLanguages={activeLanguages}
              errors={translatableErrors(errors, "title")}
              disabled={busy}
            />
            <SelectField
              id="new-page-parent"
              label="Dentro de"
              value={parent ?? "root"}
              onValueChange={(value) => setParent(value === "root" ? null : value)}
              options={[
                { value: "root", label: "Nenhuma (primeiro nível)" },
                ...parents.map((page) => ({
                  value: page.id,
                  label: `${"— ".repeat(page.depth)}${page.title.pt || page.paths.pt}`,
                })),
              ]}
              disabled={busy}
            />
            <fieldset className="space-y-3">
              <legend className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                Endereço
                <InfoTip label="Sobre o endereço">
                  Letras minúsculas, números e hífens. Em branco em inglês ou espanhol, usa o
                  português.
                </InfoTip>
              </legend>
              {(["pt", "en", "es"] as const)
                .filter((lang) => activeLanguages.includes(lang))
                .map((lang) => (
                  <TextField
                    key={lang}
                    id={`new-page-slug-${lang}`}
                    label={LANGUAGE_LABELS[lang]}
                    required={lang === "pt"}
                    value={slug[lang]}
                    onValueChange={(value) => {
                      if (lang === "pt") setSlugTouched(true);
                      setSlug((current) => ({ ...current, [lang]: value }));
                    }}
                    maxLength={60}
                    placeholder={lang === "pt" ? "sobre-nos" : slug.pt}
                    error={errors[`slug.${lang}`]}
                    disabled={busy}
                  />
                ))}
            </fieldset>
            <SelectField
              id="new-page-template"
              label="Ponto de partida"
              value={template}
              onValueChange={setTemplate}
              options={TEMPLATES.map((item) => ({ value: item.value, label: item.label }))}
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
