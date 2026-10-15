import { Search } from "lucide-react";
import type { Collection } from "@/lib/shared/content/collections-types";
import type { CatalogTranslation } from "@/lib/shared/content/section-texts";

function chipClass(active: boolean): string {
  return `rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
    active
      ? "border-terracota bg-terracota text-areia"
      : "border-borda bg-areia-clara text-tinta-suave hover:border-terracota hover:text-terracota"
  }`;
}

export function CatalogFilters({
  t,
  collections,
  query,
  onQueryChange,
  selectedSlug,
  onSelectSlug,
}: {
  t: CatalogTranslation;
  collections: Collection[];
  query: string;
  onQueryChange: (value: string) => void;
  selectedSlug: string | null;
  onSelectSlug: (slug: string | null) => void;
}) {
  return (
    <div className="mt-8 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="relative w-full sm:max-w-xs">
        <Search
          className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-tinta-suave"
          aria-hidden="true"
        />
        <input
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder={t.searchPlaceholder}
          aria-label={t.searchLabel}
          className="w-full rounded-full border border-borda bg-areia-clara py-2.5 pl-9 pr-4 text-sm text-tinta placeholder:text-tinta-suave focus:border-terracota focus:outline-none"
        />
      </div>
      {collections.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => onSelectSlug(null)}
            className={chipClass(selectedSlug === null)}
          >
            {t.filterAllLabel}
          </button>
          {collections.map((collection) => (
            <button
              key={collection.slug}
              type="button"
              onClick={() => onSelectSlug(collection.slug)}
              className={chipClass(selectedSlug === collection.slug)}
            >
              {collection.name}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
