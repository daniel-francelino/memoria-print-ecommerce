import type { ReactNode } from "react";
import { PriceDisplay } from "@/components/site/shop/price-display";
import { shopPopInClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { subtotalOf } from "@/lib/site/shop/cart-subtotal";
import type { CartItem } from "@/lib/site/shop/cart-types";

export const OrderSummaryVariant = {
  Bag: "bag",
  Checkout: "checkout",
} as const;

export type OrderSummaryVariant = (typeof OrderSummaryVariant)[keyof typeof OrderSummaryVariant];

const SHIPPING_UNKNOWN_VALUE = "—";

function Row({ label, value, strong = false }: { label: string; value: string; strong?: boolean }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <dt className={strong ? "font-semibold text-tinta" : "text-tinta-suave"}>{label}</dt>
      <dd className={strong ? "text-right font-semibold text-tinta" : "text-right text-tinta"}>
        {value}
      </dd>
    </div>
  );
}

export function OrderSummary({
  items,
  currency,
  showLines = false,
  variant = OrderSummaryVariant.Checkout,
  children,
}: {
  items: CartItem[];
  currency: string;
  showLines?: boolean;
  variant?: OrderSummaryVariant;
  children?: ReactNode;
}) {
  const texts = useShopTexts();
  const subtotal = subtotalOf(items);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);

  if (variant === OrderSummaryVariant.Bag) {
    return (
      <section className="flex flex-col gap-4 rounded-md border border-borda bg-areia-clara p-5 motion-safe:lg:animate-in motion-safe:lg:fade-in-0 motion-safe:lg:slide-in-from-bottom-2 motion-safe:lg:duration-300">
        <h2 className="font-display text-xl text-tinta">{texts.summary.title}</h2>
        <p className="text-sm text-tinta-suave">{texts.summary.items(count)}</p>
        <dl className="flex flex-col gap-2 text-sm">
          {subtotal === null ? null : (
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-tinta-suave">{texts.summary.subtotal}</dt>
              <dd
                key={subtotal}
                className={cn("text-right font-semibold tabular-nums text-tinta", shopPopInClass)}
              >
                <PriceDisplay cents={subtotal} currency={currency} as="span" />
              </dd>
            </div>
          )}
          <div className="flex items-baseline justify-between gap-4">
            <dt className="text-tinta-suave">{texts.summary.shipping}</dt>
            <dd aria-label={texts.summary.shippingUnknown} className="text-right text-tinta">
              {SHIPPING_UNKNOWN_VALUE}
            </dd>
          </div>
        </dl>
        {children}
      </section>
    );
  }

  return (
    <section className="flex flex-col gap-4 rounded-md border border-borda bg-areia-clara p-5">
      <h2 className="font-display text-xl text-tinta">{texts.summary.title}</h2>
      <p className="text-sm text-tinta-suave">{texts.summary.items(count)}</p>
      {showLines ? (
        <ul className="flex flex-col gap-3 border-y border-borda py-4">
          {items.map((item) => (
            <li key={item.variantId} className="flex items-start justify-between gap-4 text-sm">
              <span className="min-w-0 text-tinta">
                {item.productName}
                <span className="block text-tinta-suave">
                  {texts.line.quantityShort(item.quantity)}
                </span>
              </span>
              {item.lineCents === null ? null : (
                <span className="shrink-0 text-tinta">{formatMoney(item.lineCents, currency)}</span>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <dl className="flex flex-col gap-2 text-sm">
        {subtotal === null ? null : (
          <Row label={texts.summary.subtotal} value={formatMoney(subtotal, currency)} />
        )}
        <Row label={texts.summary.shipping} value={texts.summary.atPayment} />
        <div className="border-t border-borda pt-3">
          <Row strong label={texts.summary.total} value={texts.summary.totalAtPayment} />
        </div>
      </dl>
      <p className="text-sm text-tinta-suave">{texts.summary.note}</p>
      {children}
    </section>
  );
}
