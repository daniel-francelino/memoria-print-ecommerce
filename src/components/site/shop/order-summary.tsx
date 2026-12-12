import type { ReactNode } from "react";
import { PriceDisplay } from "@/components/site/shop/price-display";
import { shopPopInClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { subtotalOf } from "@/lib/site/shop/cart-subtotal";
import type { CartItem } from "@/lib/site/shop/cart-types";
import { SummaryShippingKind, type SummaryShipping } from "@/lib/site/shop/checkout-shipping";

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
  variant = OrderSummaryVariant.Checkout,
  shipping,
  children,
}: {
  items: CartItem[];
  currency: string;
  variant?: OrderSummaryVariant;
  shipping?: SummaryShipping | undefined;
  children?: ReactNode;
}) {
  const texts = useShopTexts();
  const subtotal = subtotalOf(items);
  const selected = shipping?.kind === SummaryShippingKind.Selected ? shipping : null;
  const shippingValue = (() => {
    if (selected) return formatMoney(selected.cents, currency);
    if (shipping?.kind === SummaryShippingKind.Pending) return texts.summary.shippingPending;
    if (shipping?.kind === SummaryShippingKind.Unavailable)
      return texts.summary.shippingUnavailable;
    return texts.summary.atPayment;
  })();
  const totalValue =
    selected && subtotal !== null
      ? formatMoney(subtotal + selected.cents, currency)
      : texts.summary.totalAtPayment;

  if (variant === OrderSummaryVariant.Bag) {
    return (
      <section className="flex flex-col gap-4 rounded-md border border-borda bg-areia-clara p-5 motion-safe:lg:animate-in motion-safe:lg:fade-in-0 motion-safe:lg:slide-in-from-bottom-2 motion-safe:lg:duration-300">
        <h2 className="font-display text-xl text-tinta">{texts.summary.title}</h2>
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
      <dl className="flex flex-col gap-2 text-sm">
        {subtotal === null ? null : (
          <Row label={texts.summary.products} value={formatMoney(subtotal, currency)} />
        )}
        <Row label={texts.summary.shipping} value={shippingValue} />
        <div className="border-t border-borda pt-3">
          <Row strong label={texts.summary.total} value={totalValue} />
        </div>
      </dl>
      <p className="text-sm text-tinta-suave">{texts.summary.vatNote}</p>
      {children}
    </section>
  );
}
