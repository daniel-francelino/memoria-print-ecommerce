import { ImageSource } from "@/components/site/shop/image-source";
import {
  BagItemRemoveButton,
  BagItemRow,
  BagItemRowVariant,
} from "@/components/site/shop/bag-item-row";
import { ProductImage } from "@/components/site/shop/product-image";
import { CartProductLink } from "@/components/site/shop/cart-product-link";
import { useViewEvent } from "@/components/site/consent/use-client-event";
import { ClientEvent } from "@/lib/shared/consent/consent-constants";
import { useCollectionIndexPath } from "@/components/site/shop/use-collection-index-path";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Minus, Plus, ShoppingBag } from "lucide-react";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/shared/ui/sheet";
import { PriceDisplay } from "@/components/site/shop/price-display";
import {
  shopCheckoutArrowClass,
  shopCheckoutButtonClass,
  shopIconButtonClass,
  shopPopInClass,
} from "@/components/site/shop/shop-styles";
import { useCart, useCartActions } from "@/components/site/shop/use-cart";
import {
  setBagDrawerOpen,
  useBagDrawerOpen,
  useBagDrawerOpenedByUser,
} from "@/components/site/shop/use-bag-drawer";
import { useDeferredAction } from "@/components/site/shop/use-deferred-action";
import { useShopLanguage, useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import { subtotalOf } from "@/lib/site/shop/cart-subtotal";
import { CART_MAX_QUANTITY, type CartItem } from "@/lib/site/shop/cart-types";
import { bagPath, checkoutPath } from "@/lib/shared/content/store-paths";
import { variantShortLabel } from "@/lib/site/shop/variant-short-label";

const QUANTITY_STEP = 1;
const LEAVE_MS = 200;

const overlayMotion =
  "data-[state=open]:duration-200 data-[state=closed]:duration-200 motion-reduce:animate-none";

const panelMotion =
  "data-[state=open]:duration-300 data-[state=closed]:duration-200 ease-out motion-reduce:animate-none";

const secondaryButton =
  "group flex min-h-11 items-center justify-center gap-2 rounded-full border border-tinta px-6 py-3 text-center font-semibold text-tinta transition motion-safe:active:scale-[0.98] hover:bg-areia-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function DrawerLine({
  item,
  currency,
  busy,
  failed,
  onQuantity,
  onRemove,
}: {
  item: CartItem;
  currency: string;
  busy: boolean;
  failed: boolean;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const texts = useShopTexts();
  const drawer = texts.drawer;
  const [leaving, setLeaving] = useState(false);
  const removeNow = useDeferredAction(busy, onRemove);
  useEffect(() => {
    if (failed) setLeaving(false);
  }, [failed]);
  const remove = () => {
    if (leaving) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      removeNow();
      return;
    }
    setLeaving(true);
    window.setTimeout(removeNow, LEAVE_MS);
  };
  const change = (quantity: number) => {
    if (busy || quantity < QUANTITY_STEP || quantity > CART_MAX_QUANTITY) return;
    onQuantity(quantity);
  };
  return (
    <li
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-right-4 motion-safe:duration-300",
        leaving ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
      )}
    >
      <BagItemRow
        variant={BagItemRowVariant.Compact}
        image={
          <CartProductLink
            productId={item.productId}
            decorative
            onNavigate={() => setBagDrawerOpen(false)}
          >
            <ProductImage image={item.image} name={item.productName} source={ImageSource.Thumb} />
          </CartProductLink>
        }
        info={
          <>
            <p className="font-display text-base font-semibold text-tinta">
              <CartProductLink
                productId={item.productId}
                onNavigate={() => setBagDrawerOpen(false)}
              >
                {item.productName}
              </CartProductLink>
            </p>
            <p className="text-sm text-tinta-suave">
              {item.options.length > 0
                ? variantShortLabel(item.options)
                : `${texts.cart.sku} ${item.sku}`}
            </p>
            {item.available ? null : (
              <p role="alert" className="text-sm text-terracota-escura">
                {drawer.unavailable}
              </p>
            )}
          </>
        }
        price={
          item.lineCents === null ? null : (
            <span key={item.lineCents} className={cn("inline-block", shopPopInClass)}>
              <PriceDisplay cents={item.lineCents} currency={currency} as="span" />
            </span>
          )
        }
        quantity={
          <div className="flex items-center gap-1">
            <span aria-hidden className="mr-1 text-sm text-tinta-suave">
              {texts.product.quantity}:
            </span>
            <button
              type="button"
              aria-label={drawer.decrease(item.productName)}
              aria-disabled={busy || item.quantity <= QUANTITY_STEP}
              onClick={() => change(item.quantity - QUANTITY_STEP)}
              className={shopIconButtonClass}
            >
              <Minus className="size-4" aria-hidden />
            </button>
            <span
              key={item.quantity}
              aria-label={drawer.quantityOf(item.quantity)}
              className={cn("min-w-8 text-center", shopPopInClass)}
            >
              {item.quantity}
            </span>
            <button
              type="button"
              aria-label={drawer.increase(item.productName)}
              aria-disabled={busy || item.quantity >= CART_MAX_QUANTITY}
              onClick={() => change(item.quantity + QUANTITY_STEP)}
              className={shopIconButtonClass}
            >
              <Plus className="size-4" aria-hidden />
            </button>
          </div>
        }
        remove={
          <BagItemRemoveButton
            label={drawer.remove(item.productName)}
            busy={busy}
            onRemove={remove}
          />
        }
      />
    </li>
  );
}

