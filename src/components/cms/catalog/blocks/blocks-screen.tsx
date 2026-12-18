import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { LoaderError } from "@/components/cms/common/loader-error";
import { BlockForm } from "@/components/cms/catalog/blocks/block-form";
import { BlockList } from "@/components/cms/catalog/blocks/block-list";
import { CategoryAssignment } from "@/components/cms/catalog/blocks/category-assignment";
import { ConfirmDialog } from "@/components/shared/admin/confirm-dialog";
import { ListSkeleton } from "@/components/shared/admin/skeletons";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/shared/ui/tabs";
import { useServerAction } from "@/hooks/shared/use-server-action";
import {
  deleteContentBlock,
  listContentBlocks,
} from "@/lib/cms/content-blocks/content-blocks.functions";
import {
  CONTENT_BLOCK_KINDS,
  kindLabels,
  type ContentBlock,
  type ContentBlockKind,
} from "@/lib/cms/content-blocks/content-blocks";
import { QueryKey } from "@/lib/shared/query-keys";

export type BlocksTab = ContentBlockKind | "categories";

type Editing = { kind: ContentBlockKind; blockId: string | null };

export function BlocksScreen({
  tab,
  onTabChange,
}: {
  tab: BlocksTab;
  onTabChange: (tab: BlocksTab) => void;
}) {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Editing | null>(null);
  const [toDelete, setToDelete] = useState<ContentBlock | null>(null);
  const { busy, run } = useServerAction();

  const query = useQuery({
    queryKey: [QueryKey.SiteContentBlocks],
    queryFn: () => listContentBlocks(),
  });

  const refresh = () => queryClient.invalidateQueries({ queryKey: [QueryKey.SiteContentBlocks] });

  if (query.isPending) return <ListSkeleton rows={4} />;
  if (!query.data?.ok) {
    return (
      <LoaderError title="Não foi possível carregar os blocos" message={query.data?.message} />
    );
  }
  const { blocks, categories } = query.data;

  const deleteDialog = (
    <ConfirmDialog
      open={toDelete !== null}
      onOpenChange={(open) => !open && setToDelete(null)}
      title="Excluir bloco?"
      description={
        <p>O bloco «{toDelete?.name}» será excluído. Esta ação não pode ser desfeita.</p>
      }
      confirmLabel="Excluir"
      destructive
      busy={busy}
      onConfirm={() =>
        run(() => deleteContentBlock({ data: { id: toDelete?.id ?? "" } }), {
          success: "Bloco excluído.",
          after: async () => {
            setToDelete(null);
            setEditing(null);
            await refresh();
          },
        })
      }
    />
  );

  if (editing) {
    const block = editing.blockId
      ? (blocks.find((item) => item.id === editing.blockId) ?? null)
      : null;
    return (
      <>
        <BlockForm
          key={editing.blockId ?? "new"}
          kind={editing.kind}
          block={block}
          onSaved={async (id) => {
            await refresh();
            setEditing({ kind: editing.kind, blockId: id });
          }}
          onCancel={() => setEditing(null)}
          onRequestDelete={setToDelete}
        />
        {deleteDialog}
      </>
    );
  }

  return (
    <>
      <Tabs value={tab} onValueChange={(value) => onTabChange(value as BlocksTab)}>
        <div className="overflow-x-auto pb-1">
          <TabsList className="w-max">
            {CONTENT_BLOCK_KINDS.map((kind) => (
              <TabsTrigger key={kind} value={kind}>
                {kindLabels[kind]}
              </TabsTrigger>
            ))}
            <TabsTrigger value="categories">Categorias</TabsTrigger>
          </TabsList>
        </div>
        {CONTENT_BLOCK_KINDS.map((kind) => (
          <TabsContent key={kind} value={kind} className="mt-4">
            <BlockList
              kind={kind}
              blocks={blocks.filter((block) => block.kind === kind)}
              onCreate={() => setEditing({ kind, blockId: null })}
              onEdit={(block) => setEditing({ kind, blockId: block.id })}
              onDelete={setToDelete}
            />
          </TabsContent>
        ))}
        <TabsContent value="categories" className="mt-4">
          <CategoryAssignment categories={categories} blocks={blocks} onSaved={refresh} />
        </TabsContent>
      </Tabs>
      {deleteDialog}
    </>
  );
}
