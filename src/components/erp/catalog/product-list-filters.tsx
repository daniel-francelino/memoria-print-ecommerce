import { ListFilters } from "@/components/shared/admin/list-filters";
import { ALL_FILTER, type ProductFilters } from "@/hooks/erp/catalog/use-product-filters";
import { offerLabels, type Offer, type ProductRef } from "@/lib/erp/catalog/types";

/** Category, collection and offer filters of the products list. */
export function ProductListFilters({
  filters,
  categories,
  collections,
}: {
  filters: ProductFilters;
  categories: ProductRef[];
  collections: ProductRef[];
}) {
  const { values, set } = filters;
  const options = (all: string, items: ProductRef[]) => [
    { value: ALL_FILTER, label: all },
    ...items.map((item) => ({ value: item.id, label: item.name })),
  ];

  return (
    <ListFilters
      groups={[
        {
          id: "category",
          label: "Categoria",
          value: values.categoryId,
          defaultValue: ALL_FILTER,
          options: options("Todas as categorias", categories),
          onChange: (value) => set("categoryId", value),
        },
        {
          id: "collection",
          label: "Coleção",
          value: values.collectionId,
          defaultValue: ALL_FILTER,
          options: options("Todas as coleções", collections),
          onChange: (value) => set("collectionId", value),
        },
        {
          id: "offer",
          label: "Oferta",
          value: values.offer,
          defaultValue: ALL_FILTER,
          options: [
            { value: ALL_FILTER, label: "Toda a oferta" },
            ...(Object.keys(offerLabels) as Offer[]).map((item) => ({
              value: item,
              label: offerLabels[item],
            })),
          ],
          onChange: (value) => set("offer", value),
        },
      ]}
    />
  );
}
