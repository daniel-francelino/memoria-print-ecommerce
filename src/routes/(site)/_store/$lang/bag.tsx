import { useCollectionIndexPath } from "@/components/site/shop/use-collection-index-path";
import { createFileRoute } from "@tanstack/react-router";
import { useRef } from "react";
import { CartLine } from "@/components/site/shop/cart-line";
import { OrderSummary } from "@/components/site/shop/order-summary";
import { ShopError, ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { useDeferredAction } from "@/components/site/shop/use-deferred-action";
import {
  shopLinkClass,
  shopMutedLinkClass,
  shopStickyTopClass,
} from "@/components/site/shop/shop-styles";
import { useCart, useCartActions } from "@/components/site/shop/use-cart";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { subtotalOf } from "@/lib/site/shop/cart-subtotal";
import { shopTextsOf } from "@/lib/site/shop/shop-head";
import { siteButtonClass } from "@/lib/site/button-class";
import { checkoutPath } from "@/lib/shared/content/store-paths";
import { PAYMENT_NOT_COMPLETED, PAYMENT_PARAM } from "@/lib/site/shop/shop-paths";

const ROBOTS_NOINDEX = "noindex";

export const Route = createFileRoute("/(site)/_store/$lang/bag")({
  head: ({ matches }) => ({
    meta: [{ title: shopTextsOf(matches).cart.title }, { name: "robots", content: ROBOTS_NOINDEX }],
  }),
  validateSearch: (search: Record<string, unknown>): { payment?: string } =>
    search[PAYMENT_PARAM] === PAYMENT_NOT_COMPLETED ? { payment: PAYMENT_NOT_COMPLETED } : {},
  component: CartPage,
});

function EmptyBag() {
  const catalogHref = useCollectionIndexPath();
  const texts = useShopTexts().cart;
  return (
    <div className="flex flex-col items-start gap-3">
      <h2 className="font-display text-xl text-tinta">{texts.emptyTitle}</h2>
      <p className="text-tinta-suave">{texts.emptyLead}</p>
      <a href={catalogHref} className={shopLinkClass}>
        {texts.backToCatalog}
      </a>
    </div>
  );
}

function CartPage() {
  const { payment } = Route.useSearch();
  const catalogHref = useCollectionIndexPath();
  const checkoutHref = checkoutPath(useShopLanguage());
  const texts = useShopTexts();
  const query = useCart();
  const actions = useCartActions();
  const all = Object.values(actions);
  const busy = all.some((action) => action.isPending);
  const failed = all.some((action) => action.isError);
  const cart = query.data;
  const filled = cart && cart.items.length > 0 ? cart : null;
  const blocked = filled?.items.some((item) => !item.available) ?? false;
  const subtotal = filled ? subtotalOf(filled.items) : null;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusHeading = () => headingRef.current?.focus();
  const clear = useDeferredAction(busy, () =>
    actions.clear.mutate(undefined, { onSuccess: focusHeading }),
  );

  return (
    <div className="mx-auto flex w-full flex-col gap-6">
      <h1 ref={headingRef} tabIndex={-1} className="font-display text-3xl text-tinta outline-none">
        {texts.cart.heading}
      </h1>
      {payment === PAYMENT_NOT_COMPLETED ? (
        <p role="status" className="rounded-md border border-borda bg-areia-escura p-4 text-tinta">
          {texts.cart.paymentNotCompleted}
        </p>
      ) : null}
      {query.isPending ? <ShopLoading variant={ShopLoadingVariant.Cart} /> : null}
      {query.isError ? (
        <ShopError message={texts.errors.cart} onRetry={() => query.refetch()} />
      ) : null}
      {query.isSuccess && !filled ? <EmptyBag /> : null}
      {filled ? (
        <>
          {failed ? <ShopError message={texts.errors.cartAction} /> : null}
          <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
            <div className="flex flex-col gap-4">
              <ul className="border-t border-borda">
                {filled.items.map((item) => (
                  <CartLine
                    key={item.variantId}
                    item={item}
                    currency={filled.currency}
                    busy={busy}
                    onQuantity={(quantity) =>
                      actions.setQuantity.mutate({ variantId: item.variantId, quantity })
                    }
                    onRemove={() =>
                      actions.remove.mutate(item.variantId, { onSuccess: focusHeading })
                    }
                  />
                ))}
              </ul>
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1">
                <a href={catalogHref} className={shopLinkClass}>
                  {texts.cart.backToCatalog}
                </a>
                <button
                  type="button"
                  aria-disabled={busy}
                  onClick={clear}
                  className={shopMutedLinkClass}
                >
                  {texts.cart.clear}
                </button>
              </div>
            </div>
            <div className={cn("lg:sticky", shopStickyTopClass)}>
              <OrderSummary items={filled.items} currency={filled.currency}>
                {blocked ? (
                  <p role="alert" className="text-sm text-terracota-escura">
                    {texts.cart.blockedNote}
                  </p>
                ) : (
                  <a
                    href={checkoutHref}
                    className={cn(siteButtonClass("lg"), "hidden w-full lg:inline-flex")}
                  >
                    {texts.cart.checkout}
                  </a>
                )}
              </OrderSummary>
            </div>
          </div>
          {blocked ? null : (
            <div className="sticky bottom-0 z-30 -mx-6 border-t border-borda bg-areia px-6 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 lg:hidden">
              <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
                <div className="flex flex-col text-sm">
                  {subtotal === null ? null : (
                    <>
                      <span className="text-tinta-suave">{texts.summary.subtotal}</span>
                      <span className="font-semibold text-tinta">
                        {formatMoney(subtotal, filled.currency)}
                      </span>
                    </>
                  )}
                </div>
                <a href={checkoutHref} className={siteButtonClass("lg")}>
                  {texts.cart.checkout}
                </a>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
