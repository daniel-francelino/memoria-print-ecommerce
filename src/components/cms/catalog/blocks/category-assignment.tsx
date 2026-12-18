import { Save, Tags } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { SelectField } from "@/components/shared/admin/form-fields";
import { SectionCard } from "@/components/shared/admin/section-card";
import { Button } from "@/components/shared/ui/button";
import { useServerAction } from "@/hooks/shared/use-server-action";
import { setCategoryBlocks } from "@/lib/cms/content-blocks/content-blocks.functions";
import {
  CONTENT_BLOCK_KINDS,
  kindLabels,
  sameSelection,
  toSelection,
  type BlockCategory,
  type CategoryBlockSelection,
  type ContentBlock,
} from "@/lib/cms/content-blocks/content-blocks";

const NONE = "none";

function CategoryRow({
  category,
  blocks,
  onSaved,
}: {
  category: BlockCategory;
  blocks: ContentBlock[];
  onSaved: () => Promise<void>;
}) {
  const saved = toSelection(category.links);
  const [selection, setSelection] = useState<CategoryBlockSelection>(saved);
  const { busy, run } = useServerAction();
  const dirty = !sameSelection(selection, saved);

  return (
    <SectionCard title={category.name}>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {CONTENT_BLOCK_KINDS.map((kind) => {
          const options = blocks.filter((block) => block.kind === kind);
          return (
            <SelectField
              key={kind}
              id={`category-${category.id}-${kind}`}
              label={kindLabels[kind]}
              value={selection[kind] ?? NONE}
              disabled={busy}
              placeholder="Nenhum"
              options={[
                { value: NONE, label: "Nenhum (esconde a seção)" },
                ...options.map((block) => ({ value: block.id, label: block.name })),
              ]}
              onValueChange={(value) =>
                setSelection((current) => ({ ...current, [kind]: value === NONE ? null : value }))
              }
            />
          );
        })}
      </div>
      <div className="flex justify-end">
        <Button
          type="button"
          size="sm"
          loading={busy}
          disabled={!dirty}
          onClick={() =>
            void run(
              () =>
                setCategoryBlocks({
                  data: {
                    categoryId: category.id,
                    details: selection.details,
                    learnMore: selection.learn_more,
                    comparison: selection.comparison,
                    sizeGuide: selection.size_guide,
                  },
                }),
              { success: `Blocos de «${category.name}» salvos.`, after: onSaved },
            )
          }
        >
          <Save aria-hidden />
          Salvar
        </Button>
      </div>
    </SectionCard>
  );
}

export function CategoryAssignment({
  categories,
  blocks,
  onSaved,
}: {
  categories: BlockCategory[];
  blocks: ContentBlock[];
  onSaved: () => Promise<void>;
}) {
  if (categories.length === 0) {
    return (
      <EmptyState
        icon={Tags}
        title="Nenhuma categoria"
        description="Cadastre categorias no ERP para associar blocos."
      />
    );
  }
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Cada categoria usa no máximo um bloco de cada tipo, e todos os produtos dela o herdam.
        Deixar «Nenhum» esconde a seção na página do produto.
      </p>
      {categories.map((category) => (
        <CategoryRow
          key={`${category.id}-${JSON.stringify(category.links)}`}
          category={category}
          blocks={blocks}
          onSaved={onSaved}
        />
      ))}
    </div>
  );
}
