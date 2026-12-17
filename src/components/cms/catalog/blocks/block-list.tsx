import { FileText, Pencil, Plus, Trash2 } from "lucide-react";
import { EmptyState } from "@/components/shared/admin/empty-state";
import { SectionCard } from "@/components/shared/admin/section-card";
import { IconButton } from "@/components/shared/admin/icon-button";
import { Badge } from "@/components/shared/ui/badge";
import { Button } from "@/components/shared/ui/button";
import {
  kindHints,
  kindLabels,
  type ContentBlock,
  type ContentBlockKind,
} from "@/lib/cms/content-blocks/content-blocks";
import { formatDate } from "@/lib/shared/format";

export function BlockList({
  kind,
  blocks,
  onCreate,
  onEdit,
  onDelete,
}: {
  kind: ContentBlockKind;
  blocks: ContentBlock[];
  onCreate: () => void;
  onEdit: (block: ContentBlock) => void;
  onDelete: (block: ContentBlock) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">{kindHints[kind]}</p>
        <Button type="button" onClick={onCreate}>
          <Plus aria-hidden />
          Novo bloco
        </Button>
      </div>
      {blocks.length === 0 ? (
        <EmptyState
          icon={FileText}
          title={`Nenhum bloco de «${kindLabels[kind]}»`}
          description="Crie um bloco e associe-o às categorias na aba Categorias."
        />
      ) : (
        <SectionCard padding="none" className="overflow-hidden">
          <ul className="divide-y divide-border">
            {blocks.map((block) => (
              <li key={block.id} className="flex items-center gap-3 p-4">
                <div className="min-w-0 flex-1 space-y-1">
                  <p className="truncate font-medium text-foreground">{block.name}</p>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <Badge variant={block.categoryCount > 0 ? "secondary" : "outline"}>
                      {block.categoryCount === 0
                        ? "Sem uso"
                        : block.categoryCount === 1
                          ? "Em 1 categoria"
                          : `Em ${block.categoryCount} categorias`}
                    </Badge>
                    <span>Atualizado em {formatDate(block.updatedAt)}</span>
                  </div>
                </div>
                <div className="flex shrink-0 items-center">
                  <IconButton
                    label={`Editar ${block.name}`}
                    icon={Pencil}
                    onClick={() => onEdit(block)}
                  />
                  <IconButton
                    label={`Excluir ${block.name}`}
                    icon={Trash2}
                    destructive
                    disabled={block.categoryCount > 0}
                    {...(block.categoryCount > 0
                      ? { disabledReason: "Retire o bloco das categorias antes de excluir." }
                      : {})}
                    onClick={() => onDelete(block)}
                  />
                </div>
              </li>
            ))}
          </ul>
        </SectionCard>
      )}
    </div>
  );
}
