import { useQuery } from "@tanstack/react-query";
import { Link2 } from "lucide-react";

import { SelectField, TextField } from "@/components/shared/admin/form-fields";
import { Checkbox } from "@/components/shared/ui/checkbox";
import { Label } from "@/components/shared/ui/label";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { LINK_KINDS, emptyLink, type Link, type LinkKind } from "@/lib/shared/content/link";
import { getLinkTargets, type LinkTargets } from "@/lib/cms/publishing/render.functions";
import { emptyTranslatable, type Language, type Translatable } from "@/lib/shared/content/types";

import { TranslatableField } from "@/components/cms/editor/translatable-field";

const NONE = "none";

/** What a link can point to, cached for the screen (pages, their sections, collections). */
export function useLinkTargets() {
  return useQuery({
    queryKey: ["site-link-targets"],
    queryFn: () => getLinkTargets(),
    staleTime: 30_000,
  });
}

/** A short description of where a link goes, for lists. */
export function describeLink(link: Link | null | undefined, targets: LinkTargets | null): string {
  if (!link) return "Sem link";
  const page = (id: string) => targets?.pages.find((item) => item.id === id);
  switch (link.kind) {
    case "page":
      return `Página: ${page(link.pageId)?.title ?? "(removida)"}`;
    case "anchor": {
      const target = page(link.pageId);
      const block = target?.blocks.find((item) => item.id === link.blockId);
      return `Secção: ${target?.title ?? "(página removida)"} › ${block?.label ?? "(removida)"}`;
    }
    case "collection":
      return `Coleção: ${targets?.collections.find((item) => item.id === link.collectionId)?.name ?? "(removida)"}`;
    case "url":
      return `Endereço: ${link.url || "(vazio)"}`;
    case "whatsapp":
      return `WhatsApp: «${link.message.pt || "…"}»`;
    case "email":
      return "Email";
  }
}

/**
 * Picks where something leads: a page, a section of a page, a collection, an address, WhatsApp or
 * email. Used by menus, buttons, cards and the footer, so a destination is chosen the same way
 * everywhere (the link keeps ids, never addresses).
 */
