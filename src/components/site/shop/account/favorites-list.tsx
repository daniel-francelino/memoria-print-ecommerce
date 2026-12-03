import { Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { AccountMessage, AccountMessageKind } from "@/components/site/shop/account-message";
import { useSessionExpiry } from "@/components/site/shop/account/use-session-expiry";
import { ProductImage } from "@/components/site/shop/product-image";
import { ShopError, ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { shopSecondaryButtonClass } from "@/components/site/shop/shop-styles";
import { pulseBag } from "@/components/site/shop/use-bag-pulse";
import { useShopMarkets } from "@/components/site/shop/use-shop-markets";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import { siteButtonClass } from "@/lib/site/button-class";
import {
  FAVORITE_BAG_QUANTITY,
  FavoriteBagStatus,
  addFavoritesToBag,
  favoriteBagVariant,
  type FavoriteBagResult,
} from "@/lib/site/shop/account/account-favorites-bag";
import { listAccountFavorites } from "@/lib/site/shop/account/account-favorites.functions";
import type { FavoriteItem } from "@/lib/site/shop/account/account-favorites-types";
import { addToCart } from "@/lib/site/shop/cart.functions";
import { defaultOpenMarket } from "@/lib/site/shop/open-market";

const LOAD_FAILED = "account_favorites_load_failed";

export function FavoritesList() {
  const markets = useShopMarkets();
  const texts = useShopTexts().favorites;
  const market = markets.data ? defaultOpenMarket(markets.data) : null;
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
    try {
      const outcome = await addFavoritesToBag(targets, addOne);
      setResults(new Map(outcome.map((entry) => [entry.productId, entry.status])));
      if (outcome.some((entry) => entry.status === FavoriteBagStatus.Added)) {
        await queryClient.invalidateQueries({ queryKey: [QueryKey.ShopCart] });
        pulseBag();
      }
    } finally {
      setBusy(false);
    }
  };

  if (query.isPending) return <ShopLoading variant={ShopLoadingVariant.Grid} />;
  if (query.isError || !query.data) {
    return <ShopError message={texts.loadError} onRetry={() => void query.refetch()} />;
  }
  const { items, currency } = query.data;
  if (items.length === 0) {
    return (
      <div className="flex flex-col items-start gap-3">
        <h2 className="font-display text-xl text-tinta">{texts.empty}</h2>
        <p className="text-sm text-tinta-suave">{texts.emptyHint}</p>
        <Link to="/$lang/collection" params={{ lang: language }} className={siteButtonClass("md")}>
          {texts.emptyCta}
        </Link>
      </div>
    );
  }
  const buyable = items.filter((item) => favoriteBagVariant(item) !== null);
  const added = [...results.values()].filter((status) => status === FavoriteBagStatus.Added).length;
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-tinta-suave">{texts.unavailableNote}</p>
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
      {results.size > 1 ? <AccountMessage message={texts.addSummary(added, results.size)} /> : null}
      <ul className="flex flex-col">
        {items.map((item) => {
          const status = results.get(item.productId);
          const variantId = favoriteBagVariant(item);
          return (
            <li key={item.productId} className="flex gap-4 border-b border-borda py-4">
              <Link
                to="/$lang/product/$productId"
                params={{ lang: language, productId: item.productId }}
                aria-label={item.name}
                className="block w-24 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ProductImage image={item.image} name={item.name} />
              </Link>
              <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
                <Link
                  to="/$lang/product/$productId"
                  params={{ lang: language, productId: item.productId }}
                  className="font-display text-lg text-tinta hover:text-terracota-escura"
                >
                  {item.name}
                </Link>
                <p className="font-semibold text-terracota-escura">
                  <span className="mr-1 text-sm font-normal text-tinta-suave">{texts.from}</span>
                  {formatMoney(item.fromPriceCents, currency ?? "")}
                </p>
                {variantId ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run([item])}
                    className={shopSecondaryButtonClass}
                  >
                    {texts.addToBag}
                  </button>
                ) : (
                  <Link
                    to="/$lang/product/$productId"
                    params={{ lang: language, productId: item.productId }}
                    className={shopSecondaryButtonClass}
                  >
                    {texts.chooseOptions}
                  </Link>
                )}
                <p role="status" aria-live="polite" className="text-sm text-tinta-suave">
                  {status === FavoriteBagStatus.Added ? texts.added : null}
                </p>
                {status === FavoriteBagStatus.Failed ? (
                  <AccountMessage message={texts.failedItem} kind={AccountMessageKind.Error} />
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
