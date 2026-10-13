import { Library } from "lucide-react";
import { useEffect } from "react";
import { z } from "zod";

import { SelectField, TextField } from "@/components/admin/form-fields";
import { useCmsForm } from "@/hooks/use-setting-form";
import {
  BACKGROUNDS,
  SPACINGS,
  appearanceSchema,
  blockSchema,
  componentDef,
  normalizeContent,
  type Appearance,
  type BlockContent,
} from "@/lib/site/blocks";
import { saveSiteBlock } from "@/lib/site/pages.functions";
import { ACCENTS, accentLabels, type Language, type PlacedBlock } from "@/lib/site/types";

import { BlockFields, type BlockPictures } from "./block-fields";
import { componentIcon } from "./component-icons";
import { SettingFormCard } from "./setting-form";

type Value = {
  content: BlockContent;
  appearance: Appearance;
  anchor: string;
  name: string;
};

const DEFAULT = "default";

/** How the block looks (names of the palette only) and where it can be linked to. */
function BlockOptions({
  value,
  onChange,
  errors,
  appearanceOptions,
  shared,
  disabled,
}: {
  value: Value;
  onChange: (next: Partial<Value>) => void;
  errors: Record<string, string>;
  appearanceOptions: { background?: boolean; spacing?: boolean; accent?: boolean };
  shared: boolean;
  disabled: boolean;
}) {
  const set = (patch: Partial<Appearance>) => {
    const next: Record<string, unknown> = { ...value.appearance, ...patch };
    for (const key of Object.keys(next)) if (next[key] === undefined) delete next[key];
    onChange({ appearance: next as Appearance });
  };
  return (
    <fieldset className="space-y-3 rounded-2xl border border-border px-4 pb-4 pt-1">
      <legend className="px-1 text-sm font-semibold text-foreground">Aparência e âncora</legend>
      <div className="grid gap-4 sm:grid-cols-2">
        {shared ? (
          <div className="sm:col-span-2">
            <TextField
              id="block-name"
              label="Nome na biblioteca"
              required
              hint="Só a equipa vê este nome; serve para encontrar o bloco ao reutilizá-lo."
              value={value.name}
              onValueChange={(name) => onChange({ name })}
              maxLength={80}
              error={errors["name"]}
              disabled={disabled}
            />
          </div>
        ) : null}
        {appearanceOptions.background ? (
          <SelectField
            id="block-background"
            label="Fundo"
            value={value.appearance.background ?? DEFAULT}
            onValueChange={(background) =>
              set({
                background:
                  background === DEFAULT ? undefined : (background as Appearance["background"]),
              })
            }
            options={[
              { value: DEFAULT, label: "Padrão do bloco" },
              ...BACKGROUNDS.map((item) => ({ value: item.value, label: item.label })),
            ]}
            disabled={disabled}
          />
        ) : null}
        {appearanceOptions.spacing ? (
          <SelectField
            id="block-spacing"
            label="Espaço extra por cima e por baixo"
            value={value.appearance.spacing ?? "none"}
            onValueChange={(spacing) =>
              set({ spacing: spacing === "none" ? undefined : (spacing as Appearance["spacing"]) })
            }
            options={SPACINGS.map((item) => ({ value: item.value, label: item.label }))}
            disabled={disabled}
          />
        ) : null}
        {appearanceOptions.accent ? (
          <SelectField
            id="block-accent"
            label="Cor de destaque"
            value={value.appearance.accent ?? "terracota"}
            onValueChange={(accent) => set({ accent: accent as Appearance["accent"] })}
            options={ACCENTS.map((item) => ({ value: item, label: accentLabels[item] }))}
            disabled={disabled}
          />
        ) : null}
        <TextField
          id="block-anchor"
          label="Âncora"
          tip={{
            label: "Sobre a âncora",
            content:
              "O nome deste bloco no endereço da página (#nome). Serve para os links que levam a esta secção.",
          }}
          value={value.anchor}
          onValueChange={(anchor) =>
            onChange({ anchor: anchor.toLowerCase().replace(/[^a-z0-9-]/g, "") })
          }
          maxLength={40}
          error={errors["anchor"]}
          disabled={disabled}
        />
      </div>
    </fieldset>
  );
}

