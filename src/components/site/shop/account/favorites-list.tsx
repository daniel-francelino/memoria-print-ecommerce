import { Link } from "@tanstack/react-router";
import { ArrowRight, Heart, Loader2, ShoppingBag, X } from "lucide-react";
import { AccountEmptyState } from "@/components/site/shop/account/account-empty-state";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ProductImage } from "@/components/site/shop/product-image";
import { ShopError, ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import {
  shopButtonContentClass,
  shopButtonIconClass,
  shopSecondaryButtonClass,
} from "@/components/site/shop/shop-styles";
import { pulseBag } from "@/components/site/shop/use-bag-pulse";
import { useSelectedMarket } from "@/components/site/shop/use-selected-market";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import type { Language } from "@/lib/shared/language";
import { formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/shared/ui/tooltip";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  FAVORITE_BAG_QUANTITY,
  FavoriteBagStatus,
  addFavoritesToBag,
  favoriteBagVariant,
  type FavoriteBagResult,
} from "@/lib/site/shop/account/account-favorites-bag";
import {
  listAccountFavorites,
  setAccountFavorite,
} from "@/lib/site/shop/account/account-favorites.functions";
import type { FavoriteItem } from "@/lib/site/shop/account/account-favorites-types";
import { addToCart } from "@/lib/site/shop/cart.functions";

const LOAD_FAILED = "account_favorites_load_failed";
const EMPTY_HEADING_ID = "favorites-empty-heading";
const productRefOf = (item: FavoriteItem, language: Language) =>
  item.slugs[language] || item.slugs.pt || item.productId;
const removeButtonId = (productId: string) => `favorite-remove-${productId}`;
const removeButtonClass =
  "absolute right-0.5 top-0.5 inline-flex size-11 items-center justify-center rounded-full text-tinta-suave transition-colors hover:bg-areia-escura hover:text-terracota-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";
const compactButtonClass = cn(shopSecondaryButtonClass, "gap-2 whitespace-nowrap px-4 py-2");
const cardClass =
  "relative flex gap-3 rounded-2xl border border-borda bg-areia-clara p-3 transition-opacity";
const focusId = (id: string) => requestAnimationFrame(() => document.getElementById(id)?.focus());

export function FavoritesList() {
  const { markets, market } = useSelectedMarket();
  const texts = useShopTexts().favorites;
  if (markets.isPending) return <ShopLoading variant={ShopLoadingVariant.Grid} />;
  if (markets.isError || !market) {
    return <ShopError message={texts.loadError} onRetry={() => void markets.refetch()} />;
  }
  return <FavoritesItems marketId={market.id} />;
}

function FavoritesItems({ marketId }: { marketId: string }) {
  const texts = useShopTexts().favorites;
  const language = useShopLanguage();
  const queryClient = useQueryClient();
  const [results, setResults] = useState<Map<string, FavoriteBagResult["status"]>>(new Map());
  const [busy, setBusy] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [liveMessage, setLiveMessage] = useState("");
  const query = useQuery({
    queryKey: [QueryKey.AccountFavorites, marketId],
    queryFn: async () => {
      const result = await listAccountFavorites({ data: { marketId } });
      if (!result.ok) throw new Error(LOAD_FAILED);
      return result;
    },
    retry: false,
    gcTime: 0,
    refetchOnWindowFocus: false,
  });
  useSessionExpiry(query.isError);

  const addOne = async (variantId: string): Promise<boolean> => {
    const result = await addToCart({
      data: { marketId, variantId, quantity: FAVORITE_BAG_QUANTITY },
    });
    return result.ok;
  };

  const run = async (targets: FavoriteItem[]) => {
    if (busy) return;
    setBusy(true);
    setResults(new Map());
    setLiveMessage("");
    try {
      const outcome = await addFavoritesToBag(targets, addOne);
      setResults(new Map(outcome.map((entry) => [entry.productId, entry.status])));
      const done = outcome.filter((entry) => entry.status === FavoriteBagStatus.Added).length;
      if (outcome.length > 1) setLiveMessage(texts.addSummary(done, outcome.length));
      else if (done === 1) setLiveMessage(texts.added);
      if (outcome.some((entry) => entry.status === FavoriteBagStatus.Added)) {
        await queryClient.invalidateQueries({ queryKey: [QueryKey.ShopCart] });
        pulseBag();
      }
    } finally {
      setBusy(false);
    }
  };

  const remove = async (item: FavoriteItem, name: string, neighborId: string | null) => {
    if (busy || removingId) return;
    setRemovingId(item.productId);
    setLiveMessage(texts.removing);
    try {
      const result = await setAccountFavorite({ data: { productId: item.productId, on: false } });
      if (!result.ok) {
        setLiveMessage(texts.saveFailed);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountFavoriteIds] });
      await queryClient.invalidateQueries({ queryKey: [QueryKey.AccountFavorites] });
      setLiveMessage(texts.removedMessage(name));
      focusId(neighborId ? removeButtonId(neighborId) : EMPTY_HEADING_ID);
    } catch {
      setLiveMessage(texts.saveFailed);
    } finally {
      setRemovingId(null);
    }
  };

  if (query.isPending) return <ShopLoading variant={ShopLoadingVariant.Grid} />;
  if (query.isError || !query.data) {
    return <ShopError message={texts.loadError} onRetry={() => void query.refetch()} />;
  }
  const { items, currency } = query.data;
  const liveRegion = (
    <p role="status" aria-live="polite" className={liveMessage ? "text-sm text-tinta" : "sr-only"}>
      {liveMessage}
    </p>
  );
  if (items.length === 0) {
    return (
      <div className="flex flex-col gap-3">
        {liveRegion}
        <AccountEmptyState
          icon={Heart}
          title={texts.empty}
          body={texts.emptyHint}
          headingId={EMPTY_HEADING_ID}
          action={
            <Link
              to="/$lang/collection"
              params={{ lang: language }}
              className={siteButtonClass("md", shopButtonContentClass)}
            >
              {texts.emptyCta}
              <ArrowRight className={shopButtonIconClass} aria-hidden />
            </Link>
          }
        />
      </div>
    );
  }
  const buyable = items.filter((item) => favoriteBagVariant(item) !== null);
  return (
    <TooltipProvider delayDuration={200}>
      <div className="flex flex-col gap-4">
        {buyable.length > 1 ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void run(items)}
            className={shopSecondaryButtonClass}
          >
            {busy ? texts.adding : texts.addAll}
          </button>
        ) : null}
        {liveRegion}
        <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {items.map((item, index) => {
            const status = results.get(item.productId);
            const variantId = favoriteBagVariant(item);
            const neighbor = items[index + 1] ?? items[index - 1] ?? null;
            const isRemoving = removingId === item.productId;
            const name = item.available ? item.name : texts.unavailableName;
            const removeButton = (
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    type="button"
                    id={removeButtonId(item.productId)}
                    disabled={busy || removingId !== null}
                    aria-label={texts.remove(name)}
                    onClick={() => void remove(item, name, neighbor ? neighbor.productId : null)}
                    className={removeButtonClass}
                  >
                    {isRemoving ? (
                      <Loader2
                        className={cn(shopButtonIconClass, "motion-safe:animate-spin")}
                        aria-hidden
                      />
                    ) : (
                      <X className={shopButtonIconClass} aria-hidden />
                    )}
                  </button>
                </TooltipTrigger>
                <TooltipContent className="bg-tinta text-areia-clara">
                  {texts.removeTooltip}
                </TooltipContent>
              </Tooltip>
            );
            if (!item.available) {
              return (
                <li
                  key={item.productId}
                  aria-busy={isRemoving}
                  className={cn(cardClass, isRemoving && "opacity-60")}
                >
                  <div className="w-20 shrink-0 opacity-50" aria-hidden="true">
                    <ProductImage image={null} name={name} />
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5 pr-9">
                    <p className="font-display text-base text-tinta-suave">{name}</p>
                    <span className="inline-flex rounded-full border border-borda px-2.5 py-0.5 text-xs font-semibold text-tinta-suave">
                      {texts.unavailable}
                    </span>
                  </div>
                  {removeButton}
                </li>
              );
            }
            return (
              <li
                key={item.productId}
                aria-busy={isRemoving}
                className={cn(cardClass, isRemoving && "opacity-60")}
              >
                <Link
                  to="/$lang/product/$productId"
                  params={{ lang: language, productId: productRefOf(item, language) }}
                  aria-hidden="true"
                  tabIndex={-1}
                  className="block w-20 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <ProductImage image={item.image} name={item.name} />
                </Link>
                <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
                  <div className="flex flex-col items-start gap-1.5 pr-9">
                    <Link
                      to="/$lang/product/$productId"
                      params={{ lang: language, productId: productRefOf(item, language) }}
                      className="font-display text-base text-tinta hover:text-terracota-escura"
                    >
                      {item.name}
                    </Link>
                    <p className="text-sm font-semibold text-terracota-escura">
                      <span className="mr-1 text-xs font-normal text-tinta-suave">
                        {texts.from}
                      </span>
                      {formatMoney(item.fromPriceCents, currency ?? "")}
                    </p>
                  </div>
                  {variantId ? (
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={texts.addToBagFor(item.name)}
                      onClick={() => void run([item])}
                      className={compactButtonClass}
                    >
                      <ShoppingBag className={shopButtonIconClass} aria-hidden />
                      {texts.addToBag}
                    </button>
                  ) : (
                    <Link
                      to="/$lang/product/$productId"
                      params={{ lang: language, productId: productRefOf(item, language) }}
                      className={compactButtonClass}
                    >
                      {texts.chooseOptions}
                    </Link>
                  )}
                  {status === FavoriteBagStatus.Added ? (
                    <p className="text-sm text-tinta-suave">{texts.added}</p>
                  ) : null}
                  {status === FavoriteBagStatus.Failed ? (
                    <AccountMessage message={texts.failedItem} kind={AccountMessageKind.Error} />
                  ) : null}
                </div>
                {removeButton}
              </li>
            );
          })}
        </ul>
      </div>
    </TooltipProvider>
  );
}
