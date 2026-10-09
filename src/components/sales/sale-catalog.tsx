import { FilterX } from "lucide-react";
import { useMemo, useState } from "react";

import { ZoomableThumb } from "@/components/media/zoomable-thumb";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useVariantThumbs } from "@/hooks/use-thumbs";
import { formatMoney } from "@/lib/format";
import type { SaleCatalogVariant } from "@/lib/sales/types";
import { cn } from "@/lib/utils";

const ANY = "all";

const SortKey = {
  Name: "name",
  PriceAsc: "price_asc",
  PriceDesc: "price_desc",
  Available: "available",
} as const;
type SortKey = (typeof SortKey)[keyof typeof SortKey];

const sortLabels: Record<SortKey, string> = {
  [SortKey.Name]: "Nome (A–Z)",
  [SortKey.PriceAsc]: "Preço: do mais baixo",
  [SortKey.PriceDesc]: "Preço: do mais alto",
  [SortKey.Available]: "Mais disponíveis",
};

const compare: Record<SortKey, (a: SaleCatalogVariant, b: SaleCatalogVariant) => number> = {
  [SortKey.Name]: (a, b) =>
    a.productName.localeCompare(b.productName, "pt") || a.sku.localeCompare(b.sku),
  [SortKey.PriceAsc]: (a, b) => a.priceCents - b.priceCents,
  [SortKey.PriceDesc]: (a, b) => b.priceCents - a.priceCents,
  [SortKey.Available]: (a, b) => b.available - a.available,
};

/** Selected option names by attribute name (for example `Tamanho` -> `A4`, `A3`). */
type OptionFilters = Record<string, string[]>;

function Chip({
  pressed,
  onClick,
  children,
}: {
  pressed: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        pressed
          ? "border-primary bg-primary text-primary-foreground"
          : "border-border bg-background text-foreground hover:bg-accent",
      )}
    >
      {children}
    </button>
  );
}

/**
 * The articles that can be sold, laid out like a shop: picture, category chips, options (size,
 * colour…), collection and sort order. Filters and sort apply to what the search returned.
 */
