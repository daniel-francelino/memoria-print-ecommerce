import { FieldGroup } from "@/components/shared/admin/field-group";
import { ImageSource } from "@/components/site/shop/image-source";
import { PriceDisplay } from "@/components/site/shop/price-display";
import { ProductImage } from "@/components/site/shop/product-image";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import type { CartItem } from "@/lib/site/shop/cart-types";
import { variantShortLabel } from "@/lib/site/shop/variant-short-label";

const SECTION_CLASS = "bg-areia-clara";

export function CheckoutItems({ items, currency }: { items: CartItem[]; currency: string }) {
  const texts = useShopTexts();

  return (
    <FieldGroup legend={texts.payFlow.itemsTitle} variant="boxed" className={SECTION_CLASS}>
      <ul className="flex flex-col">
        {items.map((item) => (
          <li
            key={item.variantId}
            className="flex gap-4 border-b border-borda py-4 first:pt-0 last:border-b-0 last:pb-0"
          >
            <div className="w-16 shrink-0 sm:w-20">
              <ProductImage image={item.image} name={item.productName} source={ImageSource.Thumb} />
            </div>
            <div className="flex min-w-0 flex-1 items-start justify-between gap-4">
              <div className="flex min-w-0 flex-col gap-1">
                <p className="font-display text-base text-tinta">{item.productName}</p>
                <p className="text-sm text-tinta-suave">
                  {item.options.length > 0
                    ? variantShortLabel(item.options)
                    : `${texts.cart.sku} ${item.sku}`}
                </p>
                <p className="text-sm text-tinta-suave">
                  {texts.line.quantityShort(item.quantity)}
                </p>
                {item.unitPriceCents === null ? null : (
                  <p className="text-sm text-tinta-suave">
                    {formatMoney(item.unitPriceCents, currency)} {texts.line.each}
                  </p>
                )}
              </div>
              {item.lineCents === null ? null : (
                <span className="shrink-0 text-right tabular-nums">
                  <PriceDisplay cents={item.lineCents} currency={currency} as="span" />
                </span>
              )}
            </div>
          </li>
        ))}
      </ul>
    </FieldGroup>
  );
}