function DrawerEmpty() {
  const catalogHref = useCollectionIndexPath();
  const drawer = useShopTexts().drawer;
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 px-2 pb-16 text-center">
      <span className="flex size-20 items-center justify-center rounded-full border border-borda bg-areia-clara text-terracota-escura">
        <ShoppingBag className="size-9" aria-hidden />
      </span>
      <h3 className="font-display text-2xl text-tinta">{drawer.emptyTitle}</h3>
      <p className="max-w-xs leading-relaxed text-tinta-suave">{drawer.emptyLead}</p>
      <SheetClose asChild>
        <a
          href={catalogHref}
          className={siteButtonClass("lg", "mt-2 flex min-h-11 items-center justify-center")}
        >
          {drawer.browse}
        </a>
      </SheetClose>
    </div>
  );
}

function DrawerBody() {
  const lang = useShopLanguage();
  const texts = useShopTexts();
  const drawer = texts.drawer;
  const query = useCart();
  const actions = useCartActions();
  const bodyRef = useRef<HTMLDivElement>(null);
  const all = Object.values(actions);
  const busy = all.some((action) => action.isPending);
  const failed = all.some((action) => action.isError);
  const cart = query.data;
  const filled = cart && cart.items.length > 0 ? cart : null;
  const focusBody = () => bodyRef.current?.focus();

  const shell = (content: ReactNode) => (
    <div ref={bodyRef} tabIndex={-1} className="flex min-h-0 flex-1 flex-col outline-none">
      {content}
    </div>
  );

  if (query.isPending) {
    return shell(
      <p role="status" className="min-h-40 py-6 text-tinta-suave">
        {texts.state.loading}
      </p>,
    );
  }

  if (!filled) {
    return shell(
      query.isError ? (
        <p role="alert" className="py-6 text-terracota-escura">
          {texts.errors.cart}
        </p>
      ) : (
        <DrawerEmpty />
      ),
    );
  }

  const blocked = filled.items.some((item) => !item.available);
  const subtotal = subtotalOf(filled.items);

  return shell(
    <>
      <ul className="flex-1 overflow-y-auto">
        {filled.items.map((item) => (
          <DrawerLine
            key={item.variantId}
            item={item}
            currency={filled.currency}
            busy={busy}
            failed={failed}
            onQuantity={(quantity) =>
              actions.setQuantity.mutate({ variantId: item.variantId, quantity })
            }
            onRemove={() => actions.remove.mutate(item.variantId, { onSuccess: focusBody })}
          />
        ))}
      </ul>
      <div className="flex flex-col gap-3 border-t border-borda pt-4">
        {failed ? (
          <p role="alert" className="text-sm text-terracota-escura">
            {drawer.error}
          </p>
        ) : null}
        {subtotal === null ? null : (
          <div className="flex items-center justify-between gap-4">
            <span className="text-tinta-suave">{drawer.subtotal}</span>
            <span key={subtotal} className={shopPopInClass}>
              <PriceDisplay cents={subtotal} currency={filled.currency} as="span" />
            </span>
          </div>
        )}
        {blocked ? (
          <p role="alert" className="text-sm text-terracota-escura">
            {texts.cart.blockedNote}
          </p>
        ) : null}
        <SheetClose asChild>
          <a href={bagPath(lang)} className={secondaryButton}>
            <ShoppingBag className="size-5" aria-hidden />
            {drawer.viewBag}
          </a>
        </SheetClose>
        {blocked ? null : (
          <SheetClose asChild>
            <a href={checkoutPath(lang)} className={siteButtonClass("lg", shopCheckoutButtonClass)}>
              {drawer.checkout}
              <ArrowRight className={shopCheckoutArrowClass} aria-hidden />
            </a>
          </SheetClose>
        )}
      </div>
    </>,
  );
}

export function BagDrawer({ children }: { children: ReactNode }) {
  const open = useBagDrawerOpen();
  const openedByUser = useBagDrawerOpenedByUser();
  useViewEvent(ClientEvent.BagView, undefined, openedByUser);
  useEffect(() => () => setBagDrawerOpen(false), []);
  const drawer = useShopTexts().drawer;
  return (
    <Sheet open={open} onOpenChange={setBagDrawerOpen}>
      <SheetTrigger asChild>{children}</SheetTrigger>
      <SheetContent
        side="right"
        overlayClassName={overlayMotion}
        className={cn("flex w-[92vw] flex-col bg-areia text-tinta sm:max-w-md", panelMotion)}
      >
        <div className="flex flex-col gap-1 pr-10">
          <SheetTitle className="font-display text-2xl font-normal text-tinta">
            {drawer.title}
          </SheetTitle>
          <SheetDescription className="text-sm text-tinta-suave">
            {drawer.description}
          </SheetDescription>
        </div>
        <DrawerBody />
      </SheetContent>
    </Sheet>
  );
}
