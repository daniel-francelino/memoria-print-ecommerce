import { useId } from "react";
import { PriceDisplay } from "@/components/site/shop/price-display";
import type { ProductVariant } from "@/lib/site/shop/catalog-types";

const LEGEND = "Escolha o formato";
const RADIO_NAME = "variant";

const labelOf = (variant: ProductVariant) =>
  variant.options.map((entry) => `${entry.attribute}: ${entry.option}`).join(" · ") || variant.sku;

export function VariantPicker({
  variants,
  currency,
  value,
  onChange,
}: {
  variants: ProductVariant[];
  currency: string;
  value: string;
  onChange: (variantId: string) => void;
}) {
  const legendId = useId();
  return (
    <div role="radiogroup" aria-labelledby={legendId} className="flex flex-col gap-2">
      <p id={legendId} className="mb-2 text-sm text-tinta">
        {LEGEND}
      </p>
      {variants.map((variant) => (
        <label
          key={variant.id}
          className="flex cursor-pointer items-center justify-between gap-4 rounded-md border border-borda px-4 py-3 text-sm text-tinta has-[:checked]:border-terracota-escura has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
        >
          <span className="flex items-center gap-3">
            <input
              type="radio"
              name={RADIO_NAME}
              value={variant.id}
              checked={variant.id === value}
              onChange={() => onChange(variant.id)}
            />
            {labelOf(variant)}
          </span>
          <PriceDisplay cents={variant.priceCents} currency={currency} as="span" />
        </label>
      ))}
    </div>
  );
}
