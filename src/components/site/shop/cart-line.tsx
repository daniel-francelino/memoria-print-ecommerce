import { ImageSource } from "@/components/site/shop/image-source";
import { ProductImage } from "@/components/site/shop/product-image";
import { Minus, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { PriceDisplay } from "@/components/site/shop/price-display";
import {
  shopControlClass,
  shopIconButtonClass,
  shopPopInClass,
} from "@/components/site/shop/shop-styles";
import { useDeferredAction } from "@/components/site/shop/use-deferred-action";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { cn } from "@/lib/shared/utils";
import { formatMoney } from "@/lib/shared/format";
import { CART_MAX_QUANTITY, type CartItem } from "@/lib/site/shop/cart-types";

const LEAVE_MS = 200;

const stepButtonClass =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-borda bg-areia-clara text-tinta transition-colors hover:bg-areia-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

export function CartLine({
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
  const [draft, setDraft] = useState(String(item.quantity));
  const inputId = `cart-qty-${item.variantId}`;
  const parsed = Number(draft);
  const valid = Number.isInteger(parsed) && parsed >= 1 && parsed <= CART_MAX_QUANTITY;

  useEffect(() => {
    setDraft(String(item.quantity));
  }, [item.quantity]);

  const change = (next: number) => {
    if (busy || next < 1 || next > CART_MAX_QUANTITY || next === item.quantity) return;
    onQuantity(next);
  };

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

  const commit = () => {
    if (!valid) return setDraft(String(item.quantity));
    change(parsed);
  };

  return (
    <li
      className={cn(
        "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-bottom-2 motion-safe:duration-300",
        leaving ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100",
      )}
    >
      <div className="flex min-h-0 gap-4 overflow-hidden border-b border-borda py-5">
        <div className="w-20 shrink-0 sm:w-24">
          <ProductImage image={item.image} name={item.productName} source={ImageSource.Thumb} />
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              <p className="font-display text-lg text-tinta">{item.productName}</p>
              <p className="text-sm text-tinta-suave">
                {item.options.length > 0
                  ? item.options.map((entry) => entry.option).join(" · ")
                  : `${texts.cart.sku} ${item.sku}`}
              </p>
              {item.unitPriceCents === null ? null : (
                <p className="text-sm text-tinta-suave">
                  {formatMoney(item.unitPriceCents, currency)} {texts.line.each}
                </p>
              )}
            </div>
            {item.lineCents === null ? null : (
              <span
                key={item.lineCents}
                className={cn("min-w-20 shrink-0 text-right tabular-nums", shopPopInClass)}
              >
                <PriceDisplay cents={item.lineCents} currency={currency} as="span" />
              </span>
            )}
          </div>
          {item.available ? null : (
            <p role="alert" className="text-sm text-terracota-escura">
              {texts.cart.unavailable}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
            <div
              role="group"
              aria-label={texts.product.quantity}
              className="flex items-center gap-1"
            >
              <button
                type="button"
                aria-label={texts.line.decrease(item.productName)}
                aria-disabled={busy || item.quantity <= 1}
                onClick={() => change(item.quantity - 1)}
                className={stepButtonClass}
              >
                <Minus className="size-4" aria-hidden />
              </button>
              <label htmlFor={inputId} className="sr-only">
                {texts.product.quantity}
              </label>
              <input
                id={inputId}
                type="number"
                inputMode="numeric"
                min={1}
                max={CART_MAX_QUANTITY}
                value={draft}
                readOnly={busy}
                onChange={(event) => setDraft(event.target.value)}
                onBlur={commit}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    commit();
                  }
                }}
                className={cn(shopControlClass, "w-16 px-1 text-center")}
              />
              <button
                type="button"
                aria-label={texts.line.increase(item.productName)}
                aria-disabled={busy || item.quantity >= CART_MAX_QUANTITY}
                onClick={() => change(item.quantity + 1)}
                className={stepButtonClass}
              >
                <Plus className="size-4" aria-hidden />
              </button>
            </div>
            <button
              type="button"
              aria-disabled={busy}
              aria-label={texts.line.remove(item.productName)}
              onClick={remove}
              className={cn(shopIconButtonClass, "ml-auto hover:text-terracota-escura")}
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>
    </li>
  );
}
