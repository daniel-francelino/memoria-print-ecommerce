import { useId, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { OrderSummary } from "@/components/site/shop/order-summary";
import { siteFocusRingClass } from "@/components/site/shop/shop-styles";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import { subtotalOf } from "@/lib/site/shop/cart-subtotal";
import type { CartItem } from "@/lib/site/shop/cart-types";
import type { SummaryShipping } from "@/lib/site/shop/checkout-shipping";

const SEPARATOR = " · ";

export function CheckoutSummaryToggle({
  items,
  currency,
  shipping,
  children,
}: {
  items: CartItem[];
  currency: string;
  shipping?: SummaryShipping | undefined;
  children?: ReactNode;
}) {
  const texts = useShopTexts().summary;
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const subtotal = subtotalOf(items);
  const count = items.reduce((sum, item) => sum + item.quantity, 0);
  const label = [
    texts.title,
    texts.items(count),
    subtotal === null ? null : formatMoney(subtotal, currency),
  ]
    .filter(Boolean)
    .join(SEPARATOR);

  return (
    <div className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className={cn(
          siteFocusRingClass,
          "flex min-h-11 w-full items-center justify-between gap-3 rounded-md border border-borda bg-areia-clara px-4 py-2 text-left text-sm font-medium text-tinta lg:hidden",
        )}
      >
        <span>{label}</span>
        <ChevronDown
          aria-hidden
          className={cn("size-4 shrink-0 transition-transform", open && "rotate-180")}
        />
      </button>
      <div id={panelId} className={cn(open ? "block" : "hidden", "lg:block")}>
        <OrderSummary items={items} currency={currency} shipping={shipping}>
          {children}
        </OrderSummary>
      </div>
    </div>
  );
}
