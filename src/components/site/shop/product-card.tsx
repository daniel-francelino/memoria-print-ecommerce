import { useSelectedCurrency } from "@/components/site/shop/use-selected-currency";
import { useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { Check, Loader2, ShoppingBag } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useClientEvent } from "@/components/site/consent/use-client-event";
import { FavoriteButton } from "@/components/site/shop/favorite-button";
import { pulseBag } from "@/components/site/shop/use-bag-pulse";
import { PreviousPrice } from "@/components/site/shop/previous-price";
import { ProductImage } from "@/components/site/shop/product-image";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { ClientEvent, ClientEventOrigin } from "@/lib/shared/consent/consent-constants";
import { formatMoney } from "@/lib/shared/format";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";
import { addToCart } from "@/lib/site/shop/cart.functions";
import { shopProductQuery } from "@/lib/site/shop/catalog-queries";
import { CatalogStatus, type CatalogItem } from "@/lib/site/shop/catalog-types";

const QuickAddState = { Idle: "idle", Busy: "busy", Added: "added", Failed: "failed" } as const;
type QuickAddState = (typeof QuickAddState)[keyof typeof QuickAddState];

const QUICK_ADD_RESET_MS = 3000;

const overlayClass =
  "absolute bottom-3 right-3 inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-full bg-terracota-escura px-3 text-sm font-semibold text-areia-clara shadow-md transition-colors hover:bg-tinta focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-60";

export function ProductCard({
  item,
  currency,
  country,
  marketId,
}: {
  item: CatalogItem;
  currency: string;
  country: string;
  marketId: string;
}) {
  const texts = useShopTexts();
  const lang = useShopLanguage();
  const queryClient = useQueryClient();
  const trackEvent = useClientEvent();
  const { requestCurrency } = useSelectedCurrency();
  const [state, setState] = useState<QuickAddState>(QuickAddState.Idle);
  const singleVariant = item.variantCount === 1;
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearReset = () => {
    if (resetTimer.current) clearTimeout(resetTimer.current);
    resetTimer.current = null;
  };

  useEffect(() => clearReset, []);

  const settle = (next: QuickAddState) => {
    setState(next);
    clearReset();
    resetTimer.current = setTimeout(() => setState(QuickAddState.Idle), QUICK_ADD_RESET_MS);
  };

  const quickAdd = async () => {
    if (state === QuickAddState.Busy) return;
    clearReset();
    trackEvent(ClientEvent.AddToBagClick, { id: item.id, origin: ClientEventOrigin.Card });
    setState(QuickAddState.Busy);
    try {
      const detail = await queryClient.fetchQuery(
        shopProductQuery(marketId, item.id, requestCurrency),
      );
      const variants = detail.status === CatalogStatus.Ok ? (detail.product?.variants ?? []) : [];
      const variant = variants.length === 1 ? variants[0] : undefined;
      if (!variant) {
        settle(QuickAddState.Failed);
        return;
      }
      const result = await addToCart({
        data: { marketId, variantId: variant.id, quantity: 1, currency: requestCurrency },
      });
      if (!result.ok) {
        settle(QuickAddState.Failed);
        return;
      }
      await queryClient.invalidateQueries({ queryKey: [QueryKey.ShopCart] });
      pulseBag();
      settle(QuickAddState.Added);
    } catch {
      settle(QuickAddState.Failed);
    }
  };

  return (
    <article className="flex h-full flex-col gap-3">
      <div className="relative">
        <Link
          to="/$lang/product/$productId"
          params={{ lang, productId: item.slug }}
          search={{ country }}
          aria-label={item.name}
          className="block rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ProductImage image={item.image} name={item.name} />
        </Link>
        <FavoriteButton productId={item.id} name={item.name} className="absolute right-3 top-3" />
        {singleVariant ? (
          <button
            type="button"
            onClick={quickAdd}
            aria-disabled={state === QuickAddState.Busy}
            aria-label={texts.card.quickAdd(item.name)}
            className={overlayClass}
          >
            {state === QuickAddState.Busy ? (
              <Loader2 className="size-5 animate-spin motion-reduce:animate-none" aria-hidden />
            ) : state === QuickAddState.Added ? (
              <Check className="size-5" aria-hidden />
            ) : (
              <ShoppingBag className="size-5" aria-hidden />
            )}
          </button>
        ) : (
          <Link
            to="/$lang/product/$productId"
            params={{ lang, productId: item.slug }}
            search={{ country }}
            aria-label={texts.card.chooseOptionsFor(item.name)}
            className={overlayClass}
          >
            {texts.card.chooseOptions}
          </Link>
        )}
      </div>
      <div className="flex flex-col gap-1">
        <h2 className="font-display text-lg leading-snug text-tinta">
          <Link
            to="/$lang/product/$productId"
            params={{ lang, productId: item.slug }}
            search={{ country }}
            className="rounded-sm hover:text-terracota-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {item.name}
          </Link>
        </h2>
        <p className="font-semibold text-terracota-escura">
          <span className="mr-1 text-sm font-normal text-tinta-suave">{texts.product.from}</span>
          {formatMoney(item.fromPriceCents, currency)}
          <PreviousPrice
            previousCents={item.previousPriceCents}
            currentCents={item.fromPriceCents}
            currency={currency}
            className="ml-2"
          />
        </p>
        <p
          role="status"
          aria-live="polite"
          className={cn(
            state === QuickAddState.Failed ? "text-sm text-terracota-escura" : "sr-only",
          )}
        >
          {state === QuickAddState.Added ? texts.card.added : null}
          {state === QuickAddState.Failed ? texts.card.addFailed : null}
          {state === QuickAddState.Busy ? texts.card.adding : null}
        </p>
      </div>
    </article>
  );
}
