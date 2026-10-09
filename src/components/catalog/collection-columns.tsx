import { Link } from "@tanstack/react-router";

import type { DataTableColumn } from "@/components/admin/data-table";
import { RecordCell } from "@/components/admin/record-cell";
import { CollectionStatusBadge } from "@/components/catalog/collection-status-badge";
import type { Collection } from "@/lib/catalog/types";
import { CollectionStatus } from "@/lib/catalog/types";
import { formatDate } from "@/lib/format";
import { ALL } from "@/lib/enums";

export const COLLECTION_PAGE_SIZE = 10;

export type CollectionTab = CollectionStatus | "all";

export const collectionTabs: { value: CollectionTab; label: string }[] = [
  { value: ALL, label: "Todas" },
  { value: CollectionStatus.Draft, label: "Rascunho" },
  { value: CollectionStatus.Active, label: "Ativas" },
  { value: CollectionStatus.Archived, label: "Arquivadas" },
];

const plural = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${count} ${many}`;

/** Why a collection cannot be deleted (it still has products), or `null` when it can. */
export const collectionDeleteBlock = (collection: Pick<Collection, "productCount">) =>
  collection.productCount
    ? `Esta coleção tem ${plural(collection.productCount, "produto associado", "produtos associados")}. Arquive-a em vez de a eliminar.`
    : null;

/** Columns of the collections table; `thumbs` maps a collection id to its cover thumbnail. */
export const collectionColumns = (
  thumbs: Record<string, string>,
): DataTableColumn<Collection>[] => [
  {
    id: "name",
    sortable: true,
    label: "Coleção",
    cell: (collection) => (
      <RecordCell
        showThumb
        thumbUrl={thumbs[collection.id]}
        thumbTitle={collection.name}
        subtitle={collection.description}
        truncateSubtitle
      >
        <Link to="/admin/collections/$collectionId" params={{ collectionId: collection.id }}>
          {collection.name}
        </Link>
      </RecordCell>
    ),
  },
  {
    id: "products",
    label: "Produtos",
    cell: (collection) =>
      collection.productCount === null
        ? "—"
        : plural(collection.productCount, "produto", "produtos"),
  },
  {
    id: "launchDate",
    sortable: true,
    label: "Lançamento",
    cell: (collection) => (collection.launchDate ? formatDate(collection.launchDate) : "—"),
  },
  {
    id: "status",
    sortable: true,
    label: "Estado",
    cell: (collection) => <CollectionStatusBadge status={collection.status} />,
  },
];
