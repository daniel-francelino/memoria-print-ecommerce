import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, LayoutGrid, SearchX } from "lucide-react";
import { useState } from "react";

import { MediaThumb } from "@/components/shared/media/media-thumb";
import { Button } from "@/components/shared/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/shared/ui/select";
import { Skeleton } from "@/components/shared/ui/skeleton";
import { useInfiniteScroll } from "@/hooks/shared/use-infinite-scroll";
import { useProductThumbs, useVariantThumbs } from "@/hooks/erp/catalog/use-thumbs";
import { can } from "@/lib/shared/auth/actions";
import { useAuth } from "@/lib/shared/auth/use-auth";
import { formatMoney } from "@/lib/shared/format";
import { listPosMenu, searchPosVariants } from "@/lib/pdv/sell/pos.functions";
import type { PosMenuCategory, PosSession, PosVariant } from "@/lib/pdv/sell/types";
import { cn } from "@/lib/shared/utils";

/** Variations loaded per scroll step. */
const PAGE_SIZE = 24;
/** Up to this many collections show as buttons; more become a list to choose from. */
const MAX_CHIPS = 6;
const ALL = "all";
const GRID = "grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4";
/** One brand colour per category tile, in turn. */
const TILE_COLORS = ["bg-terracota", "bg-azul", "bg-cacto", "bg-amarelo", "bg-argila"];

const plural = (count: number) => (count === 1 ? "1 artigo" : `${count} artigos`);

/** The category tiles that open the sell screen: tap one to see what is inside. */
function CategoryTiles({
  categories,
  thumbs,
  onPick,
  onAll,
}: {
  categories: PosMenuCategory[];
  thumbs: Record<string, string>;
  onPick: (id: string) => void;
  onAll: () => void;
}) {
  return (
    <ul className={GRID} aria-label="Categorias">
      {categories.map((category, index) => (
        <li key={category.id}>
          <button
            type="button"
            onClick={() => onPick(category.id)}
            aria-label={`${category.name}, ${plural(category.items)}`}
            className="group flex h-full w-full flex-col overflow-hidden rounded-xl border border-border bg-card text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="relative block">
              <MediaThumb
                url={category.sampleProductId ? thumbs[category.sampleProductId] : undefined}
                alt=""
                className="aspect-[4/3] w-full"
              />
              <span
                aria-hidden="true"
                className={cn(
                  "absolute inset-x-0 bottom-0 h-1.5",
                  TILE_COLORS[index % TILE_COLORS.length],
                )}
              />
            </span>
            <span className="block p-3">
              <span className="block font-display text-lg leading-tight text-foreground">
                {category.name}
              </span>
              <span className="mt-0.5 block text-xs text-muted-foreground">
                {plural(category.items)}
                {category.collections.length > 0
                  ? ` · ${category.collections.length} ${category.collections.length === 1 ? "coleção" : "coleções"}`
                  : null}
              </span>
            </span>
          </button>
        </li>
      ))}
      <li>
        <button
          type="button"
          onClick={onAll}
          className="flex h-full min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border bg-card p-3 text-center text-sm font-medium text-foreground transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <LayoutGrid className="size-6 text-muted-foreground" aria-hidden="true" />
          Ver todos os artigos
        </button>
      </li>
    </ul>
  );
}