export function SaleCatalog({
  variants,
  loading,
  error,
  search,
  onSearchChange,
  inCart,
  onAdd,
}: {
  variants: SaleCatalogVariant[];
  loading: boolean;
  error: string | null;
  search: string;
  onSearchChange: (value: string) => void;
  /** Quantity of each variation already in the cart. */
  inCart: Record<string, number>;
  onAdd: (variant: SaleCatalogVariant) => void;
}) {
  const [sort, setSort] = useState<SortKey>(SortKey.Name);
  const [categoryId, setCategoryId] = useState(ANY);
  const [collectionId, setCollectionId] = useState(ANY);
  const [options, setOptions] = useState<OptionFilters>({});
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const thumbs = useVariantThumbs(variants.map((variant) => variant.id));

  const categories = useMemo(() => {
    const counts = new Map<string, { name: string; count: number }>();
    for (const variant of variants) {
      const entry = counts.get(variant.categoryId) ?? { name: variant.categoryName, count: 0 };
      entry.count += 1;
      counts.set(variant.categoryId, entry);
    }
    return [...counts.entries()]
      .map(([id, entry]) => ({ id, ...entry }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt"));
  }, [variants]);

  const collections = useMemo(() => {
    const names = new Map<string, string>();
    for (const variant of variants) {
      if (variant.collectionId && variant.collectionName) {
        names.set(variant.collectionId, variant.collectionName);
      }
    }
    return [...names.entries()]
      .map(([id, name]) => ({ id, name }))
      .sort((a, b) => a.name.localeCompare(b.name, "pt"));
  }, [variants]);

  // What category, collection and availability leave: the options on offer come from here, so
  // choosing an option never makes the other options of the same group disappear.
  const scoped = useMemo(
    () =>
      variants.filter(
        (variant) =>
          (categoryId === ANY || variant.categoryId === categoryId) &&
          (collectionId === ANY || variant.collectionId === collectionId) &&
          (!onlyAvailable || variant.available > 0),
      ),
    [variants, categoryId, collectionId, onlyAvailable],
  );

  const optionGroups = useMemo(() => {
    const groups = new Map<string, Set<string>>();
    for (const variant of scoped) {
      for (const option of variant.options) {
        const names = groups.get(option.attributeName) ?? new Set<string>();
        names.add(option.optionName);
        groups.set(option.attributeName, names);
      }
    }
    return [...groups.entries()].map(([attribute, names]) => ({
      attribute,
      names: [...names].sort((a, b) => a.localeCompare(b, "pt", { numeric: true })),
    }));
  }, [scoped]);

  const visible = useMemo(() => {
    // Choices whose option is no longer on offer (another collection, say) stop counting.
    const offered = new Map(optionGroups.map((group) => [group.attribute, group.names]));
    const active = Object.entries(options)
      .map(
        ([attribute, names]) =>
          [attribute, names.filter((name) => offered.get(attribute)?.includes(name))] as const,
      )
      .filter(([, names]) => names.length > 0);
    return scoped
      .filter((variant) =>
        active.every(([attribute, names]) =>
          variant.options.some(
            (option) => option.attributeName === attribute && names.includes(option.optionName),
          ),
        ),
      )
      .sort(compare[sort]);
  }, [scoped, optionGroups, options, sort]);

  const activeOptionCount = Object.values(options).reduce((sum, names) => sum + names.length, 0);
  const filtered =
    categoryId !== ANY || collectionId !== ANY || onlyAvailable || activeOptionCount > 0;

  function toggleOption(attribute: string, name: string) {
    setOptions((current) => {
      const names = current[attribute] ?? [];
      return {
        ...current,
        [attribute]: names.includes(name)
          ? names.filter((item) => item !== name)
          : [...names, name],
      };
    });
  }

  function chooseCategory(id: string) {
    setCategoryId(id);
    // Options belong to the categories that define them.
    setOptions({});
  }

  function clearFilters() {
    setCategoryId(ANY);
    setCollectionId(ANY);
    setOnlyAvailable(false);
    setOptions({});
  }

  return (
    <div className="space-y-4 rounded-2xl border border-border bg-card p-4">
      <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
        <Input
          type="search"
          aria-label="Pesquisar artigo"
          placeholder="Pesquisar artigo por nome ou SKU"
          value={search}
          maxLength={80}
          onChange={(event) => onSearchChange(event.target.value)}
        />
        <div className="flex items-center gap-2">
          <Label htmlFor="sale-sort" className="shrink-0 text-sm text-muted-foreground">
            Ordenar
          </Label>
          <Select value={sort} onValueChange={(value) => setSort(value as SortKey)}>
            <SelectTrigger id="sale-sort" className="w-full sm:w-52">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {(Object.keys(sortLabels) as SortKey[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {sortLabels[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {categories.length > 1 ? (
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-foreground">Categoria</p>
          <div className="flex flex-wrap gap-2">
            <Chip pressed={categoryId === ANY} onClick={() => chooseCategory(ANY)}>
              Todas
            </Chip>
            {categories.map((category) => (
              <Chip
                key={category.id}
                pressed={categoryId === category.id}
                onClick={() => chooseCategory(category.id)}
              >
                {category.name} ({category.count})
              </Chip>
            ))}
          </div>
        </div>
      ) : null}

      {optionGroups.map((group) => (
        <div key={group.attribute} className="space-y-1.5">
          <p className="text-sm font-medium text-foreground">{group.attribute}</p>
          <div className="flex flex-wrap gap-2">
            {group.names.map((name) => (
              <Chip
                key={name}
                pressed={options[group.attribute]?.includes(name) ?? false}
                onClick={() => toggleOption(group.attribute, name)}
              >
                {name}
              </Chip>
            ))}
          </div>
        </div>
      ))}

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        {collections.length > 0 ? (
          <div className="flex items-center gap-2">
            <Label htmlFor="sale-collection" className="text-sm text-muted-foreground">
              Coleção
            </Label>
            <Select value={collectionId} onValueChange={setCollectionId}>
              <SelectTrigger id="sale-collection" className="w-48">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ANY}>Todas as coleções</SelectItem>
                {collections.map((collection) => (
                  <SelectItem key={collection.id} value={collection.id}>
                    {collection.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
        <label className="flex items-center gap-2 text-sm text-foreground">
          <input
            type="checkbox"
            checked={onlyAvailable}
            onChange={(event) => setOnlyAvailable(event.target.checked)}
            className="size-4 accent-primary"
          />
          Só com disponibilidade
        </label>
        {filtered ? (
          <Button type="button" variant="ghost" size="sm" onClick={clearFilters}>
            <FilterX aria-hidden="true" />
            Limpar filtros
          </Button>
        ) : null}
        <p className="ml-auto text-sm text-muted-foreground" role="status">
          {visible.length === 1 ? "1 artigo" : `${visible.length} artigos`}
        </p>
      </div>

      {error ? <p className="text-sm text-destructive">{error}</p> : null}

      <ul className={cn("grid gap-2 sm:grid-cols-2", loading && "opacity-70")}>
        {visible.length === 0 && !loading ? (
          <li className="col-span-full py-4 text-center text-sm text-muted-foreground">
            {filtered
              ? "Nenhum artigo com estes filtros."
              : "Nenhum artigo encontrado. Só artigos de stock podem ser vendidos diretamente."}
          </li>
        ) : null}
        {visible.map((variant) => {
          const quantity = inCart[variant.id] ?? 0;
          const none = variant.available <= 0;
          return (
            <li
              key={variant.id}
              className="flex items-stretch gap-3 rounded-xl border border-border bg-background p-2"
            >
              <ZoomableThumb
                url={thumbs[variant.id]}
                title={`${variant.productName} · ${variant.label}`}
                className="size-16 rounded-lg"
              />
              <button
                type="button"
                disabled={none}
                onClick={() => onAdd(variant)}
                className="flex min-h-16 min-w-0 flex-1 items-center justify-between gap-2 rounded-lg px-1 text-left text-sm transition-colors hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50"
              >
                <span className="min-w-0">
                  <span className="block font-medium text-foreground">
                    {variant.productName} · {variant.label}
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    {variant.sku} ·{" "}
                    {none ? "Sem disponibilidade" : `disponível ${variant.available}`}
                    {quantity ? ` · no carrinho ${quantity}` : ""}
                  </span>
                </span>
                <span className="shrink-0 text-foreground">{formatMoney(variant.priceCents)}</span>
              </button>
            </li>
          );
        })}
      </ul>

      {variants.length >= 300 ? (
        <p className="text-xs text-muted-foreground">
          Mostram-se os primeiros 300 artigos: use a pesquisa para chegar aos restantes.
        </p>
      ) : null}
    </div>
  );
}
