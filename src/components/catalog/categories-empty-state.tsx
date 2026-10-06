import { Shapes } from "lucide-react";

import { EmptyState } from "@/components/admin/empty-state";
import { Button } from "@/components/ui/button";
import type { CategoryTab } from "@/components/catalog/category-columns";

/** What the categories list says when there are no rows to show. */
export function CategoriesEmptyState({
  search,
  status,
  onClearSearch,
}: {
  search: string;
  status: CategoryTab;
  onClearSearch: () => void;
}) {
  return (
    <EmptyState
      icon={Shapes}
      title={
        search
          ? "Nenhum resultado"
          : status === "inactive"
            ? "Não há categorias inativas"
            : "Ainda não há categorias"
      }
      description={
        search
          ? "Tente outro nome ou altere os filtros."
          : "Crie uma categoria para começar a organizar os produtos."
      }
      action={
        search ? (
          <Button variant="outline" onClick={onClearSearch}>
            Limpar pesquisa
          </Button>
        ) : undefined
      }
    />
  );
}
