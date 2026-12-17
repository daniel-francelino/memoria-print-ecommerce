import { Check } from "lucide-react";
import { useId, useRef, type KeyboardEvent } from "react";
import { SizeGuideDialog } from "@/components/site/shop/size-guide-dialog";
import { useShopTexts } from "@/components/site/shop/use-shop-texts";
import { formatMoney } from "@/lib/shared/format";
import { cn } from "@/lib/shared/utils";
import type { ProductVariant, ShopRichBlock } from "@/lib/site/shop/catalog-types";

const NEXT_KEYS = ["ArrowRight", "ArrowDown"];
const PREVIOUS_KEYS = ["ArrowLeft", "ArrowUp"];

const tileClass =
  "relative flex min-h-11 min-w-28 flex-1 basis-36 cursor-pointer flex-col items-start gap-1 rounded-md border bg-areia-clara px-4 py-3 text-left text-sm text-tinta transition-colors hover:bg-areia-escura focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

export function VariantPicker({
  variants,
  currency,
  value,
  onChange,
  sizeGuide = null,
}: {
  variants: ProductVariant[];
  currency: string;
  value: string;
  onChange: (variantId: string) => void;
  sizeGuide?: ShopRichBlock | null;
}) {
  const texts = useShopTexts();
  const legendId = useId();
  const tiles = useRef<(HTMLButtonElement | null)[]>([]);
  const activeIndex = Math.max(
    0,
    variants.findIndex((variant) => variant.id === value),
  );

  const labelOf = (variant: ProductVariant) =>
    variant.options.map((entry) => entry.option).join(" · ") || texts.pdp.defaultVariant;

  const move = (event: KeyboardEvent, from: number) => {
    const forward = NEXT_KEYS.includes(event.key);
    const edge = event.key === "Home" ? 0 : event.key === "End" ? variants.length - 1 : null;
    if (!forward && edge === null && !PREVIOUS_KEYS.includes(event.key)) return;
    event.preventDefault();
    const target =
      edge === null
        ? variants[(from + (forward ? 1 : -1) + variants.length) % variants.length]
        : variants[edge];
    if (!target) return;
    onChange(target.id);
    tiles.current[variants.indexOf(target)]?.focus();
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p id={legendId} className="text-sm font-semibold text-tinta">
          {texts.product.variantLegend}
        </p>
        {sizeGuide ? <SizeGuideDialog guide={sizeGuide} /> : null}
      </div>
      <div role="radiogroup" aria-labelledby={legendId} className="flex flex-wrap gap-3">
        {variants.map((variant, index) => {
          const checked = index === activeIndex;
          return (
            <button
              key={variant.id}
              ref={(node) => {
                tiles.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              tabIndex={checked ? 0 : -1}
              onClick={() => onChange(variant.id)}
              onKeyDown={(event) => move(event, index)}
              className={cn(
                tileClass,
                checked ? "border-terracota-escura ring-1 ring-terracota-escura" : "border-borda",
              )}
            >
              <span className="font-semibold">{labelOf(variant)}</span>
              <span className="text-tinta-suave">{formatMoney(variant.priceCents, currency)}</span>
              {checked ? (
                <Check
                  className="absolute right-2 top-2 size-4 text-terracota-escura"
                  aria-hidden
                />
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
