import { useViewEvent } from "@/components/site/consent/use-client-event";
import { ClientEvent } from "@/lib/shared/consent/consent-constants";
import { useCollectionIndexPath } from "@/components/site/shop/use-collection-index-path";
import { createFileRoute } from "@tanstack/react-router";
import { ArrowRight, ShoppingBag, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CartLine } from "@/components/site/shop/cart-line";
import { OrderSummary, OrderSummaryVariant } from "@/components/site/shop/order-summary";
import { ShopError, ShopLoading, ShopLoadingVariant } from "@/components/site/shop/shop-states";
import { useDeferredAction } from "@/components/site/shop/use-deferred-action";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/shared/ui/alert-dialog";
import {
  shopCheckoutArrowClass,
  shopCheckoutButtonClass,
  shopGhostButtonClass,
  shopLinkClass,
  shopPopInClass,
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
const SINGLE_ITEM = 1;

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
      <ShoppingBag className="size-8 text-terracota-escura" aria-hidden />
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
  useViewEvent(ClientEvent.BagView);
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
  const focusLine = (variantId: string) =>
    listRef.current
      ?.querySelector<HTMLElement>(`[data-variant-id="${CSS.escape(variantId)}"] button`)
      ?.focus();
  const [notice, setNotice] = useState("");
  const [amountNotice, setAmountNotice] = useState("");
  const clear = useDeferredAction(busy, () =>
    actions.clear.mutate(undefined, {
      onSuccess: () => {
        setAmountNotice("");
        setNotice(texts.cart.liveCleared);
        focusHeading();
      },
    }),
  );
  const [confirmOpen, setConfirmOpen] = useState(false);
  const confirmed = useRef(false);
  const listRef = useRef<HTMLUListElement>(null);
  const previousSubtotal = useRef<number | null>(null);
  const currency = filled?.currency;

  useEffect(() => {
    if (subtotal === null || currency === undefined) {
      previousSubtotal.current = null;
      return;
    }
    if (previousSubtotal.current !== null && previousSubtotal.current !== subtotal) {
      setAmountNotice(texts.cart.liveSubtotal(formatMoney(subtotal, currency)));
    }
    previousSubtotal.current = subtotal;
  }, [subtotal, currency, texts.cart]);

  return (
    <div className="mx-auto flex w-full flex-col gap-6">
      <p role="status" aria-live="polite" className="sr-only">
        {notice} {amountNotice}
      </p>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1
          ref={headingRef}
          tabIndex={-1}
          className="font-display text-3xl text-tinta outline-none"
        >
          {texts.cart.heading}
        </h1>
        {filled && filled.items.length > SINGLE_ITEM ? (
          <>
            <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
              <AlertDialogTrigger asChild>
                <button
                  type="button"
                  aria-disabled={busy}
                  className={cn(shopGhostButtonClass, "gap-2")}
                >
                  <Trash2 className="size-4" aria-hidden />
                  {texts.cart.clear}
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent
                onCloseAutoFocus={(event) => {
                  if (!confirmed.current) return;
                  confirmed.current = false;
                  event.preventDefault();
                }}
              >
                <AlertDialogHeader>
                  <AlertDialogTitle>{texts.cart.clearTitle}</AlertDialogTitle>
                  <AlertDialogDescription>{texts.cart.clearBody}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{texts.cart.clearCancel}</AlertDialogCancel>
                  <AlertDialogAction
                    onClick={() => {
                      confirmed.current = true;
                      clear();
                    }}
                  >
                    {texts.cart.clearConfirm}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </>
        ) : null}
      </div>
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
              <ul ref={listRef} className="border-t border-borda">
                {filled.items.map((item, index) => (
                  <CartLine
                    key={item.variantId}
                    item={item}
                    currency={filled.currency}
                    busy={busy}
                    failed={failed}
                    onQuantity={(quantity) => {
                      setNotice("");
                      actions.setQuantity.mutate({ variantId: item.variantId, quantity });
                    }}
                    onRemove={() => {
                      setAmountNotice("");
                      actions.remove.mutate(item.variantId, {
                        onSuccess: () => {
                          setNotice(texts.cart.liveRemoved(item.productName));
                          const neighbour = filled.items[index + 1] ?? filled.items[index - 1];
                          if (neighbour) focusLine(neighbour.variantId);
                          else focusHeading();
                        },
                      });
                    }}
                  />
                ))}
              </ul>
            </div>
            <div className={cn("lg:sticky", shopStickyTopClass)}>
              <OrderSummary
                items={filled.items}
                currency={filled.currency}
                variant={OrderSummaryVariant.Bag}
              >
                {blocked ? (
                  <p role="alert" className="text-sm text-terracota-escura">
                    {texts.cart.blockedNote}
                  </p>
                ) : (
                  <a
                    href={checkoutHref}
                    className={siteButtonClass(
                      "lg",
                      cn(shopCheckoutButtonClass, "hidden w-full lg:flex"),
                    )}
                  >
                    {texts.cart.checkout}
                    <ArrowRight className={shopCheckoutArrowClass} aria-hidden />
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
                      <span
                        key={subtotal}
                        className={cn("font-semibold tabular-nums text-tinta", shopPopInClass)}
                      >
                        {formatMoney(subtotal, filled.currency)}
                      </span>
                    </>
                  )}
                </div>
                <a href={checkoutHref} className={siteButtonClass("lg", shopCheckoutButtonClass)}>
                  {texts.cart.checkout}
                  <ArrowRight className={shopCheckoutArrowClass} aria-hidden />
                </a>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}
