import { ImageSource } from "@/components/site/shop/image-source";
import { ProductImage } from "@/components/site/shop/product-image";
import { useCollectionIndexPath } from "@/components/site/shop/use-collection-index-path";
import { useEffect, useRef, type ReactNode } from "react";
import { Minus, Plus, ShoppingBag, Trash2 } from "lucide-react";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetTitle,
  SheetTrigger,
} from "@/components/shared/ui/sheet";
import { PriceDisplay } from "@/components/site/shop/price-display";
import { useCart, useCartActions } from "@/components/site/shop/use-cart";
import { setBagDrawerOpen, useBagDrawerOpen } from "@/components/site/shop/use-bag-drawer";
import { useDeferredAction } from "@/components/site/shop/use-deferred-action";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { siteButtonClass } from "@/lib/site/button-class";
import { subtotalOf } from "@/lib/site/shop/cart-subtotal";
import { CART_MAX_QUANTITY, type CartItem } from "@/lib/site/shop/cart-types";
import { BAG_PATH, CHECKOUT_PATH } from "@/lib/site/shop/shop-paths";

const QUANTITY_STEP = 1;

const iconButton =
  "flex size-11 shrink-0 items-center justify-center rounded-full border border-borda text-tinta transition-colors hover:text-terracota focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-60";

const secondaryButton =
  "flex min-h-11 items-center justify-center rounded-full border border-tinta px-6 py-3 text-center font-semibold text-tinta transition-colors hover:bg-areia-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

function DrawerLine({
  item,
  currency,
  busy,
  onQuantity,
  onRemove,
}: {
  item: CartItem;
  currency: string;
  busy: boolean;
  onQuantity: (quantity: number) => void;
  onRemove: () => void;
}) {
  const texts = useShopTexts();
  const drawer = texts.drawer;
  const remove = useDeferredAction(busy, onRemove);
  const change = (quantity: number) => {
    if (busy || quantity < QUANTITY_STEP || quantity > CART_MAX_QUANTITY) return;
    onQuantity(quantity);
  };
  return (
    <li className="flex gap-3 border-b border-borda py-4">
      <div className="w-16 shrink-0">
        <ProductImage image={item.image} name={item.productName} source={ImageSource.Thumb} />
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 font-display text-base text-tinta">{item.productName}</p>
          {item.lineCents === null ? null : (
            <PriceDisplay cents={item.lineCents} currency={currency} as="span" />
          )}
        </div>
        <p className="text-sm text-tinta-suave">
          {item.options.length > 0
            ? item.options.map((entry) => entry.option).join(" · ")
            : `${texts.cart.sku} ${item.sku}`}
        </p>
        {item.available ? null : (
          <p role="alert" className="text-sm text-terracota-escura">
            {drawer.unavailable}
          </p>
        )}
        <div className="mt-1 flex items-center gap-2">
          <button
            type="button"
            aria-label={drawer.decrease(item.productName)}
            aria-disabled={busy || item.quantity <= QUANTITY_STEP}
            onClick={() => change(item.quantity - QUANTITY_STEP)}
            className={iconButton}
          >
            <Minus className="size-4" aria-hidden />
          </button>
          <span aria-label={drawer.quantityOf(item.quantity)} className="min-w-8 text-center">
            {item.quantity}
          </span>
          <button
            type="button"
            aria-label={drawer.increase(item.productName)}
            aria-disabled={busy || item.quantity >= CART_MAX_QUANTITY}
            onClick={() => change(item.quantity + QUANTITY_STEP)}
            className={iconButton}
          >
            <Plus className="size-4" aria-hidden />
          </button>
          <button
            type="button"
            aria-label={drawer.remove(item.productName)}
            aria-disabled={busy}
            onClick={remove}
            className={cn(iconButton, "ml-auto")}
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      </div>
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
            <PriceDisplay cents={subtotal} currency={filled.currency} as="span" />
          </div>
        )}
        <p className="text-sm text-tinta-suave">{drawer.totalsNote}</p>
        {blocked ? (
          <p role="alert" className="text-sm text-terracota-escura">
            {texts.cart.blockedNote}
          </p>
        ) : null}
        <SheetClose asChild>
          <a href={BAG_PATH} className={secondaryButton}>
            {drawer.viewBag}
          </a>
        </SheetClose>
        {blocked ? null : (
          <SheetClose asChild>
            <a
              href={CHECKOUT_PATH}
              className={siteButtonClass(
                "lg",
                "flex min-h-11 items-center justify-center text-center",
              )}
            >
              {drawer.checkout}
            </a>
          </SheetClose>
        )}
      </div>
    </>,
  );
}

export function BagDrawer({ children }: { children: ReactNode }) {
  const open = useBagDrawerOpen();
  useEffect(() => () => setBagDrawerOpen(false), []);
  const drawer = useShopTexts().drawer;
  return (
    <Sheet open={open} onOpenChange={setBagDrawerOpen}>
      <SheetTrigger asChild>{children}</SheetTrigger>
      <SheetContent side="right" className="flex w-[92vw] flex-col bg-areia text-tinta sm:max-w-md">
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