/**
 * The form of one block of a page: the fields of its component, how it looks and its anchor.
 * Editing a shared block changes it wherever it is placed, and says so.
 */
export function BlockForm({
  block,
  active,
  canEdit,
  pictures,
  onDraft,
}: {
  block: PlacedBlock;
  active: Language[];
  canEdit: boolean;
  pictures: BlockPictures;
  onDraft: (value: {
    content: BlockContent;
    appearance: Appearance;
    anchor: string | null;
  }) => void;
}) {
  const def = componentDef(block.component);
  const shared = block.scope === "shared";
  const schema = z.object({
    content: blockSchema(block.component) ?? z.record(z.unknown()),
    appearance: appearanceSchema,
    anchor: z.string().max(40, "Use no máximo 40 caracteres."),
    name: shared
      ? z.string().trim().min(1, "Dê um nome ao bloco.").max(80, "Use no máximo 80 caracteres.")
      : z.string().max(80),
  });

  const form = useCmsForm<Value, z.infer<typeof schema>>({
    initial: {
      content: normalizeContent(block.component, block.content),
      appearance: block.appearance as Appearance,
      anchor: block.anchor ?? "",
      name: block.name ?? "",
    },
    schema: schema as never,
    save: (value) =>
      saveSiteBlock({
        data: {
          blockId: block.id,
          content: value.content as BlockContent,
          appearance: value.appearance,
          anchor: value.anchor || null,
          name: shared ? value.name : null,
          version: block.version,
        },
      }),
  });

  useEffect(() => {
    onDraft({
      content: form.value.content,
      appearance: form.value.appearance,
      anchor: form.value.anchor || null,
    });
    // Only the value matters; onDraft changes on every render of the parent.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.value]);

  if (!def) {
    return (
      <p className="rounded-2xl border border-border bg-card p-5 text-sm text-muted-foreground">
        Este bloco usa um componente que já não existe ({block.component}). Pode retirá-lo da
        página.
      </p>
    );
  }

  const Icon = componentIcon(block.component);
  // Field errors of the content, without the `content.` prefix the fields do not know.
  const contentErrors = Object.fromEntries(
    Object.entries(form.errors)
      .filter(([path]) => path.startsWith("content."))
      .map(([path, message]) => [path.slice("content.".length), message]),
  );

  return (
    <SettingFormCard
      form={form}
      icon={Icon}
      title={shared ? `${def.label} · ${block.name}` : def.label}
      description={def.description}
      canEdit={canEdit}
      languages={active}
      readOnlyText="Somente leitura: seu perfil não permite editar as páginas do site."
    >
      {shared ? (
        <p className="flex items-start gap-2 rounded-xl bg-azul/5 px-3 py-2 text-sm text-foreground">
          <Library className="mt-0.5 size-4 shrink-0 text-azul" aria-hidden />
          <span>
            Bloco partilhado: está em {block.usedIn} {block.usedIn === 1 ? "página" : "páginas"}.
            Alterá-lo aqui altera-o em todas. Para mudar só nesta página, use «Desvincular».
          </span>
        </p>
      ) : null}
      {!block.visible ? (
        <p className="rounded-xl bg-areia-escura px-3 py-2 text-sm text-muted-foreground">
          Este bloco está oculto: o conteúdo fica salvo, mas não vai para o site.
        </p>
      ) : null}
      <BlockFields
        def={def}
        value={form.value.content}
        onChange={(content) => form.update({ content })}
        errors={contentErrors}
        activeLanguages={active}
        pictures={pictures}
        disabled={!canEdit || form.busy}
      />
      <BlockOptions
        value={form.value}
        onChange={(patch) => form.update(patch)}
        errors={form.errors}
        appearanceOptions={def.appearance ?? {}}
        shared={shared}
        disabled={!canEdit || form.busy}
      />
      {def.fields.some(
        (field) => field.kind === "image" || field.kind === "slots" || field.kind === "gallery",
      ) ? (
        <p className="text-xs text-muted-foreground">
          As imagens escolhidas só ficam disponíveis no site ao publicar.
        </p>
      ) : null}
    </SettingFormCard>
  );
}