export function LinkPicker({
  id,
  label,
  hint,
  value,
  onChange,
  optional = false,
  activeLanguages,
  error,
  disabled,
}: {
  id: string;
  label: string;
  hint?: string | undefined;
  value: Link | null;
  onChange: (value: Link | null) => void;
  /** The link may be left out (a button without one is not shown). */
  optional?: boolean;
  activeLanguages: Language[];
  error?: string | undefined;
  disabled?: boolean | undefined;
}) {
  const targets = useLinkTargets();
  const data = targets.data?.ok ? targets.data.targets : null;
  const kind = value?.kind ?? NONE;
  const off = disabled ?? false;

  const setKind = (next: string) => {
    if (next === NONE) return onChange(null);
    if (next === value?.kind) return;
    onChange(emptyLink(next as LinkKind));
  };

  const pages = data?.pages ?? [];
  const opensInNewTab =
    value && "newTab" in value ? (
      <div className="flex min-h-9 items-center gap-2">
        <Checkbox
          id={`${id}-newtab`}
          checked={Boolean(value.newTab)}
          disabled={off}
          onCheckedChange={(checked) => onChange({ ...value, newTab: checked === true } as Link)}
        />
        <Label htmlFor={`${id}-newtab`} className="font-normal">
          Abrir noutra aba
        </Label>
      </div>
    ) : null;

  return (
    <fieldset className="space-y-2 rounded-2xl border border-border px-4 pb-4 pt-1">
      <legend className="flex items-center gap-1.5 px-1 text-sm font-semibold text-foreground">
        <Link2 className="size-4 text-muted-foreground" aria-hidden />
        {label}
      </legend>
      {hint ? <p className="-mt-1 text-xs text-muted-foreground">{hint}</p> : null}

      <SelectField
        id={`${id}-kind`}
        label="Para onde leva"
        value={kind}
        onValueChange={setKind}
        options={[
          ...(optional ? [{ value: NONE, label: "Sem link (o botão não aparece)" }] : []),
          ...LINK_KINDS.map((item) => ({ value: item.kind, label: item.label })),
        ]}
        placeholder="Escolha o destino"
        error={!value && !optional ? error : undefined}
        disabled={off}
      />

      {targets.isLoading && value && ["page", "anchor", "collection"].includes(value.kind) ? (
        <Skeleton
          role="status"
          aria-label="Carregando os destinos"
          className="h-10 w-full rounded-md"
        />
      ) : null}

      {value?.kind === "page" || value?.kind === "anchor" ? (
        <SelectField
          id={`${id}-page`}
          label="Página"
          value={value.pageId}
          onValueChange={(pageId) =>
            onChange(
              value.kind === "anchor" ? { ...value, pageId, blockId: "" } : { ...value, pageId },
            )
          }
          options={pages.map((page) => ({
            value: page.id,
            label: `${page.title} (${page.path})${page.marked ? "" : " — fora do site"}`,
          }))}
          placeholder="Escolha a página"
          error={error}
          disabled={off}
        />
      ) : null}

      {value?.kind === "anchor" ? (
        <SelectField
          id={`${id}-block`}
          label="Secção da página"
          value={value.blockId}
          onValueChange={(blockId) => onChange({ ...value, blockId })}
          options={(pages.find((page) => page.id === value.pageId)?.blocks ?? [])
            .filter((block) => block.anchor)
            .map((block) => ({ value: block.id, label: `${block.label} (#${block.anchor})` }))}
          placeholder="Escolha a secção"
          error={error}
          disabled={off || !value.pageId}
        />
      ) : null}
      {value?.kind === "anchor" &&
      value.pageId &&
      !(pages.find((page) => page.id === value.pageId)?.blocks ?? []).some(
        (block) => block.anchor,
      ) ? (
        <p className="text-xs text-muted-foreground">
          Esta página ainda não tem blocos com âncora. Dê uma âncora ao bloco no editor da página.
        </p>
      ) : null}

      {value?.kind === "collection" ? (
        <SelectField
          id={`${id}-collection`}
          label="Coleção"
          value={value.collectionId}
          onValueChange={(collectionId) => onChange({ ...value, collectionId })}
          options={(data?.collections ?? []).map((item) => ({ value: item.id, label: item.name }))}
          placeholder="Escolha a coleção"
          error={error}
          disabled={off}
        />
      ) : null}

      {value?.kind === "url" ? (
        <TextField
          id={`${id}-url`}
          label="Endereço"
          hint="Um endereço completo (https://…) ou um caminho do site, como /catalog."
          value={value.url}
          onValueChange={(url) => onChange({ ...value, url })}
          maxLength={500}
          error={error}
          disabled={off}
        />
      ) : null}

      {value?.kind === "whatsapp" ? (
        <TranslatableField
          id={`${id}-message`}
          label="Mensagem já escrita"
          hint="Aceita {{print}} e {{collection}}. O número vem das Configurações."
          required
          rows={2}
          maxLength={300}
          value={value.message}
          onChange={(lang, text) =>
            onChange({ ...value, message: { ...value.message, [lang]: text } as Translatable })
          }
          activeLanguages={activeLanguages}
          errors={error ? { pt: error } : {}}
          disabled={off}
        />
      ) : null}

      {value?.kind === "email" ? (
        <TranslatableField
          id={`${id}-subject`}
          label="Assunto"
          maxLength={120}
          value={value.subject ?? emptyTranslatable()}
          onChange={(lang, text) =>
            onChange({
              ...value,
              subject: { ...(value.subject ?? emptyTranslatable()), [lang]: text } as Translatable,
            })
          }
          activeLanguages={activeLanguages}
          disabled={off}
        />
      ) : null}

      {opensInNewTab}
    </fieldset>
  );
}
