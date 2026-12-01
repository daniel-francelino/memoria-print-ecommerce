import { Minus, Plus } from "lucide-react";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { CART_MAX_QUANTITY } from "@/lib/site/shop/cart-types";

const QUANTITY_STEP = 1;

const stepButtonClass =
  "inline-flex size-11 shrink-0 items-center justify-center rounded-md border border-borda bg-areia-clara text-tinta transition-colors hover:bg-areia-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring aria-disabled:cursor-not-allowed aria-disabled:opacity-50";

export function QuantityStepper({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (next: number) => void;
  disabled?: boolean;
}) {
  const texts = useShopTexts();
  const change = (next: number) => {
    if (disabled || next < QUANTITY_STEP || next > CART_MAX_QUANTITY) return;
    onChange(next);
  };
  return (
    <div role="group" aria-label={texts.product.quantity} className="flex items-center gap-1">
      <button
        type="button"
        aria-label={texts.pdp.decrease}
        aria-disabled={disabled || value <= QUANTITY_STEP}
        onClick={() => change(value - QUANTITY_STEP)}
        className={stepButtonClass}
      >
        <Minus className="size-4" aria-hidden />
      </button>
      <span
        role="status"
        aria-label={texts.pdp.quantityOf(value)}
        className="min-w-12 text-center text-base font-semibold text-tinta"
      >
        {value}
      </span>
      <button
        type="button"
        aria-label={texts.pdp.increase}
        aria-disabled={disabled || value >= CART_MAX_QUANTITY}
        onClick={() => change(value + QUANTITY_STEP)}
        className={stepButtonClass}
      >
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}