/** Placeholder cards with the same shape as the real ones, so nothing jumps when they arrive. */
function GridSkeleton({ count }: { count: number }) {
  return (
    <ul className={GRID} role="status" aria-busy="true" aria-label="Carregando artigos">
      {Array.from({ length: count }, (_, index) => (
        <li key={index} className="overflow-hidden rounded-xl border border-border bg-card">
          <Skeleton className="aspect-[4/3] w-full rounded-none" />
          <div className="space-y-2 p-2.5">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-4 w-1/3" />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** One article: its picture, name, price and what is left. Tapping it adds one unit to the cart. */
function VariantCard({
  variant,
  thumb,
  inCart,
  orderMode,
  onAdd,
  onReinforce,
}: {
  variant: PosVariant;
  thumb: string | undefined;
  inCart: number;
  orderMode: boolean;
  onAdd: (variant: PosVariant) => void;
  /** Sold out on the stand: tapping brings more units instead. */
  onReinforce?: ((variant: PosVariant) => void) | undefined;
}) {
  const madeToOrder = variant.supply === "made_to_order";
  const none = !orderMode && variant.available <= 0;
  const low = !madeToOrder && !orderMode && variant.available <= 2;
  const reinforce = none && onReinforce !== undefined;
  return (
    <button
      type="button"
      disabled={none && !reinforce}
      onClick={() => (none ? onReinforce?.(variant) : onAdd(variant))}
      aria-label={`${variant.productName} · ${variant.label}, ${formatMoney(variant.priceCents)}${none ? (reinforce ? ", esgotado: reforçar banca" : ", esgotado") : ""}${inCart > 0 ? `, ${inCart} no carrinho` : ""}`}
      className={cn(
        "relative flex h-full w-full flex-col overflow-hidden rounded-xl border bg-card text-left transition-colors hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50",
        inCart > 0 ? "border-primary ring-1 ring-primary" : "border-border",
      )}
    >
      <MediaThumb url={thumb} alt="" className="aspect-[4/3] w-full" />
      <span className="flex flex-1 flex-col gap-1 p-2.5">
        <span className="line-clamp-2 text-sm font-medium leading-snug text-foreground">
          {variant.productName}
        </span>
        <span className="truncate text-xs text-muted-foreground">{variant.label}</span>
        <span className="mt-auto flex items-end justify-between gap-2 pt-1">
          <span className="text-base font-semibold text-foreground">
            {formatMoney(variant.priceCents)}
          </span>
          <span
            className={cn(
              "text-xs",
              none || low ? "font-medium text-terracota-escura" : "text-muted-foreground",
            )}
          >
            {madeToOrder
              ? variant.offer === "custom"
                ? "Personalizado"
                : "Por produzir"
              : orderMode
                ? null
                : none
                  ? reinforce
                    ? "Esgotado · reforçar"
                    : "Esgotado"
                  : `Restam ${variant.available}`}
          </span>
        </span>
      </span>
      {variant.sold > 0 ? (
        <span className="absolute left-1.5 top-1.5 rounded-full bg-background/90 px-2 py-0.5 text-xs font-medium text-foreground">
          {variant.sold} {variant.sold === 1 ? "vendido" : "vendidos"}
        </span>
      ) : null}
      {inCart > 0 ? (
        <span className="absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full bg-primary text-sm font-medium text-primary-foreground">
          {inCart}
        </span>
      ) : null}
    </button>
  );
}

/**
 * What can go in the cart, as a menu: the categories first (Prints, Postais…), then what is inside
 * the chosen one, narrowed by collection. A search looks inside what is chosen, or everywhere from
 * the start. The grid loads more articles as its end comes into view.
 */
export function PosCatalog({
  session,
  orderMode,
  search,
  typing,
  onClearSearch,
  cartById,
  onAdd,
  onReinforce,
}: {
  session: PosSession;
  /** "Sob encomenda": every active variation, made to order included. */
  orderMode: boolean;
  /** The search, already debounced. */
  search: string;
  /** The typed text has not reached `search` yet: what is on screen is already out of date. */
  typing: boolean;
  onClearSearch: () => void;
  cartById: Map<string, number>;
  onAdd: (variant: PosVariant) => void;
  /** At a fair, with permission: bring more units of a sold-out article to the stand. */
  onReinforce?: ((variant: PosVariant) => void) | undefined;
}) {
  const auth = useAuth();
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [collectionId, setCollectionId] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);

  const menuQuery = useQuery({
    queryKey: ["pos-menu", session.id, orderMode],
    queryFn: () => listPosMenu({ data: { sessionId: session.id, orders: orderMode } }),
    staleTime: 60_000,
  });
  const categories = menuQuery.data?.ok ? menuQuery.data.categories : [];
  // A single category needs no menu: go straight to what it has.
  const only = categories.length === 1 ? categories[0] : undefined;
  const category = categories.find((item) => item.id === categoryId) ?? only ?? null;
  const collection = category?.collections.find((item) => item.id === collectionId) ?? null;
  const showTiles = !search && !typing && !showAll && category === null && categories.length > 1;

  const request = {
    sessionId: session.id,
    orders: orderMode,
    ...(search ? { search } : {}),
    ...(category ? { categoryId: category.id } : {}),
    ...(collection ? { collectionId: collection.id } : {}),
    pageSize: PAGE_SIZE,
  };
  const query = useInfiniteQuery({
    queryKey: ["pos-variants", request],
    queryFn: ({ pageParam }) => searchPosVariants({ data: { ...request, page: pageParam } }),
    initialPageParam: 1,
    getNextPageParam: (last, pages) => {
      if (!last.ok) return undefined;
      const loaded = pages.reduce((sum, page) => sum + (page.ok ? page.rows.length : 0), 0);
      return loaded < last.total ? pages.length + 1 : undefined;
    },
    enabled: !showTiles && !menuQuery.isPending,
    placeholderData: (previous) => previous,
  });
  const pages = query.data?.pages ?? [];
  const failed = pages.find((page) => !page.ok);
  const variants = pages.flatMap((page) => (page.ok ? page.rows : []));
  const total = pages[0]?.ok ? pages[0].total : 0;
  const loading =
    menuQuery.isPending ||
    (!showTiles && (query.isPending || (query.isPlaceholderData && query.isFetching) || typing));

  // Pictures: the variation's own, when the viewer can see them, else the product's main one.
  const ownPictures = can(auth, "variants.view");
  const variantThumbs = useVariantThumbs(ownPictures ? variants.map((item) => item.id) : []);
  const productThumbs = useProductThumbs([
    ...(ownPictures ? [] : variants.map((item) => item.productId)),
    ...categories.flatMap((item) => (item.sampleProductId ? [item.sampleProductId] : [])),
  ]);
  const thumbOf = (variant: PosVariant) =>
    ownPictures ? variantThumbs[variant.id] : productThumbs[variant.productId];

  const sentinel = useInfiniteScroll<HTMLDivElement>(
    () => void query.fetchNextPage(),
    query.hasNextPage && !query.isFetchingNextPage && !loading,
  );

  const back = () => {
    setCategoryId(null);
    setCollectionId(null);
    setShowAll(false);
  };
  const scope = category?.name ?? (showAll || search ? "Todos os artigos" : null);

  if (menuQuery.data && !menuQuery.data.ok) {
    return <p className="text-sm text-destructive">{menuQuery.data.message}</p>;
  }

  return (
    <div className="space-y-3">
      {!showTiles && scope && categories.length > 1 ? (
        <div className="flex min-w-0 items-center gap-2">
          {category || showAll ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="-ml-2 min-h-11 shrink-0"
              onClick={back}
            >
              <ChevronLeft aria-hidden="true" />
              Categorias
            </Button>
          ) : null}
          <h2 className="min-w-0 truncate heading-card text-foreground">{scope}</h2>
        </div>
      ) : null}

      {!showTiles && category && category.collections.length > 0 ? (
        category.collections.length <= MAX_CHIPS ? (
          <div role="group" aria-label="Coleção" className="flex flex-wrap gap-2">
            {[{ id: ALL, name: "Todas", items: category.items }, ...category.collections].map(
              (item) => {
                const active = item.id === ALL ? collection === null : collection?.id === item.id;
                return (
                  <Button
                    key={item.id}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "outline"}
                    className="min-h-11 rounded-full"
                    aria-pressed={active}
                    onClick={() => setCollectionId(item.id === ALL ? null : item.id)}
                  >
                    {item.name}
                  </Button>
                );
              },
            )}
          </div>
        ) : (
          <Select
            value={collection?.id ?? ALL}
            onValueChange={(value) => setCollectionId(value === ALL ? null : value)}
          >
            <SelectTrigger aria-label="Coleção" className="min-h-11 w-full sm:w-80">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL}>Todas as coleções ({category.items})</SelectItem>
              {category.collections.map((item) => (
                <SelectItem key={item.id} value={item.id}>
                  {item.name} ({item.items})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )
      ) : null}

      {session.fairId && !orderMode ? (
        <p className="text-xs text-muted-foreground">
          Só se vende o que está na banca desta feira.
        </p>
      ) : null}

      {menuQuery.isPending ? (
        <GridSkeleton count={4} />
      ) : showTiles ? (
        <CategoryTiles
          categories={categories}
          thumbs={productThumbs}
          onPick={(id) => {
            setCategoryId(id);
            setCollectionId(null);
          }}
          onAll={() => setShowAll(true)}
        />
      ) : (
        <>
          {failed && !failed.ok ? (
            <p className="text-sm text-destructive">{failed.message}</p>
          ) : null}
          {loading ? (
            <Skeleton className="h-5 w-24" aria-hidden="true" />
          ) : (
            <p className="h-5 text-sm text-muted-foreground" role="status">
              {plural(total)}
            </p>
          )}
          {loading ? (
            <GridSkeleton count={8} />
          ) : variants.length === 0 ? (
            <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card px-4 py-8 text-center">
              <SearchX className="size-8 text-muted-foreground" aria-hidden="true" />
              <p className="text-sm text-muted-foreground">
                {search
                  ? `Nada encontrado para “${search}”${scope && category ? ` em ${scope}` : ""}.`
                  : orderMode
                    ? "Nenhum artigo encontrado."
                    : "Nenhum artigo para vender aqui. Só artigos de estoque se vendem diretamente."}
              </p>
              {search ? (
                <Button type="button" variant="outline" size="sm" onClick={onClearSearch}>
                  Limpar pesquisa
                </Button>
              ) : null}
            </div>
          ) : (
            <>
              <ul className={GRID}>
                {variants.map((variant) => (
                  <li key={variant.id}>
                    <VariantCard
                      variant={variant}
                      thumb={thumbOf(variant)}
                      inCart={cartById.get(variant.id) ?? 0}
                      orderMode={orderMode}
                      onAdd={onAdd}
                      onReinforce={variant.packId && !orderMode ? onReinforce : undefined}
                    />
                  </li>
                ))}
              </ul>
              {query.isFetchingNextPage ? <GridSkeleton count={4} /> : null}
              <div ref={sentinel} aria-hidden="true" />
              {/* The same as scrolling to the end, for who cannot scroll (keyboard, screen reader). */}
              {query.hasNextPage && !query.isFetchingNextPage ? (
                <div className="flex justify-center">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => void query.fetchNextPage()}
                  >
                    <ChevronDown aria-hidden="true" />
                    Ver mais artigos
                  </Button>
                </div>
              ) : null}
            </>
          )}
        </>
      )}
    </div>
  );
}
