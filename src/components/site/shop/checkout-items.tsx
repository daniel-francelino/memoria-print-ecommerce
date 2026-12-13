import { useQueryClient } from "@tanstack/react-query";
import { Minus, Plus, X } from "lucide-react";
import { useRef } from "react";
import { FieldGroup } from "@/components/shared/admin/field-group";
import { ImageSource } from "@/components/site/shop/image-source";
import { PriceDisplay } from "@/components/site/shop/price-display";
import { ProductImage } from "@/components/site/shop/product-image";
import { shopIconButtonClass, shopPopInClass } from "@/components/site/shop/shop-styles";
import { useCartActions } from "@/components/site/shop/use-cart";
import { useDeferredAction } from "@/components/site/shop/use-deferred-action";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { QueryKey } from "@/lib/shared/query-keys";
import { cn } from "@/lib/shared/utils";
import { CART_MAX_QUANTITY, type CartItem } from "@/lib/site/shop/cart-types";
import { variantShortLabel } from "@/lib/site/shop/variant-short-label";

const compactButtonClass = cn(
  shopIconButtonClass,
  "relative size-7 pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-['']",
);

const SECTION_CLASS = "bg-areia-clara";
const QUANTITY_STEP = 1;

function CheckoutItemRow({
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
  const removeNow = useDeferredAction(busy, onRemove);
  const change = (quantity: number) => {
    if (busy || quantity < QUANTITY_STEP || quantity > CART_MAX_QUANTITY) return;
    onQuantity(quantity);
  };

  return (
    <li
      data-variant-id={item.variantId}
      className="grid grid-cols-[3.5rem_minmax(0,1fr)_1.75rem] items-start gap-x-3 gap-y-2 border-b border-borda py-3 first:pt-0 last:border-b-0 last:pb-0 sm:grid-cols-[4rem_minmax(0,1fr)_auto_auto_1.75rem] sm:items-center sm:gap-x-4"
    >
      <div className="w-14 sm:w-16">
        <ProductImage image={item.image} name={item.productName} source={ImageSource.Thumb} />
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <p className="break-words font-bold text-tinta">{item.productName}</p>
        <p className="text-sm text-tinta-suave">
          {item.options.length > 0
            ? variantShortLabel(item.options)
            : `${texts.cart.sku} ${item.sku}`}
        </p>
        {item.available ? null : (
          <p role="alert" className="text-sm text-terracota-escura">
            {texts.drawer.unavailable}
          </p>
        )}
      </div>
      <button
        type="button"
        aria-label={texts.line.remove(item.productName)}
        aria-disabled={busy}
        onClick={removeNow}
        className={cn(compactButtonClass, "sm:col-start-5 sm:row-start-1")}
      >
        <X className="size-3.5" aria-hidden />
      </button>
      <div className="col-span-3 flex items-center justify-between gap-3 sm:contents">
        <div
          role="group"
          aria-label={texts.product.quantity}
          className="flex items-center gap-1 sm:col-start-3 sm:row-start-1"
        >
          <button
            type="button"
            aria-label={texts.line.decrease(item.productName)}
            aria-disabled={busy || item.quantity <= QUANTITY_STEP}
            onClick={() => change(item.quantity - QUANTITY_STEP)}
            className={compactButtonClass}
          >
            <Minus className="size-3.5" aria-hidden />
          </button>
          <span
            role="status"
            aria-label={texts.drawer.quantityOf(item.quantity)}
            className="min-w-6 text-center text-sm tabular-nums"
          >
            {item.quantity}
          </span>
          <button
            type="button"
            aria-label={texts.line.increase(item.productName)}
            aria-disabled={busy || item.quantity >= CART_MAX_QUANTITY}
            onClick={() => change(item.quantity + QUANTITY_STEP)}
            className={compactButtonClass}
          >
            <Plus className="size-3.5" aria-hidden />
          </button>
        </div>
        {item.lineCents === null ? null : (
          <span
            key={item.lineCents}
            className={cn(
              "min-w-20 shrink-0 text-right tabular-nums sm:col-start-4 sm:row-start-1",
              shopPopInClass,
            )}
          >
            <PriceDisplay cents={item.lineCents} currency={currency} as="span" />
          </span>
        )}
      </div>
    </li>
  );
}

export function CheckoutItems({ items, currency }: { items: CartItem[]; currency: string }) {
  const texts = useShopTexts();
  const client = useQueryClient();
  const actions = useCartActions();
  const listRef = useRef<HTMLUListElement>(null);
  const all = Object.values(actions);
  const busy = all.some((action) => action.isPending);
  const failed = all.some((action) => action.isError);
  const refreshShipping = () =>
    client.invalidateQueries({ queryKey: [QueryKey.ShopShippingQuote] });

  return (
    <FieldGroup legend={texts.payFlow.itemsTitle} variant="boxed" className={SECTION_CLASS}>
      <ul ref={listRef} tabIndex={-1} className="flex flex-col outline-none">
        {items.map((item) => (
          <CheckoutItemRow
            key={item.variantId}
            item={item}
            currency={currency}
            busy={busy}
            onQuantity={(quantity) =>
              actions.setQuantity.mutate(
                { variantId: item.variantId, quantity },
                { onSuccess: refreshShipping },
              )
            }
            onRemove={() =>
              actions.remove.mutate(item.variantId, {
                onSuccess: () => {
                  void refreshShipping();
                  listRef.current?.focus();
                },
              })
            }
          />
        ))}
      </ul>
      {failed ? (
        <p role="alert" className="mt-3 text-sm text-terracota-escura">
          {texts.drawer.error}
        </p>
      ) : null}
    </FieldGroup>
  );
}
