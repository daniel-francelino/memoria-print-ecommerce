import { Link } from "@tanstack/react-router";
import type { DataTableColumn } from "@/components/shared/admin/data-table";
import { RecordCell } from "@/components/shared/admin/record-cell";
import { CollectionStatusBadge } from "@/components/erp/catalog/collection-status-badge";
import type { Collection } from "@/lib/erp/catalog/types";
import { CollectionStatus } from "@/lib/erp/catalog/types";
import { formatDate } from "@/lib/shared/format";
import { ALL } from "@/lib/shared/enums";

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

export const collectionDeleteBlock = (collection: Pick<Collection, "productCount">) =>
  collection.productCount
    ? `Esta coleção tem ${plural(collection.productCount, "produto associado", "produtos associados")}. Arquive-a em vez de excluindo.`
    : null;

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
